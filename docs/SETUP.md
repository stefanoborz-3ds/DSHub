# Configurazione passo per passo

Tempo stimato: 30–45 minuti. Servono un account **GitHub** e un account **Supabase** (entrambi gratuiti).
Nessuna credenziale è inclusa nel repository: tutto ciò che va inserito è indicato qui sotto.

> **Regola d'oro sulle chiavi**
> - Nel frontend (file `.env.local`, *Variables* di GitHub) vanno **solo** valori pubblici: URL del progetto, chiave *publishable*/*anon*, chiave **pubblica** VAPID.
> - La *service role / secret key*, la chiave **privata** VAPID, le chiavi dei servizi email e `DISPATCH_SECRET` vanno **solo** nei *Secrets* delle Edge Functions di Supabase (e il `DISPATCH_SECRET` anche nel Vault del database).

---

## 1. Crea il progetto Supabase

1. Vai su <https://supabase.com/dashboard> → **New project**.
2. Scegli una regione europea (es. *Frankfurt* o *Paris*) e una password robusta per il database (conservala).
3. A progetto pronto, da **Project Settings → API** (o **Data API**/**API Keys**) annota:
   - **Project URL** → `https://<ref>.supabase.co`
   - **Publishable key** (`sb_publishable_...`) oppure, nei progetti più vecchi, la **anon key**.

## 2. Applica lo schema del database

Hai due possibilità.

**A. Dalla dashboard (più semplice)**: apri **SQL Editor** e esegui, **in ordine**, il contenuto dei file:

1. `supabase/migrations/20260101000001_schema.sql`
2. `supabase/migrations/20260101000002_security.sql`
3. `supabase/migrations/20260101000003_notifications.sql`
4. `supabase/migrations/20260101000004_features.sql`
5. `supabase/migrations/20260101000005_storage_realtime_privileges.sql`
6. `supabase/migrations/20260101000006_avatars.sql` (foto profilo)
7. `supabase/migrations/20260101000007_student_uploads.sql` (materiali caricati da tutti)
8. `supabase/migrations/20260101000008_delete_accounts.sql` (eliminazione degli account)
9. `supabase/migrations/20260101000009_service_role_privileges.sql` (permessi delle Edge Functions)
10. `supabase/migrations/20260101000010_feedback.sql` (suggerimenti e segnalazioni)
11. `supabase/migrations/20260101000011_extra_roles.sql` (moderatori e green manager)
12. `supabase/migrations/20260101000012_chat.sql` (chat di classe e private)
13. `supabase/migrations/20260101000013_calendar_feeds.sql` (sincronizzazione calendario)
14. `supabase/migrations/20260101000014_epub.sql` (libri EPUB tra i materiali)

**B. Con la Supabase CLI**:
```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push
```
(oppure con il workflow manuale `.github/workflows/supabase.yml`, vedi §9).

Facoltativo: `supabase/setup/03_default_subjects.sql` inserisce un elenco di materie modificabile.

## 3. Configura l'autenticazione

In **Authentication**:

1. **Sign In / Providers → Email**: abilitato, con **Confirm email** attivo. Imposta una lunghezza minima della password di almeno 8 caratteri e, se disponibile, la protezione da password compromesse.
2. **URL Configuration**:
   - **Site URL**: l'indirizzo pubblico dell'app, es. `https://<utente>.github.io/<repo>/`
   - **Redirect URLs** (aggiungi tutte):
     - `https://<utente>.github.io/<repo>/auth/callback`
     - `https://<utente>.github.io/<repo>/reimposta-password`
     - per lo sviluppo locale: `http://localhost:5173/auth/callback` e `http://localhost:5173/reimposta-password`
