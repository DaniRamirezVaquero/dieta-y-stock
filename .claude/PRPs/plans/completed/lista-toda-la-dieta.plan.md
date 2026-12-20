# Plan: Lista de toda la dieta (fase 19)

## Summary
La lista de la compra puede cubrir «Esta semana» o «Hasta el final de la dieta». Lo que no se puede congelar sale en grupos aparte, «Compra de la semana N», para comprarlo en su semana. Al terminar la compra, un paso «Dónde guardar» propone nevera, congelador o despensa para cada cosa comprada. Va en **tres partes en serie (A → B → C)**, cada una con su PR; A y C llevan migración.

## User Story
Como persona que hace la compra de la casa, quiero una sola lista para toda la dieta que me deje lo fresco que se estropea para su semana y me diga dónde guardar cada cosa, para comprar una vez por dieta sin que se estropee nada.

## Problem → Solution
Hoy la lista es de una semana de calendario (`listDates(monday, today)`). Lo comprado se apunta con `list_week` = lunes de esa lista, y con una dieta de 2 semanas hay que mirar dos listas. Al marcar «comprado», el producto entra en la ubicación por defecto del alimento.
→ Habrá un alcance «Hasta el final de la dieta» y, en el alimento, el campo «Conservación» (se congela / no se congela, aguanta / se compra en su semana); lo de «se compra en su semana» sale en «Compra de la semana N». Después de comprar, «Dónde guardar» propone la ubicación según el próximo uso y mueve los envases a la ubicación elegida.

## Metadata
- **Complexity**: Large (3 partes, ~20 ficheros)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: Phase 19: Lista de toda la dieta (antes S8)
- **Rama de la fase**: `feat/lista-toda-la-dieta` (desde `master` con la 18 fusionada). Cada parte en su worktree y su rama (`feat/lista-dieta-a-no-congela`, `-b-alcance`, `-c-guardar`), cada una con su PR a `master`, **en serie**: B parte de `master` con A fusionada y C, de `master` con B fusionada.

---

## Decisiones de diseño (válidas para todas las partes)

1. **«Final de la dieta» = final de la vuelta de rotación en curso.** Las dietas no tienen fecha de fin: rotan (`rotationWeeks`) hasta que empieza la siguiente. Desde el lunes `M` de la lista, con la dieta vigente en `max(M, hoy)` en la semana `w` de `R`, la lista cubre hasta el domingo de la semana `R`: `end = addDays(M, 7 * (R - w + 1) - 1)`. Si la siguiente dieta empieza antes, `end` = la víspera de esa dieta (`dietTimeline(...).endsOn`). Si `R - w = 0` (la última semana de la vuelta, o una dieta de 1 semana), los dos alcances coinciden y **el selector no se ve**. Sin dieta vigente (solo una próxima), se usa «Esta semana».
2. **No hay migración para `list_week`.** Se mantiene como «semana de compra»: el lunes de la semana de la lista para la que se compra. La lista de varias semanas `M1..Mn` apunta lo del grupo principal con `M1` y lo de «Compra de la semana k» con `Mk`. Así:
   - la histéresis de la S5 sigue igual por grupo («con algo comprado para esta semana de compra, la fila solo vuelve a pedir si el stock no cubre la necesidad real»);
   - en la semana 2, la lista de `M2` (sea «Esta semana» o «Hasta el final») ve como «comprado» lo que se compró antes para la semana 2, y como stock normal lo comprado con `M1`;
   - `undo_purchase`, `import_receipt` y el ticket no cambian (el ticket sigue usando el lunes de la lista que abre).
3. **Necesidad por semana en una sola pasada.** `computeNeeds` reparte cada cantidad también por semana (`mondayOf(date)`) y guarda el primer día en que se necesita el alimento (`firstDate`). Si se llamara una vez por semana, se contarían dos veces los platos preparados y los fijos de una tanda que cruza semanas.
4. **Reparto de lo «Se compra en su semana»** (`keeping = 'weekly'`): en el grupo principal entra lo de la semana `M1`; en «Compra de la semana k» (k ≥ 2), lo de la semana `Mk`. Lo demás, también lo fresco que se congela (pescado, carne), va entero al grupo principal. El stock en casa (sin las compras de `M1..Mn`) cubre primero el grupo principal y lo que sobra pasa a la semana 2, luego a la 3…
5. **«Dónde guardar» mueve, no vuelve a meter.** «Comprado» ya mete el envase en el stock (`add_stock`), así que el paso solo llama a `move_stock` en las líneas cuya ubicación cambia. Hoy un `move` cuenta como «tocado» y bloquearía «Desmarcar». Por eso la parte C cambia `undo_purchase` y `touched` para que **un traslado no cuente como tocar** (borrar el envase borra sus movimientos en cascada).

---

## UX Design

### Before
```
┌ Compra ──────────────── ‹ › ┐
│ 16–22 nov · ya descontado   │
│ Llevas 3 de 12              │
│ ▾ Frutería   faltan 4       │
│ ▾ Carnicería faltan 2       │
│ ▸ Comprado (3)              │
│ ▸ Ya lo tienes en casa (5)  │
└─────────────────────────────┘
```

