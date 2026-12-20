# Plan: Stock (fase 7a — envases, traslados, platos preparados y avisos en «Hoy»)

## Summary
Primera mitad de la fase 7 del PRD, que se partió en dos el 11-11-2026 (7a stock, 7b lista de la compra). La pestaña **Stock** (hoy un marcador de posición) pasa a ser real. El stock es un **libro de movimientos inmutable** por envase o lote (`stock_items` + `stock_movements`, con la cantidad = suma de movimientos en la vista `stock_levels`), con ubicación, estado abierto, traslados y platos preparados en raciones. Se añade el **formato de compra** de cada alimento, que sirve para separar un envase al abrirlo y que la 7b usará para redondear la lista. «Hoy» y la ficha de cocina avisan de los envases abiertos y de los platos preparados que sirven para cada comida. La base de datos de la 7a ya admite las compras de la lista (`kind 'purchase'` con `list_week`, `undo_purchase`), así la 7b no necesita migración.

## User Story
Como miembro de la casa (usuario 1 o su pareja), quiero ver qué hay en la despensa, la nevera y el congelador, mover cosas de sitio, marcar un envase como abierto y apuntar lo que cocino de más, para saber qué tengo sin abrir los armarios y que «Hoy» me recuerde lo que ya está empezado.

## Problem → Solution
Hoy no hay stock → tablas con RLS y RPC `security definer` que validan cada movimiento; pantallas Stock (por ubicación), Envase (acciones) y Añadir; avisos derivados del stock en «Hoy» y en la ficha de cocina.

## Metadata
- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 7a — Stock (depende de 3 y 6; desbloquea 7b, 8, 9 y 10)
- **Estimated Files**: ~24 (≈14 nuevos con tests, ≈10 modificados)
- **Fase hermana**: `.claude/PRPs/plans/lista-compra.plan.md` (7b), que empieza cuando la 7a esté fusionada

---

## Decisiones de diseño (propuestas en el plan; confirmar con el usuario antes de implementar)

1. **Stock como libro de movimientos** (PRD «Technical Approach»). `stock_items` es un envase o lote (de un alimento **o** de un plato preparado) con estado mutable: `location`, `opened_on` y `list_week`. `stock_movements` son filas inmutables con `delta` (gramos para alimentos, raciones para platos). La cantidad actual es `sum(delta)` en la vista `stock_levels`, que solo devuelve filas con cantidad > 0. Nadie escribe las tablas directamente: solo las RPC `security definer`, que comprueban la casa y bloquean la fila (`for update`) antes de calcular.
2. **Cantidades en gramos** (o raciones en los platos). La interfaz las muestra en la unidad de ración del alimento si la tiene (huevo → «8 ud»); si no, en su unidad de compra («2 latas»); si no, en gramos («450 g»; desde 1000 g, «1,2 kg»).
3. **Formato de compra por alimento** (PRD Resolved: «carnicería en múltiplos de 100 g editables, Mercadona por envase, fruta por unidad»). Son dos columnas nuevas en `foods`, excluyentes como las de ración: `purchase_step_g` (múltiplo en gramos) o `purchase_unit_id` (una unidad casera: «lata», «bandeja», «pieza»). Se editan en el formulario del alimento («Se compra por»). En la 7a solo se usan para separar un envase al abrirlo y para mostrar cantidades; el redondeo de la lista es de la 7b.
4. **Envases y «abrir».** Cada compra o entrada crea un lote. Al pulsar «Marcar abierto»: si el alimento tiene unidad de compra y el lote tiene más de una unidad, se separa un envase abierto (movimientos `open` −envase y +envase); si no, el lote entero pasa a abierto. «Abierto hace N días» es solo informativo (PRD); desde 3 días va en etiqueta de aviso (calabaza).
5. **Acciones de stock**, todas por RPC: añadir (alimento o plato preparado), mover de ubicación, marcar abierto, ajustar la cantidad (`adjust`) y desechar (`discard`, deja la cantidad que quede, 0 por defecto). El consumo (`consume`) está en el enum, pero lo usará la fase 9. Las compras de la lista (`purchase` + `list_week`, `undo_purchase`) existen ya en la base de datos para la 7b.
6. **Avisos en «Hoy» y en la ficha** (PRD: «aviso en Hoy de ingredientes abiertos»). Por comida, se avisa de los envases abiertos de alimentos que lleva («Usa el tomate frito abierto de la nevera · abierto hace 4 días», en calabaza) y de los platos preparados del plato de esa comida («Hay 3 raciones preparadas en el congelador», en neutro). Se derivan del stock actual, sin guardar nada (PRD: avisos derivados).
7. **Permisos**: dato compartido de la casa → `private.is_household_member` (plantilla de `CLAUDE.md`). Borrar un alimento o un plato borra en cascada su stock; si no, un lote vacío impediría borrarlo para siempre.

---

## UX Design

Lectura obligatoria antes de tocar UI: `DESIGN.md` (recipientes, «Calabaza Rule», «One Ring», «No-Eyebrow», «Name-Beside-Color», zonas táctiles ≥ 44 px y filas ≥ 48 px, cifras tabulares, avisos) y `PRODUCT.md` (tuteo breve; principio «El stock se mantiene casi solo»: trasladar en 1–2 toques). Referencia visual aprobada: `.claude/PRPs/design/propuestas-estilo.html`, pantalla «Stock» (líneas 375–405).

Componentes existentes: `PageHeader` (con `action`), `Segmented` (Despensa / Nevera / Congelador; `showLabel` en formularios), `Card`/`CardTitle`/`CardDescription`, `Badge` (neutro y de aviso con `bg-warning-soft text-warning-foreground`), `Button` (un primario por recipiente), `CheckboxRow`, `NativeSelect`/`SelectField`, `Field`, `BackLink`, `Loading`, el patrón de confirmación de `src/pages/catalog/ConfirmDelete.tsx` y `PlanLoadError` (errores de carga con «Reintentar»). Iconos Lucide con `strokeWidth={1.9}`: `Plus`, `PackageOpen`, `CookingPot`, `Trash2`. Tokens: `rounded-card/inner/control`, `shadow-recipiente`, `bg-secondary`, `text-display/title/section/body/label/quantity`, `tabular-nums`, `text-destructive` + `role="alert"` para errores.

### Before
```
Stock
┌──────────────────────────────┐
│ Aquí verás qué hay en la     │
│ despensa y qué caduca.       │
└──────────────────────────────┘
```