3. **Email (SMTP) — indispensabile**: il servizio email incluso in Supabase è solo per prove (pochissimi messaggi l'ora e, nei progetti recenti, solo verso gli indirizzi del team). Per una classe reale configura un SMTP gratuito in **Authentication → Emails → SMTP Settings**:

   | Servizio | Piano gratuito | Note |
   | --- | --- | --- |
   | **Brevo** (consigliato senza dominio) | 300 email/giorno | Basta verificare un singolo indirizzo mittente. Host `smtp-relay.brevo.com`, porta 587, utente e *SMTP key* dalla sezione SMTP & API |
   | **Resend** | 3.000 email/mese, 100/giorno | Richiede un dominio verificato. Host `smtp.resend.com`, porta 465, utente `resend`, password = API key |

   Poi alza il limite in **Authentication → Rate Limits** (es. 30 email/ora).
4. (Facoltativo) **Emails → Templates**: traduci in italiano i testi di *Confirm signup* e *Reset password*. Lascia `{{ .ConfirmationURL }}` come link.

> L'app usa il flusso PKCE. Il link di **conferma email** funziona da qualsiasi dispositivo (l'indirizzo risulta confermato, poi basta accedere). Il link di **recupero password** va aperto nello stesso browser in cui è stato richiesto: in caso contrario l'app lo spiega e permette di richiederne uno nuovo.

## 4. Primo amministratore

1. Avvia l'app (in locale, §6, o già pubblicata, §8) e **registrati** con la tua email; conferma l'indirizzo dal link ricevuto. Vedrai la schermata "Registrazione in attesa".
2. In **SQL Editor** esegui `supabase/setup/01_first_admin.sql` dopo aver sostituito l'email:
   ```sql
   select public.bootstrap_first_admin('tua.email@esempio.it');
   ```
   La funzione funziona solo se non esiste ancora alcun amministratore, non è invocabile dal browser né dalle Edge Functions e registra l'operazione nel registro attività.
3. Ricarica l'app: ora sei amministratore. Da **Amministrazione → Utenti** approverai i compagni e nominerai i rappresentanti.
4. In **Amministrazione → Impostazioni** imposta nome dell'app, classe, scuola e anno scolastico.

## 5. Notifiche push ed email (Edge Function)

### 5.1 Genera le chiavi VAPID (push)
```bash
npx web-push generate-vapid-keys
```
Ottieni una *Public Key* e una *Private Key*.

### 5.2 Genera il segreto per il cron
Una stringa casuale lunga, ad esempio:
```bash
openssl rand -hex 32
```

### 5.3 Imposta i secrets delle funzioni
Da **Edge Functions → Secrets** (oppure con la CLI):
```bash
npx supabase secrets set \
  DISPATCH_SECRET=<stringa-casuale-del-punto-5.2> \
  VAPID_PUBLIC_KEY=<chiave-pubblica> \
  VAPID_PRIVATE_KEY=<chiave-privata> \
  VAPID_SUBJECT=mailto:<un-tuo-indirizzo> \
  APP_URL=https://<utente>.github.io/<repo> \
  ALLOWED_ORIGIN=https://<utente>.github.io
```
Email (facoltative, per le notifiche via email ai membri):
```bash
npx supabase secrets set EMAIL_PROVIDER=brevo EMAIL_API_KEY=<api-key> EMAIL_FROM=<mittente-verificato> EMAIL_FROM_NAME="Agenda 4B"
# oppure EMAIL_PROVIDER=resend con un mittente del tuo dominio verificato
```
`SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` sono già disponibili automaticamente nelle funzioni: non vanno impostate.

### 5.4 Pubblica le funzioni
```bash
npx supabase functions deploy dispatch-notifications --no-verify-jwt
npx supabase functions deploy admin-users --no-verify-jwt
npx supabase functions deploy calendar-feed --no-verify-jwt
```
`calendar-feed` serve il calendario in formato iCal/JSON a Google Calendar, Apple Calendar e agli agenti esterni, che non possono inviare un login: si autentica con il token personale generato in **Profilo → Calendario** (64 caratteri casuali, revocabile). Imposta anche il segreto `APP_URL` (§5.3) per avere nei calendari il link diretto a ogni elemento.

Dalla dashboard, senza terminale: **Edge Functions → Deploy a new function → Via Editor**, nome `calendar-feed`, incolla `docs/edge-functions/calendar-feed.single.ts` (versione in un solo file, rigenerabile con `node scripts/bundle-edge-function.mjs calendar-feed`) e disattiva **Verify JWT**.

