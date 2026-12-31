-- #339: cada persona decide si la otra de casa ve su «Progreso». Encendido por defecto (como hasta ahora).
-- Solo lo cambia la propia persona: la columna no entra en el grant de UPDATE del admin, se escribe con la RPC.
-- Las medidas siguen siendo legibles en la casa: el móvil de cada uno las necesita para calcular raciones y compra.
alter table public.household_members add column if not exists shares_progress boolean not null default true;

create or replace function public.set_progress_sharing(hid uuid, shares boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if shares is null then
    raise exception 'invalid_value';
  end if;
  update public.household_members set shares_progress = shares
  where household_id = hid and user_id = (select auth.uid());
  if not found then
    raise exception 'not_member';
  end if;
  return shares;
end;
$$;
revoke execute on function public.set_progress_sharing(uuid, boolean) from public, anon;
grant execute on function public.set_progress_sharing(uuid, boolean) to authenticated;

-- Como can_edit_person, pero el admin solo escribe las medidas de quien comparte su progreso.
create or replace function private.can_edit_measurements(hid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select private.can_edit_person(hid, uid)) and (
    uid = (select auth.uid())
    or exists (
      select 1 from public.household_members m
      where m.household_id = hid and m.user_id = uid and m.shares_progress
    )
  );
$$;
revoke execute on function private.can_edit_measurements(uuid, uuid) from public, anon;
grant execute on function private.can_edit_measurements(uuid, uuid) to authenticated;

alter policy "Cada persona o el admin crea medidas" on public.body_measurements
  with check ((select private.can_edit_measurements(household_id, user_id)));
alter policy "Cada persona o el admin edita medidas" on public.body_measurements
  using ((select private.can_edit_measurements(household_id, user_id)))
  with check ((select private.can_edit_measurements(household_id, user_id)));
alter policy "Cada persona o el admin borra medidas" on public.body_measurements
  using ((select private.can_edit_measurements(household_id, user_id)));
