-- =============================================================================
-- Privilegi del ruolo service_role
--  Le Edge Functions (admin-users, dispatch-notifications) usano la chiave
--  service_role, che bypassa le RLS ma ha comunque bisogno dei privilegi sulle
--  tabelle. In alcuni progetti non li aveva ("permission denied for table
--  profiles"). Il ruolo non è mai esposto al browser: la chiave resta solo nei
--  segreti delle funzioni.
-- =============================================================================
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
