# Plan: Crear sin salir del flujo (fase 16)

## Summary

Tres fricciones del uso real: (1) en la importación, un plato que la dieta nombra pero que no está en la biblioteca ni lo trae la IA solo se puede **elegir** de los existentes; (2) si al crear un plato (o al revisar el ticket, o al añadir stock) falta un alimento, hay que salir a Alimentos y **se pierde todo lo hecho**; (3) el rango por ración de una principal se pide siempre en gramos, aunque el alimento se coma por **unidades** (huevos). El plan: los platos que faltan se crean solos como «plato nuevo» con «¿Es uno que ya tienes?» y deshacer (igual que los alimentos de la fase 15); un formulario de alimento rápido como **sub-vista** (estado, no ruta) dentro del editor de platos, del editor de plato nuevo de la importación, de la revisión del ticket y de «Añadir al stock»; y el rango por ración en la unidad de ración del alimento, guardado en gramos como hoy (sin migración ni cambios en el motor).

## User Story

Como usuario 1, quiero crear el alimento o el plato que me falta en el mismo sitio donde me doy cuenta de que falta, y poner el rango de los huevos en huevos, para no perder lo que estaba haciendo ni hacer cuentas de gramos.

## Problem → Solution

Plato desconocido en la importación → solo un desplegable de platos existentes · Falta un alimento a mitad de un plato/ticket/stock → salir a Más → Alimentos, crear, volver y empezar de cero · «mín. g / máx. g» para huevos → plato nuevo creado solo y completable o sustituible en la revisión · «Crear alimento nuevo…» en el propio desplegable, con un formulario que vuelve al punto exacto con el alimento ya elegido · rango «mín. / máx.» en huevos (o la unidad que se elija), convertido a gramos al guardar.

## Metadata

- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 16 · Crear sin salir del flujo
- **Estimated Files**: ~24 (lógica: `dishes.ts`, `foods.ts`, `dietImport.ts`, `dietProblems.ts` + tests; UI: `QuickFoodForm.tsx` nuevo, `IngredientEditor.tsx`, `DishFields.tsx`, `DishFormPage.tsx`, `NewDishEditor.tsx`, `ImportDietPage.tsx`, `ReviewStep.tsx`, `ProblemsPanel.tsx`, `ReceiptLineRow.tsx`, `ReceiptReview.tsx`, `ReceiptPage.tsx`, `AddStockPage.tsx` + tests; E2E `catalog.spec.ts`, `diets.spec.ts`, `receipt.spec.ts`, `stock.spec.ts`; docs). **Sin migración, sin Edge Functions.**

---

## Decisiones del usuario (13-11-2026)

1. **Platos que faltan en la importación: igual que los alimentos de la fase 15.** Se crean solos como plato nuevo (nombre, sin ingredientes), con aviso «Faltan los ingredientes»; en su ficha, «Parecidos» y «¿Es uno que ya tienes?» para usar otro plato, con deshacer.
2. **Crear un alimento sin salir: en el editor de platos, en el editor de plato nuevo de la importación, en la revisión del ticket y en «Añadir al stock».**
3. (Derivada de la petición) **El rango por ración de una principal se escribe en la unidad de ración del alimento** si la tiene (huevo), con un selector para cambiar a gramos u otra unidad; en la base de datos se sigue guardando en gramos (`dish_ingredients.min_amount/max_amount`), así que el motor (`dishSolver.ts`, `portionRounding.ts`) no cambia.

---

## UX Design

Componentes y tokens de `DESIGN.md`: `Card` (recipiente, `rounded-card`, `shadow-recipiente`), `NativeSelect`/`SelectField`, `Field`, `Button` (primario uno por recipiente; `outline` para secundarias; alto ≥ 44 px), `Badge` (neutro / `variant="warning"` en `calabaza-soft`), `BackButton` («Volver a…»), `PageHeader`, texto `text-section`/`text-body`/`text-label`, cantidades con `tabular-nums`, iconos Lucide (`Plus`). Nada de colores sueltos.

### Before

```
Nuevo plato                         Revisión de la dieta
┌───────────────────────────┐       ┌──────────────────────────────┐
│ Alimento [Elige ▾]        │       │ Para resolver (1)            │
│  (no está el que necesito)│       │ Plato «Revuelto de setas»    │
│ → salir a Alimentos       │       │ [Elige… ▾] (solo existentes) │
│ → se pierde el plato      │       └──────────────────────────────┘
│ mín. g [  ] máx. g [  ]   │  ← huevos en gramos
└───────────────────────────┘
```

### After

```
Nuevo plato                              Alimento nuevo (sub-vista)
┌───────────────────────────────┐        ┌───────────────────────────────┐
│ Alimento [Elige ▾]            │  ──►   │ ‹ Volver al plato             │
│   · Crear alimento nuevo…     │        │ Nuevo alimento                │
│   · Proteínas: Huevo, Pollo…  │        │ (FoodFields)                  │
│ Rango por ración, en [huevo ▾]│  ◄──   │ [Guardar y usar]              │
│ mín. [2]   máx. [3]           │        └───────────────────────────────┘
│ ≈ 120–180 g                   │   vuelve con el alimento elegido y el
└───────────────────────────────┘   resto del plato intacto

Revisión de la dieta                      Plato de la dieta (sub-vista)
┌───────────────────────────────┐        ┌───────────────────────────────┐
│ Platos nuevos (2)             │  ──►   │ Parecidos: [Revuelto de ajos] │
│ Revuelto de setas             │        │ ¿Es uno que ya tienes?        │
│  [Faltan los ingredientes]    │        │ [Crear «Revuelto de setas» ▾] │
│ Lentejas con chorizo  [Tanda] │        │ (DishFields)                  │
│ Guardar dieta (faltan 1)      │        │ [Listo] / [Usar Revuelto de…] │
└───────────────────────────────┘        └───────────────────────────────┘
```

### Interaction Changes

| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Desplegable «Alimento» de un ingrediente (biblioteca e importación) | Solo alimentos existentes | Primera opción tras «Elige un alimento»: «Crear alimento nuevo…» | Abre sub-vista; al guardar vuelve con ese alimento elegido en ESE ingrediente |
| Editor de platos sin alimentos en el catálogo | «Primero añade alimentos · Ir a Alimentos» | Se muestra el formulario; se crean desde el desplegable | Quita el bloqueo |
| Rango de una principal | `mín. g` / `máx. g` | Selector «Rango por ración, en» (g + unidades del alimento; por defecto la unidad de ración) + `mín.` / `máx.` + «≈ 120–180 g» | Cambiar de unidad convierte los números escritos |
| Plato desconocido en la importación | Problema «Plato «X»» con desplegable de existentes | Plato nuevo creado solo, en «Platos nuevos» con `Badge warning` «Faltan los ingredientes»; cuenta en «faltan N» | Ficha con Parecidos, «¿Es uno que ya tienes?», «Usar X» y deshacer |
| Línea del ticket sin alimento | Elegir existente o «Dejar para luego» | + «Crear alimento nuevo…» con nombre y producto de Mercadona de la línea | Vuelve a la línea con el alimento elegido; las demás líneas no cambian |
| Añadir al stock | Elegir existente | + «Crear alimento nuevo…» | Vuelve con el alimento elegido, unidad y ubicación por defecto |

Edge cases de UX: cancelar la sub-vista no cambia nada; error al guardar (nombre duplicado, red) se queda en la sub-vista con el mensaje; el alimento creado es básico de despensa en «Añadir al stock» → no se puede meter en stock, se vuelve con el aviso «Los básicos de despensa no van al stock.»; al volver de la sub-vista se hace scroll a la fila/ingrediente de origen.

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 142-290 | Tokens y componentes (obligatorio en UI) |
| P0 | `PRODUCT.md` | all | Voz y tono de los textos |
| P0 | `CLAUDE.md` | all | Convenciones, fase 15 (`createMissingFoods`, `useOtherFood`) |
| P0 | `src/lib/dishes.ts` | 38-60, 203-352 | `IngredientDraft`, `newIngredientDraft`, `dishToDraft`, `parsePortionRange`, `validateDishDraft` |
| P0 | `src/pages/catalog/IngredientEditor.tsx` | all | Donde van el «Crear alimento nuevo…» y el rango en unidades |
| P0 | `src/lib/dietProblems.ts` | 19-140, 230-457 | Problemas, `createMissingFoods`, `pendingCount`, `useOtherFood`/`undoOtherFood` (patrón a copiar para platos) |
| P0 | `src/pages/diets/import/NewFoodEditor.tsx` | all | UI de «Parecidos» + «¿Es uno que ya tienes?» a copiar en `NewDishEditor` |
| P0 | `src/pages/diets/ImportDietPage.tsx` | all | `draftFor`, vistas `dish`/`food`, `replaceDish` |
| P1 | `src/lib/dietImport.ts` | 1-150, 230-290 | `NewDish`, `NewFood`, `allFoods` (bug `portionUnitId: null`), construcción de ingredientes |
| P1 | `src/pages/catalog/DishFormPage.tsx`, `DishFields.tsx` | all | Estado del borrador del plato |
| P1 | `src/pages/catalog/FoodFormPage.tsx`, `FoodFields.tsx` | all | Formulario y validación de alimento a reutilizar |
| P1 | `src/lib/foods.ts` | 1-120, 140-230 | `emptyFoodDraft`, `validateFoodDraft`, `saveFood` (devuelve el id), `fetchFood` |
| P1 | `src/pages/diets/import/ReviewStep.tsx`, `NewFoodsSection.tsx`, `ProblemsPanel.tsx` | all | Lista de platos nuevos y avisos |
| P1 | `src/lib/dietPayload.ts` | 60-120 | Qué platos nuevos se guardan y su validación |
| P1 | `src/pages/stock/ReceiptReview.tsx`, `ReceiptLineRow.tsx`, `ReceiptPage.tsx` | all | Estado de las líneas del ticket; `chooseFood` |
| P1 | `src/pages/stock/AddStockPage.tsx`, `useStockData.ts` | all | `chooseFood`, `reload` |
| P2 | `src/lib/portionRounding.ts`, `src/lib/dishSolver.ts:40-50` | — | Confirmar que el rango sigue en gramos y los huevos se redondean a unidades |
| P2 | `src/lib/foodNames.ts:35-54` | — | `similarFoods` (genérica `{id,name}`; vale para platos) |
| P2 | `src/pages/catalog/DishFormPage.test.tsx`, `src/lib/dietMissingFoods.test.ts`, `src/pages/diets/ImportDietPage.test.tsx` | — | Patrones de test |

## External Documentation

No external research needed — feature uses established internal patterns.

---

## Patterns to Mirror

### SUBVISTA_ESTADO_NO_RUTA
```tsx
// SOURCE: src/pages/diets/import/NewDishEditor.tsx:18-19
// Sub-vista de la revisión: estado, no ruta, para no perder el borrador al editar.
export function NewDishEditor({ dish, foods, onDone, onCancel }: NewDishEditorProps) {
```
```tsx
// SOURCE: src/pages/diets/ImportDietPage.tsx:258-283 — la página decide qué pintar según `view`
if (view.kind === 'dish' && draft) { ... return <NewDishEditor key={view.id} ... /> }
```
La sub-vista de alimento rápido se pinta **dentro** del componente que tiene el borrador (DishFormPage, NewDishEditor, ReceiptReview, AddStockPage) con un `useState<... | null>` local: el borrador sigue en el estado del padre y no se pierde.

### CREAR_O_USAR_OTRO (fase 15)
```tsx
// SOURCE: src/pages/diets/import/NewFoodEditor.tsx:76-80, 111-139
const chosen = options.find((option) => option.id === choice)
const usingOther = choice !== SELF && chosen !== undefined
...
<NativeSelect label="¿Es uno que ya tienes?" value={usingOther ? choice : SELF}
  options={[{ value: SELF, label: `Crear «${food.name}»` }]} groups={groups} onChange={setChoice} />
...
<Button type="submit">{usingOther && chosen ? `Usar ${chosen.name}` : 'Listo'}</Button>
```

### CREAR_LO_QUE_FALTA (fase 15)
```ts
// SOURCE: src/lib/dietProblems.ts:276-298
export function createMissingFoods(draft, catalog, newId = () => crypto.randomUUID()): ImportDraft {
  let next = draft
  for (const problem of findProblems(draft, catalog)) {
    if (problem.kind !== 'food' || problem.name.trim() === '') continue
    ...
    next = resolveFood({ ...next, newFoods: [...next.newFoods, food] }, problem.name, id, catalog)
  }
  return next
}
```

