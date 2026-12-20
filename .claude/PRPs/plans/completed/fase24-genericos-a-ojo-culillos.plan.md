# Plan: Fase 24 — Genéricos, «a ojo» y culillos (N3, por partes)

## Summary
Alimentos «a ojo» que cuentan en macros y compra pero no restan stock al confirmar (por envase: la leche; sin envase: «hay / no hay» para fruta, frutos secos, lechuga…), genéricos de grupo («Fruta», «Frutos secos», «Semillas», «Ensalada verde», «Fruta congelada») que la importación usa en lugar de crear una opción por fruta, y culillos: «Usar todo» al confirmar y «¿Se acabó?» en el aviso del envase abierto. El arreglo de la dieta real (D) lo hace la sesión principal en producción con el OK del usuario 1.

## User Story
Como persona de la casa, quiero no elegir ni apuntar qué fruta o fruto seco como cuando a la dieta le da igual, y que lo que uso a ojo (la leche del café, el culillo de arroz) no descuadre el stock, para que la app no me pida datos que no tengo.

## Metadata
- **Complexity**: XL → 3 partes de código + D (datos)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: Phase 24 (apartado «Phase 24: Genéricos, «a ojo» y culillos»)
- **Migraciones**: `20261202120000_food_stock_mode.sql` (24a), `20261202130000_generic_foods.sql` (24b). 24c sin migración.

## Partes y orden

| Parte | Alcance | Migración | Depende de | Paralelo |
|---|---|---|---|---|
| **24a** | A: `foods.stock_mode`, tabla `food_presence`, ficha, consumo, avisos, stock, revisar, añadir, compra | `food_stock_mode` | — | — |
| **24b** | B: genéricos (RPC idempotente), prompt de importación, emparejado/colapso a genéricos, limón básico | `generic_foods` | 24a (columna `stock_mode`) | ∥ 24c |
| **24c** | C: culillos («Usar todo» al confirmar, «¿Se acabó?» en el aviso del abierto) + cierre de la fase en el PRD | — | 24a | ∥ 24b |
| **D** | Arreglo de la dieta real en producción | — (SQL de datos) | 24a + 24b fusionadas y migradas | — (lo hace la principal) |

24b y 24c no comparten ficheros (24b: importación y catálogo; 24c: confirmación y «Hoy»). Ambas parten de la rama de 24a ya fusionada en `master` (o de su rama si aún no se ha fusionado: entonces su PR se rebasa al fusionar 24a).

## Decisiones (usuario 1, 28-11-2026)
1. **Columna**: enum `public.food_stock_mode` = `'weighed' | 'by_pack' | 'presence'`, columna `foods.stock_mode not null default 'weighed'`. En la ficha: «Cómo se gasta» con «Se pesa» · «A ojo, por envase» · «A ojo, hay o no hay».
2. **Hay / no hay**: tabla nueva `food_presence` (casa, alimento, `in_stock`, `list_week`), solo escrita por la RPC `set_food_presence`. El libro de movimientos en gramos no se toca.
3. **Culillo**: hay culillo si, tras sacar la línea en el orden del servidor, al último envase usado le quedaría `0 < resto ≤ 50 %` de la cantidad de la línea (`CULILLO_SHARE = 0.5`). «¿Se acabó?» en el aviso del abierto: si lo que queda en el abierto es `≤ 50 %` de lo que esa comida usa de ese alimento.
4. **Abierto «a ojo» por envase en la compra**: un envase abierto de un alimento `by_pack` cuenta como **medio** envase (`quantity × 0.5`) hasta «Se acabó».

---

## UX Design

Lectura obligatoria P0: `DESIGN.md` y `PRODUCT.md`. Tokens: recipiente = `rounded-card bg-card shadow-recipiente` (+ `dark:ring-1 dark:ring-border`); avisos = `bg-warning-soft text-warning-foreground` (abiertos) y `bg-secondary` (neutro); `Badge` (`default`/`warning`); botones `Button` (`variant="outline"`/`"ghost"`, `size="sm"` solo si la zona táctil sigue ≥ 44 px: usar `min-h-11`); cantidades `tabular-nums`; iconos Lucide (`PackageX` para «Se acabó», `Eye` para «a ojo», `PackageOpen` ya usado en abiertos). Textos en español, voz de `PRODUCT.md` (cercana, corta, sin culpa).

### Antes → después

```
Ficha del alimento                    Ficha del alimento
 Conservación [Se congela ▾]           Conservación [Se congela ▾]
                                       Cómo se gasta [Se pesa ▾]   ← nuevo
                                       «A ojo cuenta en los macros y la compra, pero no resta del stock al confirmar.»

Confirmar desayuno                    Confirmar desayuno
 Sale del stock                        Sale del stock
  Leche Puleva  150 g                   (la leche «a ojo» ya no sale: no se pide ni se edita)
  Arroz         80 g                    Arroz   del abierto de la despensa · quedarían 40 g  [Usar todo]   80 g

Stock (Despensa)                      Stock (Despensa)
 Envases abiertos                      Envases abiertos
  Leche Puleva   650 g                  Leche Puleva · A ojo     1 l        [Se acabó]
                                       A ojo (hay o no hay)                 ← sección nueva
                                        Fruta · Hay                          [Se acabó]

Compra                                Compra
 Frutería: Manzana 1 kg, Kiwi …         Frutería: ☐ Fruta — «Lo que te apetezca · unas 14 pieza hasta el final de la dieta»

Hoy · aviso del abierto               Hoy · aviso del abierto
 Arroz: tienes un envase abierto…       Arroz: tienes un envase abierto… · quedan 30 g   [¿Se acabó?]
```

### Interaction Changes

| Touchpoint | Antes | Después | Parte |
|---|---|---|---|
| `FoodFields` | — | Select «Cómo se gasta» | 24a |
| `ConfirmMealForm` / «Sale del stock» | Todas las líneas | Sin las de alimentos «a ojo» | 24a |
| `StockPage` | Filas de envases | `by_pack` con «Se acabó»; sección «A ojo (hay o no hay)» | 24a |
| `ReviewStockPage` | −/+ y «Se acabó» | `by_pack` solo «Se acabó»; sección de presencia con «Se acabó» | 24a |
| `AddStockPage` | Cantidad y sitio | Alimento `presence`: solo «Hay en casa» | 24a |
| `ShoppingPage` | Fila con cantidad | Fila de presencia sin cantidad; marcar = «hay» | 24a |
| Importación | 10 opciones de fruta | Una opción con «Fruta» | 24b |
| `LineRow` (confirmar) | Cantidad | «quedarían 40 g · Usar todo» | 24c |
| `StockNotices` (Hoy) | Aviso del abierto | + «¿Se acabó?» si queda poco | 24c |