### After
```
Stock (/stock?sitio=fridge)             Envase (/stock/:itemId)           Añadir (/stock/nuevo)
┌──────────────────────────────┐        ┌──────────────────────────────┐  ┌──────────────────────────────┐
│ Stock                    [+] │        │ ‹ Stock                      │  │ ‹ Stock                      │
│ 23 productos · 2 abiertos    │        │ Tomate frito                 │  │ Añadir al stock              │
│ [Despensa][▣Nevera][Congel.] │        │ ~180 g · Nevera              │  │ [▣Alimento][Plato preparado] │
│ Envases abiertos             │        │ [Abierto hace 4 días]        │  │ Alimento [Tomate frito    ▾] │
│ ┌──────────────────────────┐ │        │ Mover a                      │  │ Cantidad [400] [g         ▾] │
│ │ Tomate frito      ~180 g │ │        │ [Despensa][▣Nevera][Congel.] │  │ Dónde [Desp.][▣Nev.][Cong.]  │
│ │ [Abierto hace 4 días]    │ │        │ Cantidad que queda           │  │ ☐ Ya está abierto            │
│ └──────────────────────────┘ │        │ [180] g          [Guardar]   │  │ [        Añadir         ]    │
│ Platos preparados            │        │ [Marcar abierto]             │  └──────────────────────────────┘
│ │ Lentejas con verduras 3 rac│        │ [🗑 Desechar]                 │
│ │ Hecho el 3 nov           │ │        └──────────────────────────────┘
│ Cerrados                     │        Hoy (con aviso)
│ │ Pechuga de pollo   900 g │ │        ┌──────────────────────────────┐
│ │ Huevo               8 ud │ │        │ Cena · 21:30 · Faji-pizza    │
└──────────────────────────────┘        │ ⚠ Usa el tomate frito abierto│
                                        │ de la nevera · hace 4 días   │
                                        │ [usuario 1 150 g] [usuario 2 110 g]   │
                                        └──────────────────────────────┘
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Pestaña Stock | Marcador | Lista por ubicación (segmentado en `?sitio=`, por defecto Nevera) con secciones Envases abiertos / Platos preparados / Cerrados; subtítulo «N productos · M abiertos» de toda la casa | Cada fila es un enlace al envase (`min-h-12`), con el nombre a la izquierda y la cantidad en `text-quantity` a la derecha |
| Botón `+` de Stock | — | `/stock/nuevo`: alimento (cantidad + unidad, sitio por defecto el del alimento, «Ya está abierto») o plato preparado (raciones, sitio por defecto Nevera) | Al guardar vuelve a `/stock?sitio=<sitio elegido>` |
| Envase `/stock/:itemId` | — | Mover (segmentado: un toque mueve), Marcar abierto, Cantidad que queda + Guardar (ajuste), Desechar (con confirmación) | Si el envase ya no existe o quedó a 0: «Ya no está en el stock» + enlace a Stock |
| «Hoy» y ficha de cocina | Sin stock | Avisos por comida de envases abiertos (calabaza, `role="status"`) y de platos preparados (neutro) | No añaden anillos ni botones |
| Formulario de alimento | Ración | + «Se compra por»: una unidad (de sus unidades caseras) o un múltiplo en gramos | Mismo patrón que «Ración» |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | all | Tokens, recipientes, avisos calabaza |
| P0 | `PRODUCT.md` | all | Voz, principio «El stock se mantiene casi solo» |
| P0 | `CLAUDE.md` | all | Plantilla RLS, comandos, puertos 563xx, shadcn, happy-dom |
| P0 | `supabase/migrations/20261102170000_meal_plan.sql` | all | Plantilla de tablas + RLS + RPC `security definer` con validación y grants |
| P0 | `supabase/migrations/20261102120000_portions.sql` | all | Columnas excluyentes paso/unidad en `foods` y la última versión de `save_food`, que se reemplaza |
| P0 | `src/pages/today/useDayPortions.ts` | all | `buildDayView`, que se mueve a `src/lib/dayView.ts` |
| P0 | `src/lib/dayPortions.ts` | 1–145 | `FixedLine`, `fixedLines`, `Catalog` |
| P0 | `src/lib/today.ts` | all | `fetchDayData` y `DayData` (se amplía con el stock) |
| P1 | `src/lib/plan.ts` | all | Capa de datos con `Result`, `failure`, RPC y `catalogErrorMessage` |
| P1 | `src/pages/plan/PlanPage.tsx` | 1–140 | Carga con `ignore`, cabecera con acción, `PlanLoadError` |
| P1 | `src/lib/foods.ts` | all | `Food`, borrador y validación de ración (se copia para el formato de compra), `FOOD_COLUMNS` |
| P1 | `src/pages/catalog/FoodFields.tsx`, `FoodFormPage.tsx` | all | Campos «Ración» a imitar y foco al campo con error |
| P1 | `src/pages/today/MealCard.tsx`, `src/pages/today/CookingCardPage.tsx`, `src/pages/TodayPage.tsx` | all | Dónde van los avisos |
| P1 | `src/lib/catalogErrors.ts` | all | Claves de error de RPC → mensajes |
| P2 | `supabase/tests/meal_plan_rls.test.sql` | all | Estructura pgTAP (login, casas A y C, `plan(n)`) |
| P2 | `src/pages/plan/PlanPage.test.tsx`, `src/lib/plan.test.ts`, `src/lib/today.test.ts` | 1–90 | Mocks de `supabase`, `useAuth` y de la capa de datos |
| P2 | `src/test/dayFixtures.ts`, `src/test/dayData.ts` | all | Fixtures para tests puros |
| P2 | `e2e/plan.spec.ts`, `e2e/helpers.ts` | all | E2E con alta, catálogo e importación de dieta |
| P2 | `supabase/seed.sql` | all | Seed de demo que hay que ampliar |
| P2 | `.claude/PRPs/design/propuestas-estilo.html` | 375–405 | Mockup de Stock |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| Vistas con RLS | Postgres 15+ `create view ... with (security_invoker = true)` (docs de Supabase «Securing your API: views») | Sin `security_invoker`, la vista se salta la RLS de las tablas; con él aplica la del usuario |
| Tipos de vistas | `supabase gen types` | Las vistas salen en `Database['public']['Views']` y sus columnas son `T \| null`: hay que mapearlas |
| `on delete set null (col)` | Postgres 15+ | Ya se usa en `foods_portion_unit_fkey`; misma forma para `purchase_unit_id` |

No hace falta más investigación externa: todo usa patrones internos ya probados.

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
| `supabase/migrations/20261111130000_stock.sql` | CREATE | Enum, columnas de formato de compra, `stock_items`, `stock_movements`, vista `stock_levels`, RLS, RPC y `save_food` v3 |
| `supabase/tests/stock_rls.test.sql` | CREATE | RLS, aislamiento, validaciones y efectos de cada RPC |
| `supabase/seed.sql` | UPDATE | Formatos de compra y stock de demo (abierto, preparado, cerrado) |
| `src/types/database.ts` | UPDATE (generado) | `npm run db:types` |
| `src/lib/catalogErrors.ts` (+ test) | UPDATE | Claves `invalid_stock`, `stock_changed`, `purchase_unit_missing` |
| `src/lib/foods.ts` (+ test) | UPDATE | `purchaseStepG`, `purchaseUnitId`, borrador, validación y guardado |
| `src/pages/catalog/FoodFields.tsx`, `FoodFormPage.test.tsx` | UPDATE | Campos «Se compra por» |
| `src/test/dayFixtures.ts` | UPDATE | `makeFood` con los dos campos nuevos (`null`) |
| `src/lib/dayPortions.ts` (+ test) | UPDATE | `FixedLine` gana `dishId` e `isStaple` |
| `src/lib/dayView.ts` (+ test) | CREATE | `buildDayView`, `DayView` y `DayPerson`, movidos desde `useDayPortions.ts` |
| `src/pages/today/useDayPortions.ts` | UPDATE | Importa y reexporta de `@/lib/dayView` |
| `src/lib/stock.ts` (+ test) | CREATE | Capa de datos: `fetchStock`, `addStock`, `undoPurchase`, `moveStock`, `openStock`, `setStockQuantity` |
| `src/lib/stockView.ts` (+ test) | CREATE | Agrupar por sitio y sección, textos de cantidad y «abierto hace», avisos por comida |
| `src/lib/today.ts` (+ test), `src/test/dayData.ts` | UPDATE | `DayData.stock` |
| `src/pages/stock/StockPage.tsx` (+ test) | CREATE | Pestaña Stock |
| `src/pages/stock/StockItemPage.tsx` (+ test) | CREATE | Acciones sobre un envase |
| `src/pages/stock/AddStockPage.tsx` (+ test) | CREATE | Añadir alimento o plato preparado |
| `src/pages/stock/StockRow.tsx` | CREATE | Fila de stock (recipiente) |
| `src/pages/today/StockNotices.tsx` | CREATE | Avisos de abierto y de preparado (Hoy y ficha) |
| `src/pages/today/MealCard.tsx`, `src/pages/TodayPage.tsx`, `src/pages/today/CookingCardPage.tsx` (+ tests) | UPDATE | Mostrar avisos |
| `src/routes/paths.ts`, `src/routes/router.tsx` | UPDATE | Rutas `/stock`, `/stock/nuevo`, `/stock/:itemId` |
| `e2e/helpers.ts`, `e2e/plan.spec.ts` | UPDATE | Mover `currentMonday` e `importDietStartingToday` a los helpers |
| `e2e/stock.spec.ts` | CREATE | Flujo añadir → mover → abrir → ajustar → desechar |
| `CLAUDE.md` | UPDATE | Nota de stock (libro de movimientos, RPC) |

## NOT Building

- La pestaña **Compra**, el redondeo de la lista y las necesidades de la semana: son la **fase 7b** (`lista-compra.plan.md`). La 7a deja `/compra` con su marcador.
- Consumo de stock al confirmar comidas, descuento de los abiertos primero y orden de consumo (fase 9). El enum ya tiene `consume`.
- Ticket de Mercadona (fase 8) y notificaciones (fase 10).
- Crear automáticamente el plato preparado al cocinar una tanda (fase 9). Aquí se añade a mano desde Stock.
- El aviso del mockup «El tomate frito abierto te sirve para la faji-pizza del sábado» en la pantalla Stock (necesitaría cargar el plan allí). El aviso vive en «Hoy» y en la ficha.
- Partir un envase en varios a mano, fusionar lotes, editar el historial, caducidades.

---

## Step-by-Step Tasks

### Task 1: Migración `supabase/migrations/20261111130000_stock.sql`
- **ACTION**: crear la migración `20261111130000_stock.sql`. La fase 14 (otro worktree) reserva `20261111120000_diet_import_jobs.sql`: **no usar ese timestamp**. Regla acordada: la fase que se fusione en segundo lugar renombra su migración a un timestamp posterior al de la otra antes de abrir la PR (y regenera `src/types/database.ts` tras el rebase).
- **IMPLEMENT**:
  ```sql
  -- Fase 7: stock por envase y formato de compra. El stock es un libro de movimientos: stock_items guarda el envase
  -- (alimento o plato preparado) con su estado (sitio, abierto, semana de la lista) y stock_movements las entradas y
  -- salidas, que no se editan. La cantidad es la suma de los movimientos (vista stock_levels).
  --
  -- Regla de permisos: dato compartido de la casa → cualquier miembro, siempre por RPC.

  create type public.stock_movement_kind as enum ('purchase', 'entry', 'cooked', 'consume', 'discard', 'adjust', 'move', 'open');

  alter table public.foods
    add column purchase_step_g numeric(6,1) check (purchase_step_g > 0 and purchase_step_g <= 5000),
    add column purchase_unit_id uuid,
    add constraint foods_purchase_unit_fkey foreign key (id, purchase_unit_id)
      references public.food_units (food_id, id) on delete set null (purchase_unit_id),
    add constraint foods_purchase_step_or_unit check (purchase_step_g is null or purchase_unit_id is null);

  create table public.stock_items (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households (id) on delete cascade,
    food_id uuid,
    dish_id uuid,
    location public.storage_location not null,
    opened_on date,
    -- Lunes de la lista de la compra en la que se compró; null si no viene de la lista.
    list_week date check (list_week is null or extract(isodow from list_week) = 1),
    created_at timestamptz not null default now(),
    constraint stock_items_household_id_key unique (household_id, id),
    -- En cascada: un envase vacío no debe impedir borrar el alimento o el plato.
    constraint stock_items_food_fkey foreign key (household_id, food_id)
      references public.foods (household_id, id) on delete cascade,
    constraint stock_items_dish_fkey foreign key (household_id, dish_id)
      references public.dishes (household_id, id) on delete cascade,
    constraint stock_items_target check ((food_id is null) <> (dish_id is null)),
    constraint stock_items_dish_closed check (dish_id is null or (opened_on is null and list_week is null))
  );
  create index stock_items_food_idx on public.stock_items (household_id, food_id) where food_id is not null;
  create index stock_items_dish_idx on public.stock_items (household_id, dish_id) where dish_id is not null;
  create index stock_items_list_week_idx on public.stock_items (household_id, list_week) where list_week is not null;

  create table public.stock_movements (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households (id) on delete cascade,
    item_id uuid not null,
    kind public.stock_movement_kind not null,
    -- Gramos si el envase es de un alimento; raciones si es un plato preparado.
    delta numeric(9,2) not null,
    from_location public.storage_location,
    to_location public.storage_location,
    user_id uuid,
    created_at timestamptz not null default now(),
    constraint stock_movements_item_fkey foreign key (household_id, item_id)
      references public.stock_items (household_id, id) on delete cascade,
    constraint stock_movements_delta_by_kind check (
      (kind in ('purchase', 'entry', 'cooked') and delta > 0)
      or (kind in ('consume', 'discard') and delta < 0)
      or (kind = 'adjust' and delta <> 0)
      or (kind = 'move' and delta = 0 and from_location is not null and to_location is not null and from_location <> to_location)
      or kind = 'open'
    )
  );
  create index stock_movements_item_idx on public.stock_movements (household_id, item_id);

  -- security_invoker: la vista aplica la RLS de quien consulta.
  create view public.stock_levels with (security_invoker = true) as
  select i.id, i.household_id, i.food_id, i.dish_id, i.location, i.opened_on, i.list_week, i.created_at,
    sum(m.delta) as quantity
  from public.stock_items i
  join public.stock_movements m on m.household_id = i.household_id and m.item_id = i.id
  group by i.id
  having sum(m.delta) > 0;
  ```
  RLS: `enable row level security` en las dos tablas; política SELECT `"Miembros ven el stock"` / `"Miembros ven los movimientos"` con `(select private.is_household_member(household_id))`, `to authenticated`. Sin políticas de escritura. `revoke all on stock_items, stock_movements, stock_levels from anon, authenticated; grant select on ... to authenticated;` (tres objetos).

  Funciones auxiliares (`private`, `security definer` no hace falta: las llaman funciones definer):
  - `private.stock_quantity(item uuid) returns numeric language sql stable set search_path = ''`: `select coalesce(sum(delta), 0) from public.stock_movements where item_id = item`.
  - `private.locked_stock_item(hid uuid, item uuid) returns public.stock_items language plpgsql set search_path = ''`: `select * into r from public.stock_items where household_id = hid and id = item for update; if not found then raise exception 'not_found'; end if; return r;`

  RPC públicas, todas `language plpgsql security definer set search_path = ''`, empiezan por `if not (select private.is_household_member(hid)) then raise exception 'not_member'; end if;`, guardan `user_id = (select auth.uid())` en cada movimiento y llevan `revoke execute ... from public, anon; grant execute ... to authenticated;`:
  1. `add_stock(hid uuid, entry jsonb) returns uuid`. `entry`: `{food_id?, dish_id?, quantity, location, kind, opened?, list_week?}`. Valida (si no, `raise exception 'invalid_stock'`; envolver los casts en `begin ... exception when others then raise exception 'invalid_stock'; end`): exactamente uno de `food_id`/`dish_id`; el alimento o plato existe en `hid` (si no, `not_found`); alimento → `kind in ('purchase','entry')`, `quantity > 0 and <= 100000`; plato → `kind = 'cooked'`, `quantity` entero entre 1 y 100, sin `opened` ni `list_week`; `list_week` solo con `purchase` y debe ser lunes. Inserta el envase (`opened_on = current_date` si `opened`) y el movimiento con `delta = quantity`, `to_location = location`. Devuelve el id del envase.
  2. `undo_purchase(hid uuid, item uuid) returns void`. Bloquea con `private.locked_stock_item`; si `list_week is null` o el envase tiene algún movimiento que no sea su `purchase` → `raise exception 'stock_changed'`. Si no, borra el envase (los movimientos caen en cascada).
  3. `move_stock(hid uuid, item uuid, to_location public.storage_location) returns void`. Bloquea; si `location = to_location` no hace nada; si no, `update location` + movimiento `move` (delta 0, from/to).
  4. `open_stock(hid uuid, item uuid) returns uuid`. Bloquea; si es plato o ya está abierto → `invalid_stock`. `pack` = gramos de la unidad `foods.purchase_unit_id` del alimento (null si no tiene). `qty = private.stock_quantity(item)`. Si `pack is not null and qty > pack + 0.5`: crea un envase nuevo (mismo alimento y sitio, `opened_on = current_date`, `list_week = null`) con movimiento `open` `+pack`, y en el original movimiento `open` `-pack`; devuelve el id nuevo. Si no: `update opened_on = current_date` + movimiento `open` delta 0; devuelve el mismo id.
  5. `set_stock_quantity(hid uuid, item uuid, quantity numeric, reason public.stock_movement_kind) returns void`. `reason in ('adjust','discard')` o `invalid_stock`. Bloquea; `quantity >= 0` (≤ 100000; plato: entero ≤ 100); `delta = quantity - private.stock_quantity(item)`; si `delta = 0` no hace nada; `discard` exige `delta < 0`. Inserta el movimiento.

  `save_food` v3: copiar **entera** la versión de `20261102120000_portions.sql` (`create or replace`) y añadir el formato de compra con el mismo patrón que la ración: `purchase_unit_name text := nullif(trim(food->>'purchase_unit'), '')`; en el insert y el update, `purchase_step_g = case when purchase_unit_name is null then nullif(food->>'purchase_step_g', '')::numeric end` y, en el update, `purchase_unit_id = null`; tras guardar las unidades, enlazar `purchase_unit_id` por nombre como `portion_unit_id` y, si no aparece, `raise exception 'purchase_unit_missing'`. Mantener `revoke/grant` de `save_food`.
- **MIRROR**: REPOSITORY_PATTERN; `private.plan_entries_valid` (validación con `exception when others`); `foods_portion_unit_fkey` para la FK compuesta con `set null (col)`.
- **IMPORTS**: —
- **GOTCHA**:
  - `group by i.id` vale porque `id` es PK de `stock_items`.
  - Una RPC `security definer` salta la RLS: **toda** búsqueda de alimento, plato o envase lleva `household_id = hid`.
  - No dar `insert/update/delete` sobre las tablas: el libro solo crece por RPC (se verifica en pgTAP).
  - `current_date` es UTC en Supabase: «abierto hoy» puede quedarse en «ayer» de 0:00 a 1:00/2:00 en España. Aceptado (solo informativo).
  - Sin FK de `stock_movements.user_id` a `auth.users`: quien se va de la casa no rompe el historial.
- **VALIDATE**: `npm run db:reset` sin errores; `npx supabase db lint` sin avisos nuevos; Task 2 en verde.

### Task 2: Tests pgTAP `supabase/tests/stock_rls.test.sql`
- **ACTION**: crear el test con casa A (admin `1111…` + pareja `2222…`) y casa C (intruso `3333…`), como `meal_plan_rls.test.sql`.
- **IMPLEMENT** (al menos): RLS activada en las dos tablas; la vista tiene `security_invoker` (`select reloptions from pg_class where oid = 'public.stock_levels'::regclass` contiene `security_invoker=true`); `authenticated` no tiene INSERT/UPDATE/DELETE en `stock_items` ni `stock_movements` (`has_table_privilege`); la pareja (no admin) hace `add_stock` de un alimento y de un plato y los ve en `stock_levels` con su cantidad; el intruso no ve nada de A y su `add_stock(hid_a, …)` da `not_member`; `add_stock` en A con un `food_id` de C da `not_found`; validaciones `invalid_stock` (cantidad 0, plato con 2,5 raciones, `list_week` martes, `kind` incoherente, JSON roto); `move_stock` cambia el sitio y deja un movimiento `move`; `open_stock` sin formato por unidad abre el lote entero; con unidad de compra de 80 g y 240 g en stock separa un envase abierto de 80 g y deja 160 g cerrados; `set_stock_quantity` ajusta (delta correcto) y `discard` hacia arriba da `invalid_stock`; una vez a 0 el envase desaparece de `stock_levels`; `undo_purchase` borra una compra intacta y da `stock_changed` tras moverla; el intruso no puede mover/abrir/ajustar un envase de A (`not_member` con `hid_a`, `not_found` con `hid_c`); `save_food` guarda `purchase_unit` por nombre, `purchase_step_g`, y da `purchase_unit_missing` con un nombre que no es unidad del alimento; borrar un alimento borra su stock.
- **MIRROR**: TEST_STRUCTURE (pgTAP) de `meal_plan_rls.test.sql` (`throws_ok(sql, 'P0001', 'invalid_stock')`, `lives_ok`, `is`).
- **GOTCHA**: ajustar `select plan(n)` al número real de aserciones; insertar alimentos y platos base con `reset role` como en el test del plan (o con `public.save_food` logueado).
- **VALIDATE**: `npm run db:test` en verde (todos los ficheros).

### Task 3: Tipos y errores
- **ACTION**: `npm run db:types`; añadir a `KNOWN_ERRORS` de `src/lib/catalogErrors.ts`:
  - `['invalid_stock', 'Esa cantidad no vale. Revisa los datos e inténtalo de nuevo.']`
  - `['stock_changed', 'Esa compra ya se ha tocado en el stock: ajústala desde Stock.']`
  - `['purchase_unit_missing', 'El formato de compra tiene que ser una de las unidades caseras del alimento.']`
- **MIRROR**: ERROR_HANDLING.
- **GOTCHA**: añadir las claves **antes** de cualquier clave que sea prefijo suyo (la búsqueda es `includes`); ninguna lo es hoy.
- **VALIDATE**: `npm run typecheck`; test en `catalogErrors.test.ts` para las tres claves.

### Task 4: Formato de compra en alimentos (`src/lib/foods.ts`, `FoodFields.tsx`)
- **ACTION**: añadir `purchaseStepG: number | null` y `purchaseUnitId: string | null` a `Food`; `purchaseStepG: string` y `purchaseUnit: string` (nombre, `''` = ninguna) a `FoodDraft`; `FoodField` gana `'purchaseStepG' | 'purchaseUnit'`.
- **IMPLEMENT**: `FOOD_COLUMNS` + `purchase_step_g, purchase_unit_id`; `toFood`, borrador vacío y `foodToDraft` como los de ración; validación gemela de la de ración (unidad debe existir en el borrador → `failure('Elige una unidad de la lista para la compra.', 'purchaseUnit')`; paso de 0 a 5000 g → `failure('El múltiplo de compra va de más de 0 a 5000 g.', 'purchaseStepG')`); en el JSON de guardado `purchase_step_g` y `purchase_unit`. En `FoodFields`, debajo de «Ración», bloque «Se compra por» con el mismo par (selector de unidad con opción «Gramos» + campo «Múltiplo (g)» deshabilitado si hay unidad) y texto de ayuda «Sin rellenar: carnicería de 100 en 100 g, fruta por unidad si tiene ración por unidad». `keepPortionUnit` sirve también para la unidad de compra (quitar una unidad la limpia).
- **MIRROR**: el código de ración de `foods.ts` (líneas ~195–215 y 255–265) y de `FoodFields.tsx` (~145–165).
- **IMPORTS**: los mismos que ya usa el archivo.
- **GOTCHA**: actualizar `makeFood` de `src/test/dayFixtures.ts` y cualquier literal de `Food`/`FoodDraft` en tests (`grep -rn "portionUnitId" src`) con los dos campos nuevos a `null`/`''`.
- **VALIDATE**: tests de `foods.test.ts` (validación, mapeo de fila, JSON de guardado) y `FoodFormPage.test.tsx` (guardar con «lata» como formato); `npm test`.

### Task 5: `FixedLine` con plato y básico (`src/lib/dayPortions.ts`)
- **ACTION**: añadir a `FixedLine` `dishId: string | null` (null en alimentos sueltos de la opción) e `isStaple: boolean` (`ingredient.role === 'staple' || food.isStaple` en `dishLines`; `food.isStaple` en sueltos).
- **MIRROR**: tipos actuales de `dayPortions.ts`.
- **GOTCHA**: `MealCard` y `cookingCard` siguen igual (no usan los campos nuevos). Revisar literales `FixedLine` en tests (`toEqual` sobre líneas) y añadir los campos.
- **VALIDATE**: `npm test -- dayPortions cookingCard` en verde con dos casos nuevos (línea de plato con `dishId`; básico marcado).

### Task 6: Mover la vista del día a `src/lib/dayView.ts`
- **ACTION**: mover `DayPerson`, `DayView`, `buildDayView` y sus auxiliares (`localNoon`, `dietLabelOf`, `awayMealsOf`, `menuFor`) desde `src/pages/today/useDayPortions.ts` a `src/lib/dayView.ts` sin cambiar comportamiento. `useDayPortions.ts` importa de ahí y reexporta los tipos: `export type { DayPerson, DayView } from '@/lib/dayView'`.
- **GOTCHA**: la lógica no puede importar de `src/pages`. No cambiar la firma de `buildDayView(data: DayData, date: string)`.
- **VALIDATE**: `src/lib/dayView.test.ts` con lo que hoy se prueba indirectamente (persona sin medida → `portions: null`; «fuera» → comida libre para esa persona); `npm test` sin regresiones.

### Task 7: Capa de datos `src/lib/stock.ts`
- **ACTION**: crear tipos y funciones:
  ```ts
  export type StockItem = {
    id: string
    foodId: string | null
    dishId: string | null
    location: StorageLocation
    openedOn: string | null
    listWeek: string | null
    createdAt: string
    quantity: number
  }
  export type StockEntry =
    | { kind: 'purchase' | 'entry'; foodId: string; quantity: number; location: StorageLocation; opened?: boolean; listWeek?: string }
    | { kind: 'cooked'; dishId: string; quantity: number; location: StorageLocation }
  ```
  - `fetchStock(hid)`: `from('stock_levels').select('id, food_id, dish_id, location, opened_on, list_week, created_at, quantity').eq('household_id', hid).order('created_at')` → `StockItem[]` (las columnas de la vista son nullable en los tipos: convertir con `Number(row.quantity)` y aserciones donde la vista garantiza valor).
  - `addStock(hid, entry)` → `rpc('add_stock', { hid, entry: {...snake_case} })` → `Result<string>`.
  - `undoPurchase(hid, itemId)`, `moveStock(hid, itemId, to)`, `openStock(hid, itemId)` → `Result<string>` (id del envase abierto), `setStockQuantity(hid, itemId, quantity, reason: 'adjust' | 'discard')`.
  - Errores de carga → `failure(LOAD_FAILED)`; de escritura → `failure(catalogErrorMessage(error, SAVE_FAILED))`.
- **MIRROR**: ERROR_HANDLING y `src/lib/plan.ts` entero.
- **IMPORTS**: `supabase` de `@/lib/supabase`, `failure`/`Result` de `@/lib/result`, `LOAD_FAILED`/`SAVE_FAILED`/`catalogErrorMessage` de `@/lib/catalogErrors`, `StorageLocation` de `@/lib/catalogLabels`.
- **GOTCHA**: `addStock` ya admite `kind: 'purchase'` con `listWeek` y existe `undoPurchase`: los usará la fase 7b (lista). Aquí solo se prueban; ninguna pantalla de la 7a compra.
- **VALIDATE**: `src/lib/stock.test.ts` con el mock de cadena de `plan.test.ts`: mapeo de filas, argumentos exactos de cada RPC, error conocido (`invalid_stock`) y desconocido.

### Task 8: Vista del stock y avisos `src/lib/stockView.ts`
- **ACTION**: funciones puras:
  - `OPEN_WARNING_DAYS = 3`; `openedText(openedOn, today)` → «Abierto hoy» / «Abierto ayer» / «Abierto hace N días» (`daysBetween`); `isLongOpen(openedOn, today)`.
  - `stockSections(items, location)` → `{ opened: StockItem[]; prepared: StockItem[]; closed: StockItem[] }` del sitio, cada sección ordenada por nombre (recibe un `nameOf(item)`).
  - `stockSummary(items)` → `{ products: number; opened: number }` de toda la casa (para el subtítulo).
  - `stockQuantityText(item, food | dish)` → plato «3 rac.» (`1 rac.`); alimento con unidad de ración o, si no, de compra (`food.purchaseUnitId`) → «8 ud» / «3 latas» redondeando a 1 decimal y anteponiendo «~» si no es entero; si no, gramos (y kg desde 1000).
  - `stockNotices(entry: MenuEntry, view: DayView, stock: StockItem[], today: string)` → `Array<{ kind: 'opened'; foodName; location; text } | { kind: 'prepared'; dishName; servings; location }>`: alimentos de la comida = principales de las personas que no están fuera + `fixedLines` no básicos; un aviso por envase abierto de esos alimentos; un aviso por plato de la opción con raciones preparadas (agrupadas por sitio).
- **IMPORTS**: `daysBetween` de `@/lib/dates`, `LOCATION_LABEL` de `@/lib/catalogLabels`, `fixedLines` de `@/lib/dayPortions`, tipos de `@/lib/dayView`, `@/lib/stock`, `@/lib/foods`, `@/lib/dishes`.
- **VALIDATE**: tests de cada función (incluye: abierto de un alimento que solo come quien está fuera → sin aviso; dos envases abiertos del mismo alimento → dos avisos; plato preparado en nevera y congelador).

### Task 9: Stock en `DayData` (`src/lib/today.ts`)
- **ACTION**: `DayData` gana `stock: StockItem[]`; `fetchDayData` añade `fetchStock(householdId)` al `Promise.all` y falla con `DAY_LOAD_FAILED` si falla. Actualizar `src/test/dayData.ts` (`stock: []` por defecto) y `today.test.ts` (mock de `stock_levels`).
- **VALIDATE**: `npm test -- today` en verde.

### Task 10: Avisos en «Hoy» y en la ficha
- **ACTION**: crear `src/pages/today/StockNotices.tsx` que pinta lo que devuelve `stockNotices`:
  - Abierto: bloque Aviso de `DESIGN.md` (`rounded-card bg-warning-soft text-warning-foreground px-3 py-2.5 text-[13.5px]`, icono `PackageOpen` 20 px, `role="status"`): «Usa el **tomate frito** abierto de la nevera · abierto hace 4 días».
  - Preparado: línea neutra con `Badge` (`CookingPot`): «Hay 3 raciones preparadas en el congelador».
  `MealCard` recibe `notices` y los pinta debajo del título del plato; `TodayPage` los calcula con `stockNotices(entry, view, data.stock, today)` (exponer `stock` en `DayView`/`DayState` o pasar `DayData`: lo más simple es añadir `stock: StockItem[]` a `DayView` en `buildDayView`). `CookingCardPage` los pinta encima de los ingredientes.
- **MIRROR**: `MealCard` (badges, `cn`, `text-label`), `DESIGN.md` § Aviso.
- **GOTCHA**: «One Ring Rule» intacta (los avisos no llevan anillo). Calabaza solo para abiertos.
- **VALIDATE**: `TodayPage.test.tsx` y `CookingCardPage.test.tsx`: con un envase abierto del alimento de una comida sale el aviso con `role="status"`; sin stock no sale nada.

### Task 11: Rutas
- **ACTION**: en `paths.ts`: `newStock: '/stock/nuevo'`, `stockItemPath = (id) => \`/stock/${id}\``. En `router.tsx`: sustituir el `PlaceholderPage` de `stock` por `StockPage` y añadir `stock/nuevo` (antes que `stock/:itemId`) y `stock/:itemId`.
- **VALIDATE**: `App.test.tsx`/`BottomNav.test.tsx` siguen en verde; navegar a `/stock` no muestra el marcador (`/compra` sigue con él hasta la 7b).

