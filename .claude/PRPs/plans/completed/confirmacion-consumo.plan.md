# Plan: Confirmación de consumo (fase 9)

## Summary
Tras cada comida, la app propone la salida de stock con las cantidades de los dos y se confirma en 2 toques. Se puede ajustar lo que sale, marcar a una persona «fuera de casa» (con estimación ligera/normal/copiosa) o «me la salté» sin tocar el stock. Al confirmar se descuenta primero de los envases abiertos y de los platos preparados. Si hay que empezar un envase, queda abierto con su resto. Si en esa comida se cocina una tanda, se descuenta la tanda entera y las raciones que sobran entran como plato preparado. «Hoy» marca las comidas confirmadas, avisa de las pendientes de días anteriores y añade al resumen del día lo comido (kcal y macros) frente al objetivo. Una confirmación hecha por error se puede deshacer.

## User Story
Como usuario 1 (o su pareja), quiero confirmar lo que hemos comido con uno o dos toques, para que el stock refleje lo que queda en casa y sepa cuántas kcal llevo hoy de verdad.

## Problem → Solution
El stock solo baja si alguien lo ajusta a mano envase a envase. Las raciones preparadas de una tanda se meten a mano y el resumen del día solo enseña lo planificado. → Cada comida se confirma desde «Hoy» con una propuesta ya calculada. El servidor descuenta en orden (abiertos → nevera → despensa → congelador), abre y separa envases, apunta lo que faltaba y guarda las sobras de la tanda. El resumen del día suma lo confirmado.

## Metadata
- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 9 — Confirmación de consumo (en paralelo con la 8 y la 10)
- **Estimated Files**: ~24 (1 migración, 1 test pgTAP, 4 libs puras + tests, 1 página nueva + test, 6 actualizados, e2e, seed, docs)

## Decisiones (usuario, 12-11-2026)
1. **Tandas**: al confirmar la comida en la que se cocina una tanda se descuentan los ingredientes de **toda la tanda** y las raciones que sobran entran como plato preparado (nevera o congelador). Las comidas siguientes descuentan raciones del preparado.
2. **Pantalla propia**: «Hemos comido esto» en la tarjeta de «Hoy» abre `/comida/:date/:meal`, donde está la propuesta, el estado de cada persona y «Confirmar». Son 2 toques.
3. **Deshacer**: «Deshacer» en la tarjeta confirmada, con confirmación en línea. Borra la confirmación y sus salidas de stock. Se bloquea si las sobras de la tanda ya se han tocado. Los envases que se abrieron siguen abiertos.

---

## UX Design

### Before
```
┌ Hoy ─────────────────────────┐
│ usuario 1  plan 1980 / 2100 kcal│
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░             │
├──────────────────────────────┤
│ Almuerzo · 14:30 · Ahora     │
│ Lentejas con pollo           │
│ [usuario 1 180 g][Laura 120 g]  │
│ [ Ver ficha ]                │
└──────────────────────────────┘
 (el stock no baja solo)
```

### After
```
┌ Hoy ─────────────────────────┐        ┌ /comida/2026-11-03/lunch ────┐
│ ┌ Te faltan 2 comidas de ──┐ │        │ ‹ Hoy                        │
│ │ ayer por confirmar       │ │        │ Lentejas con pollo           │
│ │ Ayer · cena  ›           │ │        │ Almuerzo · martes 3 nov      │
│ └──────────────────────────┘ │        │ ┌ ¿Cómo fue? ──────────────┐ │
│ usuario 1  plan 1980/2100 kcal  │        │ │[▣La comimos][Fuera][Salt.]│ │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓░              │        │ │┌usuario 1────┐┌Laura─────┐  │ │
│ Comido 640 kcal · P 52 · H 70│        │ ││Comió esto││Fuera ▾   │  │ │
├──────────────────────────────┤        │ ││ 640 kcal ││Normal ▾  │  │ │
│ Almuerzo · 14:30 · Ahora     │        │ │└──────────┘│≈ 520 kcal│  │ │
│ Lentejas con pollo           │        │ │            └──────────┘  │ │
│ [usuario 1 180 g][Laura 120 g]  │        │ └──────────────────────────┘ │
│ [ Ver ficha ]                │        │ ┌ Sale del stock ──────────┐ │
│ [■ Hemos comido esto ]       │        │ │Pechuga de pollo  [180] g │ │
│   Fuera o saltada            │        │ │ del abierto de la nevera │ │
├──────────────────────────────┤        │ │Lentejas          [ 70] g │ │
│ Desayuno · 8:00              │        │ │ de la despensa           │ │
│ ✓ Confirmada · usuario 1 comió  │        │ │Zanahoria         [ 80] g │ │
│   esto · Laura fuera (normal)│        │ │ faltan 30 g (calabaza)   │ │
│   [Deshacer]                 │        │ └──────────────────────────┘ │
└──────────────────────────────┘        │ ┌ Cocinas la tanda ────────┐ │
                                        │ │Salen 6 raciones: 2 para  │ │
                                        │ │hoy y 4 para guardar.     │ │
                                        │ │[Nevera][▣Congelador]     │ │
                                        │ └──────────────────────────┘ │
                                        │ [■■■■■■ Confirmar ■■■■■■■]   │
                                        └──────────────────────────────┘
```
Si nadie come (todos fuera o saltada), «Sale del stock» se sustituye por «¿Congelas lo fresco?» con un `CheckboxRow` por cada envase de la nevera de los alimentos de esa comida y por cada plato preparado de esa comida que esté en la nevera. Al guardar, los marcados pasan al congelador.

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Tarjeta de comida en «Hoy» (sin confirmar, ya en hora) | Solo «Ver ficha» | Botón primario «Hemos comido esto» y enlace «Fuera o saltada» | En hora = día anterior a hoy, o hoy desde 30 min antes de su hora. No sale en comidas libres ni sin opción |
| Tarjeta confirmada | — | Bloque neutro «Confirmada · …» con el estado de cada persona y el botón «Deshacer» (confirmación en línea, como `ConfirmDelete`) | Si faltó stock, debajo va un aviso en calabaza: «Faltaban 30 g de zanahoria» |
| Cabecera de «Hoy» | — | Tarjeta «Te faltan N comidas por confirmar» con enlaces a esos días (solo días anteriores, hasta 3 días atrás) | Neutra, sin calabaza |
| Resumen del día | «plan X / Y kcal» | Debajo de la barra: «Comido 640 kcal · P 52 · H 70 · G 20» por persona, si tiene algo confirmado ese día | Cifras tabulares |
| `/comida/:date/:meal` | — | Pantalla nueva | Confirmar = 2 toques; fuera de casa = 2 toques (enlace «Fuera o saltada» + «Guardar»); saltada = 3 |
| Stock | Platos preparados solo a mano | Las sobras de una tanda entran solas al confirmar | Siguen saliendo en «Platos preparados» |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 142-303 | Tokens, «Comida» (componente de firma), botón primario único por recipiente, «Aviso», dos personas lado a lado |
| P0 | `PRODUCT.md` | all | Voz («Hemos comido esto»), confirmar en ≤ 2 toques |
| P0 | `supabase/migrations/20261111130000_stock.sql` | all | Libro de movimientos, RPC `security definer`, `locked_stock_item`, `stock_quantity`, checks de `delta` |
| P0 | `supabase/migrations/20261112120000_open_keeps_list_week.sql` | all | `open_stock` vigente (separa un envase de un lote y copia `list_week`) |
| P0 | `supabase/migrations/20261102170000_meal_plan.sql` | 20-32, 102-120 | `plan_away` sin FK directa a `households` (PGRST201) y `plan_entries_valid` |
| P0 | `src/lib/shoppingNeeds.ts` | all | Cómo se suman las necesidades de una comida (principales, fijos por ración/tanda, batido, platos preparados): la propuesta de consumo es su versión para una sola comida |
| P0 | `src/lib/stockView.ts` | all | `stockNotices`, `LOCATION_FROM/IN`, `displayUnit`, `stockQuantityText` |
| P0 | `src/lib/dayView.ts`, `src/lib/today.ts` | all | `DayView`, `DayPerson`, `fetchDayData` |
| P0 | `src/pages/TodayPage.tsx`, `src/pages/today/MealCard.tsx`, `src/pages/today/DaySummary.tsx` | all | Dónde va lo nuevo de «Hoy» |
| P1 | `src/pages/today/CookingCardPage.tsx` (+ test) | all | Página por `:date/:meal` con `useDayPortions`, `BackLink`, `PageHeader`, carga y error |
| P1 | `src/lib/dayPortions.ts` | 1-100, 186-196, 351-412 | `MealPortion.macros` incluye el batido; `MEAL_WEIGHT`, `weightOf`; `fixedLines` |
| P1 | `src/lib/stock.ts` | all | Patrón de wrappers RPC con `Result` y `catalogErrorMessage` |
| P1 | `src/lib/plan.ts` | 1-60 | `fetchPlanRecords` (las tandas vienen recortadas a la semana) |
| P1 | `src/lib/cookingCard.ts` | all | `mergeMains`, textos de cantidad |
| P1 | `src/pages/catalog/ConfirmDelete.tsx`, `src/components/CheckboxRow.tsx`, `src/components/Segmented.tsx`, `src/components/NativeSelect.tsx`, `src/components/Field.tsx` | all | Componentes que se reutilizan |
| P1 | `supabase/tests/stock_rls.test.sql` | 1-80 | Estructura pgTAP (login, casas A y C, `pg_temp`) |
| P2 | `src/test/dayData.ts`, `src/test/dayFixtures.ts` | all | Fixtures de día (DAY = martes 3 nov, usuario 1 u1 y Laura u2) |
| P2 | `e2e/stock.spec.ts`, `e2e/helpers.ts` | all | E2E con alta, casa y dieta desde el lunes actual |
| P2 | `supabase/seed.sql` | 100-150 | Stock de demo |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| Playwright clock | https://playwright.dev/docs/clock | `await page.clock.setFixedTime(new Date('…T22:00:00'))` antes de `goto` para que todas las comidas de hoy estén «en hora» en el E2E |
| PL/pgSQL `FOR … IN SELECT … FOR UPDATE` | Docs de Postgres, «Looping Through Query Results» | Se puede bloquear dentro del bucle; el `ORDER BY` fija el orden de consumo |

