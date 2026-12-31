-- Issue 314: con menos de un 10 % de lo que pide la comida en el congelador no se avisa de descongelar (ese alimento ya
-- sale en «falta»; los dos avisos a la vez se contradecían). Misma regla que src/lib/thawReminders.ts. Solo cambia esa
-- condición de private.thaw_items.
create or replace function private.thaw_items(hid uuid, uid uuid, target date, local_today date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t.item order by t.meal_order, t.name), '[]'::jsonb)
  from (
    select f.name, need.meal_order,
      jsonb_build_object('type', 'food', 'name', f.name, 'quantity', s.frz, 'meal', need.meal_order::text,
        'grams', least(need.grams, need.grams + need.earlier - s.oth),
        'pack_grams', (pk.pack->>'grams')::numeric, -- 35b
        'pack_name', pk.pack->>'name', -- 35b
        'cuts', cuts.list, -- 34A
        'packs', packs.list, -- 83
        'thaw_yield', private.frozen_yield(hid, need.fid, least(need.grams, need.grams + need.earlier - s.oth), coalesce(f.thaw_yield, -- 83: la misma regla que thawYieldOf (src/lib/thawYield.ts)
          case when mp.display_name ~* 'congelad' and mp.drained_weight > 0
            and mp.drained_weight < mp.unit_size then mp.drained_weight / mp.unit_size end))) as item
    from (
      select fid,
        min(n2.meal) filter (where n2.need_date = target and uid = any (n2.diner_ids)) as meal_order,
        nullif(sum(coalesce((n2.food_grams->>fid::text)::numeric, 0)) filter (where n2.need_date = target), 0) as grams,
        coalesce(sum((n2.food_grams->>fid::text)::numeric) filter (where n2.need_date < target), 0) as earlier
      from public.meal_needs n2
      cross join lateral unnest(n2.food_ids) as fid
      where n2.household_id = hid
        and (n2.need_date = target
          or (n2.need_date = local_today and local_today < target and private.meal_pending(n2)))
      group by fid
    ) need
    join public.foods f on f.household_id = hid and f.id = need.fid
    cross join lateral (
      select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
        coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
      from public.stock_levels l where l.household_id = hid and l.food_id = need.fid
    ) s
    cross join lateral (select private.food_pack(hid, need.fid) as pack) pk -- 35b
    -- 34A. El corte («en filetes») es del plato y el alimento: una entrada por corte y comida de ese día.
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object('prep', c.prep, 'grams', nullif(c.grams, 0), 'meal', c.meal::text)
        order by c.meal, c.prep), '[]'::jsonb) as list
      from (
        select di.prep, m.meal, sum(coalesce((m.food_grams->>need.fid::text)::numeric, 0)) as grams
        from public.meal_needs m
        join public.dish_ingredients di on di.household_id = m.household_id and di.food_id = need.fid
          and di.dish_id = any (m.dish_ids) and di.prep is not null
        where m.household_id = hid and m.need_date = target
        group by di.prep, m.meal
      ) c
    ) cuts -- 34A
    -- 83. Paquetes numerados del congelador etiquetados para ese día (fase 54), por número.
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object('no', l.pack_no, 'grams', l.quantity,
          'meal', l.pack_meal::text, 'cut', l.pack_cut) order by l.pack_no), '[]'::jsonb) as list
      from public.stock_levels l
      where l.household_id = hid and l.food_id = need.fid and l.location = 'freezer'
        and l.pack_no is not null and l.pack_meal_date = target
    ) packs -- 83
    left join public.mercadona_products mp on mp.id = f.mercadona_product_id -- 83
    where need.meal_order is not null and s.frz > 0
      and s.frz >= coalesce(need.grams, 0) * 0.1 -- 314: un resto no se avisa (MIN_FROZEN_SHARE en thawReminders.ts)
      and not private.covered_outside_freezer(s.oth, need.grams + need.earlier, 0.5)
      and f.thaw_needed -- 35b
      and f.stock_mode <> 'presence' -- 39
    union all
    select d.name, need.meal_order,
      jsonb_build_object('type', 'dish', 'name', d.name, 'quantity', s.frz, 'meal', need.meal_order::text)
    from (
      select did,
        min(n2.meal) filter (where n2.need_date = target and uid = any (n2.diner_ids)) as meal_order,
        nullif(sum(cardinality(n2.diner_ids)) filter (where n2.need_date = target), 0) as servings,
        coalesce(sum(cardinality(n2.diner_ids)) filter (where n2.need_date < target), 0) as earlier
      from public.meal_needs n2
      cross join lateral unnest(n2.dish_ids) as did
      where n2.household_id = hid
        and (n2.need_date = target
          or (n2.need_date = local_today and local_today < target and private.meal_pending(n2)))
      group by did
    ) need
    join public.dishes d on d.household_id = hid and d.id = need.did
    cross join lateral (
      select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
        coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
      from public.stock_levels l where l.household_id = hid and l.dish_id = need.did
    ) s
    where need.meal_order is not null and s.frz > 0
      and not private.covered_outside_freezer(s.oth, need.servings + need.earlier, 0)
  ) t;
$$;
