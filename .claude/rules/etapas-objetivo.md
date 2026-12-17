---
paths:
  - "src/lib/targetPeriods*"
  - "src/lib/targets*"
  - "supabase/migrations/*target_periods*.sql"
  - "supabase/tests/target_periods*"
---

# Etapas del objetivo (fase 62)

- Datos: `target_periods` (persona, nombre, `starts_on`, `ends_on` incluido o null, `goal_adjustment_pct`, `protein_g_per_kg` y `fat_g_per_kg` nulos = hereda del perfil). RLS de dato personal (`can_edit_person`), sin solapes por persona con un trigger (`23P01`, no una exclusión GiST para no depender de `btree_gist`). Migración solo añade una tabla: el cliente nuevo la lee con tolerancia (si falla, `periods` va vacío y vale el perfil), así que no rompe si llega unos minutos tarde.
- Cálculo: nada se guarda calculado. `targetFor(perfil, medidas, fecha, actividad, etapas)` busca la etapa activa de **ese día** (`activePeriodOn`) y sustituye ajuste, proteína y grasa (`profileWithPeriod`); `targets.ts` no cambia de fórmula. `TargetStatus.ready.period` lleva la etapa. Editar fechas recalcula también los días pasados, nunca las confirmaciones registradas.
- Quién pasa las etapas: `DayData.periods` (opcional) desde los cuatro cargadores (`today`, `mealRangeLoad`, `shoppingWeek`, `mealNeedsSync`), `ProfilePage`, `MorePage` y el MCP (`readProfile`). Un cargador nuevo que llame a `targetFor` debe cargarlas también.
- Los tests que mockean `@/lib/supabase` con `{}` deben mockear también `fetchTargetPeriods`.
- UI pendiente (C): lista y formulario en el perfil, con boceto en `.claude/PRPs/bocetos/fase62/etapas.html`.
