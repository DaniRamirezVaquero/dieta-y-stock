-- Datos de desarrollo (solo local: `supabase db reset` ejecuta este fichero; producción, no).
-- Casa «Casa Demo» con dos personas, perfiles, medidas, catálogo inicial, una dieta de una semana, stock y el desayuno de ayer confirmado.
--
--   dani@demo.test  (admin)  /  ana@demo.test  (viewer)   — contraseña: demo-1234
--
-- El catálogo inicial real no vive aquí: lo carga la RPC public.load_starter_catalog (migración 20261101130100).

do $$
declare
  demo_password constant text := 'demo-1234';
  dani_id constant uuid := '00000000-0000-4000-8000-000000000001';
  ana_id constant uuid := '00000000-0000-4000-8000-000000000002';
  hid uuid;
  code text;
  did uuid;
  monday date := date_trunc('week', current_date)::date;
  v_slot uuid;
  v_option uuid;
  pos smallint;
  rec record;
  v_item uuid;
  v_milk uuid;
begin
  -- Usuarios de Auth (GoTrue exige los tokens como '' y no NULL).
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new)
  values
    ('00000000-0000-0000-0000-000000000000', dani_id, 'authenticated', 'authenticated', 'dani@demo.test',
      extensions.crypt(demo_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', ana_id, 'authenticated', 'authenticated', 'ana@demo.test',
      extensions.crypt(demo_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  select gen_random_uuid(), u.id, u.id::text, 'email',
    jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now()
  from auth.users u where u.id in (dani_id, ana_id);

  -- Las RPC leen auth.uid() de los claims de la sesión: se suplanta a cada usuario al llamarlas.
  perform set_config('request.jwt.claims', json_build_object('sub', dani_id, 'role', 'authenticated')::text, false);
  hid := public.create_household('Casa Demo', 'Dani');
  select invite_code into code from public.households where id = hid;
  perform public.load_starter_catalog(hid);

  -- Fase 36: tipo de ración de las proteínas e hidratos principales del catálogo inicial (la RPC no lo trae:
  -- los alimentos que ya existen en producción se clasifican a mano, ver el plan de la fase).
  update public.foods f set main_kind = k.kind::public.main_kind
  from (values
    ('Pechuga de pollo', 'lean'), ('Pechuga de pavo', 'lean'), ('Merluza', 'lean'), ('Filete de ternera', 'lean'),
    ('Solomillo de cerdo', 'lean'), ('Cinta de lomo de cerdo', 'lean'), ('Gambas peladas', 'lean'),
    ('Salmón', 'fatty'), ('Carne picada de ternera', 'fatty'), ('Carne de kebab', 'fatty'), ('Entrecot de ternera', 'fatty'),
    ('Atún al natural', 'canned'), ('Salmón ahumado', 'canned'),
    ('Huevo', 'egg'),
    ('Fiambre de pavo 98 %', 'cold_cut'), ('Jamón cocido extra', 'cold_cut'), ('Jamón serrano', 'cold_cut'),
    ('Queso fresco desnatado', 'dairy'), ('Queso fresco batido 0 %', 'dairy'), ('Queso cottage', 'dairy'),
    ('Yogur alto en proteínas', 'dairy'),
    ('Costillas de cerdo', 'bone_in'), ('Alitas de pollo', 'bone_in'),
    ('Arroz', 'dry_carb'), ('Arroz integral', 'dry_carb'), ('Pasta', 'dry_carb'), ('Pasta integral', 'dry_carb'),
    ('Lentejas', 'dry_carb'), ('Garbanzos', 'dry_carb'), ('Quinoa', 'dry_carb'),
    ('Patata', 'tuber'), ('Boniato', 'tuber'), ('Ñoquis', 'tuber'),
    ('Pan integral', 'bread'), ('Pan de centeno', 'bread'), ('Pan blanco', 'bread')
  ) as k(name, kind)
  where f.household_id = hid and f.name = k.name;

  -- Fase 21: la leche del café del desayuno (el «Café» básico ya viene en el catálogo inicial).
  insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g,
    default_store, default_location, keeping)
  values (hid, 'Leche Puleva Omega 3', 'other', 47, 3.1, 4.7, 1.6, 'mercadona', 'fridge', 'keeps')
  returning id into v_milk;
  insert into public.food_units (household_id, food_id, name, grams)
  values (hid, v_milk, 'vaso', 200), (hid, v_milk, 'brik', 1000);
  update public.foods set purchase_unit_id = (
    select u.id from public.food_units u where u.food_id = v_milk and u.name = 'brik'
  ) where id = v_milk;
  -- Fase 24: la leche se usa «a ojo» (no resta al confirmar; baja con «Se acabó») y del plátano solo se sabe si hay.
  update public.foods set stock_mode = 'by_pack' where id = v_milk;
  update public.foods set stock_mode = 'presence' where household_id = hid and name = 'Plátano';

  -- Mejora 87: la misma base en otra forma, ya confirmada como grupo.
  insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g, fat_100g,
    default_store, default_location, keeping, equivalence_group)
  values (hid, 'Espárragos trigueros congelados', 'other', 22, 2.2, 2, 0.1, 'mercadona', 'freezer', 'freezes',
    '00000000-0000-4000-8000-000000000087');
  update public.foods set equivalence_group = '00000000-0000-4000-8000-000000000087'
  where household_id = hid and name = 'Espárragos trigueros';

  perform set_config('request.jwt.claims', json_build_object('sub', ana_id, 'role', 'authenticated')::text, false);
  perform public.join_household(code, 'Ana');

  insert into public.person_profiles (household_id, user_id, sex, birth_date, height_cm, activity_level, goal,
    goal_adjustment_pct, protein_g_per_kg, fat_g_per_kg)
  values
    (hid, dani_id, 'male', '1992-04-12', 178, 'moderate', 'lose_fat', -15, 2.0, 0.8),
    (hid, ana_id, 'female', '1994-09-30', 165, 'light', 'maintain', 0, 1.8, 0.9);

  insert into public.body_measurements (household_id, user_id, measured_on, source, weight_kg, body_fat_pct,
    muscle_mass_kg, water_pct, visceral_fat)
  values
    (hid, dani_id, current_date - 28, 'tanita', 84.60, 22.4, 61.2, 54.1, 9.0),
    (hid, dani_id, current_date - 14, 'tanita', 83.70, 21.8, 61.3, 54.6, 8.5),
    (hid, dani_id, current_date - 1, 'tanita', 82.90, 21.2, 61.5, 55.0, 8.0),
    (hid, ana_id, current_date - 21, 'renpho', 61.80, 27.5, 41.0, 52.3, null),
    (hid, ana_id, current_date - 3, 'renpho', 61.40, 27.1, 41.1, 52.6, null);

  -- Fase 43 C: perímetros de las dos últimas revisiones de Dani y la fecha de su próxima revisión (sin fotos: las suben
  -- ellos; son privadas y no se siembran). Ana no tiene próxima revisión: es la primera vez.
  update public.body_measurements set chest_cm = 104.0, glute_cm = 101.5, waist_cm = 88.0, hip_cm = 98.0,
    biceps_right_cm = 36.8, biceps_left_cm = 36.0, quad_right_cm = 57.6, quad_left_cm = 57.0
  where household_id = hid and user_id = dani_id and measured_on = current_date - 14;
  update public.body_measurements set chest_cm = 104.4, glute_cm = 101.0, waist_cm = 86.9, hip_cm = 97.5,
    biceps_right_cm = 37.1, biceps_left_cm = 36.4, quad_right_cm = 58.0, quad_left_cm = 57.2
  where household_id = hid and user_id = dani_id and measured_on = current_date - 1;
  -- Fase 59: la medida de hace dos semanas se tomó en la visita con el nutricionista (el lector cuenta desde ahí).
  update public.body_measurements set visit = true
  where household_id = hid and user_id = dani_id and measured_on = current_date - 14;
  update public.person_profiles set next_review_on = current_date + 13 where household_id = hid and user_id = dani_id;

  -- Fase 99: la revisión «Cómo ha ido» de hace dos semanas de Dani (se ve como «La otra vez» y en la vista del lector).
  insert into public.progress_reviews (household_id, user_id, reviewed_on, hunger, energy, digestion, note)
  values (hid, dani_id, current_date - 14, 3, 2, 2, 'Con hambre por las tardes.');

  -- Fase 62: una etapa ya pasada de Dani (no cambia el objetivo de hoy; se ve en su perfil).
  insert into public.target_periods (household_id, user_id, name, starts_on, ends_on, goal_adjustment_pct)
  values (hid, dani_id, 'Navidad conservadora', current_date - 60, current_date - 40, -25);

  -- Dieta de rotación de 2 semanas, igual todos los días (week y weekday a NULL = todos los días).
  insert into public.diets (household_id, name, starts_on, first_meal, rotation_weeks)
  values (hid, 'Dieta demo', monday, 'breakfast', 2)
  returning id into did;

  for rec in
    select * from (values
      ('breakfast'::public.meal_type, 'Avena con plátano', 'food', 'Copos de avena', 'Plátano'),
      ('breakfast', 'Tostadas con huevo', 'food', 'Pan integral', 'Huevo'),
      ('lunch', 'Lentejas con verduras y pollo', 'dish', 'Lentejas con verduras y pollo', null),
      ('lunch', 'Puchero con verduras, pollo y garbanzos', 'dish', 'Puchero con verduras, pollo y garbanzos', null),
      ('snack', 'Manzana y nueces', 'food', 'Manzana', 'Nueces'),
      ('dinner', 'Salmón a la plancha con patatas cocidas', 'dish', 'Salmón a la plancha con patatas cocidas', null),
      ('dinner', 'Crema de calabacín con pollo', 'dish', 'Crema de calabacín con pollo', null)
    ) as v(meal, option_name, kind, item1, item2)
  loop
    select id into v_slot from public.diet_slots where diet_id = did and meal = rec.meal and week is null;
    if v_slot is null then
      insert into public.diet_slots (household_id, diet_id, meal) values (hid, did, rec.meal) returning id into v_slot;
    end if;

    select coalesce(max(position) + 1, 0) into pos from public.diet_options o where o.slot_id = v_slot;
    insert into public.diet_options (household_id, slot_id, position, name)
    values (hid, v_slot, pos, rec.option_name)
    returning id into v_option;

    if rec.kind = 'dish' then
      insert into public.diet_option_items (household_id, option_id, dish_id, position)
      select hid, v_option, d.id, 0 from public.dishes d
      where d.household_id = hid and lower(d.name) = lower(rec.item1);
    else
      insert into public.diet_option_items (household_id, option_id, food_id, amount, position)
      select hid, v_option, f.id, case lower(f.name) when 'huevo' then 120 else 40 end, n.ord
      from (values (rec.item1, 0), (rec.item2, 1)) as n(name, ord)
      join public.foods f on f.household_id = hid and lower(f.name) = lower(n.name);
    end if;
  end loop;

  -- Fase 67: una opción propia de la casa (cena); la dieta demo la trae premarcada. Nada de desayuno o merienda: en
  -- las comidas ligeras una propia marcada entra en la rotación y cambiaría la opción de cada día.
  with picked as (
    insert into public.own_options (household_id, meal, name, description)
    values (hid, 'dinner', 'Crema de calabacín (la mía)', null)
    returning id
  )
  insert into public.own_option_items (household_id, option_id, dish_id, position)
  select hid, p.id, d.id, 0 from picked p
  join public.dishes d on d.household_id = hid and lower(d.name) = 'crema de calabacín con pollo';
  perform private.attach_own_options(hid, did);

  -- Fase 21: el desayuno de la dieta demo lleva café con leche.
  update public.diets set breakfast_drink_chosen = true, breakfast_milk_food_id = v_milk, breakfast_coffee_food_id = (
    select f.id from public.foods f where f.household_id = hid and f.name = 'Café'
  ) where id = did;

  -- Fase 22: Ana cena fuera los viernes desde dentro de dos semanas (no cambia la semana del E2E).
  insert into public.plan_away_rules (household_id, user_id, meal, weekdays, starts_on)
  values (hid, ana_id, 'dinner', '{5}', monday + 14);

  -- Stock de demo como Dani: formatos de compra, un envase abierto hace días, uno cerrado en cada sitio y un plato preparado.
  perform set_config('request.jwt.claims', json_build_object('sub', dani_id, 'role', 'authenticated')::text, false);
  -- Fase 25: hoy Ana almuerza otra opción que la de la casa.
  perform public.set_person_choices(hid, jsonb_build_array(jsonb_build_object(
    'plan_date', current_date, 'meal', 'lunch', 'user_id', ana_id, 'option_id', (
      select o.id from public.diet_options o
      where o.household_id = hid and o.name = 'Puchero con verduras, pollo y garbanzos'
    )
  )));
  update public.foods set purchase_step_g = 100 where household_id = hid and lower(name) = 'pechuga de pollo';
  update public.foods f set purchase_unit_id = (
    select u.id from public.food_units u where u.food_id = f.id and lower(u.name) = 'lata'
  ) where f.household_id = hid and lower(f.name) = 'atún al natural';
  update public.foods f set purchase_unit_id = (
    select u.id from public.food_units u where u.food_id = f.id and lower(u.name) = 'ud'
  ) where f.household_id = hid and lower(f.name) = 'huevo';

  for rec in
    select * from (values
      ('pechuga de pollo', 450, 'fridge', true),
      ('huevo', 480, 'fridge', false),
      ('tomate frito', 400, 'pantry', false),
      ('arroz', 1000, 'pantry', false),
      ('atún al natural', 312, 'pantry', false),
      ('merluza', 600, 'freezer', false)
    ) as v(food_name, grams, loc, is_open)
  loop
    select public.add_stock(hid, jsonb_build_object(
      'food_id', f.id, 'quantity', rec.grams, 'location', rec.loc, 'kind', 'entry'
    )) into v_item
    from public.foods f where f.household_id = hid and lower(f.name) = rec.food_name;
    -- Abierto hace 4 días: current_date no se puede pasar a la RPC, que abre «hoy».
    if rec.is_open then
      update public.stock_items set opened_on = current_date - 4 where id = v_item;
    end if;
  end loop;

  -- Lista de la compra (fase 7b): formatos de compra de lo habitual de Mercadona y una compra ya hecha esta semana.
  update public.foods f set purchase_unit_id = (
    select u.id from public.food_units u where u.food_id = f.id and lower(u.name) = 'ud'
  ) where f.household_id = hid and lower(f.name) = 'yogur natural';
  update public.foods set purchase_step_g = 500 where household_id = hid and lower(name) = 'copos de avena';
  update public.foods set keeping = 'weekly' where household_id = hid and lower(name) in ('canónigos', 'huevo', 'plátano', 'manzana');
  update public.foods set keeping = 'keeps' where household_id = hid and lower(name) = 'yogur natural';
  perform public.add_stock(hid, jsonb_build_object(
    'food_id', (select f.id from public.foods f where f.household_id = hid and lower(f.name) = 'pechuga de pollo'),
    'quantity', 300, 'location', 'fridge', 'kind', 'purchase', 'list_week', monday
  ));

  perform public.add_stock(hid, jsonb_build_object(
    'dish_id', (select d.id from public.dishes d where d.household_id = hid and lower(d.name) = 'lentejas con verduras y pollo'),
    'quantity', 3, 'location', 'freezer', 'kind', 'cooked'
  ));

  perform public.set_food_presence(hid,
    (select f.id from public.foods f where f.household_id = hid and f.name = 'Plátano'), true);

  -- Fase 33: una fruta añadida a mano a la lista de esta semana (sin pasar por la dieta).
  insert into public.shopping_extras (household_id, food_id, list_week, grams)
  values (hid, (select f.id from public.foods f where f.household_id = hid and f.name = 'Naranja'), monday, 1000);

  -- Consumo (fase 9): el desayuno de ayer, confirmado para los dos con 120 g de huevo (baja del stock).
  perform public.confirm_meal(
    hid, current_date - 1, 'breakfast',
    jsonb_build_array(
      jsonb_build_object('user_id', dani_id, 'status', 'eaten', 'kcal', 450, 'protein', 30, 'carbs', 50, 'fat', 12),
      jsonb_build_object('user_id', ana_id, 'status', 'eaten', 'kcal', 380, 'protein', 22, 'carbs', 45, 'fat', 10)
    ),
    jsonb_build_array(jsonb_build_object(
      'food_id', (select f.id from public.foods f where f.household_id = hid and lower(f.name) = 'huevo'),
      'quantity', 120
    ))
  );
  -- Comida puntual (fase 48): una merienda extra de Dani hoy a las 17:30, pendiente, con alimentos de casa (datos demo).
  perform public.save_extra_meal(
    hid, null, current_date, time '17:30', 'Fruta y yogur', false,
    jsonb_build_array(jsonb_build_object(
      'user_id', dani_id, 'source', 'foods',
      'items', jsonb_build_array(
        jsonb_build_object('food_id', (select f.id from public.foods f where f.household_id = hid and f.name = 'Naranja'), 'grams', 200),
        jsonb_build_object('food_id', (select f.id from public.foods f where f.household_id = hid and lower(f.name) = 'yogur natural'), 'grams', 125)),
      'kcal', 160, 'protein_g', 7, 'carbs_g', 26, 'fat_g', 3
    ))
  );
  -- Ticket de Mercadona (fase 8): equivalencias ya aprendidas. Las claves van normalizadas (sin tildes, minúsculas).
  insert into public.receipt_aliases (household_id, alias, food_id, unit_grams, ignored)
  select hid, v.alias, f.id, v.unit_grams, false
  from (values
    ('pechuga 2 und', 'pechuga de pollo', 450),
    ('atun claro natural', 'atún al natural', 52),
    ('canonigos', 'canónigos', 100)
  ) as v(alias, food_name, unit_grams)
  join public.foods f on f.household_id = hid and lower(f.name) = v.food_name;
  insert into public.receipt_aliases (household_id, alias, ignored)
  values (hid, 'higienico doble roll', true), (hid, 'deo roll.on hombre', true);

  -- Mercadona (fase 11): copia mínima del surtido, sin precios y sin foto (así el E2E no depende de internet), y
  -- dos alimentos vinculados. search_name va normalizado a mano (sin acentos, minúsculas).
  -- Con su sección y su posición en la tienda (fase 31: pasillos de la lista de la compra).
  insert into public.mercadona_categories (id, name, root_id, root_name, position, synced_at) values
    (45, 'Aceite de oliva', 1, 'Aceite, especias y salsas', 0, now()),
    (44, 'Fruta', 27, 'Fruta y verdura', 1, now()),
    (38, 'Aves y pollo', 12, 'Carne', 2, now()),
    (40, 'Atún y otro pescado en conserva', 9, 'Conservas, caldos y cremas', 3, now()),
    (43, 'Huevos', 77, 'Huevos, leche y mantequilla', 4, now()),
    (42, 'Leche y bebidas vegetales', 77, 'Huevos, leche y mantequilla', 5, now()),
    (41, 'Yogures naturales y sabores', 72, 'Postres y yogures', 6, now()),
    (46, 'Papel higiénico y celulosa', 21, 'Cuidado del hogar', 7, now()),
    (47, 'Detergentes', 26, 'Limpieza y hogar', 8, now());
  insert into public.mercadona_products (id, display_name, packaging, thumbnail_url, category_id, size_format,
    unit_size, total_units, unit_name, pack_size, drained_weight, approx_size, is_pack, search_name)
  values
    ('2787', 'Filetes pechuga de pollo', 'Bandeja', null, 38, 'kg', 0.52, null, null, null, null, true, false,
      'filetes pechuga de pollo bandeja'),
    ('3724', 'Pechugas enteras de pollo', 'Bandeja', null, 38, 'kg', 0.58, null, null, null, null, true, false,
      'pechugas enteras de pollo bandeja'),
    ('18092', 'Atún claro natural', 'Pack-3', null, 40, 'kg', 0.24, 3, 'latas', 0.06, 0.18, false, true,
      'atun claro natural pack-3'),
    ('20221', 'Yogur natural', null, null, 41, 'kg', 0.75, 6, 'ud.', 0.125, null, false, true,
      'yogur natural'),
    ('10382', 'Leche entera', 'Brik', null, 42, 'l', 1.0, null, null, null, null, false, false,
      'leche entera brik'),
    ('30167', 'Huevos grandes L', 'Paquete', null, 43, 'ud', 24.0, null, null, null, null, false, false,
      'huevos grandes l paquete'),
    ('3819', 'Plátano de Canarias', 'Pieza', null, 44, 'kg', 0.16, null, null, null, null, true, false,
      'platano de canarias pieza'),
    ('4241', 'Aceite de oliva virgen extra', 'Botella', null, 45, 'l', 1.0, null, null, null, null, false, false,
      'aceite de oliva virgen extra botella'),
    ('5191', 'Papel higiénico doble rollo', 'Paquete', null, 46, 'ud', 12.0, null, null, null, null, false, true,
      'papel higienico doble rollo paquete'),  -- el papel higiénico sirve para probar los productos de la casa
    ('9102', 'Detergente líquido', 'Botella', null, 47, 'l', 2.0, null, null, null, null, false, false,
      'detergente liquido botella');
  update public.foods set mercadona_product_id = '2787' where household_id = hid and lower(name) = 'pechuga de pollo';
  -- 34 C: otra bandeja de pechuga que también sirve como «Pechuga de pollo» (el producto preferido es el de arriba).
  insert into public.food_products (household_id, food_id, product_id)
  select hid, f.id, '3724' from public.foods f where f.household_id = hid and lower(f.name) = 'pechuga de pollo';
  update public.foods set mercadona_product_id = '18092' where household_id = hid and lower(name) = 'atún al natural';

  -- Avisos (fase 10): horario de ejemplo de Dani (almuerzo laborable a las 14:00).
  insert into public.meal_times (household_id, user_id, day_kind, meal, at)
  values (hid, dani_id, 'workday', 'lunch', '14:00');

  -- Issue 108: un aviso de compensación ya enseñado ayer (no aligera nada, para no cambiar el día de los E2E).
  insert into public.day_compensations (household_id, user_id, plan_date) values (hid, dani_id, current_date - 1);

  -- Issue 244: Ana no come espárragos; en su plato va calabacín.
  insert into public.food_exclusions (household_id, user_id, food_id, substitute_food_id)
  select hid, ana_id, f.id, s.id from public.foods f, public.foods s
  where f.household_id = hid and f.name = 'Espárragos trigueros' and s.household_id = hid and s.name = 'Calabacín';

  -- Mejora 102: el día de Dani empieza a las 05:00 (quien no tiene fila, a las 04:00).
  insert into public.day_cutoffs (household_id, user_id, starts_at) values (hid, dani_id, '05:00');

  -- Health Connect (fase 12a): los 7 últimos días completos de actividad de Dani (kcal activas 300-600). El perfil
  -- queda con use_health_activity = false: el E2E lo activa.
  insert into public.daily_activity (household_id, user_id, day, active_kcal, total_kcal, steps)
  select hid, dani_id, current_date - n, 300 + (n * 47) % 300, 2300 + (n * 47) % 300, 6000 + (n * 911) % 6000
  from generate_series(1, 7) as n;

  perform set_config('request.jwt.claims', '', false);
end;
$$;

-- Avisos (fase 10): URL y secreto con los que pg_cron llama a la Edge Function. SOLO local (el seed no corre en la nube):
-- allí se crean a mano en el SQL editor (ver CLAUDE.md). El secreto tiene que coincidir con NOTIFICATIONS_CRON_SECRET.
select vault.create_secret('http://kong:8000/functions/v1/send-notifications', 'notifications_url');
select vault.create_secret('local-cron-secret', 'notifications_cron_secret');

-- Mercadona (fase 11): URL de la Edge Function del sync (usa el mismo notifications_cron_secret). SOLO local; en la
-- nube se crea a mano (ver CLAUDE.md).
select vault.create_secret('http://kong:8000/functions/v1/mercadona-sync', 'mercadona_sync_url');

-- El cron `auto-confirm-meals` usa la hora real del servidor: en local apuntaba comidas solas a mitad de un E2E, que
-- fija la hora solo en el navegador (#148). Con `since` en el infinito no apunta nada; el pgTAP fija el suyo.
update private.auto_confirm_config set since = 'infinity';
