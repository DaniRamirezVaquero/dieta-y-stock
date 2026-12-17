-- Fase 24 (B): genéricos de grupo («Fruta», «Frutos secos»…) para cuando a la dieta le da igual cuál.
-- La RPC es idempotente: solo crea los que la casa no tiene (por nombre, sin distinguir mayúsculas) y no toca
-- los que ya existen, salvo añadir la unidad «tostada» a un «Pan integral» que no la tenga.

create function public.load_generic_foods(hid uuid) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  generic record;
  fid uuid;
  uid uuid;
  created integer := 0;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  for generic in
    select * from (values
      ('Fruta', 'other'::public.food_category, 53::numeric, 0.7::numeric, 12::numeric, 0.3::numeric,
        'greengrocer'::public.store_kind, 'pantry'::public.storage_location, 'keeps'::public.food_keeping,
        'presence'::public.food_stock_mode, 'pieza', 150::numeric),
      ('Frutos secos', 'other', 590, 18, 12, 52, 'mercadona', 'pantry', 'keeps', 'presence', 'puñado', 25),
      ('Semillas', 'other', 500, 20, 10, 42, 'mercadona', 'pantry', 'keeps', 'presence', 'cucharada', 10),
      ('Ensalada verde', 'other', 17, 1.3, 2.5, 0.2, 'greengrocer', 'fridge', 'weekly', 'presence', 'ración', 60),
      ('Fruta congelada', 'other', 50, 0.8, 11, 0.3, 'mercadona', 'freezer', 'freezes', 'presence', 'puñado', 80),
      ('Pan integral', 'carb', 245, 9, 43, 3, 'mercadona', 'pantry', 'freezes', 'weighed', 'tostada', 30)
    ) as v(name, category, kcal, protein, carbs, fat, store, location, keeping, mode, unit, grams)
  loop
    -- «on conflict»: ni dos llamadas a la vez ni un alimento de la casa con ese nombre dan error.
    insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g,
      default_store, default_location, keeping, stock_mode)
    values (hid, generic.name, generic.category, generic.kcal, generic.protein, generic.carbs, generic.fat,
      generic.store, generic.location, generic.keeping, generic.mode)
    on conflict (household_id, lower(name)) do nothing
    returning id into fid;

    if fid is not null then
      insert into public.food_units (household_id, food_id, name, grams)
      values (hid, fid, generic.unit, generic.grams)
      returning id into uid;
      update public.foods set portion_unit_id = uid where id = fid;
      created := created + 1;
    end if;
  end loop;

  insert into public.food_units (household_id, food_id, name, grams)
  select hid, f.id, 'tostada', 30
  from public.foods f
  where f.household_id = hid and lower(f.name) = 'pan integral'
  on conflict (food_id, lower(name)) do nothing;

  return created;
end;
$$;

revoke execute on function public.load_generic_foods(uuid) from public, anon;
grant execute on function public.load_generic_foods(uuid) to authenticated;
