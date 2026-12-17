-- Fase 8: ticket de Mercadona. receipts evita importar dos veces el mismo ticket; receipt_aliases es el
-- diccionario aprendido (descripción del ticket → alimento + gramos por unidad, o ignorar siempre).
-- Dato compartido de la casa: lo leen los miembros y solo se escribe con import_receipt.

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- Código de la factura simplificada; nada de la sección de pago.
  code text not null check (length(code) between 1 and 40),
  purchased_on date not null,
  -- Sin FK a auth.users: quien se va de la casa no rompe el historial.
  user_id uuid,
  created_at timestamptz not null default now(),
  constraint receipts_household_code_key unique (household_id, code)
);

create table public.receipt_aliases (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  alias text not null check (length(alias) between 1 and 60),
  food_id uuid,
  unit_grams numeric(7,1) check (unit_grams > 0 and unit_grams <= 50000),
  ignored boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint receipt_aliases_household_alias_key unique (household_id, alias),
  -- En cascada: borrar el alimento borra la equivalencia y la línea vuelve a salir como nueva.
  constraint receipt_aliases_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id) on delete cascade,
  constraint receipt_aliases_target check (ignored = (food_id is null)),
  constraint receipt_aliases_ignored_no_grams check (not ignored or unit_grams is null)
);
create index receipt_aliases_food_idx on public.receipt_aliases (household_id, food_id) where food_id is not null;

alter table public.receipts enable row level security;
alter table public.receipt_aliases enable row level security;

create policy "Miembros ven los tickets" on public.receipts
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros ven las equivalencias" on public.receipt_aliases
  for select to authenticated using ((select private.is_household_member(household_id)));

-- Sin políticas ni permisos de escritura: solo import_receipt escribe.
revoke all on public.receipts, public.receipt_aliases from anon, authenticated;
grant select on public.receipts, public.receipt_aliases to authenticated;

-- Importa un ticket entero en una transacción. receipt:
-- {code, purchased_on, list_week, lines: [{alias, action: 'stock'|'ignore'|'skip', food_id?, unit_grams?, quantity?}]}
create function public.import_receipt(hid uuid, receipt jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  rcode text;
  bought date;
  week date;
  lines jsonb;
  line jsonb;
  aliases text[] := '{}';
  a text;
  act text;
  food uuid;
  grams numeric;
  qty numeric;
  rid uuid;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  begin
    rcode := nullif(trim(receipt->>'code'), '');
    bought := nullif(receipt->>'purchased_on', '')::date;
    week := nullif(receipt->>'list_week', '')::date;
    lines := receipt->'lines';
    -- coalesce: con lines ausente o null jsonb_typeof da NULL y el if no saltaría.
    if coalesce(jsonb_typeof(lines), '') <> 'array' or jsonb_array_length(lines) = 0 or jsonb_array_length(lines) > 200 then
      raise exception 'invalid_receipt';
    end if;
  exception when others then
    raise exception 'invalid_receipt';
  end;
  if rcode is null or length(rcode) > 40 or bought is null or week is null or extract(isodow from week) <> 1 then
    raise exception 'invalid_receipt';
  end if;

  -- Validación completa antes de escribir nada.
  for line in select * from jsonb_array_elements(lines) loop
    begin
      a := line->>'alias';
      act := line->>'action';
      if a is null or length(a) < 1 or length(a) > 60 or a = any(aliases)
        or act is null or act not in ('stock', 'ignore', 'skip') then
        raise exception 'invalid_receipt';
      end if;
      aliases := aliases || a;
      if act = 'stock' then
        food := (line->>'food_id')::uuid;
        qty := (line->>'quantity')::numeric;
        grams := nullif(line->>'unit_grams', '')::numeric;
        if food is null or qty is null or qty <= 0 or (grams is not null and (grams <= 0 or grams > 50000)) then
          raise exception 'invalid_receipt';
        end if;
      end if;
    exception when others then
      raise exception 'invalid_receipt';
    end;
  end loop;

  insert into public.receipts (household_id, code, purchased_on, user_id)
  values (hid, rcode, bought, (select auth.uid()))
  on conflict (household_id, code) do nothing
  returning id into rid;
  if rid is null then
    raise exception 'receipt_already_imported';
  end if;

  for line in select * from jsonb_array_elements(lines) loop
    a := line->>'alias';
    act := line->>'action';
    if act = 'ignore' then
      insert into public.receipt_aliases (household_id, alias, food_id, unit_grams, ignored)
      values (hid, a, null, null, true)
      on conflict (household_id, alias) do update
        set food_id = null, unit_grams = null, ignored = true, updated_at = now();
    elsif act = 'stock' then
      food := (line->>'food_id')::uuid;
      qty := (line->>'quantity')::numeric;
      grams := nullif(line->>'unit_grams', '')::numeric;
      if not exists (select 1 from public.foods f where f.id = food and f.household_id = hid) then
        raise exception 'not_found';
      end if;
      insert into public.receipt_aliases (household_id, alias, food_id, unit_grams, ignored)
      values (hid, a, food, grams, false)
      on conflict (household_id, alias) do update
        set food_id = excluded.food_id, unit_grams = excluded.unit_grams, ignored = false, updated_at = now();
      -- add_stock valida la cantidad y la semana; la compra entra como hecha de la lista de esa semana.
      perform public.add_stock(hid, jsonb_build_object(
        'food_id', food,
        'quantity', qty,
        'location', (select f.default_location from public.foods f where f.id = food and f.household_id = hid),
        'kind', 'purchase',
        'list_week', week
      ));
    end if;
  end loop;

  return rid;
end;
$$;

revoke execute on function public.import_receipt(uuid, jsonb) from public, anon;
grant execute on function public.import_receipt(uuid, jsonb) to authenticated;
