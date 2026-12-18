-- Fase 67: opciones propias que perduran. Una opción propia pasa a ser de la CASA (own_options + own_option_items),
-- ligada a una comida y no a una dieta. Cada dieta las lleva «materializadas» como filas de diet_options con
-- own_option_id (ya con is_own), así que el motor de plan, compra, confirmación y rotación, que solo lee
-- diet_options, no cambia. La casa es la fuente: crear/editar/borrar una propia se sincroniza hacia esas filas, y una
-- dieta nueva (import_diet) las recibe todas, premarcadas, en cada comida que tenga (las de una comida que la dieta
-- no tiene esperan en own_options sin perderse). Borrar una dieta nunca toca own_options.
-- Dato compartido de la casa → lo escribe cualquier miembro. Compatible hacia atrás: no quita columnas y
-- add_own_option conserva su firma (ahora delega aquí).

-- Nombre normalizado de una opción propia: NFC, sin mayúsculas, tildes ni espacios de más (los de Unicode incluidos:
-- los mismos que `\s` de JavaScript). src/lib/ownOption.ts (ownNameKey) hace lo mismo; si cambias uno, cambia el otro.
create function private.own_name_key(n text) returns text
language sql immutable set search_path = '' as $$
  select lower(translate(
    btrim(regexp_replace(normalize(coalesce(n, ''), NFC),
      '[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g')),
    'ÁÀÂÄáàâäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÖóòôöÚÙÛÜúùûüÑñÇç',
    'AAAAaaaaEEEEeeeeIIIIiiiiOOOOooooUUUUuuuuNnCc'));
$$;

create table public.own_options (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  meal public.meal_type not null,
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 500),
  name_key text generated always as (private.own_name_key(name)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint own_options_household_id_key unique (household_id, id),
  -- Una por casa + comida + nombre normalizado (también cubre las búsquedas por household_id).
  constraint own_options_name_key unique (household_id, meal, name_key)
);

create table public.own_option_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  option_id uuid not null,
  dish_id uuid,
  food_id uuid,
  amount numeric(6,2) check (amount > 0),
  unit_id uuid,
  position smallint not null default 0,
  constraint own_option_items_option_fkey foreign key (household_id, option_id)
    references public.own_options (household_id, id) on delete cascade,
  -- NO ACTION (como diet_option_items): borrar un plato o alimento usado por una opción propia da 23503.
  constraint own_option_items_dish_fkey foreign key (household_id, dish_id)
    references public.dishes (household_id, id),
  constraint own_option_items_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id),
  constraint own_option_items_unit_fkey foreign key (food_id, unit_id)
    references public.food_units (food_id, id),
  constraint own_option_items_target check ((dish_id is null) <> (food_id is null)),
  constraint own_option_items_amount check (
    (dish_id is null or (amount is null and unit_id is null)) and (unit_id is null or amount is not null)
  )
);
create index own_option_items_household_option_idx on public.own_option_items (household_id, option_id);
create index own_option_items_dish_idx on public.own_option_items (household_id, dish_id);
create index own_option_items_food_idx on public.own_option_items (household_id, food_id);
create index own_option_items_unit_idx on public.own_option_items (food_id, unit_id);

alter table public.own_options enable row level security;
alter table public.own_option_items enable row level security;

create policy "Miembros ven las opciones propias" on public.own_options
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean opciones propias" on public.own_options
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros editan opciones propias" on public.own_options
  for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros borran opciones propias" on public.own_options
  for delete to authenticated using ((select private.is_household_member(household_id)));

create policy "Miembros ven los elementos propios" on public.own_option_items
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean elementos propios" on public.own_option_items
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros editan elementos propios" on public.own_option_items
  for update to authenticated
  using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros borran elementos propios" on public.own_option_items
  for delete to authenticated using ((select private.is_household_member(household_id)));

revoke all on public.own_options from anon, authenticated;
revoke all on public.own_option_items from anon, authenticated;
grant select, insert, update, delete on public.own_options to authenticated;
grant select, insert, update, delete on public.own_option_items to authenticated;

-- La fila de una dieta que viene de una propia de la casa. Composite FK con NO ACTION (como el resto): las RPC
-- sueltan o borran las filas antes de borrar la propia. MATCH SIMPLE: sin own_option_id no se comprueba nada.
-- Una fila is_own sin own_option_id es una propia ARCHIVADA: su propia de la casa se borró, pero había elecciones de
-- días ya pasados que la usan y se queda (desmarcada) para que ese plan siga leyéndose igual.
alter table public.diet_options
  add column own_option_id uuid,
  add constraint diet_options_own_option_fkey foreign key (household_id, own_option_id)
    references public.own_options (household_id, id),
  add constraint diet_options_own_option_is_own check (own_option_id is null or is_own);
create index diet_options_own_option_idx on public.diet_options (household_id, own_option_id);
create unique index diet_options_slot_own_key on public.diet_options (slot_id, own_option_id)
  where own_option_id is not null;

