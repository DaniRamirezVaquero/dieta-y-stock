-- Fase 36 (parte H): ajuste personal «El batido sustituye a la comida». Con él activado, el día que la persona lleva
-- batido, este sustituye a la opción del plan de su comida del batido (en vez de sumarse). Por defecto, desactivado.
alter table public.person_profiles add column shake_replaces_meal boolean not null default false;
-- authenticated solo actualiza columnas concretas (20261101120000_profiles.sql): hay que darle esta.
grant update (shake_replaces_meal) on public.person_profiles to authenticated;
