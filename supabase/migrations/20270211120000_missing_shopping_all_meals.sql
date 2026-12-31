-- «Falta comprar» de la app mira hoy todas las comidas sin apuntar (#325): antes solo almuerzo y cena, y «Plan»
-- marcaba «Falta» en una media mañana de la que aquí no se decía nada. Las notificaciones del mismo día no cambian
-- (siguen mirando solo almuerzo y cena, en claim_due_notifications). Lo de mañana, como estaba.
do $migration$
declare
  old constant text := $a$where mn.household_id = hid and mn.need_date = on_date and mn.meal in ('lunch', 'dinner')
          and ((person is null$a$;
  new constant text := $b$where mn.household_id = hid and mn.need_date = on_date
          and ((person is null$b$;
  definition text := pg_get_functiondef('public.missing_shopping(uuid, date, uuid)'::regprocedure);
begin
  if strpos(definition, old) = 0 then
    raise exception 'no se encuentra el alcance de hoy en missing_shopping';
  end if;
  execute replace(definition, old, new);
end;
$migration$;
