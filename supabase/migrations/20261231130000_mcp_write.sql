-- Fase 26 A/A3: escritura del MCP, solo la compra por ahora (marcar comprado, desmarcar y añadir un extra).
-- La función del MCP usa service_role: estas RPC son lo único que puede llamar para escribir (la lista cerrada la
-- impone el cliente de la función) y solo service_role puede ejecutarlas. Cada una actúa «como» la persona del token
-- (private.mcp_as) y reutiliza las RPC de la app, así que las reglas son las mismas. Todo queda en mcp_audit.

create table public.mcp_audit (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  user_id uuid not null,
  tool text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index mcp_audit_household_idx on public.mcp_audit (household_id, created_at desc);

alter table public.mcp_audit enable row level security;
create policy "mcp_audit: el admin lee" on public.mcp_audit for select to authenticated
  using ((select private.is_household_admin(household_id)));
revoke insert, update, delete, truncate on public.mcp_audit from anon, authenticated;
grant select on public.mcp_audit to authenticated;

-- Hace que auth.uid() sea la persona del token dentro de esta transacción (las RPC de la app lo usan) y comprueba que
-- es de la casa.
create function private.mcp_as(person uuid, hid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = person) then
    raise exception 'not_member';
  end if;
  perform set_config('request.jwt.claim.sub', person::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', person, 'role', 'authenticated')::text, true);
end;
$$;
revoke execute on function private.mcp_as(uuid, uuid) from public, anon, authenticated;

-- Marca comprado: lo mismo que marcar en «Compra». Un alimento «hay / no hay» apunta que hay.
create function public.mcp_buy(person uuid, hid uuid, food uuid, grams numeric, loc public.storage_location, week date)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  mode public.food_stock_mode;
begin
  perform private.mcp_as(person, hid);
  select f.stock_mode into mode from public.foods f where f.id = food and f.household_id = hid;
  if not found then
    raise exception 'invalid_food';
  end if;
  if mode = 'presence' then
    perform public.set_food_presence(hid, food, true, week);
  else
    perform public.add_stock(hid, jsonb_build_object(
      'kind', 'purchase', 'food_id', food, 'quantity', grams, 'location', loc, 'list_week', week));
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'marcar_comprado', jsonb_build_object('food_id', food, 'grams', grams, 'location', loc, 'week', week));
end;
$$;

-- Desmarca: deshace las compras intactas de ese alimento en esas semanas de compra, todas o ninguna.
create function public.mcp_unbuy(person uuid, hid uuid, food uuid, weeks date[]) returns int
language plpgsql security definer set search_path = '' as $$
declare
  mode public.food_stock_mode;
  item uuid;
  undone int := 0;
begin
  perform private.mcp_as(person, hid);
  select f.stock_mode into mode from public.foods f where f.id = food and f.household_id = hid;
  if not found then
    raise exception 'invalid_food';
  end if;
  if mode = 'presence' then
    perform public.set_food_presence(hid, food, false, null);
    undone := 1;
  else
    for item in
      select s.id from public.stock_items s
      where s.household_id = hid and s.food_id = food and s.list_week = any (weeks)
    loop
      perform public.undo_purchase(hid, item);
      undone := undone + 1;
    end loop;
    if undone = 0 then
      raise exception 'nothing_to_undo';
    end if;
  end if;
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'desmarcar_comprado', jsonb_build_object('food_id', food, 'weeks', weeks, 'undone', undone));
  return undone;
end;
$$;

-- Extra de la lista: como los de la pantalla (alimento del catálogo; grams nulo = a ojo).
create function public.mcp_add_shopping_extra(person uuid, hid uuid, food uuid, week date, grams numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.mcp_as(person, hid);
  -- Igual que la política de la pantalla: un producto de la casa no es un extra (está en la lista mientras no «haya»).
  if exists (select 1 from public.foods f where f.household_id = hid and f.id = food and f.is_household) then
    raise exception 'invalid_food';
  end if;
  insert into public.shopping_extras (household_id, food_id, list_week, grams) values (hid, food, week, grams);
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'anadir_extra_compra', jsonb_build_object('food_id', food, 'week', week, 'grams', grams));
end;
$$;

revoke execute on function public.mcp_buy(uuid, uuid, uuid, numeric, public.storage_location, date) from public, anon, authenticated;
revoke execute on function public.mcp_unbuy(uuid, uuid, uuid, date[]) from public, anon, authenticated;
revoke execute on function public.mcp_add_shopping_extra(uuid, uuid, uuid, date, numeric) from public, anon, authenticated;
grant execute on function public.mcp_buy(uuid, uuid, uuid, numeric, public.storage_location, date) to service_role;
grant execute on function public.mcp_unbuy(uuid, uuid, uuid, date[]) to service_role;
grant execute on function public.mcp_add_shopping_extra(uuid, uuid, uuid, date, numeric) to service_role;