`--no-verify-jwt` è voluto: le funzioni verificano da sole l'identità (JWT dell'utente approvato oppure `DISPATCH_SECRET` del cron) e rifiutano tutto il resto.

### 5.5 Attiva i promemoria programmati
1. In **Database → Extensions** abilita `pg_cron` e `pg_net` (lo script prova anche a farlo da solo).
2. Apri `supabase/setup/02_cron.sql`, sostituisci l'URL del progetto e lo **stesso** `DISPATCH_SECRET` del §5.3, ed eseguilo nel **SQL Editor**. I valori vengono salvati cifrati nel Vault, non nel codice.
3. Verifica: `select * from cron.job;` e, dopo qualche minuto, `select * from cron.job_run_details order by start_time desc limit 5;`.

### 5.6 Abilita le email nell'app
Solo dopo aver configurato `EMAIL_*`: **Amministrazione → Impostazioni → Notifiche via email**. Finché è disattivata, gli utenti non possono scegliere il canale email e le notifiche email risultano "non inviate" con il motivo.

**Cosa significa lo stato di consegna.** Per push ed email l'app registra *in coda*, *inviata al servizio*, *non riuscita* o *non inviata (motivo)*. "Inviata al servizio" significa che il servizio push del browser o il provider email ha **accettato** il messaggio: la consegna effettiva al dispositivo non è verificabile e l'app non la dichiara mai.

## 6. Sviluppo locale

```bash
cp .env.example .env.local
# inserisci VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY e (facoltativa) VITE_VAPID_PUBLIC_KEY
npm install
npm run dev     # http://localhost:5173
```

## 7. Test

```bash
npm test          # test unitari
npm run test:db   # test di sicurezza su PostgreSQL (vedi MAINTENANCE.md → Test)
```

## 8. Pubblicazione su GitHub Pages

1. Il repository deve essere **pubblico** per usare GitHub Pages con il piano gratuito. Non è un problema: il codice non contiene segreti e i dati sono protetti dal database.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. **Settings → Secrets and variables → Actions → Variables → New repository variable**:

   | Nome | Valore |
   | --- | --- |
   | `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | la chiave publishable/anon |
   | `VITE_VAPID_PUBLIC_KEY` | la chiave **pubblica** VAPID (facoltativa) |
   | `VITE_APP_NAME` | facoltativo, es. `Agenda 4B` |
   | `VITE_BASE_PATH` | solo con dominio personalizzato: `/` |

4. Unisci il lavoro in `main` (o fai push su `main`). Il workflow **Deploy su GitHub Pages** esegue typecheck, lint, test unitari, test di sicurezza del database, build e pubblicazione.
5. L'indirizzo sarà `https://<utente>.github.io/<repo>/`. Assicurati che coincida con *Site URL* e *Redirect URLs* del §3 e con `APP_URL`/`ALLOWED_ORIGIN` del §5.3.

I link diretti (es. `/compiti/…`) e il refresh funzionano grazie a `404.html`, che è una copia dell'app generata in fase di build.

## 9. (Facoltativo) Deploy di Supabase da GitHub Actions

Il workflow manuale **Supabase (migrazioni e funzioni)** applica le migrazioni e pubblica le funzioni. Richiede:
- Secrets: `SUPABASE_ACCESS_TOKEN` (da <https://supabase.com/dashboard/account/tokens>), `SUPABASE_DB_PASSWORD`
- Variable: `SUPABASE_PROJECT_REF`

Avvialo da **Actions → Supabase (migrazioni e funzioni) → Run workflow**.

## 10. Checklist finale

- [ ] Migrazioni applicate (7 file) e nessun errore
- [ ] Conferma email attiva, Site URL e Redirect URLs corretti, SMTP personalizzato configurato
- [ ] Primo amministratore impostato
- [ ] Secrets delle funzioni impostati e funzioni pubblicate
- [ ] Cron attivo (`cron.job` contiene `agenda-notifiche` e `agenda-pulizia`)
- [ ] Variables del repository impostate, Pages con Source = GitHub Actions, deploy verde
- [ ] Dal profilo: **Notifiche → attiva push su questo dispositivo → Invia notifica di prova**