### ERROR_HANDLING (Result + FailureDetail)
```ts
// SOURCE: src/lib/foods.ts:202-211 y src/lib/result.ts
export async function saveFood(householdId: string, input: SaveFoodInput): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('save_food', { ... })
  if (error) return failure(catalogErrorMessage(error))
  markPlanChanged()   // (si ya lo hace; respetar lo que haya)
  return { data, error: null }
}
```
En UI: `setError(failure)` y `<p id={errorId} role="alert" className="text-body text-destructive">`; `focusInvalid(event.currentTarget)` tras un error de validación (`src/pages/catalog/FoodFormPage.tsx:70-80`).

### REINTENTO_SIN_DUPLICAR
```ts
// SOURCE: src/pages/diets/ImportDietPage.tsx:150-160 (starterStored)
// Si ya está cargado en el servidor y solo falló la lectura, reintentar solo relee: no se vuelve a cargar.
if (!starterStored) { const result = await loadStarterCatalog(householdId); ... setStarterStored(true) }
```

### LOGGING
No hay logging en cliente (sin `console.*`); los errores se muestran en la UI. Mantenerlo.

### TEST_STRUCTURE
```ts
// SOURCE: src/pages/catalog/DishFormPage.test.tsx:7-26
const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchFoods: vi.fn(), fetchDish: vi.fn(), saveDish: vi.fn(), deleteDish: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/foods', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/foods')>()), fetchFoods: mocks.fetchFoods }))
```
```ts
// SOURCE: src/lib/dietMissingFoods.test.ts:21-33 — borradores de importación con dietTestKit (CATALOG, counter)
return buildImportDraft(file, CATALOG, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
```

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `src/lib/dishes.ts` | UPDATE | `rangeUnit` en `IngredientDraft`; conversión unidad↔gramos; `dishToDraft(dish, foods)`; validación en gramos |
| `src/lib/dishes.test.ts` | UPDATE | Tests del rango en unidades |
| `src/lib/foods.ts` | UPDATE | `quickFoodDraft(...)` y `createFood(householdId, input)` (guardar + leer) |
| `src/lib/foods.test.ts` | UPDATE | Tests de `createFood` (mock de supabase como en el resto) |
| `src/lib/dietImport.ts` | UPDATE | `NewDish.origin/replacement`, `NewFoodOrigin` + `'manual'`, `allFoods` con `portionUnitId`, rango en unidad de ración al construir |
| `src/lib/dietProblems.ts` | UPDATE | `createMissingDishes`, `useOtherDish`, `undoOtherDish`, `importDishes`, `dishesNeedingData`, `pendingCount`, `dishReviewReason` |
| `src/lib/dietMissingDishes.test.ts` | CREATE | Tests de lo anterior (como `dietMissingFoods.test.ts`) |
| `src/lib/dietPayload.ts` | UPDATE | Solo si hace falta: los platos sustituidos no se guardan (ya lo hace `isDishInUse`), revisar |
| `src/pages/catalog/QuickFoodForm.tsx` | CREATE | Sub-vista reutilizable de alimento nuevo |
| `src/pages/catalog/QuickFoodForm.test.tsx` | CREATE | Validación, cancelar, error |
| `src/pages/catalog/IngredientEditor.tsx` | UPDATE | Opción «Crear alimento nuevo…»; rango en unidades |
| `src/pages/catalog/DishFields.tsx` | UPDATE | Pasa `onCreateFood(ingredientKey)` |
| `src/pages/catalog/DishFormPage.tsx` | UPDATE | Sub-vista + `createFood`; quitar el bloqueo «Primero añade alimentos»; `dishToDraft(data, foods)` |
| `src/pages/catalog/DishFormPage.test.tsx` | UPDATE | Crear alimento a mitad del plato conserva el borrador; rango en huevos |
| `src/pages/diets/import/NewDishEditor.tsx` | UPDATE | Sub-vista de alimento (crea `NewFood` en el borrador); «¿Es uno que ya tienes?» para platos `missing` |
| `src/pages/diets/ImportDietPage.tsx` | UPDATE | `draftFor` con `createMissingDishes`; `onCreateFood`, `onUseOtherDish`, `onUndoOtherDish` |
| `src/pages/diets/ImportDietPage.test.tsx` | UPDATE | Plato que falta → plato nuevo; usar otro / deshacer; alimento creado desde un plato nuevo |
| `src/pages/diets/import/ReviewStep.tsx` | UPDATE | Lista con `importDishes` (usados + sustituidos), badges |
| `src/pages/diets/import/ProblemsPanel.tsx` | UPDATE | Platos: solo quedan los de nombre vacío (sin cambio de código si el filtro lo da `findProblems`) |
| `src/pages/stock/ReceiptLineRow.tsx` | UPDATE | Opción «Crear alimento nuevo…» → `onCreateFood()` |
| `src/pages/stock/ReceiptReview.tsx` | UPDATE | Sub-vista + `onFoodCreated` |
| `src/pages/stock/ReceiptPage.tsx` | UPDATE | Añade el alimento creado a `catalog.foods` sin re-emparejar |
| `src/pages/stock/ReceiptPage.test.tsx` | UPDATE | Crear alimento desde una línea |
| `src/pages/stock/AddStockPage.tsx` | UPDATE | Sub-vista + elegir el creado |
| `src/pages/stock/AddStockPage.test.tsx` | UPDATE | Crear alimento y añadir stock |
| `e2e/catalog.spec.ts`, `e2e/diets.spec.ts`, `e2e/receipt.spec.ts`, `e2e/stock.spec.ts` | UPDATE | Flujos críticos |
| `CLAUDE.md` | UPDATE | Nota de la fase 16 |
| `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md` | UPDATE | (ya hecho por el plan) fila y detalle de la fase 16 |

## NOT Building

- Pedir a Gemini la receta de los platos que faltan (un trozo extra como el `foods` de la fase 15). Queda como posible fase futura.
- Crear **platos** desde «Añadir al stock» (plato preparado) o desde otros sitios fuera de la importación.
- Guardar la unidad del rango en la base de datos (columna nueva) o cambiar el motor de cantidades: el rango se sigue guardando en gramos.
- Un buscador con texto en los desplegables de alimentos (siguen siendo `select` nativos).
- Hoja/diálogo modal nuevo (shadcn Sheet/Dialog): se usa el patrón de sub-vista que ya existe.
- Crear alimentos desde la lista de la compra, la planificación o la confirmación de comidas.

