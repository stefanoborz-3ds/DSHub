# Architettura

```
 Browser / PWA (GitHub Pages, statico)                    Supabase
┌──────────────────────────────────┐        ┌───────────────────────────────────────────┐
│ React + React Router + React Query│ HTTPS  │ PostgREST ─► PostgreSQL (RLS su ogni      │
│  - nessun segreto, solo chiave    │───────►│              tabella, funzioni SQL,       │
│    publishable                    │        │              trigger, audit)              │
│  - Service Worker: shell offline  │◄──────►│ Realtime (postgres_changes)               │
│    + ricezione push               │  WSS   │ Auth (email+password, PKCE)               │
└──────────────────────────────────┘        │ Storage (bucket privato, URL firmati 5')  │
          ▲ Web Push                         │ Edge Functions (Deno):                    │
          │                                  │   dispatch-notifications ─► Web Push/email│
  Servizio push del browser ◄────────────────│   admin-users (sessioni, eliminazioni)    │
                                             │ pg_cron ─(pg_net)─► dispatch ogni minuto  │
                                             └───────────────────────────────────────────┘
```

## Principi

1. **Il database è l'unica fonte di verità e di autorizzazione.** Ogni tabella ha RLS attiva; i permessi per colonna (GRANT) impediscono di leggere campi riservati (es. email degli altri) o di modificare campi protetti (ruolo, stato, autore, contatori). Le operazioni privilegiate passano per funzioni `SECURITY DEFINER` che controllano il ruolo del chiamante. Il frontend nasconde i pulsanti non permessi solo per comodità.
2. **Nessun server Node in produzione.** Il frontend è statico; la logica lato server sta in PostgreSQL (funzioni/trigger) e in due Edge Functions per ciò che richiede segreti (chiavi VAPID, provider email, Admin API di Auth).
3. **Notifiche come dati.** Ogni evento rilevante (nuovo compito, modifica, comunicazione urgente, promemoria…) genera **una riga per destinatario** in `notifications`, già filtrata in base alle preferenze. La consegna push/email è un passo separato e tracciato (`push_status`, `email_status`), mai simulato.
4. **Tempo reale senza polling.** Le tabelle condivise sono nella publication `supabase_realtime`; l'app apre un solo canale e invalida le query interessate (con debounce). Realtime rispetta le policy RLS.
5. **Fuso orario unico.** Le date sono salvate come `timestamptz`; tutte le visualizzazioni e i calcoli di giorno/ora (calendario, promemoria, fascia oraria) usano `Europe/Rome`, indipendentemente dal fuso del dispositivo.

## Modello dati (sintesi)

| Tabella | Contenuto | Note |
| --- | --- | --- |
| `profiles` | nome, ruolo, stato, email verificata | creata da trigger su `auth.users`; sempre `student`/`pending` alla registrazione |
| `class_settings` | nome app/classe, registrazioni aperte, email attive, limite upload | riga singola |
| `subjects` | materie con colore e ordine | archiviabili |
| `assignments` | compiti, verifiche, interrogazioni | `kind`, `due_at`, `all_day`, priorità |
| `assignment_completions` | completamento personale | visibile solo al proprietario |
| `events` | eventi e scadenze | anche su più giorni |
| `announcements` / `announcement_reads` | comunicazioni e conferme di lettura | statistiche solo per rappresentanti |
| `polls` / `poll_options` / `poll_votes` | sondaggi | contatori aggiornati da trigger; voti anonimi non leggibili da nessuno |
| `files` | metadati dei materiali | oggetto nel bucket privato `class-files` |
| `notification_preferences` | canali, categorie, promemoria, fascia oraria | una riga per utente |
| `notifications` | notifiche per destinatario + stato di consegna | pulizia automatica dopo 120 giorni |
| `push_subscriptions` | endpoint Web Push per dispositivo | rimossi se il servizio risponde 404/410 |
| `audit_logs` | registro attività | scrivibile solo da trigger/funzioni, mai modificabile |

## Flussi principali

**Registrazione** → `auth.users` (Supabase Auth) → trigger `handle_new_user` crea il profilo `pending` (rifiuta se le registrazioni sono chiuse) → l'utente conferma l'email → trigger su `email_confirmed_at` notifica rappresentanti e amministratori → un rappresentante chiama `approve_user` (richiede email verificata) → l'utente riceve la notifica e la pagina di attesa si sblocca da sola.

**Pubblicazione di un compito** → `insert` su `assignments` (RLS: solo rappresentanti) → trigger `stamp_row` imposta autore/editor → trigger di notifica crea le righe in `notifications` per chi ha la categoria attiva → Realtime aggiorna calendario e dashboard di tutti → il frontend chiama `dispatch-notifications` (best effort) e comunque il cron lo fa entro un minuto → push/email inviati nel rispetto della fascia oraria.

**Promemoria** → ogni minuto `generate_reminders()` crea le notifiche dei promemoria scaduti (deduplicate con `dedupe_key`, saltando i compiti già completati) → se ci sono invii in coda, `pg_net` chiama la funzione. Le righe vengono "prenotate" con `FOR UPDATE SKIP LOCKED` per evitare doppi invii tra chiamate concorrenti.

**Materiali** → validazione tipo/dimensione nel client → upload diretto su Storage (policy: solo rappresentanti) → `insert` in `files` (trigger: verifica che l'oggetto esista, tipo e dimensione consentiti) → download tramite URL firmato valido 5 minuti. Se l'inserimento fallisce, l'oggetto caricato viene rimosso.

## Decisioni tecniche

| Decisione | Motivo | Alternativa scartata |
| --- | --- | --- |
| Vite + React SPA | sito statico per GitHub Pages, build veloce | Next.js (richiede server o export con limitazioni) |
| BrowserRouter + `404.html` | URL puliti e link diretti su Pages | HashRouter (URL con `#`, peggiore per i link email) |
| React Query | cache, invalidazione dal Realtime, stati di caricamento/errore | stato globale manuale |
| Logica di sicurezza in SQL | applicata anche a chi usa l'API direttamente | controlli solo nel client |
| Notifiche generate da trigger | impossibile "dimenticare" una notifica, transazionali | generazione nel client |
| pg_cron + pg_net | gratuiti e inclusi in Supabase | servizi cron esterni |
| Web Push con VAPID | standard, gratuito, nessun servizio terzo (FCM non necessario) | Firebase Cloud Messaging |
| Resend o Brevo per le email | piani gratuiti sufficienti per una classe | SMTP del provider personale |
| Tailwind CSS 4 | design coerente, nessun runtime | librerie di componenti pesanti |
| Service worker scritto a mano | controllo totale: shell offline, **mai** dati in cache | Workbox (più complesso del necessario) |

## Offline

Il service worker mette in cache solo l'interfaccia (HTML, JS, CSS, icone). Le risposte di Supabase non sono mai salvate: offline l'app si apre, mostra un avviso "Sei offline" e gli errori di caricamento, senza presentare dati vecchi come attuali.
