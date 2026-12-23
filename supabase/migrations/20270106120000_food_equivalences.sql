-- Mejora 87: alimentos de la misma base en otra forma (espárragos frescos y congelados). El grupo lo confirma una
-- persona; sin grupo, la app no propone nada. food_swaps guarda qué se decidió sobre usar uno de casa en vez de otro.
alter table public.foods add column equivalence_group uuid;

create table public.food_swaps (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- Lo que pide la dieta y lo que se usa en su lugar.
  food_id uuid not null,
  use_food_id uuid not null,
  accepted boolean not null,
  -- Gramos que había del equivalente al rechazarlo: con más, se vuelve a proponer.
  rejected_grams numeric not null default 0 check (rejected_grams >= 0),
  check (food_id <> use_food_id),
  unique (household_id, food_id),
  foreign key (household_id, food_id) references public.foods (household_id, id) on delete cascade,
  foreign key (household_id, use_food_id) references public.foods (household_id, id) on delete cascade
);
create index food_swaps_household_id_idx on public.food_swaps (household_id);

alter table public.food_swaps enable row level security;
create policy "Miembros ven las sustituciones" on public.food_swaps
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean sustituciones" on public.food_swaps
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros editan sustituciones" on public.food_swaps
  for update to authenticated using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros borran sustituciones" on public.food_swaps
  for delete to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.food_swaps from anon, authenticated;
grant select, insert, delete on public.food_swaps to authenticated;
grant update (use_food_id, accepted, rejected_grams) on public.food_swaps to authenticated;

-- security invoker en las tres: la RLS de foods y food_swaps decide.
create function public.set_food_swap(hid uuid, food uuid, use_food uuid, accept boolean, grams numeric) returns void
language sql security invoker set search_path = '' as $$
  insert into public.food_swaps (household_id, food_id, use_food_id, accepted, rejected_grams)
  values (hid, food, use_food, accept, case when accept then 0 else grams end)
  on conflict (household_id, food_id) do update
    set use_food_id = excluded.use_food_id, accepted = excluded.accepted, rejected_grams = excluded.rejected_grams;
$$;

-- Junta los grupos de los dos (o crea uno).
create function public.join_food_group(hid uuid, food uuid, other uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  target uuid;
  old uuid;
begin
  select equivalence_group into target from public.foods where household_id = hid and id = other;
  if not found then raise exception 'food_not_found'; end if;
  select equivalence_group into old from public.foods where household_id = hid and id = food;
  if not found then raise exception 'food_not_found'; end if;
  target := coalesce(target, old, gen_random_uuid());
  update public.foods set equivalence_group = target
  where household_id = hid and (id in (food, other) or equivalence_group = old);
end;
$$;

create function public.leave_food_group(hid uuid, food uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  old uuid;
begin
  select equivalence_group into old from public.foods where household_id = hid and id = food;
  update public.foods set equivalence_group = null where household_id = hid and id = food;
  delete from public.food_swaps where household_id = hid and (food_id = food or use_food_id = food);
  -- Un grupo de uno no es un grupo.
  update public.foods set equivalence_group = null
  where household_id = hid and equivalence_group = old
    and (select count(*) from public.foods f where f.household_id = hid and f.equivalence_group = old) = 1;
end;
$$;

revoke all on function public.set_food_swap(uuid, uuid, uuid, boolean, numeric) from public, anon;
revoke all on function public.join_food_group(uuid, uuid, uuid) from public, anon;
revoke all on function public.leave_food_group(uuid, uuid) from public, anon;
grant execute on function public.set_food_swap(uuid, uuid, uuid, boolean, numeric) to authenticated;
grant execute on function public.join_food_group(uuid, uuid, uuid) to authenticated;
grant execute on function public.leave_food_group(uuid, uuid) to authenticated;
