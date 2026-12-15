-- =============================================================================
-- Notifiche: generazione (trigger), promemoria programmati, coda di invio
-- -----------------------------------------------------------------------------
-- Ogni evento genera UNA riga in public.notifications per ciascun destinatario.
-- La riga contiene:
--   * in_app        -> visibile nel centro notifiche dell'app
--   * push_status   -> 'queued' se l'utente vuole le push, poi 'sent'/'failed'
--   * email_status  -> 'queued' se l'utente vuole le email, poi 'sent'/'failed'
-- 'sent' significa "accettata dal servizio push/email", NON "consegnata":
-- la consegna effettiva al dispositivo non è verificabile.
-- L'invio vero e proprio è fatto dalla Edge Function dispatch-notifications.
-- =============================================================================

-- Prossimo istante utile dentro la fascia oraria scelta dall'utente (Europe/Rome)
create or replace function public.next_delivery_time(p_start time, p_end time, p_at timestamptz)
returns timestamptz
language plpgsql stable set search_path = ''
as $$
declare
  v_local timestamp := p_at at time zone 'Europe/Rome';
  v_time  time := v_local::time;
  v_day   date := v_local::date;
begin
  if p_start = p_end then
    return p_at;                                     -- sempre consentito
  elsif p_start < p_end then                         -- es. 07:00 - 22:00
    if v_time >= p_start and v_time < p_end then return p_at; end if;
    if v_time < p_start then return (v_day + p_start) at time zone 'Europe/Rome'; end if;
    return ((v_day + 1) + p_start) at time zone 'Europe/Rome';
  else                                               -- es. 20:00 - 08:00 (a cavallo della notte)
    if v_time >= p_start or v_time < p_end then return p_at; end if;
    return (v_day + p_start) at time zone 'Europe/Rome';
  end if;
end;
$$;

-- La categoria è abilitata nelle preferenze dell'utente?
create or replace function public.category_enabled(np public.notification_preferences, p_category text)
returns boolean
language sql immutable set search_path = ''
as $$
  select case p_category
    when 'homework'     then np.notify_homework
    when 'test'         then np.notify_tests
    when 'oral'         then np.notify_orals
    when 'event'        then np.notify_events
    when 'deadline'     then np.notify_deadlines
    when 'announcement' then np.notify_announcements
    when 'poll'         then np.notify_polls
    else true
  end
$$;

create or replace function public.kind_label(p_category text)
returns text
language sql immutable set search_path = ''
as $$
  select case p_category
    when 'homework' then 'Compito'
    when 'test'     then 'Verifica'
    when 'oral'     then 'Interrogazione'
    when 'event'    then 'Evento'
    when 'deadline' then 'Scadenza'
    else 'Elemento'
  end
$$;

create or replace function public.format_rome(p_at timestamptz, p_all_day boolean)
returns text
language sql stable set search_path = ''
as $$
  select case when p_all_day
    then to_char(p_at at time zone 'Europe/Rome', 'DD/MM/YYYY')
    else to_char(p_at at time zone 'Europe/Rome', 'DD/MM/YYYY "alle" HH24:MI')
  end
$$;

-- ---------------------------------------------------------------------------
-- Accoda una notifica per tutti i membri approvati secondo le loro preferenze.
--   p_is_change: true per modifiche/cancellazioni (preferenza notify_changes)
--   p_agenda:    true per compiti/verifiche/eventi (preferenza notify_immediately)
-- Le notifiche URGENTI ignorano categorie, preferenze e fascia oraria e sono
-- sempre visibili in-app; rispettano solo i canali push/email scelti.
-- ---------------------------------------------------------------------------
create or replace function public.notify_members(
  p_kind text, p_category text, p_title text, p_body text, p_url text,
  p_entity_type text, p_entity_id uuid, p_priority text,
  p_is_change boolean, p_agenda boolean, p_actor uuid
) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.notifications (
    user_id, kind, category, title, body, url, priority, entity_type, entity_id,
    in_app, deliver_after, push_status, email_status)
  select
    p.id, p_kind, p_category, left(p_title, 300), left(coalesce(p_body, ''), 1000), p_url,
    p_priority, p_entity_type, p_entity_id,
    (np.in_app_enabled or p_priority = 'urgent'),
    case when p_priority = 'urgent' then now()
         else public.next_delivery_time(np.window_start, np.window_end, now()) end,
    case when np.push_enabled then 'queued' else 'skipped' end::public.delivery_status,
    case when np.email_enabled and s.email_notifications_enabled then 'queued' else 'skipped' end::public.delivery_status
  from public.profiles p
  join public.notification_preferences np on np.user_id = p.id
  cross join public.class_settings s
  where p.status = 'approved'
    and p.id is distinct from p_actor
    and (
      p_priority = 'urgent'
      or (
        public.category_enabled(np, p_category)
        and (case when p_is_change then np.notify_changes
                  when p_agenda then np.notify_immediately
                  else true end)
        and (np.in_app_enabled or np.push_enabled or (np.email_enabled and s.email_notifications_enabled))
      )
    );
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Notifica allo staff (rappresentanti e amministratori)
create or replace function public.notify_staff(
  p_kind text, p_title text, p_body text, p_url text, p_entity_type text, p_entity_id uuid
) returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (
    user_id, kind, category, title, body, url, priority, entity_type, entity_id,
    in_app, deliver_after, push_status, email_status)
  select p.id, p_kind, 'admin', p_title, coalesce(p_body, ''), p_url, 'high', p_entity_type, p_entity_id,
         true,
         public.next_delivery_time(np.window_start, np.window_end, now()),
         case when np.push_enabled then 'queued' else 'skipped' end::public.delivery_status,
         case when np.email_enabled and s.email_notifications_enabled then 'queued' else 'skipped' end::public.delivery_status
  from public.profiles p
  join public.notification_preferences np on np.user_id = p.id
  cross join public.class_settings s
  where p.status = 'approved' and p.role in ('representative', 'admin');