---

## Step-by-Step Tasks

### Task 1: Rango por ración en unidades (lógica pura) — `src/lib/dishes.ts`
- **ACTION**: Añadir la unidad del rango al borrador del ingrediente y convertir a gramos al validar.
- **IMPLEMENT**:
  - `export type RangeUnit = { id: string; name: string; grams: number }` y en `IngredientDraft` el campo `rangeUnit: RangeUnit | null` (`null` = gramos). `minG`/`maxG` se mantienen como nombre de campo pero pasan a significar «mínimo/máximo **en la unidad del rango**» (añadir comentario). No renombrar para no tocar todo.
  - `newIngredientDraft()` → `rangeUnit: null`.
  - `export function portionRangeUnit(food: Food | undefined): RangeUnit | null` → la unidad de `food.units` cuyo id es `food.portionUnitId`, o `null`.
  - `export function setRangeUnit(item: IngredientDraft, unit: RangeUnit | null): IngredientDraft` → convierte `minG`/`maxG` escritos: texto → número (`parseDecimal`) → gramos con la unidad anterior → a la nueva; redondeo a 2 decimales en unidades y a 1 en gramos (`String(n).replace('.', ',')`, como `shareText`); un texto vacío o inválido se deja tal cual.
  - `export function withFoodRangeUnit(item: IngredientDraft, food: Food | undefined): IngredientDraft` → si `isMainRole(item.role)`, `item.rangeUnit === null` y el alimento tiene unidad de ración, `setRangeUnit(item, portionRangeUnit(food))`. Se usa al elegir alimento, al cargar un plato y al construir la importación.
  - `dishToDraft(dish: Dish, foods: readonly Food[] = [])` → tras construir cada ingrediente (en gramos, `rangeUnit: null`), `withFoodRangeUnit(ingredient, foods.find(...))`.
  - `parsePortionRange(item)`: parsea en la unidad, multiplica por `item.rangeUnit?.grams ?? 1`, redondea a 0,1 g y valida contra `PORTION_RANGE_MAX_G` **en gramos**. Mensajes: con unidad, «El rango por ración va de más de 0 a {max/grams formateado} {unidad en plural con `pluralizeUnit`}.»; sin unidad, el actual.
  - Al cambiar de papel a periférico/básico no hace falta limpiar `rangeUnit` (no se usa).
- **MIRROR**: `parsePortionRange`, `shareText`, `evenShares` en el mismo archivo.
- **IMPORTS**: `type Food` de `@/lib/foods` (comprobar que no crea ciclo: `foods.ts` no importa `dishes.ts`), `pluralizeUnit` de `@/lib/text`.
- **GOTCHA**: `validateDishDraft` se usa en `dietPayload.ts`, `dietProblems.ts` (`dishReviewReason`), `NewDishEditor`, `DishFormPage`: su firma NO cambia (la unidad viaja en el borrador). Los gramos de la unidad son una foto del momento de elegirla: si luego cambian los gramos de esa unidad en la misma sesión, el rango se calcula con los viejos (ver Risks).
- **VALIDATE**: tests en `dishes.test.ts`: 2–3 huevos de 60 g → `min_amount 120, max_amount 180`; cambiar de huevo a g convierte «2» → «120»; de g a huevo «150» → «2,5»; `dishToDraft` con un huevo de 60 g y 120–180 → «2»/«3» y `rangeUnit` huevo; sin unidad de ración se queda en gramos; tope 1000 g → con huevo de 60 g, 17 huevos falla con mensaje en huevos.

### Task 2: Alimento rápido (lógica) — `src/lib/foods.ts`
- **ACTION**: Helpers para crear un alimento desde otro flujo.
- **IMPLEMENT**:
  - `export function quickFoodDraft(prefill: Partial<Pick<FoodDraft, 'name' | 'category' | 'store' | 'location' | 'mercadonaProduct'>> = {}): FoodDraft` → `{ ...emptyFoodDraft(), ...prefill, mercadonaTouched: prefill.mercadonaProduct ? true : undefined }`.
  - `export async function createFood(householdId: string, input: SaveFoodInput, savedId?: string): Promise<Result<Food>>` → si no hay `savedId`, `saveFood`; luego `fetchFood(id)`. Si la lectura falla devuelve `failure(SAVED_NOT_READ, ...)` y además el id (devolver `{ data: null, error, savedId }` o un tipo `CreateFoodResult`) para que el reintento NO vuelva a crear el alimento (patrón `starterStored`). Elegir la forma más simple: `type CreateFoodResult = { food: Food | null; savedId: string | null; error: FailureDetail | null }`.
  - Mensaje: `'Se ha guardado, pero no hemos podido leerlo. Vuelve a intentarlo.'`.
- **MIRROR**: `saveFood`, `fetchFood`, `loadStarterCatalog`.
- **GOTCHA**: `save_food` devuelve el id del alimento (comprobar en `src/types/database.ts`); nombre repetido → `catalogErrorMessage` ya da el texto («Ya tienes un alimento con ese nombre»).
- **VALIDATE**: tests con supabase mockeado: guarda y lee; lectura fallida devuelve `savedId`; reintento con `savedId` no llama a `save_food`.

### Task 3: `QuickFoodForm` (sub-vista reutilizable) — `src/pages/catalog/QuickFoodForm.tsx`
- **ACTION**: Formulario de alimento nuevo que no navega.
- **IMPLEMENT**:
  ```tsx
  type QuickFoodFormProps = {
    initial: FoodDraft
    backLabel: string            // «Volver al plato», «Volver al ticket», «Volver al stock»
    submitLabel?: string         // por defecto «Guardar y usar»
    busy?: boolean
    error?: FailureDetail | null // error del guardado (lo pone el padre)
    onSubmit: (draft: FoodDraft, input: SaveFoodInput) => void
    onCancel: () => void
  }
  ```
  - Estado local `draft`, `validationError`; en submit: `validateFoodDraft(draft)`; si falla, `setValidationError` + `focusInvalid`; si va bien, `onSubmit(draft, input.data)`.
  - Pinta `BackButton` (`@/components/BackLink`), `PageHeader title="Nuevo alimento"`, `FoodFields`, error (`role="alert"`), `Button type="submit" disabled={busy}` con «Guardando…».
  - `useEffect(() => window.scrollTo(0, 0), [])` al abrir.
