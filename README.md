# Agenda di Classe

Agenda digitale **condivisa e privata** per una singola classe: compiti, verifiche, interrogazioni, eventi,
comunicazioni, sondaggi e materiali didattici, con notifiche push/email e aggiornamenti in tempo reale.

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS, pubblicato come sito statico su **GitHub Pages** (PWA installabile).
- **Backend**: **Supabase** (PostgreSQL con Row Level Security, Auth, Storage privato, Realtime, Edge Functions, pg_cron).
- **Costo**: funziona interamente sui piani gratuiti di GitHub e Supabase (vedi [limiti](docs/MAINTENANCE.md#limiti-dei-piani-gratuiti)).

## Funzionalità

| Area | Cosa offre |
| --- | --- |
| Accesso | Registrazione con email e password, verifica email, recupero password, approvazione da parte di un rappresentante, schermata di attesa, uscita da tutti i dispositivi |
| Ruoli | **Studente**, **Rappresentante**, **Amministratore**: permessi applicati dal database (RLS), non solo dall'interfaccia |
| Dashboard | Saluto, data, compiti da fare, verifiche e interrogazioni, eventi, comunicazioni urgenti e recenti, sondaggi aperti, notifiche non lette |
| Calendario | Vista mese e settimana, filtri per categoria con colori e icone, dettaglio giornaliero, aggiornamento in tempo reale |
| Compiti | Compiti, verifiche e interrogazioni con materia, priorità e allegati; completamento personale e privato (annullabile) con riepilogo |
| Comunicazioni | Normali, importanti e urgenti; conferma di lettura; statistiche lette/non lette per i rappresentanti |
| Sondaggi | Scelta singola o multipla, chiusura programmata, voto anonimo, risultati in tempo reale, nessun voto doppio |
| Materiali | Upload di tutti gli utenti approvati (i rappresentanti possono rimuovere i materiali non idonei) su storage privato, anteprima PDF e immagini, ricerca, filtri, ordinamento, link firmati temporanei |
| Notifiche | In-app, push (Web Push/VAPID) ed email; preferenze per categoria, promemoria (15 min → 7 giorni), fascia oraria; le urgenti arrivano sempre |
| Classe e foto | Elenco dei compagni con foto profilo (bucket privato, immagini ridimensionate nel browser); rappresentanti e amministratori possono rimuovere una foto e bloccarne il caricamento, con registro attività |
| Ricerca | Ricerca globale con filtri per tipo, materia e date |
| Suggerimenti | Ogni utente invia suggerimenti dal Profilo e ne consulta stato e risposta; i rappresentanti li gestiscono |
| Segnalazioni | Gli studenti segnalano ai rappresentanti situazioni in classe e ne seguono lo stato (Ricevuta, In esame, Risolta, Archiviata); i rappresentanti le leggono e rispondono |
| Calendario esterno | Collegamento iCal personale e revocabile per Google Calendar, Calendario Apple e altre app, più un formato JSON per agenti IA esterni (Edge Function `calendar-feed`) |
| Libri EPUB | Gli EPUB esportati da Apple Books si caricano tra i materiali e si leggono nella piattaforma (indice, capitoli, dimensione del testo, temi chiaro/seppia/scuro, ultimo capitolo ricordato). I libri protetti da DRM non sono leggibili |
| Ruoli aggiuntivi | Moderatore chat, moderatore materiale e green manager, assegnabili e revocabili da rappresentanti e amministratori |
| Chat | Chat di classe e chat private tra due persone, in tempo reale, con messaggi non letti e moderazione nella chat di classe |
| Amministrazione | Approvazione utenti, ruoli, sospensioni, materie, impostazioni della classe, registro attività immutabile |
| Interfaccia | Tema chiaro/scuro, responsive con navigazione mobile a schede, skeleton, toast, stati vuoti, accessibilità da tastiera |

## Avvio rapido

1. Crea un progetto Supabase e applica le migrazioni → [docs/SETUP.md](docs/SETUP.md) (passi 1–4).
2. Sviluppo locale:
   ```bash
   cp .env.example .env.local   # poi inserisci URL e chiave publishable del progetto
   npm install
   npm run dev
   ```
3. Pubblicazione: imposta le *Variables* del repository, attiva GitHub Pages (Source: GitHub Actions) e fai push su `main` → [docs/SETUP.md](docs/SETUP.md#8-pubblicazione-su-github-pages).

## Script

| Comando | Descrizione |
| --- | --- |
| `npm run dev` | Server di sviluppo |
| `npm run build` | Typecheck + build di produzione in `dist/` (con `404.html` per i link diretti su GitHub Pages) |
| `npm run typecheck` / `npm run lint` | Controlli statici |
| `npm test` | Test unitari (jsdom) |
| `npm run test:db` | Test di sicurezza del database: applica le migrazioni su un PostgreSQL locale e verifica RLS, ruoli, voti, notifiche (richiede PostgreSQL, vedi [MAINTENANCE](docs/MAINTENANCE.md#test)) |
| `npm run icons` | Rigenera le icone PNG da `public/icons/icon.svg` (richiede Playwright) |

## Struttura

```
supabase/
  migrations/     schema, sicurezza (RLS, grant, trigger), notifiche, funzioni, storage/realtime
  functions/      Edge Functions: dispatch-notifications (push+email), admin-users (sessioni, eliminazione)
  setup/          script SQL da eseguire una volta: primo admin, cron, materie predefinite
src/
  api/            accesso ai dati (React Query) — nessuna logica di sicurezza lato client
  components/     UI riutilizzabile, layout, form
  pages/          pagine dell'app (caricate on demand)
  lib/            date (Europe/Rome), validazione, permessi, push, file
public/           manifest PWA, service worker, icone
tests/db/         test di sicurezza su PostgreSQL reale
docs/             setup, architettura, sicurezza, manutenzione
```

## Documentazione

- [SETUP.md](docs/SETUP.md): configurazione completa passo per passo (Supabase, email, push, cron, GitHub Pages, primo amministratore)
- [ARCHITECTURE.md](docs/ARCHITECTURE.md): architettura e decisioni tecniche
- [SECURITY.md](docs/SECURITY.md): modello di sicurezza e checklist
- [MAINTENANCE.md](docs/MAINTENANCE.md): personalizzazione, limiti dei piani gratuiti, backup, risoluzione dei problemi
