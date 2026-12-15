# Manutenzione

## Personalizzazione

| Cosa | Dove |
| --- | --- |
| Nome dell'app, classe, scuola, anno | App → **Amministrazione → Impostazioni** (salvato nel database, nessun rebuild) |
| Nome mostrato prima del caricamento | Variable `VITE_APP_NAME`, `index.html` (`<title>`), `public/manifest.webmanifest` (`name`, `short_name`) |
| Materie | App → **Amministrazione → Materie** |
| Colori del tema | `src/index.css` (variabili `--color-brand-*`) |
| Icona | `public/icons/icon.svg`, poi `npm run icons` (richiede `npm i -D playwright` o Playwright già installato) |
| Limite dimensione file | Impostazioni (1–50 MB); il limite del bucket viene aggiornato automaticamente |
| Tipi di file consentiti | `src/lib/files.ts` **e** `allowed_file_mime()` in una nuova migrazione **e** `allowed_mime_types` del bucket |

## Nuovo anno scolastico

1. Aggiorna l'anno in Impostazioni.
2. Riapri le registrazioni per i nuovi iscritti, poi richiudile.
3. Sospendi o elimina gli account di chi ha lasciato la classe (Amministrazione → Utenti).
4. Facoltativo, per ripartire da zero con i contenuti (SQL Editor, dopo un backup):
   ```sql
   delete from public.assignments; delete from public.events;
   delete from public.announcements; delete from public.polls;
   ```
   I materiali vanno eliminati dall'app (così vengono rimossi anche i file dallo storage).

## Modifiche al database

Non modificare le migrazioni già applicate: crea un nuovo file `supabase/migrations/AAAAMMGGHHMMSS_descrizione.sql`, aggiungi i test in `tests/db/` e applicalo con `supabase db push` o dal SQL Editor.

## Test

- `npm test`: test unitari (date ed ora di Roma, permessi, validazioni, file, calendario, componenti).
- `npm run test:db`: test di sicurezza su PostgreSQL 15+ reale. In locale:
  ```bash
  # con Docker
  docker run -d --name agenda-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16
  # oppure un PostgreSQL già installato con utente postgres/postgres
  npm run test:db
  ```
  Si può usare un altro server con `DATABASE_URL=postgres://utente:password@host:5432/postgres`. Il database `agenda_test` viene ricreato a ogni esecuzione. Lo shim `tests/db/supabase-shim.sql` riproduce i ruoli e gli schemi di Supabase necessari.

## Limiti dei piani gratuiti

| Servizio | Limite rilevante | Effetto per una classe (~30 persone) |
| --- | --- | --- |
| Supabase Database | 500 MB | ampiamente sufficiente (le notifiche oltre 120 giorni sono eliminate ogni notte) |
| Supabase Storage | 1 GB totale, file max 50 MB | per molti materiali conviene comprimere i PDF |
| Supabase Edge Functions | 500.000 invocazioni/mese | il cron invoca la funzione solo quando ci sono invii in coda |
| Supabase Realtime | 200 connessioni contemporanee | sufficiente |
| **Pausa per inattività** | i progetti gratuiti vengono messi in pausa dopo circa una settimana senza attività | durante le vacanze può succedere: si riattiva dalla dashboard con *Restore project*. I dati non vanno persi |
| GitHub Pages | 1 GB, 100 GB/mese di traffico, repository pubblico | sufficiente |
| Brevo / Resend | 300 email/giorno / 100 email/giorno | sufficiente; l'app invia email solo a chi le attiva |

I limiti cambiano nel tempo: verifica le pagine dei prezzi dei servizi.

## Backup

Il piano gratuito non include backup scaricabili. Periodicamente (es. a fine quadrimestre):
```bash
npx supabase db dump --linked --data-only -f backup-$(date +%F).sql
```
I file dello Storage si scaricano dalla dashboard (Storage → class-files).

## Risoluzione dei problemi

| Problema | Causa probabile e soluzione |
| --- | --- |
| "Configurazione mancante" | Le Variables `VITE_SUPABASE_URL`/`VITE_SUPABASE_PUBLISHABLE_KEY` non erano impostate durante la build: impostale e rilancia il deploy |
| Pagina bianca o 404 sugli asset | `VITE_BASE_PATH` errato: per `utente.github.io/repo` deve essere `/repo/` (calcolato in automatico dal workflow) |
| Email di conferma non arrivano | SMTP non configurato o limite raggiunto (Authentication → Logs). Controlla lo spam |
| Il link email apre `localhost` | *Site URL*/*Redirect URLs* non aggiornati (SETUP §3) |
| "Registrazione non riuscita: le iscrizioni potrebbero essere chiuse" | Registrazioni disattivate in Impostazioni |
| Non posso approvare un utente | L'utente non ha ancora confermato la sua email |
| Push non disponibili | Manca `VITE_VAPID_PUBLIC_KEY` nella build o i secrets VAPID nella funzione. Su iPhone/iPad le push richiedono iOS 16.4+ e l'app **aggiunta alla schermata Home** |
| Push "non riuscite" | Lo stato e il motivo sono visibili nel Centro notifiche; le iscrizioni scadute vengono rimosse automaticamente: riattiva le push sul dispositivo |
| Promemoria non arrivano | Cron non attivo (`select * from cron.job_run_details order by start_time desc limit 10;`) o `DISPATCH_SECRET` diverso tra Vault e funzione (la funzione risponde 401) |
| Un utente sospeso risulta ancora connesso | Il database gli nega comunque tutti i dati e l'app gli mostra la schermata "Account sospeso". Se la revoca delle sessioni è fallita (funzione `admin-users` non pubblicata), pubblicala e ripeti Sospendi |
| Progetto in pausa | Dashboard Supabase → *Restore project* |
