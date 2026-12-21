create type public.extra_role as enum ('chat_moderator', 'material_moderator', 'green_manager');

create table public.extra_roles (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       public.extra_role not null,
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

alter table public.extra_roles enable row level security;
revoke all on public.extra_roles from anon, authenticated;
grant select on public.extra_roles to authenticated;

create policy extra_roles_select on public.extra_roles for select to authenticated
  using ((select public.is_approved()));

create or replace function public.has_extra_role(p_role public.extra_role)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.extra_roles r
    join public.profiles p on p.id = r.user_id
    where r.user_id = auth.uid() and r.role = p_role and p.status = 'approved'
  )
$$;

create or replace function public.can_moderate_files()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_rep() or public.has_extra_role('material_moderator')
$$;

create or replace function public.set_extra_role(p_user uuid, p_role public.extra_role, p_granted boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
  v_label text;
  v_changed integer;
begin
  if not public.is_rep() then
    raise exception 'Operazione riservata ai rappresentanti e agli amministratori' using errcode = '42501';
  end if;
  select full_name into v_name from public.profiles where id = p_user and status = 'approved';
  if v_name is null then
    raise exception 'Utente non trovato o non approvato' using errcode = 'P0001';
  end if;

  v_label := case p_role
    when 'chat_moderator' then 'moderatore chat'
    when 'material_moderator' then 'moderatore materiale'
    else 'green manager'
  end;

  if p_granted then
    insert into public.extra_roles (user_id, role, granted_by) values (p_user, p_role, auth.uid())
    on conflict do nothing;
  else
    delete from public.extra_roles where user_id = p_user and role = p_role;
  end if;
  get diagnostics v_changed = row_count;
  if v_changed = 0 then
    return;
  end if;

  perform public.write_audit(
    case when p_granted then 'grant_extra_role' else 'revoke_extra_role' end,
    'profile', p_user::text, v_name || ': ' || v_label, jsonb_build_object('role', p_role));
  perform public.notify_user(
    p_user, 'account_status',
    case when p_granted then 'Nuovo ruolo: ' || v_label else 'Ruolo revocato: ' || v_label end,
    '', '/profilo', 'normal');
end;
$$;

grant execute on function public.has_extra_role(public.extra_role) to authenticated;
grant execute on function public.can_moderate_files() to authenticated;
grant execute on function public.set_extra_role(uuid, public.extra_role, boolean) to authenticated;

drop policy files_update on public.files;
drop policy files_delete on public.files;

create policy files_update on public.files for update to authenticated
  using (
    (uploaded_by = (select auth.uid()) and (select public.is_approved()))
    or (select public.can_moderate_files())
  )
  with check (
    (select public.is_rep())
    or ((select public.has_extra_role('material_moderator')) and assignment_id is null and event_id is null and announcement_id is null)
    or (uploaded_by = (select auth.uid()) and assignment_id is null and event_id is null and announcement_id is null)
  );

create policy files_delete on public.files for delete to authenticated
  using (
    (uploaded_by = (select auth.uid()) and (select public.is_approved()))
    or (select public.can_moderate_files())
  );

drop policy "class_files_delete" on storage.objects;
create policy "class_files_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'class-files'
    and (
      (select public.can_moderate_files())
      or (
        owner = (select auth.uid())
        and not exists (select 1 from public.files f where f.storage_path = objects.name)
      )
    )
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'extra_roles') then
    alter publication supabase_realtime add table public.extra_roles;
  end if;
end $$;