---

## Mandatory Reading (por parte)

| Prio | Fichero | Por qué | Parte |
|---|---|---|---|
| P0 | `DESIGN.md`, `PRODUCT.md` | Tokens y voz | todas |
| P0 | `.claude/rules/stock-y-compra.md`, `consumo-y-plan.md` | Libro de movimientos, compra, confirmación | 24a, 24c |
| P0 | `.claude/rules/importacion-y-catalogo.md` | Importación, `foodKey`, `createMissingFoods` | 24b |
| P0 | `supabase/migrations/20261126120000_food_keeping.sql` | `save_food` v6 entera: la v7 la copia y añade `stock_mode` | 24a |
| P0 | `supabase/migrations/20261125120000_stock_consume.sql:1-45` | Patrón de RPC `security definer` (`set_stock_quantity`) | 24a |
| P0 | `src/lib/mealConsumption.ts` (todo, 259 líneas) | `consumptionProposal`, `consumptionOrder`, `allocationText` | 24a, 24c |
| P0 | `src/lib/shoppingList.ts` (todo) | `rowFor`, `buildShoppingList` | 24a |
| P0 | `src/pages/shopping/ShoppingPage.tsx:265-372` | `withRow`, `buy`, `unbuy`, `toggle` | 24a |
| P1 | `src/lib/foods.ts:15-60, 85-125, 150-195, 300-330` | `Food`, `FoodDraft`, columnas, `toFood`, `emptyFoodDraft`, payload de `save_food` | 24a |
| P1 | `src/lib/catalogLabels.ts:1-45` | `KEEPING_LABEL`, `options` | 24a |
| P1 | `src/pages/catalog/FoodFields.tsx:130-150` | `SelectField` de «Conservación» | 24a |
| P1 | `src/lib/mealNeeds.ts:19-27` | `mealFoodIds` | 24a |
| P1 | `src/lib/stockView.ts:111-182` | `StockNotice`, `stockNotices`, `availableByFood` | 24a, 24c |
| P1 | `src/lib/stockReview.ts`, `src/pages/stock/ReviewStockPage.tsx`, `ReviewRow.tsx` | `reviewStep` (`null` = solo «Se acabó») y borrador | 24a |
| P1 | `src/pages/stock/StockPage.tsx`, `StockRow.tsx`, `useStockData.ts` | Secciones y fila-enlace | 24a |
| P1 | `src/lib/shoppingWeek.ts:79-83` | `loadShoppingStock` | 24a |
| P1 | `src/lib/dietPrompt.ts:8-130` | `TEMPLATE` y `RULES` | 24b |
| P1 | `src/lib/dietProblems.ts:270-300` | `createMissingFoods` | 24b |
| P1 | `src/lib/foodNames.ts` | `foodKey` | 24b |
| P1 | `supabase/migrations/20261101130100_starter_catalog.sql` | Patrón de RPC idempotente de catálogo con unidades | 24b |
| P1 | `src/pages/today/ConfirmMealForm.tsx:170-300`, `ConsumptionLineRow.tsx`, `PlanStockCard.tsx` | `edits`, `textOf`, `adjusted` | 24c |
| P1 | `src/pages/today/StockNotices.tsx`, `MealCard.tsx` | Dónde se pintan los avisos | 24c |

No hace falta documentación externa: todo usa patrones internos.

---

## Patterns to Mirror

### RPC de escritura (security definer, errores por código)
```sql
-- SOURCE: supabase/migrations/20261125120000_stock_consume.sql:5-15
create or replace function public.set_stock_quantity(hid uuid, item uuid, quantity numeric, reason public.stock_movement_kind)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  ...
    raise exception 'invalid_stock';
```
Permisos al final: `revoke execute on function … from public, anon; grant execute on function … to authenticated;`.

### Cliente de RPC con `Result`
```ts
// SOURCE: src/lib/stock.ts:118-140 (mismo estilo)
export async function openStock(householdId: string, itemId: string): Promise<Result<string>> { … supabase.rpc(…) … }
```
Errores: `catalogErrorMessage` (`src/lib/catalogErrors.ts`) mapea el código de la excepción a un texto en español; añade ahí `invalid_presence`.

### Etiquetas de enum
```ts
// SOURCE: src/lib/catalogLabels.ts:31-35
export const KEEPING_LABEL: Record<FoodKeeping, string> = { freezes: 'Se congela', keeps: 'No se congela, aguanta', weekly: 'Se compra en su semana' }
```

### Select en la ficha
```tsx
// SOURCE: src/pages/catalog/FoodFields.tsx:141-147
<SelectField label="Conservación" hint="…" options={KEEPING_OPTIONS} value={draft.keeping} onChange={(keeping) => onChange({ keeping })} />
```

### Tests
- Lógica pura: Vitest junto al fichero (`*.test.ts`), fixtures en `src/test/dayFixtures.ts` y `src/lib/dietTestKit.ts` (añade `stockMode: 'weighed'` a los `Food` de fixture: `Food` gana un campo obligatorio).
- Pantallas: Testing Library con happy-dom (`ShoppingPage.test.tsx`, `StockPage.test.tsx`, `ConfirmMealPage.test.tsx` mockean `@/lib/stock` y `@/lib/supabase`; sigue ese patrón para `@/lib/foodPresence`).
- SQL: pgTAP en `supabase/tests/*.test.sql` (`npm run db:test`), mismo esqueleto que `supabase/tests/stock*.test.sql` (usuarios del seed, `set local role authenticated`, `request.jwt.claims`).

---

## Parte 24a — Modo «a ojo» (A)

### Ficheros

