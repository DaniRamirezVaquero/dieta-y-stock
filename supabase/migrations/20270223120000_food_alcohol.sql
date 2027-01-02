-- #473: «Lleva alcohol». La ficha guarda las kcal de la etiqueta; dentro de un plato el cliente cuenta solo los macros.
alter table public.foods add column has_alcohol boolean not null default false;

-- Espejo de isAlcoholName (src/lib/stockDefaults.ts).
create function private.is_alcohol_name(name text) returns boolean
language sql immutable set search_path = '' as $$
  select n ~ '^(vino|cerveza|sidra|cava|champan|vermut|licor|brandy|conac|ron|whisky|vodka|ginebra|tequila|jerez|oporto|sake|mirin)($|[^a-z0-9])'
    and n !~ '(sin alcohol|0[,.]0)'
  from (select translate(lower(btrim(name)), 'áàäâéèëêíìïîóòöôúùüûñ', 'aaaaeeeeiiiioooouuuun') as n) s
$$;

-- Lo que ya está guardado, marcado una vez por el nombre.
update public.foods set has_alcohol = true where private.is_alcohol_name(name);

-- Lo que se cree sin decir la marca (importar dieta, catálogo inicial, MCP). save_food la pisa después si llega.
create function private.propose_alcohol() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.has_alcohol := new.has_alcohol or private.is_alcohol_name(new.name);
  return new;
end;
$$;
revoke execute on function private.propose_alcohol() from public, anon, authenticated;

create trigger foods_propose_alcohol
before insert on public.foods
for each row execute function private.propose_alcohol();

-- save_food: la última definición, más la clave `has_alcohol` (ausente = no tocar).
do $migration$
declare
  anchor constant text := $a$delete from public.food_units fu$a$;
  addition constant text := $b$if food ? 'has_alcohol' then
    update public.foods f set has_alcohol = coalesce((food->>'has_alcohol')::boolean, false) where f.id = fid and f.household_id = hid;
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