-- Una dieta está «viva» si ninguna posterior ha empezado ya: la vigente y las futuras. Editar o borrar una propia
-- solo reescribe las vivas; las de dietas ya terminadas conservan lo que se comió.
create function private.diet_is_live(hid uuid, diet_ref uuid) returns boolean
language sql stable set search_path = '' as $$
  select not exists (
    select 1 from public.diets d join public.diets n on n.household_id = d.household_id
    where d.household_id = hid and d.id = diet_ref
      and n.starts_on > d.starts_on and n.starts_on <= (now() at time zone 'Europe/Madrid')::date
  );
$$;

-- Valida items: [{dish_id | food_id, amount?, unit_id?}], de 1 a 12; un plato no lleva cantidad (la calcula la app)
-- y un alimento puede ir sin ella. Mismas reglas que add_own_option (fase 23). Error: invalid_option.
create function private.check_own_items(hid uuid, items jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 1 and 12 then
    raise exception 'invalid_option';
  end if;
  begin
    perform count(nullif(i->>'dish_id', '')::uuid) + count(nullif(i->>'food_id', '')::uuid)
      + count(nullif(i->>'amount', '')::numeric) + count(nullif(i->>'unit_id', '')::uuid)
    from jsonb_array_elements(items) i;
  exception when others then
    raise exception 'invalid_option';
  end;

  if exists (
    select 1 from jsonb_array_elements(items) i
    where jsonb_typeof(i) is distinct from 'object'
       -- Exactamente uno de los dos.
       or (nullif(i->>'dish_id', '') is null) = (nullif(i->>'food_id', '') is null)
       or (nullif(i->>'dish_id', '') is not null
           and (nullif(i->>'amount', '') is not null or nullif(i->>'unit_id', '') is not null
                or not exists (select 1 from public.dishes d
                               where d.household_id = hid and d.id = (i->>'dish_id')::uuid)))
       or (nullif(i->>'food_id', '') is not null
           and not exists (select 1 from public.foods f
                           where f.household_id = hid and f.id = (i->>'food_id')::uuid))
       or (nullif(i->>'amount', '') is not null
           and (i->>'amount')::numeric not between 0.01 and 9999.99)
       or (nullif(i->>'unit_id', '') is not null
           and (nullif(i->>'amount', '') is null
                or not exists (select 1 from public.food_units u
                               where u.food_id = (i->>'food_id')::uuid and u.id = (i->>'unit_id')::uuid)))
  ) then
    raise exception 'invalid_option';
  end if;
end;
$$;

create function private.insert_own_items(hid uuid, own_id uuid, items jsonb) returns void
language sql security invoker set search_path = '' as $$
  insert into public.own_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, position)
  select hid, own_id, nullif(i.item->>'dish_id', '')::uuid, nullif(i.item->>'food_id', '')::uuid,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid, (i.ord - 1)::smallint
  from jsonb_array_elements(items) with ordinality as i(item, ord);
$$;

-- Crea la opción de la casa (sin tocar ninguna dieta). Devuelve su id. Errores: invalid_option y
-- duplicate_own_option (mismo nombre normalizado en esa comida; el id de la existente va en el DETAIL).
create function private.create_own_option(hid uuid, for_meal public.meal_type, name text, description text, items jsonb)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  clean_name text := trim(coalesce(name, ''));
  clean_description text := nullif(trim(coalesce(description, '')), '');
  existing uuid;
  new_id uuid;
begin
  if char_length(clean_name) not between 1 and 120 or char_length(coalesce(clean_description, '')) > 500 then
    raise exception 'invalid_option';
  end if;
  perform private.check_own_items(hid, items);

  select o.id into existing from public.own_options o
  where o.household_id = hid and o.meal = for_meal and o.name_key = private.own_name_key(clean_name);
  if found then
    raise exception 'duplicate_own_option' using detail = existing::text;
  end if;

  begin
    insert into public.own_options (household_id, meal, name, description)
    values (hid, for_meal, clean_name, clean_description)
    returning id into new_id;
  exception when unique_violation then
    select o.id into existing from public.own_options o
    where o.household_id = hid and o.meal = for_meal and o.name_key = private.own_name_key(clean_name);
    raise exception 'duplicate_own_option' using detail = existing::text;
  end;

  perform private.insert_own_items(hid, new_id, items);
  return new_id;
end;
$$;

-- Lleva la propia a la dieta: una fila de diet_options, marcada y al final (así no cambia la opción por defecto), en
-- cada bloque no libre de su comida (`whole`) o solo en `only_slot`; la que ya esté se deja. Devuelve la fila de
-- only_slot (null si no se pidió o no aplica).
create function private.materialize_own_option(hid uuid, own_id uuid, diet_ref uuid, only_slot uuid, whole boolean)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  src record;
  target record;
  row_id uuid;
  result uuid;