No hace falta más investigación externa: todo lo demás son patrones del proyecto.

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/stock.ts:96-106 — wrappers RPC: verbo + objeto, hid como primer parámetro, Result<T>
export async function addStock(householdId: string, entry: StockEntry): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('add_stock', { hid: householdId, entry: entryPayload(entry) })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data, error: null }
}
```
Rutas en español (`/comida/:date/:meal`), helpers `xxxPath` en `src/routes/paths.ts`, tipos en inglés, textos de la interfaz en español.

### ERROR_HANDLING
```ts
// SOURCE: src/lib/catalogErrors.ts:7-30 — las RPC lanzan claves cortas; el cliente las traduce
['invalid_stock', 'Esa cantidad no vale. Revisa los datos e inténtalo de nuevo.'],
['stock_changed', 'Esa compra ya se ha tocado en el stock: ajústala desde Stock.'],
```
```sql
-- SOURCE: supabase/migrations/20261111130000_stock.sql:128-138 — casts envueltos para devolver la clave propia
begin
  fid := nullif(entry->>'food_id', '')::uuid;
  ...
exception when others then
  raise exception 'invalid_stock';
end;
```
En la UI: `role="alert"` con `text-destructive` y botón «Reintentar» (`TodayPage.tsx:137-146`). Nunca errores en silencio: si falla mover a congelador tras guardar, se muestra el error y no se navega.

### LOGGING_PATTERN
El proyecto no registra en consola desde el cliente (regla: sin `console.log`). Los errores llegan al usuario como mensajes. No se añade logging.

### REPOSITORY_PATTERN (RPC security definer)
```sql
-- SOURCE: supabase/migrations/20261111130000_stock.sql:198-217
create function public.move_stock(hid uuid, item uuid, to_location public.storage_location) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.stock_items;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  r := private.locked_stock_item(hid, item);
  ...
  insert into public.stock_movements (household_id, item_id, kind, delta, from_location, to_location, user_id)
  values (hid, item, 'move', 0, r.location, to_location, (select auth.uid()));
