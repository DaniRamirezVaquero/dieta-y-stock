-- #294: «es un envase que se abre» deja de deducirse solo del formato de compra. `foods.opens` null = lo dice el formato
-- (como hasta ahora, así ningún alimento cambia); true/false = lo que la persona ha marcado en la ficha.
alter table public.foods add column opens boolean;

-- Espejo de isLooseFood (src/lib/foodPack.ts).
create or replace function private.food_is_loose(hid uuid, fid uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.foods f
    left join public.food_units pu on pu.id = f.purchase_unit_id and pu.food_id = f.id
    where f.id = fid and f.household_id = hid
      and coalesce(not f.opens, f.open_days is null and f.open_unit_id is null
        and ((f.purchase_step_g is not null and f.purchase_unit_id is null)
          or pu.name ~* '^(ud|uds|unidad|pieza)\M'))
  )
$$;

-- Lo que no se abre no caduca al abrirse, venga de donde venga el cambio.
create function private.drop_open_days() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.open_days := null;
  return new;
end;
$$;
revoke execute on function private.drop_open_days() from public, anon, authenticated;

create trigger foods_not_opened_no_days
before insert or update on public.foods
for each row when (new.opens is false and new.open_days is not null)
execute function private.drop_open_days();

-- Al marcarlo como que no se abre, lo que estaba «abierto» deja de estarlo.
create function private.close_unopenable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.stock_items s set opened_on = null
  where s.household_id = new.household_id and s.food_id = new.id and s.opened_on is not null;
  return null;
end;
$$;
revoke execute on function private.close_unopenable() from public, anon, authenticated;

create trigger foods_close_unopenable
after update of opens on public.foods
for each row when (new.opens is false and old.opens is distinct from false)
execute function private.close_unopenable();

-- save_food: la última definición, más la clave `opens` (ausente = no tocar; vacía = según el formato).
do $migration$
declare
  anchor constant text := $a$delete from public.food_units fu$a$;
  addition constant text := $b$if food ? 'opens' then
    update public.foods f set opens = nullif(food->>'opens', '')::boolean where f.id = fid and f.household_id = hid;
  end if;

  delete from public.food_units fu$b$;
  definition text := pg_get_functiondef('public.save_food(uuid, jsonb, jsonb)'::regprocedure);
begin
  if strpos(definition, anchor) = 0 then
    raise exception 'no se encuentra el borrado de unidades en save_food';
  end if;
  execute replace(definition, anchor, addition);
end;
$migration$;
