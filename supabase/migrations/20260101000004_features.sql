-- =============================================================================
-- Funzioni applicative (RPC). Tutte verificano i permessi nel database.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- PRIMO AMMINISTRATORE
-- Eseguibile SOLO dal ruolo postgres (SQL Editor della dashboard Supabase).
-- Funziona solo se non esiste ancora alcun amministratore.
-- ---------------------------------------------------------------------------
create or replace function public.bootstrap_first_admin(p_email text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid;
  v_confirmed timestamptz;
begin
  if exists (select 1 from public.profiles where role = 'admin') then
    raise exception 'Esiste già un amministratore: usa la gestione utenti dell''app';
  end if;

  select u.id, u.email_confirmed_at into v_user, v_confirmed
  from auth.users u where lower(u.email) = lower(btrim(p_email));

  if v_user is null then
    raise exception 'Nessun utente registrato con email %', p_email;
  end if;
  if v_confirmed is null then
    raise exception 'L''utente % non ha ancora verificato l''email', p_email;
  end if;

  update public.profiles
     set role = 'admin', status = 'approved', status_changed_at = now(), email_verified = true
   where id = v_user;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, summary)
  values (null, 'bootstrap_admin', 'profile', v_user::text, 'Primo amministratore: ' || p_email);

  return 'Amministratore impostato: ' || p_email;
end;
$$;

-- ---------------------------------------------------------------------------
-- GESTIONE UTENTI
-- ---------------------------------------------------------------------------

