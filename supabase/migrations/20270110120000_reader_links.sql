-- Fase 59: acceso de solo lectura del nutricionista. Cada persona invita a su lector con un enlace de un solo uso. El
-- lector NO es miembro del hogar: la RLS de todas las tablas ya le niega leer y escribir, y lo que ve se lo da la Edge
-- Function `reader`, que comprueba este vínculo en cada petición (por eso quitar el acceso es inmediato).
-- Todo aditivo: el cliente anterior ignora la tabla y la columna nuevas.

-- 1. «Visita con el nutricionista»: desde ese día cuenta el resumen del lector.
alter table public.body_measurements add column if not exists visit boolean not null default false;
grant update (visit) on public.body_measurements to authenticated;

-- 2. El vínculo: primero es una invitación (sin lector) y, al aceptarla, el acceso.
create table public.reader_links (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- Quien invita y cuyos datos se ven.
  user_id uuid not null,
  token text not null unique
    default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  reader_user_id uuid references auth.users (id) on delete cascade,
  reader_name text check (char_length(reader_name) between 1 and 40),
  reader_email text,
  accepted_at timestamptz,
  revoked_at timestamptz,
  check ((accepted_at is null) = (reader_user_id is null)),
  check (revoked_at is null or accepted_at is not null),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
create index reader_links_household_idx on public.reader_links (household_id);
create index reader_links_reader_idx on public.reader_links (reader_user_id);
-- Un solo vínculo vivo (pendiente o aceptado) por persona.
create unique index reader_links_one_live_idx on public.reader_links (household_id, user_id) where revoked_at is null;

alter table public.reader_links enable row level security;
-- Dato personal: ni el admin ni la pareja ven (ni crean) la invitación de otra persona.
create policy "Cada persona ve su lector" on public.reader_links
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_household_member(household_id)));
revoke all on public.reader_links from anon, authenticated;
grant select on public.reader_links to authenticated;

-- 3. Solo se escribe por estas RPC.

-- Crea la invitación de quien llama y anula la que tuviera sin usar.
create function public.create_reader_invite() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  hid uuid;
  new_id uuid;
begin
  -- FOR UPDATE serializa dos invitaciones a la vez de la misma persona.
  select household_id into hid from public.household_members where user_id = me for update;
  if hid is null then
    raise exception 'not_member';
  end if;
  delete from public.reader_links where user_id = me and accepted_at is null;
  if exists (select 1 from public.reader_links where user_id = me and revoked_at is null) then
    raise exception 'reader_exists';
  end if;
  insert into public.reader_links (household_id, user_id) values (hid, me) returning id into new_id;
  return new_id;
end;
$$;

create function public.cancel_reader_invite() returns void
language sql security definer set search_path = '' as $$
  delete from public.reader_links where user_id = (select auth.uid()) and accepted_at is null;
$$;

create function public.revoke_reader(link_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.reader_links set revoked_at = now()
  where id = link_id and user_id = (select auth.uid()) and accepted_at is not null and revoked_at is null;
$$;

-- «Deshacer» tras quitar el acceso: solo un rato, y si no se ha invitado ya a otra persona.
create function public.restore_reader(link_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.reader_links set revoked_at = null
  where id = link_id and user_id = (select auth.uid()) and revoked_at > now() - interval '1 hour';
  if not found then
    raise exception 'restore_failed';
  end if;
exception when unique_violation then
  raise exception 'reader_exists';
end;
$$;

-- Qué hay detrás de un enlace, antes de tener cuenta. Solo quien trae el enlace vigente ve el nombre de quien invita.
create function public.reader_invite_status(invite_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when l.accepted_at is not null then jsonb_build_object('status', 'used')
      when l.expires_at <= now() then jsonb_build_object('status', 'invalid')
      else jsonb_build_object('status', 'open', 'person', m.display_name)
    end
    from public.reader_links l
    join public.household_members m on m.household_id = l.household_id and m.user_id = l.user_id
    where l.token = invite_token
  ), jsonb_build_object('status', 'invalid'));
$$;

create function public.accept_reader_invite(invite_token text, name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  link public.reader_links;
begin
  if me is null then
    raise exception 'not_authenticated';
  end if;
  if exists (select 1 from public.household_members where user_id = me) then
    raise exception 'already_member';
  end if;
  -- FOR UPDATE: dos cuentas a la vez con el mismo enlace, solo entra la primera.
  select * into link from public.reader_links where token = invite_token for update;
  if link.reader_user_id = me and link.revoked_at is null then
    return; -- repetir la petición no es un error
  end if;
  if link.id is null or (link.accepted_at is null and link.expires_at <= now()) then
    raise exception 'invite_invalid';
  end if;
  if link.accepted_at is not null then
    raise exception 'invite_used';
  end if;
  update public.reader_links
  set reader_user_id = me, reader_name = trim(name), accepted_at = now(),
      reader_email = (select u.email from auth.users u where u.id = me)
  where id = link.id;
end;
$$;

-- El acceso de quien llama como lector: decide si entra en su vista o en «Ya no tienes acceso».
create function public.my_reader_access() returns table (link_id uuid, person_name text, active boolean)
language sql stable security definer set search_path = '' as $$
  select l.id, m.display_name, l.revoked_at is null
  from public.reader_links l
  join public.household_members m on m.household_id = l.household_id and m.user_id = l.user_id
  where l.reader_user_id = (select auth.uid())
  order by l.revoked_at is null desc, l.accepted_at desc;
$$;

revoke execute on function public.create_reader_invite() from public, anon;
revoke execute on function public.cancel_reader_invite() from public, anon;
revoke execute on function public.revoke_reader(uuid) from public, anon;
revoke execute on function public.restore_reader(uuid) from public, anon;
revoke execute on function public.accept_reader_invite(text, text) from public, anon;
revoke execute on function public.my_reader_access() from public, anon;
revoke execute on function public.reader_invite_status(text) from public;
grant execute on function public.create_reader_invite() to authenticated;
grant execute on function public.cancel_reader_invite() to authenticated;
grant execute on function public.revoke_reader(uuid) to authenticated;
grant execute on function public.restore_reader(uuid) to authenticated;
grant execute on function public.accept_reader_invite(text, text) to authenticated;
grant execute on function public.my_reader_access() to authenticated;
grant execute on function public.reader_invite_status(text) to anon, authenticated;
