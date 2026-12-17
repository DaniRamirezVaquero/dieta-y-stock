# Informe: fase 16 «Crear sin salir del flujo»

- **Plan**: [crear-sin-salir.plan.md](../plans/completed/crear-sin-salir.plan.md)
- **Fecha**: 14-11-2026
- **Estado**: completa (implementada, revisada y con los hallazgos aplicados).

## Resumen

Las 10 tareas del plan están implementadas, sin migración ni Edge Functions.

- **Crear alimento sin salir:** «Crear alimento nuevo…» abre una sub-vista por estado (no ruta) en el editor de platos, en el plato nuevo de la importación, en la línea del ticket y en «Añadir al stock». El borrador se conserva al volver.
- **Platos que faltan en la importación:** se crean solos como plato nuevo, con «Faltan los ingredientes», «¿Es uno que ya tienes?», usar otro y deshacer.
- **Rango en unidades:** el rango de una principal se escribe en la unidad de ración del alimento (huevos) y se guarda en gramos. El motor no cambia.

## Tareas

| # | Tarea | Estado |
|---|---|---|
| 1 | Rango en unidades (`dishes.ts`: `rangeUnit`, `setRangeUnit`, `withFoodRangeUnit`, `portionRangeUnit`; `dishToDraft(dish, foods)`; `parsePortionRange` en gramos) | hecha |
| 2 | `createFood` con `savedId` (reintento sin duplicar) y `quickFoodDraft` (`foods.ts`) | hecha |
| 3 | `QuickFoodForm`, sub-vista reutilizable | hecha |
| 4 | `IngredientEditor` y `DishFields`: «Crear alimento nuevo…» y «Rango por ración, en» con «≈ g» | hecha |
| 5 | `DishFormPage`: sub-vista, carga con `Promise.all`, sin el bloqueo «Primero añade alimentos» | hecha |
| 6 | Lógica de platos: `createMissingDishes`, `useOtherDish`/`undoOtherDish`, `importDishes` (en `dietMissingDishes.ts`), `dishesNeedingData`, `pendingCount`, `dishReviewReason`; `allFoods` con `portionUnitId`/`purchaseUnitId` (bug corregido) | hecha |
| 7 | UI de importación: ficha «Plato de la dieta», alimento `origin: 'manual'` sin servidor, bloque «Cambiados por otro» con «Deshacer»; `replaceDish` conserva `origin` y `replacement` | hecha |
| 8 | Ticket: alimento añadido a `catalog.foods` sin re-emparejar; cabecera oculta durante la sub-vista | hecha |
| 9 | «Añadir al stock»: crea, recarga y elige; básico → «Los básicos de despensa no van al stock.» | hecha |
| 10 | E2E (`catalog`, `diets`, `receipt`, `stock`) y nota en `CLAUDE.md` | hecha |

## Archivos

- **Nuevos:** `src/lib/dietMissingDishes.ts` (+ test), `src/pages/catalog/QuickFoodForm.tsx` (+ test), capturas en `shots/crear-sin-salir/`.
- **Modificados (30):** `catalogLabels`, `dietImport`, `dietProblems`, `dishes`, `foods`, `text` (`sentenceCase`) y sus tests; `IngredientEditor`, `DishFields`, `DishFormPage`, `ImportDietPage`, `NewDishEditor`, `ReviewStep`, `AddStockPage`, `ReceiptLineRow`, `ReceiptReview`, `ReceiptPage` y sus tests; 4 E2E; `CLAUDE.md`. +1098 / −117 líneas.

