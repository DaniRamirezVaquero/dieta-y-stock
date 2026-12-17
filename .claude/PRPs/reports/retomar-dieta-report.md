# Implementation Report: Retomar la dieta (Salirse del plan, S1)

**Rama**: `feat/hoy-pendientes` (checkout principal), sin commitear.

## Summary
Fase S1 del PRD [gestion-dieta-y-stock.prd.md](../prds/gestion-dieta-y-stock.prd.md) (bloque «Salirse del plan»), implementada a partir del plan [retomar-dieta.plan.md](../plans/completed/retomar-dieta.plan.md).

La semana de rotación se calculaba solo desde `starts_on`. Ahora una dieta puede tener **cambios de semana** («desde el lunes L, va por la semana N»), guardados en `diet_week_shifts` y escritos solo por la RPC `set_diet_week`. `rotationWeekOn` aplica el último cambio que ya ha empezado y, como `DIET_COLUMNS` los trae embebidos, la corrección llega a la vez a Plan, Hoy, Pendientes, Compra, Dietas, `meal_needs` y los avisos de descongelar. En «Plan», el botón «Cambiar semana de la dieta» (`DietWeekPicker`) abre un selector «Semana 1…N» y, si ese lunes ya tiene un cambio, el botón «Volver al orden normal».

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Medium | Medium |
| Files Changed | 12–14 | 5 nuevos + 15 modificados (la mayoría, fixtures de tests) |
| Confidence | 8/10 | Salió en una pasada, con 2 ajustes de SQL y tipos |

## Tasks Completed
1. Migración `20261122120000_diet_week_shifts.sql`: tabla con PK sustituta y FK compuesta a `diets` en cascada, solo `select` para authenticated, y RPC `set_diet_week` (`security definer`, `search_path = ''`, errores `not_member`, `not_found` e `invalid_week`).
2. pgTAP `diet_week_shifts.test.sql`: 25 aserciones que cubren los 10 casos del plan.
3. `npm run db:types`.
4. `src/lib/diets.ts`: `WeekShift`, `weekShifts` en `DietSummary`, el embed en `DIET_COLUMNS`, el nuevo `rotationWeekOn`, `weekShiftAt` y `setDietWeek` (con `markPlanChanged()`).
5. `weekShifts: []` en los fixtures y los literales de los tests.
6. Tests de `diets.ts`: caso de noviembre, dos cambios, cambio futuro, domingo, 4 semanas, mapeo y `setDietWeek`.
7. Clave `invalid_week` en `catalogErrors.ts`.
8. `DietWeekPicker` (8 tests), montado antes de `CopyWeek` en `PlanPage` (4 tests). `NativeSelect` gana la prop `disabled`.
9. E2E nuevo en `e2e/plan.spec.ts`, que pasa en los dos proyectos, y una viñeta en `CLAUDE.md`. El seed no cambia: la «Dieta demo» es de 1 semana.

## Deviations from Plan
1. **`on conflict`**: `on conflict (household_id, diet_id, from_monday)` falla con «column reference from_monday is ambiguous», porque el parámetro se llama igual que la columna. Se cambió a `on conflict on constraint diet_week_shifts_key`.
2. **Tipos**: el tipo generado de `week` en la RPC es `number`, así que `setDietWeek` pasa `week as number`, con un comentario que explica que `null` sirve para quitar el cambio.
3. **`NativeSelect`**: además de `disabled`, se añadió `disabled:opacity-50`.
4. **Fixtures**: además de los que marcaba el typecheck, hizo falta `weekShifts: []` en los mocks sin tipar de `DietsPage.test.tsx`, `planWeek.test.ts` y `DietDetailPage.test.tsx`.
5. **Verificación de la principal**: el último test del pgTAP contaba todas las filas de la tabla y fallaba si la base local tenía datos de los E2E. Ahora filtra por la casa del test.

## Validation Results

| Comando | Resultado |
|---|---|
| `npm run typecheck` | OK (la subsesión y la principal) |
| `npm run lint` | OK, 0 errores |
| `npm run test:coverage` | 2098 tests OK, 96,93 % de sentencias |
| Tests afectados (principal) | 11 ficheros y 195 tests OK |
| `npm run db:reset` | OK |
| `npm run db:test` | OK tras `db:reset`. `diet_week_shifts` también pasa con datos de los E2E. `meal_plan_rls` (test 63, anterior a esta fase) cuenta toda la tabla y falla si la base no está recién reseteada |
| `npm run build` | OK; precache de 12 entradas (1137,76 KiB) |
| `npx playwright test --workers=1` | 41 OK, 1 skipped y 12 fallos, todos por entorno: Gemini y Mercadona (Edge Functions, con `supabase_edge_runtime` parado) y avisos (falta `VITE_VAPID_PUBLIC_KEY`). Pasan plan (con el test nuevo), today, shopping y diets sin Gemini. No se comprobó que esos 12 fallen también en `master` |

