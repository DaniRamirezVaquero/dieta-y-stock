# Implementation Report: Compra con margen (Salirse del plan, S5)

**Rama**: `feat/compra-con-margen` (checkout principal), sin commitear.

## Summary
Fase S5 del PRD [gestion-dieta-y-stock.prd.md](../prds/gestion-dieta-y-stock.prd.md) (bloque «Salirse del plan»), implementada a partir del plan [compra-con-margen.plan.md](../plans/completed/compra-con-margen.plan.md).

La lista de la compra pide un **15 % de margen** (`SHOPPING_MARGIN`) sobre las principales (`FoodNeed.scalableGrams`). Los fijos, el batido y lo «a gusto» no llevan margen. Hay histéresis: con algo ya comprado para la lista, la fila solo vuelve a pedir si no cubre la necesidad real, y en ese caso repone hasta el margen. «Tienes X en casa» sigue mostrando el stock real.

A petición del usuario, un alimento vinculado a un producto de Mercadona y sin formato propio se compra **por envases de ese producto** (`purchaseFormat`: formato propio > envase > unidad de ración > paso). El editor de la fila conoce esa unidad y compra sus gramos reales. Textos nuevos:
- «Las raciones principales llevan un 15 % de margen.», bajo «Llevas X de Y».
- «Lo de casa llega justo: esto es el margen», en las filas que solo existen por el margen.

Sin migración ni Edge Functions.

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Small-Medium | Small-Medium |
| Files Changed | 7–8 + tests | 12 (+314 / −42) |
| Confidence | — | Una pasada. El E2E de compra cambió más de lo previsto |

## Tasks Completed
0. Envase de Mercadona como formato por defecto en `purchaseFormat`, y `withPurchaseUnit` en `ShoppingRow`. El test del editor falla sin el arreglo (1 paquete = 1000 g, no 1 g).
1. `scalableGrams` en `FoodNeed`; solo lo suman las principales.
2. Tests de `computeNeeds`.
3. Margen, histéresis, `marginOnly` y `hasMargin` en `buildShoppingList`.
4. Casos de la tabla del plan: 10 tests nuevos, en rojo antes del código.
5. Los dos textos, con tokens de `DESIGN.md`.
6. Fixtures, E2E y una viñeta en `CLAUDE.md` junto a la de Stock (7b).

## Deviations from Plan
1. **E2E de compra.** `e2e/shopping.spec.ts` no reflejaba las secciones plegables que entraron en master con el PR 32: una fila marcada baja a «Comprado», que está plegado, y las cabeceras son botones. Se adaptó y los recuentos salen de la página («Llevas 0 de N»). Se añadió la comprobación de la línea del margen. No se miró si ya fallaba en `master`.
2. **TDD en `shoppingNeeds`.** Los tests y el código se escribieron en el mismo paso, sin correr antes la versión en rojo.

## Validation Results

| Comando | Resultado |
|---|---|
| `npm run typecheck` | OK (subsesión y principal) |
| `npm run lint` | 0 errores |
| `npm run test:coverage` | OK; 96,92 % sentencias y 91,69 % ramas |
| Tests afectados (principal) | 113 OK |
| `npm run build` | OK |
| `npx playwright test e2e/shopping.spec.ts --workers=1` | 2/2 (claro y oscuro) |

## Capturas (390 px)
`C:\Users\usuario\AppData\Local\Temp\shots-margen\` (`compra-lista-light.png`, `compra-lista-dark.png`…). En ellas se ve la línea del margen.

La fila de envase («Lentejas — Paquete · 1000 g — 1 paquete») y la fila solo de margen («Salmón — Tienes 710 g en casa / Lo de casa llega justo…») se revisaron en el panel con datos montados a mano, pero no se guardaron como fichero. Después se hizo `db:reset`, así que la base vuelve al seed. **La critique tiene que rehacer estas dos vistas.**

## Files Changed

| File | Action |
|---|---|
| `src/lib/purchaseRounding.ts` (+ test) | UPDATED |
| `src/lib/shoppingNeeds.ts` (+ test) | UPDATED |
| `src/lib/shoppingList.ts` (+ test) | UPDATED |
| `src/pages/shopping/ShoppingRow.tsx` | UPDATED |
| `src/pages/shopping/ShoppingPage.tsx` (+ test) | UPDATED |
| `e2e/shopping.spec.ts` | UPDATED |
| `CLAUDE.md` | UPDATED (viñeta de la fase) |

**Fuera de esta fase**: `supabase/migrations/20261123120000_history_catalog.sql`, `supabase/tests/history_catalog.test.sql` y el cambio que quita la línea de React Native en `CLAUDE.md`.

## Next Steps
- [x] Critique (B) y revisión de código (C), en paralelo.
- [x] Aplicar los hallazgos (D).
- [ ] Cerrar la fase en el PRD, mover el plan a `completed/`, commit y PR. No hay migración.

## Critique y revisión
- **Critique de las piezas nuevas (Sonnet)** y **`/code-review high` (Sonnet)**, en paralelo y en solo lectura. Ningún hallazgo CRITICAL ni HIGH. Hay 9 para aplicar y 3 anotados, en [compra-con-margen-findings.md](compra-con-margen-findings.md).
- **Arreglos aplicados (D), los 9:**
  - Si el envase choca de nombre con una unidad propia de otros gramos, pasa a llamarse «bandeja de 520 g». `pluralizeUnit` solo pluraliza el nombre: «2 bandejas de 520 g».
  - Textos: «Pide un 15 % de más en lo que depende de vuestro objetivo, por si sube.» (con estilo de apoyo) y «Lo de casa cubre el plan; esto es el 15 % de más».
  - E2E: vuelve a comprobar la fila dentro de «Comprado» y el recuento de la tienda.
  - `hasMargin` solo cuenta las filas que se muestran.
  - Comentario de carnicería corregido, con su test.
  - Casos límite de la histéresis.
  - «= N g» en el editor.
- **Validación (D):** typecheck OK; lint sin errores; 2297 tests en verde (96,94 % de líneas); build OK; E2E de compra 2/2.
- **Comprobado en la principal:** typecheck OK y 137 tests de compra, redondeo y texto en verde.
- **Capturas (D):** en `C:\Users\usuario\AppData\Local\Temp\claude\6194d76563b39b4f\d4578abf-75da-48bd-a107-019cfec723c1\scratchpad\`, en claro y oscuro: `cabecera-*`, `nota-fila-*` y `editor-gramos-*`.
- **Anotado para más adelante:**
  - el selector del editor muestra la unidad en singular;
  - en las filas sin miniatura queda un hueco de unos 12 px;
  - el E2E no cubre las cantidades con margen (lo cubren los tests unitarios).
