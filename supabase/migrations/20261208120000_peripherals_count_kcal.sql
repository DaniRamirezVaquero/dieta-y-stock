-- Los periféricos con cantidad cuentan en kcal por defecto: el 70 % de los guardados no contaba
-- y el día salía corto de calorías. Solo periféricos; ni básicos (staple) ni principales.
-- Idempotente: una segunda ejecución no cambia nada.
update public.dish_ingredients
set counts_kcal = true
where role = 'peripheral' and amount is not null and not counts_kcal;
