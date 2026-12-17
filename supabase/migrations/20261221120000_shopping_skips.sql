-- Fase 42 «Esta vez no lo compro»: un alimento que esta semana de compra se resuelve con lo que ya hay en casa sale de
-- la lista sin tocar stock, dieta ni plan. list_week = lunes de la semana de compra (la misma `list_week` de las
-- compras): saltar la semana 1 no salta la 2, y el salto caduca solo porque otra lista no lo ve.
--
-- Sin FK directa a households (como shopping_extras): la casa queda garantizada por la FK compuesta a foods.
-- Dato compartido de la casa → lo escribe cualquier miembro. Sin update: se quita y se vuelve a poner.
--
-- Los avisos de «falta» (fase 39 y 39b) no avisan de un alimento saltado: private.missing_items (la de
-- 20261214130000_missing_reminders.sql) ignora, al elegir de qué se avisa, las comidas cuya semana de compra tiene un
-- salto de ese alimento (`list_week` = lunes de la comida). Es conservador: el grupo principal de «Toda la dieta»
-- cubre también semanas posteriores, pero ahí el aviso sigue saliendo, que es lo seguro.

create table public.shopping_skips (
  household_id uuid not null,
  food_id uuid not null,
  list_week date not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (household_id, food_id, list_week),
  constraint shopping_skips_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id) on delete cascade,
  constraint shopping_skips_list_week_check check (extract(isodow from list_week) = 1)
);
create index shopping_skips_household_idx on public.shopping_skips (household_id);

alter table public.shopping_skips enable row level security;

create policy "Miembros ven lo que no se compra" on public.shopping_skips
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros saltan una compra" on public.shopping_skips
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros deshacen un salto" on public.shopping_skips
  for delete to authenticated using ((select private.is_household_member(household_id)));

revoke all on public.shopping_skips from anon, authenticated;
grant select, delete on public.shopping_skips to authenticated;
grant insert (household_id, food_id, list_week) on public.shopping_skips to authenticated;

-- La de 20261214130000_missing_reminders.sql más el filtro de los saltos en `warned`.
create or replace function private.missing_items(hid uuid, warn public.meal_needs[], need public.meal_needs[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  with warned as (
    select fid, min(w.meal) as first_meal
    from unnest(warn) as w
    cross join lateral unnest(w.food_ids) as fid
    where not exists (
      select 1 from public.shopping_skips k
      where k.household_id = hid and k.food_id = fid
        and k.list_week = date_trunc('week', w.need_date)::date
    )
    group by fid
  ), needed as (
    select fid, sum(coalesce((m.food_grams->>fid::text)::numeric, 0)) as grams
    from unnest(need) as m
    cross join lateral unnest(m.food_ids) as fid
    group by fid
  )
  select coalesce(jsonb_agg(
    jsonb_build_object('type', 'missing', 'name', f.name, 'meal', t.first_meal::text, 'mode', f.stock_mode::text,
      'have_grams', round(s.total), 'need_grams', nullif(round(n.grams), 0))
    order by t.first_meal, f.name), '[]'::jsonb)
  from warned t
  join needed n on n.fid = t.fid
  join public.foods f on f.household_id = hid and f.id = t.fid
  cross join lateral (
    select coalesce(sum(l.quantity), 0) as total
    from public.stock_levels l where l.household_id = hid and l.food_id = t.fid
  ) s
  left join public.food_presence pr on pr.household_id = hid and pr.food_id = t.fid
  where not f.is_pantry_staple
    and case f.stock_mode
      -- Sin fila no consta: no falta.
      when 'presence' then pr.in_stock is false
      -- stock_levels solo tiene envases con algo dentro: total 0 = ningún envase.
      when 'by_pack' then s.total = 0
      -- Con 10 % de holgura; sin gramos subidos, solo si no queda nada.
      else s.total = 0 or s.total < 0.9 * n.grams
    end;
$$;
revoke all on function private.missing_items(uuid, public.meal_needs[], public.meal_needs[]) from public, anon, authenticated;
