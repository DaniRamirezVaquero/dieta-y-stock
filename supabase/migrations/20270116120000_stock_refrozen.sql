-- Mejora 88: un paquete descongelado y vuelto a congelar ya no lleva glaseado y rinde el 100 %. La marca va en el
-- envase (`stock_items.refrozen`); el alimento conserva su rendimiento para los demás. Todo aditivo: el cliente
-- anterior sigue valiendo.

alter table public.stock_items add column refrozen boolean not null default false;

-- Columna nueva al final para poder reemplazar la vista (security_invoker se conserva).
create or replace view public.stock_levels with (security_invoker = true) as
select i.id, i.household_id, i.food_id, i.dish_id, i.location, i.opened_on, i.list_week, i.created_at,
  sum(m.delta) as quantity, i.pack_no, i.pack_meal_date, i.pack_meal, i.pack_cut, i.refrozen
from public.stock_items i
join public.stock_movements m on m.household_id = i.household_id and m.item_id = i.id
group by i.id
having sum(m.delta) > 0;

-- Mueve un envase (o `quantity` de él) y marca o desmarca lo que queda en el destino, todo a la vez. Las comprobaciones
-- del movimiento son las de move_stock / move_stock_part. Devuelve el envase del destino.
create function public.move_stock_refrozen(
  hid uuid, item uuid, to_location public.storage_location, mark boolean, quantity numeric default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  moved uuid := item;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if mark is null then
    raise exception 'invalid_stock';
  end if;
  if quantity is null then
    perform public.move_stock(hid, item, to_location);
  else
    moved := public.move_stock_part(hid, item, quantity, to_location);
  end if;
  update public.stock_items s set refrozen = mark where s.household_id = hid and s.id = moved;
  return moved;
end;
$$;
revoke execute on function public.move_stock_refrozen(uuid, uuid, public.storage_location, boolean, numeric) from public, anon;
grant execute on function public.move_stock_refrozen(uuid, uuid, public.storage_location, boolean, numeric) to authenticated;

-- Fracción útil de lo que se va a sacar del congelador: la del alimento, salvo que entren envases recongelados (100 %).
-- Elige los envases como pickFreezerItems (src/lib/thawAmount.ts): si cambias una, cambia la otra.
create function private.frozen_yield(hid uuid, fid uuid, wanted numeric, ratio numeric) returns numeric
language sql stable set search_path = '' as $$
  with lots as (
    select l.id, l.quantity, l.created_at, l.refrozen from public.stock_levels l
    where l.household_id = hid and l.food_id = fid and l.location = 'freezer'
  ),
  target as (select least(coalesce(wanted, sum(quantity)), sum(quantity)) as grams from lots),
  one as (
    select l.refrozen, t.grams as part from lots l, target t
    where l.quantity >= t.grams - 0.5 order by l.quantity, l.created_at limit 1
  ),
  many as (
    select l.refrozen, least(l.quantity, t.grams - coalesce(sum(l.quantity) over (
      order by l.quantity desc, l.created_at, l.id rows between unbounded preceding and 1 preceding), 0)) as part
    from lots l, target t
  ),
  picked as (
    select refrozen, part from one where part > 0
    union all
    select refrozen, part from many where part > 0 and not exists (select 1 from one)
  )
  select case
    when ratio is null or not exists (select 1 from picked where refrozen) then ratio
    else (select sum(part) / sum(part / case when refrozen then 1 else ratio end) from picked)
  end;
$$;
revoke execute on function private.frozen_yield(uuid, uuid, numeric, numeric) from public, anon, authenticated;

-- El aviso de descongelar usa esa fracción. Se envuelve la expresión 'thaw_yield' dentro de claim_core sin copiar la
-- función entera; si el texto no está, la migración falla.
do $migration$
declare
  head_old constant text := $a$'thaw_yield', coalesce(f.thaw_yield,$a$;
  head_new constant text := $b$'thaw_yield', private.frozen_yield(p.household_id, need.fid, least(need.grams, need.grams + need.earlier - s.oth), coalesce(f.thaw_yield,$b$;
  tail_old constant text := $c$mp.drained_weight / mp.unit_size end)) as item$c$;
  tail_new constant text := $d$mp.drained_weight / mp.unit_size end))) as item$d$;
  definition text := pg_get_functiondef('private.claim_core(timestamptz)'::regprocedure);
begin
  if strpos(definition, head_old) = 0 or strpos(definition, tail_old) = 0 then
    raise exception 'no se encuentra thaw_yield en claim_core';
  end if;
  execute replace(replace(definition, head_old, head_new), tail_old, tail_new);
end;
$migration$;
