-- Fase 36 (parte B): proteína mínima por persona, en g/kg (PRD 36A). Por debajo de ella la app propone el batido
-- (parte C); entre el mínimo y el objetivo no se propone nada. Siempre por debajo (o igual) del objetivo.
alter table public.person_profiles add column protein_min_g_per_kg numeric(3,1);
-- Las filas existentes: 1,6 o, si su objetivo es menor, el objetivo.
update public.person_profiles set protein_min_g_per_kg = least(1.6, protein_g_per_kg);
alter table public.person_profiles
  alter column protein_min_g_per_kg set not null,
  alter column protein_min_g_per_kg set default 1.6,
  add constraint person_profiles_protein_min_range check (protein_min_g_per_kg between 0.8 and 3.5),
  add constraint person_profiles_protein_min_below check (protein_min_g_per_kg <= protein_g_per_kg);
-- authenticated solo actualiza columnas concretas (20261101120000_profiles.sql): hay que darle esta.
grant update (protein_min_g_per_kg) on public.person_profiles to authenticated;
