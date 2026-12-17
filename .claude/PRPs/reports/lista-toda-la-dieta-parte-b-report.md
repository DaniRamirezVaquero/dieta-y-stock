# Informe: Lista de toda la dieta, parte B (alcance y «Compra de la semana N»)

Plan: `.claude/PRPs/plans/lista-toda-la-dieta.plan.md` (parte B; el plan sigue abierto por la parte C). Sin migración.

## Hecho
- `src/lib/shoppingRange.ts`: `dietListEnd`, `listRange`, `rotationWeekAt`.
- `computeNeeds`: `byWeek` y `firstDate` en una sola pasada.
- `buildShoppingList`: `mondays`, `weekOf`, `freshWeeks`, `rowKey`, `purchaseWeeks`, `splitFreshWeeks`; el stock cubre primero el grupo principal y el sobrante pasa a la semana siguiente.
- `fetchPlanRange`, `fetchListPurchases` (con `listWeek`, `location`, `createdAt`), `availableByFood` con conjunto de semanas, `formatDateRange`.
- `loadShoppingStatic(…, scope)` y `loadShoppingStock(hid, mondays)` (el stock se pide cuando ya se conocen las semanas).
- `ShoppingPage`: selector «Esta semana» / «Toda la dieta» (`?alcance=`), grupos «Compra de la semana N», todo el estado por `rowKey`.

## Desviaciones
- El selector dice «Toda la dieta» (no «Hasta el final de la dieta»): no cabía a 390 px (decisión de la crítica de diseño).
- El grupo de la semana N lleva el rango y «se compra esa semana para que llegue fresco» bajo el título; el resumen es solo «faltan N».
- `fetchPlanRecords` se mantiene (delega en `fetchPlanRange`); `fetchWeekPurchases` se sustituye por `fetchListPurchases`.
- Seed sin cambios: el E2E crea su casa con la dieta de ejemplo (2 semanas) y marca «Manzana» como `weekly` desde la ficha.
- Review de código: un arreglo de lógica (compras de otras semanas del rango, `purchaseWeeks`) y una corrección de `listRange` en semanas pasadas, ambos con test.

## Validación
typecheck, lint (sin errores), 2533 tests, cobertura 97 % / 91,7 % ramas, build, `e2e/shopping.spec.ts` (4/4 en móvil claro y oscuro).
