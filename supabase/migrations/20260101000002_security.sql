-- =============================================================================
-- Sicurezza: funzioni di autorizzazione, trigger di tracciamento, RLS
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Funzioni di autorizzazione (usate dalle policy RLS).
-- SECURITY DEFINER: leggono profiles senza ricorsione RLS.
-- ---------------------------------------------------------------------------
create or replace function public.current_user_role()
returns public.user_role
language sql stable security definer set search_path = ''
as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.status = 'approved'
$$;

create or replace function public.is_approved()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'approved'
  )
$$;

create or replace function public.is_rep()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'approved'
      and p.role in ('representative', 'admin')
  )
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'approved' and p.role = 'admin'
  )
$$;

-- ---------------------------------------------------------------------------
-- Registro attività
-- ---------------------------------------------------------------------------
create or replace function public.write_audit(
  p_action text, p_entity_type text, p_entity_id text, p_summary text, p_details jsonb default '{}'::jsonb
) returns void
language sql security definer set search_path = ''
as $$
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, summary, details)
  values (auth.uid(), p_action, p_entity_type, p_entity_id, left(p_summary, 300), coalesce(p_details, '{}'::jsonb));
$$;

-- Trigger generico di audit per le tabelle di contenuto
create or replace function public.audit_row_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_row     jsonb;
  v_summary text;
  v_changed text[];
begin
  if tg_op = 'DELETE' then v_row := to_jsonb(old); else v_row := to_jsonb(new); end if;
  v_summary := coalesce(v_row ->> 'title', v_row ->> 'name', v_row ->> 'app_name', '');

  if tg_op = 'UPDATE' then
    select array_agg(n.key order by n.key) into v_changed
    from jsonb_each(to_jsonb(new)) n
    join jsonb_each(to_jsonb(old)) o using (key)
    where n.value is distinct from o.value
      and n.key not in ('updated_at', 'updated_by', 'vote_count', 'voters_count');
    if v_changed is null then
      return null; -- nessuna modifica rilevante
    end if;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, summary, details)
  values (
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    v_row ->> 'id',
    left(v_summary, 300),
    case when tg_op = 'UPDATE' then jsonb_build_object('changed', to_jsonb(v_changed)) else '{}'::jsonb end
  );
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Timestamp e autore: impostati dal database, mai dal client
-- ---------------------------------------------------------------------------
create or replace function public.stamp_row()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    if auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
    new.updated_by := coalesce(auth.uid(), new.created_by);
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    -- Aggiornamenti dei soli contatori (es. voti) non cambiano autore/data
    if (to_jsonb(new) - array['updated_at', 'updated_by', 'voters_count'])
       = (to_jsonb(old) - array['updated_at', 'updated_by', 'voters_count']) then
      new.updated_at := old.updated_at;
      new.updated_by := old.updated_by;
      return new;
    end if;
    new.updated_at := now();
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;
  return new;
end;
$$;

create or replace function public.stamp_file()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    if auth.uid() is not null then new.uploaded_by := auth.uid(); end if;
  else
    new.created_at := old.created_at;
    new.uploaded_by := old.uploaded_by;
    new.storage_path := old.storage_path;
    new.mime_type := old.mime_type;
    new.size_bytes := old.size_bytes;
  end if;
  return new;