### Task 12: Pantalla Stock (`src/pages/stock/StockPage.tsx`, `StockRow.tsx`)
- **ACTION**: carga `fetchStock`, `fetchFoods`, `fetchDishes` en paralelo (con `ignore` en el efecto como `PlanPage`); `?sitio=pantry|fridge|freezer` (por defecto `fridge`) en `Segmented` con `label="Ubicación"`; `PageHeader` «Stock» con subtítulo `stockSummary` («23 productos · 2 abiertos», «Nada en casa todavía» si 0) y `action` = botón de icono `Plus` (`asChild` + `Link` a `/stock/nuevo`, `aria-label="Añadir al stock"`). Secciones con `h2 text-section` «Envases abiertos», «Platos preparados», «Cerrados» (solo las que tienen filas); vacío del sitio: `Card` «No hay nada en la nevera.» + enlace «Añadir». `StockRow`: `Link` a `stockItemPath` con `min-h-12 rounded-card bg-card shadow-recipiente px-3 py-2.5 dark:ring-1 dark:ring-border`, nombre (`text-body font-[650]`), debajo badge («Abierto hace 4 días» en aviso si `isLongOpen`; plato: «Hecho el 3 nov» con `formatDay` de `createdAt.slice(0,10)`) y a la derecha la cantidad en `text-quantity tabular-nums` (`stockQuantityText`). Error de carga → `PlanLoadError` con «Reintentar».
- **VALIDATE**: `StockPage.test.tsx`: secciones por sitio, cambio de sitio actualiza `?sitio=`, subtítulo, vacío, error y reintento.

