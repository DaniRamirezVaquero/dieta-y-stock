-- Mejora 92 «Falta para mañana, también en Hoy»: lo que falta comprar se puede consultar dentro de la app, con el
-- mismo cálculo que la notificación (private.missing_items, fase 39/39b) y su mismo alcance: hoy el almuerzo y la
-- cena aún sin apuntar (los recordatorios del mismo día) y mañana todas las comidas (el aviso de la víspera).
-- `person` es de quién se mira («Mi día»); null = la casa entera («Casa»). Solo lectura: no toca la notificación.

create function public.missing_shopping(hid uuid, on_date date, person uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_household_member(hid) then
    raise exception 'not_member';
  end if;
  if person is not null and not exists (
    select 1 from public.household_members m where m.household_id = hid and m.user_id = person
  ) then
    raise exception 'not_member';
  end if;

  return jsonb_build_object(
    -- Hoy (39b, recordatorio de la mañana): almuerzo y cena sin apuntar; necesidad = todo lo de hoy sin apuntar.
    'today', private.missing_items(
      hid,
      array(
        select mn from public.meal_needs mn
        where mn.household_id = hid and mn.need_date = on_date and mn.meal in ('lunch', 'dinner')
          and ((person is null and private.meal_pending(mn))
            or (person = any (mn.diner_ids) and not private.meal_logged(mn, person)))
      ),
      array(
        select mn from public.meal_needs mn
        where mn.household_id = hid and mn.need_date = on_date and private.meal_pending(mn)
      )
    ),
    -- Mañana (39, aviso de la víspera): todas las comidas; necesidad = mañana más lo de hoy sin apuntar, que gasta
    -- el mismo stock.
    'tomorrow', private.missing_items(
      hid,
      array(
        select mn from public.meal_needs mn
        where mn.household_id = hid and mn.need_date = on_date + 1
          and (person is null or person = any (mn.diner_ids))
      ),
      array(
        select mn from public.meal_needs mn
        where mn.household_id = hid
          and ((mn.need_date = on_date + 1 and (person is null or person = any (mn.diner_ids)))
            or (mn.need_date = on_date and private.meal_pending(mn)))
      )
    )
  );
end;
$$;
revoke execute on function public.missing_shopping(uuid, date, uuid) from public, anon;
grant execute on function public.missing_shopping(uuid, date, uuid) to authenticated;