end;
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['subjects', 'assignments', 'events', 'announcements', 'polls'] loop
    execute format('create trigger stamp_row before insert or update on public.%I
                    for each row execute function public.stamp_row()', t);
    execute format('create trigger audit_row after insert or update or delete on public.%I
                    for each row execute function public.audit_row_change()', t);
  end loop;
end $$;

create trigger stamp_file before insert or update on public.files
  for each row execute function public.stamp_file();
create trigger audit_row after insert or update or delete on public.files
  for each row execute function public.audit_row_change();

create trigger touch_updated_at before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger touch_updated_at before update on public.notification_preferences
  for each row execute function public.touch_updated_at();

create or replace function public.stamp_settings()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger stamp_settings before update on public.class_settings
  for each row execute function public.stamp_settings();
create trigger audit_row after update on public.class_settings
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------------
-- Protezione dei campi sensibili del profilo (difesa in profondità oltre ai
-- GRANT per colonna): ruolo, stato ed email cambiano solo tramite funzioni
-- privilegiate (che girano come proprietario, non come "authenticated").
-- ---------------------------------------------------------------------------
create or replace function public.guard_profile_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.role is distinct from old.role
       or new.status is distinct from old.status
       or new.email is distinct from old.email
       or new.email_verified is distinct from old.email_verified
       or new.status_reason is distinct from old.status_reason
       or new.status_changed_at is distinct from old.status_changed_at
       or new.status_changed_by is distinct from old.status_changed_by
       or new.id is distinct from old.id
       or new.created_at is distinct from old.created_at then
      raise exception 'Non puoi modificare questi campi del profilo' using errcode = '42501';
    end if;
  end if;
  new.full_name := regexp_replace(btrim(new.full_name), '\s+', ' ', 'g');
  return new;
end;
$$;
create trigger guard_profile_update before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------------
-- Creazione automatica del profilo alla registrazione.
-- Il ruolo è SEMPRE 'student' e lo stato SEMPRE 'pending': i metadati inviati
-- dal client (raw_user_meta_data) vengono usati solo per il nome.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
  v_open boolean;
begin
  select s.registrations_open into v_open from public.class_settings s where s.id;
  if not coalesce(v_open, true) then
    raise exception 'Le registrazioni sono momentaneamente chiuse' using errcode = 'P0001';
  end if;

  v_name := regexp_replace(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '\s+', ' ', 'g');
  if char_length(v_name) < 2 then
    v_name := split_part(coalesce(new.email, ''), '@', 1);
  end if;
  if char_length(v_name) < 2 then
    v_name := 'Studente';
  end if;

  insert into public.profiles (id, email, full_name, email_verified)
  values (new.id, coalesce(new.email, ''), left(v_name, 100), new.email_confirmed_at is not null);

  insert into public.notification_preferences (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_updated()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles p
     set email = coalesce(new.email, p.email),
         email_verified = (new.email_confirmed_at is not null)
   where p.id = new.id
     and (p.email is distinct from coalesce(new.email, p.email)
          or p.email_verified is distinct from (new.email_confirmed_at is not null));
  return new;
end;
$$;

create trigger on_auth_user_updated
  after update of email, email_confirmed_at on auth.users
  for each row execute function public.handle_user_updated();

-- ---------------------------------------------------------------------------
-- Integrità dei file: l'oggetto deve esistere nel bucket privato, il tipo deve
-- essere consentito e la dimensione entro il limite configurato.
-- ---------------------------------------------------------------------------
create or replace function public.allowed_file_mime(p_mime text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_mime = any (array[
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
  ])
$$;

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
  ) then
    raise exception 'File non trovato nello storage' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger validate_file_row before insert on public.files
  for each row execute function public.validate_file_row();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles                 enable row level security;
alter table public.class_settings           enable row level security;
alter table public.subjects                 enable row level security;
alter table public.assignments              enable row level security;
alter table public.assignment_completions   enable row level security;
alter table public.events                   enable row level security;
alter table public.announcements            enable row level security;
alter table public.announcement_reads       enable row level security;
alter table public.polls                    enable row level security;
alter table public.poll_options             enable row level security;
alter table public.poll_votes               enable row level security;
alter table public.files                    enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.notifications            enable row level security;
alter table public.push_subscriptions       enable row level security;
alter table public.audit_logs               enable row level security;

-- profiles --------------------------------------------------------------------
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_rep())
    or (status = 'approved' and (select public.is_approved()))
  );
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- class_settings: leggibili da tutti (nome app/classe nella pagina di login) --
create policy class_settings_select on public.class_settings for select to anon, authenticated
  using (true);
create policy class_settings_update on public.class_settings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Contenuti della classe: lettura per approvati, scrittura per rappresentanti --
do $$
declare t text;
begin
  foreach t in array array['subjects', 'assignments', 'events', 'announcements', 'polls', 'files'] loop
    execute format('create policy %1$s_select on public.%1$I for select to authenticated
                    using ((select public.is_approved()))', t);
    execute format('create policy %1$s_insert on public.%1$I for insert to authenticated
                    with check ((select public.is_rep()))', t);
    execute format('create policy %1$s_update on public.%1$I for update to authenticated
                    using ((select public.is_rep())) with check ((select public.is_rep()))', t);
    execute format('create policy %1$s_delete on public.%1$I for delete to authenticated
                    using ((select public.is_rep()))', t);
  end loop;
end $$;

-- Le opzioni dei sondaggi si modificano solo tramite le funzioni dedicate.
create policy poll_options_select on public.poll_options for select to authenticated
  using ((select public.is_approved()));

-- Completamenti: ognuno vede e gestisce SOLO i propri -------------------------
create policy completions_select on public.assignment_completions for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved()));
create policy completions_insert on public.assignment_completions for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_approved()));
create policy completions_delete on public.assignment_completions for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved()));