### Task 13: Envase (`src/pages/stock/StockItemPage.tsx`)
- **ACTION**: carga el stock y el catálogo (mismas funciones), busca el envase por `:itemId`; si no está → «Ya no está en el stock.» + `BackLink` a Stock. Muestra nombre (`text-display`), cantidad y sitio, badge de abierto. Acciones:
  - «Mover a» `Segmented showLabel` con el sitio actual: al tocar otro → `moveStock` (deshabilitado mientras guarda) y actualiza en local.
  - «Marcar abierto» (solo alimento cerrado) → `openStock`; si devuelve otro id (envase separado), `navigate(stockItemPath(nuevo), { replace: true })`.
  - Formulario «Cantidad que queda» (en la unidad que muestra `stockQuantityText`; convertir a gramos al guardar) + «Guardar» → `setStockQuantity(…, 'adjust')`.
  - «Desechar» (`variant="outline"`, texto destructivo, icono `Trash2`) → confirmación tipo `ConfirmDelete` («¿Desechar todo el tomate frito? Contará como comida tirada.») → `setStockQuantity(…, 0, 'discard')` y vuelve a `/stock?sitio=<sitio>`.
  Errores con `role="alert"` junto a la acción que ha fallado.
- **GOTCHA**: un plato preparado no tiene «Marcar abierto» y su cantidad son raciones enteras.
- **VALIDATE**: test de cada acción (argumentos de la RPC, error mostrado, navegación tras desechar y tras separar un envase).

