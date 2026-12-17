# Plan: Compra con margen

## Summary
La lista de la compra pide hoy `necesidad − stock` sin margen. Por eso, si el objetivo se recalcula a mitad de semana (medida nueva o actividad) y las raciones suben, falta comida. Con este plan, las **principales** (lo que escala con el objetivo) se piden con un **15 % de margen**, y una **histéresis** evita recompras pequeñas: una vez comprado algo para esa lista, la fila solo vuelve a pedir si el stock no cubre la necesidad **sin** margen. Es lógica pura en `shoppingNeeds.ts` y `shoppingList.ts`, más textos en la pantalla. No hay migración.

## User Story
Como persona que hace la compra de la semana, quiero que la lista compre un poco de más en lo que puede crecer, para no quedarme sin arroz o pollo si las raciones suben después de comprar.

## Problem → Solution
`buildShoppingList` pide justo lo que falta (con 500 g en casa y 500 g en el plan no pide nada; si el plan sube a 550 g, faltan 50 g) → las principales llevan un margen del 15 % para decidir si se pide y cuánto. Una vez comprado, la fila se queda marcada mientras la necesidad real (sin margen) esté cubierta. «Tienes X en casa» sigue mostrando el stock real.

## Metadata
- **Complexity**: Small-Medium (lógica pura y una pantalla)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 5, Compra con margen
- **Estimated Files**: 7–8 (incluidos los tests)
- **Sin migración ni Edge Functions.** Se despliega fusionando y Vercel publica.

## Decisiones
1. **Margen constante del 15 %** (`SHOPPING_MARGIN = 0.15`, exportado desde `src/lib/shoppingList.ts`). No se hace ajustable por casa en esta fase: haría falta una columna en `households`, una RPC de ajustes y una pantalla, y el PRD solo lo pide si hace falta. Queda anotado para la fase 8 o un refinamiento.
2. **Qué lleva margen.** Solo los gramos de `mains` de cada persona (`person.portions.meals[meal].mains`), también los de una tanda **aún no cocinada** (sus raciones siguen el objetivo). **No llevan margen:**
   - los fijos (`fixedLines`, por ración o por tanda);
   - el batido (`shake`, dosis fija);
   - los «a gusto»;
   - las tandas ya cocinadas y los platos ya preparados, que ya no entran en `computeNeeds`.
3. **Histéresis** (con `real` = necesidad sin margen menos stock y `target` = necesidad con margen menos stock; las dos con mínimo 0):
   - `bought = 0`: se pide si `target > 0`, con `toBuy = roundPurchase(target)`. Si además `real = 0`, la fila existe **solo por el margen** (`marginOnly: true`).
   - `bought > 0`: si `real − bought > 0`, falta de verdad y se pide `target − bought`, redondeado (se repone hasta el margen). Si no, la fila queda **marcada** aunque no llegue al margen.
   - «Ya lo tienes en casa» solo lista los alimentos con `bought = 0`, `target = 0` e `inStock > 0`.
5. **Envase de Mercadona como formato por defecto** (pedido por el usuario el 21-11-2026). En `purchaseFormat` (`src/lib/purchaseRounding.ts`) el orden pasa a ser:
   1. unidad de compra propia;
   2. paso propio;
   3. **nuevo: si el alimento tiene `mercadonaProduct` y `productGrams(product)` no es `null`, `{ kind: 'unit', grams: productGrams(product), name: purchaseUnitName(product) }`**;
   4. unidad de ración (no en carnicería);
   5. paso por defecto de la tienda.

   Así, con 500 g de arroz en casa y 500 g de plan, un arroz vinculado a un «Paquete · 1 kg» pide **1 paquete**, no 80 g. Los productos `ud` o sin tamaño (`productGrams` da `null`) siguen como antes. Vale para cualquier tienda en la que el alimento esté vinculado, y el formato propio siempre manda.
4. **Textos.**
   - Cabecera de la lista, bajo «Llevas X de Y» y solo si alguna fila lleva margen: «Las raciones principales llevan un 15 % de margen.» (`text-label text-muted-foreground`).
   - En una fila con `marginOnly`, nota adicional: «Lo de casa llega justo: esto es el margen».
   - «Tienes X en casa» y «Ya has comprado X» no cambian.