### After
```
┌ Compra ──────────────── ‹ › ┐
│ 16–29 nov · ya descontado   │
│ [Esta semana|Hasta el final]│  ← Segmented, solo si cubren días distintos
│ Llevas 3 de 14              │
│ ▾ Frutería   faltan 4       │  ← compra de hoy (todo lo congelable de las 2 semanas)
│ ▾ Carnicería faltan 2       │
│ ▾ Compra de la semana 2     │  ← solo lo de «en su semana»; summary «23–29 nov · faltan 2»
│   Canónigos   Frutería  1 ud│
│ ▸ Comprado (3)              │
│ ▸ Ya lo tienes en casa (5)  │
│ [ Guardar la compra (3) ]   │  ← solo con compras de hoy sin guardar
└─────────────────────────────┘

┌ ‹ Dónde guardar ────────────┐
│ Lo comprado hoy y dónde va  │
│ Pechuga de pollo   600 g    │
│ [Despensa|Nevera|Congelador]│  ← propuesta preseleccionada
│ Se usa el jueves · congélalo│  ← motivo, ink-muted
│ …                           │
│ [ Guardar en su sitio ]     │  ← primario, uno
└─────────────────────────────┘
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Ficha de alimento | «Básico de despensa» | + «Conservación»: Se congela / No se congela, aguanta / Se compra en su semana | `NativeSelect`, justo debajo de «Básico» |
| Compra › cabecera | rango de la semana | rango de la lista + `Segmented` de alcance | `?alcance=dieta` en la URL; por defecto «Hasta el final» cuando hay más de una semana |
| Compra › grupos | tiendas + Comprado + En casa | + «Compra de la semana N» (una por semana ≥ 2) | `FoldSection` con `CalendarDays`, filas con `storeLabel` |
| Compra › final | — | botón «Guardar la compra (N)» → `/compra/guardar` | `variant="outline"` (el primario es de la pantalla de guardar) |
| `/compra/guardar` | — | lista con `Segmented` de ubicación por línea | un solo botón primario |

Tokens y componentes de `DESIGN.md`: recipientes `rounded-card` + `shadow-recipiente` para las filas de «Dónde guardar»; `Segmented` (con `inPanel` si va dentro de un panel tintado); cantidades `tabular-nums`; texto secundario `text-muted-foreground` 12–13 px; zonas táctiles ≥ 44 px (48 px en las filas); iconos Lucide de 20 px y trazo 1,9; sin calabaza (aquí no hay ningún aviso); un solo botón primario por pantalla.

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 142–311 | Tokens, `Segmented`, filas, botones (B y C) |
| P0 | `PRODUCT.md` | todo | Voz (tuteo breve, botones que nombran la acción) |
| P0 | `.claude/rules/stock-y-compra.md` | todo | Histéresis S5, `list_week`, RPC del stock |
| P0 | `src/lib/shoppingList.ts` | todo | `buildShoppingList`, histéresis, `splitBought` |
| P0 | `src/lib/shoppingNeeds.ts` | todo | `computeNeeds` y `Accumulator` |
| P0 | `src/lib/shoppingWeek.ts` | todo | `listDates`, `loadShoppingStatic`, `loadShoppingStock` |
| P0 | `src/pages/shopping/ShoppingPage.tsx` | todo | Estado por `foodId`, `buy`/`unbuy`/`toggle` |
| P1 | `src/lib/stock.ts` | 1–100 | `StockItem`, `WeekPurchase`, `fetchWeekPurchases` |
| P1 | `src/lib/stockView.ts` | 100–181 | `LOCATION_IN`, `availableByFood` |
| P1 | `src/lib/diets.ts` | 1–41, 195–232 | `DietSummary`, `dietTimeline`, `rotationWeekOn` |
| P1 | `src/lib/plan.ts` | 20–68 | `groupBatches`, `fetchPlanRecords` |
| P1 | `src/lib/planResolve.ts` | 50–60 | `weekDates`, `relevantDietIds` |
| P1 | `src/lib/foods.ts` | 15–60, 81–200, 266–340 | `Food`, `FoodDraft`, `toFood`, borradores, `validateFoodDraft`, `saveFood` |
| P1 | `src/pages/catalog/FoodFields.tsx` | 130–141 | `CheckboxRow` de «Básico» |
| P1 | `supabase/migrations/20261116120000_mercadona_fixes.sql` | 60–171 | Última `save_food` (copiarla entera) |
| P1 | `supabase/migrations/20261111130000_stock.sql` | 179–217, 305–316 | `undo_purchase`, `move_stock`, grants |
| P2 | `src/lib/shoppingList.test.ts` | 1–45 | Fixtures (`need`, `needsOf`, `item`, `bought`) |
| P2 | `src/test/dayFixtures.ts` | todo | `makeFood`, `FOODS`, `FOOD_MAP` |
| P2 | `supabase/tests/catalog_rls.test.sql`, `stock_rls.test.sql` | 1–40, 150–160, 320–350 | pgTAP: `pg_temp.login`, `pg_temp.food`, `undo_purchase` |
| P2 | `src/pages/shopping/ShoppingPage.test.tsx` | 1–80 | Mocks de la página |
| P2 | `src/pages/stock/ReviewStockPage.tsx` | todo | Pantalla de lista con barra de guardado, `useBlocker` (modelo para C) |

## External Documentation
No hace falta investigar fuera: todo usa patrones del proyecto (RPC `security invoker`/`definer`, zod no aplica, Segmented propio).

---

## Patterns to Mirror

### NAMING / RESULT
```ts
// SOURCE: src/lib/stock.ts:109-113
export async function moveStock(householdId: string, itemId: string, to: StorageLocation): Promise<Result<null>> {
  const { error } = await supabase.rpc('move_stock', { hid: householdId, item: itemId, to_location: to })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}
```

### ERROR_HANDLING (carga)
```ts
// SOURCE: src/lib/shoppingWeek.ts:74-78
const [stock, purchases] = await Promise.all([fetchStock(householdId), fetchWeekPurchases(householdId, monday)])
if (!stock.data || !purchases.data) return failure(LOAD_FAILED)
```

### SQL — campo opcional en save_food
```sql
-- SOURCE: supabase/migrations/20261116120000_mercadona_fixes.sql:103-107
mercadona_product_id = case
  when food ? 'mercadona_product_id' then nullif(food->>'mercadona_product_id', '')
  else f.mercadona_product_id
end
```

### TEST_STRUCTURE (lista)
```ts
// SOURCE: src/lib/shoppingList.test.ts:36-43
const build = (needs: NeedsResult, stock: StockItem[] = [], purchases: WeekPurchase[] = []) =>
  buildShoppingList({ needs, foods, stock, purchases, monday: MONDAY })