end;
$$;
-- y después: revoke execute … from public, anon; grant execute … to authenticated;
```

### SERVICE_PATTERN (lógica pura + loader)
```ts
// SOURCE: src/lib/shoppingNeeds.ts:44-55 — función pura con entrada tipada, sin mutar (mapas nuevos)
export function computeNeeds({ days, batches, prepared, today }: NeedsInput): NeedsResult {
  const acc = new Accumulator()
  const servingsLeft = new Map(prepared)
```
La página solo orquesta; los cálculos van en `src/lib/*.ts` puros y testeados.

### TEST_STRUCTURE
```ts
// SOURCE: src/pages/today/CookingCardPage.test.tsx:8-34
const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchDayData: vi.fn() }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
}))
function setup(url: string) {
  const router = createMemoryRouter([{ path: '/', element: <p>Pantalla Hoy</p> }, { path: '/ficha/:date/:meal', element: <CookingCardPage /> }], { initialEntries: [url] })
  render(<RouterProvider router={router} />)
  return router
}
```
```ts
// SOURCE: src/lib/stockView.test.ts:17-29 — fábrica de StockItem con overrides
function item(extra: Partial<StockItem> = {}): StockItem {
  return { id: 's1', foodId: FOODS.pollo.id, dishId: null, location: 'fridge', openedOn: null, listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity: 500, ...extra }
}
```
pgTAP: `begin; … select plan(N); … pg_temp.login(uid) …; select * from finish(); rollback;` (ver `supabase/tests/stock_rls.test.sql`).

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261113140000_meal_confirmations.sql` | CREATE | Tablas, columnas de enlace en `stock_movements`, RPC `confirm_meal` / `undo_meal_confirmation`, helpers de consumo, `open_stock` sobre el helper común |
| `supabase/tests/meal_confirmations.test.sql` | CREATE | RLS, orden de consumo, apertura, faltas, tandas, deshacer, casas cruzadas |
| `src/types/database.ts` | UPDATE (regenerar) | `npm run db:types` |
| `src/lib/mealLogs.ts` (+ test) | CREATE | Tipos, `fetchMealConfirmations`, `confirmMeal`, `undoMealConfirmation` |
| `src/lib/mealConsumption.ts` (+ test) | CREATE | Propuesta de salida pura (comida normal, preparado, tanda), asignación por envase para los textos |
| `src/lib/mealIntake.ts` (+ test) | CREATE | Macros por persona y estado; suma del día |
| `src/lib/pendingMeals.ts` (+ test) | CREATE | `isConfirmable`, comidas pendientes de días anteriores y su loader |
| `src/lib/plan.ts` (+ test) | UPDATE | `fetchBatchPlan(householdId, batchId)`: todas las comidas de la tanda y las ausencias de esas fechas |
| `src/lib/dayPortions.ts` | UPDATE | Exportar `mealWeight` (hoy `weightOf` privado) |
| `src/lib/dayView.ts` | UPDATE | `DayPerson.profile`; `DayView.confirmations` |
| `src/lib/today.ts` | UPDATE | `DayData.confirmations` (obligatorio: si falla, falla el día) |
| `src/test/dayData.ts` | UPDATE | `confirmations: []` por defecto |
| `src/lib/catalogErrors.ts` | UPDATE | `invalid_confirmation`, `already_confirmed`, `meal_confirmations_pkey`, `confirmation_changed` |
| `src/routes/paths.ts`, `src/routes/router.tsx` | UPDATE | `ROUTES.confirmMeal`, `confirmMealPath`, `todayPath` |
| `src/pages/today/ConfirmMealPage.tsx` (+ test) | CREATE | Pantalla de confirmación |
| `src/pages/today/MealConfirmation.tsx` | CREATE | Pie de la tarjeta: botón, estado confirmado, deshacer y faltas |
| `src/pages/today/PendingMeals.tsx` | CREATE | Tarjeta «Te faltan N comidas por confirmar» |
| `src/pages/today/MealCard.tsx` | UPDATE | Montar `MealConfirmation` |
| `src/pages/today/DaySummary.tsx` | UPDATE | Línea «Comido …» |
| `src/pages/TodayPage.tsx` (+ test) | UPDATE | Pasar confirmaciones y `now`, recargar al deshacer, montar `PendingMeals` |
| `e2e/consumption.spec.ts` | CREATE | Flujo completo a 390 px |
| `supabase/seed.sql` | UPDATE | Desayuno de ayer confirmado para los dos |
| `CLAUDE.md` | UPDATE | Nota de la fase 9 (consumo) |
| `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md` | UPDATE | Fase 9 `in-progress` + enlace al plan |

## NOT Building

- Resumen **semanal** de kcal y macros (es un Should del PRD; aquí solo el diario).
- Ajustar los gramos **por persona** al confirmar. «Ajustada» cambia lo que sale del stock, pero las macros apuntadas son las planificadas. Sí se ajustan por persona las de «fuera de casa» (estimación) y «saltada» (0).
- Recalcular el resto del día para compensar (PRD: no se compensa).
- Notificaciones de «confirma la comida» (fase 10).
- Horarios de comida por perfil (fase 10): se usa `DEFAULT_MEAL_TIME`.
- Revertir la apertura de un envase al deshacer: el envase sigue abierto.
- Elegir el envase concreto del que sale cada línea: el orden lo fija el servidor.
- Tocar `shoppingNeeds`/lista de la compra: el consumo baja el stock y la lista ya lo tiene en cuenta por sí sola.
- Métricas o pantallas de faltas y desechados: solo se guardan los datos (`missing`).

---

## Step-by-Step Tasks

### Task 1: Migración `20261113140000_meal_confirmations.sql`
- **ACTION**: crear la migración. Cabecera con el propósito y la regla de permisos: «dato compartido de la casa → cualquier miembro, solo por RPC».
- **IMPLEMENT**:
  1. Enums: `create type public.meal_status as enum ('eaten', 'adjusted', 'away', 'skipped');` y `create type public.away_size as enum ('light', 'normal', 'heavy');`.
  2. `public.meal_confirmations`: `household_id uuid not null references public.households (id) on delete cascade`, `plan_date date not null`, `meal public.meal_type not null`, `confirmed_by uuid` (sin FK, como `stock_movements.user_id`), `missing jsonb not null default '[]'` (array de `{food_id|dish_id, quantity}` con lo que no había), `created_at timestamptz not null default now()`, `primary key (household_id, plan_date, meal)`.
  3. `public.meal_logs`: `household_id uuid not null`, `plan_date`, `meal`, `user_id uuid not null`, `status public.meal_status not null`, `away_size public.away_size`, `kcal numeric(7,1)`, `protein_g numeric(6,1)`, `carbs_g numeric(6,1)`, `fat_g numeric(6,1)` (null = sin objetivo, no se sabe), `primary key (household_id, plan_date, meal, user_id)`. FK `(household_id, plan_date, meal) → meal_confirmations on delete cascade` y FK `(household_id, user_id) → household_members (household_id, user_id) on delete cascade`. **Sin FK directa a `households`**: copia el comentario de `plan_away` (PGRST201). Checks: `(status = 'away') = (away_size is not null)`; cada macro `is null or between 0 and 20000`; las cuatro macros null o no null a la vez. Índice `(household_id, user_id)`.
  4. `alter table public.stock_movements add column plan_date date, add column meal public.meal_type`, con el check `(plan_date is null) = (meal is null)` y la FK `(household_id, plan_date, meal) references public.meal_confirmations on delete cascade`. Índice parcial `(household_id, plan_date, meal) where plan_date is not null`.
  5. RLS en las dos tablas nuevas: solo SELECT `to authenticated using ((select private.is_household_member(household_id)))`. `revoke all … from anon, authenticated; grant select … to authenticated`.
  6. `private.open_stock_item(hid uuid, r public.stock_items) returns uuid`: el cuerpo de `open_stock` de `20261112120000` a partir de `select fu.grams into pack` (separar un envase del lote copiando `list_week`, o abrir el lote entero). Después, `create or replace function public.open_stock` que valida y bloquea igual y llama a `private.open_stock_item(hid, r)`. Se repiten `revoke`/`grant`.
  7. `private.consume_food(hid uuid, food uuid, grams numeric, d date, m public.meal_type, uid uuid) returns numeric` (devuelve lo que se ha sacado). Bucle `for r in select s.* from public.stock_items s where s.household_id = hid and s.food_id = food order by (s.opened_on is null), s.opened_on, case s.location when 'fridge' then 0 when 'pantry' then 1 else 2 end, s.created_at, s.id for update loop`. En cada envase:
     - `qty := private.stock_quantity(hid, r.id)`; se salta si `qty <= 0`.
     - `take := least(qty, remaining)`.
     - Si el envase está cerrado y queda resto (`take < qty - 0.5`): con unidad de compra (`pack`) y `take >= pack - 0.5`, primero se sacan del lote los envases enteros (`whole := floor((take + 0.5) / pack) * pack`, con un movimiento `consume` de `-whole` en el lote). Con lo que quede (`> 0.5`), `target := private.open_stock_item(hid, r)` (relee `r` antes: la cantidad ha cambiado) y se saca de ahí.
     - Envase ya abierto, o sin resto: `consume` directo de `-take`.
     - Cada `consume` se inserta con `plan_date = d`, `meal = m`, `user_id = uid`. Los importes se redondean a 2 decimales.
     - Para cuando `remaining <= 0.005`.
  8. `private.consume_dish(hid, dish uuid, servings numeric, d, m, uid) returns numeric`: igual, pero sobre `dish_id`, en orden nevera → congelador → despensa y por `created_at`, en raciones enteras.
  9. `public.confirm_meal(hid uuid, plan_date date, meal public.meal_type, people jsonb, lines jsonb default '[]', cooked jsonb default null) returns jsonb`, `security definer`, `search_path = ''`:
     - Miembro de `hid`, o `not_member`.
     - Validación (`invalid_confirmation`, con los casts envueltos): `people` es un array de 1 a 2 elementos `{user_id, status, away_size?, kcal?, protein?, carbs?, fat?}`, sin repetir `user_id`, y cada `user_id` es miembro de `hid`. `lines` es un array de ≤ 100 elementos `{food_id|dish_id (uno), quantity > 0}`: alimento ≤ 100000 g y de la casa; plato con raciones enteras de 1 a 100 y de la casa (si no, `not_found`). Si hay `lines` o `cooked`, alguien tiene que estar en `eaten`/`adjusted`. `cooked` = `{dish_id, servings 1–100 entero, location}`, con un plato de la casa que sea `batch_friendly`. `plan_date` entre `current_date - 7` y `current_date + 1`.
     - `insert into public.meal_confirmations (household_id, plan_date, meal, confirmed_by)`; si viola la PK, `raise exception 'already_confirmed'` (captura `unique_violation`).
     - `insert` de `meal_logs`, uno por persona.
     - Si hay `cooked`: insertar el `stock_items` del plato (`location`) y su movimiento `kind 'cooked'`, `delta = servings`, `to_location`, `plan_date`, `meal`.
     - Cada línea pasa por `consume_food`/`consume_dish`. Si se saca menos de lo pedido, se añade `{food_id|dish_id, quantity: pedido − sacado}` a `missing`.
     - `update meal_confirmations set missing = …`; `return missing`.
  10. `public.undo_meal_confirmation(hid uuid, plan_date date, meal public.meal_type) returns void`: miembro; `select … for update` la confirmación (si no hay, `not_found`). Si algún envase que recibió un movimiento `cooked` de esta confirmación tiene otros movimientos sin este enlace, `raise exception 'confirmation_changed'`. Si no, se borran esos envases de sobras y la confirmación: la cascada se lleva los logs y los movimientos `consume`.
  11. `revoke execute on function private.open_stock_item, private.consume_food, private.consume_dish from public, anon, authenticated;` y `revoke … from public, anon; grant … to authenticated` en las dos RPC públicas.
- **MIRROR**: REPOSITORY_PATTERN, ERROR_HANDLING (SQL).
- **IMPORTS**: —
- **GOTCHA**:
  - El check `stock_movements_delta_by_kind` ya admite `consume` con `delta < 0`. **No** cambies el check.
  - `for update` dentro del `for … in select` bloquea en el orden del `order by`. Así dos confirmaciones a la vez no consumen la misma cantidad.
  - Al abrir un envase, `open_stock_item` puede devolver otro id: el `consume` va a ese id.
  - `undo` no debe borrar movimientos `open` (no llevan el enlace): el envase sigue abierto, como se ha decidido.
  - No toques `20261111130000_stock.sql` ni las migraciones ya aplicadas. Este timestamp va detrás de la fase 8 (`20261113120000_receipts.sql`, en su rama).
- **VALIDATE**: `npm run db:reset` sin errores; `npm run db:types`; Task 2.

### Task 2: Tests pgTAP `supabase/tests/meal_confirmations.test.sql`
- **ACTION**: crear con la estructura de `stock_rls.test.sql`: casa A (admin + pareja), casa C (intruso) y helpers `pg_temp`.
- **IMPLEMENT** (un `ok`/`is`/`throws_ok` por punto):
  - RLS activo en `meal_confirmations` y `meal_logs`; `authenticated` no tiene insert/update/delete en ninguna.
  - Orden: pollo abierto en la nevera (200 g) y cerrado en la nevera (500 g), consumo de 300 → abierto a 0 y el cerrado queda abierto con 400.
  - Atún (lata 80 g) con lote de 320 y consumo de 100: sale una lata entera del lote, se separa otra abierta y le quedan 60. Lote 160 + abierto 60.
  - Prioridad nevera > despensa > congelador en los cerrados.
  - Falta: consumo de 1000 con 500 en casa → stock a 0 y `missing` con 500.
  - Plato preparado: 3 raciones en el congelador, consumo de 2 → queda 1.
  - `cooked`: crea un preparado con N raciones en el sitio indicado.
  - Estados: `away` sin `away_size` → `invalid_confirmation`; usuario de la casa C → `invalid_confirmation`; alimento de la casa C → `not_found`; intruso confirmando en A → `not_member`; segunda confirmación → `already_confirmed`; líneas sin nadie que coma → `invalid_confirmation`.
  - La pareja (miembro) puede confirmar.
  - `undo`: devuelve el stock (la cantidad vuelve a la de antes, el envase sigue abierto), borra los logs y los preparados de `cooked`. Con sobras ya consumidas (otro movimiento) → `confirmation_changed`. El intruso → `not_member`.
  - `open_stock` sigue pasando sus tests en `stock_rls.test.sql` (no cambies ese archivo).
- **MIRROR**: TEST_STRUCTURE (pgTAP).
- **GOTCHA**: los tests corren dentro de la misma transacción (`current_date` fija); el `plan_date` de prueba es `current_date`.
- **VALIDATE**: `npm run db:test` en verde (todos los ficheros).

### Task 3: `src/lib/mealLogs.ts` (+ test)
- **ACTION**: tipos y acceso a datos.
- **IMPLEMENT**:
  ```ts
  export type MealStatus = 'eaten' | 'adjusted' | 'away' | 'skipped'
  export type AwaySize = 'light' | 'normal' | 'heavy'
  export type MealLog = { userId: string; status: MealStatus; awaySize: AwaySize | null; macros: Macros | null }
  export type MissingLine = { foodId: string | null; dishId: string | null; quantity: number }
  export type MealConfirmation = { date: string; meal: MealType; missing: MissingLine[]; logs: MealLog[] }
  export type ConsumptionLine = { foodId: string; quantity: number } | { dishId: string; quantity: number }
  export type CookedLeftovers = { dishId: string; servings: number; location: StorageLocation }
  export async function fetchMealConfirmations(householdId: string, from: string, to: string): Promise<Result<MealConfirmation[]>>
  export async function confirmMeal(householdId: string, input: { date: string; meal: MealType; logs: MealLog[]; lines: ConsumptionLine[]; cooked: CookedLeftovers | null }): Promise<Result<MissingLine[]>>
  export async function undoMealConfirmation(householdId: string, date: string, meal: MealType): Promise<Result<null>>
  ```
  `fetchMealConfirmations` usa `supabase.from('meal_confirmations').select('plan_date, meal, missing, meal_logs(user_id, status, away_size, kcal, protein_g, carbs_g, fat_g)')` con `eq('household_id')`, `gte`/`lte('plan_date')`. Pasa `numeric` → `Number` y macros null → `null`. Valida `missing` con un guard sencillo (array de objetos; descarta lo que no encaje). `confirmMeal` convierte a snake_case (`kcal`, `protein`, `carbs`, `fat`, `away_size`).
- **MIRROR**: NAMING_CONVENTION, `src/lib/stock.ts`.
- **IMPORTS**: `supabase`, `failure/Result`, `LOAD_FAILED/SAVE_FAILED/catalogErrorMessage`, `Macros`, `MealType`, `StorageLocation`.
- **GOTCHA**: el embed `meal_logs(...)` funciona por la FK compuesta `meal_logs → meal_confirmations`. Si PostgREST lo ve ambiguo, usa `meal_logs!meal_logs_confirmation_fkey(...)` y nombra la FK así en la migración.
- **VALIDATE**: test con `supabase` mockeado: el payload de la RPC, el mapeo de filas, un error conocido → mensaje en español.

### Task 4: `src/lib/mealIntake.ts` (+ test)
- **ACTION**: macros que se apuntan por persona y suma del día.
- **IMPLEMENT**:
  - `export const AWAY_FACTOR: Record<AwaySize, number> = { light: 0.75, normal: 1, heavy: 1.5 }` (PRD).
  - `plannedMealMacros(person: DayPerson, meal, menu: MenuEntry[]): Macros | null`. Si tiene `portions.meals[meal]`, sus `macros` (incluyen el batido). Si está marcado fuera en el plan (sin porción) y tiene objetivo y perfil, su parte del objetivo: `scaleMacros(targetMacros(target), mealWeight(meal, lunchSharePct) / Σ mealWeight de las comidas del menú con opción o libres)`. Sin objetivo, `null`.
  - `intakeFor(status, awaySize, planned: Macros | null): Macros | null`: `eaten`/`adjusted` → `planned`; `away` → `scaleMacros(planned, AWAY_FACTOR[size])`; `skipped` → `ZERO_MACROS` (aunque no tenga objetivo); `planned` null → null (salvo `skipped`).
  - `dayIntake(confirmations: MealConfirmation[], userId): Macros | null`: suma de las macros no nulas de esa persona; `null` si no tiene ningún log con macros.
- **MIRROR**: SERVICE_PATTERN; `scaleMacros/addMacros` de `nutrition.ts`.
- **GOTCHA**: exporta `mealWeight` desde `dayPortions.ts` (renombra `weightOf` o añade un `export const mealWeight = weightOf`) sin cambiar su comportamiento.
- **VALIDATE**: tests de cada estado; fuera sin porción usa su parte del objetivo; la suma del día.

### Task 5: `src/lib/mealConsumption.ts` (+ test)
- **ACTION**: la propuesta de salida de una comida, pura.
- **IMPLEMENT**:
  ```ts
  export type ProposalLine = {
    key: string
    target: { foodId: string } | { dishId: string }
    name: string
    quantity: number            // g o raciones
    unit: 'g' | 'servings'
    hint: string | null         // «2 ud» si son unidades exactas de la unidad de ración/compra
  }
  export type BatchCook = { batchId: string; dishId: string; dishName: string; servings: number; eatenNow: number; leftovers: number; suggested: StorageLocation }
  export type Proposal = { lines: ProposalLine[]; batch: BatchCook | null }
  export function consumptionProposal(input: {
    entry: MenuEntry; view: DayView; eaters: string[]  // userIds que comen (eaten/adjusted)
    stock: StockItem[]; batch: { id: string; dishId: string; meals: BatchMeal[]; away: PlanAway[] } | null
    date: string
  }): Proposal
  ```
  Reglas, siguiendo `computeNeeds` para una sola comida y solo para `eaters` con porciones:
  1. Platos de la opción. Un plato está **cubierto** si `preparedByDish(stock)` ≥ número de comensales: línea de plato con raciones = comensales, y sus principales y fijos no salen.
  2. **Tanda**: si la comida está en `batch` (mismo `dishId`) y el plato no está cubierto, se cocina ahora. Las comidas que quedan de la tanda son la actual y las siguientes (orden fecha + `MEAL_ORDER`). Las raciones de cada persona son esas comidas en las que no está fuera según `batch.away` (las personas sin objetivo no cuentan). Principales del plato = `main.grams × raciones` de cada comensal (aproximación decidida: las porciones de hoy). Fijos del plato por ración = `grams × total de raciones`; fijos de tanda = `grams` una vez. `leftovers = servings − comensales de ahora`. `suggested` = `'freezer'` si la última comida que queda está a más de `dish.fridgeDays` días de `date` y, si no, `'fridge'`. Si `leftovers <= 0`, no hay `batch`.
  3. Resto: principales de cada comensal (`mergeMains` por alimento), batido de quien lo tenga en esta comida (`shake.foodId`, `shake.grams`), fijos con `grams` y no básicos: por ración × comensales, de tanda una vez. «A gusto» (`grams === null`) y básicos no salen.
  4. Se agrupa por alimento (suma), se redondea a 1 decimal y se ordena por nombre (`Intl.Collator('es')`). Las líneas de plato van primero.
  - `allocationText(line, stock, catalog): { text: string; short: number }`: simula el orden del servidor (abiertos por `openedOn`, luego cerrados nevera → despensa → congelador, por `createdAt`) y devuelve «del abierto de la nevera», «de la despensa», «de la nevera y la despensa» (sitios distintos, en orden, unidos con «y») o «No hay en casa», y `short` = lo que falta. Usa `LOCATION_FROM` y, si alguno de los envases usados está abierto, «del abierto …».
- **MIRROR**: SERVICE_PATTERN, `shoppingNeeds.ts`, `cookingCard.ts#mergeMains`.
- **IMPORTS**: `fixedLines` de `dayPortions`, `preparedByDish/LOCATION_FROM/displayUnit` de `stockView`, `MEAL_ORDER`, `daysBetween`.
- **GOTCHA**: mantén el orden de simulación **igual** que en `consume_food` (Task 1). Si cambias uno, cambia el otro. Ponlo en un comentario en los dos sitios.
- **VALIDATE**: tests: comida normal para 2 (suma por alimento, fijos × 2, batido solo de quien lo tiene); un comensal; plato cubierto por preparado; tanda de 3 comidas con una persona fuera en una (raciones correctas, sobras, sugerencia de congelador por `fridgeDays`); básicos y «a gusto» fuera; textos de asignación (abierto, varios sitios, falta parcial, nada).

### Task 6: `src/lib/pendingMeals.ts` (+ test) y `fetchBatchPlan`
- **ACTION**: cuándo se puede confirmar y qué queda pendiente.
- **IMPLEMENT**:
  - `export const CONFIRM_EARLY_MIN = 30` y `export const PENDING_LOOKBACK_DAYS = 3`.
  - `isConfirmable(date, meal, now: Date): boolean`: `date < todayISO(now)`, o el mismo día y `now ≥ hora de la comida − 30 min` (usa `DEFAULT_MEAL_TIME`).
  - `needsConfirmation(entry: MenuEntry): boolean`: `!entry.isFree && entry.option !== null`.
  - `pendingMeals(days: Array<{ date; menu: MenuEntry[] }>, confirmations): Array<{ date; meal }>`: las que necesitan confirmación y no están confirmadas, en orden.
  - Loader `fetchPendingMeals(householdId, today)`: días `today−3 … today−1`. Hace `fetchDiets`, `fetchDiet` de la unión de `dietIdsForDay` de esos días, `fetchPlanRecords` de los lunes que abarcan (1 o 2) y `fetchMealConfirmations(householdId, today−3, today−1)`, y construye cada menú con `buildDayMenu(dietsById, diets, date, plannedOption(choices, date))`. Si algo falla, `failure` (la tarjeta simplemente no sale).
  - En `src/lib/plan.ts`: `fetchBatchPlan(householdId, batchId): Promise<Result<{ meals: BatchMeal[]; away: PlanAway[] }>>`. Lee `cooking_batch_meals` por `batch_id` y después `plan_away` con `in('plan_date', fechas)`. Hace falta porque `fetchPlanRecords` recorta la tanda a la semana.
- **MIRROR**: SERVICE_PATTERN; `fetchDayData` para el `Promise.all`.
- **GOTCHA**: una comida en la que todos están fuera según el plan **sí** queda pendiente (hay que apuntar la estimación), pero la página la abre con «Fuera de casa» ya puesto.
- **VALIDATE**: tests de `isConfirmable` (límites de 30 min, día anterior, día siguiente), `pendingMeals` y `fetchBatchPlan` con `supabase` mockeado.

### Task 7: Carga del día y errores
- **ACTION**: `DayData.confirmations` (en `fetchDayData`, con `fetchMealConfirmations(householdId, date, date)`, obligatorio como `plan`), `DayView.confirmations` y `DayPerson.profile: Profile | null` en `buildDayView`. `dayData()` de los tests con `confirmations: []`. En `catalogErrors.ts`:
  - `invalid_confirmation` → «No se ha podido confirmar. Recarga e inténtalo de nuevo.»
  - `already_confirmed` y `meal_confirmations_pkey` → «Esta comida ya está confirmada.»
  - `confirmation_changed` → «Las raciones que se guardaron ya se han usado: corrígelo desde Stock.»
- **VALIDATE**: `npm run typecheck`; los tests de `today`/`dayView` siguen en verde y hay uno nuevo para las confirmaciones.

### Task 8: Rutas
- **ACTION**: `ROUTES.confirmMeal = '/comida/:date/:meal'`, `confirmMealPath(date, meal, mode?: 'fuera')` (→ `/comida/2026-11-03/lunch?como=fuera`) y `todayPath(date, today)` (mueve la lógica de `dayPath` de `TodayPage` a `paths.ts` y úsala en los dos sitios). En `router.tsx`: `{ path: 'comida/:date/:meal', element: <ConfirmMealPage /> }` junto a `ficha`.
- **GOTCHA**: la fase 8 añade una ruta (`/stock/ticket`) en los mismos archivos. Al fusionar, hay que conservar las dos.
- **VALIDATE**: typecheck.

### Task 9: `src/pages/today/ConfirmMealPage.tsx` (+ test)
- **ACTION**: la pantalla, como `CookingCardPage`: validar parámetros (si no, `Navigate` a Hoy), `useDayPortions`, `Loading` y error con «Reintentar».
- **IMPLEMENT**:
  - Si la comida no existe, es libre, no tiene opción o no es `isConfirmable`, se muestra «Esta comida no se puede confirmar todavía.» con `BackLink`. Si ya está confirmada, «Esta comida ya está confirmada.» con enlace a Hoy.
  - Personas = `day.people`. Estado inicial: quien está fuera en el plan, o todos con `?como=fuera`, → `away` + `normal`; el resto, `eaten`.
  - `PageHeader` con título = nombre de la opción y subtítulo «Almuerzo · martes 3 nov».
  - Card «¿Cómo fue?»: `Segmented showLabel label="¿Cómo fue?"` con `La comimos | Fuera de casa | Nos la saltamos`. Con una sola persona: `La comí | Fuera de casa | Me la salté`. Lo elegido se aplica a todos; si las personas tienen estados distintos, no hay segmento marcado (pásale un valor centinela o haz `value` opcional sin romper su API). Debajo, dos paneles lado a lado (`grid grid-cols-2 gap-2`, `rounded-inner bg-secondary p-2.5`): `PersonDot` y un `NativeSelect` («Comió esto / Fuera de casa / Se la saltó», con la etiqueta accesible «Cómo comió usuario 1»). Si está fuera, un segundo `NativeSelect` «Ligera / Normal / Copiosa». La línea de kcal (`intakeFor`) va en `text-label tabular-nums text-muted-foreground`, o «Sin objetivo» si es null.
  - Si alguien come: `consumptionProposal` con `eaters`. Card «Sale del stock»: una fila por línea con el nombre, debajo `allocationText` (si `short > 0`: «faltan 30 g», o «No hay en casa», en `text-warning-foreground`), y a la derecha un `Field` compacto (`inputMode="decimal"`, `className="w-20 text-right tabular-nums"`, etiqueta accesible = nombre, sufijo «g» o «rac.»). Si una cantidad cambia, los que comen pasan de `eaten` a `adjusted`. Una cantidad de 0 quita la línea; una no válida da el error de campo «Pon una cantidad de 0 o más.» (patrón de `AddStockPage`). Si hay tanda: Card «Cocinas la tanda» con «Salen N raciones: X para hoy y Y para guardar.» y `Segmented showLabel label="Dónde guardas las Y raciones"` Nevera/Congelador (valor por defecto `suggested`).
  - Si no come nadie: Card «¿Congelas lo fresco?», con un `CheckboxRow` por envase de la nevera de `foodsOfMeal` (exporta esa función de `stockView.ts`) y por preparado de los platos de la comida en la nevera. Texto: «Pechuga de pollo · 450 g» (`stockQuantityText`). Sin envases, no sale la tarjeta.
  - Si la carga de la tanda (`fetchBatchPlan`) falla, se muestra el error y no se deja confirmar.
  - Botón primario a todo el ancho: «Confirmar» si alguien come; «Guardar» si no. Al pulsarlo: `confirmMeal` y, si no come nadie, `moveStock(..., 'freezer')` de los marcados. Después, `navigate(todayPath(date, today))`. Mientras guarda, «Guardando…» y el botón desactivado. Si falla, `role="alert"` con el mensaje y no se navega.
  - Nota final: «Es una orientación: manda la pauta de tu nutricionista.» (como la ficha).
- **MIRROR**: `CookingCardPage.tsx`, `AddStockPage.tsx` (validación y foco), `ConfirmDelete` (botones).
- **GOTCHA**:
  - Zonas táctiles ≥ 44 px; las dos personas siempre lado a lado (a 390 px, cada panel mide ~170 px: usa `NativeSelect` y no `Segmented` dentro del panel).
  - Un solo botón primario.
  - No mezcles la calabaza con la marca: el aviso de falta va en `text-warning-foreground`, no en un botón.
- **VALIDATE**: tests con `fetchDayData`, `confirmMeal`, `fetchBatchPlan` y `moveStock` mockeados:
  - Confirmar en 2 toques (abrir + «Confirmar») manda las líneas y los logs `eaten` con las macros planificadas.
  - Cambiar una cantidad lo manda como `adjusted`.
  - Con `?como=fuera`, «Guardar» manda `away/normal` sin líneas.
  - «Nos la saltamos» manda `skipped` con macros 0.
  - Congelar lo fresco llama a `moveStock`.
  - En una tanda, se mandan `cooked` y el sitio.
  - Si ya está confirmada, sale el mensaje.
  - Error de la RPC → alerta y sin navegar.
  - Parámetros malos → redirección.

### Task 10: «Hoy»: tarjeta, pendientes y resumen
- **ACTION**:
  - `MealConfirmation.tsx` (props `entry`, `people`, `date`, `now`, `confirmation`, `onUndone`):
    - Confirmada: bloque `rounded-inner bg-secondary p-2.5` con icono `CircleCheck` y «Confirmada · usuario 1 comió esto · Laura fuera de casa (normal)» (textos por estado: comió esto / la ajustó / fuera de casa (ligera/normal/copiosa) / se la saltó). Debajo, el botón `outline` «Deshacer» con confirmación en línea: «¿Deshacer la confirmación? Lo que salió vuelve al stock.» con [Deshacer] [Cancelar]. Al confirmar, `undoMealConfirmation` → `onUndone()` (recarga del día); si falla, la alerta.
    - Si `missing` no está vacío, un aviso calabaza (`role="status"`, `TriangleAlert`) «Faltaban 30 g de zanahoria al confirmar.», con los nombres sacados del catálogo.
    - Sin confirmar, `needsConfirmation` e `isConfirmable`: `Button asChild` primario a todo el ancho `Link` → `confirmMealPath` («Hemos comido esto»; si todos están fuera en el plan, «Apuntar cómo fue»). Debajo, un `Link` `min-h-11 text-body underline` «Fuera o saltada» → `confirmMealPath(date, meal, 'fuera')`.
  - `MealCard`: recibe `confirmation`, `now` y `onUndone` y monta `MealConfirmation` al final (después de «Ver ficha»).
  - `PendingMeals.tsx`: en `TodayPage`, `useEffect` con `fetchPendingMeals(householdId, today)`, solo si `date === today`. Si hay pendientes: `Card` «Te faltan N comidas por confirmar» (con 1, «Te falta 1 comida por confirmar») y una lista de `Link` (`min-h-11`) «Ayer · cena», «Lunes 2 nov · almuerzo» (`formatDayLong`; «Ayer» si es `today−1`) → `todayPath(date, today)`. Va antes del resumen.
  - `DaySummary`: recibe `confirmations`. Por persona con `dayIntake` no null, una línea `text-label font-normal tabular-nums text-muted-foreground` debajo de la barra: «Comido 640 kcal · P 52 · H 70 · G 20» (abreviaturas con `<abbr>`, como `MacrosLine`).
  - `TodayPage`: pasa `now`, `confirmations` y `day.reload` como `onUndone`.
- **MIRROR**: `MealCard.tsx` (estructura y `MacrosLine`), `StockNotices.tsx` (aviso), `ConfirmDelete.tsx`.
- **GOTCHA**: la tarjeta «Ahora» sigue siendo la única con anillo (One Ring Rule). Pendientes y confirmadas no llevan anillo.
- **VALIDATE**: tests de `TodayPage`/`MealCard`:
  - El botón solo sale en hora (usa `vi.setSystemTime` o pasa `now`).
  - La tarjeta confirmada enseña los estados y «Deshacer» llama al wrapper y recarga.
  - El aviso de falta.
  - La tarjeta de pendientes con enlaces.
  - La línea «Comido».

### Task 11: Seed, E2E y docs
- **ACTION**:
  - `seed.sql`, al final del bloque del usuario 1: `perform public.confirm_meal(hid, current_date - 1, 'breakfast', people, lines)` con los dos en `eaten` (macros redondas, p. ej. 450/30/50/12 y 380/22/45/10) y una línea de huevo de 120 g. Ajusta el comentario de cabecera.
  - `e2e/consumption.spec.ts` (viewport móvil de la config):
    - `page.clock.setFixedTime(new Date(\`${hoy}T22:00:00\`))` antes de navegar.
    - Alta + casa + «Cargar alimentos y platos» + `importDietStartingToday(page, currentMonday())` + perfil y medida del usuario (copia los pasos de `e2e/today.spec.ts`).
    - Añadir 500 g de pechuga de pollo en la nevera.
    - En «Hoy», en una comida con pollo: «Hemos comido esto» → «Confirmar» → la tarjeta dice «Confirmada» → en Stock, la pechuga ha bajado y está abierta.
    - «Deshacer» → se recupera la cantidad.
    - Otra comida: «Fuera o saltada» → «Guardar» → «fuera de casa (normal)».
    - Capturas a 390 px en claro y oscuro de la pantalla de confirmar y de «Hoy» con una tarjeta confirmada, en `.claude/PRPs/reports/shots/consumo-*.png`. Las subsesiones no escriben en `.claude/`: guárdalas en la carpeta de salida de Playwright y la sesión principal las copia.
  - `CLAUDE.md`: nota «Consumo (fase 9)» con `meal_confirmations` + `meal_logs`, las RPC `confirm_meal` (asigna en el servidor: abiertos → nevera → despensa → congelador, separa y abre envases, apunta `missing`, sobras de tanda como `cooked`) y `undo_meal_confirmation`, que la propuesta es pura (`mealConsumption.ts`) y repite ese orden, y que «en hora» usa `DEFAULT_MEAL_TIME − 30 min`.
- **GOTCHA**:
  - El E2E incrusta `.env.local` en el build: para el `vite preview` que quede en 4173 si cambia.
  - Fija el reloj **antes** del primer `goto`.
  - Elige una comida que lleve pechuga en la dieta de ejemplo (mira `src/test/fixtures/dieta-ejemplo.json` o el que use `importDietStartingToday`).
- **VALIDATE**: `npm run db:reset`, `npm run test:e2e` en verde.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `consumptionProposal` normal | Almuerzo, 2 comensales con porciones | Principales sumadas por alimento, fijos × 2, sin básicos ni «a gusto» | No |
| … con batido | Usuario 1 con batido en la merienda | Línea de whey solo con su dosis | No |
| … preparado | 3 raciones del plato, 2 comensales | Línea «2 rac.», sin sus ingredientes | Sí |
| … preparado insuficiente | 1 ración, 2 comensales | Ingredientes normales | Sí |
| … tanda | Tanda de 3 comidas, una con Laura fuera | Raciones 5, sobras 3, sugerencia según `fridgeDays` | Sí |
| `allocationText` | Abierto 200 + cerrado 500, pide 300 | «de la nevera» con «del abierto…», short 0 | No |
| `allocationText` sin stock | — | «No hay en casa», short = cantidad | Sí |
| `intakeFor` | away heavy, 800 kcal | 1200 kcal | No |
| `plannedMealMacros` | Fuera en el plan, sin porción | Parte del objetivo por `mealWeight` | Sí |
| `dayIntake` | 2 logs con macros y uno sin objetivo | Suma de los dos | Sí |
| `isConfirmable` | 14:00 para el almuerzo de 14:30 | true; a las 13:59, false | Sí |
| `pendingMeals` | 3 días, 1 confirmada, 1 libre | Las que faltan, en orden | No |
| `ConfirmMealPage` | Ver Task 9 | — | — |
| `TodayPage`/`MealCard` | Ver Task 10 | — | — |
| pgTAP | Ver Task 2 | — | — |

### Edge Cases Checklist
- [ ] Persona sin perfil o medida: puede marcar su estado, sus macros van null y no aporta principales.
- [ ] Todos fuera en el plan: el botón «Apuntar cómo fue» abre la página con «Fuera de casa».
- [ ] Dos personas confirmando a la vez: la segunda recibe «Esta comida ya está confirmada.».
- [ ] Stock insuficiente: se confirma igual, se saca lo que hay y se apunta la falta.
- [ ] Envase de lote con unidad de compra: se separa un envase abierto.
- [ ] Deshacer tras usar las sobras de la tanda: bloqueado con mensaje.
- [ ] Tanda que cruza de semana: `fetchBatchPlan` trae todas sus comidas.
- [ ] Confirmar más de 7 días atrás o en el futuro: la RPC lo rechaza; la UI no lo ofrece.
- [ ] Alimento o plato borrado del catálogo: sus líneas no salen (como `fixedLines`).
- [ ] Intruso de otra casa: `not_member` o `not_found`.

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
npx vitest run src/lib/mealConsumption.test.ts src/lib/mealIntake.test.ts src/lib/pendingMeals.test.ts src/lib/mealLogs.test.ts src/pages/today
```
EXPECT: en verde.

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: en verde, con cobertura ≥ 80 %.

### Database Validation
```bash
npm run db:reset
npm run db:test
npm run db:types
```
EXPECT: migración aplicada, todos los pgTAP en verde y `database.ts` regenerado sin diferencias inesperadas.

### Build y E2E
```bash
npm run build
npm run test:e2e
```
EXPECT: build sin errores (revisa el tamaño del precache) y E2E en verde, también los specs que ya había.

### Manual Validation
- [ ] `/` a 390 px en claro y oscuro: tarjeta sin confirmar con botón, confirmada con «Deshacer», aviso de falta y tarjeta de pendientes.
- [ ] `/comida/<hoy>/lunch` a 390 px en claro y oscuro: dos personas lado a lado, cantidades editables y bloque de tanda.
- [ ] Confirmar con `dani@demo.test` y comprobar en Stock que el pollo abierto baja primero.
- [ ] `/impeccable critique` de las dos pantallas (lo hace el paso 4 del flujo).

---

## Acceptance Criteria
- [ ] Confirmar una comida cuesta ≤ 2 toques y marcar una comida fuera de casa ≤ 3 (PRD).
- [ ] El stock baja en el orden abiertos → preparados → nevera → despensa → congelador; un envase empezado queda abierto con su resto.
- [ ] «Fuera de casa» y «me la salté» no descuentan stock y ofrecen congelar lo fresco.
- [ ] La tanda cocinada descuenta sus ingredientes y guarda las sobras como plato preparado.
- [ ] El resumen del día enseña lo comido frente al objetivo.
- [ ] Se puede deshacer una confirmación.
- [ ] Todas las validaciones pasan; RLS y RPC probados con pgTAP.

## Completion Checklist
- [ ] Sigue los patrones del proyecto (RPC `security definer`, `Result`, lógica pura en `src/lib`)
- [ ] Errores con claves cortas traducidas en `catalogErrors.ts`
- [ ] Tests con los patrones existentes (happy-dom, mocks `vi.hoisted`)
- [ ] Sin valores mágicos (constantes con nombre: `AWAY_FACTOR`, `CONFIRM_EARLY_MIN`, `PENDING_LOOKBACK_DAYS`)
- [ ] `CLAUDE.md` actualizado
- [ ] Sin ampliar el alcance (ver NOT Building)

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Archivos compartidos con la fase 8 (en su rama, sin fusionar) y la 10: `router.tsx`, `paths.ts`, `catalogErrors.ts`, `src/types/database.ts`, `supabase/seed.sql`, `CLAUDE.md`, el PRD | A | M | Cambios pequeños y aditivos. Al fusionar, conservar las rutas, claves y notas de todas las fases y regenerar `database.ts` con `npm run db:types` sobre todas las migraciones, no a mano |
| Timestamps de migración: la 8 usa `20261113120000`; la 10 podría elegir uno cercano | M | M | Esta usa `20261113140000`. La 10 debe ir detrás (p. ej. `20261113160000`). Ninguna toca las tablas de otra |
| La fase 10 hará los horarios por perfil (`mealSchedule.ts`) | M | B | `isConfirmable` lee `DEFAULT_MEAL_TIME` a través de una sola función; la 10 solo tendrá que cambiar esa función |
| La base de Supabase local es compartida entre worktrees | A | M | Solo la subsesión que implementa lanza `db:reset`. Si la 8 o la 10 están a la vez, hay que relanzar su `db:reset` desde su worktree |
| El orden de consumo del cliente (`allocationText`) y el del servidor se separan | M | B | Comentario cruzado en los dos sitios; test pgTAP y test unitario con el mismo caso |
| Aproximación de la tanda (porciones de hoy × raciones) | M | B | Decisión del usuario; el sobrante se corrige con «Ajustar» de Stock |
| Borrar movimientos al deshacer rompe la idea de «libro inmutable» | B | B | Decidido: deshacer equivale a «no se confirmó»; solo borra lo que lleva el enlace de esa confirmación; documentado en la migración |

## Notes
- La propuesta se calcula en el cliente para enseñarla y poder ajustarla, pero el **servidor** decide de qué envase sale cada gramo (con bloqueo). El cliente solo manda cantidades por alimento o plato.
- `missing` alimenta la métrica del PRD «faltas de ingredientes»; las confirmaciones, la de «comidas confirmadas ≥ 80 %».
- Los platos preparados creados a mano desde Stock (fase 7a) siguen funcionando igual y se consumen por raciones.
