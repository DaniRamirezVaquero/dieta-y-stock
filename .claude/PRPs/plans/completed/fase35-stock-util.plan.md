# Plan: Fase 35 — Stock útil

## Summary
Saber de un vistazo si hay algo en casa y que el stock solo pida precisión donde la tiene: buscador «¿Tengo…?», lista por alimento con total y foto, ficha por alimento con «Usar», fracciones de ¼, «Repasar» usable, «Abierto dura» por alimento (aviso solo si se estropea) y «Cómo se gasta» propuesto al crear alimentos. **N3 en dos partes en serie** (B usa la ficha por alimento de A): A sin migración, B con migración `stock_open_days`.

## User Story
Como persona de la casa, quiero escribir «atún» en «Stock» y ver cuánto hay y dónde, gastar 200 g fuera del plan con un campo y que solo me avise de lo abierto que se estropea, para que el stock me ahorre trabajo en lugar de dármelo.

## Problem → Solution
«Stock» lista envases sueltos por sitio, sin buscador ni fotos; gastar algo fuera del plan obliga a ir envase a envase; cualquier abierto avisa a los 3 días (49 abiertos en producción, casi todos de despensa); las unidades no admiten «¼ aguacate» (hoy se ve «0,3 aguacate»). → Buscador y filas por alimento con foto; ficha del alimento con «Usar X»; `foods.open_days` decide el aviso; fracciones de ¼ en toda la app; propuesta automática de «Cómo se gasta» y «Abierto dura» al crear alimentos.

## Metadata
- **Complexity**: XL (dos partes)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 35 — Stock útil (decisiones del 03-12-2026 en el Decisions Log)
- **Estimated Files**: ~35

## Decisiones ya tomadas (no preguntar)
- **Sin pantalla de revisión** de 35D/G: los alimentos ya guardados los clasifica la sesión principal y los aplica en producción aparte. Este plan solo implementa la **propuesta automática al crear** alimentos y el dato `open_days`.
- **Fracciones de ¼ en ¼** (¼, ½, ¾, 1, 1¼…), mostradas siempre con glifo (`½`, `1½`), nunca «0,5».
- **Peso de la etiqueta**: fuera.
- Producción ya está bastante clasificada (44 verduras en `presence`, panes/leches/salsas `by_pack`); las cifras del PRD son antiguas.
- La categoría de `foods` solo es `protein | carb | other`: **no existe «fruta y verdura»**. La propuesta sale de comercio, categoría, nombre y producto de Mercadona.
- **Unidades caseras al confirmar** (32E) son de la fase 32: aquí solo se arregla cómo se **muestran** (vía `pluralizeUnit`) y se deja `parseAmount` listo para que la 32 lo use.

---

## UX Design (lectura P0: `DESIGN.md`, `PRODUCT.md`)

