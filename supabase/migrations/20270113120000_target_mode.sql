-- Objetivo Recomendado o Manual (#72). Compatible hacia atrás: los perfiles existentes quedan en Manual con sus valores
-- intactos, y el cliente anterior ignora las columnas nuevas. `target_offer_kcal` es el recomendado de la oferta descartada.
alter table public.person_profiles
  add column if not exists target_mode text not null default 'manual' check (target_mode in ('recommended', 'manual')),
  add column if not exists target_offer_kcal int check (target_offer_kcal between 0 and 20000);

-- Pasar a Manual congela los valores vigentes: con un decimal habría salto. Los rangos (CHECK) no cambian.
alter table public.person_profiles
  alter column protein_g_per_kg type numeric(4,2),
  alter column fat_g_per_kg type numeric(4,2);

grant update (target_mode, target_offer_kcal) on public.person_profiles to authenticated;