$$;

-- Notifica a un singolo utente (es. esito della registrazione)
create or replace function public.notify_user(
  p_user uuid, p_kind text, p_title text, p_body text, p_url text, p_priority text default 'high'
) returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (
    user_id, kind, category, title, body, url, priority, in_app, deliver_after, push_status, email_status)
  select np.user_id, p_kind, 'account', p_title, coalesce(p_body, ''), p_url, p_priority, true, now(),
         case when np.push_enabled then 'queued' else 'skipped' end::public.delivery_status,
         case when np.email_enabled and s.email_notifications_enabled then 'queued' else 'skipped' end::public.delivery_status
  from public.notification_preferences np
  cross join public.class_settings s
  where np.user_id = p_user;
$$;

-- Annulla gli invii ancora in coda relativi a un elemento (es. promemoria di un
-- compito cancellato o spostato)
create or replace function public.cancel_queued_for_entity(p_entity uuid, p_kinds text[])
returns void
language sql security definer set search_path = ''
as $$
  update public.notifications
     set push_status  = case when push_status  = 'queued' then 'skipped'::public.delivery_status else push_status end,
         email_status = case when email_status = 'queued' then 'skipped'::public.delivery_status else email_status end,
         push_error   = case when push_status  = 'queued' then 'Annullata: elemento modificato o eliminato' else push_error end
   where entity_id = p_entity and kind = any (p_kinds)
     and (push_status = 'queued' or email_status = 'queued');
$$;

-- ---------------------------------------------------------------------------
-- Trigger: compiti / verifiche / interrogazioni
-- ---------------------------------------------------------------------------
create or replace function public.on_assignment_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_subject text;
  v_label   text;
  v_body    text;
begin
  if tg_op = 'DELETE' then
    v_label := public.kind_label(old.kind::text);
    perform public.cancel_queued_for_entity(old.id, array['reminder', 'new_item', 'item_updated']);
    perform public.notify_members('item_deleted', old.kind::text,
      'Cancellato · ' || v_label || ': ' || old.title,
      'Era previsto per il ' || public.format_rome(old.due_at, old.all_day),
      '/compiti', 'assignment', old.id, 'normal', true, true, auth.uid());
    return old;
  end if;

  select s.name into v_subject from public.subjects s where s.id = new.subject_id;
  v_label := public.kind_label(new.kind::text);
  v_body  := coalesce(v_subject || ' · ', '') || 'Scadenza: ' || public.format_rome(new.due_at, new.all_day);

  if tg_op = 'INSERT' then
    perform public.notify_members('new_item', new.kind::text,
      'Nuovo: ' || lower(v_label) || ' — ' || new.title, v_body,
      '/compiti/' || new.id, 'assignment', new.id,
      case when new.priority = 'high' then 'high' else 'normal' end, false, true, auth.uid());
  elsif (new.title, new.description, new.due_at, new.kind, new.subject_id, new.all_day)
        is distinct from (old.title, old.description, old.due_at, old.kind, old.subject_id, old.all_day) then
    if new.due_at is distinct from old.due_at then
      perform public.cancel_queued_for_entity(new.id, array['reminder']);
    end if;
    perform public.notify_members('item_updated', new.kind::text,
      'Aggiornato · ' || v_label || ': ' || new.title,
      case when new.due_at is distinct from old.due_at
           then 'Nuova scadenza: ' || public.format_rome(new.due_at, new.all_day)
           else v_body end,
      '/compiti/' || new.id, 'assignment', new.id, 'normal', true, true, auth.uid());
  end if;
  return new;
end;
$$;
create trigger notify_assignment after insert or update or delete on public.assignments
  for each row execute function public.on_assignment_change();