## Validación

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` | sin errores (repetido por la sesión principal) |
| `npm run lint` | 0 errores; 8 avisos que ya existían (repetido) |
| `npm test` | 112 ficheros, 1740 tests (repetido por la sesión principal) |
| `npm run test:coverage` | 96,91 % sentencias, 91,52 % ramas, 97,1 % funciones, 98,55 % líneas |
| `npm run db:reset` / `npm run db:test` | PASS (13 ficheros, 577 tests) |
| `npm run build` | OK (precache 7 entradas, 1037 KiB) |
| `npm run test:e2e` | 36 pasan, 1 omitido, 3 fallan: notificaciones ×2 (falta `VITE_VAPID_PUBLIC_KEY` en `.env.local`, entorno) y compra en mobile-chrome ×1 (flaky: 4/4 al repetir aislado; sin relación con la fase) |

## Desviaciones del plan

- `dietProblems.ts` no pasaba de ~600 líneas, pero la creación de platos, `useOtherDish`/`undoOtherDish` e `importDishes` se movieron igualmente a `dietMissingDishes.ts`; `dishesNeedingData`, `pendingCount` y `dishReviewReason` se quedan en `dietProblems.ts` para evitar un import circular.
- `newFoodAsFood(food, units)` exportado aparte (el plan proponía sacarlo de `allFoods`), para que `NewDishEditor` lo use sin el borrador entero.
- `categoryForRole` vive en `catalogLabels.ts` y lo reutiliza `IngredientEditor`.
- Tests existentes cambiados por diseño: `dishReviewReason` con plato vacío → «Faltan los ingredientes»; catálogo vacío en `DishFormPage` ahora muestra el formulario; dos tests de `ImportDietPage` ya no esperan el aviso «Plato "X"».
- Los mocks de `@/lib/foods` en tests de stock y ticket usan `importOriginal` (QuickFoodForm necesita `validateFoodDraft`).
- Sin test de componente aparte para `IngredientEditor`: cubierto en `DishFormPage.test.tsx`.

## Capturas

16 imágenes a 390 px, claro y oscuro, en [`shots/crear-sin-salir/`](shots/crear-sin-salir/): `plato-crear-alimento-desplegable`, `plato-rango-huevos`, `plato-subvista-alimento`, `importacion-plato-falta`, `importacion-ficha-plato`, `ticket-linea`, `ticket-subvista-alimento`, `stock-subvista-alimento` (`-light`/`-dark`). En las de página completa la barra de navegación tapa parte del rango (no es un fallo).

## Pendiente

- [x] Critique de diseño y revisión de código (ver abajo).
- [ ] Fuera de alcance: pedir a Gemini la receta de los platos que faltan.

## Critique y revisión

Revisión de código (`/code-review high`, Opus) y critique de diseño (`/impeccable critique` a 390 px en claro y oscuro, Sonnet, sin detector ni subagentes A/B). Lista consolidada en [crear-sin-salir-findings.md](crear-sin-salir-findings.md).

**Corregido (16 de 16 de «Aplicar»)**, con tests en cada arreglo de lógica:
- **HIGH** `savedId` reutilizado: ahora va ligado a la clave del ingrediente/línea y al contenido guardado (`PendingFood`, `pendingFoodId`, `toPendingFood`); al cancelar se intenta traer el alimento ya guardado (`recoverPendingFood`).
- **HIGH** foco perdido en la sub-vista: al abrir enfoca el título; al volver o cancelar, el desplegable «Alimento» de origen, con aviso «Alimento «X» creado y elegido.».
- **HIGH** la sub-vista no decía para qué se creaba: prop `context` como subtítulo.
- **MEDIUM** cambiar de alimento reinterpretaba el rango; se perdían ingredientes al volver a «Crear» un plato sustituido; el redondeo gramos→unidades alteraba lo guardado (ahora solo convierte si cabe exacto); ritmo vertical y cabecera de «Plato de la dieta»; foco y aviso tras «Usar X» y «Deshacer»; scroll y foco al volver al ticket; «Volver a añadir al stock».
- **LOW** «De tu biblioteca» solo con platos en uso; unidades de 0 g fuera del rango; «Usa: X» apagado; ayuda del rango «≈ 120–180 g por ración.»; chip de «Parecidos» con `Check` y deselección (también en `NewFoodEditor`).

**Validación tras los fixes**: typecheck OK; lint sin errores; 112 ficheros / 1756 tests (97 % de cobertura), repetidos por la sesión principal; `db:reset` y `db:test` (577) PASS; build OK; E2E 37 pasan, 1 omitido, 2 fallan (notificaciones, falta `VITE_VAPID_PUBLIC_KEY` en `.env.local`, entorno).

**Anotado (no se corrige en esta fase)**:
- La sub-vista «Nuevo alimento» es larga para un alta rápida (≈ 3 pantallas); plegar lo avanzado afecta también a `FoodFormPage` y `NewFoodEditor`.
- Si tras un «guardado sin lectura» se edita el formulario y se vuelve a guardar, se llama otra vez a `save_food` (contenido distinto): con el mismo nombre falla por duplicado; con otro nombre quedan los dos alimentos. Caso raro (requiere un fallo de red entre guardar y leer).
- Las capturas de `shots/crear-sin-salir/` son de antes de los fixes (la subsesión agotó su cupo antes de rehacerlas): no reflejan el subtítulo de contexto ni el nuevo espaciado.
- Fuera de alcance: pedir a Gemini la receta de los platos que faltan.