- **MIRROR**: `FoodFormPage.tsx` (handleSubmit, invalid), `NewDishEditor.tsx` (BackButton + PageHeader).
- **GOTCHA**: `FoodFields` incluye `MercadonaSection` (busca productos con supabase): en tests de páginas que usen `QuickFoodForm` hay que mockear lo que ya mockea `FoodFormPage.test.tsx`.
- **VALIDATE**: `QuickFoodForm.test.tsx`: sin nombre no llama a `onSubmit` y muestra el error; con datos válidos llama con `SaveFoodInput`; «Volver…» llama a `onCancel`; muestra `error` del padre.

### Task 4: «Crear alimento nuevo…» y rango en unidades en `IngredientEditor` + `DishFields`
- **ACTION**: Disparar la creación desde el desplegable y pintar el rango en la unidad elegida.
- **IMPLEMENT**:
  - Constante `CREATE_FOOD = '__create__'` y opción `{ value: CREATE_FOOD, label: 'Crear alimento nuevo…' }` justo después de «Elige un alimento». En `onChange`: si es `CREATE_FOOD`, `onCreateFood()` y no tocar el borrador; si no, `onChange(withFoodRangeUnit({ ...ingredient, foodId, unitId: GRAMS_UNIT, rangeUnit: null }, foods.find(...)))` — al cambiar de alimento se reinicia la unidad del rango y se coge la de ración del nuevo (los números escritos se mantienen tal cual; la conversión solo se hace al cambiar de unidad, no de alimento).
  - Prop nueva `onCreateFood: () => void` en `IngredientEditor`; en `DishFields` prop `onCreateFood: (ingredientKey: string) => void` y se la pasa a cada editor.
  - Rango: si `expected` (principal), encima de los dos campos un `NativeSelect label="Rango por ración, en"` con `[{ value: '', label: 'g' }, ...food.units.map(u => ({ value: u.id, label: `${u.name} (${formatNumber(u.grams)} g)` }))]`, valor `ingredient.rangeUnit?.id ?? ''`, `onChange` → `patch(setRangeUnit(ingredient, unitOrNull))`. Solo se pinta si el alimento tiene unidades; si no, se queda como hoy.
  - Etiquetas: `mín.` / `máx.` + `pluralizeUnit`-free: con unidad, label «mín. ({unidad})» / «máx. ({unidad})»; sin unidad «mín. g» / «máx. g» (como hoy). Hint: con unidad «Rango por ración. ≈ {min g}–{max g} g.» (si ambos parsean), sin unidad «Rango por ración, en crudo.».
  - Cada `IngredientEditor` lleva `data-ingredient={ingredient.key}` en el contenedor para volver a él (scroll) tras la sub-vista.
- **MIRROR**: el bloque de cantidad + unidad de los periféricos (`IngredientEditor.tsx:140-160`), `unitOptions`.
- **IMPORTS**: `setRangeUnit`, `withFoodRangeUnit` de `@/lib/dishes`.
- **GOTCHA**: el commit `f6f309c` alineó «mín. g / máx. g» (`grid grid-cols-2 items-start` + hint con `aria-describedby`): conservar esa maquetación. Zonas táctiles ≥ 44 px (los `NativeSelect` ya lo cumplen).
- **VALIDATE**: test de componente: elegir «Crear alimento nuevo…» llama a `onCreateFood` y no cambia el `foodId`; elegir Huevo (con unidad de ración) pinta «Rango por ración, en huevo (60 g)»; cambiar la unidad convierte los valores.

### Task 5: Crear alimento a mitad del plato — `DishFormPage.tsx`
- **ACTION**: Sub-vista con `QuickFoodForm` y guardado real.
- **IMPLEMENT**:
  - Estado `creatingFor: string | null` (key del ingrediente), `createError`, `creating`, `savedFoodId` (para el reintento).
  - `onCreateFood(key)` → `setCreatingFor(key)`; prefill `quickFoodDraft({ category: EXPECTED_CATEGORY_DEL_PAPEL })` (proteína para `main_protein`, hidrato para `main_carb`, si no `other`; exportar un helper `categoryForRole(role)` desde `dishes.ts` o `catalogLabels.ts` y usarlo también en `IngredientEditor`).
  - `onSubmit` → `createFood(householdId, input, savedFoodId)`; con éxito: `setFoods([...foods, food].sort(byName))`, `patch({ ingredients: draft.ingredients.map(i => i.key === key ? withFoodRangeUnit({ ...i, foodId: food.id, unitId: '', rangeUnit: null }, food) : i) })`, cerrar la sub-vista y, en un `requestAnimationFrame`, `document.querySelector(`[data-ingredient="${key}"]`)?.scrollIntoView({ block: 'center' })`.
  - Mientras `creatingFor` no es null, se devuelve `<QuickFoodForm backLabel="Volver al plato" ... />` en lugar del formulario (el `draft` sigue en el estado de la página).
  - Quitar el bloque `if (foods.length === 0)` («Primero añade alimentos»): con 0 alimentos el formulario funciona y el desplegable ofrece crear.
  - `fetchDish(...).then(... setDraft(dishToDraft(data, foodsCargados)))`: los dos fetch van en paralelo; convertir el rango cuando estén los dos (`Promise.all` como en `ImportDietPage`, o aplicar `withFoodRangeUnit` en un paso cuando lleguen ambos). Preferir `Promise.all`.
  - Si `createFood` crea un alimento que es «básico de despensa», se usa igual (los platos sí llevan básicos).
- **MIRROR**: `ImportDietPage` (Promise.all de carga), `FoodFormPage.handleSubmit`.
- **GOTCHA**: no navegar; el `BackLink` «Platos» de la página no se pinta mientras está la sub-vista (solo el «Volver al plato»). Si el usuario cancela, `savedFoodId` se mantiene para no duplicar si vuelve a guardar el mismo alimento (si ya se guardó, al cancelar se añade igualmente a `foods` para que esté en el desplegable).
- **VALIDATE**: `DishFormPage.test.tsx`: rellenar nombre del plato y un ingrediente, abrir «Crear alimento nuevo…» en el segundo, guardar el alimento (mock `saveFood` → `'f9'`, `fetchFood` → food) → vuelve con el nombre del plato y el primer ingrediente intactos y el segundo con el alimento nuevo; error del guardado se queda en la sub-vista; con catálogo vacío se ve el formulario.

