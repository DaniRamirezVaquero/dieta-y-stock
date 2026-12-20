# Plan: Lista de la compra (fase 7b — lista = plan − stock, por tienda, con «comprado» → entrada)

## Summary
Segunda mitad de la fase 7 del PRD, que se partió el 11-11-2026. La pestaña **Compra** (hoy un marcador de posición) pasa a ser real. La lista **no se guarda**: se deriva del plan de la semana (las mismas cantidades que «Hoy», día a día, con `buildDayView`) menos el stock de la fase 7a. Se agrupa por tienda y se redondea hacia arriba al **formato de compra** de cada alimento. Al marcar «comprado», la app hace un `add_stock` con `kind 'purchase'` y la semana de la lista (`list_week`), y por eso la fila sigue marcada aunque se recargue. **No hay migración**: la 7a ya creó todo lo necesario en la base de datos.

## User Story
Como miembro de la casa (usuario 1 o su pareja), quiero que la app me diga qué comprar esta semana en cada tienda, ya descontado lo que hay en casa, y que al marcarlo como comprado entre en el stock con su sitio, para no revisar despensa y nevera a mano ni comprar de más o de menos.

## Problem → Solution
Con la 7a hay stock pero no lista → funciones puras calculan las necesidades de la semana (principales de cada persona, fijos por ración o por tanda, batido y platos preparados que cubren comidas), restan el stock y lo ya comprado y redondean al formato de compra; la pantalla Compra las muestra por tienda con un check de un toque.

## Metadata
- **Complexity**: Medium-Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 7b — Lista de la compra (depende de **7a fusionada**)
- **Estimated Files**: ~14 (≈10 nuevos con tests, ≈4 modificados)
- **Requisito**: la rama de la 7a fusionada en `master`. Este plan usa lo que ella crea: `src/lib/stock.ts` (`StockItem`, `fetchStock`, `addStock`, `undoPurchase`), `src/lib/stockView.ts`, `src/lib/dayView.ts` (`buildDayView`, `DayView`), `FixedLine.dishId/isStaple`, `Food.purchaseStepG/purchaseUnitId`, `DayData.stock` y la clave de error `stock_changed`.

---

## Decisiones de diseño (propuestas en el plan; confirmar con el usuario antes de implementar)

1. **Formato de compra efectivo.** Manda el del alimento (`purchase_unit_id` o `purchase_step_g`, de la 7a). Si no tiene, se usa un valor por tienda: carnicería 100 g; frutería, la unidad de ración si la hay o 100 g; Mercadona y Otra, la unidad de ración si la hay o 10 g.
2. **La lista no se guarda.** Se calcula cada vez: `necesidad (plan) − stock en casa − lo ya comprado para esta lista`. Una fila está **marcada** si lo comprado para esta semana cubre la necesidad neta. Si el plan cambia y hace falta más, la fila vuelve a salir sin marcar con «Ya has comprado 300 g». Desmarcar = `undo_purchase`, que borra la compra solo si nadie la ha tocado después.
3. **Días que cubre la lista**: la semana elegida (de lunes a domingo, con la misma navegación que Plan y `?semana=`), empezando **hoy** si es la semana en curso, porque lo de los días pasados ya se comió o se compró. Una semana pasada muestra «Esta semana ya ha pasado».
4. **Qué entra en la necesidad**, comida a comida y solo para quien no come fuera:
   - Principales: los gramos de `DayPortions` de cada persona (los mismos que ve «Hoy», ya redondeados). Batido: su dosis el día que toca.
   - Fijos (`fixedLines`): los de por ración, multiplicados por los comensales presentes; los de por tanda, una vez por comida, o **una vez por tanda** si la comida está en una tanda de ese plato.
   - No entran: los básicos de despensa (`isStaple`), las comidas libres y lo marcado «fuera».
   - «A gusto» (sin cantidad): sale con la cantidad «a gusto» solo si no hay nada de ese alimento en casa.
   - Una persona sin perfil o sin medida no tiene principales. La lista avisa: «Ana no tiene medidas: sus raciones principales no están en la lista».
5. **Platos preparados que cubren comidas.** Las raciones de un plato en stock cubren, por orden, las primeras comidas de la lista que llevan ese plato y en las que alcanzan para **todos** los comensales. De esas comidas no se compran los ingredientes de ese plato. No se cubren comidas a medias.

---

## UX Design

Lectura obligatoria antes de tocar UI: `DESIGN.md` (check de la lista de 22 px con radio de 7 px que tacha el texto; filas de al menos 48 px; «Calabaza Rule»; cifras tabulares) y `PRODUCT.md` (tuteo breve; principio «El stock se mantiene casi solo»: comprar en 1–2 toques). Referencia visual aprobada: `.claude/PRPs/design/propuestas-estilo.html`, pantalla «Lista de la compra» (líneas 409–440).

