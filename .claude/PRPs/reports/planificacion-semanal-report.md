# Implementation Report: Planificación semanal (opciones por día, «fuera» por persona, copiar semana y tandas)

## Summary
Fase 6 del PRD. Cuatro tablas con RLS por miembro guardan solo lo que el usuario cambia: `plan_choices`, `plan_away`, `cooking_batches` y `cooking_batch_meals`. Dos RPC atómicas: `save_plan` (elecciones; además saca de la tanda las comidas que dejan de llevar el plato) y `create_cooking_batch`. Hay tres librerías puras:
- `planResolve`: vigencia del lunes, bloque del día frente a «todos los días» y opción por defecto.
- `planBatches`: propuestas de tanda, raciones y ubicación derivadas.
- `planCopy`: copiar elecciones de otra semana.

La pestaña Plan ya funciona: semana con flechas, tira de días, opciones con radios, «{nombre} fuera», propuestas y tandas guardadas, la sub-vista «Revisar tanda» y «Copiar de otra semana».

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Large | Large |
| Files Changed | ~28 (≈20 nuevos, 8 modificados) | 27: 20 nuevos (más `src/pages/plan/` con 8 archivos) y 7 modificados |

## Tasks Completed

| # | Task | Status | Notes |
|---|---|---|---|
| 1 | Migración `20261102170000_meal_plan.sql` | Done | `plan_away` sin FK directa a `households` (ver Deviations) |
| 2 | Tests pgTAP | Done | `meal_plan_rls.test.sql`; incluye una prueba que vigila el embed `households(name)` |
| 3 | Fechas y errores | Done | `formatDayLong`, `formatWeekRange` y 6 claves en `catalogErrors` (solo añadidas) |
| 4 | `planResolve.ts` | Done | 100 % |
| 5 | `planBatches.ts` | Done | 100 % |
| 6 | `planCopy.ts` | Done | 100 % |
| 7 | `plan.ts` | Done | 100 % |
| 8 | `planWeek.ts` | Done | 100 % |
| 9 | Componentes | Done | `DayStrip`, `PlanMealCard`, `BatchSection`, `BatchEditor`, `CopyWeek` y además `planText.ts` (plurales) |
| 10 | `PlanPage` y ruta | Done | Semana en `?semana=` |
| 11 | E2E `e2e/plan.spec.ts` | Done | Espera «Sale 4 veces» (ver Deviations) |
| 12 | Documentación y PRD | Done | Fase cerrada en el PRD tras fusionar la PR #6; plan archivado en `plans/completed/` |

## Validation Results

| Level | Status | Notes |
|---|---|---|
| Static Analysis | Pass | `tsc -b` sin errores (comprobado también desde la sesión principal). oxlint: 0 errores y los 7 avisos que ya había, ninguno en archivos nuevos |
| Unit Tests | Pass | 562 tests en 48 archivos (comprobado desde la sesión principal); cobertura 96,67 % de sentencias; las librerías del plan al 100 % |
| Build | Pass | |
| Database | Pass | `db:reset`, `db:test` (6 archivos, 201 pruebas), `db:types` regenerado |
| Integration (E2E) | Pass | 15/15 en `mobile-chrome` y `mobile-390-dark`, en un Supabase aislado (puertos 573xx; ver Issues) |
| Design | Pendiente | Capturas a 390 px en claro y oscuro en `reports/shots/f6-*.png`; falta `/impeccable critique` (paso 4) |

## Deviations from Plan
- **`plan_away` sin `references households`**. Con esa FK, PostgREST veía `plan_away` como tabla puente entre `households` y `household_members`. El embed `households(name)` de `fetchMyMembership` pasaba a dar PGRST201. La casa sigue garantizada por la FK compuesta a `household_members`, y el borrado de la casa llega en cascada por ella.
- **E2E**: con un solo miembro, marcar «Usuario 1 fuera» en la cena del miércoles deja esa comida con 0 raciones, así que sale de la propuesta: «Sale 4 veces» y «4 raciones», no «Sale 5 veces» como decía el plan. Es lo que el plan pide en `proposeBatches`; el error era del paso del E2E en el plan.
- Nuevo `src/lib/planTestKit.ts` (datos compartidos por los tests) y `src/pages/plan/planText.ts` (plurales).

