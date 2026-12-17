-- Fase 1: hogar compartido, miembros con rol y RLS.
--
-- Plantilla para las tablas de dominio de las fases siguientes:
--   household_id uuid not null references public.households (id) on delete cascade,
--   índice sobre household_id,
--   SELECT para private.is_household_member(household_id),
--   INSERT/UPDATE/DELETE para private.is_household_admin(household_id).

create type public.household_role as enum ('admin', 'viewer');

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  invite_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.household_role not null,
  display_name text not null check (char_length(display_name) between 1 and 40),
  color text not null default 'p1' check (color in ('p1', 'p2')),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id),
  unique (user_id) -- un hogar por usuario en el MVP
);
create index household_members_user_id_idx on public.household_members (user_id);
create index households_created_by_idx on public.households (created_by);

-- Funciones auxiliares fuera del esquema expuesto por la API. Al ser security definer
-- evitan la recursión de las políticas sobre household_members.
create schema if not exists private;

create function private.is_household_member(hid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = hid and m.user_id = (select auth.uid())
  );
$$;

create function private.is_household_admin(hid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = hid and m.user_id = (select auth.uid()) and m.role = 'admin'
  );
$$;

alter table public.households enable row level security;
alter table public.household_members enable row level security;

create policy "Miembros ven su hogar" on public.households
  for select to authenticated
  using ((select private.is_household_member(id)));

create policy "Admin edita su hogar" on public.households
  for update to authenticated
  using ((select private.is_household_admin(id)))
  with check ((select private.is_household_admin(id)));

create policy "Miembros ven a los miembros de su hogar" on public.household_members
  for select to authenticated
  using ((select private.is_household_member(household_id)));

create policy "Admin edita miembros" on public.household_members
  for update to authenticated
  using ((select private.is_household_admin(household_id)))
  with check ((select private.is_household_admin(household_id)));

create policy "Admin quita miembros" on public.household_members
  for delete to authenticated
  using ((select private.is_household_admin(household_id)) and user_id <> (select auth.uid()));

-- Un hogar nunca se queda sin admin: sin él nadie podría editarlo ni invitar.
create function private.keep_household_admin() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.role = 'admin' and new.role <> 'admin' and not exists (
    select 1 from public.household_members m
    where m.household_id = old.household_id and m.user_id <> old.user_id and m.role = 'admin'
  ) then
    raise exception 'last_admin';
  end if;
  return new;
end;
$$;

create trigger household_members_keep_admin
  before update of role on public.household_members
  for each row execute function private.keep_household_admin();

-- Sin políticas INSERT: las altas solo entran por las RPC de abajo. Sin DELETE en households.

create function public.create_household(household_name text, member_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  if exists (select 1 from public.household_members where user_id = (select auth.uid())) then
    raise exception 'already_member';
  end if;

  insert into public.households (name, created_by)
    values (trim(household_name), (select auth.uid()))
    returning id into new_id;
  insert into public.household_members (household_id, user_id, role, display_name, color)
    values (new_id, (select auth.uid()), 'admin', trim(member_name), 'p1');

  return new_id;
end;
$$;

create function public.join_household(code text, member_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  hid uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  if exists (select 1 from public.household_members where user_id = (select auth.uid())) then
    raise exception 'already_member';
  end if;

  -- FOR UPDATE serializa dos altas simultáneas en la misma casa: sin él ambas
  -- pasarían el control de plazas y el hogar quedaría con tres personas.
  select id into hid from public.households
    where invite_code = upper(replace(trim(code), '-', ''))
    for update;
  if hid is null then
    raise exception 'invalid_code';
  end if;
  if (select count(*) from public.household_members where household_id = hid) >= 2 then
    raise exception 'household_full';
  end if;

  insert into public.household_members (household_id, user_id, role, display_name, color)
    values (hid, (select auth.uid()), 'viewer', trim(member_name), 'p2');

  return hid;
end;
$$;

-- Solo el admin puede leer el código de invitación.
create function public.get_invite_code(hid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select h.invite_code from public.households h
  where h.id = hid and (select private.is_household_admin(hid));
$$;

-- Permisos de tabla: nada para anon; authenticated solo lo mínimo (RLS hace el resto).
revoke all on public.households from anon, authenticated;
revoke all on public.household_members from anon, authenticated;
grant select (id, name, created_by, created_at) on public.households to authenticated;
grant update (name) on public.households to authenticated;
grant select on public.household_members to authenticated;
grant update (role, display_name, color) on public.household_members to authenticated;
grant delete on public.household_members to authenticated;

-- Permisos de funciones.
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

revoke execute on function public.create_household(text, text) from public, anon;
revoke execute on function public.join_household(text, text) from public, anon;
revoke execute on function public.get_invite_code(uuid) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;
grant execute on function public.get_invite_code(uuid) to authenticated;
