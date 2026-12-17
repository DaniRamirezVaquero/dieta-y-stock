-- Cambiar un alimento por otro en toda la dieta (p. ej. «Yogur natural» → «Yogur griego ligero» cuando la importación
-- se equivocó): elementos de las dietas (también las opciones propias), ingredientes de los platos y el café y la
-- leche del desayuno. Lo que se come es lo mismo: la cantidad se conserva. Si la unidad del alimento viejo existe en
-- el nuevo (mismo nombre, sin distinguir mayúsculas) se queda «2 yogures»; si no, pasa a gramos (2 × los gramos de
-- la unidad vieja). No toca el stock, los tickets aprendidos, el historial ni el batido de cada persona.
-- Devuelve cuántas filas ha cambiado. security invoker: la RLS de la casa decide qué se puede escribir.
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
