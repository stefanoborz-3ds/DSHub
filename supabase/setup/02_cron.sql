-- =============================================================================
-- PROMEMORIA E INVIO NOTIFICHE PROGRAMMATI (pg_cron + pg_net)
-- -----------------------------------------------------------------------------
-- Prerequisiti:
--   * Edge Function "dispatch-notifications" pubblicata (vedi docs/SETUP.md)
--   * Secret DISPATCH_SECRET impostato sulla funzione (stesso valore usato qui)
-- Eseguire UNA volta nel SQL Editor dopo aver sostituito i due valori.
-- =============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Valori conservati cifrati nel Vault di Supabase (mai nel codice)
select vault.create_secret('https://TUO-PROGETTO.supabase.co', 'agenda_project_url');
select vault.create_secret('INCOLLA-QUI-LO-STESSO-DISPATCH_SECRET', 'agenda_dispatch_secret');

-- Ogni minuto: genera i promemoria in SQL e, solo se ci sono invii in coda,
-- chiama la Edge Function che spedisce push ed email.
select cron.schedule(
  'agenda-notifiche',
  '* * * * *',
  $$
  select public.generate_reminders();
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'agenda_project_url')
           || '/functions/v1/dispatch-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-dispatch-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'agenda_dispatch_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 15000
  )
  where public.has_pending_deliveries();
  $$
);

-- Ogni notte alle 03:15 (UTC): elimina le notifiche più vecchie di 120 giorni
select cron.schedule('agenda-pulizia', '15 3 * * *', $$ select public.cleanup_old_notifications(); $$);

-- Verifica:   select * from cron.job;
-- Esecuzioni: select * from cron.job_run_details order by start_time desc limit 20;
-- Rimozione:  select cron.unschedule('agenda-notifiche');
