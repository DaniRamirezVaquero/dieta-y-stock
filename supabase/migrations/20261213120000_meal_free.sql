-- Fase 29: cómo fue la comida libre. Estado nuevo `free` en meal_status: una comida libre (diet_slots.is_free)
-- marcada ligera o copiosa. Como `away`, lleva tamaño (away_size), macros escalados y no gasta stock; sin marcar
-- no hay registro y cuenta como normal al leer (src/lib/freeMealIntake.ts).
-- Se escribe con las RPC de siempre: confirm_meal (marcar), replace_meal_confirmation (cambiar el tamaño) y
-- undo_meal_confirmation (volver a normal). private.confirm_meal_core (20261212140000_meal_by_eye.sql) ya trata
-- como «no come» todo estado que no sea eaten/adjusted/other (sin líneas, cooked ni finished; from_pot false), así
-- que no se redefine. resolve_meals no lo admite (solo away/skipped/unrecorded) y el auto-apunte
-- (private.auto_confirm_meals) no lo toca: meal_defaults solo lleva comidas que piden confirmación y
-- sync_meal_defaults solo admite 'eaten'.
alter type public.meal_status add value if not exists 'free';

-- El tamaño va con «Fuera» y con «Libre». Se compara como texto: el valor nuevo del enum no se puede usar en la
-- transacción que lo añade.
alter table public.meal_logs drop constraint meal_logs_away_size;
alter table public.meal_logs add constraint meal_logs_away_size
  check ((status::text in ('away', 'free')) = (away_size is not null));
