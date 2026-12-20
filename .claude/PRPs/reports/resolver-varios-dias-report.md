# Implementation Report: Resolver varios días (Salirse del plan, S2)

**Rama**: `feat/resolver-varios-dias` (checkout principal), sin commitear.

## Summary
Fase S2 del PRD [gestion-dieta-y-stock.prd.md](../prds/gestion-dieta-y-stock.prd.md) (bloque «Salirse del plan»), implementada a partir del plan [resolver-varios-dias.plan.md](../plans/completed/resolver-varios-dias.plan.md).

- **Estado `unrecorded`** («Sin registrar») en `meal_status`. Se guarda con macros `null`, así que `intakeFor` da `null` y no cuenta como 0.
- **RPC `resolve_meals(hid, meals)`**:
  - `security definer`, con `search_path = ''`;
  - solo admite `away`, `skipped` y `unrecorded`;
  - sin plazo hacia atrás, hasta hoy en Madrid;
  - entre 1 y 200 comidas por llamada;
  - se salta las ya confirmadas y es todo o nada.
  - `confirm_meal` no cambia y mantiene sus 7 días.
- **Cliente**:
  - lógica pura en `mealRange.ts` (`rangeDates`, `rangeMeals`, `hasResolvableMeal`);
  - cargador en `mealRangeLoad.ts`, que une los registros de varias semanas;
  - `resolveMeals` y `setAwayRange` (upsert y borrado en bloque en `plan_away`).
- **UI**:
  - `ResolveRangePage` en `/pendientes/varios-dias?desde=&hasta=`;
  - tarjeta «¿Varios días sin apuntar?» en Pendientes;
  - «Marcar el día entero…» en Hoy;
  - «Fuera varios días» (`AwayRange`) en Plan.

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Large | Large |
| Files Changed | ~16 + tests | 14 nuevos + 21 modificados |
| Confidence | — | Una pasada |

## Tasks Completed
1. Migración `20261124120000_meal_range.sql`.
2. pgTAP `meal_range.test.sql`: 25 aserciones con todos los casos del plan y fechas relativas.
3. «Sin registrar» en `intakeFor` y en los textos.
4. `mealRange.ts`.
5. `mealRangeLoad.ts`.
6. `resolveMeals`, `setAwayRange` e `invalid_range`.
7. `ResolveRangePage`.
8. Pendientes, Hoy y Plan.
9. E2E `pending.spec.ts`, viñeta en `CLAUDE.md` y validación.

## Deviations from Plan
1. `loadRange(householdId, dates)` recibe las fechas, no `from, to`: la página ya las calcula con `rangeDates`.
2. Función nueva `hasResolvableMeal`, que decide si Hoy enseña el botón.
3. Comprobaciones que pedía el plan:
   - `buildDayView` filtra por fecha, así que se puede unir el `PlanRecords` de varias semanas (hay un test que cruza dos semanas).
   - La PK de `plan_away` es `(household_id, plan_date, meal, user_id)`.
4. El mensaje de rango no válido es «Elige un rango de hasta 31 días, sin fechas futuras.».
5. Test extra: una ausencia de las 5 comidas deja la compra de ese día vacía.
6. `node_modules` estaba incompleto y la subsesión lo reparó con `npm rebuild/install --ignore-scripts`, sin tocar `package.json` ni el lockfile.
7. `src/types/database.ts`, al regenerarse, trae también `load_history_catalog`. Es correcto: esa migración entra en master con el PR 39.

## Validation Results

| Comando | Resultado |
|---|---|
| `npm run typecheck` | OK (subsesión y principal) |
| `npm run lint` | 0 errores |
| `npm run test:coverage` | 2363 tests OK, 96,95 % |
| Tests afectados (principal) | 11 ficheros, 251 tests OK |
| `npm run db:reset` + `db:types` + `db:test` | 17 ficheros, 696 aserciones OK (`meal_range` pasa) |
| `npm run build` | OK |
| E2E `pending` (nuevo) | 2/2 (`mobile-chrome` y `mobile-390-dark`) |
| E2E `today` y `plan` | **Fallan.** La principal lo reprodujo en `today`: `article` de la cena sin «Usuario 1», es decir, la tarjeta está plegada. Esta fase solo añade un enlace en Hoy. El plegado de comidas viene de `108614d` (20-11-2026), que abre solo la comida de «Ahora», así que el fallo parece depender de la hora y ser anterior a la fase. **No se ha comprobado en `master`** |