-- ---------------------------------------------------------------------------
-- Trigger: eventi e scadenze
-- ---------------------------------------------------------------------------
create or replace function public.on_event_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_label text;
  v_body  text;
begin
  if tg_op = 'DELETE' then
    v_label := public.kind_label(old.kind::text);
    perform public.cancel_queued_for_entity(old.id, array['reminder', 'new_item', 'item_updated']);
    perform public.notify_members('item_deleted', old.kind::text,
      'Annullato · ' || v_label || ': ' || old.title,
      'Era previsto per il ' || public.format_rome(old.starts_at, old.all_day),
      '/calendario', 'event', old.id, 'normal', true, true, auth.uid());
    return old;
  end if;

  v_label := public.kind_label(new.kind::text);
  v_body  := public.format_rome(new.starts_at, new.all_day) || coalesce(' · ' || new.location, '');

  if tg_op = 'INSERT' then
    perform public.notify_members('new_item', new.kind::text,
      'Nuovo: ' || lower(v_label) || ' — ' || new.title, v_body,
      '/eventi/' || new.id, 'event', new.id,
      case when new.priority = 'high' then 'high' else 'normal' end, false, true, auth.uid());
  elsif (new.title, new.description, new.starts_at, new.ends_at, new.kind, new.location, new.all_day)
        is distinct from (old.title, old.description, old.starts_at, old.ends_at, old.kind, old.location, old.all_day) then
    if new.starts_at is distinct from old.starts_at then
      perform public.cancel_queued_for_entity(new.id, array['reminder']);
    end if;
    perform public.notify_members('item_updated', new.kind::text,
      'Aggiornato · ' || v_label || ': ' || new.title, v_body,
      '/eventi/' || new.id, 'event', new.id, 'normal', true, true, auth.uid());
  end if;
  return new;
end;
$$;
create trigger notify_event after insert or update or delete on public.events
  for each row execute function public.on_event_change();

-- ---------------------------------------------------------------------------
-- Trigger: comunicazioni (le urgenti hanno priorità massima)
-- ---------------------------------------------------------------------------
create or replace function public.on_announcement_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_priority text;
  v_preview  text;
begin
  v_priority := case new.priority when 'urgent' then 'urgent' when 'important' then 'high' else 'normal' end;
  v_preview  := left(regexp_replace(new.body, '\s+', ' ', 'g'), 180);

  if tg_op = 'INSERT' then
    perform public.notify_members(
      case when new.priority = 'urgent' then 'urgent_announcement' else 'announcement' end,
      'announcement',
      case new.priority when 'urgent' then 'URGENTE: ' when 'important' then 'Importante: ' else '' end || new.title,
      v_preview, '/comunicazioni/' || new.id, 'announcement', new.id, v_priority, false, false, auth.uid());
  elsif new.priority = 'urgent' and old.priority <> 'urgent' then
    -- Una comunicazione promossa a urgente viene notificata come tale
    perform public.notify_members('urgent_announcement', 'announcement', 'URGENTE: ' || new.title,
      v_preview, '/comunicazioni/' || new.id, 'announcement', new.id, 'urgent', false, false, auth.uid());
  elsif (new.title, new.body, new.event_date) is distinct from (old.title, old.body, old.event_date) then
    perform public.notify_members('item_updated', 'announcement', 'Comunicazione aggiornata: ' || new.title,
      v_preview, '/comunicazioni/' || new.id, 'announcement', new.id, v_priority, true, false, auth.uid());
  end if;
  return new;
end;
$$;
create trigger notify_announcement after insert or update on public.announcements
  for each row execute function public.on_announcement_change();

-- ---------------------------------------------------------------------------
-- Trigger: sondaggi
-- ---------------------------------------------------------------------------
create or replace function public.on_poll_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.notify_members('poll', 'poll', 'Nuovo sondaggio: ' || new.title,
    case when new.closes_at is not null
         then 'Chiude il ' || public.format_rome(new.closes_at, false)
         else 'Partecipa dall''app' end,
    '/sondaggi/' || new.id, 'poll', new.id, 'normal', false, false, auth.uid());
  return new;
end;
$$;
create trigger notify_poll after insert on public.polls
  for each row execute function public.on_poll_insert();

