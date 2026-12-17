-- Fase 53 C: platos de proporción fija (purés, bizcochos, tortillas, salsas). La receta se define una vez
-- (`reference_g` = gramos de su única principal tal como está escrita; los periféricos con cantidad por ración son
-- para esos gramos) y el motor escala el plato entero como una unidad dentro de una ración total razonable.
alter table public.dishes
  add column fixed_proportion boolean not null default false,
  add column reference_g numeric(7,2),
  add column total_min_g numeric(7,2),
  add column total_max_g numeric(7,2),
  add constraint dishes_fixed_proportion_values check (
    (not fixed_proportion and reference_g is null and total_min_g is null and total_max_g is null)
    or (fixed_proportion and reference_g > 0
      and (total_min_g is null or total_min_g > 0)
      and (total_max_g is null or total_max_g > 0)
      and (total_min_g is null or total_max_g is null or total_min_g <= total_max_g))
  );

-- Un plato de proporción fija tiene exactamente una principal: es la que el motor escala y de la que cuelga el resto.
create function private.dish_proportion_valid(dish jsonb, ingredients jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select not coalesce((dish->>'fixed_proportion')::boolean, false)
    or (
      (select count(*) from jsonb_array_elements(ingredients) i where i->>'role' in ('main_protein', 'main_carb')) = 1
      and coalesce((dish->>'reference_g')::numeric, 0) > 0
    );
$$;

-- save_dish v3 (sobre la de 20261222120000_dish_prep.sql, con `prep`): guarda también la proporción fija. Si el JSON no trae `fixed_proportion`, lo que hay se conserva.
create or replace function public.save_dish(hid uuid, dish jsonb, ingredients jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  did uuid;
  new_steps text[] := array(select trim(s) from jsonb_array_elements_text(coalesce(dish->'steps', '[]')) s);
  fixed boolean := coalesce((dish->>'fixed_proportion')::boolean, false);
  ref numeric := case when fixed then nullif(dish->>'reference_g', '')::numeric end;
  tmin numeric := case when fixed then nullif(dish->>'total_min_g', '')::numeric end;
  tmax numeric := case when fixed then nullif(dish->>'total_max_g', '')::numeric end;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  if not private.dish_shares_valid(coalesce(ingredients, '[]')) then
    raise exception 'invalid_shares';
  end if;

  if not private.dish_proportion_valid(dish, coalesce(ingredients, '[]')) then
    raise exception 'invalid_proportion';
  end if;

  if dish->>'id' is null then
    insert into public.dishes (household_id, name, batch_friendly, fridge_days, steps,
      fixed_proportion, reference_g, total_min_g, total_max_g)
    values (hid, trim(dish->>'name'), coalesce((dish->>'batch_friendly')::boolean, false),
      (dish->>'fridge_days')::smallint, new_steps, fixed, ref, tmin, tmax)
    returning id into did;
  else
    update public.dishes d set
      name = trim(dish->>'name'),
      batch_friendly = coalesce((dish->>'batch_friendly')::boolean, false),
      fridge_days = (dish->>'fridge_days')::smallint,
      steps = case when dish ? 'steps' then new_steps else d.steps end,
      fixed_proportion = case when dish ? 'fixed_proportion' then fixed else d.fixed_proportion end,
      reference_g = case when dish ? 'fixed_proportion' then ref else d.reference_g end,
      total_min_g = case when dish ? 'fixed_proportion' then tmin else d.total_min_g end,
      total_max_g = case when dish ? 'fixed_proportion' then tmax else d.total_max_g end
    where d.id = (dish->>'id')::uuid and d.household_id = hid
    returning d.id into did;
    if did is null then
      raise exception 'not_found';
    end if;
  end if;

  delete from public.dish_ingredients di where di.dish_id = did;

  insert into public.dish_ingredients (household_id, dish_id, food_id, role, amount, unit_id,
    basis, counts_kcal, position, share_pct, min_amount, max_amount, prep)
  select hid, did, (i.item->>'food_id')::uuid, (i.item->>'role')::public.ingredient_role,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid,
    nullif(i.item->>'basis', '')::public.quantity_basis,
    coalesce((i.item->>'counts_kcal')::boolean, false), (i.ord - 1)::smallint,
    case when i.item->>'role' in ('main_protein', 'main_carb')
      then coalesce(nullif(i.item->>'share_pct', '')::numeric, 100) else 100 end,
    nullif(i.item->>'min_amount', '')::numeric, nullif(i.item->>'max_amount', '')::numeric,
    nullif(trim(i.item->>'prep'), '')
  from jsonb_array_elements(ingredients) with ordinality as i(item, ord);

  -- También si la marca ya estaba guardada y el JSON no la trae: no se quedan ingredientes que no encajan con ella.
  if exists (select 1 from public.dishes d where d.id = did and d.fixed_proportion)
     and (select count(*) from public.dish_ingredients di
          where di.dish_id = did and di.role in ('main_protein', 'main_carb')) <> 1 then
    raise exception 'invalid_proportion';
  end if;

  return did;
end;
$$;