| Fichero | Acción |
|---|---|
| `supabase/migrations/20261202120000_food_stock_mode.sql` | CREATE |
| `supabase/tests/food_presence.test.sql` | CREATE |
| `supabase/seed.sql` | UPDATE: un `by_pack` (la leche del café del seed, o «Leche semidesnatada») y un `presence` («Plátano») con fila en `food_presence` (`in_stock = true`) |
| `src/types/database.ts` | REGENERAR con `npm run db:types` |
| `src/lib/catalogLabels.ts` | `FoodStockMode`, `STOCK_MODE_LABEL` |
| `src/lib/foods.ts` | `stockMode` en `Food`/`FoodDraft`, columnas, `toFood`, `emptyFoodDraft`, payload; helper `isByEye` |
| `src/pages/catalog/FoodFields.tsx` | Select «Cómo se gasta» |
| `src/lib/foodPresence.ts` (+ test) | CREATE: tipos, `fetchFoodPresence`, `setFoodPresence` |
| `src/lib/catalogErrors.ts` | `invalid_presence` |
| `src/lib/mealConsumption.ts` (+ test) | Sin líneas «a ojo» |
| `src/lib/mealNeeds.ts` (+ test) | `mealFoodIds` sin `presence` |
| `src/lib/stockReview.ts` (+ test) | `reviewStep` → `null` para `by_pack` |
| `src/lib/shoppingList.ts` (+ test) | Abierto `by_pack` = ½; filas de presencia |
| `src/lib/shoppingWeek.ts` | `loadShoppingStock` también trae presencia |
| `src/pages/shopping/ShoppingPage.tsx`, `ShoppingRow.tsx` (+ tests) | Marcar/desmarcar presencia; fila sin editor |
| `src/pages/stock/useStockData.ts`, `StockPage.tsx`, `StockRow.tsx` (+ test) | «Se acabó» y sección de presencia |
| `src/pages/stock/ReviewStockPage.tsx`, `ReviewRow.tsx` (+ test) | Sección de presencia en el borrador |
| `src/pages/stock/AddStockPage.tsx` (+ test) | Alimento `presence` → «Hay en casa» |
| `src/lib/dietTestKit.ts`, `src/test/dayFixtures.ts` | `stockMode: 'weighed'` en fixtures |
| `.claude/rules/stock-y-compra.md` | Nota de la parte |

### Task A1 — Migración `20261202120000_food_stock_mode.sql`
```sql
-- Fase 24 (A): alimentos «a ojo». Cuentan en macros y en la compra, pero no restan stock al confirmar.
-- 'by_pack': stock en gramos y envases que solo baja con «Se acabó». 'presence': solo «hay / no hay» (food_presence).
create type public.food_stock_mode as enum ('weighed', 'by_pack', 'presence');
alter table public.foods add column stock_mode public.food_stock_mode not null default 'weighed';

-- «Hay / no hay» de los alimentos 'presence'. Fuera del libro de movimientos: aquí no hay gramos.
-- list_week = lunes de la semana de compra si lo puso «comprado» en la lista (null = a mano).
create table public.food_presence (
  household_id uuid not null references public.households on delete cascade,
  food_id uuid not null,
  in_stock boolean not null,
  list_week date,
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users on delete set null,
  primary key (household_id, food_id),
  constraint food_presence_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id) on delete cascade,
  constraint food_presence_week_check check (list_week is null or extract(isodow from list_week) = 1)
);
alter table public.food_presence enable row level security;
create policy "food_presence: miembros leen" on public.food_presence for select to authenticated
  using ((select private.is_household_member(household_id)));
revoke insert, update, delete on public.food_presence from anon, authenticated;

create or replace function public.set_food_presence(hid uuid, food uuid, present boolean, week date default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if present is null or (week is not null and (not present or extract(isodow from week) <> 1)) then
    raise exception 'invalid_presence';
  end if;
  perform 1 from public.foods f where f.id = food and f.household_id = hid and f.stock_mode = 'presence';
  if not found then
    raise exception 'invalid_presence';
  end if;
  insert into public.food_presence (household_id, food_id, in_stock, list_week, changed_at, changed_by)
  values (hid, food, present, week, now(), (select auth.uid()))
  on conflict (household_id, food_id) do update
    set in_stock = excluded.in_stock, list_week = excluded.list_week,
        changed_at = excluded.changed_at, changed_by = excluded.changed_by;
end;
$$;
revoke execute on function public.set_food_presence(uuid, uuid, boolean, date) from public, anon;
grant execute on function public.set_food_presence(uuid, uuid, boolean, date) to authenticated;
```
Más **`save_food` v7**: copia íntegra de la v6 (`20261126120000_food_keeping.sql`) añadiendo `stock_mode` en el `insert` (`coalesce(nullif(food->>'stock_mode', '')::public.food_stock_mode, 'weighed')`) y en el `update` con el mismo patrón que `keeping` («clave ausente = no tocar»). Repite `revoke`/`grant` al final.
- **GOTCHA**: `import_diet` no cambia: los alimentos nuevos de la importación nacen `weighed` por el default.
- **GOTCHA**: la FK compuesta usa `foods_household_id_key unique (household_id, id)`, que ya existe. `on delete cascade` aquí es correcto (es estado, no historial).
- **VALIDATE**: `npm run db:reset` (⚠ base local compartida: avisa antes; nadie más con `db:reset`/E2E a la vez) y `npm run db:types`.

### Task A2 — pgTAP `supabase/tests/food_presence.test.sql`
Casos: miembro marca `true` y `false`; `week` lunes ok, martes → `invalid_presence`; `week` con `present = false` → `invalid_presence`; alimento `weighed` → `invalid_presence`; alimento de otra casa → `invalid_presence`; no miembro → `not_member`; la otra persona de la casa lee la fila; otra casa no la lee; `insert` directo → denegado; `save_food` sin la clave `stock_mode` conserva el valor y con ella lo cambia.

### Task A3 — Tipos y ficha
- `catalogLabels.ts`: `export type FoodStockMode = Enums['food_stock_mode']` y `STOCK_MODE_LABEL: Record<FoodStockMode, string> = { weighed: 'Se pesa', by_pack: 'A ojo, por envase', presence: 'A ojo, hay o no hay' }`.
- `foods.ts`: `stockMode: FoodStockMode` en `Food` y `FoodDraft`; añadir `stock_mode` a la cadena de columnas (línea ~85), `toFood` (`stockMode: row.stock_mode`), `emptyFoodDraft` (`'weighed'`), el paso de `Food` a borrador (~189) y el payload de `save_food` (~321, `stock_mode: draft.stockMode`). Exporta `export const isByEye = (food: Pick<Food, 'stockMode'>): boolean => food.stockMode !== 'weighed'`.
- `FoodFields.tsx`: tras «Conservación», `<SelectField label="Cómo se gasta" hint="A ojo cuenta en los macros y en la compra, pero no resta del stock al confirmar." options={STOCK_MODE_OPTIONS} value={draft.stockMode} onChange={(stockMode) => onChange({ stockMode })} />` con `const STOCK_MODE_OPTIONS = options(STOCK_MODE_LABEL)`.
- **GOTCHA**: `Food` gana un campo obligatorio: arregla todos los fixtures (`dietTestKit.ts`, `dayFixtures.ts` y los `Food` literales de tests) con `stockMode: 'weighed'`. `newFoodAsFood` (importación) también lo necesita (`'weighed'`).

