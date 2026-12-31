-- #295: consume_food calculaba la unidad a abrir sin el envase de Mercadona y podía dejar un envase en negativo.
-- Es la versión de 20261229120000_extra_meals.sql cambiando solo ese cálculo.

create or replace function private.consume_food(
  hid uuid, food uuid, grams numeric, d date, m public.meal_type, uid uuid, owner uuid,
  extra uuid default null
) returns numeric
language plpgsql set search_path = '' as $$
declare
  r public.stock_items;
  remaining numeric := round(grams, 2);
  taken numeric := 0;
  qty numeric;
  take numeric;
  whole numeric;
  pack numeric;
  target uuid;
begin
  -- La misma unidad que private.open_stock_item y public.use_stock_item (suelta o `food_pack`, que incluye el
  -- envase del producto de Mercadona): con otra, se sacaría de lo abierto más de lo separado (#295).
  pack := coalesce(
    (select ou.grams from public.foods f join public.food_units ou on ou.id = f.open_unit_id and ou.food_id = f.id
      where f.id = food and f.household_id = hid),
    (private.food_pack(hid, food)->>'grams')::numeric
  );

  for r in
    select s.* from public.stock_items s
    where s.household_id = hid and s.food_id = food
    order by (s.location = 'freezer'), (s.opened_on is null), s.opened_on,
      case s.location when 'fridge' then 0 when 'pantry' then 1 else 2 end, s.created_at, s.id
    for update
  loop
    exit when remaining <= 0.005;
    qty := private.stock_quantity(hid, r.id);
    continue when qty <= 0;
    take := round(least(qty, remaining), 2);
    -- De un cerrado casi entero se saca todo: no queda un envase de 0,4 g.
    if r.opened_on is null and qty - take <= 0.5 then
      take := qty;
    end if;
    target := r.id;

    if r.opened_on is null and take < qty - 0.5 then
      if pack is not null and take >= pack - 0.5 then
        whole := floor((take + 0.5) / pack) * pack;
        insert into public.stock_movements (household_id, item_id, kind, delta, user_id, plan_date, meal, for_user, extra_meal_id)
        values (hid, r.id, 'consume', -whole, uid, d, m, owner, extra);
        take := round(take - whole, 2);
        remaining := round(remaining - whole, 2);
        taken := taken + whole;
      end if;
      if take <= 0.5 then
        -- Resto despreciable (o nada): no se abre un envase por medio gramo.
        remaining := round(remaining - take, 2);
        taken := taken + take;
        continue;
      end if;
      target := private.open_stock_item(hid, r);
    end if;

    insert into public.stock_movements (household_id, item_id, kind, delta, user_id, plan_date, meal, for_user, extra_meal_id)
    values (hid, target, 'consume', -take, uid, d, m, owner, extra);
    remaining := round(remaining - take, 2);
    taken := taken + take;
  end loop;
  return taken;
end;
$$;
revoke execute on function private.consume_food(uuid, uuid, numeric, date, public.meal_type, uuid, uuid, uuid)
  from public, anon, authenticated;
