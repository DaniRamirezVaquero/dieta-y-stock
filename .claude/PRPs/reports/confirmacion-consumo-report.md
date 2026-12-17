# Implementation Report: Confirmación de consumo (fase 9)

**Plan**: `.claude/PRPs/plans/completed/confirmacion-consumo.plan.md`
**Estado**: completa. Pasó por implementación, critique, revisión de código y fixes. Verificado en la sesión principal tras los fixes: typecheck sin errores y 84 ficheros / 1235 tests en verde.

## Resumen

**Base de datos.** La migración `20261114130000_meal_confirmations.sql` añade:
- `meal_confirmations`: una fila por comida confirmada, con `missing` (lo que no había en casa).
- `meal_logs`: estado y macros de cada persona. No tiene FK directa a `households`, por el PGRST201.
- En `stock_movements`, las columnas `plan_date` y `meal`, con FK en cascada a la confirmación.

Todo se escribe por RPC `security definer` con `search_path = ''`:
- `confirm_meal`. Sus parámetros son `on_date` y `which_meal` para no chocar con las columnas.
- `undo_meal_confirmation`.
- Los auxiliares privados `open_stock_item`, `consume_food` y `consume_dish`.

`open_stock` pasa a usar `open_stock_item` sin cambiar su comportamiento. El orden de consumo es abiertos → nevera → despensa → congelador. `allocationText`, en el cliente, sigue el mismo orden; los dos sitios llevan un comentario que remite al otro.

**Pantallas.**
- `/comida/:date/:meal` (`ConfirmMealPage` + `ConfirmMealForm`): cómo comió cada persona, «Sale del stock» con cantidades editables, «Cocinas la tanda» y «¿Congelas lo fresco?».
- «Hoy»: botón «Hemos comido esto» y enlace «Fuera o saltada», tarjeta confirmada con «Deshacer» en línea, aviso de faltas, tarjeta «Te faltan N comidas por confirmar» y línea «Comido … kcal · P · H · G» en el resumen.

## Archivos

- **Nuevos**:
  - `src/lib/mealLogs.ts`, `mealIntake.ts`, `mealConsumption.ts` y `pendingMeals.ts`, cada uno con su test.
  - `src/pages/today/ConfirmMealPage.tsx` (+ test), `ConfirmMealForm.tsx`, `MealConfirmation.tsx` y `PendingMeals.tsx`.
  - `e2e/consumption.spec.ts`.
  - La migración y `supabase/tests/meal_confirmations.test.sql`.
- **Modificados**:
  - `catalogErrors`, `dayPortions` (exporta `mealWeight`), `dayView` (añade `profile`, `confirmations` y `batches`), `today`, `plan` (`fetchBatchPlan`), `stockView` (exporta `foodsOfMeal`) y `shoppingWeek`.
  - `paths` (`todayPath`, `confirmMealPath`) y `router`.
  - `TodayPage`, `MealCard`, `DaySummary` y `useDayPortions`.
  - Fixtures, `seed.sql` (desayuno de ayer confirmado), `database.ts` (regenerado) y `CLAUDE.md`.

## Desviaciones del plan

- `DayView.batches`: hace falta en `ConfirmMealPage` para saber de qué tanda es la comida.
- `useDayPortions`: el estado `ready` lleva `reload`, y al recargar se queda la vista anterior. Así «Deshacer» no hace saltar la pantalla.
- Los parámetros de la RPC se llaman `on_date` y `which_meal`, porque los nombres del plan son ambiguos en plpgsql.
- `mergeMains` no está exportado, así que los principales se suman por alimento directamente.
- Las sobras de una tanda solo pueden ir a la nevera o al congelador.
- La subsesión lanzó `npm install`: `pdfjs-dist` y `mammoth` estaban en `package.json` pero no instalados. No cambió ni `package.json` ni el lockfile.

## Validación

| Comando | Resultado |
|---|---|
| `npm run typecheck` | OK (repetido en la principal) |
| `npm run lint` | 0 errores (los avisos ya estaban antes) |
| `npm run test:coverage` | 1215 tests; 97,07 % de sentencias y 91,14 % de ramas (en la principal: 1215/1215 en verde) |
| `npm run db:reset` / `db:test` | OK; 418 tests pgTAP, 41 de ellos nuevos |
| `npm run build` | OK |
| `npm run test:e2e` | 27 en verde y 1 omitido (tema oscuro, ya estaba omitido antes) |