### Task A4 — `src/lib/foodPresence.ts`
```ts
export type FoodPresence = { foodId: string; inStock: boolean; listWeek: string | null }
export async function fetchFoodPresence(householdId: string): Promise<Result<Map<string, FoodPresence>>>
// select food_id, in_stock, list_week from food_presence where household_id = hid
export async function setFoodPresence(householdId: string, foodId: string, present: boolean, listWeek: string | null = null): Promise<Result<null>>
// rpc('set_food_presence', { hid, food, present, week: listWeek })
export const isPresent = (presence: ReadonlyMap<string, FoodPresence>, foodId: string) => presence.get(foodId)?.inStock === true
```
Errores con `failure(LOAD_FAILED)` / `catalogErrorMessage(error)` como `stock.ts`. Test con el mock de `@/lib/supabase` de `stock.test.ts`.

### Task A5 — Consumo y avisos (sin RPC nueva)
- `mealConsumption.ts` `consumptionProposal`: en el `map` de `foodLines`, `if (!food || quantity <= 0 || isByEye(food)) return null`. Comentario: «Lo «a ojo» no sale del stock al confirmar: la leche baja con «Se acabó» y la fruta es «hay / no hay».» Los macros no cambian (salen de `portions`/`intakeFor`). `cookedLeftovers` sigue igual.
- `mealNeeds.ts` `mealFoodIds`: excluye `food.stockMode === 'presence'` (el servidor de avisos cruzaría con `stock_items` y diría «falta fruta»). `by_pack` se queda (sin envase en casa sí falta). Como `stockView.foodsOfMeal` usa `mealFoodIds`, el aviso «abierto» lo hereda.
- Tests: propuesta con un `by_pack` y un `presence` en fijos y en principales → no salen líneas; con `weighed` sí. `mealFoodIds` sin el `presence`.

### Task A6 — Stock, revisar y añadir
- `useStockData.ts`: carga también `fetchFoodPresence` (en paralelo con lo que ya carga) y lo expone como `presence: Map<string, FoodPresence>`; `reload` la recarga.
- `StockRow.tsx`: la fila deja de ser un único `Link`: `<li className="flex items-center gap-2 …recipiente…">` con el `Link` (nombre, badges, cantidad) que ocupa el resto y, si `onFinish` viene, un `Button variant="ghost"` «Se acabó» (`PackageX`, `min-h-11`, `aria-label="Se acabó: {nombre}"`). Badge «A ojo» (`Eye`) si el alimento es `by_pack`.
- `StockPage.tsx`: para envases de alimentos `by_pack`, `onFinish = setStockQuantity(hid, item.id, 0, 'consume')` → recarga y `role="status"` «{nombre}: envase dado por acabado.» (mismo hueco de estado siempre montado). Sección nueva **«A ojo (hay o no hay)»** tras «Cerrados»: alimentos `presence` con `in_stock` cuyo `location` (sitio por defecto del alimento) es el del `Segmented`; fila recipiente con nombre, badge «Hay» y «Se acabó» → `setFoodPresence(hid, id, false)`. El vacío de la ubicación cuenta también estas filas. `stockSummary` no cambia.
- `stockReview.ts` `reviewStep`: `food?.stockMode === 'by_pack'` → `null` (solo «Se acabó», como dejó preparado la 18).
- `ReviewStockPage.tsx`: sección «A ojo (hay o no hay)» con los `presence` que hay (`in_stock`) del filtro de ubicación; «Se acabó»/«Deshacer» en un borrador aparte (`Set<string>` de foodIds), contado en «Guardar N cambios» y en el desglose; al guardar, en serie tras los envases, `setFoodPresence(hid, foodId, false)`; lo que falla se queda en el borrador. `useBlocker`/«Descartar» cuentan también este borrador.
- `AddStockPage.tsx`: si el alimento elegido es `presence`, oculta cantidad/unidad/sitio/abierto y el botón dice «Hay en casa» → `setFoodPresence(hid, id, true)` y vuelve como al añadir.
- Tests de pantalla: «Se acabó» de un `by_pack` llama `setStockQuantity(…, 0, 'consume')`; la sección de presencia sale y «Se acabó» llama `setFoodPresence(false)`; revisar guarda presencia; añadir un `presence` llama `setFoodPresence(true)` sin cantidad.

### Task A7 — Compra
- `shoppingWeek.ts` `loadShoppingStock`: añade `fetchFoodPresence` al `Promise.all`; `ShoppingStock` gana `presence: Map<string, FoodPresence>`.
- `shoppingList.ts`:
  - `ShoppingListInput.presence?: ReadonlyMap<string, FoodPresence>` (opcional para no romper llamadas de tests).
  - Stock en casa por alimento: tras `availableByFood(stock, new Set(mondays))`, para alimentos `by_pack` resta `item.quantity * BY_PACK_OPEN_SHARE` de cada envase abierto (`openedOn !== null`) que entre en el cómputo (mismo filtro de `listWeek`). `export const BY_PACK_OPEN_SHARE = 0.5` con comentario «Un envase abierto de lo que se usa a ojo cuenta como medio hasta «Se acabó».»
  - Alimentos `presence`: nunca se reparten por semana (tratar `split = false`). En vez de `rowFor`, `presenceRow(need, food, presence, mondays)`: si `presence.inStock && presence.listWeek !== null && mondays.includes(presence.listWeek)` → fila `checked: true`; si `inStock` sin semana de esta lista → `covered` (`CoveredFood` con `inStock: 0` y `present: true`, campo opcional nuevo); si no hay → fila `checked: false`. Ambas filas con `toBuy: null`, `bought: 0`, `inStock: 0`, `marginOnly: false`, `listWeek: mondays[0]`, `purchaseWeeks: mondays` y el campo nuevo `ShoppingRow.presence: { pieces: number | null } | null` (null en filas normales). `pieces = Math.ceil(need.grams / unidadDeRación.grams)` si el alimento tiene unidad de ración (`food.units.find(u => u.id === food.portionUnitId)`), si no `null`. No suma margen (`hasMargin` no cambia).