## Issues Encountered
- **Base local compartida con la fase 5**: la fase 5 aplicó su migración `portions` (`foods_portion_unit_fkey`) sobre la misma base mientras esta fase trabajaba, y el embed `food_units` fallaba. Se lanzó `db:reset` tres veces desde este worktree, así que **la fase 5 tiene que relanzar `db:reset` antes de sus tests**. El E2E final corrió en un Supabase aislado, ya detenido.
- **Antes de fusionar con la fase 5**: regenerar `database.ts` con `db:types` sobre la base con las dos migraciones, y comprobar los embeds de `households`/`food_units`.
- `planText.ts` queda al 75 % de ramas: el plural de «recién hecha» no tiene test directo.
- En `PlanPage`, si una recarga falla con la semana ya cargada, el error se ignora en silencio (candidato para la revisión de código).

## Critique y revisión

### Hallazgos
- **Revisión de código** (Opus, `/code-review high`): 1 HIGH, 5 MEDIUM y 4 LOW.
- **Critique de diseño** (Sonnet, `/impeccable critique`): 3 HIGH, 13 MEDIUM y 7 LOW. Se hizo sobre el código y las capturas: la FK de la fase 5 en la base compartida impidió importar la dieta en vivo.
- **Consolidación** en [planificacion-semanal-findings.md](planificacion-semanal-findings.md): 28 para aplicar (A1–A28), 8 notas y 1 descartado (marcar «fuera» no saca comidas de una tanda).

### Qué se corrigió
Se aplicaron las 28, con los tests nuevos. Lo principal:
- **A1**: desayuno del lunes perdido con `first_meal` ≠ desayuno (`relevantDietIds`).
- **A2–A3**: vuelta atrás optimista por comida, y errores de recarga visibles con «Reintentar».
- **A4**: días de «Cocinar el» calculados desde la primera comida marcada.
- **A5–A6, A8–A9** (base de datos):
  - Validación de la entrada de las RPC (`private.plan_entries_valid`).
  - Escritura en `plan_choices`, `cooking_batches` y `cooking_batch_meals` solo por RPC (`grant select, delete`).
  - `save_plan` y `create_cooking_batch` pasan a `security definer`, con comprobación de miembro. Todas las escrituras filtran por `hid`, y las FK compuestas impiden referenciar otra casa (revisado en la sesión principal).
  - La opción tiene que ser del bloque de esa comida.
  - Borrado de tandas acotado.
  - pgTAP de 40 a 67 casos.
- **A11–A13**:
  - Aviso cuando una comida sale de su tanda (también al copiar semana, que no estaba en la lista).
  - «Revisar tanda» con `?tanda=`, foco en el título y el botón atrás funcionando.
  - Sin `disabled` en la tarjeta mientras guarda (se usa `aria-busy`).
- **A14–A28** (interfaz):
  - Tandas en una tarjeta compacta con botones `outline`.
  - `ChoiceInput` con borde visible: contraste de 6,05:1 a 7,52:1 en claro y oscuro.
  - Tira de días de 44,6 px a 360 px, con «hoy» marcado.
  - Botón «Esta semana» y subtítulo en dos líneas.
  - Errores en su tarjeta.
  - Badge «Cambió el plan» para las tandas que ya no cuadran.
  - Ayudas en «Revisar tanda» y «Copiar elecciones».
  - `tabular-nums`, «el lunes» en minúscula en frases corridas y estados vacíos dentro de una `Card`.

### Validación tras los fixes
| Comando | Resultado |
|---|---|
| `typecheck` | Sin errores (comprobado en la sesión principal) |
| `lint` | 0 errores; los 7 avisos que ya había, ninguno en la fase 6 |
| `test:coverage` | 601 tests en 49 archivos (comprobado en la sesión principal). Sentencias 96,65 %, ramas 91,11 %. Las librerías del plan al 100 % |
| `db:test` | 6 archivos en verde (`meal_plan_rls` con 67 casos), en un Supabase aislado |
| `build` + `test:e2e` | 15 en verde y 1 omitido (ya lo estaba), en `mobile-chrome` y `mobile-390-dark`, en el aislado |
| `db:types` | Sin cambios |

Las capturas tras los fixes están en `reports/shots/f6-fix-*.png`. En la de la semana, los radios del almuerzo salen a medio dibujar: probablemente es la transición al marcar. Hay que confirmarlo en la próxima critique en vivo.

### Queda anotado
- Hora de la comida en la tarjeta, «Tanda · N raciones» en su etiqueta, punto de color de persona en «fuera».
- Panel de «fuera» más ligero, enlace a la semana de la dieta más cercana, confirmación al deshacer una tanda.
- Mover las propuestas de tanda debajo de las comidas del día (ver el detalle en findings).
- **Al fusionar con la fase 5**:
  - `src/lib/foods.ts` con `food_units!food_units_food_fkey`.
  - Regenerar `database.ts`.
  - Conectar `pickOption` (`src/lib/dayMenu.ts`) con `resolveWeek`/`dietFor`.