Componentes existentes: `PageHeader` (con `action`), `Segmented` (`showLabel inPanel` dentro del editor de la fila), `Card`, `Badge`, `Button`, `ChoiceInput`, `NativeSelect`, `Field`, `Loading`, `PlanLoadError`. Iconos Lucide con `strokeWidth={1.9}`: `ChevronLeft`/`ChevronRight`, `SlidersHorizontal`, `TriangleAlert`. Tokens: `rounded-card/inner/control/check`, `shadow-recipiente`, `text-display/section/body/label/quantity`, `tabular-nums`, `text-destructive` + `role="alert"`.

### Before
```
Compra
┌──────────────────────────────┐
│ Aquí tendrás la lista de lo  │
│ que falta en casa.           │
└──────────────────────────────┘
```

### After
```
Compra (/compra?semana=2026-11-09)
┌──────────────────────────────────┐
│ Compra                   [‹] [›] │
│ 9–15 nov · ya descontado el stock│
│ Frutería                  1 de 3 │
│ ☑ ~~Calabacín~~            2 ud  │
│ ☐ Zanahoria              500 g ⚙ │
│ ☐ Plátano                  6 ud ⚙│
│   Tienes 1 ud en casa            │
│ Carnicería                0 de 2 │
│ ☐ Pechuga de pollo       1,2 kg ⚙│
│   Incluye la tanda del martes    │
│ Otra / online             0 de 1 │
│ ☐ Proteína whey         1 bote ⚙ │
│   Para el batido                 │
│ ▸ Ya lo tienes en casa (7)       │
└──────────────────────────────────┘
⚙ = «Cambiar cantidad o sitio»: se despliega en la fila con
    [cantidad][unidad] + Dónde (segmentado) + [Comprado]
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Pestaña Compra | Marcador | Lista por tienda (Frutería, Carnicería, Mercadona, Otra / online) con «X de Y» por tienda, semana navegable y desplegable «Ya lo tienes en casa (n)» | Toda la fila (≥ 48 px) es la casilla; la cantidad no se tacha |
| Check de la lista | — | Un toque compra con la cantidad propuesta y el sitio del alimento; desmarcar lo deshace | Si falla, error en la fila con `role="alert"` y la casilla vuelve a su estado |
| ⚙ de la fila | — | Despliega cantidad + unidad + sitio + «Comprado» | Botón de icono de 44 px con `aria-label="Cambiar cantidad o sitio de <alimento>"` y `aria-expanded` |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | all | Check de la lista, avisos, tokens |
| P0 | `PRODUCT.md` | all | Voz y principio de 1–2 toques |
| P0 | `CLAUDE.md` | all | Comandos, notas de stock que añadió la 7a |
| P0 | `.claude/PRPs/plans/completed/stock.plan.md` | Decisiones, Tasks 1, 7, 9 | Qué hacen `add_stock`, `undo_purchase` y `stock_levels`, y la forma de `StockItem` |
| P0 | `src/lib/dayView.ts`, `src/lib/dayPortions.ts` | all / 1–145 | `buildDayView`, `DayView.people[].portions`, `fixedLines` con `dishId`/`isStaple` |
| P0 | `src/lib/stock.ts`, `src/lib/stockView.ts` | all | Capa de datos y textos de la 7a |
| P1 | `src/lib/planWeek.ts`, `src/lib/planResolve.ts` | all | `loadPlanWeek`, `relevantDietIds`, `CookingBatch` |
| P1 | `src/lib/today.ts` | all | `fetchDayData`, `DayData` (modelo para la carga de la semana) |
| P1 | `src/pages/plan/PlanPage.tsx` | 1–140 | Navegación de semana (`mondayFromParam`, ‹ ›, «Esta semana») y carga con `ignore` |
| P1 | `src/lib/portionRounding.ts` | all | Estilo de redondeo puro con constantes |
| P1 | `src/components/ChoiceInput.tsx`, `CheckboxRow.tsx` | all | Casilla de la lista |
| P2 | `src/test/dayFixtures.ts`, `src/test/dayData.ts`, `src/lib/planTestKit.ts` | all | Fixtures |
| P2 | `src/pages/plan/PlanPage.test.tsx` | 1–90 | Mocks de página |
| P2 | `e2e/helpers.ts`, `e2e/stock.spec.ts` | all | Helpers de E2E de la 7a |
| P2 | `.claude/PRPs/design/propuestas-estilo.html` | 409–440 | Mockup de Compra |

## External Documentation

No hace falta investigación externa: solo usa patrones internos y lo que creó la 7a.

---

## Patterns to Mirror

### NAMING_CONVENTION
// SOURCE: src/lib/plan.ts:8-19, src/lib/planBatches.ts:6-21
```ts
const GONE_MESSAGE = 'Ya no existe. Vuelve al plan y recarga.'
const DAYS_PER_WEEK = 7
type ChoiceRow = { plan_date: string; meal: MealType; option_id: string }   // filas snake_case
export type CookingBatch = { id: string; dishId: string; cookOn: string; meals: BatchMeal[] } // dominio camelCase
export const MAX_COOK_DAYS_AHEAD = 2   // constantes con nombre, nada de números mágicos
```
Archivos: `src/lib/<dominio>.ts` (datos) + `src/lib/<dominio><Algo>.ts` (puro), páginas en `src/pages/<área>/<Nombre>Page.tsx`, comentarios en español, breves, encima de la función explicando el porqué.

### ERROR_HANDLING
// SOURCE: src/lib/plan.ts:70-77, src/lib/result.ts, src/lib/catalogErrors.ts:7-31
```ts
export async function savePlan(householdId: string, changes: ChoiceChange[], dropped: BatchMeal[]): Promise<Result<null>> {
  const { error } = await supabase.rpc('save_plan', { hid: householdId, choices: ..., dropped_batch_meals: ... })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}