- `ShoppingRow.tsx`: con `row.presence`, sin editor de cantidad; texto secundario «Lo que te apetezca · unas {n} {unidad pluralizada con pluralizeUnit} {hasta el final de la dieta | esta semana}» (sin «unas…» si `pieces` es null). El alcance llega por prop (`scope`).
- `ShoppingPage.tsx`: en `toggle`/`buy`/`unbuy`, si `row.presence`: comprar = `setFoodPresence(hid, foodId, true, row.listWeek)`; desmarcar = `setFoodPresence(hid, foodId, false)` (solo se puede desmarcar una fila `checked`, que ya implica que la puso esta lista). Ambos dentro de `withRow` y `refreshStock()`. `buyFromEditor` no aplica. «Guardar la compra» (`storeLines`) ignora los `presence` (no hay envases).
- Tests (`shoppingList.test.ts`): abierto `by_pack` cuenta ½ (2 briks cerrados + 1 abierto de 1000 g y necesidad 3000 g → pide 500 g → 1 brik); fila de presencia sin hay → sin cantidad con `pieces`; con hay de esta lista → marcada; con hay a mano → cubierta; `presence` con `keeping: 'weekly'` no se reparte por semanas. Pantalla: marcar/desmarcar llama `setFoodPresence` con la semana.

### Task A8 — Seed y regla
- `seed.sql`: la leche del desayuno del seed a `by_pack` y «Plátano» a `presence` con fila `food_presence` (`in_stock = true`, `list_week = null`).
- `.claude/rules/stock-y-compra.md`: bullet «Alimentos «a ojo» (fase 24, parte A)» con: enum y tabla, RPC, que `consumptionProposal` los quita y `mealFoodIds` quita los `presence`, ½ del abierto `by_pack`, filas de presencia, y despliegue: **`apply_migration` de `food_stock_mode` antes de fusionar** (el cliente pide `stock_mode` en `fetchFoods`: sin la columna no carga nada).

### Hecho (24a)
Typecheck, lint, `npm test`, `npm run test:coverage` (≥ 80 %), `npm run db:test`, `npm run build` en verde; E2E solo de los specs tocados (stock, compra, confirmar) si existen; pantallas Stock, Revisar, Añadir, Compra y la ficha vistas a 390 px en claro y oscuro; `/code-review high` aplicado; PR `feat(stock): …` abierta.

---

## Parte 24b — Genéricos e importación (B)

### Ficheros

| Fichero | Acción |
|---|---|
| `supabase/migrations/20261202130000_generic_foods.sql` | CREATE: `load_generic_foods(hid)` |
| `supabase/tests/generic_foods.test.sql` | CREATE |
| `src/types/database.ts` | REGENERAR |
| `src/lib/genericFoods.ts` (+ test) | CREATE: nombres, grupos y `genericFor` |
| `src/lib/dietGenerics.ts` (+ test) | CREATE: colapso del JSON de la dieta |
| `src/lib/dietPrompt.ts` (+ test) | Reglas de genéricos y limón; ejemplo de `alternativas` |
| `src/lib/dietProblems.ts` (+ test) | `createMissingFoods` resuelve a genérico |
| `src/lib/foods.ts` | `ensureGenericFoods`; `loadStarterCatalog` la llama |
| `src/pages/diets/ImportDietPage.tsx` (y/o `src/import/AutoImportProvider.tsx`) | `ensureGenericFoods` antes de leer el catálogo para el prompt; `applyGenerics` antes de `buildImportDraft` |
| `.claude/rules/importacion-y-catalogo.md` | Nota |

### Task B1 — Migración `20261202130000_generic_foods.sql`
RPC `public.load_generic_foods(hid uuid) returns integer` (`security invoker`, `search_path = ''`, `not_member`), idempotente: inserta cada genérico **solo si no existe un alimento de la casa con ese nombre** (`lower(name)`), crea su unidad y la pone como `portion_unit_id`; devuelve cuántos ha creado. Mismo patrón que `load_starter_catalog` (valores con `values (...)` tipados). Genéricos:

| Nombre | category | kcal | P | HC | G | tienda | sitio | keeping | unidad (g) | stock_mode |
|---|---|---|---|---|---|---|---|---|---|---|
| Fruta | other | 53 | 0.7 | 12 | 0.3 | greengrocer | pantry | keeps | pieza 150 | presence |
| Frutos secos | other | 590 | 18 | 12 | 52 | mercadona | pantry | keeps | puñado 25 | presence |
| Semillas | other | 500 | 20 | 10 | 42 | mercadona | pantry | keeps | cucharada 10 | presence |
| Ensalada verde | other | 17 | 1.3 | 2.5 | 0.2 | greengrocer | fridge | weekly | ración 60 | presence |
| Fruta congelada | other | 50 | 0.8 | 11 | 0.3 | mercadona | freezer | freezes | puñado 80 | presence |
| Pan integral | carb | 245 | 9 | 43 | 3 | mercadona | pantry | freezes | tostada 30 | weighed |

(«Pan integral» ya está en el catálogo inicial: normalmente no se crea; si existe sin unidad «tostada», la RPC la añade con 30 g sin tocar nada más.) `revoke`/`grant` como siempre. pgTAP: crea 6 en una casa vacía, 0 a la segunda llamada, no duplica si «fruta» existe con otra mayúscula, `not_member`, unidades y `portion_unit_id` correctos.