### Task 14: Añadir (`src/pages/stock/AddStockPage.tsx`)
- **ACTION**: `Segmented` «Alimento» / «Plato preparado». Alimento: `SelectField` con los alimentos no básicos (ordenados), cantidad (`Field` con `inputMode="decimal"`) + unidad (`NativeSelect`: «g» y las unidades caseras del alimento; por defecto su unidad de compra o de ración si tiene), «Dónde» (`Segmented showLabel`, por defecto `food.location`, se actualiza al cambiar de alimento salvo que el usuario lo haya tocado), `CheckboxRow` «Ya está abierto». Plato: `SelectField` de platos, raciones (entero 1–100), «Dónde» (por defecto Nevera). Botón primario «Añadir» → `addStock` (`kind: 'entry'` / `'cooked'`) → `navigate('/stock?sitio=<sitio>')`. Validación en el cliente con mensajes por campo («Elige un alimento.», «Pon una cantidad mayor que 0.», «Las raciones van de 1 a 100.»), con `parseDecimal` de `@/lib/nutrition` y foco al campo con error (patrón de `FoodFormPage`).
- **VALIDATE**: test: añade alimento en unidades (convierte a gramos), plato preparado, validaciones, error de la RPC.

### Task 15: Seed de demo (`supabase/seed.sql`)
- **ACTION**: tras cargar catálogo y dieta, con los claims del usuario 1: formatos de compra (huevo por «docena» si existe la unidad, si no por su unidad; atún por «lata»; pechuga de pollo paso 100 g); stock con `public.add_stock`: tomate frito (o el alimento abierto que encaje con la dieta de demo) abierto en nevera hace días (`update public.stock_items set opened_on = current_date - 4` como postgres tras crearlo), huevos 8 ud cerrados en nevera, arroz en despensa, merluza en congelador, un plato preparado de la dieta con 3 raciones en el congelador.
- **GOTCHA**: usar solo alimentos que existan en `load_starter_catalog` (buscar por nombre con `lower(name)`); el seed solo corre en local.
- **VALIDATE**: `npm run db:reset` y entrar con `dani@demo.test`: Stock muestra datos en los tres sitios y «Hoy» enseña el aviso del envase abierto si una comida de hoy lo usa.