### Task 6: Platos que faltan en la importación (lógica) — `dietImport.ts` + `dietProblems.ts`
- **ACTION**: Crear los platos que faltan y poder cambiarlos por otro.
- **IMPLEMENT** en `dietImport.ts`:
  - `export type NewDishOrigin = 'ai' | 'missing'`; `export type DishReplacement = { dishId: string; itemKeys: string[] }`; `NewDish = { draft; sources; origin: NewDishOrigin; replacement: DishReplacement | null }`. En `buildImportDraft` los platos de la IA llevan `origin: 'ai', replacement: null` (buscar el `newDishes.push` ~línea 272). Actualizar `ImportDietPage.replaceDish`, que hoy reconstruye `{ draft, sources: {} }`: debe conservar `origin` y `replacement` (`{ ...dish, draft: updated, sources: {} }`).
  - `NewFoodOrigin = 'ai' | 'missing' | 'manual'` ('manual': lo creó el usuario en la revisión desde un plato).
  - `allFoods`: `portionUnitId` de un alimento nuevo = id de la unidad cuyo nombre es `food.portionUnit` (`food.units.find(u => normalizeSearch(u.name) === normalizeSearch(food.portionUnit))?.id ?? null`); igual para `purchaseUnitId`. Arregla el bug actual (`portionUnitId: null`).
  - Al construir los ingredientes de un plato nuevo (~líneas 255-270), aplicar `withFoodRangeUnit` con el alimento resuelto (del catálogo o nuevo vía `allFoods`-like): huevos de Gemini en gramos → en huevos.
- **IMPLEMENT** en `dietProblems.ts`:
  - `createMissingDishes(draft, catalog, newId)`: por cada problema `kind: 'dish'` con nombre no vacío, `NewDish { draft: { ...emptyDishDraft(), id, name: problem.name.trim() }, sources: {}, origin: 'missing', replacement: null }` y `resolveDish(...)`. Los de nombre vacío siguen como problema.
  - `importDishes(draft)` → nuevos usados **o** con `replacement` (para listarlos y poder deshacer).
  - `useOtherDish(draft, newDishId, targetId, catalog)` y `undoOtherDish(draft, newDishId)`: copia de `useOtherFood`/`undoOtherFood` pero solo con elementos (`item.target.kind === 'dish'`), sin ingredientes ni unidades; cadena A→B→C igual que en alimentos (`finalReplacementDishId`). Destinos válidos: platos del catálogo y nuevos sin `replacement`, distintos del propio.
  - `dishesNeedingData(draft)` → `usedNewDishes(draft).filter(d => validateDishDraft(d.draft).error !== null)`; `pendingCount` = problemas + `foodsNeedingData` + `dishesNeedingData`. **Ojo**: un plato con un `source.food`/`source.unit` pendiente ya cuenta como problema de alimento/unidad; si además no valida, contaría doble → contar en `dishesNeedingData` solo los que no tienen `sources` pendientes (`Object.keys(dish.sources).length === 0`).
  - `dishReviewReason`: si `dish.draft.ingredients.length === 0` → `'Faltan los ingredientes'` (antes que el resto).
- **MIRROR**: `createMissingFoods`, `useOtherFood`, `undoOtherFood`, `finalReplacementId`, `importFoods`, `foodsNeedingData` (mismo archivo).
- **GOTCHA**: `usedNewDishes` filtra por `isDishInUse`: un plato sustituido deja de estar en uso y ya no se guarda (`dietPayload.ts:72`), que es lo que queremos; no tocar `dietPayload` salvo que algún test lo pida. `findProblems` deja de devolver platos tras `createMissingDishes`, así que el `ProblemsPanel` solo los verá con nombre vacío. El nombre del plato creado se compara con el catálogo en `dietPayload` (`clashingDish`): un plato «missing» no casa con el catálogo por definición.
- **VALIDATE**: `src/lib/dietMissingDishes.test.ts`: crea un plato por nombre (dos elementos con el mismo nombre → un plato); nombre vacío sigue como problema; `pendingCount` cuenta el plato vacío una vez; usar otro plato mueve los elementos y el sustituido no se guarda (`toImportPayload`); deshacer los devuelve; cadena A→B→C y deshacer A; `allFoods` da `portionUnitId` a un alimento nuevo con unidad de ración; ingrediente principal de Gemini «Huevo» 120–180 g → borrador en 2–3 huevos.

### Task 7: Ficha de plato de la dieta y alimento desde un plato nuevo — `NewDishEditor.tsx` + `ImportDietPage.tsx` + `ReviewStep.tsx`
- **ACTION**: UI del plato «missing» y creación de alimentos dentro del editor de plato nuevo.
- **IMPLEMENT**:
  - `ImportDietPage.draftFor`: `createMissingDishes(createMissingFoods(buildImportDraft(...), catalog), catalog)`.
  - `NewDishEditor` recibe además `dish: NewDish` completo (o `origin`/`replacement` aparte), `catalogDishes: Dish[]`, `newDishes: NewDish[]`, `onUseOther(targetId)`, `onUndoOther()`, `onCreateFood(food: NewFood): void`.
  - Si `origin === 'missing'`: título «Plato de la dieta», texto `text-body text-muted-foreground` «La dieta lo nombra pero no trae la receta. Añade sus ingredientes o elige uno que ya tengas.», «Parecidos» (`similarFoods(dish.name, opciones)`) como botones `aria-pressed` y `NativeSelect label="¿Es uno que ya tienes?"` con `Crear «{nombre}»` + grupos «Tu biblioteca» / «Nuevos de esta dieta»; con otro elegido se ocultan `DishFields` y el botón dice «Usar {nombre}». Mismo comportamiento de deshacer que `NewFoodEditor` (al confirmar «Crear» de un plato sustituido → `onUndoOther()`).
  - Sub-vista de alimento: estado `creatingFor: string | null`; `DishFields onCreateFood={setCreatingFor}`; `QuickFoodForm backLabel="Volver al plato" submitLabel="Usar en el plato"` con `onSubmit` **sin servidor**: crea `NewFood { ...draft, id: crypto.randomUUID(), units: draft.units.map(u => ({ ...u, id: u.id ?? u.key })), origin: 'manual', replacement: null }`, llama a `onCreateFood(food)` (el padre lo añade a `draft.newFoods`) y pone el `foodId` en el ingrediente con `withFoodRangeUnit` usando `allFoods`-equivalente del alimento nuevo (recibirlo de vuelta por el prop `foods`, que se recalcula; o construir el `Food` con un helper exportado `newFoodAsFood(food)` sacado de `allFoods`).
  - `ImportDietPage`: `onCreateFood={(food) => setDraft(c => c && { ...c, newFoods: [...c.newFoods, food] })}`; `onUseOther`/`onUndoOther` con `useOtherDish`/`undoOtherDish` y volver a la revisión tras usar otro (como `swapFood`).
  - `ReviewStep`: «Platos nuevos» lista `importDishes(draft)`; los sustituidos van en un bloque aparte «Cambiados por otro» con `Badge` neutro «→ {nombre destino}» y botón `outline` «Deshacer» (mirror de `NewFoodsSection`, filas «cambiados»). Badge `warning` con `dishReviewReason`.
