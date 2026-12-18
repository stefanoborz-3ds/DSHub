-- =============================================================================
-- Materiali caricati da tutti gli utenti approvati
--  * chiunque sia approvato può caricare materiali autonomi (appunti, ecc.);
--    gli allegati di compiti/eventi/comunicazioni restano ai rappresentanti
--  * ognuno modifica ed elimina i PROPRI materiali
--  * rappresentanti e amministratori possono eliminare/modificare qualsiasi
--    materiale non idoneo (l'operazione resta nel registro attività)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Tabella files
-- ---------------------------------------------------------------------------
drop policy files_insert on public.files;
drop policy files_update on public.files;
drop policy files_delete on public.files;

create policy files_insert on public.files for insert to authenticated
  with check (
    (select public.is_rep())
    or (
      (select public.is_approved())
      and assignment_id is null and event_id is null and announcement_id is null
    )
  );

create policy files_update on public.files for update to authenticated
  using (uploaded_by = (select auth.uid()) and (select public.is_approved()) or (select public.is_rep()))
  with check (
    (select public.is_rep())
    or (uploaded_by = (select auth.uid()) and assignment_id is null and event_id is null and announcement_id is null)
  );

create policy files_delete on public.files for delete to authenticated
  using (
    (uploaded_by = (select auth.uid()) and (select public.is_approved()))
    or (select public.is_rep())
  );

-- Un utente non può "appropriarsi" dell'oggetto che un altro ha appena caricato
create or replace function public.validate_file_row()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_max_mb integer;
begin
  if not public.allowed_file_mime(new.mime_type) then
    raise exception 'Tipo di file non consentito: %', new.mime_type using errcode = '22023';
  end if;
  select s.max_upload_mb into v_max_mb from public.class_settings s where s.id;
  if new.size_bytes > coalesce(v_max_mb, 20)::bigint * 1024 * 1024 then
    raise exception 'Il file supera il limite di % MB', v_max_mb using errcode = '22023';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'class-files' and o.name = new.storage_path
      and (o.owner is null or auth.uid() is null or o.owner = auth.uid())
  ) then
    raise exception 'File non trovato nello storage' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage (bucket privato class-files)
--  * caricamento: utenti approvati, solo con percorso "<uuid>/<nome-file>"
--  * eliminazione: rappresentanti/amministratori, oppure l'autore per i file
--    che non risultano più (o non ancora) registrati nella tabella files
-- ---------------------------------------------------------------------------
drop policy "class_files_insert" on storage.objects;
drop policy "class_files_delete" on storage.objects;

create policy "class_files_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'class-files'
    and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,150}$'
    and (select public.is_approved())
  );

create policy "class_files_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'class-files'
    and (
      (select public.is_rep())
      or (
        owner = (select auth.uid())
        and not exists (select 1 from public.files f where f.storage_path = objects.name)
      )
    )
  );