## Capturas (390 px)
Hechas con Playwright contra `vite preview`, con una cuenta nueva y `dieta-ejemplo.json` importada, en `C:\Users\usuario\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\side-session-notes\local_cf29e205-7cca-454b-8642-3ead1b7800cb\`: `plan-light-1-cerrado.png`, `plan-light-2-cambiado.png`, `plan-dark-1-cerrado.png` y `plan-dark-2-cambiado.png`.

Tanto en claro como en oscuro se ven bien la tarjeta «Semana de la dieta», el aviso en `role=status` y el subtítulo actualizado. En la captura de página completa la barra inferior tapa el pie de la tarjeta (artefacto de `fullPage`): falta comprobar en la critique que «Volver al orden normal» se vea al desplazarse.

## Files Changed

| File | Action |
|---|---|
| `supabase/migrations/20261122120000_diet_week_shifts.sql` | CREATED |
| `supabase/tests/diet_week_shifts.test.sql` | CREATED |
| `src/pages/plan/DietWeekPicker.tsx` | CREATED |
| `src/pages/plan/DietWeekPicker.test.tsx` | CREATED |
| `src/lib/diets.ts`, `src/lib/diets.test.ts` | UPDATED |
| `src/pages/plan/PlanPage.tsx`, `PlanPage.test.tsx` | UPDATED |
| `src/components/NativeSelect.tsx` | UPDATED |
| `src/lib/catalogErrors.ts` | UPDATED |
| `src/types/database.ts` | UPDATED (generado) |
| `e2e/plan.spec.ts` | UPDATED |
| `CLAUDE.md` | UPDATED (viñeta de la fase) |
| Fixtures: `src/test/dayFixtures.ts`, `src/lib/planTestKit.ts`, `planWeek.test.ts`, `today.test.ts`, `DietDetailPage.test.tsx`, `DietsPage.test.tsx`, `ImportDietPage.test.tsx` | UPDATED |

**Fuera de esta fase** (otra sesión, no van en su commit): `supabase/migrations/20261123120000_history_catalog.sql`, `supabase/tests/history_catalog.test.sql` y el cambio que ya había en `CLAUDE.md` (la línea de React Native que se quitó).

## Next Steps
- [ ] Critique (B) y revisión de código (C), en paralelo.
- [ ] Aplicar los hallazgos (D).
- [ ] `apply_migration` con el nombre `diet_week_shifts` en producción **antes** de fusionar.
- [ ] Cerrar la fase en el PRD, mover el plan a `completed/`, commit y PR.

## Critique y revisión

- **Critique de diseño (Sonnet) y `/code-review high` (Opus):** se hicieron en paralelo y en modo solo lectura. Encontraron 14 hallazgos, recogidos en [retomar-dieta-findings.md](retomar-dieta-findings.md).
- **Decisiones del usuario:**
  - No se reescriben semanas pasadas: lo rechaza la RPC y el selector no aparece.
  - Las elecciones y tandas de la semana no se borran: el selector avisa antes y «Volver al orden normal» las recupera.
- **Arreglos (D):** los 14 están aplicados.
  - Foco y toggle con `aria-expanded`.
  - Avisos siempre montados dentro de la tarjeta.
  - Texto con el rango de la semana.
  - Sin doble envío.
  - Si se elige la semana natural, se quita el cambio.
  - Tests nuevos: Vitest y pgTAP, que pasa de 25 a 30 tests con fechas relativas a hoy.
  - Lógica nueva en `src/lib/dietWeekImpact.ts`.
- **Validación:**
  - **D:** typecheck OK, lint 0 errores, 2114 tests con 96,9 % de cobertura, `db:reset` + `db:test` OK y E2E de plan 4/4.
  - **Sesión principal:** typecheck OK, 102 tests de plan/diets OK y `diet_week_shifts` OK.
  - **Fallo conocido:** `meal_plan_rls` (test 63) sigue fallando con datos de los E2E en la base, por la misma causa anterior a esta fase.
- **Descartado:** C5 (la línea de React Native de `CLAUDE.md` no es de esta fase) y la posición y jerarquía del botón (B P3).