### Task 16: E2E `e2e/stock.spec.ts`
- **ACTION**: alta + casa + «Cargar alimentos y platos» + importar la dieta de ejemplo desde el lunes actual. Extraer `currentMonday` e `importDietStartingToday` de `e2e/plan.spec.ts` a `e2e/helpers.ts` y reutilizarlos en los dos specs (la fase 14 puede tocar `e2e/diets.spec.ts`: no tocar ese archivo). Pasos: (1) Stock vacío muestra «No hay nada en la nevera.»; (2) `+` → añadir «Pechuga de pollo» 500 g en Nevera → aparece en «Cerrados»; (3) abrir el envase → «Mover a» Congelador → aparece en Congelador y no en Nevera; (4) «Marcar abierto» → «Abierto hoy» en «Envases abiertos»; (5) cantidad que queda 200 → «200 g»; (6) añadir un plato preparado de la dieta (3 raciones, Congelador) → «3 rac.» en «Platos preparados»; (7) el aviso del envase abierto sale en la ficha de una comida con pollo (`/ficha/<fecha>/<comida>`, eligiendo un día y comida de la dieta de ejemplo que lleve pechuga); (8) desechar → desaparece; (9) captura a 390 px.
- **VALIDATE**: `npm run test:e2e` en verde (parar el `vite preview` del 4173 si `.env.local` cambió).

