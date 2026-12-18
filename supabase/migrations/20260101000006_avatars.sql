-- =============================================================================
-- Foto profilo
--  * ogni utente approvato può caricare/cambiare/togliere la propria foto
--  * rappresentanti e amministratori possono rimuovere le foto altrui e, se
--    serve, impedire un nuovo caricamento (blocco)
--  * bucket PRIVATO: le foto si leggono solo con URL firmati, solo da utenti approvati
-- =============================================================================

alter table public.profiles
  add column avatar_path    text,
  add column avatar_blocked boolean not null default false,
  add constraint profiles_avatar_path_check
    check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,100}$'),
  add constraint profiles_avatar_owner_check
    check (avatar_path is null or avatar_path like id::text || '/%');

-- Lettura: le colonne delle foto sono visibili ai compagni; scrittura: solo il percorso
grant select (avatar_path, avatar_blocked) on public.profiles to authenticated;
grant update (avatar_path) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Può l'utente corrente impostare una foto? (approvato e non bloccato)
-- ---------------------------------------------------------------------------
create or replace function public.can_set_avatar()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'approved' and not p.avatar_blocked
  );
$$;

-- Difesa in profondità sul profilo: stesso controllo di prima + regole sulla foto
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
       or new.avatar_blocked is distinct from old.avatar_blocked
       or new.id is distinct from old.id
       or new.created_at is distinct from old.created_at then
      raise exception 'Non puoi modificare questi campi del profilo' using errcode = '42501';
    end if;
    if new.avatar_path is distinct from old.avatar_path and new.avatar_path is not null
       and not public.can_set_avatar() then
      raise exception 'Non puoi cambiare la foto profilo' using errcode = '42501';
    end if;
  end if;
  new.full_name := regexp_replace(btrim(new.full_name), '\s+', ' ', 'g');
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Moderazione: rimuove la foto di un utente e, facoltativamente, ne blocca il
-- caricamento. I rappresentanti agiscono sugli studenti, gli amministratori su
-- chiunque. Restituisce il percorso del file da cancellare dallo Storage.
-- ---------------------------------------------------------------------------
create or replace function public.moderate_avatar(p_user uuid, p_block boolean default false)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_target public.profiles;
begin
  if not public.is_rep() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  select * into v_target from public.profiles where id = p_user;
  if not found then
    raise exception 'Utente non trovato' using errcode = 'P0001';
  end if;
  if v_target.role <> 'student' and not public.is_admin() then
    raise exception 'Solo un amministratore può moderare la foto di un rappresentante o di un amministratore' using errcode = 'P0001';
  end if;

  update public.profiles
     set avatar_path = null,
         avatar_blocked = coalesce(p_block, false) or avatar_blocked
   where id = p_user;

  perform public.write_audit(
    case when p_block then 'block_avatar' else 'remove_avatar' end,
    'profile', p_user::text,
    case when p_block then 'Foto profilo rimossa e caricamento bloccato: ' else 'Foto profilo rimossa: ' end || v_target.full_name
  );
  return v_target.avatar_path;
end;
$$;

-- Ripristina la possibilità di caricare una foto
create or replace function public.allow_avatar(p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_target public.profiles;
begin
  if not public.is_rep() then
    raise exception 'Permesso negato' using errcode = '42501';
  end if;
  select * into v_target from public.profiles where id = p_user;
  if not found then
    raise exception 'Utente non trovato' using errcode = 'P0001';
  end if;
  if v_target.role <> 'student' and not public.is_admin() then
    raise exception 'Solo un amministratore può moderare la foto di un rappresentante o di un amministratore' using errcode = 'P0001';
  end if;
  update public.profiles set avatar_blocked = false where id = p_user;
  perform public.write_audit('allow_avatar', 'profile', p_user::text, 'Caricamento foto riabilitato: ' || v_target.full_name);
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage: bucket privato "avatars", immagini piccole (il client le ridimensiona)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "avatars_select" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (select public.is_approved()));
create policy "avatars_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and (select public.can_set_avatar())
  );
create policy "avatars_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (
      split_part(name, '/', 1) = (select auth.uid())::text
      or (select public.is_admin())
      -- i rappresentanti possono cancellare solo le foto degli studenti
      or ((select public.is_rep())
          and exists (select 1 from public.profiles p
                      where p.id::text = split_part(name, '/', 1) and p.role = 'student'))
    )
  );

-- Privilegi di esecuzione (vedi migrazione 5: tutto è revocato di default)
grant execute on function
  public.can_set_avatar(),
  public.moderate_avatar(uuid, boolean),
  public.allow_avatar(uuid)
to authenticated;
