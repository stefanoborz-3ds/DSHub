create type public.feedback_kind as enum ('suggestion', 'report');
create type public.feedback_status as enum ('new', 'in_review', 'accepted', 'rejected');

create table public.feedback (
  id            uuid primary key default gen_random_uuid(),
  kind          public.feedback_kind not null,
  author_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title         text not null check (char_length(btrim(title)) between 3 and 120),
  body          text not null check (char_length(btrim(body)) between 1 and 2000),
  status        public.feedback_status not null default 'new',
  response      text check (response is null or char_length(response) <= 1000),
  responded_by  uuid references public.profiles (id) on delete set null,
  responded_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index feedback_kind_status_idx on public.feedback (kind, status, created_at desc);
create index feedback_author_idx on public.feedback (author_id, created_at desc);

alter table public.feedback enable row level security;

create policy feedback_select on public.feedback for select to authenticated
  using ((select public.is_approved()) and (author_id = (select auth.uid()) or (select public.is_rep())));

create policy feedback_insert on public.feedback for insert to authenticated
  with check ((select public.is_approved()) and author_id = (select auth.uid()));

create policy feedback_update on public.feedback for update to authenticated
  using ((select public.is_rep()))
  with check ((select public.is_rep()));

create policy feedback_delete on public.feedback for delete to authenticated
  using (
    (select public.is_approved())
    and ((author_id = (select auth.uid()) and status = 'new') or (select public.is_rep()))
  );

revoke all on public.feedback from anon, authenticated;
grant select on public.feedback to authenticated;
grant insert (kind, title, body) on public.feedback to authenticated;
grant update (status, response) on public.feedback to authenticated;
grant delete on public.feedback to authenticated;

create or replace function public.stamp_feedback()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'new';
    new.response := null;
    new.responded_by := null;
    new.responded_at := null;
    new.created_at := now();
    new.updated_at := now();
  else
    new.kind := old.kind;
    new.author_id := old.author_id;
    new.created_at := old.created_at;
    if new.status is distinct from old.status or new.response is distinct from old.response then
      new.responded_by := auth.uid();
      new.responded_at := now();
      new.updated_at := now();
    else
      new.responded_by := old.responded_by;
      new.responded_at := old.responded_at;
      new.updated_at := old.updated_at;
    end if;
  end if;
  return new;
end;
$$;

create trigger stamp_feedback before insert or update on public.feedback
  for each row execute function public.stamp_feedback();
create trigger audit_row after update or delete on public.feedback
  for each row execute function public.audit_row_change();

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'new_item', 'item_updated', 'item_deleted', 'reminder',
  'announcement', 'urgent_announcement', 'poll',
  'registration_request', 'account_status', 'test',
  'feedback_new', 'feedback_update'));

create or replace function public.on_feedback_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.notify_staff(
      'feedback_new',
      case new.kind when 'report' then 'Nuova segnalazione' else 'Nuovo suggerimento' end,
      left(new.title, 200),
      case new.kind when 'report' then '/segnalazioni' else '/profilo?sezione=suggerimenti' end,
      'feedback', new.id);
  elsif new.status is distinct from old.status or new.response is distinct from old.response then
    perform public.notify_user(
      new.author_id,
      'feedback_update',
      case new.kind when 'report' then 'Aggiornamento sulla tua segnalazione' else 'Esito del tuo suggerimento' end,
      left(new.title, 200),
      case new.kind when 'report' then '/segnalazioni' else '/profilo?sezione=suggerimenti' end,
      'normal');
  end if;
  return new;
end;
$$;
create trigger notify_feedback after insert or update on public.feedback
  for each row execute function public.on_feedback_change();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'feedback') then
    alter publication supabase_realtime add table public.feedback;
  end if;
end $$;