### Task 17: Documentación
- **ACTION**: en `CLAUDE.md` (sección Notas) añadir: «Stock (fase 7a): libro de movimientos (`stock_items` + `stock_movements`, vista `stock_levels` con `security_invoker`); solo se escribe por las RPC `add_stock`, `undo_purchase`, `move_stock`, `open_stock` y `set_stock_quantity`. Los avisos de «Hoy» se derivan del stock (`src/lib/stockView.ts`).» La fase 14 también añade notas a `CLAUDE.md`: al hacer rebase, conservar las dos.
- **VALIDATE**: lectura del diff.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `openedText` | hoy / ayer / hace 4 días | «Abierto hoy» / «Abierto ayer» / «Abierto hace 4 días» | Sí |
| `isLongOpen` | 2 y 3 días | false / true | Sí |
| `stockSections` | lotes de los tres sitios | solo los del sitio, por sección y nombre | No |
| `stockQuantityText` | huevo 480 g (ud 60 g) / atún 156 g (lata 52 g) / 1350 g / plato 1 | «8 ud» / «3 latas» / «1,4 kg» / «1 rac.» | Sí |
| `stockNotices` | tomate frito abierto, faji-pizza | aviso con «hace 4 días» | No |
| `stockNotices` fuera | abierto de un alimento que solo come quien está fuera | sin aviso | Sí |
| `stockNotices` preparado | 3 raciones en el congelador del plato de la comida | aviso neutro | No |
| `foods` formato de compra | unidad «lata» / paso 100 / unidad inexistente | JSON de guardado / error en `purchaseUnit` | Sí |
| pgTAP `open_stock` | 240 g, lata de 80 g | 80 g abierto + 160 g cerrado | Sí |
| pgTAP aislamiento | intruso con `hid_a` | `not_member` | Sí |
| pgTAP `undo_purchase` | compra movida | `stock_changed` | Sí |