-- ---------------------------------------------------------------------------
-- Trigger: nuove registrazioni (dopo la verifica dell'email) -> staff
-- ---------------------------------------------------------------------------
create or replace function public.on_profile_verified()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'pending' and new.email_verified
     and (tg_op = 'INSERT' or not old.email_verified) then
    perform public.notify_staff('registration_request',
      'Nuova richiesta di registrazione',
      new.full_name || ' attende l''approvazione',
      '/admin/utenti', 'profile', new.id);
  end if;
  return new;
end;
$$;
create trigger notify_registration after insert or update of email_verified on public.profiles
  for each row execute function public.on_profile_verified();

-- ---------------------------------------------------------------------------
-- Promemoria programmati. Eseguita ogni minuto da pg_cron (vedi
-- supabase/setup/02_cron.sql). Idempotente grazie a dedupe_key.
-- I promemoria non vengono generati per i compiti già completati dall'utente.
-- ---------------------------------------------------------------------------
create or replace function public.offset_label(p_minutes integer)
returns text
language sql immutable set search_path = ''
as $$
  select case p_minutes
    when 15 then 'tra 15 minuti'
    when 60 then 'tra 1 ora'
    when 1440 then 'tra 24 ore'
    when 2880 then 'tra 48 ore'
    when 10080 then 'tra 7 giorni'
    else 'a breve'
  end
$$;

create or replace function public.generate_reminders()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  with items as (
    select 'assignment'::text as entity_type, a.id, a.kind::text as category, a.title,
           a.due_at as at_time, a.all_day, '/compiti/' || a.id as url, s.name as subject_name
    from public.assignments a
    left join public.subjects s on s.id = a.subject_id
    where a.due_at > now() and a.due_at <= now() + interval '7 days 1 hour'
    union all
    select 'event', e.id, e.kind::text, e.title, e.starts_at, e.all_day, '/eventi/' || e.id, s.name
    from public.events e
    left join public.subjects s on s.id = e.subject_id
    where e.starts_at > now() and e.starts_at <= now() + interval '7 days 1 hour'
  ),
  candidates as (
    select p.id as user_id, np, i.*, o.minutes,
           public.next_delivery_time(np.window_start, np.window_end, now()) as deliver_at
    from public.profiles p
    join public.notification_preferences np on np.user_id = p.id
    cross join lateral unnest(np.reminder_offsets) as o(minutes)
    join items i
      on i.at_time - make_interval(mins => o.minutes) <= now()
     and i.at_time - make_interval(mins => o.minutes) > now() - interval '1 hour'
    where p.status = 'approved'
      and public.category_enabled(np, i.category)
      and not exists (
        select 1 from public.assignment_completions c
        where i.entity_type = 'assignment' and c.assignment_id = i.id and c.user_id = p.id)
  )
  insert into public.notifications (
    user_id, kind, category, title, body, url, priority, entity_type, entity_id,
    in_app, deliver_after, push_status, email_status, dedupe_key)
  select c.user_id, 'reminder', c.category,
         'Promemoria (' || public.offset_label(c.minutes) || '): ' || c.title,
         coalesce(c.subject_name || ' · ', '') || public.kind_label(c.category) || ' · '
           || public.format_rome(c.at_time, c.all_day),
         c.url, 'normal', c.entity_type, c.id,
         (c.np).in_app_enabled,
         c.deliver_at,
         case when (c.np).push_enabled and c.deliver_at < c.at_time then 'queued' else 'skipped' end::public.delivery_status,
         case when (c.np).email_enabled and s.email_notifications_enabled and c.deliver_at < c.at_time
              then 'queued' else 'skipped' end::public.delivery_status,
         'reminder:' || c.id || ':' || c.minutes || ':' || c.user_id || ':' || extract(epoch from c.at_time)::bigint
  from candidates c
  cross join public.class_settings s
  where (c.np).in_app_enabled or (c.np).push_enabled or ((c.np).email_enabled and s.email_notifications_enabled)
  on conflict (dedupe_key) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Coda di invio (usata SOLO dalla Edge Function con chiave service_role)
-- ---------------------------------------------------------------------------
create or replace function public.has_pending_deliveries()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.notifications n
    where (n.push_status = 'queued' or n.email_status = 'queued')
      and n.deliver_after <= now()
      and (n.locked_until is null or n.locked_until < now())
  )
$$;

create or replace function public.claim_deliveries(p_limit integer default 100)
returns table (
  id uuid, user_id uuid, kind text, title text, body text, url text, priority text,
  push_status public.delivery_status, email_status public.delivery_status, push_attempts integer
)
language sql security definer set search_path = ''
as $$
  update public.notifications n
     set locked_until = now() + interval '2 minutes'
   where n.id in (
     select q.id from public.notifications q
     where (q.push_status = 'queued' or q.email_status = 'queued')
       and q.deliver_after <= now()
       and (q.locked_until is null or q.locked_until < now())
     order by (q.priority = 'urgent') desc, q.created_at
     limit greatest(1, least(p_limit, 500))
     for update skip locked)
  returning n.id, n.user_id, n.kind, n.title, n.body, n.url, n.priority,
            n.push_status, n.email_status, n.push_attempts;
$$;

-- Pulizia periodica
create or replace function public.cleanup_old_notifications()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  delete from public.notifications
   where created_at < now() - interval '120 days'
     and push_status <> 'queued' and email_status <> 'queued';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