begin
  select o.meal, o.name, o.description into src
  from public.own_options o where o.household_id = hid and o.id = own_id;
  if not found then
    raise exception 'not_found';
  end if;

  for target in
    select s.id from public.diet_slots s
    where s.household_id = hid and s.diet_id = diet_ref and s.meal = src.meal and not s.is_free
      and (whole or s.id = only_slot)
  loop
    select o.id into row_id from public.diet_options o
    where o.household_id = hid and o.slot_id = target.id and o.own_option_id = own_id;
    if row_id is null then
      insert into public.diet_options (household_id, slot_id, position, name, description, selected, is_own, own_option_id)
      values (hid, target.id,
        (select coalesce(max(o.position), -1) + 1 from public.diet_options o
         where o.household_id = hid and o.slot_id = target.id),
        src.name, src.description, true, true, own_id)
      returning id into row_id;

      insert into public.diet_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, position)
      select hid, row_id, i.dish_id, i.food_id, i.amount, i.unit_id, i.position
      from public.own_option_items i where i.household_id = hid and i.option_id = own_id;
    end if;
    if target.id = only_slot then
      result := row_id;
    end if;
  end loop;
  return result;
end;
$$;

-- Todas las propias de la casa a una dieta (la usa import_diet): premarcadas en cada comida que exista.
create function private.attach_own_options(hid uuid, diet_ref uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  own_id uuid;
begin
  for own_id in
    select o.id from public.own_options o where o.household_id = hid order by o.created_at, o.name_key, o.id
  loop
    perform private.materialize_own_option(hid, own_id, diet_ref, null, true);
  end loop;
end;
$$;

-- Copia nombre, descripción y elementos de la casa a las filas de las dietas vivas. Los ids de las filas no
-- cambian, así que las marcas y las elecciones del plan se quedan.
create function private.sync_own_option(hid uuid, own_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.diet_options o set name = src.name, description = src.description
  from public.own_options src
  where src.household_id = hid and src.id = own_id and o.household_id = hid and o.own_option_id = own_id
    and exists (select 1 from public.diet_slots s
                where s.household_id = hid and s.id = o.slot_id and private.diet_is_live(hid, s.diet_id));

  delete from public.diet_option_items i using public.diet_options o
  where i.household_id = hid and o.household_id = hid and o.id = i.option_id and o.own_option_id = own_id
    and exists (select 1 from public.diet_slots s
                where s.household_id = hid and s.id = o.slot_id and private.diet_is_live(hid, s.diet_id));

  insert into public.diet_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, position)
  select hid, o.id, i.dish_id, i.food_id, i.amount, i.unit_id, i.position
  from public.diet_options o
  join public.own_option_items i on i.household_id = hid and i.option_id = own_id
  where o.household_id = hid and o.own_option_id = own_id
    and exists (select 1 from public.diet_slots s
                where s.household_id = hid and s.id = o.slot_id and private.diet_is_live(hid, s.diet_id));
end;
$$;

-- Crea una opción propia de la casa. Con `slot` la lleva a la dieta de ese bloque (a todos los bloques no libres de
-- esa comida con all_days; el bloque debe ser de `for_meal` y no libre); sin él, a la dieta vigente (todos sus
-- bloques de esa comida) y a las futuras, si las hay. Devuelve {id: la propia, option_id: la fila de `slot` o null}.
-- Errores: not_member, not_found, invalid_option, duplicate_own_option (DETAIL = id de la existente).
create function public.create_own_option(
  hid uuid, for_meal public.meal_type, name text, description text, items jsonb,
  slot uuid default null, all_days boolean default false
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  diets_ref uuid[];
  diet_ref uuid;
  slot_meal public.meal_type;
  slot_free boolean;
  own_id uuid;
  row_id uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  if slot is not null then
    select s.diet_id, s.meal, s.is_free into diet_ref, slot_meal, slot_free
    from public.diet_slots s where s.household_id = hid and s.id = slot;
    if not found then
      raise exception 'not_found';
    end if;
    if slot_free or slot_meal is distinct from for_meal then
      raise exception 'invalid_option';
    end if;
    diets_ref := array[diet_ref];
  else
    -- La vigente y las futuras (las «vivas», como diet_is_live): todas llevan la propia.
    select coalesce(array_agg(d.id order by d.starts_on), '{}') into diets_ref from public.diets d
    where d.household_id = hid and (d.starts_on > (now() at time zone 'Europe/Madrid')::date or d.id = (
      select c.id from public.diets c where c.household_id = hid
        and c.starts_on <= (now() at time zone 'Europe/Madrid')::date order by c.starts_on desc limit 1));
  end if;
  -- Como set_diet_choices: dos cambios de la misma dieta se hacen en orden.
  perform 1 from public.diets d where d.household_id = hid and d.id = any (diets_ref) order by d.starts_on for update;

  own_id := private.create_own_option(hid, for_meal, name, description, items);
  foreach diet_ref in array diets_ref loop
    row_id := coalesce(
      private.materialize_own_option(hid, own_id, diet_ref, slot, slot is null or coalesce(all_days, false)), row_id);
  end loop;
  return jsonb_build_object('id', own_id, 'option_id', row_id);
end;
$$;
revoke execute on function public.create_own_option(uuid, public.meal_type, text, text, jsonb, uuid, boolean) from public, anon;
grant execute on function public.create_own_option(uuid, public.meal_type, text, text, jsonb, uuid, boolean) to authenticated;

-- add_own_option (fase 23), misma firma y mismo resultado (la opción creada en `slot`): ahora crea la propia de la
-- casa y la lleva a la dieta. Un nombre repetido en esa comida da duplicate_own_option en vez de un duplicado.
create or replace function public.add_own_option(
  hid uuid, slot uuid, all_days boolean, name text, description text, items jsonb
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  diet_ref uuid;
  meal_ref public.meal_type;
  free_ref boolean;
  own_id uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  select s.diet_id, s.meal, s.is_free into diet_ref, meal_ref, free_ref
  from public.diet_slots s where s.household_id = hid and s.id = slot;
  if not found then
    raise exception 'not_found';
  end if;
  perform 1 from public.diets d where d.household_id = hid and d.id = diet_ref for update;

  if free_ref then
    raise exception 'invalid_option';
  end if;

  own_id := private.create_own_option(hid, meal_ref, name, description, items);
  return private.materialize_own_option(hid, own_id, diet_ref, slot, coalesce(all_days, false));
end;
$$;

-- Edita la propia de la casa (nombre, descripción y elementos; la comida no cambia) y lo refleja en las filas de las
-- dietas vivas. Errores: not_member, not_found, invalid_option, duplicate_own_option.
create function public.update_own_option(hid uuid, own_id uuid, name text, description text, items jsonb)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  meal_ref public.meal_type;
  clean_name text := trim(coalesce(name, ''));
  clean_description text := nullif(trim(coalesce(description, '')), '');
  existing uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  select o.meal into meal_ref from public.own_options o where o.household_id = hid and o.id = own_id for update;
  if not found then
    raise exception 'not_found';
  end if;
  if char_length(clean_name) not between 1 and 120 or char_length(coalesce(clean_description, '')) > 500 then
    raise exception 'invalid_option';
  end if;
  perform private.check_own_items(hid, items);

  select o.id into existing from public.own_options o
  where o.household_id = hid and o.meal = meal_ref and o.id <> own_id and o.name_key = private.own_name_key(clean_name);
  if found then
    raise exception 'duplicate_own_option' using detail = existing::text;
  end if;

  begin
    update public.own_options o set name = clean_name, description = clean_description, updated_at = now()
    where o.household_id = hid and o.id = own_id;
  exception when unique_violation then
    select o.id into existing from public.own_options o
    where o.household_id = hid and o.meal = meal_ref and o.id <> own_id and o.name_key = private.own_name_key(clean_name);
    raise exception 'duplicate_own_option' using detail = existing::text;
  end;

  delete from public.own_option_items i where i.household_id = hid and i.option_id = own_id;
  perform private.insert_own_items(hid, own_id, items);
  perform private.sync_own_option(hid, own_id);
end;
$$;
revoke execute on function public.update_own_option(uuid, uuid, text, text, jsonb) from public, anon;
grant execute on function public.update_own_option(uuid, uuid, text, text, jsonb) to authenticated;

-- Borra la propia de la casa: sale de las opciones futuras y de la dieta vigente, sin reescribir el pasado.
--  · Las elecciones desde mañana (plan_date > hoy) que la usan se borran (la comida vuelve a su opción por defecto),
--    de la casa y por persona (por eso security definer: plan_person_choices solo se escribe por RPC; todo va filtrado por hid).
--  · La fila de una dieta sin elecciones de hoy hacia atrás se borra.
--  · La que sí las tiene se ARCHIVA: pierde own_option_id y, si la dieta está viva, se desmarca, para que lo ya
--    comido siga leyéndose igual y no vuelva a ofrecerse.
--  · Un bloque vivo que se quede sin ninguna marcada vuelve a marcar su primera opción ofrecida; si no le queda
--    ninguna, el borrado falla (last_option) y no cambia nada.
-- Las confirmaciones no cuelgan de la opción, así que no se tocan. Errores: not_member, not_found, last_option.
create function public.delete_own_option(hid uuid, own_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  rows_ref uuid[];
  slots_ref uuid[];
  slot_ref uuid;
  fallback uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  perform 1 from public.own_options o where o.household_id = hid and o.id = own_id for update;
  if not found then
    raise exception 'not_found';
  end if;

  -- Los bloques vivos donde está, para repasarlos al final.
  select coalesce(array_agg(distinct o.slot_id), '{}') into slots_ref
  from public.diet_options o join public.diet_slots s on s.household_id = hid and s.id = o.slot_id
  where o.household_id = hid and o.own_option_id = own_id and private.diet_is_live(hid, s.diet_id);

  select coalesce(array_agg(o.id), '{}') into rows_ref
  from public.diet_options o where o.household_id = hid and o.own_option_id = own_id;

  delete from public.plan_choices c
  where c.household_id = hid and c.option_id = any (rows_ref) and c.plan_date > today;
  delete from public.plan_person_choices c
  where c.household_id = hid and c.option_id = any (rows_ref) and c.plan_date > today;

  delete from public.diet_options o
  where o.household_id = hid and o.id = any (rows_ref)
    and not exists (select 1 from public.plan_choices c where c.household_id = hid and c.option_id = o.id)
    and not exists (select 1 from public.plan_person_choices c where c.household_id = hid and c.option_id = o.id);

  update public.diet_options o set own_option_id = null,
    selected = case when exists (select 1 from public.diet_slots s
                                 where s.household_id = hid and s.id = o.slot_id and private.diet_is_live(hid, s.diet_id))
                    then false else o.selected end
  where o.household_id = hid and o.own_option_id = own_id;

  foreach slot_ref in array slots_ref loop
    if not exists (select 1 from public.diet_options o where o.household_id = hid and o.slot_id = slot_ref
                   and o.selected and not (o.is_own and o.own_option_id is null)) then
      select o.id into fallback from public.diet_options o
      where o.household_id = hid and o.slot_id = slot_ref and not (o.is_own and o.own_option_id is null)
      order by o.position, o.id limit 1;
      if fallback is null then
        raise exception 'last_option';
      end if;
      update public.diet_options o set selected = true where o.household_id = hid and o.id = fallback;
    end if;
  end loop;

  delete from public.own_options o where o.household_id = hid and o.id = own_id;
end;
$$;
revoke execute on function public.delete_own_option(uuid, uuid) from public, anon;
grant execute on function public.delete_own_option(uuid, uuid) to authenticated;

-- E. Rescate: las opciones propias ya creadas en las dietas pasan a la casa, una por casa + comida + nombre
-- normalizado (la de la dieta más reciente; a igualdad, la del bloque «todos los días» y la última de su bloque), con
-- sus elementos, y las filas existentes se enlazan. Las filas siguen marcadas como estaban, salvo las duplicadas archivadas de dietas vivas (se desmarcan). Es una
-- función para poder probarla (supabase/tests/own_options_house.test.sql); la migración la ejecuta una vez.
-- Sin hid: lee todas las casas, por eso nadie más que el dueño puede llamarla.
create function private.rescue_own_options() returns void
language plpgsql security invoker set search_path = '' as $$
begin
  drop table if exists pg_temp.own_pick;
  create temporary table own_pick as
  select distinct on (o.household_id, s.meal, private.own_name_key(o.name))
    o.id as src_id, o.household_id, s.meal, trim(o.name) as name, o.description
  from public.diet_options o
  join public.diet_slots s on s.household_id = o.household_id and s.id = o.slot_id
  join public.diets d on d.household_id = s.household_id and d.id = s.diet_id
  where o.is_own and o.own_option_id is null
    and not exists (select 1 from public.own_options x where x.household_id = o.household_id
                    and x.meal = s.meal and x.name_key = private.own_name_key(o.name))
  order by o.household_id, s.meal, private.own_name_key(o.name), d.starts_on desc, (s.week is null) desc,
    o.position desc, o.id;

  insert into public.own_options (household_id, meal, name, description)
  select p.household_id, p.meal, p.name, p.description from pg_temp.own_pick p;

  insert into public.own_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, position)
  select p.household_id, n.id, i.dish_id, i.food_id, i.amount, i.unit_id, i.position
  from pg_temp.own_pick p
  join public.own_options n on n.household_id = p.household_id and n.meal = p.meal
    and n.name_key = private.own_name_key(p.name)
  join public.diet_option_items i on i.household_id = p.household_id and i.option_id = p.src_id;

  -- Si un bloque tenía dos propias con el mismo nombre (antes se podía), solo la primera se enlaza; la otra queda
  -- como propia archivada (is_own sin own_option_id) y no se toca.
  update public.diet_options o set own_option_id = m.own_id
  from (
    select o2.id, n.id as own_id,
      row_number() over (partition by o2.slot_id, n.id order by o2.position, o2.id) as rn
    from public.diet_options o2
    join public.diet_slots s on s.household_id = o2.household_id and s.id = o2.slot_id
    join public.own_options n on n.household_id = o2.household_id and n.meal = s.meal
      and n.name_key = private.own_name_key(o2.name)
    where o2.is_own and o2.own_option_id is null
      and not exists (select 1 from public.diet_options x where x.slot_id = o2.slot_id and x.own_option_id = n.id)
  ) m
  where o.id = m.id and m.rn = 1;

  -- Las duplicadas que quedan archivadas en dietas vivas no se ofrecen: se desmarcan. Si alguna estaba marcada y su
  -- gemela enlazada no, la marca pasa a la enlazada para que el bloque no se quede sin ninguna.
  update public.diet_options l set selected = true
  where not l.selected and l.own_option_id is not null and exists (
    select 1 from public.diet_options d
    where d.household_id = l.household_id and d.slot_id = l.slot_id and d.is_own and d.own_option_id is null
      and d.selected and private.own_name_key(d.name) = private.own_name_key(l.name));
  update public.diet_options o set selected = false
  from public.diet_slots s
  where s.household_id = o.household_id and s.id = o.slot_id and o.is_own and o.own_option_id is null and o.selected
    and private.diet_is_live(o.household_id, s.diet_id);

  drop table pg_temp.own_pick;
end;
$$;
revoke execute on function private.rescue_own_options() from public, anon, authenticated;
select private.rescue_own_options();

-- copy_diet_days: copia también own_option_id (la fila de la copia sigue enlazada a la propia de la casa).
-- Si diet_options o diet_option_items ganan una columna, hay que copiarla aquí.

create or replace function public.copy_diet_days(hid uuid, diet uuid, copies jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  weeks_ref smallint;
  c record;
  source_slot record;
  new_slot uuid;
  opt record;
  new_option uuid;
  created integer := 0;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  -- Como set_diet_choices: dos cambios de la misma dieta se hacen en orden.
  select d.rotation_weeks into weeks_ref from public.diets d where d.household_id = hid and d.id = diet for update;
  if not found then
    raise exception 'not_found';
  end if;
  if jsonb_typeof(copies) is distinct from 'array' or jsonb_array_length(copies) not between 1 and 56 then
    raise exception 'invalid_copy';
  end if;
  begin
    perform count((x->>'meal')::public.meal_type) + count((x->>'from_week')::smallint)
      + count((x->>'from_weekday')::smallint) + count((x->>'to_week')::smallint) + count((x->>'to_weekday')::smallint)
    from jsonb_array_elements(copies) x;
  exception when others then
    raise exception 'invalid_copy';
  end;

  for c in
    select (x->>'meal')::public.meal_type as meal,
           (x->>'from_week')::smallint as from_week, (x->>'from_weekday')::smallint as from_weekday,
           (x->>'to_week')::smallint as to_week, (x->>'to_weekday')::smallint as to_weekday
    from jsonb_array_elements(copies) x
  loop
    if c.to_week is null or c.to_weekday is null or c.to_week not between 1 and weeks_ref
       or c.to_weekday not between 1 and 7 then
      raise exception 'invalid_copy';
    end if;
    select s.id, s.is_free into source_slot from public.diet_slots s
    where s.household_id = hid and s.diet_id = diet and s.meal = c.meal
      and s.week = c.from_week and s.weekday = c.from_weekday;
    if not found then
      raise exception 'invalid_copy';
    end if;
    -- El destino no puede existir (tampoco creado por otra copia de esta llamada, ni ser el propio origen). Lo
    -- impide el índice único, pero así el error es 'invalid_copy' y no un 23505.
    if exists (
      select 1 from public.diet_slots s
      where s.household_id = hid and s.diet_id = diet and s.meal = c.meal
        and s.week = c.to_week and s.weekday = c.to_weekday
    ) then
      raise exception 'invalid_copy';
    end if;

    insert into public.diet_slots (household_id, diet_id, meal, week, weekday, is_free)
    values (hid, diet, c.meal, c.to_week, c.to_weekday, source_slot.is_free)
    returning id into new_slot;

    for opt in
      select o.id, o.position, o.name, o.description, o.selected, o.is_own, o.own_option_id from public.diet_options o
      where o.household_id = hid and o.slot_id = source_slot.id
      order by o.position
    loop
      insert into public.diet_options (household_id, slot_id, position, name, description, selected, is_own, own_option_id)
      values (hid, new_slot, opt.position, opt.name, opt.description, opt.selected, opt.is_own, opt.own_option_id)
      returning id into new_option;

      insert into public.diet_option_items
        (household_id, option_id, dish_id, food_id, amount, unit_id, position, alt_group, selected)
      select hid, new_option, i.dish_id, i.food_id, i.amount, i.unit_id, i.position, i.alt_group, i.selected
      from public.diet_option_items i
      where i.household_id = hid and i.option_id = opt.id;
    end loop;
    created := created + 1;
  end loop;
  return created;
end;
$$;
revoke execute on function public.copy_diet_days(uuid, uuid, jsonb) from public, anon;
grant execute on function public.copy_diet_days(uuid, uuid, jsonb) to authenticated;

-- replace_diet_food: también cambia los elementos de las opciones propias de la casa.
create or replace function public.replace_diet_food(hid uuid, from_food uuid, to_food uuid) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  changed integer := 0;
  n integer;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if from_food = to_food
    or not exists (select 1 from public.foods f where f.id = from_food and f.household_id = hid)
    or not exists (select 1 from public.foods f where f.id = to_food and f.household_id = hid and not f.is_household) then
    raise exception 'not_found';
  end if;

  -- Fase 67: las opciones propias de la casa llevan el mismo cambio (las filas de las dietas ya salen en el de abajo).
  update public.own_option_items i set
    food_id = to_food,
    unit_id = (select tu.id from public.food_units fu
      join public.food_units tu on tu.food_id = to_food and lower(tu.name) = lower(fu.name)
      where fu.id = i.unit_id limit 1),
    amount = case
      when i.unit_id is null then i.amount
      when exists (select 1 from public.food_units fu
        join public.food_units tu on tu.food_id = to_food and lower(tu.name) = lower(fu.name)
        where fu.id = i.unit_id) then i.amount
      else round(i.amount * (select fu.grams from public.food_units fu where fu.id = i.unit_id), 2)
    end
  where i.household_id = hid and i.food_id = from_food;

  update public.diet_option_items i set
    food_id = to_food,
    unit_id = (select tu.id from public.food_units fu
      join public.food_units tu on tu.food_id = to_food and lower(tu.name) = lower(fu.name)
      where fu.id = i.unit_id limit 1),
    amount = case
      when i.unit_id is null then i.amount
      when exists (select 1 from public.food_units fu
        join public.food_units tu on tu.food_id = to_food and lower(tu.name) = lower(fu.name)
        where fu.id = i.unit_id) then i.amount
      else round(i.amount * (select fu.grams from public.food_units fu where fu.id = i.unit_id), 2)
    end
  where i.household_id = hid and i.food_id = from_food;
  get diagnostics n = row_count;
  changed := changed + n;

  begin
    update public.dish_ingredients i set
      food_id = to_food,
      unit_id = (select tu.id from public.food_units fu
        join public.food_units tu on tu.food_id = to_food and lower(tu.name) = lower(fu.name)
        where fu.id = i.unit_id limit 1),
      amount = case
        when i.unit_id is null or i.amount is null then i.amount
        when exists (select 1 from public.food_units fu
          join public.food_units tu on tu.food_id = to_food and lower(tu.name) = lower(fu.name)
          where fu.id = i.unit_id) then i.amount
        else round(i.amount * (select fu.grams from public.food_units fu where fu.id = i.unit_id), 2)
      end
    where i.household_id = hid and i.food_id = from_food;
    get diagnostics n = row_count;
    changed := changed + n;
  exception when unique_violation then
    -- Un plato que ya lleva el alimento nuevo: no se puede juntar sin decidir qué cantidad queda.
    raise exception 'food_in_dish';
  end;

  update public.diets d set
    breakfast_coffee_food_id = case when d.breakfast_coffee_food_id = from_food then to_food else d.breakfast_coffee_food_id end,
    breakfast_milk_food_id = case when d.breakfast_milk_food_id = from_food then to_food else d.breakfast_milk_food_id end
  where d.household_id = hid and (d.breakfast_coffee_food_id = from_food or d.breakfast_milk_food_id = from_food);
  get diagnostics n = row_count;
  changed := changed + n;

  return changed;
end;
$$;
revoke execute on function public.replace_diet_food(uuid, uuid, uuid) from public, anon;
grant execute on function public.replace_diet_food(uuid, uuid, uuid) to authenticated;

-- import_diet: la última íntegra (20261213140000_food_main_kind.sql), más las opciones propias de la casa (fase 67).
create or replace function public.import_diet(hid uuid, payload jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  did uuid;
  weeks smallint := (payload->'diet'->>'rotation_weeks')::smallint;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  -- Una dieta sin bloques no tiene sentido; un bloque libre no lleva opciones y uno que no es libre las necesita.
  if jsonb_typeof(payload->'diet'->'slots') is distinct from 'array'
     or jsonb_array_length(payload->'diet'->'slots') = 0 then
    raise exception 'invalid_diet';
  end if;

  if weeks is null or weeks not between 1 and 4 then
    raise exception 'invalid_diet';
  end if;

  if exists (
    select 1 from jsonb_array_elements(coalesce(payload->'dishes', '[]')) d
    where not private.dish_shares_valid(coalesce(d->'ingredients', '[]'))
  ) then
    raise exception 'invalid_shares';
  end if;

  if exists (
    select 1 from jsonb_array_elements(payload->'diet'->'slots') s
    where (s->>'week')::smallint > weeks
       or (not coalesce((s->>'is_free')::boolean, false) and jsonb_array_length(coalesce(s->'options', '[]')) = 0)
       or (coalesce((s->>'is_free')::boolean, false) and jsonb_array_length(coalesce(s->'options', '[]')) > 0)
  ) then
    raise exception 'invalid_diet';
  end if;

  -- Cada «o» tiene exactamente un elemento elegido y cada comida que no es libre, alguna opción marcada.
  if exists (
    select 1 from jsonb_array_elements(payload->'diet'->'slots') s,
      jsonb_array_elements(coalesce(s->'options', '[]')) o,
      jsonb_array_elements(o->'items') i
    where nullif(i->>'alt_group', '') is not null
    group by o->>'id', i->>'alt_group'
    having count(*) filter (where coalesce((i->>'selected')::boolean, true)) <> 1
  ) or exists (
    select 1 from jsonb_array_elements(payload->'diet'->'slots') s
    where not coalesce((s->>'is_free')::boolean, false)
      and not exists (select 1 from jsonb_array_elements(coalesce(s->'options', '[]')) o
                      where coalesce((o->>'selected')::boolean, true))
  ) then
    raise exception 'invalid_diet';
  end if;

  insert into public.foods (id, household_id, name, category, kcal_100g, protein_100g, carbs_100g,
    fat_100g, default_store, default_location, is_pantry_staple, max_serving_g, keeping, stock_mode, open_days,
    main_kind) -- 36
  select (f->>'id')::uuid, hid, trim(f->>'name'), (f->>'category')::public.food_category,
    (f->>'kcal_100g')::numeric, (f->>'protein_100g')::numeric, (f->>'carbs_100g')::numeric,
    (f->>'fat_100g')::numeric, (f->>'default_store')::public.store_kind,
    (f->>'default_location')::public.storage_location,
    coalesce((f->>'is_pantry_staple')::boolean, false), nullif(f->>'max_serving_g', '')::numeric,
    coalesce(nullif(f->>'keeping', '')::public.food_keeping, 'freezes'),
    coalesce(nullif(f->>'stock_mode', '')::public.food_stock_mode, 'weighed'),
    nullif(f->>'open_days', '')::smallint,
    nullif(f->>'main_kind', '')::public.main_kind -- 36
  from jsonb_array_elements(coalesce(payload->'foods', '[]')) f;

  insert into public.food_units (id, household_id, food_id, name, grams)
  select coalesce((u->>'id')::uuid, gen_random_uuid()), hid, (u->>'food_id')::uuid, trim(u->>'name'), (u->>'grams')::numeric
  from jsonb_array_elements(coalesce(payload->'units', '[]')) u;

  insert into public.dishes (id, household_id, name, batch_friendly, fridge_days, steps)
  select (d->>'id')::uuid, hid, trim(d->>'name'), coalesce((d->>'batch_friendly')::boolean, false),
    (d->>'fridge_days')::smallint,
    array(select trim(st) from jsonb_array_elements_text(coalesce(d->'steps', '[]')) st)
  from jsonb_array_elements(coalesce(payload->'dishes', '[]')) d;

  insert into public.dish_ingredients (household_id, dish_id, food_id, role, amount, unit_id,
    basis, counts_kcal, position, share_pct, min_amount, max_amount)
  select hid, (d->>'id')::uuid, (i.item->>'food_id')::uuid, (i.item->>'role')::public.ingredient_role,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid,
    nullif(i.item->>'basis', '')::public.quantity_basis,
    coalesce((i.item->>'counts_kcal')::boolean, false), (i.ord - 1)::smallint,
    case when i.item->>'role' in ('main_protein', 'main_carb')
      then coalesce(nullif(i.item->>'share_pct', '')::numeric, 100) else 100 end,
    nullif(i.item->>'min_amount', '')::numeric, nullif(i.item->>'max_amount', '')::numeric
  from jsonb_array_elements(coalesce(payload->'dishes', '[]')) d,
    jsonb_array_elements(d->'ingredients') with ordinality as i(item, ord);

  insert into public.diets (household_id, name, starts_on, first_meal, rotation_weeks,
    breakfast_coffee_food_id, breakfast_milk_food_id, breakfast_milk_g, breakfast_drink_chosen)
  values (hid, trim(payload->'diet'->>'name'), (payload->'diet'->>'starts_on')::date,
    (payload->'diet'->>'first_meal')::public.meal_type, weeks,
    nullif(payload->'diet'->>'breakfast_coffee_food_id', '')::uuid,
    nullif(payload->'diet'->>'breakfast_milk_food_id', '')::uuid,
    coalesce(nullif(payload->'diet'->>'breakfast_milk_g', '')::numeric, 150),
    coalesce((payload->'diet'->>'breakfast_drink_chosen')::boolean, false))
  returning id into did;

  insert into public.diet_slots (id, household_id, diet_id, meal, week, weekday, is_free)
  select (s->>'id')::uuid, hid, did, (s->>'meal')::public.meal_type, (s->>'week')::smallint,
    (s->>'weekday')::smallint, coalesce((s->>'is_free')::boolean, false)
  from jsonb_array_elements(payload->'diet'->'slots') s;

  insert into public.diet_options (id, household_id, slot_id, position, name, description, selected)
  select (o.item->>'id')::uuid, hid, (s->>'id')::uuid, (o.ord - 1)::smallint, trim(o.item->>'name'),
    nullif(trim(o.item->>'description'), ''), coalesce((o.item->>'selected')::boolean, true)
  from jsonb_array_elements(payload->'diet'->'slots') s,
    jsonb_array_elements(coalesce(s->'options', '[]')) with ordinality as o(item, ord);

  insert into public.diet_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, position,
    alt_group, selected)
  select hid, (o->>'id')::uuid, nullif(i.item->>'dish_id', '')::uuid, nullif(i.item->>'food_id', '')::uuid,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid, (i.ord - 1)::smallint,
    nullif(i.item->>'alt_group', '')::smallint, coalesce((i.item->>'selected')::boolean, true)
  from jsonb_array_elements(payload->'diet'->'slots') s,
    jsonb_array_elements(coalesce(s->'options', '[]')) o,
    jsonb_array_elements(o->'items') with ordinality as i(item, ord);

  -- Fase 67: la dieta nueva trae todas las opciones propias de la casa, premarcadas, en cada comida que exista.
  perform private.attach_own_options(hid, did);

  return did;
end;
$$;

revoke execute on function public.import_diet(uuid, jsonb) from public, anon;
grant execute on function public.import_diet(uuid, jsonb) to authenticated;