- **MIRROR**: `NewFoodEditor.tsx` completo; `NewFoodsSection.tsx` (bloque de cambiados y deshacer); `ImportDietPage.swapFood`.
- **GOTCHA**: el alimento creado en un plato nuevo no aparece en «Alimentos nuevos» hasta que el plato se confirma con «Listo» (`usedNewFoods` mira los platos del borrador de importación, no el borrador local del editor): es correcto; si se cancela el plato, el alimento no se guarda. `NewDishEditor` lleva `key={view.id}` y no debe remontarse al cambiar `draft.newFoods` (no cambiar la key).
- **VALIDATE**: `ImportDietPage.test.tsx`: un elemento con plato desconocido → aparece en «Platos nuevos» con «Faltan los ingredientes» y «Guardar dieta (faltan 1)»; abrirlo, elegir un parecido → «Usar X» → vuelve y desaparece de pendientes; deshacer lo devuelve; en un plato nuevo, «Crear alimento nuevo…» → rellenar → vuelve al plato con el resto intacto y, tras «Listo», el alimento sale en «Alimentos nuevos».

### Task 8: Crear alimento en la revisión del ticket — `ReceiptLineRow.tsx`, `ReceiptReview.tsx`, `ReceiptPage.tsx`
- **ACTION**: Mismo patrón en las líneas del ticket.
- **IMPLEMENT**:
  - `ReceiptLineRow`: opción `CREATE_FOOD` «Crear alimento nuevo…» tras «Dejar para luego» en el `SelectField`; prop `onCreateFood: () => void`.
  - `ReceiptReview`: estado `creatingFor: string | null` (key de la línea); prefill `quickFoodDraft({ name: sentenceCase(line.description), store: 'mercadona', mercadonaProduct: chosenProducts.get(key) ?? null })` (añadir `sentenceCase` a `src/lib/text.ts` con test: «PECHUGA POLLO» → «Pechuga pollo»); `QuickFoodForm backLabel="Volver al ticket"`; `onSubmit` → `createFood` → `onFoodCreated(food)` (prop nueva) → `chooseFood(entry, food.id)` con el `Food` recién creado (ojo: `chooseFood` lee `foodsById`, que aún no lo tiene en ese render → pasar el `Food` explícito o hacer `chooseFood` tolerante con un parámetro `chosen?: Food`) → cerrar y `scrollIntoView` de `[data-line="${key}"]`.
  - `ReceiptPage`: `onFoodCreated={(food) => setCatalog(c => c && { ...c, foods: [...c.foods, food].sort(byName) })}`; **no** incrementar `reloads` ni re-emparejar (re-emparejar reiniciaría las líneas).
- **MIRROR**: `ReceiptReview.chooseFood`, `ReceiptPage` carga del catálogo.
- **GOTCHA**: `ReceiptReview` inicializa `drafts` desde `matched` al montar; mientras no cambie su `key`, el estado se conserva al pintar la sub-vista dentro de él. Comprobar que `ReceiptPage` no remonta `ReceiptReview` al cambiar `catalog`.
- **VALIDATE**: `ReceiptPage.test.tsx`: línea nueva → «Crear alimento nuevo…» → nombre prellenado → guardar → la línea queda con ese alimento y las demás líneas siguen como estaban.

### Task 9: Crear alimento en «Añadir al stock» — `AddStockPage.tsx`
- **ACTION**: Mismo patrón.
- **IMPLEMENT**: opción `CREATE_FOOD` en el `SelectField` «Alimento»; estado `creating`; prefill `quickFoodDraft({ location })`; `QuickFoodForm backLabel="Volver al stock"`; al guardar `createFood` → `await reload()` → si `food.isStaple`, volver con `setError({ message: 'Los básicos de despensa no van al stock.', field: 'food' })`; si no, `chooseFood` con el `Food` creado (hacer que `chooseFood` acepte el objeto, porque `data` del cierre aún no lo tiene).
- **MIRROR**: `AddStockPage.chooseFood`, `useStockData.reload`.
- **GOTCHA**: `foods` filtra los básicos (`!food.isStaple`); la cantidad, unidad y ubicación escritas se conservan (son `useState` de la página).
- **VALIDATE**: `AddStockPage.test.tsx`: escribir cantidad, crear alimento, vuelve con el alimento elegido y la cantidad intacta; básico → aviso.

### Task 10: E2E, documentación y cierre
- **ACTION**: Flujos críticos en Playwright y docs.
- **IMPLEMENT**:
  - `e2e/catalog.spec.ts`: nuevo plato → nombre → ingrediente → «Crear alimento nuevo…» → crear «Huevo de prueba E2E» con unidad «huevo» 60 g y ración en unidades → vuelve con el nombre del plato intacto → rango 2–3 → guardar → reabrir el plato y ver 2–3 huevos.
  - `e2e/diets.spec.ts`: importar (pegar JSON) una dieta con un elemento `plato` no declarado → «Platos nuevos» con «Faltan los ingredientes» → completar o usar otro → guardar.
  - `e2e/receipt.spec.ts` y `e2e/stock.spec.ts`: crear alimento desde una línea / desde «Añadir al stock».
  - `CLAUDE.md`: nota «Crear sin salir (fase 16)»: sub-vista `QuickFoodForm` (estado, no ruta) en platos, plato nuevo de la importación (crea `NewFood` `origin: 'manual'`, sin servidor), ticket (añade a `catalog.foods` sin re-emparejar) y stock; `createFood` no duplica al reintentar; platos que faltan → `createMissingDishes` en `draftFor` (`origin: 'missing'`, `useOtherDish`/`undoOtherDish`, `dishesNeedingData` en `pendingCount`); rango por ración en la unidad de ración (`rangeUnit` del borrador, se guarda en gramos; motor sin cambios).