## UX Design

### Before
```
Carnicería                      0 de 2
☐ Pechuga de pollo            300 g
   Tienes 200 g en casa
Ya lo tienes en casa (3)   ← arroz: 500 g en casa, 500 g en el plan
```

### After
```
Llevas 0 de 3
Las raciones principales llevan un 15 % de margen.
Carnicería
☐ Pechuga de pollo            400 g     (450 g + margen − 200 g, redondeado a 100 g)
   Tienes 200 g en casa
Mercadona
☐ Arroz                        80 g
   Tienes 500 g en casa
   Lo de casa llega justo: esto es el margen
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Fila de una principal | Pide `necesidad − stock` | Pide `necesidad × 1,15 − stock` (solo la parte de principales) | Se redondea al formato de compra como antes |
| Fila ya comprada y la ración sube un poco | Vuelve a pedir lo que falta | Sigue marcada mientras lo comprado cubra la necesidad real | Histéresis |
| «Ya lo tienes en casa» | Stock ≥ necesidad | Stock ≥ necesidad con margen | Algo pasa de aquí a la lista |
| Cabecera | «Llevas X de Y» | Más una línea que explica el margen | Solo si hay margen |

Componentes y tokens (de `DESIGN.md`): siguen los de `ShoppingPage` y `ShoppingRow`. La nota va como el resto de notas de la fila (`text-label font-normal text-muted-foreground`) y la línea de cabecera, con el mismo estilo que «Llevas X de Y» (`px-1 text-label tabular-nums text-muted-foreground`). Sin colores nuevos.

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md`, `PRODUCT.md` | all | Tokens y voz (lectura obligatoria si se toca la UI) |
| P0 | `src/lib/shoppingNeeds.ts` | all | `FoodNeed`, `Accumulator.add` y `computeNeeds`: dónde se suman los mains, los fijos y el batido |
| P0 | `src/lib/shoppingList.ts` | all | `buildShoppingList`: `settle`, `net`, `remaining`, `checked` y `covered` |
| P0 | `src/lib/shoppingList.test.ts` | 1-60 | Ayudantes `need`, `needsOf`, `item`, `bought` y `build` |
| P1 | `src/lib/shoppingNeeds.test.ts` | 1-80 | `view`, `compute` y `grams` sobre `dayFixtures` |
| P1 | `src/pages/shopping/ShoppingRow.tsx` | 25-40 | `noteLines` y `NOTE_TEXT` |
| P1 | `src/pages/shopping/ShoppingPage.tsx` | 125-140, 340-375 | Construcción de la lista y la línea «Llevas X de Y» |
| P1 | `src/lib/purchaseRounding.ts` | all | `roundPurchase` siempre redondea hacia arriba |
| P2 | `src/lib/mealConsumption.ts` | ~99 | Comenta que reproduce una comida de `computeNeeds`; comprobar que no depende de `FoodNeed` |
| P2 | `e2e/shopping.spec.ts` | all | Cuenta filas por tienda («0 de N») y «Ya lo tienes en casa (N)»: el margen puede mover alimentos entre las dos |

## External Documentation
No hace falta investigar fuera: solo se usan patrones internos.

---

## Patterns to Mirror

### ACUMULADOR (shoppingNeeds)
```ts
// SOURCE: src/lib/shoppingNeeds.ts:26-36
add(foodId: string, grams: number, note?: NeedNote) {
  const current = this.needs.get(foodId) ?? { foodId, grams: 0, toTaste: false, notes: [] }
  this.needs.set(foodId, { ...current, grams: current.grams + grams, notes: ... })
}
```
Hay que añadir `scalableGrams` al valor inicial (`0`) y un parámetro para sumarlo. Propuesta: `add(foodId, grams, note?, scalable = false)`, que hace `scalableGrams: current.scalableGrams + (scalable ? grams : 0)`. Hay que actualizar también `markToTaste`, que crea el valor inicial.

### MAINS (únicos que escalan)
```ts
// SOURCE: src/lib/shoppingNeeds.ts:84-90
for (const main of person.portions.meals[entry.meal]?.mains ?? []) {
  ...
  acc.add(main.foodId, main.grams, batch ? 'batch' : undefined)   // ← pasar scalable = true
}
const shake = person.portions.shake
if (shake && shake.meal === entry.meal) acc.add(shake.foodId, shake.grams, 'shake')   // sin margen
```