// KNOWN_ERRORS: ['invalid_batch', 'Esa tanda no encaja: ...'] — la RPC lanza `raise exception 'invalid_batch'`
```
Nunca se lanza al llamador: todo devuelve `Result<T>`. Las pantallas muestran `error.message` con `role="alert"`.

### LOGGING_PATTERN
El cliente no registra nada (sin `console.log`; regla del proyecto). Los errores se devuelven como `Result` y se muestran en la UI. En SQL, `raise exception '<clave>'` con claves cortas que traduce `catalogErrorMessage`.

### REPOSITORY_PATTERN (tabla + RLS + RPC)
// SOURCE: supabase/migrations/20261102170000_meal_plan.sql:28-44, 76-86, 140-146, 226-251
```sql
create table public.cooking_batches (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  dish_id uuid not null,
  ...
  constraint cooking_batches_household_id_key unique (household_id, id),
  constraint cooking_batches_dish_fkey foreign key (household_id, dish_id) references public.dishes (household_id, id)
);
create policy "Miembros ven las tandas" on public.cooking_batches
  for select to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.cooking_batches from anon, authenticated;
grant select, delete on public.cooking_batches to authenticated;

create function public.create_cooking_batch(hid uuid, dish uuid, cook_on date, meals jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then raise exception 'not_member'; end if;
  ...
end; $$;
revoke execute on function public.create_cooking_batch(uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.create_cooking_batch(uuid, uuid, date, jsonb) to authenticated;
```

### SERVICE_PATTERN (lógica pura + carga)
// SOURCE: src/lib/planWeek.ts:89-127 (carga en paralelo y `failure(LOAD_FAILED)`), src/pages/today/useDayPortions.ts:58-86 (vista pura del día)
```ts
const [summaries, records, members, dishes] = await Promise.all([fetchDiets(hid), fetchPlanRecords(hid, monday), fetchMembers(hid), fetchDishes(hid)])
if (summaries.error || records.error || members.error || dishes.error) return failure(LOAD_FAILED)
const loaded = await Promise.all(relevantDietIds(summaries.data, monday).map((id) => fetchDiet(id)))
```
La lógica (cálculo de la lista, agrupación del stock, avisos) vive en funciones puras sin `supabase`; las páginas solo orquestan (regla de `CLAUDE.md` para la importación, seguida en fases 5 y 6).

### TEST_STRUCTURE
// SOURCE: src/lib/plan.test.ts:1-25 (mock de supabase con cadena), src/pages/plan/PlanPage.test.tsx:11-75 (mocks hoisted, router en memoria, fecha fija)
```ts
const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))
...
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 2, 12))
})
```
pgTAP: `begin; select plan(n); ... pg_temp.login(uid) ... select * from finish(); rollback;` con casa A (admin + pareja) y casa C (intruso).

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `src/lib/stock.ts` (+ test) | UPDATE | `WeekPurchase`, `fetchWeekPurchases` |
| `src/lib/stockView.ts` (+ test) | UPDATE | `availableByFood`, `preparedByDish` |
| `src/lib/purchaseRounding.ts` (+ test) | CREATE | Formato de compra efectivo y redondeo hacia arriba |
| `src/lib/shoppingNeeds.ts` (+ test) | CREATE | Necesidad por alimento en los días de la lista |
| `src/lib/shoppingList.ts` (+ test) | CREATE | Necesidad − stock − comprado → filas por tienda |
| `src/lib/shoppingWeek.ts` (+ test) | CREATE | Carga de la semana para la lista |
| `src/pages/shopping/ShoppingPage.tsx` (+ test) | CREATE | Pestaña Compra |
| `src/pages/shopping/ShoppingRow.tsx` | CREATE | Fila con check y editor desplegable |
| `src/routes/router.tsx` | UPDATE | `/compra` → `ShoppingPage` |
| `supabase/seed.sql` | UPDATE | Compra de esta semana y más formatos de compra |
| `e2e/shopping.spec.ts` | CREATE | Marcar, recargar, desmarcar, ⚙, plato preparado |
| `CLAUDE.md` | UPDATE | Nota de la lista derivada |

## NOT Building

- Migraciones: la 7a ya creó `add_stock` (`purchase` + `list_week`), `undo_purchase` y los formatos de compra.
- Importar el ticket de Mercadona (fase 8). El botón de la cabecera del mockup («Importar ticket») no se añade aún.
- Productos sueltos fuera del plan («apúntame lejía»), precios, presupuesto y comparación de tiendas.
- Tienda distinta por compra (se usa siempre `foods.default_store`).
- Cubrir comidas a medias con un plato preparado.
- Descontar lo que se come (fase 9).

---

## Step-by-Step Tasks

### Task 1: Compras de la semana y disponibilidad (`src/lib/stock.ts`, `src/lib/stockView.ts`)
- **ACTION**: ampliar los módulos de la 7a.
- **IMPLEMENT**:
  - En `stock.ts`: `export type WeekPurchase = { itemId: string; foodId: string; grams: number }` y `fetchWeekPurchases(hid, monday)`: `from('stock_items').select('id, food_id, stock_movements(kind, delta)').eq('household_id', hid).eq('list_week', monday)` → por envase, `grams` = suma de sus movimientos `purchase` (la compra original, aunque luego se consuma). Error → `failure(LOAD_FAILED)`.
  - En `stockView.ts`: `availableByFood(items, exceptListWeek?: string)` → `Map<foodId, gramos>` sin los envases con `listWeek === exceptListWeek`; `preparedByDish(items)` → `Map<dishId, raciones>`.
- **MIRROR**: las funciones de `stock.ts` y `stockView.ts` de la 7a.
- **GOTCHA**: el embed `stock_movements(...)` funciona por la FK compuesta `stock_movements_item_fkey`; si PostgREST se queja de ambigüedad, usar `stock_movements!stock_movements_item_fkey(kind, delta)`.
- **VALIDATE**: tests en `stock.test.ts` (suma de compras; envase con `purchase` + `move`) y `stockView.test.ts` (excluye la semana, suma lotes, raciones por plato).

### Task 2: Redondeo de compra `src/lib/purchaseRounding.ts`
- **ACTION**: funciones puras:
  ```ts
  // Múltiplo de compra si el alimento no tiene formato propio.
  export const DEFAULT_PURCHASE_STEP_G: Record<StoreKind, number> = { butcher: 100, greengrocer: 100, mercadona: 10, other: 10 }
  export type PurchaseFormat = { kind: 'unit'; grams: number; name: string } | { kind: 'step'; stepG: number }
  export function purchaseFormat(food: Food): PurchaseFormat
  export type PurchaseAmount = { grams: number; units: number | null; unitName: string | null }
  export function roundPurchase(grams: number, food: Food): PurchaseAmount
  export function purchaseAmountText(amount: PurchaseAmount): string   // «2 latas», «500 g», «1,2 kg»
  ```
  `purchaseFormat`: unidad de compra → `unit`; si no, `purchaseStepG` → `step`; si no, frutería/Mercadona/Otra con unidad de ración → `unit` de ración; si no, `step` con el valor por tienda. `roundPurchase`: `unit` → `units = ceil(grams / unit.grams - EPSILON)`, `grams = units × unit.grams`; `step` → `ceil(grams / step - EPSILON) × step`; `grams <= 0` → `{ grams: 0, units: 0|null }`. `EPSILON = 1e-6` contra el ruido de coma flotante. Texto: unidades con `pluralizeUnit`; gramos con `formatNumber`, y desde `KG_THRESHOLD_G = 1000` en kg con un decimal («1,2 kg»).
- **MIRROR**: `src/lib/portionRounding.ts` (constantes por categoría, función pura).
- **VALIDATE**: tests: 450 g de pollo en carnicería → 500 g; 101 g → 200 g; 3 latas de 52 g para 120 g; 0 g → nada; fruta con ración «ud» → unidades; unidad de compra manda sobre la de ración; 300,0000001 con paso 100 → 400 no (EPSILON); textos «1,2 kg», «1 lata», «2 latas».

### Task 3: Necesidades `src/lib/shoppingNeeds.ts`
- **ACTION**: función pura:
  ```ts
  export type NeedNote = 'batch' | 'shake'
  export type FoodNeed = { foodId: string; grams: number; toTaste: boolean; notes: NeedNote[] }
  export type NeedsResult = { needs: Map<string, FoodNeed>; coveredMeals: Array<{ date: string; meal: MealType; dishId: string }>; peopleWithoutTarget: string[] }
  export function computeNeeds(input: {
    days: Array<{ date: string; view: DayView }>
    batches: CookingBatch[]
    prepared: Map<string, number>   // raciones por plato (preparedByDish)
  }): NeedsResult
  ```
  Algoritmo, días en orden y comidas en el orden del menú:
  1. Saltar comidas libres o sin opción. `present` = personas de `view.people` sin la comida en `awayMeals`; si 0, saltar.
  2. Platos de la opción. Para cada `dishId` con `prepared.get(dishId) >= present.length`: la comida queda **cubierta** para ese plato, restar `present.length` a sus raciones y apuntarla en `coveredMeals`. `coveredIngredientIds` = ids de ingredientes de los platos cubiertos (`view.catalog.dishes`).
  3. Principales: por persona presente con `portions`, sumar `mains` (de `portions.meals[meal]`) cuyo `ingredientId` no esté cubierto. Batido: si `portions.shake?.meal === meal`, sumar sus gramos con nota `shake`. Personas presentes con `portions === null` → su nombre a `peopleWithoutTarget` (sin repetir).
  4. Fijos `fixedLines(entry, view.catalog)`: saltar `isStaple` y los de platos cubiertos (`line.dishId`). `grams === null` → `toTaste = true` (sin sumar). `basis === 'batch'`: si la comida está en una tanda (`batches` con esa fecha y comida) **cuyo plato es `line.dishId`**, sumar solo la primera vez que se vea `batchId|foodId` (nota `batch`); si no, una vez por comida. Por ración: `grams × present.length`.
  5. Las principales de comidas en tanda llevan nota `batch`.
- **MIRROR**: SERVICE_PATTERN; nada de `supabase`.
- **GOTCHA**: `present.length` incluye a quien no tiene medidas (también come lo fijo). Los alimentos sueltos con `amount` sí cuentan aunque `counts` sea falso (`counts` es para kcal, no para la compra).
- **VALIDATE**: tests con `dayData()`/`dayFixtures` y `buildDayView`: suma de principales de dos personas; «fuera» quita su parte y multiplica lo fijo por 1; periférico por tanda una sola vez en una tanda de 3 comidas y una vez por comida sin tanda; básico excluido; «a gusto»; batido con nota; plato preparado con 4 raciones cubre las dos primeras comidas de 2 comensales y no la tercera; 3 raciones no cubren una comida de 2 después de cubrir otra; persona sin medida aparece en `peopleWithoutTarget`.

### Task 4: Lista `src/lib/shoppingList.ts`
- **ACTION**: función pura:
  ```ts
  export const STORE_ORDER: StoreKind[] = ['greengrocer', 'butcher', 'mercadona', 'other']
  export type ShoppingRow = {
    foodId: string
    name: string
    store: StoreKind
    toBuy: PurchaseAmount | null   // null = «a gusto» sin cantidad
    bought: number                 // gramos comprados para esta lista
    inStock: number                // gramos en casa (sin lo comprado para esta lista)
    checked: boolean
    notes: NeedNote[]
  }
  export type ShoppingList = {
    stores: Array<{ store: StoreKind; rows: ShoppingRow[]; checked: number }>
    covered: Array<{ foodId: string; name: string; inStock: number }>
    peopleWithoutTarget: string[]
  }
  export function buildShoppingList(input: { needs: NeedsResult; foods: Map<string, Food>; stock: StockItem[]; purchases: WeekPurchase[]; monday: string }): ShoppingList
  ```
  Por alimento con necesidad (los que ya no están en el catálogo se ignoran): `inStock = availableByFood(stock, monday)`; `bought` = suma de `purchases` del alimento; `net = max(0, grams − inStock)`; `remaining = max(0, net − bought)`.
  - `remaining > 0` → fila sin marcar, `toBuy = roundPurchase(remaining, food)`.
  - `remaining === 0 && bought > 0` → fila marcada (`toBuy = roundPurchase(bought)` para mostrar lo comprado).
  - `net === 0 && bought === 0` → a `covered` (salvo `grams === 0 && toTaste`, que va a la lista con `toBuy = null` solo si `inStock === 0`).
  Filas por tienda en `STORE_ORDER`, ordenadas por nombre (`localeCompare('es')`); tiendas sin filas no salen.
- **VALIDATE**: tests: necesidad 450 − stock 200 → compra 300 → 300 g (carnicería, paso 100); lo comprado esta semana no cuenta como stock; compra parcial (200 de 300) deja la fila sin marcar con 100 → 100 g; compra completa marca la fila; stock de otra semana sí descuenta; «a gusto» con stock → `covered`, sin stock → fila sin cantidad; recuento «checked» por tienda; orden de tiendas.

### Task 5: Carga de la lista `src/lib/shoppingWeek.ts`
- **ACTION**:
  ```ts
  export type ShoppingStatic = { monday: string; dates: string[]; data: DayData; views: Array<{ date: string; view: DayView }> }
  export function listDates(monday: string, today: string): string[]   // de max(lunes, hoy) al domingo; [] si la semana ya pasó
  export async function loadShoppingStatic(hid: string, monday: string, today: string): Promise<Result<ShoppingStatic>>
  export async function loadShoppingStock(hid: string, monday: string): Promise<Result<{ stock: StockItem[]; purchases: WeekPurchase[] }>>
  ```
  `loadShoppingStatic` carga en paralelo `fetchMembers`, `fetchProfiles`, `fetchMeasurements`, `fetchDiets`, `fetchFoods`, `fetchDishes`, `fetchPlanRecords(hid, monday)`; luego `fetchDiet` de `relevantDietIds(diets, monday)`; arma un `DayData` (con `stock: []`, que la lista no usa) y `views = dates.map((date) => ({ date, view: buildDayView(data, date) }))`. Cualquier fallo → `failure(LOAD_FAILED)`.
- **MIRROR**: `loadPlanWeek` (`src/lib/planWeek.ts:89-127`) y `fetchDayData`.
- **GOTCHA**: `relevantDietIds` cubre todas las dietas que sirven alguna comida de lunes a domingo, así `buildDayView` encuentra el detalle de cada día. Envolver `buildDayView` en `try/catch` → `failure(LOAD_FAILED)` como hace `loadDay`.
- **VALIDATE**: tests con mocks de los `fetch*`: fechas de la semana en curso desde hoy, semana futura completa, semana pasada vacía, fallo de una carga → error.

### Task 6: Rutas de Compra
- **ACTION**: en `src/routes/router.tsx`, sustituir el `PlaceholderPage` de `compra` por `ShoppingPage` (la ruta `ROUTES.shopping = '/compra'` ya existe en `paths.ts`).
- **VALIDATE**: `App.test.tsx` y `BottomNav.test.tsx` en verde; `/compra` ya no muestra el marcador.

### Task 7: Pantalla Compra (`src/pages/shopping/ShoppingPage.tsx`, `ShoppingRow.tsx`)
- **ACTION**: semana con `?semana=` igual que `PlanPage` (`mondayFromParam`, ‹ ›, «Esta semana»). Carga `loadShoppingStatic` y `loadShoppingStock`; calcula `computeNeeds` (con `preparedByDish(stock)` y `data.plan.batches`) y `buildShoppingList` con `useMemo`. Cabecera «Compra», subtítulo `formatWeekRange(monday)` + «ya descontado el stock». Avisos: semana pasada → `Card` «Esta semana ya ha pasado.»; sin dieta → «No hay dieta para esta semana» + enlace a importar (como el plan); `peopleWithoutTarget` → Aviso calabaza «Ana no tiene medidas: sus raciones principales no están en la lista» con enlace a su perfil; lista vacía → «No falta nada: lo tienes todo en casa.». Por tienda: `section` con `h2 text-section` (`STORE_LABEL`, «Otra / online» para `other`) y «X de Y» (`text-label tabular-nums text-muted-foreground`). `ShoppingRow`:
  - `label` de toda la fila (`min-h-12`) con `ChoiceInput type="checkbox"` (22 px, radio 7 px; marcada → texto `line-through text-muted-foreground`), nombre, nota (`text-label font-normal`: «Incluye la tanda del martes» si `batch`, «Para el batido» si `shake`, «Tienes 200 g en casa» si `inStock > 0`, «Ya has comprado 300 g» si `bought > 0` y sin marcar) y cantidad (`purchaseAmountText`, «a gusto» si `toBuy === null`).
  - Marcar → `addStock(hid, { kind: 'purchase', foodId, quantity: toBuy.grams || un formato de compra si es «a gusto», location: food.location, listWeek: monday })`. Desmarcar → `undoPurchase` de cada envase comprado esta semana para ese alimento. Tras el éxito, `loadShoppingStock` y recálculo; mientras, la fila está ocupada (`aria-busy`, casilla deshabilitada). Error → mensaje en la fila con `role="alert"`.
  - Botón de icono 44 px `SlidersHorizontal` (`aria-label="Cambiar cantidad o sitio de <nombre>"`, `aria-expanded`) que despliega dentro de la fila: cantidad + unidad (como en Añadir, precargada con `toBuy`), «Dónde» (`Segmented showLabel inPanel`) y botón «Comprado».
  - Desplegable nativo `<details>` «Ya lo tienes en casa (n)» con los `covered` y su cantidad en casa.
- **MIRROR**: `PlanPage` (cabecera, semana, carga con `ignore`, `PlanLoadError`), `CheckboxRow`/`ChoiceInput`, `DESIGN.md` § Inputs (check de la lista).
- **GOTCHA**: recalcular solo con el stock nuevo (no volver a cargar dietas) para que marcar sea rápido; dos toques rápidos en filas distintas no deben pisarse (estado de «ocupado» por `foodId`, no global).
- **VALIDATE**: `ShoppingPage.test.tsx` (mock de `@/lib/shoppingWeek` y `@/lib/stock`): tiendas y recuento, marcar llama a `addStock` con la semana, desmarcar llama a `undoPurchase`, error en la fila, editor desplegado compra con otra cantidad y sitio, semana pasada, persona sin medidas, «Ya lo tienes en casa».

### Task 8: Seed de demo para la lista (`supabase/seed.sql`)
- **ACTION**: añadir al bloque de stock de la 7a (mismo `do $$`, con los claims del usuario 1) una compra de esta semana: `public.add_stock(hid, jsonb_build_object('food_id', <pechuga>, 'quantity', 300, 'location', 'fridge', 'kind', 'purchase', 'list_week', monday))`, y formato de compra en 2–3 alimentos de Mercadona que salgan en la dieta de demo (p. ej. yogur por «ud», copos de avena con paso de 500 g).
- **GOTCHA**: solo alimentos que existan en `load_starter_catalog`; el seed solo corre en local.
- **VALIDATE**: `npm run db:reset`; con `dani@demo.test`, Compra muestra la pechuga marcada y el resto por tiendas.

### Task 9: E2E `e2e/shopping.spec.ts`
- **ACTION**: con los helpers de `e2e/helpers.ts` (de la 7a): alta + casa + catálogo + dieta desde el lunes actual. Pasos: (1) Compra muestra Carnicería con «Pechuga de pollo» y «0 de N»; (2) marcar la pechuga → «1 de N» y sigue tachada tras recargar; (3) Stock → Nevera muestra la pechuga en «Cerrados»; (4) volver a Compra y desmarcar → vuelve «0 de N» y desaparece de Stock; (5) marcar otra vez, ir a Stock y moverla al Congelador; volver a Compra y desmarcar → «Esa compra ya se ha tocado en el stock: ajústala desde Stock.»; (6) ⚙ de otra fila → cambiar cantidad y sitio → «Comprado» → fila marcada y envase en el sitio elegido; (7) añadir en Stock un plato preparado que cubra una comida → esos ingredientes bajan en la lista; (8) captura a 390 px.
- **VALIDATE**: `npm run test:e2e` en verde.

### Task 10: Documentación
- **ACTION**: en `CLAUDE.md`, ampliar la nota de stock: «La lista de la compra no se guarda: `shoppingNeeds` + `shoppingList` (puras) sobre `buildDayView`; «comprado» = `add_stock` con `kind 'purchase'` y `list_week`.»
- **VALIDATE**: lectura del diff.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `roundPurchase` paso | 450 g de pollo, carnicería | 500 g | No |
| `roundPurchase` unidad | 120 g de atún, lata de 52 g | 3 latas, 156 g | No |
| `roundPurchase` ruido | 300,0000001 g, paso 100 | 300 g | Sí |
| `purchaseFormat` | frutería con ración «ud» | unidad «ud» | Sí |
| `computeNeeds` dos personas | almuerzo con pollo 150 + 110 | 260 g de pollo | No |
| `computeNeeds` fuera | Usuario 2 fuera en la cena | solo usuario 1; fijos × 1 | Sí |
| `computeNeeds` tanda | lentejas en 3 comidas de una tanda, zanahoria 2 ud por tanda | zanahoria 2 ud una sola vez | Sí |
| `computeNeeds` preparado | 4 raciones, 3 comidas de 2 personas | cubre 2 comidas | Sí |
| `computeNeeds` sin medidas | Ana sin medida | `peopleWithoutTarget: ['Ana']`, fijos × 2 | Sí |
| `buildShoppingList` neto | 450 − 200 en casa | 300 g por comprar | No |
| `buildShoppingList` comprado | compra de 300 esta semana | fila marcada | No |
| `buildShoppingList` parcial | compra de 200 de 300 | sin marcar, 100 g | Sí |
| `buildShoppingList` a gusto | tomate sin cantidad, sin stock | fila «a gusto» | Sí |
| `listDates` | semana actual / futura / pasada | desde hoy / 7 días / ninguno | Sí |

### Edge Cases Checklist
- [ ] Semana sin dieta, semana pasada, lista vacía (todo en casa)
- [ ] Alimento de la dieta borrado del catálogo (se ignora)
- [ ] Dos personas marcando la misma fila a la vez (doble compra: desmarcar deshace las dos)
- [ ] Red caída al marcar (la casilla vuelve y sale el error en la fila)
- [ ] Persona sin perfil o sin medidas
- [ ] Plato preparado que no alcanza para todos los comensales
- [ ] Compra movida antes de desmarcar (`stock_changed`)

---

## Validation Commands

### Static Analysis
```bash
npm run typecheck
npm run lint
```
EXPECT: cero errores.

### Unit Tests
```bash
npm test -- shopping purchaseRounding stock
```
EXPECT: todo en verde.

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: sin regresiones y cobertura ≥ 80 %.

### Database Validation
```bash
npm run db:reset
npm run db:test
```
EXPECT: el seed nuevo carga sin errores; pgTAP en verde (sin cambios de esquema).

### Build
```bash
npm run build
```
EXPECT: build de producción correcto.

### E2E
```bash
npm run test:e2e
```
EXPECT: todos los specs en verde (incluido `shopping.spec.ts`).

### Browser Validation
Arrancar la preview `dev` (`.claude/launch.json`), entrar con `dani@demo.test` / `demo-1234` y revisar Compra (marcar, desmarcar, ⚙, semana siguiente, «Ya lo tienes en casa») a 390 px en claro y oscuro.

### Manual Validation
- [ ] La lista de la semana de demo coincide con lo que se compraría revisando a mano (señal de éxito del PRD)
- [ ] Marcar y desmarcar cuestan 1 toque; cambiar cantidad o sitio, 2
- [ ] Lo marcado aparece en Stock, en el sitio del alimento

---

## Acceptance Criteria
- [ ] Todas las tareas completadas
- [ ] Todos los comandos de validación pasan
- [ ] Tests escritos y en verde (≥ 80 %)
- [ ] Sin errores de tipos ni de lint
- [ ] Coincide con el diseño de UX (390 px, claro y oscuro)
- [ ] La lista generada coincide con lo que usuario 1 compraría revisando a mano (señal de éxito del PRD)

## Completion Checklist
- [ ] Lógica pura en `src/lib`; la página solo orquesta
- [ ] Errores traducidos con `catalogErrorMessage`
- [ ] Sin `console.log`
- [ ] Tests con los patrones de mocks del proyecto
- [ ] Sin valores mágicos (constantes con nombre)
- [ ] `CLAUDE.md` actualizado
- [ ] Nada fuera de alcance (ver «NOT Building»)
- [ ] Autocontenido: no hacen falta preguntas durante la implementación

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Hasta la fase 9 nada descuenta del stock lo que se come: la lista de la semana siguiente resta comida ya comida | Alta | Medio | La lista empieza hoy; ajustar o desechar desde Stock; la fase 9 lo cierra. Anotarlo en el informe |
| Recalcular `buildDayView` para 7 días en el móvil | Baja | Bajo | Es lo mismo que «Hoy» × 7, puro y en memoria, con `useMemo` |
| Formatos de compra por defecto poco realistas en Mercadona (10 g) | Media | Bajo | Se editan en el alimento; el seed y el informe sugieren rellenarlos para lo habitual |
| Conflicto con la fase 14 en `src/routes/router.tsx` o `CLAUDE.md` | Baja | Bajo | Rebase antes de la PR; solo se añaden líneas |

## Notes
- Señal de éxito del PRD: «la lista generada coincide con lo que usuario 1 compraría revisando a mano». Comprobarlo con la dieta de demo y anotar las diferencias en el informe.
- Las decisiones 2–5 son las que más afectan a la experiencia; si el usuario prefiere una lista guardada con edición libre, cambian las tareas 3–5 y 7.
- La sesión principal escribe el informe en `.claude/PRPs/reports/lista-compra-report.md`.