-- Elenco completo (con email) per rappresentanti e amministratori
create or replace function public.admin_list_members()
returns table (
  id uuid, email text, full_name text, role public.user_role, status public.account_status,
  email_verified boolean, status_reason text, status_changed_at timestamptz, created_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_rep() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  return query
    select p.id, p.email, p.full_name, p.role, p.status, p.email_verified,
           p.status_reason, p.status_changed_at, p.created_at
    from public.profiles p
    order by (p.status = 'pending') desc, p.full_name;
end;
$$;

-- Approvazione (rappresentanti e amministratori)
create or replace function public.approve_user(p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_target public.profiles;
begin
  if not public.is_rep() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  select * into v_target from public.profiles where id = p_user for update;
  if not found then raise exception 'Utente non trovato'; end if;
  if v_target.status not in ('pending', 'rejected') then
    raise exception 'L''utente non è in attesa di approvazione';
  end if;
  if v_target.status = 'rejected' and not public.is_admin() then
    raise exception 'Solo un amministratore può riammettere un utente rifiutato' using errcode = '42501';
  end if;
  if not v_target.email_verified then
    raise exception 'L''utente non ha ancora verificato l''indirizzo email';
  end if;

  update public.profiles
     set status = 'approved', status_reason = null,
         status_changed_at = now(), status_changed_by = auth.uid()
   where id = p_user;

  perform public.write_audit('approve_user', 'profile', p_user::text, 'Approvato: ' || v_target.full_name);
  perform public.notify_user(p_user, 'account_status', 'Account approvato',
    'Benvenuto! Ora puoi accedere all''agenda della classe.', '/');
end;
$$;

-- Rifiuto (rappresentanti e amministratori)
create or replace function public.reject_user(p_user uuid, p_reason text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_target public.profiles;
begin
  if not public.is_rep() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  select * into v_target from public.profiles where id = p_user for update;
  if not found then raise exception 'Utente non trovato'; end if;
  if v_target.status <> 'pending' then
    raise exception 'L''utente non è in attesa di approvazione';
  end if;

  update public.profiles
     set status = 'rejected', status_reason = left(nullif(btrim(p_reason), ''), 500),
         status_changed_at = now(), status_changed_by = auth.uid()
   where id = p_user;

  perform public.write_audit('reject_user', 'profile', p_user::text, 'Rifiutato: ' || v_target.full_name,
    jsonb_build_object('reason', left(p_reason, 500)));
end;
$$;

-- Sospensione / riattivazione (solo amministratori)
create or replace function public.set_user_status(p_user uuid, p_status public.account_status, p_reason text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_target public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'Non puoi modificare lo stato del tuo account';
  end if;
  if p_status not in ('approved', 'suspended') then
    raise exception 'Stato non valido: usa approva/rifiuta per le nuove registrazioni';
  end if;
  select * into v_target from public.profiles where id = p_user for update;
  if not found then raise exception 'Utente non trovato'; end if;
  if p_status = 'approved' and not v_target.email_verified then
    raise exception 'L''utente non ha ancora verificato l''indirizzo email';
  end if;

  update public.profiles
     set status = p_status,
         status_reason = case when p_status = 'suspended' then left(nullif(btrim(p_reason), ''), 500) end,
         status_changed_at = now(), status_changed_by = auth.uid()
   where id = p_user;

  perform public.write_audit(
    case when p_status = 'suspended' then 'suspend_user' else 'reactivate_user' end,
    'profile', p_user::text, v_target.full_name, jsonb_build_object('reason', left(p_reason, 500)));

  if p_status = 'approved' then
    perform public.notify_user(p_user, 'account_status', 'Account attivo',
      'Il tuo account è stato attivato.', '/');
  end if;
end;
$$;

-- Ruoli (solo amministratori). Un admin non può cambiare il proprio ruolo:
-- così esiste sempre almeno un amministratore.
create or replace function public.set_user_role(p_user uuid, p_role public.user_role)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_target public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'Non puoi modificare il tuo ruolo';
  end if;
  select * into v_target from public.profiles where id = p_user for update;
  if not found then raise exception 'Utente non trovato'; end if;
  if v_target.status <> 'approved' then
    raise exception 'Puoi assegnare ruoli solo ad account approvati';
  end if;
  if v_target.role = p_role then return; end if;

  update public.profiles set role = p_role where id = p_user;

  perform public.write_audit('set_role', 'profile', p_user::text,
    v_target.full_name || ': ' || v_target.role || ' → ' || p_role,
    jsonb_build_object('from', v_target.role, 'to', p_role));
  perform public.notify_user(p_user, 'account_status', 'Ruolo aggiornato',
    case p_role when 'admin' then 'Ora sei amministratore.'
                when 'representative' then 'Ora sei rappresentante di classe.'
                else 'Il tuo ruolo ora è studente.' end, '/profilo');
end;
$$;

-- Numero di membri approvati (per statistiche)
create or replace function public.class_member_count()
returns integer
language sql stable security definer set search_path = ''
as $$
  select case when public.is_approved()
    then (select count(*)::integer from public.profiles where status = 'approved')
    else 0 end
$$;

-- ---------------------------------------------------------------------------
-- COMUNICAZIONI: statistiche di lettura (solo rappresentanti)
-- La conferma di lettura è un'azione esplicita dello studente, distinta
-- dall'invio della notifica.
-- ---------------------------------------------------------------------------
create or replace function public.announcement_read_stats(p_announcement uuid)
returns table (read_count integer, unread_count integer, total integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_rep() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  return query
    with members as (select id from public.profiles where status = 'approved'),
         reads as (select r.user_id from public.announcement_reads r
                   join members m on m.id = r.user_id
                   where r.announcement_id = p_announcement)
    select (select count(*) from reads)::integer,
           ((select count(*) from members) - (select count(*) from reads))::integer,
           (select count(*) from members)::integer;
end;
$$;

create or replace function public.announcement_readers(p_announcement uuid)
returns table (user_id uuid, full_name text, read_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_rep() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  return query
    select p.id, p.full_name, r.read_at
    from public.profiles p
    left join public.announcement_reads r on r.user_id = p.id and r.announcement_id = p_announcement
    where p.status = 'approved'
    order by r.read_at is null desc, p.full_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- SONDAGGI
-- ---------------------------------------------------------------------------
create or replace function public.validate_poll_options(p_options text[])
returns text[]
language plpgsql immutable set search_path = ''
as $$
declare
  v_clean text[];
begin
  select array_agg(btrim(o) order by ord) into v_clean
  from unnest(p_options) with ordinality as t(o, ord)
  where btrim(coalesce(o, '')) <> '';
  if coalesce(cardinality(v_clean), 0) < 2 then
    raise exception 'Servono almeno due risposte';
  end if;
  if cardinality(v_clean) > 20 then
    raise exception 'Massimo 20 risposte';
  end if;
  if (select count(distinct lower(x)) from unnest(v_clean) x) <> cardinality(v_clean) then
    raise exception 'Le risposte devono essere diverse tra loro';
  end if;
  return v_clean;
end;
$$;

create or replace function public.create_poll(
  p_title text, p_description text, p_allow_multiple boolean, p_max_choices integer,
  p_anonymous boolean, p_closes_at timestamptz, p_options text[]
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_opts text[];
begin
  if not public.is_rep() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  v_opts := public.validate_poll_options(p_options);
  if p_closes_at is not null and p_closes_at <= now() then
    raise exception 'La data di chiusura deve essere nel futuro';
  end if;
  if p_allow_multiple and p_max_choices is not null and p_max_choices > cardinality(v_opts) then
    raise exception 'Il numero massimo di scelte supera le risposte disponibili';
  end if;

  insert into public.polls (title, description, allow_multiple, max_choices, anonymous, closes_at)
  values (btrim(p_title), coalesce(p_description, ''), coalesce(p_allow_multiple, false),
          case when p_allow_multiple then p_max_choices end, coalesce(p_anonymous, false), p_closes_at)
  returning id into v_id;

  insert into public.poll_options (poll_id, label, position)
  select v_id, o, ord::integer from unnest(v_opts) with ordinality as t(o, ord);

  return v_id;
end;
$$;

create or replace function public.update_poll(
  p_poll uuid, p_title text, p_description text, p_allow_multiple boolean, p_max_choices integer,
  p_anonymous boolean, p_closes_at timestamptz, p_options text[] default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_poll public.polls;
  v_opts text[];
  v_has_votes boolean;
  v_current text[];
begin
  if not public.is_rep() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  select * into v_poll from public.polls where id = p_poll for update;
  if not found then raise exception 'Sondaggio non trovato'; end if;
  v_has_votes := exists (select 1 from public.poll_votes where poll_id = p_poll);

  if v_has_votes then
    if v_poll.anonymous and not coalesce(p_anonymous, false) then
      raise exception 'Non puoi rendere pubblico un sondaggio anonimo che ha già ricevuto voti';
    end if;
    if v_poll.allow_multiple <> coalesce(p_allow_multiple, false) then
      raise exception 'Non puoi cambiare il tipo di risposta dopo che sono arrivati voti';
    end if;
  end if;

  if p_options is not null then
    v_opts := public.validate_poll_options(p_options);
    select array_agg(label order by position) into v_current from public.poll_options where poll_id = p_poll;
    if v_opts is distinct from v_current then
      if v_has_votes then
        raise exception 'Non puoi modificare le risposte dopo che sono arrivati voti';
      end if;
      delete from public.poll_options where poll_id = p_poll;
      insert into public.poll_options (poll_id, label, position)
      select p_poll, o, ord::integer from unnest(v_opts) with ordinality as t(o, ord);
    end if;
  end if;

  update public.polls
     set title = btrim(p_title),
         description = coalesce(p_description, ''),
         allow_multiple = coalesce(p_allow_multiple, false),
         max_choices = case when p_allow_multiple then p_max_choices end,
         anonymous = coalesce(p_anonymous, false),
         closes_at = p_closes_at
   where id = p_poll;
end;
$$;

-- Voto: sostituisce atomicamente le scelte precedenti dell'utente.
-- Una sola partecipazione per utente; scelta singola o multipla secondo il sondaggio.
create or replace function public.cast_vote(p_poll uuid, p_options uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_poll public.polls;
  v_opts uuid[];
  v_valid integer;
begin
  if not public.is_approved() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  select * into v_poll from public.polls where id = p_poll for share;
  if not found then raise exception 'Sondaggio non trovato'; end if;
  if v_poll.closes_at is not null and v_poll.closes_at <= now() then
    raise exception 'Il sondaggio è chiuso';
  end if;

  select array_agg(distinct o) into v_opts from unnest(p_options) o where o is not null;
  if coalesce(cardinality(v_opts), 0) = 0 then
    raise exception 'Seleziona almeno una risposta';
  end if;
  if not v_poll.allow_multiple and cardinality(v_opts) > 1 then
    raise exception 'Questo sondaggio consente una sola risposta';
  end if;
  if v_poll.max_choices is not null and cardinality(v_opts) > v_poll.max_choices then
    raise exception 'Puoi selezionare al massimo % risposte', v_poll.max_choices;
  end if;
  select count(*) into v_valid from public.poll_options where poll_id = p_poll and id = any (v_opts);
  if v_valid <> cardinality(v_opts) then
    raise exception 'Risposta non valida';
  end if;

  -- serializza i voti dello stesso utente sullo stesso sondaggio
  perform pg_advisory_xact_lock(hashtextextended(p_poll::text || auth.uid()::text, 0));

  delete from public.poll_votes where poll_id = p_poll and user_id = auth.uid();
  insert into public.poll_votes (poll_id, option_id, user_id)
  select p_poll, o, auth.uid() from unnest(v_opts) o;
end;
$$;

create or replace function public.retract_vote(p_poll uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_closes timestamptz;
begin
  if not public.is_approved() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  select closes_at into v_closes from public.polls where id = p_poll;
  if not found then raise exception 'Sondaggio non trovato'; end if;
  if v_closes is not null and v_closes <= now() then
    raise exception 'Il sondaggio è chiuso';
  end if;
  delete from public.poll_votes where poll_id = p_poll and user_id = auth.uid();
end;
$$;

-- Contatori aggregati (letti in tempo reale senza esporre i singoli voti)
create or replace function public.poll_votes_counter()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_poll uuid;
begin
  if tg_op = 'INSERT' then
    update public.poll_options set vote_count = vote_count + 1 where id = new.option_id;
    v_poll := new.poll_id;
  else
    update public.poll_options set vote_count = greatest(vote_count - 1, 0) where id = old.option_id;
    v_poll := old.poll_id;
  end if;
  update public.polls
     set voters_count = (select count(distinct user_id) from public.poll_votes where poll_id = v_poll)
   where id = v_poll;
  return null;
end;
$$;
create trigger poll_votes_counter after insert or delete on public.poll_votes
  for each row execute function public.poll_votes_counter();

-- Dettaglio voti nominativo: solo per sondaggi NON anonimi
create or replace function public.poll_vote_details(p_poll uuid)
returns table (option_id uuid, user_id uuid, full_name text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_approved() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  if (select anonymous from public.polls where id = p_poll) is distinct from false then
    return; -- sondaggio anonimo o inesistente: nessun dettaglio
  end if;
  return query
    select v.option_id, v.user_id, p.full_name
    from public.poll_votes v join public.profiles p on p.id = v.user_id
    where v.poll_id = p_poll
    order by p.full_name;
end;
$$;

-- Partecipazione (chi ha votato, NON cosa): solo rappresentanti/amministratori.
-- Permette di verificare la validità della partecipazione anche nei sondaggi
-- anonimi senza esporre le preferenze.
create or replace function public.poll_participants(p_poll uuid)
returns table (user_id uuid, full_name text, voted_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_rep() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  return query
    select p.id, p.full_name, min(v.created_at)
    from public.poll_votes v join public.profiles p on p.id = v.user_id
    where v.poll_id = p_poll
    group by p.id, p.full_name
    order by p.full_name;
end;
$$;

-- Un sondaggio anonimo non può diventare pubblico dopo aver ricevuto voti.
-- poll_has_votes è SECURITY DEFINER: deve vedere tutti i voti, non solo i propri.
create or replace function public.poll_has_votes(p_poll uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.poll_votes where poll_id = p_poll)
$$;

create or replace function public.guard_poll_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.anonymous and not new.anonymous and public.poll_has_votes(old.id) then
    raise exception 'Non puoi rendere pubblico un sondaggio anonimo che ha già ricevuto voti';
  end if;
  if current_user in ('authenticated', 'anon') then
    new.voters_count := old.voters_count;
  end if;
  return new;
end;
$$;
create trigger guard_poll_update before update on public.polls
  for each row execute function public.guard_poll_update();

-- ---------------------------------------------------------------------------
-- NOTIFICHE: push e test
-- ---------------------------------------------------------------------------
create or replace function public.register_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  -- Un endpoint appartiene a un solo browser: se un altro account lo usava
  -- sullo stesso dispositivo, l'associazione precedente viene rimossa.
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> auth.uid();
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
     set p256dh = excluded.p256dh, auth = excluded.auth,
         user_agent = excluded.user_agent, failure_count = 0;
end;
$$;

create or replace function public.create_test_notification()
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_recent integer;
begin
  if not public.is_approved() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  select count(*) into v_recent from public.notifications
   where user_id = auth.uid() and kind = 'test' and created_at > now() - interval '1 minute';
  if v_recent >= 3 then
    raise exception 'Hai inviato troppe notifiche di prova: riprova tra un minuto';
  end if;
  insert into public.notifications (user_id, kind, category, title, body, url, priority, in_app,
                                    push_status, email_status)
  select auth.uid(), 'test', 'test', 'Notifica di prova',
         'Se leggi questo messaggio, le notifiche funzionano su questo dispositivo.',
         '/notifiche', 'normal', true,
         case when exists (select 1 from public.push_subscriptions where user_id = auth.uid())
              then 'queued' else 'skipped' end::public.delivery_status,
         case when np.email_enabled and s.email_notifications_enabled then 'queued' else 'skipped' end::public.delivery_status
  from public.notification_preferences np cross join public.class_settings s
  where np.user_id = auth.uid()
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.mark_all_notifications_read()
returns void
language sql security definer set search_path = ''
as $$
  update public.notifications set read_at = now()
   where user_id = auth.uid() and in_app and read_at is null;
$$;

-- ---------------------------------------------------------------------------
-- RICERCA GLOBALE (SECURITY INVOKER: rispetta le policy RLS del chiamante)
-- ---------------------------------------------------------------------------
create or replace function public.search_content(
  p_query text,
  p_types text[] default null,
  p_subject uuid default null,
  p_from timestamptz default null,
  p_to timestamptz default null
) returns table (
  item_type text, id uuid, title text, snippet text, subject_id uuid, item_date timestamptz, category text
)
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_q text := btrim(coalesce(p_query, ''));
  v_pattern text;
begin
  if char_length(v_q) < 2 and p_subject is null and p_from is null and p_to is null then
    return;
  end if;
  v_pattern := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
  select * from (
    select 'assignment'::text, a.id, a.title, left(a.description, 160), a.subject_id, a.due_at, a.kind::text
    from public.assignments a
    where (p_types is null or a.kind::text = any (p_types))
      and (v_q = '' or a.title ilike v_pattern or a.description ilike v_pattern)
      and (p_subject is null or a.subject_id = p_subject)
      and (p_from is null or a.due_at >= p_from)
      and (p_to is null or a.due_at < p_to)
    union all
    select 'event', e.id, e.title, left(e.description, 160), e.subject_id, e.starts_at, e.kind::text
    from public.events e
    where (p_types is null or e.kind::text = any (p_types))
      and (v_q = '' or e.title ilike v_pattern or e.description ilike v_pattern or e.location ilike v_pattern)
      and (p_subject is null or e.subject_id = p_subject)
      and (p_from is null or e.starts_at >= p_from)
      and (p_to is null or e.starts_at < p_to)
    union all
    select 'announcement', n.id, n.title, left(n.body, 160), null::uuid,
           coalesce((n.event_date::timestamp at time zone 'Europe/Rome'), n.created_at), n.priority::text
    from public.announcements n
    where (p_types is null or 'announcement' = any (p_types))
      and p_subject is null
      and (v_q = '' or n.title ilike v_pattern or n.body ilike v_pattern)
      and (p_from is null or n.created_at >= p_from)
      and (p_to is null or n.created_at < p_to)
    union all
    select 'file', f.id, f.name, left(f.description, 160), f.subject_id, f.created_at, f.category::text
    from public.files f
    where (p_types is null or 'file' = any (p_types))
      and (v_q = '' or f.name ilike v_pattern or f.description ilike v_pattern)
      and (p_subject is null or f.subject_id = p_subject)
      and (p_from is null or f.created_at >= p_from)
      and (p_to is null or f.created_at < p_to)
  ) r
  order by 6 desc
  limit 60;
end;
$$;
