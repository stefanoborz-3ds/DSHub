-- =============================================================================
-- Eliminazione degli account
--  I trigger che rendono immutabili created_by / uploaded_by annullavano anche
--  il "SET NULL" eseguito dalle foreign key quando si elimina un utente, e
--  l'eliminazione falliva per chiunque avesse pubblicato dei contenuti.
--  Ora il valore può diventare NULL solo se la modifica arriva da una foreign
--  key (trigger annidato): un utente non può comunque cambiare l'autore.
-- =============================================================================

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
    -- Modifica fatta da una foreign key (eliminazione dell'account): lascia passare
    -- l'autore/ultimo modificatore a NULL senza altre alterazioni.
    if pg_trigger_depth() > 1 then
      return new;
    end if;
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
    if not (new.uploaded_by is null and pg_trigger_depth() > 1) then
      new.uploaded_by := old.uploaded_by;
    end if;
    new.storage_path := old.storage_path;
    new.mime_type := old.mime_type;
    new.size_bytes := old.size_bytes;
  end if;
  return new;
end;
$$;
