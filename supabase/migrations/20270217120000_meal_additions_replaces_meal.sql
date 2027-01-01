-- Issue 364: el batido sustituye o acompaña a la comida según se elija cada día. null = manda el perfil
-- (filas antiguas y clientes viejos).
alter table public.meal_additions add column replaces_meal boolean;

grant update (replaces_meal) on public.meal_additions to authenticated;