## Capturas (390 px)

`shots/consumo-confirmar-light.png`, `consumo-confirmar-dark.png`, `consumo-hoy-confirmada-light.png` y `consumo-hoy-confirmada-dark.png`.

## Pendientes y avisos

- **Base local compartida**: a mitad del trabajo, las migraciones de las fases 8 (`20261113120000`) y 10 (`20261114120000`) acabaron aplicadas en la base local y esta migración desapareció. La subsesión volvió a lanzar `db:reset` desde aquí.
- **Fase 10**: su tabla `meal_times` tiene una FK directa a `households`, y eso vuelve ambiguo `households(name)` en `fetchMyMembership` (PGRST201). Hay que resolverlo al fusionar.
- **Fusión con las fases 8 y 10**: hay que conservar las rutas, las claves de error y las notas de `CLAUDE.md` de todas, y regenerar `database.ts` con todas las migraciones.
- **Tarjeta «Te faltan N comidas»**: con una dieta recién importada salen hasta 12 enlaces. Convendría acotar la lista (para la critique).
- **Captura de confirmar**: la barra de navegación tapa el botón «Confirmar» en la captura a pantalla completa. Hay que comprobar el margen inferior en la critique.
## Critique y revisión

- **Critique de diseño** (Sonnet, 390 px, claro y oscuro): 3 HIGH, 7 MEDIUM y 3 LOW. Fue de un solo contexto, sin `impeccable detect`.
- **Revisión de código** (Opus, `/code-review high`): ningún CRITICAL; 1 HIGH, 3 MEDIUM y 6 LOW. La parte de seguridad está bien: `security definer` con `search_path = ''`, todo filtrado por `hid`, los `private.*` sin `execute` para los clientes y ningún embed ambiguo.
- **Consolidado** en [confirmacion-consumo-findings.md](confirmacion-consumo-findings.md): 18 para aplicar y 7 para anotar.

**Corregido (los 18)**:
- Al reintentar tras fallar el traslado al congelador, la comida ya no se confirma dos veces.
- La tarjeta de pendientes enseña 3 y luego «Ver las N anteriores».
- Con estados mezclados, «Cada uno a su manera».
- Plazo de 7 días compartido entre cliente y servidor.
- Deshacer se bloquea si algún envase se ajustó o se tiró después.
- 6 tests pgTAP más (47 en el fichero, 424 en total).
- «Ahora» pasa a la primera comida sin confirmar.
- «Confirmada» sin detalle cuando todos comieron.
- Un solo aviso de faltas encima de «Sale del stock».
- Envases a congelar con su estado.
- Paneles por persona con opciones cortas y etiqueta `sr-only` (nueva prop `hideLabel` en `NativeSelect`).
- Errata «de el congelador» (estaba en `allocationText`).
- Texto de `confirmation_changed`.
- Raciones enteras hasta 100.
- No se guardan sobras si la tanda va a 0.
- Un envase cerrado casi entero se saca entero.
- «ración / raciones» (también se corrigió `pluralizeUnit`, que daba «raciónes»).
- Una comida que aún no se puede confirmar dice desde qué hora se podrá.

**Validación tras los fixes**:
- typecheck y lint, OK.
- `db:reset` y `db:test` (424), OK.
- Cobertura del 97,06 %.
- build OK (precache de 954,55 KiB).
- E2E: 27 pasan y 1 se salta.
- Capturas rehechas en `shots/consumo-*.png`.

**Queda anotado** (ver findings):
- Los avisos de «faltan X g» de la fase 5 se apilan.
- Una sola persona fuera de casa cuesta 4 toques.
- El segmento elegido en oscuro se ve poco.
- Concurrencia entre dos confirmaciones a la vez.
- Al irse un miembro, se borran sus `meal_logs` en cascada.
- «Ajustada» apunta las macros planificadas.
- El seed no tiene ninguna tanda, así que «Cocinas la tanda» y los estados mezclados solo están probados con Vitest.