### Task B2 — `src/lib/genericFoods.ts`
```ts
export const GENERIC_FOODS = { fruit: 'Fruta', nuts: 'Frutos secos', seeds: 'Semillas', greens: 'Ensalada verde', frozenFruit: 'Fruta congelada', toastBread: 'Pan integral' } as const
export type GenericGroup = keyof typeof GENERIC_FOODS
// Claves foodKey de lo que se compra «del grupo». Se comparan con foodKey(name).
const GROUP_NAMES: Record<GenericGroup, string[]> = {
  fruit: ['fruta', 'fruta de temporada', 'fruta fresca', 'fruta variada', 'pieza de fruta', 'manzana', 'pera', 'kiwi', 'platano', 'naranja', 'mandarina', 'melocoton', 'nectarina', 'melon', 'sandia', 'pina', 'uva', 'fresa', 'ciruela', 'albaricoque', 'cereza', 'mango', 'papaya', 'caqui', 'granada', 'higo'],
  nuts: ['frutos secos', 'fruto seco', 'nuez', 'almendra', 'avellana', 'anacardo', 'pistacho', 'cacahuete', 'nuez de macadamia'],
  seeds: ['semillas', 'semilla', 'chia', 'lino', 'sesamo', 'pipas de calabaza', 'pipas de girasol', 'semillas de chia'],
  greens: ['ensalada verde', 'ensalada', 'hojas verdes', 'lechuga', 'canonigos', 'rucula', 'espinacas frescas', 'brotes tiernos', 'mezclum'],
  frozenFruit: ['fruta congelada', 'frutos rojos congelados', 'frutos rojos', 'frutas del bosque'],
  toastBread: ['pan integral', 'pan de centeno', 'pan de molde integral', 'pan tostado', 'tostada'],
}
export function groupOf(name: string): GenericGroup | null            // por foodKey (pásalas por foodKey al construir el índice)
export function isGroupWord(name: string): boolean                    // solo las palabras de grupo («fruta de temporada», «frutos secos», «semillas», «ensalada»…), no un alimento concreto
```
**Regla de B** (del PRD): si la dieta **nombra** un alimento, se usa ese; si dice el **grupo** o da **opciones libres** del mismo grupo, va el genérico. Por eso: un nombre de grupo (`isGroupWord`) → genérico siempre; un alimento concreto del grupo (manzana) → genérico **solo** cuando aparece como opción libre junto a otros del mismo grupo (B3). Yogures, quesos, carnes, pescados, verduras de receta, pasta y arroz no están en ningún grupo.

### Task B3 — `src/lib/dietGenerics.ts`: `applyGenerics(json, catalog)`
Pura, sobre el JSON ya validado/unido (tipo del esquema de `dietSchema.ts`), antes de `buildImportDraft`. Solo actúa si el catálogo tiene el genérico (por `foodKey` del nombre de `GENERIC_FOODS`).
1. **Opciones del bloque**: si un bloque de comida tiene ≥ 2 opciones y **todas** son un solo elemento `alimento` del mismo grupo (o del mismo grupo + un elemento sin kcal común a todas, p. ej. «Infusión»), se queda **una** opción: el genérico con la cantidad de la primera (si su `unidad` es `ud`/`pieza`/`unidad`/null-con-cantidad-entera → `cantidad` piezas y `unidad` = la del genérico; si va en gramos, se conservan los gramos), los elementos comunes y `texto` = el de la primera.
2. **`alternativas` de un elemento**: si el elemento y todas sus alternativas son del mismo grupo → un solo elemento genérico sin `alternativas` (misma regla de cantidad).
3. **Nombre de grupo** en un elemento o en un ingrediente de `platos_nuevos` (`isGroupWord`) → el nombre del genérico (conserva cantidad; si la unidad no existe en el genérico, unidad del genérico con la misma cantidad).
4. Devuelve también `changes: number` para poder decir en la revisión «N opciones de fruta se han juntado en «Fruta»» (texto en `role="status"` del paso de revisión; opcional si no hay sitio natural: entonces solo test).
Tests: las 10 opciones de media mañana (kiwi…uvas) → 1 opción «Fruta 1 pieza»; «nueces o almendras» → «Frutos secos»; «piña con yogur» (opción con piña + yogur) no se toca; «yogur natural o griego» no se toca; «fruta de temporada» en un ingrediente de receta → «Fruta»; sin el genérico en el catálogo no cambia nada.

### Task B4 — Prompt (`dietPrompt.ts`)
- Sustituye la regla «Si la dieta da una lista de frutas…, cada una es una opción del bloque (hasta 20).» por: «Si la dieta **nombra** un alimento concreto («piña con yogur», «batido de plátano»), usa ese. Si dice un **grupo** («fruta de temporada», «frutos secos», «semillas», «ensalada verde», «fruta congelada») o deja elegir libremente («nueces o almendras», «plátano u otra fruta», «fruta: manzana, pera, kiwi…»), pon **un solo elemento** con el genérico de la lista: Fruta (pieza), Frutos secos (puñado), Semillas (cucharada), Ensalada verde (ración), Fruta congelada (puñado); sin `alternativas` y sin una opción por cada fruta. Para el pan de las tostadas usa «Pan integral». Yogures, quesos, carnes, pescados, verduras de receta, pasta y arroz se quedan concretos.»
- En la regla de los «o» dentro de un elemento, cambia los ejemplos («pan integral o de centeno» → «yogur natural o griego», «queso fresco o requesón») y quita «si la lista es más larga, como «fruta: manzana, pera, kiwi…», haz una opción por cada una».
- En `TEMPLATE`, la `alternativas` de ejemplo pasa de «Pan de centeno» a un yogur (y `unidades_nuevas` de ejemplo deja de necesitar «Pan de centeno»).
- Regla nueva: «El limón (zumo o rodajas) es un básico: `papel: basico`, sin cantidad.»
- `dietPrompt.test.ts`: el prompt contiene «un solo elemento» y «Fruta (pieza)», y ya no contiene «hasta 20».
- **GOTCHA**: el prompt se construye en el cliente; `JSON_SCHEMAS` y `fakeAnswers.ts` (Edge Function) **no cambian** → no hace falta redesplegar `diet-import-chunk`. Si cambias `supabase/functions/_shared/*`, sí (dilo en la PR).

### Task B5 — Emparejado y catálogo
- `createMissingFoods` (`dietProblems.ts`): antes de crear un `NewFood` para `problem.name`, si `isGroupWord(problem.name)` y el catálogo tiene el genérico de `groupOf(problem.name)` → `resolveFood(next, problem.name, genericId, catalog)` y `continue`. Test.
- `foods.ts`: `export async function ensureGenericFoods(householdId): Promise<Result<number>>` (`rpc('load_generic_foods', { hid })`); `loadStarterCatalog` la llama tras `load_starter_catalog` (casas nuevas ya los tienen).
- Importación: llama `ensureGenericFoods` una vez antes de cargar el catálogo con el que se construye el prompt (donde hoy se carga el catálogo para `buildDietPrompt`/`catalogLines`; búscalo con `grep -rn "catalogLines\|buildDietPrompt" src`) y aplica `applyGenerics(json, catalog)` justo antes de `buildImportDraft` (en `draftFor` de `ImportDietPage`, antes de `createMissingFoods`). Un fallo de `ensureGenericFoods` no bloquea la importación (sigue sin genéricos).
- `.claude/rules/importacion-y-catalogo.md`: bullet «Genéricos (fase 24, parte B)» con la regla, `genericFoods.ts`/`dietGenerics.ts`, `load_generic_foods` y despliegue: **`apply_migration` de `generic_foods` antes de fusionar** (el cliente llama a la RPC; sin ella la importación sigue, pero sin genéricos); sin Edge Functions.

