---
paths:
  - "src/lib/targetPeriods*"
  - "src/lib/targets*"
  - "src/lib/{weightTrend,measureStats,progressView,chartScale}*"
  - "src/pages/Progress*"
  - "src/pages/progress/**"
  - "supabase/migrations/*target_periods*.sql"
  - "supabase/tests/target_periods*"
---

# Etapas del objetivo (fase 62) y Progreso (fase 43, parte 1)

- Datos: `target_periods` (persona, nombre, `starts_on`, `ends_on` incluido o null, `goal_adjustment_pct`, `protein_g_per_kg` y `fat_g_per_kg` nulos = hereda del perfil). RLS de dato personal (`can_edit_person`), sin solapes por persona con un trigger (`23P01`, no una exclusión GiST para no depender de `btree_gist`). Migración solo añade una tabla: el cliente nuevo la lee con tolerancia (si falla, `periods` va vacío y vale el perfil), así que no rompe si llega unos minutos tarde.
- Cálculo: nada se guarda calculado. `targetFor(perfil, medidas, fecha, actividad, etapas)` busca la etapa activa de **ese día** (`activePeriodOn`) y sustituye ajuste, proteína y grasa (`profileWithPeriod`); `targets.ts` no cambia de fórmula. `TargetStatus.ready.period` lleva la etapa. Editar fechas recalcula también los días pasados, nunca las confirmaciones registradas.
- Quién pasa las etapas: `DayData.periods` (opcional) desde los cuatro cargadores (`today`, `mealRangeLoad`, `shoppingWeek`, `mealNeedsSync`), `ProfilePage`, `MorePage` y el MCP (`readProfile`). Un cargador nuevo que llame a `targetFor` debe cargarlas también.
- Los tests que mockean `@/lib/supabase` con `{}` deben mockear también `fetchTargetPeriods`.
- UI (C): `PeriodsSection` (`src/pages/profile/`) entre «Objetivo diario» y «Perfil»: lista (activa, próximas, «Pasadas (N)» plegadas) y `PeriodForm` (proteína y grasa por kilo en «Más ajustes», vista previa con los datos de hoy, borrar con doble toque y aviso). Quien no puede editar la ve sin botones y, si no hay etapas, no sale. «Hoy» pone «Etapa: nombre» bajo la barra (`DaySummary`). Boceto: `.claude/PRPs/bocetos/fase62/etapas.html`.
- La 43 (parte 1) ya usa la etapa: el veredicto toma su ajuste (`buildProgressView`). Pendiente para cuando existan: la 59 (lector en solo lectura) y la 60 (rellenar una etapa).

## Progreso (fase 43, partes A+B)

Hecha la parte 1 (tendencia, veredicto, pantalla «Peso» con «Medidas», línea en «Hoy»). Faltan la pestaña «Comida» (38), la C (perímetros nuevos, fecha de revisión, fotos y asistente), la D (recordatorio) y la E (propuesta de kcal); sin migración todavía.

- Lógica pura en `src/lib/`: `weightTrend.ts` (EWMA α 0,1 sobre el último pesaje del día, hueco de k días α = 1 − 0,9^k; `weeklyRate` = pendiente de mínimos cuadrados de la tendencia en 14 días, fiable con ≥ 6 pesajes, ≥ 14 días de historia y último pesaje de ≤ 3 días; `expectedRate`; `progressVerdict`; `lastObjectiveChange`; `trendLine`), `measureStats.ts` (medidas por fuente, cambios y ruido, comparar, periodos, `recompositionSignal`), `progressView.ts` (`buildProgressView`: lo junta todo para la pantalla) y `chartScale.ts` (escalas del SVG).
- **`targetFor` usa `trendWeightOn(medidas, última medida)`** en vez de la media de 7 días (`WEIGHT_AVERAGE_DAYS` ya no existe): el objetivo y «Progreso» dan el mismo peso. Es el único cambio en `targets.ts`.
- Veredicto: sin ritmo fiable «Aún faltan datos…» (con N de 6 pesajes); los 7 primeros días tras el último cambio de ajuste no cuentan (`lastObjectiveChange` solo ve etapas de la 62: el ajuste del perfil no guarda cuándo cambió); > 1 %/semana de pérdida = «demasiado rápido» (único estado con tono de aviso); banda del esperado = |ritmo − esperado| ≤ max(0,5 × |esperado|, 0,1) %/sem; sin ajuste (mantener) manda ±0,15 %/sem («Estable»); recomposición solo si el peso va lento o quieto, nunca si ya va al ritmo. El esperado usa `tdeeKcal` del propio `targetFor`.
- Fuentes (sin mezclar): grupo Tanita = `source = 'tanita'`; «Casa» = el resto (RENPHO, Health Connect, a mano; su % graso va «estimado»); «Perímetros» = cintura y cadera de cualquier fuente. Cada medida es un `MetricDef` en `METRICS` con su `id` (es la ruta del detalle: `/mas/progreso/:metric?persona=`). Ruido: < 2 puntos de % o < 2 cm va neutro con «≈»; los kg y el nivel visceral no tienen umbral (neutros, sin «≈»); solo se pinta a favor (verde) un descenso de % graso o cintura fuera del ruido en quien pierde grasa. Los huecos (revisión de la fuente sin esa medida) cortan la línea (`seriesSegments`).
- UI: `ProgressPage` (persona con `?persona=`, por defecto quien mira; entrada desde «Más» y desde el perfil, que ya no lista medidas) y `src/pages/progress/` (`VerdictCard`, `WeightChart`, `MeasureCards`, `MeasureDetailPage`, `MeasureChart`, `QuickWeight`, `MeasurementsHistory`). El historial editable reutiliza `MeasurementList` (`plain`) y `MeasurementForm`; el formulario va fuera del plegable porque su barra de guardar es `sticky`. «Apuntar peso de hoy» cambia el pesaje propio de hoy si existe (no duplica) y sustituye al de Health Connect. La línea de «Hoy» es `DayPerson.trend` (`dayView.ts`) + `TrendLink` en `DaySummary`; solo «hoy» y con ritmo fiable.
- Pendiente de la parte 1 que llega con sus partes: el plegable «Fotos» (C; los plegables son exclusivos: `Panel` en `ProgressPage`), la tarjeta de próxima revisión (C), bíceps/cuádriceps como dos series en la misma gráfica y pecho/glúteo (C: no existen las columnas), la pestaña «Comida» y la calibración del peso de casa con la Tanita (F).
- Tests que mockean `@/lib/profiles` para estas pantallas: `fetchProfiles`, `fetchMeasurements`, `saveMeasurement`, `deleteMeasurement` y, además, `fetchMembers`, `fetchDailyActivity` y `fetchTargetPeriods` (ver `ProgressPage.test.tsx`).