### CÁLCULO DE LA FILA
```ts
// SOURCE: src/lib/shoppingList.ts:55-74
const net = settle(Math.max(0, need.grams - inStock))
const remaining = settle(net - bought)
if (remaining > 0) rows.push({ ...base, toBuy: roundPurchase(remaining, food), checked: false })
else if (bought > 0) { ... checked: true }
else if (need.grams === 0 && need.toTaste && inStock === 0) rows.push({ ...base, toBuy: null, checked: false })
else if (inStock > 0) covered.push(...)
```
Sustituir por las reglas de la decisión 3 y conservar `settle`/`round2`.

### NOTAS DE FILA
```ts
// SOURCE: src/pages/shopping/ShoppingRow.tsx:28-37
const NOTE_TEXT = { batch: 'Incluye una tanda', shake: 'Para el batido' } as const
function noteLines(row: Row): string[] { ... if (row.inStock > 0) lines.push(`Tienes … en casa`) ... }
```

### TEST_STRUCTURE
```ts
// SOURCE: src/lib/shoppingList.test.ts:6-37
const need = (foodId: string, grams: number, extra: Partial<FoodNeed> = {}): FoodNeed => ({ foodId, grams, toTaste: false, notes: [], ...extra })
const build = (needs: NeedsResult, stock: StockItem[] = [], purchases: WeekPurchase[] = []) =>
  buildShoppingList({ needs, foods, stock, purchases, monday: MONDAY })
it('resta el stock y redondea al formato de compra', () => { ... toMatchObject({ checked: false, inStock: 200, toBuy: { grams: 300 } }) })
```
Al ayudante `need` hay que añadirle `scalableGrams: 0` por defecto. Los tests que ya existen siguen valiendo tal cual, porque sin `scalableGrams` no hay margen.

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `src/lib/shoppingNeeds.ts` | UPDATE | `FoodNeed.scalableGrams`, que suman los mains |
| `src/lib/shoppingNeeds.test.ts` | UPDATE | Mains con margen y fijos, batido y «a gusto» sin él |
| `src/lib/shoppingList.ts` | UPDATE | `SHOPPING_MARGIN`, objetivo con margen, histéresis, `marginOnly` y `hasMargin` en la lista |
| `src/lib/shoppingList.test.ts` | UPDATE | Casos de la tabla de tests; ayudante `need` con `scalableGrams: 0` |
| `src/lib/purchaseRounding.ts` (+ test) | UPDATE | Envase del producto de Mercadona como formato por defecto |
| `src/pages/shopping/ShoppingRow.tsx` | UPDATE | Nota «Lo de casa llega justo: esto es el margen»; el editor conoce la unidad del envase |
| `src/pages/shopping/ShoppingPage.tsx` | UPDATE | Línea de cabecera del margen |
| `src/pages/shopping/ShoppingPage.test.tsx` | UPDATE | Cabecera visible o ausente; la nota de la fila |
| `e2e/shopping.spec.ts` | UPDATE (si hace falta) | Ajustar los recuentos que cambien con el margen |
| `CLAUDE.md` | UPDATE | Viñeta corta: margen en `shoppingList.ts`, qué lleva margen, histéresis |

Literales de `FoodNeed` en tests y fixtures: buscar `toTaste: false, notes:` en `src/` y añadir `scalableGrams: 0` donde el typecheck lo pida.

## NOT Building
- Margen ajustable por casa (columna en `households` y pantalla): anotado para más adelante.
- La lista de toda la dieta: es la fase 8.
- Cambiar `targetFor` o el recálculo del objetivo: sigue igual a propósito.
- Margen en fijos, batido, «a gusto» o tandas cocinadas.
- Cambios en `add_stock`, `undo_purchase` o cualquier SQL.

---

## Step-by-Step Tasks

