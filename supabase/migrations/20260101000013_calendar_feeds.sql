create table public.calendar_feeds (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  token      text not null unique
             default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
             check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  rotated_at timestamptz not null default now()
);

alter table public.calendar_feeds enable row level security;
revoke all on public.calendar_feeds from anon, authenticated;
grant select on public.calendar_feeds to authenticated;

create policy calendar_feeds_select on public.calendar_feeds for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved()));

create or replace function public.rotate_calendar_feed()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_token text;
begin
  if not public.is_approved() then
    raise exception 'Operazione non consentita' using errcode = '42501';
  end if;
  insert into public.calendar_feeds (user_id) values (auth.uid())
  on conflict (user_id) do update
    set token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
        rotated_at = now()
  returning token into v_token;
  return v_token;
end;
$$;

create or replace function public.revoke_calendar_feed()
returns void
language sql security definer set search_path = ''
as $$
  delete from public.calendar_feeds where user_id = auth.uid()
$$;

grant execute on function public.rotate_calendar_feed() to authenticated;
grant execute on function public.revoke_calendar_feed() to authenticated;