-- Conferme di lettura: ognuno vede/crea solo le proprie ------------------------
create policy reads_select on public.announcement_reads for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved()));
create policy reads_insert on public.announcement_reads for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_approved()));

-- Voti: ognuno vede solo i propri; si vota tramite cast_vote() ---------------
create policy votes_select_own on public.poll_votes for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved()));

-- Preferenze di notifica ------------------------------------------------------
create policy prefs_select on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy prefs_insert on public.notification_preferences for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy prefs_update on public.notification_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Notifiche in-app ------------------------------------------------------------
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) and in_app);
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Sottoscrizioni push ---------------------------------------------------------
create policy push_select on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy push_delete on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- Registro attività: solo rappresentanti e amministratori ---------------------
create policy audit_select on public.audit_logs for select to authenticated
  using ((select public.is_rep()));

-- ---------------------------------------------------------------------------
-- Privilegi su tabelle e colonne (Supabase concede di default tutto ad anon e
-- authenticated: li restringiamo esplicitamente).
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select on public.class_settings to anon;

revoke all on all tables in schema public from authenticated;
grant select on
  public.class_settings, public.subjects, public.assignments, public.assignment_completions,
  public.events, public.announcements, public.announcement_reads, public.polls,
  public.poll_options, public.poll_votes, public.files, public.notification_preferences,
  public.push_subscriptions, public.audit_logs
to authenticated;
grant insert, update, delete on
  public.subjects, public.assignments, public.events, public.announcements, public.polls
to authenticated;
grant insert, delete on public.assignment_completions to authenticated;
grant insert on public.announcement_reads to authenticated;
grant insert (name, description, subject_id, category, storage_path, mime_type, size_bytes,
              assignment_id, event_id, announcement_id) on public.files to authenticated;
grant update (name, description, subject_id, category, assignment_id, event_id, announcement_id)
  on public.files to authenticated;
grant delete on public.files to authenticated;
grant delete on public.push_subscriptions to authenticated;
grant insert, update on public.notification_preferences to authenticated;
grant update (app_name, class_name, school_name, school_year, registrations_open,
              email_notifications_enabled, max_upload_mb) on public.class_settings to authenticated;

-- profiles: l'email non è leggibile dai compagni; solo il nome è modificabile.
grant select (id, full_name, role, status, email_verified, status_reason, status_changed_at, created_at, updated_at)
  on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

-- notifications: il client può solo segnare come lette.
grant select (id, user_id, kind, category, title, body, url, priority, entity_type, entity_id,
              in_app, read_at, created_at, push_status, push_sent_at, email_status, email_sent_at)
  on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