### Task 0: envase de Mercadona como formato de compra por defecto (decisión 5)
- **ACTION**: Cambiar `purchaseFormat` en `src/lib/purchaseRounding.ts`.
- **IMPLEMENT**: Después de `own` y de `purchaseStepG`, y antes de la unidad de ración:
  ```ts
  const product = food.mercadonaProduct
  const productG = product ? productGrams(product) : null
  if (product && productG !== null && productG > 0) return { kind: 'unit', grams: productG, name: purchaseUnitName(product) }
  ```
  Importar `productGrams` y `purchaseUnitName` de `@/lib/mercadonaFormat`. Actualizar el comentario de la función («Manda el formato del alimento; si no, el envase del producto de Mercadona vinculado; si no, la unidad de ración…»).
- **GOTCHA (importante)**: el editor de la fila (`ShoppingRow.tsx`, `openEditor`/`buy`/`unitOptions`) solo conoce `food.units`. Si el formato es el envase del producto, `proposal.unitName` («paquete») no está en las opciones y `buy()` calcularía `unitGrams = 1`, con lo que se apuntaría 1 g en lugar de 1000 g. Solución:
  - En `ShoppingRow`, construir la lista de unidades como `food.units` más el formato de compra (`purchaseFormat(food)`), si es `kind: 'unit'` y su nombre no está ya en `food.units`.
  - Usar esa lista tanto en `unitOptions` como en la búsqueda de `unitGrams`.
  - `ShoppingPage.tsx:297` (`roundPurchase(1, food)`) solo propone cantidad y no necesita cambios, pero hay que comprobarlo.
- **VALIDATE**:
  - `purchaseRounding.test.ts`:
    - alimento con un producto de 1 kg → 75 g da `{ grams: 1000, units: 1, unitName: 'paquete' }`;
    - 1500 g da 2 unidades;
    - el formato propio gana al producto;
    - un producto `ud` o sin `unitSize` cae a la unidad de ración o al paso;
    - el escurrido manda (`drainedWeight`).
  - Test en `ShoppingRow` o `ShoppingPage`: el editor de una fila con envase de producto ofrece «paquete» y al comprar 1 paquete llama a `onBuy` con 1000 g.

### Task 1: `scalableGrams` en las necesidades
- **ACTION**: Añadir `scalableGrams: number` a `FoodNeed` («gramos de principales, los que escalan con el objetivo y llevan margen en la compra»).
- **IMPLEMENT**:
  - En `Accumulator.add`, añadir el parámetro `scalable = false`; en el valor inicial de `add` y de `markToTaste`, `scalableGrams: 0`.
  - En el bucle de mains, `acc.add(main.foodId, main.grams, batch ? 'batch' : undefined, true)`.
  - Nada más cambia: el batido y los fijos siguen sin `scalable`.
- **MIRROR**: ACUMULADOR, MAINS.
- **GOTCHA**: un alimento puede ser main en una comida y fijo en otra, o el del batido: `scalableGrams ≤ grams` y solo cuenta la parte de mains. Las principales de platos preparados que cubren la comida y de tandas ya cocinadas ya hacen `continue` antes de `add` y no deben sumar nada.
- **VALIDATE**: `npx vitest run src/lib/shoppingNeeds.test.ts`.

### Task 2: tests de `computeNeeds`
- **ACTION**: Añadir tests a `shoppingNeeds.test.ts`.
- **IMPLEMENT**:
  - `scalableGrams` del pollo (main) = su `grams` en el día por defecto.
  - Un fijo por ración y el batido dan `scalableGrams` 0.
  - Un alimento que es main y fijo a la vez solo suma la parte de main.
  - Un «a gusto» da 0.
  - Una tanda no cocinada (`cookOn >= today`) suma margen en sus mains.
- **VALIDATE**: los tests nuevos fallan antes de la tarea 1 y pasan después.

