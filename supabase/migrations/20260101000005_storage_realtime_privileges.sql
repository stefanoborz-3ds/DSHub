-- =============================================================================
-- Storage privato, Realtime e privilegi d'esecuzione delle funzioni
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Bucket PRIVATO per i materiali: nessun URL pubblico permanente.
-- I download avvengono tramite URL firmati a scadenza breve.
-- Limite di dimensione e tipi MIME applicati dal server di Storage.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'class-files', 'class-files', false, 20 * 1024 * 1024,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.oasis.opendocument.presentation',
    'application/rtf',
    'text/plain',
    'text/csv',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/heic',
    'audio/mpeg',
    'application/zip'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "class_files_select" on storage.objects for select to authenticated
  using (bucket_id = 'class-files' and (select public.is_approved()));
create policy "class_files_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'class-files' and (select public.is_rep()));
create policy "class_files_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'class-files' and (select public.is_rep()));

-- Il limite configurato dall'amministratore viene applicato anche al bucket
create or replace function public.sync_bucket_limit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.max_upload_mb is distinct from old.max_upload_mb then
    update storage.buckets
       set file_size_limit = new.max_upload_mb::bigint * 1024 * 1024
     where id = 'class-files';
  end if;
  return new;
end;
$$;
create trigger sync_bucket_limit after update of max_upload_mb on public.class_settings
  for each row execute function public.sync_bucket_limit();

-- ---------------------------------------------------------------------------
-- Realtime: le modifiche a queste tabelle vengono trasmesse ai client
-- (sempre filtrate dalle policy RLS del destinatario).
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array[
    'class_settings', 'subjects', 'assignments', 'assignment_completions', 'events',
    'announcements', 'announcement_reads', 'polls', 'poll_options', 'files', 'notifications'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Privilegi di esecuzione: Supabase concede EXECUTE su ogni nuova funzione ad
-- anon e authenticated. Revochiamo tutto e concediamo solo il necessario.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Funzioni usate dalle policy e dalle RPC dell'app
grant execute on function
  public.current_user_role(),
  public.is_approved(),
  public.is_rep(),
  public.is_admin(),
  public.admin_list_members(),
  public.approve_user(uuid),
  public.reject_user(uuid, text),
  public.set_user_status(uuid, public.account_status, text),
  public.set_user_role(uuid, public.user_role),
  public.class_member_count(),
  public.announcement_read_stats(uuid),
  public.announcement_readers(uuid),
  public.create_poll(text, text, boolean, integer, boolean, timestamptz, text[]),
  public.update_poll(uuid, text, text, boolean, integer, boolean, timestamptz, text[]),
  public.cast_vote(uuid, uuid[]),
  public.retract_vote(uuid),
  public.poll_vote_details(uuid),
  public.poll_participants(uuid),
  public.register_push_subscription(text, text, text, text),
  public.create_test_notification(),
  public.mark_all_notifications_read(),
  public.search_content(text, text[], uuid, timestamptz, timestamptz),
  public.allowed_file_mime(text),
  public.validate_poll_options(text[]),
  public.poll_has_votes(uuid)
to authenticated;

-- Funzioni della coda notifiche: solo la Edge Function (service_role)
grant execute on function
  public.generate_reminders(),
  public.has_pending_deliveries(),
  public.claim_deliveries(integer),
  public.cleanup_old_notifications()
to service_role;

-- bootstrap_first_admin: NESSUN grant. Solo il ruolo postgres (SQL Editor).
revoke execute on function public.bootstrap_first_admin(text) from service_role;
