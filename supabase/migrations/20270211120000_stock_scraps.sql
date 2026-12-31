-- Issue 420: restos que casi seguro ya no existen (20 g de carne tras gastar 400). `stock_scraps` los saca del libro de
-- movimientos y `keep_stock_scraps` recuerda «Sigue ahí» para toda la casa. Todo aditivo.

-- Cantidad que tenía el envase cuando alguien dijo «Sigue ahí»: mientras no cambie, no se vuelve a preguntar.
alter table public.stock_items add column scrap_kept numeric(10, 2);

-- Envases pesados en los que queda como mucho ¼ de lo que se llevó la última salida: la comida entera (todo lo que gastó
-- de ese alimento) o lo que se sacó o se usó a mano. El mismo ¼ está en src/lib/stockScraps.ts (SCRAP_SHARE).
-- Si lo último fue un ajuste, alguien miró lo que había: no se pregunta. Las unidades enteras (una lata) las descarta el
-- cliente, que conoce las unidades del alimento. `security invoker`: manda la RLS de las tablas.
create function public.stock_scraps(hid uuid)
returns table (item_id uuid, food_id uuid, location public.storage_location, quantity numeric, taken numeric, since timestamptz)
language sql stable security invoker set search_path = '' as $$
  with levels as (
    select l.id, l.food_id, l.location, l.quantity
    from public.stock_levels l
    join public.foods f on f.household_id = l.household_id and f.id = l.food_id
    join public.stock_items i on i.household_id = l.household_id and i.id = l.id
    where l.household_id = hid and l.quantity > 0 and f.stock_mode = 'weighed'
      and i.scrap_kept is distinct from round(l.quantity, 2)
  ),
  -- Los movimientos de una misma operación comparten `created_at`; abrir un envase no cuenta como salida.
  last_change as (
    select v.id, max(m.created_at) as at
    from levels v
    join public.stock_movements m on m.household_id = hid and m.item_id = v.id
    where m.delta <> 0 and m.kind <> 'open'
    group by v.id
  ),
  outflow as (
    select c.id, c.at,
      bool_and(m.kind in ('consume', 'move')) as spent,
      sum(-m.delta) as grams,
      max(m.plan_date) as plan_date,
      max(m.meal) as meal
    from last_change c
    join public.stock_movements m on m.household_id = hid and m.item_id = c.id and m.created_at = c.at
    where m.delta <> 0 and m.kind <> 'open'
    group by c.id, c.at
  )
  select v.id, v.food_id, v.location, v.quantity, t.taken, o.at
  from levels v
  join outflow o on o.id = v.id and o.spent
  cross join lateral (
    select case when o.plan_date is null or o.meal is null then o.grams else (
      select sum(-m.delta)
      from public.stock_movements m
      join public.stock_items i on i.household_id = m.household_id and i.id = m.item_id
      where m.household_id = hid and i.food_id = v.food_id and m.kind = 'consume'
        and m.plan_date = o.plan_date and m.meal = o.meal
    ) end as taken
  ) t
  where t.taken > 0 and v.quantity <= 0.25 * t.taken
  order by o.at, v.id;
$$;
revoke execute on function public.stock_scraps(uuid) from public, anon;
grant execute on function public.stock_scraps(uuid) to authenticated;

create function public.keep_stock_scraps(hid uuid, items uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if items is null or cardinality(items) not between 1 and 100 then
    raise exception 'invalid_stock';
  end if;
  update public.stock_items s
  set scrap_kept = round(private.stock_quantity(hid, s.id), 2)
  where s.household_id = hid and s.id = any (items);
end;
$$;
revoke execute on function public.keep_stock_scraps(uuid, uuid[]) from public, anon;
grant execute on function public.keep_stock_scraps(uuid, uuid[]) to authenticated;