### Task 3: margen e histéresis en `buildShoppingList`
- **ACTION**: Aplicar la decisión 3.
- **IMPLEMENT**:
  ```ts
  // Margen sobre las principales (lo que escala con el objetivo): si las raciones suben a mitad de semana, no falta nada.
  export const SHOPPING_MARGIN = 0.15
  ...
  const real = settle(Math.max(0, need.grams - inStock))
  const target = settle(Math.max(0, need.grams + need.scalableGrams * SHOPPING_MARGIN - inStock))
  if (bought > 0) {
    const short = settle(real - bought)
    if (short > 0) rows.push({ ...base, toBuy: roundPurchase(settle(target - bought), food), checked: false, marginOnly: false })
    else rows.push({ ...base, toBuy: <lo de siempre con bought>, checked: true, marginOnly: false })
  } else if (target > 0) {
    rows.push({ ...base, toBuy: roundPurchase(target, food), checked: false, marginOnly: real === 0 })
  } else if (need.grams === 0 && need.toTaste && inStock === 0) { ...igual, marginOnly: false }
  else if (inStock > 0) covered.push(...)
  ```
  - Añadir `marginOnly: boolean` a `ShoppingRow`.
  - Añadir `hasMargin: boolean` a `ShoppingList`: `true` si alguna fila no marcada tiene `scalableGrams > 0` en su necesidad, o si alguna fila es `marginOnly`. La forma más simple: `true` si alguna fila viene de una necesidad con `scalableGrams > 0`.
  - Actualizar el comentario de la función.
- **MIRROR**: CÁLCULO DE LA FILA.
- **GOTCHA**:
  - `target − bought` es siempre ≥ `real − bought` > 0, así que nunca se pide 0.
  - Un «a gusto» con stock 0 y `grams` 0 tiene `target` 0 y sigue en su rama.
  - El orden de las ramas importa: `bought > 0` va primero, como hoy.
- **VALIDATE**: tests de la tarea 4.

### Task 4: tests de `buildShoppingList`
Ayudante: `need(…, { scalableGrams })`. `pollo` es de carnicería, con paso de 100 g. Para gramos finos, usar un alimento de Mercadona (paso de 10 g) de `FOOD_MAP`, o `makeFood`.

| Test | Input | Expected |
|---|---|---|
| Caso del PRD, sin formato | necesidad 500, `scalableGrams` 500, stock 500, alimento de Mercadona sin formato ni producto | fila sin marcar, `toBuy` 75 g → 80 g (paso de 10), `marginOnly: true` |
| Caso del PRD, con producto | igual, con el alimento vinculado a un producto de 1 kg | `toBuy` = 1 paquete (1000 g) |
| Sin margen (fijo) | necesidad 500, `scalableGrams` 0, stock 500 | sin fila; en `covered` |
| Con margen y stock parcial | 450 / 450, stock 200 (pollo) | `toBuy` 317,5 → 400 g, `marginOnly: false` |
| Histéresis, sube 10 % | comprado 80; necesidad 550 / 550, stock 500 | `real` 50 ≤ 80: marcada, `toBuy` = comprado |
| Histéresis, falta de verdad | comprado 80; necesidad 700 / 700, stock 500 | `real` 200 > 80: sin marcar, `toBuy` = `roundPurchase(805 − 500 − 80 = 225)` = 230 g |
| Margen parcial | necesidad 600 (400 de main y 200 de fijo), stock 600 | `target` 60: pide 60 g, `marginOnly` |
| Stock que ya cubre el margen | 500 / 500, stock 600 | sin fila; en `covered` |
| `hasMargin` | lista con y sin `scalableGrams` | `true` / `false` |
| Tests que ya existen | — | pasan sin cambios (`scalableGrams` 0) |

### Task 5: textos en pantalla
- **ACTION**:
  - En `ShoppingRow.noteLines`, si `row.marginOnly && !row.checked`, añadir «Lo de casa llega justo: esto es el margen» después de «Tienes X en casa».
  - En `ShoppingPage`, bajo «Llevas X de Y», mostrar `{list.hasMargin && <p className="px-1 text-label text-muted-foreground">Las raciones principales llevan un {SHOPPING_MARGIN * 100} % de margen.</p>}`. Formatear el número con `formatNumber`, para que salga «15» y no «15.000000000000002».
- **MIRROR**: NOTAS DE FILA y la línea «Llevas».
- **GOTCHA**:
  - En la vista «Comprado» (`storeLabel`) no se enseñan notas: no tocar ese camino.
  - `0.15 * 100` en coma flotante da 15.000000000000002: usar `Math.round` o `formatNumber`.
- **VALIDATE**:
  - Tests en `ShoppingPage.test.tsx`: aparece la línea con una necesidad de main y no aparece sin ella.
  - Test de la nota de una fila solo de margen. Si no hay test de fila, ponerlo en `ShoppingPage.test` con datos que lo provoquen.