- **VALIDATE**: `npm run test:e2e` en verde.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| Rango en huevos → gramos | huevo 60 g, «2»–«3» | `min 120, max 180` | |
| Cambiar unidad del rango | «150» g → huevo | «2,5» | decimales |
| `dishToDraft` con unidad de ración | 120–180 g, huevo 60 g | «2»/«3», `rangeUnit` huevo | |
| Rango en unidades fuera de tope | 17 huevos de 60 g | error en huevos | sí |
| `createFood` reintento | lectura falla, luego reintento con `savedId` | no llama a `save_food` | sí |
| `createMissingDishes` | 2 elementos «Revuelto» | 1 plato nuevo, ambos resueltos | |
| Plato sin nombre | elemento con plato «» | sigue en problemas | sí |
| `pendingCount` | plato vacío con fuente pendiente | no cuenta doble | sí |
| `useOtherDish` / `undoOtherDish` | A→catálogo, deshacer | elementos vuelven a A | |
| Cadena A→B→C | sustituir B tras A→B | deshacer A deja C sin las claves de A | sí |
| `allFoods` | alimento nuevo con ración «huevo» | `portionUnitId` = id de la unidad | regresión |
| `sentenceCase` | «PECHUGA POLLO» | «Pechuga pollo» | |
| Componentes | ver VALIDATE de cada task | | |

### Edge Cases Checklist
- [ ] Catálogo vacío en el editor de platos (antes bloqueaba)
- [ ] Alimento con nombre repetido al crear (error de la RPC en la sub-vista)
- [ ] Red caída al guardar el alimento; guardado pero lectura fallida (sin duplicar)
- [ ] Cancelar la sub-vista: nada cambia
- [ ] Alimento creado básico en «Añadir al stock»
- [ ] Plato de la dieta sustituido y luego deshecho; sustituto a su vez sustituido
- [ ] Huevo sin unidad de ración → rango en gramos como hoy
- [ ] Cambiar de alimento con números en el rango (no se convierten, se reinicia la unidad)

---

## Validation Commands

### Static Analysis
```bash
npm run typecheck
npm run lint
```
EXPECT: Zero errors

### Unit Tests
```bash
npx vitest run src/lib/dishes.test.ts src/lib/dietMissingDishes.test.ts src/lib/foods.test.ts src/pages/catalog src/pages/diets src/pages/stock
```
EXPECT: All pass

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: ≥ 80 %, sin regresiones

### Database Validation
```bash
npm run db:test
```
EXPECT: Sin cambios de esquema; los pgTAP siguen en verde (no hay migración en esta fase).

### Build
```bash
npm run build
```
EXPECT: OK; tamaño del precache sin saltos.

### E2E
```bash
npm run test:e2e
```
EXPECT: Verde (requiere Supabase local en 563xx y `.env.local`; si hay un `vite preview` viejo en 4173, pararlo).

### Manual Validation
- [ ] Editor de platos a 390 px, claro y oscuro: «Crear alimento nuevo…», sub-vista, vuelta con el plato intacto, rango en huevos con «≈ g»
- [ ] Importación: plato que falta en «Platos nuevos», ficha «Plato de la dieta», usar otro y deshacer
- [ ] Ticket y «Añadir al stock»: crear alimento y volver a la línea/formulario
- [ ] `/impeccable critique` de las pantallas tocadas

---

## Acceptance Criteria
- [ ] En ninguno de los cuatro flujos hay que salir de la pantalla para crear un alimento, y lo escrito se conserva
- [ ] Un plato que la dieta nombra y no existe se crea solo y se puede completar o cambiar por otro (con deshacer); cuenta en «faltan N»
- [ ] El rango de un alimento con unidad de ración se escribe en esa unidad y se guarda en gramos
- [ ] Todas las validaciones de arriba pasan; cobertura ≥ 80 %
- [ ] Sin cambios en el esquema ni en las Edge Functions

## Completion Checklist
- [ ] Sub-vistas por estado (no rutas), como `NewDishEditor`/`NewFoodEditor`
- [ ] Errores con `Result`/`FailureDetail` y `role="alert"`
- [ ] Sin `console.*`
- [ ] Textos en español y tokens de `DESIGN.md`
- [ ] Inmutabilidad (spreads; nada de mutar borradores)
- [ ] `CLAUDE.md` actualizado
- [ ] Self-contained — no questions needed during implementation

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Gramos de la unidad del rango cambian tras elegirla (foto en el borrador) | B | M | Raro en una sesión; al reabrir el plato se recalcula desde gramos con la unidad actual. Documentado en el código |
| Rango en unidades con decimales raros al convertir de gramos (100 g / 60 g = 1,67) | M | B | Se muestra con 2 decimales y el «≈ g» al lado; el usuario lo corrige una vez |
| Duplicar un alimento al reintentar tras un fallo de lectura | M | M | `savedId` en `createFood` (patrón `starterStored`) |
| Re-emparejar el ticket al añadir el alimento borraría lo hecho | M | A | Añadir a `catalog.foods` sin tocar `reloads`; test de que las otras líneas no cambian |
| `pendingCount` cuenta dos veces un plato con fuente pendiente | M | B | Regla explícita en Task 6 y test |
| Archivos grandes: `dietProblems.ts` (457) crece con la lógica de platos | M | B | Si pasa de ~600 líneas, mover lo de platos a `src/lib/dietMissingDishes.ts` (mismo patrón) |
| `IngredientEditor.tsx` lo tocó hace poco el commit `f6f309c` (ya en `origin/master`) | B | B | La fase parte de `master` con ese commit; respetar su maquetación del rango |

## Notes
- No hay fases en paralelo: no hay archivos compartidos con otra fase en curso.
- El commit `f6f309c` («alinea los campos mín. g y máx. g del ingrediente») ya está en `origin/master`.
- Los platos que faltan podrían pedirse a Gemini en un trozo extra (como `foods` en la fase 15); se deja fuera a propósito.