## Capturas (390 px)
`C:\Users\usuario\AppData\Local\Temp\claude\6194d76563b39b4f\49d39461-d5f7-46f8-96fe-85c6457fff41\scratchpad\shots\`:
- `resolver-varios-dias-*`
- `pendientes-tarjeta-*`
- `hoy-dia-entero-*`
- `plan-fuera-varios-dias-*`

Cada una en `-light` y `-dark`. Se hicieron con un usuario del E2E, no con `dani@demo.test`. La subsesión solo revisó algunas.

## Files Changed

| File | Action |
|---|---|
| `supabase/migrations/20261124120000_meal_range.sql`, `supabase/tests/meal_range.test.sql` | CREATED |
| `src/lib/mealRange.ts`, `src/lib/mealRangeLoad.ts` (+ tests) | CREATED |
| `src/pages/ResolveRangePage.tsx`, `src/pages/plan/AwayRange.tsx` (+ tests) | CREATED |
| `e2e/pending.spec.ts` | CREATED |
| `src/lib/mealIntake.ts`, `mealConfirmationText.ts`, `mealLogs.ts`, `plan.ts`, `catalogErrors.ts` (+ tests), `shoppingNeeds.test.ts` | UPDATED |
| `src/pages/PendingPage.tsx`, `TodayPage.tsx`, `plan/PlanPage.tsx` (+ tests) | UPDATED |
| `src/routes/paths.ts`, `router.tsx` | UPDATED |
| `src/types/database.ts` | UPDATED (generado) |
| `CLAUDE.md` | UPDATED (viñeta de la fase) |

**Fuera de esta fase**:
- `supabase/*history_catalog*` (PR 39);
- el borrado de la línea de React Native en `CLAUDE.md`.

## Next Steps
- [x] Critique (B) y revisión de código (C), en paralelo. La revisión también debe comprobar los fallos del E2E de `today` y `plan`.
- [x] Aplicar los hallazgos (D).
- [ ] Aplicar `meal_range` en producción (CLI `db query --linked` con el insert en `schema_migrations`) **antes** de fusionar.
- [x] Actualizar la rama con `master` (PRD #37/#38 y PR 39).
- [ ] Cerrar la fase en el PRD, mover el plan a `completed/`, commit y PR.

## Critique y revisión
- **Revisión.** Critique de las pantallas (Sonnet) y `/code-review high` (Sonnet), en paralelo y en solo lectura. Sin CRITICAL ni HIGH; el SQL de `resolve_meals` pasa la revisión. Salieron 16 hallazgos para aplicar y 4 para anotar ([resolver-varios-dias-findings.md](resolver-varios-dias-findings.md)).
- **Arreglos aplicados (D), los 16:**
  - `rangeDates` valida las fechas ISO y devuelve la causa del error (mensajes por causa en `role=alert`).
  - `todayInMadrid()` en el cliente.
  - `.catch` en `loadRange`.
  - El aviso de Pendientes se ve en pantalla y no reaparece al recargar.
  - «Sin registrar» con `CircleDashed` y la nota en `DaySummary`.
  - Pistas por estado y «No cambia el stock.».
  - Resumen con fechas y el botón «Marcar N comidas como …».
  - `setAwayRange` valida las fechas. En `AwayRange`: scroll al abrir, «Hasta» que sigue a «Desde» y «Quitar ausencias» aparte.
  - El botón de Hoy pasa a «Resolver las comidas pendientes del día».
- **E2E y pgTAP:**
  - `today.spec` con reloj fijo y comidas desplegadas.
  - `plan.spec` 6b, que despliega las comidas y pasa de `level: 3` a `level: 2`.
  - `meal_plan_rls` (63–64) filtrado por casa.
- **Validación (D):**
  - typecheck OK y lint sin errores.
  - 2385 tests (96,99 %). Con todos los workers, `DishFormPage.test` da timeout; ese fichero no se toca y pasa con `--maxWorkers=50%`.
  - `db:reset` + `db:test` OK (696).
  - build OK.
  - E2E de pending, today y plan: 8/8.
- **Comprobado en la principal:** typecheck OK y 357 tests de las zonas afectadas OK. Rama actualizada con `master` (fast-forward hasta `bd26e73`, incluido el PR 39 de `history_catalog`).
- **Capturas (D):** en `C:\Users\usuario\AppData\Local\Temp\claude\6194d76563b39b4f\ae265380-8ba7-4f0e-9ab0-1a710c477203\scratchpad\shots\`: `resolver-varios-dias-*`, `pendientes-aviso-*`, `pendientes-tarjeta-*`, `hoy-sin-registrar-*`, `hoy-dia-entero-*` y `plan-fuera-varios-dias-*`, todas en `-light` y `-dark`.
- **Anotado para más adelante:**
  - Los avisos de stock siguen saliendo en comidas ya cerradas (refinamiento de «Hoy»).
  - El foco no se mueve al cambiar de ruta.
  - El contraste del botón deshabilitado en oscuro.