### Task 6: fixtures, E2E y CLAUDE.md
- **ACTION**:
  - Añadir `scalableGrams: 0` donde el typecheck lo pida.
  - Ejecutar `npx playwright test e2e/shopping.spec.ts --workers=1` y ajustar los recuentos («0 de N» y «Ya lo tienes en casa (N)») si el margen mueve algún alimento del seed. Mejor sacar los recuentos de la página que poner números fijos, como ya hace el spec con `butcherCount`.
  - Añadir una viñeta a `CLAUDE.md`, junto a la de Stock (fase 7b): «Compra con margen (salirse del plan, fase 5): `SHOPPING_MARGIN` (15 %) en `shoppingList.ts` solo sobre `scalableGrams` (mains de `computeNeeds`; fijos, batido y "a gusto" sin margen); histéresis: con algo comprado para la lista, la fila solo vuelve a pedir si no cubre la necesidad real; "Tienes X en casa" sigue con el stock real. Sin formato propio, un alimento vinculado a Mercadona se compra por su envase (`productGrams`/`purchaseUnitName` en `purchaseFormat`) y el editor de la fila añade esa unidad a las de `food.units`.»
- **VALIDATE**: la validación completa.

---

## Testing Strategy

### Edge Cases Checklist
- [ ] Necesidad 0 con «a gusto» y sin stock: fila sin cantidad, como antes.
- [ ] Alimento de batido y de main a la vez: solo la parte de main lleva margen.
- [ ] Comprado por encima del margen: marcada.
- [ ] Comprado por debajo de lo real: pide hasta el margen, no solo lo que falta.
- [ ] Ruido de coma flotante (`settle`): 500 × 1,15 − 500 = 75,00000001 no debe dar 80 → 90.
- [ ] Persona sin objetivo: sus mains no entran, como antes.

## Validation Commands
```bash
npm run typecheck
npm run lint
npx vitest run src/lib/shoppingNeeds.test.ts src/lib/shoppingList.test.ts src/pages/shopping
npm run test:coverage        # ≥ 80 %
npm run build
npx playwright test e2e/shopping.spec.ts --workers=1   # el build tarda > 60 s: si webServer da timeout, build aparte y luego `vite preview` en el 4173
```
Sin migración: no hace falta `db:reset` ni `db:test`, salvo para tener el seed limpio en el E2E.

### Manual / Browser Validation
- [ ] Compra a 390 px, en claro y en oscuro, con `dani@demo.test` / `demo-1234`: se ve la línea del margen bajo «Llevas X de Y» y alguna fila con «Lo de casa llega justo…».
- [ ] Marcar una fila de margen y comprobar que queda marcada tras recargar.

## Acceptance Criteria
- [ ] Con 500 g en casa y 500 g de principales en el plan, la lista pide arroz: 1 paquete si está vinculado a un producto de Mercadona de 1 kg; si no tiene formato ni producto, 80 g.
- [ ] Un alimento vinculado a un producto de Mercadona sin formato propio se pide por envases, y el editor de la fila compra el envase con sus gramos reales.
- [ ] Si la ración sube un 10 % después de comprar, la fila sigue marcada y no pide más.
- [ ] Fijos, batido y «a gusto» no cambian respecto a hoy.
- [ ] Typecheck, lint, tests (≥ 80 %), build y el E2E de compra en verde.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| El E2E de compra cuenta filas y «Ya lo tienes en casa (N)» y cambian con el margen | Media | Bajo | Sacar los recuentos de la página |
| En paralelo con las fases 2 y 3: `ShoppingPage.tsx` lo tocan también otras fases (la 8, más adelante) | Baja | Bajo | La 2 y la 3 no tocan la compra. Sin migración, no hay choque de timestamps |
| Recompras por ruido de redondeo | Baja | Medio | `settle` en `real`, `target` y `short` |
| `mealConsumption.ts` copia la lógica de una comida de `computeNeeds` | Baja | Bajo | Solo es un comentario: no usa `FoodNeed`. No cambiarla |

## Notes
- PRD, decisiones (21-11-2026): el objetivo se sigue recalculando y la compra lleva margen para absorberlo. Sobrar un poco no importa; quedarse corto, sí.
- Pendiente para otra fase: margen ajustable por casa.
