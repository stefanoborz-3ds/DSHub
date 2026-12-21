# Sicurezza

## Modello di minaccia

Chiunque può scaricare il codice del frontend e chiamare direttamente l'API di Supabase con la chiave pubblica.
Per questo **nessuna regola di accesso dipende dall'interfaccia**: tutte sono applicate da PostgreSQL.

## Controlli applicati dal database

| Rischio | Protezione |
| --- | --- |
| Auto-assegnazione di ruoli privilegiati | Il trigger di registrazione ignora qualsiasi metadato tranne il nome e crea sempre `student`/`pending`. Il ruolo e lo stato non sono aggiornabili dal client (GRANT per colonna + trigger `guard_profile_update`). Solo `set_user_role` (admin, non su sé stesso) li cambia |
| Primo amministratore | `bootstrap_first_admin` è eseguibile solo dal ruolo `postgres` (SQL Editor), solo se non esiste alcun admin e solo per email confermate |
| Accesso di utenti non approvati o sospesi | Tutte le policy richiedono `is_approved()`; un utente sospeso perde subito l'accesso ai dati e, tramite `admin-users`, anche le sessioni |
| Lettura di dati altrui | Completamenti, preferenze, notifiche, iscrizioni push e conferme di lettura sono visibili solo al proprietario. Le email degli utenti sono visibili solo a rappresentanti e admin (tramite `admin_list_members`) |
| Voti anonimi | Le righe di `poll_votes` di un sondaggio anonimo non sono leggibili da nessuno se non dal votante; i rappresentanti vedono solo *chi* ha partecipato (`poll_participants`), mai *cosa* ha votato. Non si può rendere pubblico un sondaggio anonimo dopo i primi voti |
| Voti doppi o manipolati | Vincoli univoci, voto tramite `cast_vote` con lock, contatori aggiornati solo da trigger e non modificabili dal client |
| Falsificazione dell'autore | `created_by`/`updated_by`/`uploaded_by` sono impostati dai trigger con `auth.uid()` |
| Materiali non idonei | Ogni utente approvato carica materiali autonomi (non allegati a compiti/eventi) e gestisce solo i propri; rappresentanti e amministratori possono eliminare qualsiasi materiale e l'azione è nel registro attività. Nessuno può registrare un file caricato da un altro | 
| Ruoli aggiuntivi | Moderatore chat, moderatore materiale e green manager stanno nella tabella `extra_roles`, non scrivibile dal client: si assegnano e revocano solo con `set_extra_role` (rappresentanti e amministratori, solo su utenti approvati, con registro attività e notifica). Il moderatore materiale può solo eliminare e rinominare i materiali autonomi |
| Suggerimenti e segnalazioni | Tabella `feedback`: leggibili solo da autore e rappresentanti; autore e stato sono impostati dal database; solo i rappresentanti cambiano stato e risposta |
| Chat | Chat di classe leggibile da tutti gli approvati; chat private leggibili e scrivibili solo dai due partecipanti (nemmeno rappresentanti e amministratori le leggono). Autore impostato dal database, messaggi non modificabili, limite di 20 messaggi al minuto. Eliminazione: l'autore, oppure rappresentanti e moderatori chat solo nella chat di classe, con traccia nel registro. Le chat si creano solo con `start_direct_chat` |
| Calendario esterno | `calendar_feeds`: token casuale di 64 caratteri per utente, leggibile solo dal proprietario, rigenerabile e disattivabile; la funzione `calendar-feed` risponde solo con token valido di un utente approvato (altrimenti 404 uniforme), espone soltanto contenuti già visibili alla classe e nessun dato personale (completamenti, email, chat) |
| Upload pericolosi | Bucket **privato**, tipi MIME consentiti e dimensione massima sia nel bucket sia nella tabella `files`; nomi file normalizzati; percorso validato da regex; download solo con URL firmati di 5 minuti |
| Foto profilo | Bucket privato `avatars` (JPEG/PNG/WebP, max 2 MB), URL firmati di 1 ora, scrittura solo nella propria cartella e solo da utenti approvati e non bloccati. I rappresentanti rimuovono/bloccano le foto degli studenti, solo gli amministratori quelle di rappresentanti e amministratori; ogni azione è nel registro |
| Notifiche false | Le notifiche sono create solo da trigger/funzioni; il client può solo segnarle come lette. Le notifiche di prova sono limitate (3 al minuto) |
| Manomissione del registro | `audit_logs` non ha permessi di scrittura per gli utenti; è popolato da trigger `SECURITY DEFINER` |
| Funzioni SQL esposte | Il permesso EXECUTE predefinito è revocato per tutte le funzioni; viene concesso solo a quelle pensate per il client. Tutte le funzioni `SECURITY DEFINER` hanno `search_path` vuoto |
| Ricerca | `search_content` è `SECURITY INVOKER` (rispetta RLS) ed esegue l'escape dei caratteri jolly |

## Segreti

| Segreto | Dove sta | Mai in |
| --- | --- | --- |
| Service role / secret key | disponibile automaticamente nelle Edge Functions | frontend, repository, Variables di GitHub |
| Chiave privata VAPID | Secrets delle Edge Functions | frontend, repository |
| Chiave API email | Secrets delle Edge Functions | frontend, repository |
| `DISPATCH_SECRET` | Secrets delle Edge Functions + Vault del database | frontend, repository |
| Password del database | password manager; eventuale secret GitHub `SUPABASE_DB_PASSWORD` | repository |

Il frontend contiene solo l'URL del progetto, la chiave *publishable/anon* e la chiave **pubblica** VAPID, che sono pubbliche per progettazione.

## Edge Functions

- `dispatch-notifications`: accetta solo il `DISPATCH_SECRET` (confronto a tempo costante) oppure il JWT di un utente **approvato**; elabora esclusivamente notifiche già in coda, quindi un utente non può inviare messaggi arbitrari.
- `admin-users`: accetta solo amministratori; non permette di eliminare amministratori o sé stessi; ogni operazione è registrata.
- CORS limitabile all'origine dell'app con `ALLOWED_ORIGIN`.

## Frontend

- Nessun `dangerouslySetInnerHTML`: i testi degli utenti sono renderizzati come testo; i link vengono riconosciuti solo se `http(s)` e aperti con `rel="noopener noreferrer"`.
- Anteprime PDF/immagini da URL firmati temporanei; nessun URL pubblico permanente.
- Il service worker non mette mai in cache le risposte dell'API.
- Sessione salvata nel `localStorage` del browser (standard di Supabase); "Esci da tutti i dispositivi" revoca tutti i refresh token.

## Test di sicurezza

`npm run test:db` applica le migrazioni a un PostgreSQL reale e verifica, tra l'altro: impossibilità di auto-promuoversi, isolamento dei dati personali, blocco degli utenti in attesa/sospesi, voti anonimi illeggibili, validazione dei file, limiti delle notifiche di prova, immutabilità del registro. I test girano a ogni push nella CI.

## Checklist prima della messa in produzione

- [ ] Conferma email attiva e SMTP personalizzato configurato
- [ ] Site URL e Redirect URLs limitati al dominio dell'app
- [ ] `ALLOWED_ORIGIN` impostato sull'origine di GitHub Pages
- [ ] Nessun segreto nelle Variables di GitHub (solo valori `VITE_*` pubblici)
- [ ] Registrazioni chiuse quando tutta la classe si è iscritta (Impostazioni)
- [ ] Protezione da password compromesse attiva (se disponibile nel piano)
- [ ] Almeno due amministratori, per non perdere l'accesso