### Hecho (24b)
Validación completa como 24a (sin pantallas nuevas: no hace falta `/impeccable critique`); PR `feat(import): …`.

---

## Parte 24c — Culillos (C) y cierre de la fase

### Ficheros

| Fichero | Acción |
|---|---|
| `src/lib/mealConsumption.ts` (+ test) | `CULILLO_SHARE`, `leftoverAfter` |
| `src/pages/today/ConsumptionLineRow.tsx` | «quedarían X g · Usar todo» |
| `src/pages/today/PlanStockCard.tsx` | Pasa `leftover`/`onUseAll` |
| `src/pages/today/ConfirmMealForm.tsx` (+ `ConfirmMealPage.test.tsx`) | Estado `usedAll`, base de `adjusted` |
| `src/lib/stockView.ts` (+ test) | `StockNotice.opened` gana `low` y `quantity` |
| `src/pages/today/StockNotices.tsx` (+ `StockNotices.test.tsx`) | Botón «¿Se acabó?» |
| Quien llama a `stockNotices` (`MealCard.tsx` / `TodayPage`) | Pasa lo que usa la comida y el manejador |
| `.claude/rules/consumo-y-plan.md`, PRD, plan | Nota y cierre |

### Task C1 — Lógica pura (`mealConsumption.ts`)
```ts
// Un resto del envase de hasta la mitad de lo que usa la comida es un culillo: se ofrece «Usar todo» (decisión 28-11-2026).
export const CULILLO_SHARE = 0.5
export type Leftover = { itemId: string; grams: number }
// Lo que le quedaría al último envase que usa la línea, con el orden del servidor (consumptionOrder). Solo alimentos;
// null si no queda nada, si el resto pasa de CULILLO_SHARE × línea o si no hay stock.
export function leftoverAfter(line: ProposalLine, stock: StockItem[]): Leftover | null
```
Reutiliza `consumptionOrder` (mismo fichero). Resto = `round1(sum(quantity de los usados) − line.quantity)`; culillo si `0 < resto ≤ CULILLO_SHARE × line.quantity`. Tests: abierto de 120 g y línea de 80 → `{ grams: 40 }`; abierto de 200 y línea de 80 → null (120 > 40); dos envases (abierto 50 + cerrado 500, línea 80) → resto del cerrado 470 → null; plato (`servings`) → null; sin stock → null; resto 0 → null.

### Task C2 — Confirmación
- `ConfirmMealForm.tsx`: estado `usedAll: Record<string, number>` (clave de línea → gramos añadidos). «Usar todo» pone `edits[key] = formatDecimal(line.quantity + leftover.grams)` y `usedAll[key] = leftover.grams`. La base para `adjusted` (línea ~190) pasa a ser `line.quantity + (usedAll[line.key] ?? 0)`: usar el culillo **no** marca «con ajustes» (los macros son los planificados). Si después se edita la cantidad a mano, vuelve a contar como cambio respecto a esa base.
- `LineRow`: props nuevas `leftover: Leftover | null` y `onUseAll: (() => void) | null`. Calcula `leftoverAfter(shown, stock)` en el padre (`PlanStockCard`) con la cantidad propuesta (no la escrita). Si hay culillo y no se ha usado: añade a la línea de información « · quedarían {formatDecimal(g)} g» y un `Button variant="ghost"` «Usar todo» (`min-h-11`, `aria-describedby` = la línea de información). Usado: la información dice « · se acaba el envase» y el botón pasa a «Deshacer» (restaura la cantidad propuesta y borra `usedAll[key]`).
- La salida no cambia: la línea va en `confirm_meal` con más gramos y el envase queda a 0 como `consume` de la comida (sin RPC nueva). `undo_meal_confirmation` lo devuelve entero, como cualquier línea.
- Tests (`ConfirmMealPage.test.tsx`): con un abierto de 120 g y línea de 80 g sale «quedarían 40 g»; «Usar todo» manda 120 g y estado `eaten` (no `adjusted`); «Deshacer» vuelve a 80.

### Task C3 — «¿Se acabó?» en el aviso del abierto
- `stockView.ts`: `StockNotice` `opened` gana `quantity: number` y `low: boolean`. `stockNotices(entry, view, stock, today, usedGrams?: ReadonlyMap<string, number>)`: `low = used > 0 && item.quantity <= CULILLO_SHARE × used` (importa `CULILLO_SHARE` de `mealConsumption.ts`; si eso crea un ciclo de imports —`mealConsumption` ya importa de `stockView`—, mueve la constante a `stockView.ts` y que `mealConsumption` la reexporte o la importe de allí). Sin `usedGrams`, `low = false`.
- Quien llama a `stockNotices` (búscalo: `grep -rn "stockNotices(" src --include=*.tsx`): calcula `usedGrams` de esa comida con `consumptionProposal({ entry, view, eaters: miembros que no están fuera, stock, batch: null, date })` → `Map(foodId → quantity)` de las líneas de alimento (memoizado).
- `StockNotices.tsx`: si `notice.low`, el aviso añade « · quedan {formatDecimal(quantity)} g» y un botón «¿Se acabó?» (`Button variant="outline"`, `min-h-11`, dentro del aviso, a la derecha) → `onFinish(itemId)`; el padre llama `setStockQuantity(hid, itemId, 0, 'consume')`, recarga el stock y anuncia «{alimento}: envase dado por acabado.» en un `role="status"` siempre montado. Mientras corre, el botón se deshabilita; un error se enseña en el aviso. Sin «Deshacer» (`set_stock_quantity` no deja revivir un envase vacío: es la regla de la 18); si se equivoca, se vuelve a añadir.
- Tests: `low` true/false según el umbral; el botón llama `setStockQuantity(…, 0, 'consume')`.
- **GOTCHA**: un `consume` manual posterior a una confirmación bloquea su «Deshacer» (`confirmation_changed`, fase 18). Es lo esperado.

