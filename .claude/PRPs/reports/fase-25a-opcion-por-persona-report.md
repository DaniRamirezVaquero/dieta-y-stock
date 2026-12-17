# Informe: fase 25a «Opción por persona»

Plan: `.claude/PRPs/plans/fase-25-plan-por-persona.plan.md` (parte 25a, tareas A1–A8). El plan sigue en `plans/` y el estado de la fase en el PRD no cambia: los cierra 25d.

## Hecho
- Migración `20261205120000_plan_person_choices.sql` (tabla, RLS, RPC `set_person_choices`), pgTAP, seed y tipos.
- La migración se numera `20261205120000` para ir detrás de `copy_diet_days` (fase 27), ya en `master`.
- Resolución por persona (`personOptions`, `DayPerson.menu`, `mealGroups`), compra, avisos, tandas y propuesta de salida.
- UI: «Distinta para cada uno» en «Plan», quién come qué en «Hoy», una ficha por opción y la opción de cada persona al confirmar.

## Desviaciones del plan
- `fetchBatchPlan` decide quién sale de la tanda resolviendo las elecciones con las dietas (`dietFor` + `slotFor`), no con una consulta a `diet_option_items`: la consulta contaba elecciones descartadas.
- `optionHasDish` pasa a `planResolve.ts` (evita un ciclo de imports).
- También se ajustan `stockNotices` (avisos de todas las opciones), `dietsWithPlanRecords`, la pantalla de confirmación (opción de cada persona y título) y `DESIGN.md`.
- UI en un fichero nuevo, `PersonalChoices.tsx` (y `OptionName.tsx`).

## Validación
- Typecheck, lint (sin errores) y build en verde.
- Vitest: 195 ficheros, 3335 tests; cobertura 97 % de sentencias y 92 % de ramas.
- pgTAP: 891 tests (pila aislada en 583xx; la 573xx la usaba la fase 27).
- E2E `plan`, `today`, `consumption`, `shopping` y `pending`: 20 de 20.
- Preview a 390 px, claro y oscuro: «Plan», «Hoy» y ficha.

## Revisión
- `/code-review high`: 7 hallazgos, los 7 arreglados con test de regresión.
- `/impeccable critique` de la tarjeta de «Plan» (29/40, sin subagentes): P1 arreglados.

## Pendiente (no bloquea)
- P2: con 4 o 5 opciones el desglose crece mucho (un selector por persona lo evitaría).
- P2: «Igual para los dos» no ofrece «Deshacer».
- P3: los paneles por persona pesan más que la elección de la casa.

## Producción
`apply_migration` de `plan_person_choices` **antes** de fusionar. Sin Edge Functions.
