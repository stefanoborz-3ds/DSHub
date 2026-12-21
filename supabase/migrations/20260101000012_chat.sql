create type public.chat_kind as enum ('class', 'direct');

create table public.chat_conversations (
  id              uuid primary key default gen_random_uuid(),
  kind            public.chat_kind not null,
  user_a          uuid references public.profiles (id) on delete cascade,
  user_b          uuid references public.profiles (id) on delete cascade,
  last_message_at timestamptz,
  created_at      timestamptz not null default now(),
  constraint chat_kind_users check (
    (kind = 'class' and user_a is null and user_b is null)
    or (kind = 'direct' and user_a is not null and user_b is not null and user_a < user_b)
  ),
  constraint chat_direct_unique unique (user_a, user_b)
);
create unique index chat_single_class_idx on public.chat_conversations (kind) where kind = 'class';

create table public.chat_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  sender_id       uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body            text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at      timestamptz not null default now()
);
create index chat_messages_conv_idx on public.chat_messages (conversation_id, created_at desc);

create table public.chat_reads (
  user_id         uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  last_read_at    timestamptz not null default now(),
  primary key (user_id, conversation_id)
);

insert into public.chat_conversations (kind) values ('class');

alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_reads enable row level security;

create or replace function public.chat_can_access(p_conversation uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_approved() and exists (
    select 1 from public.chat_conversations c
    where c.id = p_conversation
      and (c.kind = 'class' or auth.uid() in (c.user_a, c.user_b))
  )
$$;

create or replace function public.can_moderate_chat()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_rep() or public.has_extra_role('chat_moderator')
$$;

create policy chat_conversations_select on public.chat_conversations for select to authenticated
  using ((select public.chat_can_access(id)));

create policy chat_messages_select on public.chat_messages for select to authenticated
  using ((select public.chat_can_access(conversation_id)));

create policy chat_messages_insert on public.chat_messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and (select public.chat_can_access(conversation_id)));

create policy chat_messages_delete on public.chat_messages for delete to authenticated
  using (
    (select public.chat_can_access(conversation_id))
    and (
      sender_id = (select auth.uid())
      or (
        (select public.can_moderate_chat())
        and exists (select 1 from public.chat_conversations c where c.id = conversation_id and c.kind = 'class')
      )
    )
  );

create policy chat_reads_select on public.chat_reads for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.chat_conversations, public.chat_messages, public.chat_reads from anon, authenticated;
grant select on public.chat_conversations, public.chat_reads to authenticated;
grant select, delete on public.chat_messages to authenticated;
grant insert (conversation_id, body) on public.chat_messages to authenticated;

create or replace function public.chat_before_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.created_at := now();
  if (select count(*) from public.chat_messages m
      where m.sender_id = new.sender_id and m.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Stai scrivendo troppo in fretta: riprova tra un minuto' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger chat_before_message before insert on public.chat_messages
  for each row execute function public.chat_before_message();

create or replace function public.chat_after_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.chat_conversations set last_message_at = new.created_at where id = new.conversation_id;
  return null;
end;
$$;
create trigger chat_after_message after insert on public.chat_messages
  for each row execute function public.chat_after_message();

create or replace function public.chat_audit_delete()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from old.sender_id then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, summary, details)
    values (
      auth.uid(), 'delete_chat_message', 'chat_message', old.id::text,
      left('Messaggio di ' || coalesce((select full_name from public.profiles where id = old.sender_id), 'utente eliminato'), 300),
      jsonb_build_object('sender_id', old.sender_id, 'excerpt', left(old.body, 200)));
  end if;
  return null;
end;
$$;
create trigger chat_audit_delete after delete on public.chat_messages
  for each row execute function public.chat_audit_delete();

create or replace function public.start_direct_chat(p_other uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_a uuid;
  v_b uuid;
  v_id uuid;
begin
  if not public.is_approved() then
    raise exception 'Operazione non consentita' using errcode = '42501';
  end if;
  if p_other = auth.uid() then
    raise exception 'Non puoi scrivere a te stesso' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profiles where id = p_other and status = 'approved') then
    raise exception 'Utente non trovato' using errcode = 'P0001';
  end if;
  v_a := least(auth.uid(), p_other);
  v_b := greatest(auth.uid(), p_other);
  insert into public.chat_conversations (kind, user_a, user_b) values ('direct', v_a, v_b)
  on conflict (user_a, user_b) do nothing;
  select id into v_id from public.chat_conversations where user_a = v_a and user_b = v_b;
  return v_id;
end;
$$;

create or replace function public.mark_chat_read(p_conversation uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.chat_can_access(p_conversation) then
    raise exception 'Chat non disponibile' using errcode = '42501';
  end if;
  insert into public.chat_reads (user_id, conversation_id, last_read_at)
  values (auth.uid(), p_conversation, now())
  on conflict (user_id, conversation_id) do update set last_read_at = excluded.last_read_at;
end;
$$;

create or replace function public.chat_unread_counts()
returns table (conversation_id uuid, unread bigint)
language sql stable set search_path = ''
as $$
  select c.id,
         count(m.id) filter (where m.sender_id <> auth.uid() and m.created_at > coalesce(r.last_read_at, p.created_at))
  from public.chat_conversations c
  join public.profiles p on p.id = auth.uid()
  left join public.chat_reads r on r.conversation_id = c.id and r.user_id = auth.uid()
  left join public.chat_messages m on m.conversation_id = c.id
  group by c.id
$$;

grant execute on function public.chat_can_access(uuid) to authenticated;
grant execute on function public.can_moderate_chat() to authenticated;
grant execute on function public.start_direct_chat(uuid) to authenticated;
grant execute on function public.mark_chat_read(uuid) to authenticated;
grant execute on function public.chat_unread_counts() to authenticated;

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['chat_messages', 'chat_conversations'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