### Task C4 — Cierre de la fase (en esta PR)
- `.claude/rules/consumo-y-plan.md`: bullet «Culillos (fase 24, parte C, sin migración)» con `CULILLO_SHARE`, `leftoverAfter`, que «Usar todo» no marca `adjusted`, el `low` del aviso y que la fase 25 lo pasa a por persona.
- PRD: fila 24 de la tabla de fases → `complete` con enlace a `.claude/PRPs/plans/completed/fase24-genericos-a-ojo-culillos.plan.md`; mover el plan a `plans/completed/`. Nota en el apartado de la fase: «D (arreglo de la dieta real) se aplica en producción aparte, con el OK del usuario 1».
- **GOTCHA**: 24b y 24c van en paralelo: si 24b aún no está fusionada, no toques nada de su alcance; el cierre del PRD lo hace 24c igualmente.

### Hecho (24c)
Validación completa; confirmación y «Hoy» vistas a 390 px en claro y oscuro; `/impeccable critique` de la confirmación (P0/P1); PR `feat(today): …`.

---

## Parte D — Arreglo de la dieta real (la sesión principal, en producción)

Solo con 24a y 24b fusionadas, sus migraciones aplicadas y el **OK explícito del usuario 1** sobre el SQL. Se hace con `execute_sql` en una transacción, con un `select` de antes y de después que se le enseña.
1. `select public.load_generic_foods('<hid de «casita»>')` (o insertar como la RPC si se ejecuta sin `auth.uid()`; la RPC comprueba miembro: en `execute_sql` hay que hacerlo con `set local role` + claims o replicando el insert).
2. Dieta «Plan semanal usuario 1»: en el bloque de media mañana, dejar una opción «Fruta 1 pieza + infusión» (la primera, con sus elementos cambiados) y borrar las otras 9 (`diet_options` y sus `diet_option_items`); revisar antes que ninguna `plan_choices` las use (si las usa, repuntarlas a la que queda).
3. Merienda «Fruta de temporada»: el elemento «Manzana» → «Fruta» (1 pieza).
4. Platos: «Bol de fruta con yogur…» (manzana), «Fruta con yogur griego y corn flakes» (fresas), «Tortitas de avena con fruta» (fresas y plátano → un solo ingrediente «Fruta» con la suma en gramos), «Bol de yogur con proteína, avena, fruta…» y «Yogurt griego con frutos secos…» (plátano) → ingrediente «Fruta» con los mismos gramos (y «Frutos secos» donde nombre «frutos secos»).
5. «Leche Puleva Omega 3» → `stock_mode = 'by_pack'`.
6. «Limón» en platos → `role = 'staple'`, `amount = null`.
7. Los alimentos concretos que dejen de usarse se quedan en el catálogo.
Verificación: la media mañana tiene una opción; la compra de la semana pide «Fruta» sin cantidad cerrada.

---

## Validation Commands (cada parte)
```bash
npm run typecheck
npm run lint
npm test
npm run test:coverage   # ≥ 80 %
npm run db:reset        # 24a y 24b; ⚠ base local compartida: avisar y no a la vez que otra sesión
npm run db:test
npm run db:types        # tras la migración; comprobar el diff de src/types/database.ts
npm run build
npm run test:e2e -- <specs tocados>   # solo los de stock/compra/confirmar; parar el vite preview del 4173 si cambia .env.local
```

## Acceptance Criteria (fase)
- [ ] La media mañana importada tiene una sola opción «Fruta»; confirmar no pide qué fruta fue.
- [ ] Con «Fruta» en «no hay», la compra dice «Fruta» con «Lo que te apetezca · unas N piezas…» y nada pide fruta concreta salvo las recetas que la nombran.
- [ ] La leche «a ojo» no sale al confirmar y baja solo con «Se acabó»; el abierto cuenta ½ en la compra.
- [ ] Gastar el culillo o dar por acabado un envase cuesta 1 toque.
- [ ] Tests, pgTAP, cobertura y build en verde en cada parte.

## Risks

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| **Fase 23 en paralelo** (otra sesión): `src/types/database.ts` regenerado por las dos | Alta | Conflicto de merge | Regenerar con `npm run db:types` tras rebasar, nunca resolver a mano; las dos migraciones van en `20261201…` (23) y `20261202…` (24) |
| Fase 23 toca `PlanPage.tsx` y quizá `dayMenu`/`dietOptions` | Media | Conflicto | La 24 **no toca** `PlanPage.tsx`, `planResolve.ts`, `dayMenu.ts` ni `dietOptions.ts`; si hiciera falta, parar y avisar |
| Timestamps de migración que se cruzan con la 23 | Baja | Orden de aplicación | 24a `20261202120000`, 24b `20261202130000`; aplicar en producción en orden de fusión |
| `Food.stockMode` obligatorio rompe muchos fixtures | Alta | Tiempo | Arreglar en `dietTestKit.ts`/`dayFixtures.ts` primero; los literales sueltos los marca el typecheck |
| Fusionar 24a sin la migración | Media | La app no carga (`fetchFoods` pide `stock_mode`) | `apply_migration` de `food_stock_mode` **antes** de fusionar (lo pide la principal) |
| `applyGenerics` colapsa algo que la dieta nombra | Media | Se pierde un alimento concreto | Solo colapsa opciones/alternativas **todas** del mismo grupo y nombres de grupo; tests con «piña con yogur» y yogures |
| Base local compartida | Media | Tests rotos de otra sesión | Avisar antes de `db:reset`/E2E; 24b y 24c en paralelo: solo 24b necesita `db:reset` |
| Ciclo de imports `stockView` ↔ `mealConsumption` (24c) | Media | Error de build | Constante `CULILLO_SHARE` en `stockView.ts` si hace falta |

## NOT Building
- Confirmación por persona de los culillos (fase 25).
- «Deshacer» de «Se acabó» (el servidor no revive envases vacíos).
- Cambios en `confirm_meal`, `undo_meal_confirmation`, `import_diet` o el esquema de Gemini.
- Gramos orientativos para los `presence` en el stock.
- Arreglar dietas que no sean «Plan semanal usuario 1».