it('resta el stock y redondea al formato de compra', () => {
  const row = build(needsOf(need(pollo.id, 450)), [item()]).stores[0].rows[0]
  expect(row).toMatchObject({ checked: false, inStock: 200, toBuy: { grams: 300 } })
})
```

### pgTAP
```sql
-- SOURCE: supabase/tests/catalog_rls.test.sql (pg_temp.food) y stock_rls.test.sql:154
format($$ select public.save_food(%L, pg_temp.food('Pollo'), '[{"name":"ud","grams":110}]') $$, current_setting('test.hid_a'))
format($$ select public.undo_purchase(%L, %L) $$, current_setting('test.hid_a'), current_setting('test.buy1'))
```
Al añadir pruebas, sube el número de `select plan(N)` del fichero.

---

# PARTE A — «Conservación» del alimento

**Objetivo**: el alimento tiene un campo «Conservación» con tres valores. Se guarda con `save_food`, se lee en `Food` y queda puesto en los alimentos que ya existen (con el visto bueno del usuario 1). Sustituye a la casilla «No se congela» del primer borrador: una sola casilla mezclaba «se compra en su semana» con «nunca al congelador», y el yogur, que no se congela pero aguanta semanas, no cabía en ninguno de los dos (decisión del usuario 1, 22-11-2026).

| Valor (`food_keeping`) | Etiqueta | Lista (B) | «Dónde guardar» (C) |
|---|---|---|---|
| `freezes` (por defecto) | «Se congela» | todo el primer día | si se usa más adelante, congelador |
| `keeps` | «No se congela, aguanta» | todo el primer día | nevera (nunca congelador) |
| `weekly` | «Se compra en su semana» | «Compra de la semana N» | nevera (nunca congelador) |

### Files to Change
| File | Action |
|---|---|
| `supabase/migrations/20261126120000_food_keeping.sql` | CREATE |
| `src/types/database.ts` | UPDATE (`npm run db:types`) |
| `src/lib/catalogLabels.ts` | UPDATE (`FoodKeeping`, `KEEPING_LABEL`) |
| `src/lib/foods.ts` | UPDATE |
| `src/lib/dietImport.ts` | UPDATE (`keeping` en los alimentos nuevos) |
| `src/pages/catalog/FoodFields.tsx` | UPDATE |
| `src/pages/catalog/FoodsPage.tsx` | UPDATE (badge) |
| `src/test/dayFixtures.ts` y fixtures de tests | UPDATE (`keeping: 'freezes'`) |
| `supabase/seed.sql` | UPDATE (un `weekly` —p. ej. lechuga o canónigos— y un `keeps` —un yogur— si existen en el seed) |
| `supabase/tests/catalog_rls.test.sql` | UPDATE |
| `src/lib/foods.test.ts`, `src/pages/catalog/FoodFormPage.test.tsx`, `FoodsPage.test.tsx` | UPDATE |

### Task A1: Migración
```sql
-- Fase 19: cómo se conserva cada alimento. 'weekly' se compra en su semana en la lista de toda la dieta;
-- 'keeps' y 'weekly' nunca se proponen para el congelador.
create type public.food_keeping as enum ('freezes', 'keeps', 'weekly');
alter table public.foods add column keeping public.food_keeping not null default 'freezes';
```
Luego `create or replace function public.save_food(hid uuid, food jsonb, units jsonb)`: **copia entera** la de `20261116120000_mercadona_fixes.sql:60-163` y añade:
- INSERT: columna `keeping`, valor `coalesce(nullif(food->>'keeping', '')::public.food_keeping, 'freezes')`.
- UPDATE: `keeping = case when food ? 'keeping' then coalesce(nullif(food->>'keeping', '')::public.food_keeping, 'freezes') else f.keeping end` (clave ausente = no tocar).
- Un valor fuera del enum hace fallar el cast: basta con que el cliente solo mande los tres valores.
- Repite al final el `revoke … from public, anon` / `grant … to authenticated` de `save_food`.
- **GOTCHA**: `import_diet` y el catálogo inicial insertan `foods` sin la columna: el `default 'freezes'` los cubre.
- **VALIDATE**: `npm run db:reset` y `npm run db:test`.

### Task A2: Tipos y `foods.ts`
- `npm run db:types`.
- `catalogLabels.ts`: `export type FoodKeeping = Enums['food_keeping']` y `export const KEEPING_LABEL: Record<FoodKeeping, string> = { freezes: 'Se congela', keeps: 'No se congela, aguanta', weekly: 'Se compra en su semana' }`.
- `Food`: `keeping: FoodKeeping` (comentario: «Cómo se conserva: 'weekly' se compra en su semana; 'keeps' y 'weekly' nunca van al congelador»). `FoodRow`: `keeping: FoodKeeping`; `FOOD_COLUMNS`: añade `keeping` detrás de `is_pantry_staple`; `toFood`: `keeping: row.keeping`.
- `FoodDraft`: `keeping: FoodKeeping`; `emptyFoodDraft` y `quickFoodDraft`: `'freezes'`; `foodToDraft`: `food.keeping`; `validateFoodDraft`: `keeping: draft.keeping` en `food`.
- `dietImport.ts`: donde hoy pone `isStaple`, añade `keeping` (`food.keeping` en `newFoodAsFood`, `'freezes'` en `buildImportDraft`; la propuesta al importar es de la 21).
- Busca con `grep -rn "isStaple:" src` los objetos `Food`/`FoodDraft` literales de tests y fixtures y añade `keeping: 'freezes'` donde typecheck lo pida.

### Task A3: Ficha
En `FoodFields.tsx`, justo debajo del `CheckboxRow` de «Básico de despensa», un `NativeSelect` (las tres etiquetas no caben en un `Segmented` a 390 px) con etiqueta visible «Conservación», la pista «Lo que se compra en su semana sale aparte en la lista de toda la dieta.», opciones `options(KEEPING_LABEL)` y `onChange` → `onChange({ keeping })`. Copia el patrón de los selects de tienda y ubicación de ese mismo fichero.
En `FoodsPage.tsx`, junto a `{food.isStaple && <Badge>Básico</Badge>}`: badge «En su semana» si `weekly`, «No se congela» si `keeps`, nada si `freezes`.

### Task A4: Poner la conservación a los existentes (producción, con visto bueno)
Sin migración de datos (depende de la casa). Propuesta para «Casita», sacada el 22-11-2026 con una consulta de solo lectura y **pendiente del sí del usuario 1**:
- `weekly` (se estropea en menos de dos semanas): Canónigos, Lechuga, Rúcula, Espinacas, Albahaca, Hierbabuena, Perejil; Tomate, Tomate cherry, Pepino, Champiñones, Setas, Espárragos trigueros; Fresas, Frambuesas, Cerezas, Uvas, Higos, Melón, Sandía, Piña, Plátano, Melocotón, Nectarina, Paraguayo, Ciruela, Pera, Mango, Kiwi, Aguacate, Caqui, Persimón, Chirimoya; Queso burrata, Queso fresco desnatado, Queso cottage; Huevo, Claras de huevo; Gazpacho, Salmorejo, Zumo de naranja.
- `keeps` (no se congela, pero aguanta): Yogur alto en proteínas, Yogur griego ligero, Yogur griego natural, Yogur natural, Yogur natural 0 %, Kéfir, Queso fresco batido 0 %, Queso light de untar.
- El resto se queda en `freezes`.
Cuando usuario 1 la apruebe (o la ajuste) y la migración esté en producción: un `update public.foods … set keeping = …` por nombre, limitado a la casa «Casita», con `execute_sql`, y una consulta de comprobación después. No hagas nada en producción sin preguntar.

### Tests A
| Test | Expected |
|---|---|
| pgTAP: `save_food` nuevo con `keeping: 'weekly'` | la columna queda en `weekly` |
| pgTAP: `save_food` nuevo sin `keeping` | `freezes` |
| pgTAP: `save_food` de actualización sin la clave `keeping` | conserva el valor anterior |
| pgTAP: `save_food` de actualización con `keeping: 'keeps'` | pasa a `keeps` |
| `foods.test.ts`: `validateFoodDraft` | el payload lleva `keeping` |
| `foods.test.ts`: `foodToDraft(food)` | copia `keeping` |
| `FoodFormPage.test.tsx`: elegir «Se compra en su semana» y guardar | `saveFood` recibe `keeping: 'weekly'` |
| `FoodsPage.test.tsx` | badge «En su semana» / «No se congela» / ninguno |

### Hecho (A)
typecheck, lint, `npm test`, `npm run test:coverage`, `npm run db:test` y `npm run build` en verde; el campo visto en la preview a 390 px en claro y oscuro. **Despliegue**: `apply_migration` con el nombre `food_keeping` en producción **antes** de fusionar (el cliente nuevo pide `keeping` en `FOOD_COLUMNS`), comprobarlo con `list_migrations` y luego la A4.

---

# PARTE B — Lista de varias semanas y «Compra de la semana N»

**Objetivo**: alcance «Esta semana» o «Hasta el final de la dieta», necesidad repartida por semana, grupos «Compra de la semana N» para los `weekly` y la histéresis de la S5 por semana de compra. Sin migración.

### Files to Change
| File | Action |
|---|---|
| `src/lib/shoppingRange.ts` (+ `.test.ts`) | CREATE: alcance y fechas de la lista |
| `src/lib/shoppingNeeds.ts` (+ test) | UPDATE: `byWeek`, `firstDate` |
| `src/lib/shoppingList.ts` (+ test) | UPDATE: grupos por semana de compra |
| `src/lib/shoppingWeek.ts` (+ test) | UPDATE: carga por rango |
| `src/lib/plan.ts` (+ test) | UPDATE: `fetchPlanRange` |
| `src/lib/stock.ts` (+ test) | UPDATE: `fetchListPurchases` |
| `src/lib/stockView.ts` (+ test) | UPDATE: `availableByFood` con varias semanas |
| `src/lib/dates.ts` (+ test) | UPDATE: `formatDateRange` |
| `src/pages/shopping/ShoppingPage.tsx` (+ test) | UPDATE |
| `src/pages/shopping/ShoppingRow.tsx` | UPDATE (clave de fila) |
| `e2e/shopping.spec.ts` | UPDATE: un caso de 2 semanas |
| `.claude/rules/stock-y-compra.md` | UPDATE (notas de la fase) |

### Task B1: `src/lib/shoppingRange.ts` (puro)
```ts
export type ListScope = 'week' | 'diet'
export type ListRange = {
  // Lunes de cada semana de compra, ascendentes; el primero es la clave de la lista (list_week del grupo principal).
  mondays: string[]
  // Días que cubre la lista (de hoy o del lunes hasta `end`); [] si la semana ya pasó.
  dates: string[]
  end: string
  // Los dos alcances cubren días distintos: solo entonces se enseña el selector.
  canSpan: boolean
}
// Fin de la vuelta de rotación de la dieta vigente desde `monday` (decisión 1), sin pasar de la víspera de la siguiente dieta.
export function dietListEnd(diets: DietSummary[], monday: string, today: string): string
export function listRange(diets: DietSummary[], monday: string, today: string, scope: ListScope): ListRange
// Semana de rotación de la dieta vigente ese lunes (para el título «Compra de la semana N»); null sin dieta.
export function rotationWeekAt(diets: DietSummary[], monday: string): RotationWeek | null
```
- `dietListEnd`: `ref = max(monday, today)`; la dieta vigente es la de `dietTimeline(diets, ref)` con `status === 'current'` (o la última con `startsOn <= ref`); sin ninguna, `addDays(monday, 6)`. `w = rotationWeekOn(diet, ref)`, `end = addDays(monday, 7 * (diet.rotationWeeks - w + 1) - 1)`; si `endsOn` (víspera de la siguiente) es anterior, `end = endsOn`, sin bajar de `addDays(monday, 6)` (la semana de la lista se ve siempre entera, como hoy).
- `listRange`: `week` → `end = addDays(monday, 6)`; `diet` → `dietListEnd`. `dates` = de `max(monday, today)` a `end` (vacío si `today > end`). `mondays` = cada lunes desde `monday` hasta `mondayOf(end)`. `canSpan = dietListEnd(...) > addDays(monday, 6)`.
- `listDates` de `shoppingWeek.ts` pasa a ser `listRange(...,'week').dates` o se borra (ajusta sus tests).
- **GOTCHA**: con una dieta que empieza a mitad de la semana, `relevantDietIds` ya resuelve la anterior para los primeros días; aquí solo se calcula el fin.

### Task B2: `computeNeeds` por semana
En `shoppingNeeds.ts`:
- `FoodNeed` añade `firstDate: string | null` (primer día de la lista en que hace falta, también si es «a gusto»).
- `NeedsResult` añade `byWeek: Map<string, Map<string, FoodNeed>>` (lunes → alimento → necesidad de esa semana; mismas reglas, `firstDate` dentro de la semana).
- `Accumulator.add(foodId, grams, date, note?, scalable?)` y `markToTaste(foodId, date)` suman al total y al cubo `mondayOf(date)`. Hay que pasar `date` en todas las llamadas de `computeNeeds` (el `date` del bucle). Los fijos de una tanda se cuentan una vez, en la primera comida de la tanda dentro de la lista, y caen en su semana.
- No cambia nada más: el total sigue igual y los tests actuales tienen que pasar sin tocarlos, salvo por los campos nuevos (`toMatchObject` no falla; `toEqual` sí, ajústalos).

### Task B3: `buildShoppingList` con semanas de compra
En `shoppingList.ts`:
```ts
export type ShoppingRow = { /* lo de hoy */ listWeek: string /* semana de compra de la fila */ }
export type FreshWeek = { monday: string; week: RotationWeek | null; rows: ShoppingRow[]; checked: number }
export type ShoppingList = { stores; covered; hasMargin; peopleWithoutTarget; freshWeeks: FreshWeek[] }
export type ShoppingListInput = {
  needs: NeedsResult
  foods: Map<string, Food>
  stock: StockItem[]
  purchases: WeekPurchase[]   // ahora con listWeek (B5)
  mondays: string[]           // sustituye a `monday`; mondays[0] = clave de la lista
  weekOf?: (monday: string) => RotationWeek | null
}
export const rowKey = (row: Pick<ShoppingRow, 'listWeek' | 'foodId'>) => `${row.listWeek}|${row.foodId}`
```
Algoritmo:
1. `inStockOf = availableByFood(stock, new Set(mondays))` (B6).
2. Para cada `need` del total: si `food.keeping === 'weekly'` y `mondays.length > 1`, la necesidad del grupo principal es `needs.byWeek.get(mondays[0])?.get(foodId)` (o nada) y la de cada `mondays[k]` (k ≥ 1), `byWeek.get(mondays[k])?.get(foodId)`. Si no, el total va entero al principal.
3. Calcula la fila (extrae la lógica actual a `rowFor(need, food, inStock, bought, listWeek)`, que devuelve `{ row?, covered?, leftover }`). `bought` = compras de ese alimento con `listWeek` de esa semana de compra. `leftover = max(0, inStock - need.grams)` (lo que no se usa en este grupo) pasa como `inStock` al siguiente grupo (decisión 4).
4. `covered` solo sale del grupo principal (y de un alimento `weekly` sin nada en ningún grupo).
5. `hasMargin`: igual que hoy, contando todas las filas.
6. `freshWeeks`: solo las semanas con alguna fila, ordenadas por nombre, con `week = weekOf?.(monday) ?? null`.
- `splitBought` recibe también `freshWeeks` o se aplica aparte: las filas marcadas de los grupos de semana van a «Comprado».
- **GOTCHA**: `ShoppingRow.inStock` del grupo de la semana 2 es el sobrante, no el total en casa: la nota «Tienes X en casa» de esa fila tiene que decirlo bien. Usa el sobrante (es lo que queda para esa semana).

### Task B4: `fetchPlanRange`
En `plan.ts`: `fetchPlanRange(householdId, from, to)` = la consulta de `fetchPlanRecords` con `gte(from)`/`lte(to)`. `fetchPlanRecords(householdId, monday)` pasa a llamar a `fetchPlanRange(householdId, monday, addDays(monday, 6))` (misma firma: Plan y Hoy no cambian). `groupBatches` ya junta las comidas de una tanda que salen en la misma consulta.

### Task B5: Compras de varias semanas
En `stock.ts`: `WeekPurchase` añade `listWeek: string`, `location: StorageLocation` y `createdAt: string` (C los usa; añadirlos aquí evita tocar la consulta dos veces). `fetchListPurchases(householdId, mondays: string[])` = `fetchWeekPurchases` con `.in('list_week', mondays)` y `select('id, food_id, list_week, location, created_at, opened_on, stock_movements(kind, delta)')`. Quita `fetchWeekPurchases` si nadie más lo usa (`grep -rn fetchWeekPurchases src`).

### Task B6: `availableByFood`
`availableByFood(items, exceptListWeeks?: ReadonlySet<string>)`: no cuenta los envases cuyo `listWeek` esté en el conjunto. Actualiza sus llamadas (`grep -rn availableByFood src`); donde se pasaba un lunes, pasa `new Set([monday])`.

### Task B7: Carga
En `shoppingWeek.ts`:
```ts
export type ShoppingStatic = { monday: string; scope: ListScope; range: ListRange; data: DayData; views: Array<{ date: string; view: DayView }> }
export async function loadShoppingStatic(householdId: string, monday: string, today: string, scope: ListScope): Promise<Result<ShoppingStatic>>
export async function loadShoppingStock(householdId: string, mondays: string[]): Promise<Result<ShoppingStock>>
```
- Primer `Promise.all` como hoy, sin `fetchPlanRecords`. Con `diets.data`, `range = listRange(...)`; luego `fetchPlanRange(householdId, monday, range.end)` y los detalles de la unión de `relevantDietIds(diets, m)` para cada `m` de `range.mondays` (sin repetir ids), en un segundo `Promise.all`.
- `views = range.dates.map(...)` como hoy.

### Task B8: `ShoppingPage`
- URL: `?semana=` como hoy y `?alcance=dieta|semana`. Por defecto `dieta`; si `!range.canSpan`, el alcance efectivo es `week` y no se ve el selector. `goToWeek` conserva el alcance.
- Bajo la cabecera, si `statics.range.canSpan`: `<Segmented label="Alcance de la lista" options={[{value:'week',label:'Esta semana'},{value:'diet',label:'Hasta el final de la dieta'}]} …/>`.
- Subtítulo: `formatDateRange(monday, range.end)` · «ya descontado el stock». `formatDateRange(from, to)` en `dates.ts` con las mismas reglas que `formatWeekRange` (que pasa a ser `formatDateRange(monday, addDays(monday, 6))`).
- `ready` compara también el alcance; el stock se carga con `range.mondays` (si cambia el alcance, recarga los dos).
- **Todo el estado por fila pasa de `foodId` a `rowKey(row)`**: `busyFoods`, `rowErrors`, `optimistic`, `heldFoods`, `busyRef`, `focusAfterMove`, `data-pending-food` y `notice.foodId`. El mismo alimento puede estar en el grupo principal y en «Compra de la semana 2».
- `buy(row, …)`: `listWeek: row.listWeek` (no `monday`). `unbuy(row)`: deshace solo las compras con `foodId` y `listWeek` de la fila.
- Grupos: después de las tiendas, por cada `freshWeek` con filas pendientes, un `FoldSection` con `id="week-{monday}"`, icono `CalendarDays`, título `Compra de la semana ${week}` (sin semana de rotación: `Compra del ${formatDateRange(...)}`), `summary` `${formatDateRange(monday, addDays(monday, 6))} · faltan N`, y filas con `storeLabel={STORE_HEADING[row.store]}` (como en «Comprado»). Se puede plegar como las tiendas.
- «Llevas X de Y» y los mensajes «Ya está todo comprado» / «No falta nada» cuentan también las filas de las semanas.
- Texto «La semana del … ya pasó» sin cambios.

### Tests B
| Test | Input | Expected |
|---|---|---|
| `dietListEnd` | dieta R=2, semana 1 | domingo de la semana siguiente |
| `dietListEnd` | R=2, semana 2 | domingo de esta semana; `canSpan` false |
| `dietListEnd` | R=3, semana 1, la siguiente dieta empieza el miércoles de la semana 2 | martes de la semana 2 |
| `dietListEnd` | con `weekShifts` que pone la semana 2 este lunes | domingo de esta semana |
| `listRange` | hoy es jueves, `diet` R=2 | `dates` de jueves al domingo siguiente; `mondays` = [M1, M2] |
| `computeNeeds` | 2 semanas con canónigos los martes | `byWeek` M1 y M2 con la de cada semana; `firstDate` = primer martes |
| `computeNeeds` | tanda lunes de M1 a martes de M2 | fijos de tanda una sola vez, en M1 |
| `computeNeeds` | plato preparado para 2 comidas | sigue cubriendo solo esas comidas (no doble) |
| `buildShoppingList` | `weekly` con necesidad en M1 y M2 | fila principal con la de M1 y `freshWeeks[0]` con la de M2 |
| `buildShoppingList` | `weekly` con stock que cubre M1 y parte de M2 | sobrante a M2; pide solo lo que falta |
| `buildShoppingList` | `freezes` (pollo) y `keeps` (yogur) en las 2 semanas | una sola fila principal con el total y el margen |
| `buildShoppingList` | compra con `listWeek` M2 | marca solo la fila de la semana 2; no cuenta como stock |
| `buildShoppingList` | histéresis: compra M1 que cubre la real pero no el margen | fila marcada (como hoy) |
| `buildShoppingList` | `mondays` de una semana | igual que hoy (tests actuales verdes) |
| `availableByFood` | conjunto con dos semanas | excluye las dos |
| `ShoppingPage` | dieta de 2 semanas | selector visible, «Compra de la semana 2» con los `weekly` |
| `ShoppingPage` | marcar una fila de la semana 2 | `addStock` con `listWeek` = M2 |
| `ShoppingPage` | mismo alimento en principal y semana 2 | marcar uno no marca el otro |
| `ShoppingPage` | `?alcance=semana` | sin grupos de semana; lista de 7 días |
| `ShoppingPage` | dieta de 1 semana | sin selector |
| E2E (Playwright, móvil) | seed con dieta de 2 semanas | ver «Compra de la semana 2» y marcarla |

**Seed**: si «Casa Demo» no tiene una dieta de 2 semanas con un alimento `weekly`, amplía `supabase/seed.sql` (A ya marca uno).

### Hecho (B)
Validación completa (typecheck, lint, test, cobertura ≥ 80 %, build) y E2E del spec de la compra; pantalla vista en la preview a 390 px en claro y oscuro, en los dos alcances; `/impeccable critique` de «Compra». Notas nuevas en `.claude/rules/stock-y-compra.md` (alcance, fin de la vuelta, `list_week` = semana de compra, `byWeek`). Sin migración: se puede fusionar en cuanto A esté en producción.

---

# PARTE C — «Dónde guardar»

**Objetivo**: al terminar la compra, una pantalla con lo comprado hoy para esta lista y su ubicación propuesta; al confirmar, cada envase pasa a la ubicación elegida. Lleva una migración pequeña para que el traslado no impida desmarcar.

### Files to Change
| File | Action |
|---|---|
| `supabase/migrations/20261126130000_shopping_store.sql` | CREATE |
| `supabase/tests/stock_rls.test.sql` | UPDATE |
| `src/lib/stock.ts` (+ test) | UPDATE (`touched` sin `move`) |
| `src/lib/shoppingStore.ts` (+ `.test.ts`) | CREATE (puro) |
| `src/pages/shopping/StoreShoppingPage.tsx` (+ `.test.tsx`) | CREATE |
| `src/pages/shopping/ShoppingPage.tsx` (+ test) | UPDATE (botón) |
| `src/routes/paths.ts`, `src/routes/router.tsx` | UPDATE (`/compra/guardar`) |
| `e2e/shopping.spec.ts` | UPDATE |
| `.claude/rules/stock-y-compra.md` | UPDATE |

### Task C1: Migración
`create or replace function public.undo_purchase(hid uuid, item uuid)`: copia la de `20261111130000_stock.sql:179-196` y cambia la condición a `m.kind not in ('purchase', 'move')`. Comentario: «Fase 19: guardar la compra en su sitio (move) no impide desmarcarla». Repite el `revoke`/`grant` de `undo_purchase`.
- Comprueba con `grep -rn "function public.undo_purchase" supabase/migrations` que no haya una versión más nueva; si la hay, cópiala.
- pgTAP: compra → `move_stock` → `undo_purchase` funciona y borra el envase; compra → `set_stock_quantity` (`consume`) → `undo_purchase` sigue dando `stock_changed`.

### Task C2: `touched` en el cliente
En `fetchListPurchases`, `touched` = `opened_on !== null || movements.some(m => m.kind !== 'purchase' && m.kind !== 'move')`. Test.

### Task C3: `src/lib/shoppingStore.ts` (puro)
```ts
export type StoreLine = {
  itemId: string; foodId: string; name: string; grams: number
  current: StorageLocation; proposed: StorageLocation
  nextUse: string | null
  reason: 'soon' | 'later' | 'noFreeze' | 'default'
}
// Lo que hay que guardar: las compras de esta lista (todas sus semanas de compra), intactas y de hoy.
export function storeLines(input: {
  purchases: WeekPurchase[]; foods: Map<string, Food>
  needs: NeedsResult; today: string
}): StoreLine[]
export function proposeLocation(food: Food, nextUse: string | null, today: string): { location: StorageLocation; reason: StoreLine['reason'] }
export function storeMoves(lines: StoreLine[], chosen: Map<string, StorageLocation>): Array<{ itemId: string; to: StorageLocation }>
```
- «De hoy» = `todayISO(new Date(purchase.createdAt)) === today` (la fecha local de `createdAt`). Ordena por nombre (`Intl.Collator('es')`).
- `nextUse`: el `firstDate` de la necesidad del alimento **en su semana de compra** (`needs.byWeek.get(purchase.listWeek)?.get(foodId)?.firstDate`, o el del total para el grupo principal); si no hay, `null`.
- `proposeLocation` (decisión 5 del PRD):
  - `food.location === 'pantry'` → `pantry` (`default`)
  - `food.location === 'freezer'` → `freezer` (`default`)
  - `food.keeping !== 'freezes'` → `fridge` (`noFreeze`)
  - `nextUse !== null && nextUse <= addDays(today, 1)` → `fridge` (`soon`)
  - `nextUse !== null` (más adelante) → `freezer` (`later`)
  - `nextUse === null` → `food.location` (`default`)
  - Umbral como constante con nombre: `FRIDGE_DAYS = 1` (hoy y mañana).
- `storeMoves`: solo las líneas cuya elegida (o propuesta, si no se tocó) es distinta de `current`.

### Task C4: Pantalla `/compra/guardar`
- Ruta `ROUTES.storeShopping = '/compra/guardar'`, con los mismos `?semana=` y `?alcance=` que la lista (helper `storeShoppingPath(monday, scope)` en `paths.ts`). En `router.tsx`, hermana de `compra`.
- Carga `loadShoppingStatic` + `loadShoppingStock` (como la lista) y calcula `computeNeeds` → `storeLines`.
- `PageHeader` título «Dónde guardar», subtítulo «Lo que has comprado hoy», con el botón de volver de las demás subpantallas (mira `ReviewStockPage`).
- Cada línea es un recipiente (`rounded-card bg-card shadow-recipiente p-3`): nombre (Body 650), cantidad (`purchaseAmountText`, `tabular-nums`) y debajo `Segmented` Despensa / Nevera / Congelador (`LOCATION_LABEL`), con la propuesta preseleccionada. Línea de motivo en `text-muted-foreground` 12,5 px:
  - `soon`: «Se usa {formatDayRecent(nextUse, today)}: a la nevera»
  - `later`: «Se usa {formatDayInline(nextUse)}: al congelador»
  - `noFreeze`: «No se congela: a la nevera»
  - `default`: «Donde lo guardas siempre»
  - Si en `later` la persona elige nevera, no se avisa de nada.
- Si la opción elegida es `freezer` y el alimento no se congela, el segmento sigue disponible (es solo propuesta), sin aviso.
- Botón primario a todo el ancho «Guardar en su sitio» (o «Listo», si no hay traslados): aplica `storeMoves` **en serie** con `moveStock`; lo que falla se queda con su error en la línea (como el borrador de `ReviewStockPage`); si todo va bien, vuelve a la lista (`navigate(shoppingPath)`) con un aviso «Compra guardada».
- Vacío: `Card` «No hay nada que guardar» / «Marca lo que compres en la lista y vuelve aquí.» con enlace a la lista.
- Sin `useBlocker`: salir sin guardar no pierde nada (las compras ya están en el stock).

### Task C5: Botón en la lista
En `ShoppingPage`, al final de la lista (después de «Ya lo tienes en casa»), si hay líneas para guardar (`storeLines(...).length > 0`, con los datos que ya tiene la página): `<Button asChild variant="outline" className="w-full"><Link to={storeShoppingPath(monday, scope)}>Guardar la compra ({n})</Link></Button>`. Además, cuando pending llega a 0 («Ya está todo comprado»), la tarjeta lleva ese mismo enlace como acción.

### Tests C
| Test | Expected |
|---|---|
| `proposeLocation` pantry / freezer | su ubicación |
| `proposeLocation` fridge + `keeps` o `weekly`, nextUse dentro de 5 días | nevera (`noFreeze`) |
| `proposeLocation` fridge, nextUse hoy y mañana | nevera (`soon`) |
| `proposeLocation` fridge, nextUse pasado mañana | congelador (`later`) |
| `proposeLocation` fridge, sin próximo uso | nevera (`default`) |
| `storeLines` | solo compras de hoy e intactas, de todas las semanas de compra; las movidas sí cuentan |
| `storeLines` con compra de la semana 2 de canónigos | `nextUse` dentro de la semana 2 |
| `storeMoves` | solo las que cambian |
| `StoreShoppingPage`: cambiar una línea y guardar | `moveStock` con la elegida; vuelve a la lista |
| `StoreShoppingPage`: un fallo | la línea enseña el error y no se navega |
| `ShoppingPage` | el botón «Guardar la compra (N)» aparece solo con compras de hoy |
| pgTAP | ver C1 |
| E2E | marcar → «Guardar la compra» → cambiar una a congelador → «Stock» la enseña en el congelador → volver a la lista y desmarcarla funciona |

### Hecho (C)
Validación completa, `db:test` y E2E de la compra; pantalla nueva vista a 390 px en claro y oscuro y `/impeccable critique`; notas en `.claude/rules/stock-y-compra.md`. **Despliegue**: `apply_migration` con el nombre `shopping_store` en producción **antes** de fusionar. Si se fusiona sin ella, el cliente no rompe, pero desmarcar algo ya guardado daría «ya se ha tocado».

**Cierre de la fase (en el PR de C)**: en el PRD, la fila 19 pasa a `complete` con el enlace a `plans/completed/lista-toda-la-dieta.plan.md` (mueve este fichero); en el apartado de la fase, anota las decisiones 1 y 2. Es la última fase de la ola A: propón el cierre de ola (critique, polish y audit de «Stock › repasar» y de «Compra»).

---

## NOT Building
- «Hasta una fecha» elegida a mano (el PRD lo deja entre paréntesis): solo los dos alcances. Si hace falta, `listRange` ya acepta un `end`.
- Control de caducidades, ni avisos de «se te va a estropear».
- La propuesta de «Conservación» al importar (la hace la 21, que ya toca el prompt).
- «Dónde guardar» tras importar el ticket de Mercadona (se puede abrir igualmente desde la lista: sus compras llevan `list_week` y son de hoy).
- Guardar la propuesta de ubicación ni el estado «ya guardado».
- Cambiar `list_week` de tipo o añadir columnas de inicio y fin (decisión 2).

## Validation Commands
```bash
npm run typecheck
npm run lint
npm test
npm run test:coverage   # ≥ 80 %
npm run db:reset && npm run db:test   # A y C
npm run db:types        # A
npm run build
npx playwright test e2e/shopping.spec.ts   # B y C
```
Preview: `npm run dev` con Supabase local (`npm run db:start`), usuario `dani@demo.test` / la contraseña del seed, `/compra` y `/compra/guardar` a 390 px en claro y oscuro.

## Acceptance Criteria
- [ ] En una dieta de 2 semanas, una sola lista coincide con lo que se compraría a mano.
- [ ] Lo `weekly` de la semana 2 salen en «Compra de la semana 2» y marcarlos deja las dos semanas cubiertas.
- [ ] La histéresis de la S5 se mantiene por semana de compra.
- [ ] «Dónde guardar» propone nevera, congelador o despensa y mueve los envases; desmarcar sigue funcionando después.
- [ ] Validación, `db:test` y E2E en verde; critique de diseño hecha.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Estado de `ShoppingPage` por `foodId` → choques entre grupos | Alta | Media | B8: todo por `rowKey`; test con el mismo alimento en dos grupos |
| Doble conteo de preparados o tandas al repartir por semana | Media | Alta | Decisión 3 (una sola pasada); tests de tanda que cruza semanas y de plato preparado |
| Migración sin aplicar al fusionar A | Media | Alta (`FOOD_COLUMNS` pide `keeping`: la app no carga alimentos) | `apply_migration food_keeping` antes de fusionar A; `list_migrations` |
| Timestamps de migración: otra fase en paralelo (20) puede crear `20261126…` | Media | Baja | A = `20261126120000`, C = `20261126130000`; si chocan con `master` al rebasar, renombrar con una fecha posterior **antes** de aplicarlas en producción |
| Ficheros compartidos con otras fases: `shoppingNeeds.ts`/`shoppingList.ts` (21, 24, 25), `foods.ts`/`FoodFields.tsx` (21, 24), `router.tsx`/`paths.ts`, `src/types/database.ts`, `supabase/seed.sql` | Alta | Media | Partes en serie; rebasar sobre `master` antes de cada PR; regenerar tipos con `db:types` tras rebasar, nunca fusionarlos a mano |
| Base local compartida entre worktrees (`db:reset`, E2E en el puerto 4173) | Media | Media | Una sola parte a la vez; parar el `vite preview` que quede antes del E2E |
| `inStock` del grupo de la semana 2 confunde («Tienes X en casa») | Media | Baja | Usar el sobrante (B3, GOTCHA) y probarlo |
| «Final de la dieta» = final de la vuelta podría no ser lo que espera usuario 1 | Baja | Media | Decisión 1 explícita; confirmar en el PR de B con capturas |

## Notes
- Paralelismo: ninguno dentro de la fase (B usa `keeping` de A; C usa `firstDate`/`byWeek` y `WeekPurchase.location/createdAt` de B).
- Confianza para hacer cada parte de una pasada: A 9/10, B 7/10 (refactor de estado de `ShoppingPage`), C 8/10.