### Edge Cases Checklist
- [ ] Alimento borrado con stock (cascada)
- [ ] Cantidades enormes (100000 g) y decimales con coma («0,5»)
- [ ] Envase que llega a 0 (desaparece de la vista; su página dice «Ya no está en el stock»)
- [ ] Dos personas ajustando el mismo envase a la vez (bloqueo `for update`)
- [ ] Red caída en una acción (error junto a la acción, el estado no cambia)
- [ ] Intruso de otra casa (pgTAP)
- [ ] Stock vacío en un sitio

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
npm test -- stock dayView today foods catalogErrors dayPortions TodayPage CookingCardPage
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
npm run db:types
```
EXPECT: migraciones y seed sin errores; pgTAP en verde; `src/types/database.ts` sin diferencias tras regenerar.

### Build
```bash
npm run build
```
EXPECT: build de producción correcto.

### E2E
```bash
npm run test:e2e
```
EXPECT: todos los specs en verde (incluido `stock.spec.ts`).

### Browser Validation
Arrancar la preview `dev` (`.claude/launch.json`), entrar con `dani@demo.test` / `demo-1234` y revisar Stock (tres sitios, envase, añadir) y los avisos de «Hoy» a 390 px en claro y oscuro.

### Manual Validation
- [ ] Mover un envase cuesta 1 toque desde su página
- [ ] «Hoy» muestra el aviso del envase abierto en la comida que lo usa
- [ ] Mover al congelador y volver a la nevera deja dos movimientos `move`
- [ ] Abrir una de 3 latas deja 1 abierta y 2 cerradas

---

## Acceptance Criteria
- [ ] Todas las tareas completadas
- [ ] Todos los comandos de validación pasan
- [ ] Tests escritos y en verde (≥ 80 %)
- [ ] Sin errores de tipos ni de lint
- [ ] Coincide con el diseño de UX (390 px, claro y oscuro)

## Completion Checklist
- [ ] Sigue los patrones (Result, RPC `security definer` con `hid`, lógica pura en `src/lib`)
- [ ] Errores con claves cortas traducidas en `catalogErrors.ts`
- [ ] Sin `console.log`
- [ ] Tests con los patrones de mocks del proyecto
- [ ] Sin valores mágicos (constantes con nombre)
- [ ] `CLAUDE.md` actualizado
- [ ] Nada fuera de alcance (ver «NOT Building»)
- [ ] Autocontenido: no hacen falta preguntas durante la implementación

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Archivos compartidos con la **fase 14** (worktree `catalogo-alimentos-fase-3-1af7ef`, rama `claude/gemini-direct-import-dc0176`): `src/types/database.ts`, `src/lib/catalogErrors.ts`, `CLAUDE.md`, el orden de las migraciones y la tabla de fases del PRD | Media | Medio | Timestamps distintos (14: `20261111120000`, 7a: `20261111130000`). La que se fusione en segundo lugar hace rebase, renombra su migración a un timestamp posterior si hace falta y regenera los tipos. `catalogErrors` y `CLAUDE.md` solo añaden líneas: conservar las de las dos |
| Cambiar `FixedLine` y mover `buildDayView` rompe tests existentes | Media | Bajo | Tareas 5 y 6 aisladas y validadas antes de seguir |
| `current_date` en UTC para «abierto hoy» | Baja | Bajo | Solo informativo; aceptado |
| Hasta la fase 9 nada descuenta del stock lo que se come | Alta | Medio | Ajustar o desechar a mano desde Stock; la fase 9 lo cierra |

## Notes
- La 7b (`lista-compra.plan.md`) no tiene migración: usa `add_stock` (`purchase` + `list_week`) y `undo_purchase`, que crea esta fase. Por eso se prueban en pgTAP aquí.
- La sesión principal escribe el informe en `.claude/PRPs/reports/stock-report.md` (las subsesiones no escriben en `.claude/`).