### Antes
```
Stock                      [✓][🧾][+]
[Despensa|Nevera|Congelador]
Envases abiertos
 Jamón serrano  [Abierto hace 5 días]   320 g
 Jamón serrano                           310 g
Cerrados
 Atún al natural                        ~2,5 latas
```
### Después
```
Stock                      [✓][🧾][+]
[🔍 ¿Tengo…?                      ✕]
[Despensa|Nevera|Congelador]          ← con texto en el buscador: todas las ubicaciones
 [foto] Jamón serrano       630 g     ← una fila por alimento (64 px de foto)
        nevera · 1 abierto
 [foto] Pechuga             1,4 kg
        nevera y congelador
 [icon] Leche               2 bricks
A ojo (hay o no hay)
 Aguacate  [Se acabó]
Sin resultados: «No tienes “atún”.  [Añadir al stock]»
```
Ficha del alimento (`/stock/alimento/:foodId`, nueva):
```
← Stock
[foto grande] Jamón serrano · 630 g
Usar  [−] [ 50 g ] [+]  [Usar]       ← en unidad de ración si la tiene, pasos de ¼
Envases
 Nevera · abierto hace 2 días · gástalo antes del viernes   320 g  →  StockItemPage
 Nevera · cerrado                                           310 g  →
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Stock, cabecera | Solo filtro por sitio | Buscador «¿Tengo…?» que busca en todos los sitios | Texto conservado con `usePersistedState('stock:search', '')` |
| Stock, filas | Un envase por fila | Un alimento por fila: foto, total, sitios, nº abiertos | Platos preparados y «a ojo» siguen con su sección |
| Tocar una fila | Ficha del envase | Ficha del alimento (con un solo envase: igual, a la ficha del alimento) | Los envases enlazan a `StockItemPage` |
| Gasto fuera del plan | Envase a envase en «Repasar» | «Usar X» en la ficha del alimento | RPC atómica (parte B) |
| Unidades | «0,3 aguacate» | «¼ aguacate», «1½ plátanos» | `pluralizeUnit` |
| Repasar | Sin buscador; «1.250 g» se sale de la caja | Buscador; caja que crece sin pisar −/+ | `/impeccable critique` 390 px claro/oscuro |
| Abiertos | Aviso calabaza a los 3 días, todos | Solo perecederos (`open_days`), con fecha límite; el resto, nota «usa el abierto» | Notificaciones igual (parte B) |
| Envase abierto por error | No se puede deshacer | «Está cerrado» en la ficha del envase | Parte B |

---

## Mandatory Reading
| Priority | File | Why |
|---|---|---|
| P0 | `DESIGN.md`, `PRODUCT.md` | Tokens, recipientes, 44 px, `tabular-nums` |
| P0 | `.claude/rules/stock-y-compra.md` | Modelo de stock (libro de movimientos, RPC, `presence`, `by_pack`) |
| P0 | `src/pages/stock/StockPage.tsx`, `StockRow.tsx`, `useStockData.ts` | Pantalla a cambiar |
| P0 | `src/lib/stockView.ts` | `stockSections`, `stockQuantityText`, `displayUnit`, `stockNotices`, `isLongOpen` |
| P0 | `src/lib/text.ts` (`pluralizeUnit`, `normalizeSearch`), `src/lib/nutrition.ts` (`formatNumber`, `parseDecimal`) | Fracciones |
| P1 | `src/pages/stock/ReviewStockPage.tsx`, `ReviewRow.tsx` (caja `w-[4.75rem]` línea ~69), `PresenceReviewRow.tsx`, `src/lib/stockReview.ts` | Parte A-H |
| P1 | `src/pages/stock/StockItemPage.tsx` | Ficha del envase («Está cerrado», cantidad con unidad) |
| P1 | `src/lib/foodAppearances.ts` (`matchFoods`), `src/lib/foodNames.ts` (`nameTokens`) | Búsqueda tolerante por prefijo de palabra |
| P1 | `src/components/ProductThumb.tsx`, `src/pages/shopping/ShoppingRow.tsx` (`THUMB_SIZE` 56) | Fila con foto de la 31 |
| P1 | `src/lib/usePersistedState.ts` | Estado conservado |
| P1 (B) | `supabase/migrations/20261202120000_food_stock_mode.sql` (`save_food` v7), `20261205130000_meal_person_confirm.sql` (`private.consume_food`), `20261120120000_push_fcm.sql` (`claim_due_notifications`, líneas ~82–fin), `supabase/functions/_shared/notifications.ts` | Parte B |
| P1 (B) | La última definición de `public.import_diet` (`grep -ln "function public.import_diet" supabase/migrations/*.sql \| tail -1`), `src/lib/dietImport.ts` (líneas ~170–250) | Propuesta al importar |
| P1 (B) | `src/lib/foods.ts` (`Food`, `FoodDraft`, `emptyFoodDraft`, `fetchFoods`, payload de `save_food`), `src/pages/catalog/FoodFields.tsx`, `FoodFormPage.tsx`, `QuickFoodForm.tsx` | Campos nuevos y propuesta |
| P2 | `src/pages/today/StockNotices.tsx`, `src/pages/TodayPage.tsx:247`, `src/pages/today/CookingCardPage.tsx:188` | Avisos de abiertos |

## Patterns to Mirror
- **Estado conservado**: `const [category, setCategory] = usePersistedState<CategoryFilter>('catalog:foodsCategory', 'all', { parse })` (`FoodsPage.tsx:93`). Solo UI, nunca datos personales.
- **Búsqueda**: `matchFoods(foods, query)` — todas las palabras escritas son prefijo de alguna palabra del nombre (`nameTokens` normaliza tildes).
- **RPC de stock**: `security definer`, `set search_path = ''`, primero `if not (select private.is_household_member(hid)) then raise exception 'not_member'`, `revoke execute … from public, anon; grant … to authenticated`. Errores como texto (`invalid_stock`, `not_found`) traducidos en `catalogErrorMessage`.
- **Cliente RPC**: `const { error } = await supabase.rpc(...); return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data, error: null }` (`src/lib/stock.ts`).
- **Redefinir una función grande**: copiar la última definición íntegra y comentar «vN: la v(N−1) íntegra, más …» (`food_stock_mode.sql:51`).
- **Fila recipiente**: `rounded-card bg-card shadow-recipiente dark:ring-1 dark:ring-border`, enlace `min-h-12` con `focus-visible:outline-2 …` (`StockRow.tsx`).
- **Tests**: Vitest + Testing Library (happy-dom), tests junto al fichero (`*.test.ts(x)`); SQL con pgTAP en `supabase/tests/*.test.sql` (mirar `food_presence.test.sql`, `set_food_store.test.sql`).

---

## Reparto
| Tarea | Quién | Ficheros que puede escribir | Hecho cuando |
|---|---|---|---|
| A1 `fractions.ts` (+ tests) | Codex | `src/lib/fractions.ts`, `src/lib/fractions.test.ts` | Tests de la tabla de A1 en verde; sin tocar otros ficheros |
| B2 `stockDefaults.ts` (+ tests) | Codex | `src/lib/stockDefaults.ts`, `src/lib/stockDefaults.test.ts` | Tests de la tabla de B2 en verde |
| Resto de A y B, integración, revisión de lo de Codex | Sonnet (sesión de cada parte) | Todo lo demás | Validación completa |
| Migración, RPC, SQL, commits, push | Sonnet (nunca Codex) | `supabase/**` | `db:test` en verde |
| Clasificación de los alimentos ya guardados en producción | Principal (Opus) | Solo datos de producción | Repasado con usuario 1 |

Codex: `codex exec --sandbox workspace-write --skip-git-repo-check "<tarea>"`, con la tabla de casos de este plan como contrato. Si falla o no tiene cuota, lo hace Sonnet y se anota.

---

# PARTE A — Pantallas de Stock y fracciones (sin migración)

### A1. Fracciones (`src/lib/fractions.ts`, puro) — Codex
- `QUARTER = 0.25`; tolerancia `0.01`.
- `roundToQuarter(n: number): number`.
- `isQuarter(n): boolean` — `n` es múltiplo de ¼ con la tolerancia.
- `formatQuarter(n: number): string | null` — si `isQuarter(n)`: entero → `formatNumber(n)`; fracción → `{entero si >0}{glifo}` con glifos `¼ ½ ¾` («¼», «1½», «2¾»); si no es múltiplo de ¼ → `null`.
- `parseAmount(text: string): number | null` — acepta `"2"`, `"0,5"`, `"0.5"`, `"½"`, `"1½"`, `"1 ½"`, `"1/2"`, `"1 1/2"`, `"3/4"`; espacios alrededor; devuelve `null` para vacío, negativo, `"1/0"`, texto. Para decimales usa `parseDecimal` de `@/lib/nutrition`.
- `stepQuarter(n: number, dir: 1 | -1, min = QUARTER): number` — avanza al siguiente múltiplo de ¼ (desde 0,3 con +1 → 0,5; con −1 → 0,25), nunca por debajo de `min`.

| Test | Input | Expected |
|---|---|---|
| formatQuarter fracción | 0.25 / 0.5 / 0.75 | «¼» / «½» / «¾» |
| mixto | 1.5 / 2.75 | «1½» / «2¾» |
| entero | 2 | «2» |
| no múltiplo | 0.3 | null |
| tolerancia | 0.2501 | «¼» |
| parseAmount | «1 1/2», «1½», «½», «0,75» | 1.5, 1.5, 0.5, 0.75 |
| parseAmount inválido | «», «abc», «1/0», «-1» | null |
| stepQuarter | (0.3, +1) / (0.3, −1) / (0.25, −1) | 0.5 / 0.25 / 0.25 |

### A2. `pluralizeUnit` con fracciones (`src/lib/text.ts`)
- Si `formatQuarter(count)` no es null, úsalo en lugar de `formatNumber(count)`. Singular cuando `count <= 1` («½ aguacate», «¾ aguacate», «1 aguacate»); plural cuando `> 1` («1½ plátanos»).
- GOTCHA: hoy `count === 1` es la única singular; `0.5` pasaba a plural. Revisa los tests de `text.test.ts` y los snapshots/aserciones que esperaban «0,5 …» o «0,3 …» (`grep -rn "0,5 \|0,3 \|0,25" src --include=*.test.*`).
- `stockQuantityText` (`stockView.ts`): con unidad, redondea a ¼ (`roundToQuarter`) en lugar de a 0,1; `~` si no era exacto («~2½ latas»).
- Test de regresión: «¼ aguacate» (antes «0,3 aguacate»).

### A3. Entrada de cantidades con fracciones
- `OwnItemRow.tsx` (opciones propias, cantidad en unidades) y `StockItemPage.tsx` (`parseQuantity`): `parseAmount` en lugar de `parseDecimal` cuando la cantidad va en unidades; el valor inicial en unidades con `formatQuarter` si es múltiplo de ¼.
- No toques `ConfirmMealForm`/`ConsumptionLineRow` (fase 32).

### A4. Lista por alimento (`src/lib/stockView.ts`, puro)
- `type FoodStockGroup = { foodId: string; food: Food | undefined; name: string; items: StockItem[]; total: number; locations: StorageLocation[]; opened: number }`.
- `groupByFood(items: StockItem[], nameOf): FoodStockGroup[]` — solo envases de alimento (`dishId === null`) con `quantity > 0`; agrupa por `foodId`; `locations` en orden nevera, despensa, congelador; ordenado por nombre (`COLLATOR`).
- `groupQuantityText(group): string` — `by_pack` con unidad de compra (o envase de Mercadona): nº de envases («2 bricks», vía `pluralizeUnit`); si no, `stockQuantityText` sobre la suma (`{...items[0], quantity: total}`).
- `groupPlaceText(group): string` — «nevera», «nevera y congelador», «despensa, nevera y congelador»; añade « · 1 abierto» / « · 2 abiertos» si `opened > 0`.
- Platos preparados: siguen por envase en su sección.
- Tests: dos envases del mismo alimento en dos sitios → una fila, total, «nevera y congelador»; envase a 0 no sale; `by_pack` cuenta envases.

### A5. `StockPage` con buscador y filas por alimento
- Buscador arriba (input `type="search"`, `aria-label="¿Tengo…?"`, placeholder «¿Tengo…?», botón ✕ de 44 px para vaciar). Estado: `usePersistedState('stock:search', '', { parse: isString })`.
- **Sin texto**: como hoy, por sitio (`Segmented`), pero las secciones «Envases abiertos» y «Cerrados» se sustituyen por **una lista por alimento** del sitio elegido (`groupByFood` filtrando envases del sitio; los totales y sitios de la fila son de **ese** sitio). Se mantienen «Platos preparados» y «A ojo (hay o no hay)».
- **Con texto**: se oculta el `Segmented`; `matchFoods` sobre los alimentos con stock (grupos de **todos** los sitios, totales de toda la casa), los `presence` que hay y los platos preparados. Sin resultados: tarjeta «No tienes “{texto}”.» con botón «Añadir al stock» → `ROUTES.newStock` (si es fácil, con el nombre de prefill; si no, sin él).
- `FoodStockRow` (nuevo, `src/pages/stock/FoodStockRow.tsx`): enlace a la ficha del alimento; `ProductThumb` de 64 px (`food.mercadonaProduct?.thumbnailUrl`, `fallback="icon"` para que no baile la lista); nombre `text-body font-[650]`, debajo `groupPlaceText` en `text-label text-muted-foreground`; cantidad a la derecha `text-quantity tabular-nums`; si es `by_pack`, insignia «A ojo» como ahora. 4–5 filas visibles en 390 px.
- «Se acabó» de `by_pack` se queda en la ficha del alimento (no en la fila agrupada).
- `PresenceRow` gana la foto (mismo hueco de 64 px).
- Subtítulo de cabecera: igual (`stockSummary`).

### A6. Ficha del alimento (`/stock/alimento/:foodId`, nueva)
- `ROUTES` + `stockFoodPath(foodId)` en `src/routes/paths.ts`; ruta en el router junto a las de stock (mira dónde se registra `stockItemPath`).
- `StockFoodPage.tsx`: `BackLink` a Stock (conserva `?sitio=`), foto grande (96 px), nombre, total y sitios; sección «Envases» con una fila por envase (sitio, estado abierto/cerrado con `openedText`, cantidad) que enlaza a `stockItemPath(id)`; los `by_pack` con su «Se acabó» por envase (reutiliza `ConfirmFinish`/`useFinish` como `StockPage`).
- Un alimento sin envases (todo gastado): «Ya no queda en casa.» + enlace a añadir.
- Hueco reservado arriba para «Usar» (lo añade la parte B).

### A7. «Repasar» usable (H)
- Buscador igual que A5 (`usePersistedState('stockReview:search', '')`) que filtra filas por nombre con `matchFoods` (sobre `{ name }` de cada fila); con texto, todas las ubicaciones.
- Cantidad: la caja deja de ser fija (`min-w-[4.75rem]` en lugar de `w-[4.75rem]`, `whitespace-nowrap`) y los −/+ mantienen 44 px; si la fila no cabe a 390 px con «1.250 g» o «Se acabó», baja la cantidad a `text-body font-[650]` en lugar de partir. Test: con «1.250 g» los botones siguen en la misma fila (comprobar en la preview, no en happy-dom).
- Foto de 48 px en `ReviewRow` y `PresenceReviewRow` (mismo `ProductThumb`).
- `/impeccable critique` de `/stock/revisar` a 390 px claro y oscuro; aplicar P0 y P1.

### Validación de la parte A
`npm run typecheck`, `npm run lint`, `npm test`, `npm run test:coverage`, `npm run build`; E2E solo de los specs de stock tocados (`grep -ln "stock" e2e/*.spec.ts`). Preview a 390 px claro y oscuro de `/stock`, `/stock/alimento/:id`, `/stock/revisar`. `/impeccable critique` de `/stock` y de la ficha nueva (pantalla nueva): P0 y P1.

### Cierre de la parte A
- Regla `.claude/rules/stock-y-compra.md`: viñeta «Stock útil, parte A (fase 35)» con `groupByFood`, la ficha por alimento, el buscador y `fractions.ts` (`parseAmount` listo para la 32E).
- PRD: la fase sigue `in-progress` (la cierra la parte B). PR: `feat(stock): search, per-food rows with photo and quarter fractions (phase 35, part A)`.

---

# PARTE B — Abierto dura, Usar, Está cerrado y propuesta al crear (migración `stock_open_days`)

### B1. Migración `supabase/migrations/20261210120000_stock_open_days.sql`
1. `alter table public.foods add column open_days smallint check (open_days is null or open_days between 1 and 365);` — null = no caduca al abrirse. Si `authenticated` lee columnas concretas de `foods` (mira grants en `food_stock_mode.sql`/`household_items.sql`), añade el grant.
2. **`save_food` v8**: la v7 íntegra (de `20261202120000_food_stock_mode.sql`, o la última si alguna migración posterior la redefine: `grep -ln "function public.save_food" supabase/migrations/*.sql | tail -1`) más `open_days`: al insertar `nullif(food->>'open_days','')::smallint`; al actualizar, clave ausente = no tocar, presente y vacía = null.
3. **`import_diet`**: la última definición íntegra, más `stock_mode` y `open_days` de cada alimento nuevo (claves opcionales; ausentes = `weighed` y null).
4. **`use_food_stock(hid uuid, food uuid, grams numeric) returns numeric`** (`security definer`): `not_member`; `grams` null o ≤ 0 o > 100000 → `invalid_stock`; el alimento debe ser de la casa y `stock_mode in ('weighed','by_pack')` → si no, `invalid_stock`; devuelve `private.consume_food(hid, food, grams, null, null, (select auth.uid()), null)` (lo que de verdad salió; menos si no había tanto). Comprueba que `consume_food` funciona con `d`/`m` null (no rompe `stock_movements_for_user_meal`: `for_user` va null). Es un `consume` manual: `undo_meal_confirmation` ya lo trata como tocar el envase (comportamiento esperado).
5. **`close_stock(hid uuid, item uuid) returns void`** (`security definer`): `not_member`; envase de la casa con `opened_on is not null` → `opened_on = null`; si no existe o no está abierto → `not_found`. No fusiona con otros envases.
6. **`claim_due_notifications`**: la de `20261120120000_push_fcm.sql` íntegra (o la última que la redefina), con un solo cambio en el bloque de abiertos: `join … f` con `f.open_days is not null` y el item `jsonb_build_object('type','opened', 'name', …, 'location', …, 'opened_on', l.opened_on, 'open_days', f.open_days)`.
7. Tests pgTAP `supabase/tests/stock_open_days.test.sql`: `open_days` se guarda y se borra con `save_food`; `use_food_stock` gasta primero el abierto, devuelve lo que salió, rechaza `presence`, otra casa (`not_member`) y cantidades inválidas; `close_stock` cierra y rechaza un cerrado; `claim_due_notifications` no incluye un abierto con `open_days` null y sí uno con valor (mira `notifications_rls.test.sql` para montar el caso).
8. `npm run db:reset` (la base local es compartida: que no haya otra sesión con `db:reset` o E2E en marcha), `npm run db:test`, `npm run db:types`.

### B2. Propuesta al crear (`src/lib/stockDefaults.ts`, puro) — Codex
```ts
type StockDefaultsInput = {
  name: string
  category: FoodCategory          // 'protein' | 'carb' | 'other'
  store: StoreKind                // 'greengrocer' | 'butcher' | 'mercadona' | 'other'
  location: StorageLocation       // 'pantry' | 'fridge' | 'freezer'
  household?: boolean
  product?: { approx: boolean } | null
}
export function proposeStockMode(input): FoodStockMode
export function proposeOpenDays(input): number | null
export const FRIDGE_OPEN_DAYS = 4
```
`proposeStockMode`, en este orden:
1. `household` → `'presence'`.
2. `product?.approx` → `'by_pack'` (jamón serrano y embutido de corte, quesos en cuña).
3. `category === 'protein'` → `'weighed'`.
4. Nombre (normalizado con `normalizeSearch`) que empieza por `pan ` o es `pan`, o contiene `leche`, `bebida de`, `kefir`, `zumo`, `salsa`, `ketchup`, `mayonesa`, `mostaza`, `alioli`, `pesto`, `vino`, `gazpacho`, `salmorejo` → `'by_pack'`.
5. `category === 'carb'` → `'weighed'` (patata, boniato, arroz, pasta).
6. `store === 'greengrocer'` y `location !== 'freezer'` → `'presence'` (fruta y verdura en pieza).
7. Si no → `'weighed'`.

`proposeOpenDays`: `household` o `location !== 'fridge'` → `null`; nevera → `FRIDGE_OPEN_DAYS`; salsas por nombre (las de la regla 4) → `null` aunque estén en la nevera.

| Test | Input | Expected |
|---|---|---|
| verdura | Calabacín, other, greengrocer, fridge | presence / 4 |
| fruta despensa | Plátano, other, greengrocer, pantry | presence / null |
| patata | Patata, carb, greengrocer, pantry | weighed / null |
| pechuga | protein, butcher, fridge | weighed / 4 |
| jamón aprox | Jamón serrano, protein, mercadona, fridge, approx | by_pack / 4 |
| pan | Pan de centeno, carb, mercadona, pantry | by_pack / null |
| leche | Leche desnatada, other, mercadona, pantry | by_pack / null |
| mayonesa | Mayonesa, other, mercadona, fridge | by_pack / null |
| arroz | carb, mercadona, pantry | weighed / null |
| congelado | Brócoli congelado, other, greengrocer, freezer | weighed / null |

### B3. Cliente de alimentos
- `Food.openDays: number | null`, `FoodDraft.openDays: string` ('' = no caduca), `FoodDraft.stockModeTouched?: boolean` y `openDaysTouched?: boolean`; `fetchFoods` lee `open_days`; payload de `save_food` envía `open_days`. Fixtures de tests: añade `openDays: null` donde se construye `Food` (`grep -rln "stockMode: 'weighed'" src`).
- **Al crear** (`FoodFormPage` en modo nuevo, `QuickFoodForm`, revisión de la importación en `dietImport.ts`): mientras la persona no toque «Cómo se gasta» / «Abierto dura», se recalculan con `proposeStockMode`/`proposeOpenDays` al cambiar nombre, categoría, comercio, sitio o producto (`product.approx` de `MercadonaProduct`). Al editar un alimento existente **no** se propone nada.
- `dietImport.ts`: los alimentos nuevos salen con la propuesta (en lugar de `stockMode: 'weighed'` fijo) y `import_diet` recibe `stock_mode` y `open_days`.
- `FoodFields`: campo «Abierto dura» (días, `inputMode="numeric"`, vacío = «No caduca al abrirse»; texto de ayuda «Solo avisa de lo abierto que se estropea»), oculto si `stockMode === 'presence'` o producto de la casa.

### B4. Avisos de abiertos
- `stockView.ts`: sustituye `OPEN_WARNING_DAYS`/`isLongOpen` por `openState(openedOn: string, openDays: number | null, today: string): { perishable: boolean; deadline: string | null; urgent: boolean }` — `deadline = openedOn + openDays` (usa los helpers de `@/lib/dates`); `urgent` = `today >= deadline − 1 día`. Texto `openDeadlineText(deadline, today)`: «gástalo hoy», «gástalo mañana», «gástalo antes del viernes» (día de la semana si < 7 días), «gástalo antes del 12 dic».
- Insignia de abierto (`StockRow`/fila de envase de la ficha, `ReviewRow`, `StockItemPage`): `warning` solo si `perishable && urgent`; con perecedero, añade la fecha límite.
- `StockNotice` `kind: 'opened'` gana `perishable` y `deadline`. `StockNotices.tsx`: perecedero → el aviso calabaza actual con «abierto hace 2 días · gástalo antes del viernes»; no perecedero → nota discreta `text-label text-muted-foreground` «Usa el abierto» junto al ingrediente, sin color de aviso.
- Notificaciones: `supabase/functions/_shared/notifications.ts` — el item `opened` lleva `open_days`; texto «Abierto: tomate frito (en la nevera, hace 2 días, gástalo antes del viernes).». Tests del módulo (`*.test.ts` junto a él o los que existan) actualizados. **Hace falta desplegar** `send-notifications` (lo hace la principal).

### B5. «Usar» en la ficha del alimento
- `useFoodStock(householdId, foodId, grams): Promise<Result<number>>` en `src/lib/stock.ts` (RPC `use_food_stock`).
- En `StockFoodPage` (A6), arriba: «Usar» con −/+ y campo; en unidad de ración si el alimento la tiene (`displayUnit`; pasos de ¼ con `stepQuarter`, valor inicial 1 ud.; texto con `formatQuarter`, entrada con `parseAmount`), si no en gramos (paso `purchaseStepG` o 50 g; inicial 50 g). Botón «Usar». Al terminar: aviso «Usados 200 g de pechuga.»; si salió menos: «Solo quedaban 120 g: apuntado lo que había.»; recarga. Solo para `weighed` y `by_pack`.
- Zonas táctiles ≥ 44 px; error de la RPC en `role="alert"`.

### B6. «Está cerrado»
- `closeStock(householdId, itemId)` en `src/lib/stock.ts`; en `StockItemPage`, si `item.openedOn !== null`, botón secundario «Está cerrado» (aclaración: «Por si se marcó abierto por error»). Tras guardar, recarga.

### Validación de la parte B
Lo de la parte A, más `npm run db:test`. Tests de regresión: un abierto de despensa ya no da aviso calabaza (antes sí); «¼ aguacate» en la tarjeta de la comida. Preview 390 px claro y oscuro de la ficha del alimento con «Usar», de un alimento nuevo en «Alimentos» (propuesta) y de «Hoy» con un abierto no perecedero.

### Cierre de la parte B (cierra la fase)
- PRD: fase 35 `complete` con enlace a este plan movido a `.claude/PRPs/plans/completed/`. 
- Regla `stock-y-compra.md`: viñeta «Stock útil, parte B (fase 35)» con `open_days`, `use_food_stock`, `close_stock`, la propuesta (`stockDefaults.ts`) y el despliegue: **`apply_migration` de `stock_open_days` antes de fusionar** (el cliente pide `open_days`) y **deploy de `send-notifications`**. Si toca, `notificaciones.md` con el cambio del aviso.
- PR: `feat(stock): open days, use from stock and stock mode proposal (phase 35, part B)`.

---

## NOT Building
- Pantalla de revisión única de 35D/G (decisión 03-12-2026).
- Peso de la etiqueta en productos de peso aproximado.
- Unidades caseras al confirmar (32E): solo se deja `parseAmount`.
- Fusionar envases en base de datos (cada compra sigue siendo un `stock_items`).
- Cambios en la lista de la compra.

## Validation Commands
```bash
npm run typecheck && npm run lint && npm test && npm run test:coverage && npm run build
npm run db:test          # parte B
npx playwright test e2e/<spec de stock tocado>
```
EXPECT: todo en verde; cobertura ≥ 80 %.

## Acceptance Criteria
- [ ] «¿hay atún?» se responde escribiendo «atún» en «Stock» (todas las ubicaciones).
- [ ] Una fila por alimento con total, sitios, abiertos y foto; los vacíos no salen.
- [ ] «¼ aguacate» y «1½ plátanos» en toda la app.
- [ ] Gastar 200 g de pollo fuera del plan cuesta un campo y un botón.
- [ ] Un abierto de despensa no avisa ni notifica; un tomate frito en la nevera avisa con fecha límite.
- [ ] Un alimento nuevo de frutería sale «hay / no hay»; uno de nevera, «Abierto dura 4 días».
- [ ] «Está cerrado» deshace un abierto.
- [ ] Repasar: buscador y cantidades largas sin pisar los botones.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Copiar mal `import_diet`/`claim_due_notifications`/`save_food` al redefinirlos | M | H | Copiar la última definición íntegra y diferenciar con `diff` contra ella; tests pgTAP |
| `pluralizeUnit` cambia textos en muchos tests | H | L | Revisar fallos uno a uno: solo deben cambiar los de unidades fraccionarias |
| Base local compartida con la sesión del cierre de la ola H | M | M | No lanzar `db:reset`/E2E a la vez; si está ocupada, pila aparte en 573xx (ver memoria «Supabase aislado») |
| Desplegar el cliente sin la migración | M | H | La principal aplica `stock_open_days` y despliega `send-notifications` antes de fusionar B |
