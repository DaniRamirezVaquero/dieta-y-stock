# Plan: Fase 31 · Compra legible

## Summary
Que la lista de la compra se recorra en tienda sin reordenarla y que se sepa para qué es cada cosa: (A) estado de pantalla que se conserva en toda la app con un hook común sobre `sessionStorage`; (B) Mercadona por secciones de pasillo con imágenes grandes; (C) cambiar el comercio de un alimento desde la fila; (D) «Para qué comidas» en cada fila; (E) buscador «¿Dónde sale?» en la ficha de la dieta.

## Metadata
- **Nivel**: N3 ligero, en **dos partes en serie**, cada una con su PR: **Parte 1 = A + B + C** (hook, pasillos, comercio) y **Parte 2 = D + E** (`uses` y buscador). Las dos tocan `ShoppingRow.tsx`/`ShoppingPage.tsx`: nunca en paralelo.
- **PRD**: fase 31. Paralela a la 30. La 30 toca `shoppingList.ts` (parámetro `marginPct`, constante fuera) y la 31B también (`buildShoppingList`, agrupación): **fusionar antes la 30** y rebasar la 31 sobre `master` antes de abrir la PR.
- **Decisiones ya tomadas** (PRD, 01-12-2026): hook común con `sessionStorage` para toda la app; caché de datos no obligatoria (fuera de alcance); Mercadona por secciones al estilo Bring!; lo no vinculado va al final.

## Reparto
| Tarea | Quién | Ficheros que puede escribir | Hecho cuando |
|---|---|---|---|
| A1. Hook `usePersistedState` + tests | **Codex** (pieza cerrada, contrato abajo) | `src/lib/usePersistedState.ts`, `src/lib/usePersistedState.test.tsx` | Tests verdes |
| A2. Aplicarlo en pantallas | Sonnet | `ShoppingPage.tsx`, `FoodsPage.tsx`, `MainMealChoices.tsx`, `AwayRules.tsx`, `AwayRange.tsx`, `DietWeekPicker.tsx`, `CopyWeek.tsx` | Salir y volver conserva el estado |
| B. Pasillos: migración, sync, cliente, agrupación, imágenes | Sonnet | migración `mercadona_aisles`, `supabase/functions/mercadona-sync/*`, `_shared/mercadona*.ts`, `lib/mercadonaFormat.ts`, `lib/mercadona.ts`, `lib/foods.ts`, `lib/shoppingList.ts`, `ShoppingPage.tsx`, `ShoppingRow.tsx`, `ProductThumb.tsx` | Mercadona agrupada por sección en orden de tienda |
| C. Comercio desde la fila | Sonnet | migración `set_food_store`, `lib/foods.ts`, `ShoppingRow.tsx`, `NewFoodEditor`/`ReviewStep` | Cambiar y que la fila cambie de grupo |
| D. `uses` en `computeNeeds` y fila | **Codex** la parte pura (`shoppingNeeds.ts` + tests); Sonnet la UI | `lib/shoppingNeeds.ts`, `lib/shoppingNeeds.test.ts`; `ShoppingRow.tsx` | Fila desplegada muestra «Lun almuerzo · Lentejas · 200 g» |
| E. «¿Dónde sale?» | Sonnet | `lib/foodAppearances.ts` (+test), `pages/diets/FoodSearch.tsx`, `DietDetailPage.tsx` | Buscar un alimento lista días, comidas y platos |

Codex por Bash (`codex exec --sandbox workspace-write --skip-git-repo-check "<tarea>"`); el MCP `Ask-Codex` falla con Codex ≥ 0.173. Revisar su `git diff` y tests antes de integrar. Si falla o no hay cuota, lo hace Sonnet y lo anota. Nunca se delegan commits, push, migraciones ni producción.

## Mandatory Reading
| Prio | Fichero | Por qué |
|---|---|---|
| P0 | `DESIGN.md`, `PRODUCT.md` | UI: tokens, `rounded-*`, zonas ≥ 44 px, `tabular-nums`, solo tokens de color |
| P0 | `.claude/rules/stock-y-compra.md`, `mercadona.md` | Compra y surtido |
| P0 | `src/pages/shopping/ShoppingPage.tsx` (estado 94-115, `?alcance` 71-81, grupos 580-594) | A y B |
| P0 | `src/pages/shopping/ShoppingRow.tsx` (THUMB_SIZE 26, miniatura 150-153, editor 203-222) | B, C, D |
| P0 | `src/lib/shoppingList.ts` (`STORE_ORDER` 24, `ShoppingRow` 27-51, `buildShoppingList` 181-258) | B |
| P0 | `src/lib/shoppingNeeds.ts` (`Accumulator` 41-67, `computeNeeds` 75-150) | D |
| P1 | `src/lib/foods.ts` (`FOOD_COLUMNS` 90, `toFood` 136, `saveFood` 351), `src/lib/mercadonaFormat.ts` (`PRODUCT_COLUMNS` 22, `toMercadonaProduct` 56) | B, C |
| P1 | `supabase/migrations/20261115120000_mercadona.sql`, `supabase/functions/mercadona-sync/index.ts` (58-84), `_shared/mercadona.ts` (`foodSubcategories` 92) | B |
| P1 | `src/pages/diets/DietDetailPage.tsx`, `DietSchedule.tsx`, `src/lib/diets.ts` (10-64), `dishes.ts` (13-40) | E |
| P1 | `src/pages/diets/ImportDietPage.tsx:34-47` | Único precedente de `sessionStorage` (helper ad hoc a sustituir por el hook) |
| P2 | `src/components/FoldSection.tsx`, `ProductThumb.tsx`, `src/pages/shopping/ShoppingPage.test.tsx` (cabecera con `vi.hoisted`), `pages/catalog/useHouseholdFoods.test.tsx` (patrón de test de hook) | Patrones |

## PARTE 1

### A. Estado de pantalla que se conserva
**Contrato del hook** (`src/lib/usePersistedState.ts`):
```ts
export function usePersistedState<T>(
  key: string,                       // única por pantalla y campo, p. ej. 'shopping:foldedStores'
  initial: T,
  options?: { parse?: (raw: unknown) => T | undefined }, // valida lo leído; undefined = usar initial
): [T, (value: T | ((prev: T) => T)) => void]
```
- Guarda JSON en `sessionStorage` bajo `app:<key>`; lee en el estado inicial (inicializador perezoso) y escribe en cada cambio.
- Todo en `try/catch` (modo privado, cuota): si falla, funciona como `useState` normal, **sin errores tragados en silencio de forma que oculten bugs**: un JSON corrupto cae a `initial` (y se borra la clave).
- Nunca guarda secretos ni datos personales: solo UI (listas de ids o enums, booleanos, cadenas cortas de búsqueda).
- Tests: valor por defecto, persiste entre desmontajes (`renderHook` + `unmount` + nuevo `renderHook`), actualizador funcional, JSON inválido, `parse` rechaza, `sessionStorage` que lanza.

**Dónde se aplica** (sustituye `useState` por el hook, claves entre paréntesis):
- `ShoppingPage.tsx`: `boughtOpen` (`shopping:boughtOpen`), `foldedStores` (`shopping:foldedStores`), `foldedWeeks` (`shopping:foldedWeeks`), `coveredOpen` (`shopping:coveredOpen`). `heldRows`, `notice`, `optimistic` y `addOpen` **no** (transitorios). **Decisión**: por defecto la tienda **Mercadona abierta y las demás cerradas** (`foldedStores` inicial = todas menos `mercadona`) y se recuerda lo que haga el usuario. El alcance ya vive en `?alcance=`; además se recuerda en `shopping:scope` y, si la URL no lo trae, se usa el recordado (los enlaces `shoppingPath()` que lo llevan explícito mandan).
- `FoodsPage.tsx`: `category` (`catalog:foodsCategory`); `query` **no** (se vacía al volver: evita listas «vacías» sin motivo aparente).
- `MainMealChoices.tsx` (`open` → `diets:choices:<dietId>:open`), `AwayRules`/`AwayRange`/`DietWeekPicker`/`CopyWeek` (`open` → `plan:<pieza>:open`).
- `StockPage`/`Plan`: ya usan `?sitio=`/`?semana=`; no se tocan.
- `ImportDietPage.tsx`: sustituir los helpers `readStoredText`/`storeText` por el hook **solo si no cambia su comportamiento** (borrar la clave al quedar vacío); si no es trivial, dejarlos y anotarlo.
- Tests de página: abrir, desmontar, volver a montar con `createMemoryRouter` y comprobar el estado.

### B. Mercadona por pasillos
**Hallazgo**: `mercadona_categories` solo guarda `id, name, root_id, synced_at, seen_at`; el sync descarta el orden de la API y los nombres de las categorías raíz. Hace falta migración y cambio del sync.
1. **Migración** `<fecha>_mercadona_aisles.sql`: `alter table public.mercadona_categories add column root_name text, add column position integer;` (nulables; ordenar con `nulls last`). Sin RLS nueva (lectura de authenticated ya existe). Test pgTAP si existe `supabase/tests/mercadona.test.sql` (ampliar: columnas presentes y legibles por un miembro).
2. **Sync** (`supabase/functions/mercadona-sync/index.ts`, `_shared/mercadona.ts`): `foodSubcategories(tree)` pasa a devolver también `rootName` y `position` (orden de aparición en el árbol de la API, raíz y luego subcategoría, contador global creciente); el upsert escribe `root_name` y `position`. Actualizar `_shared/mercadonaFake.ts` y sus tests. **Redesplegar `mercadona-sync` y lanzarla una vez** (la hace la sesión principal) para poblar las columnas.
3. **Cliente**: añadir `category_id` a `PRODUCT_COLUMNS` y `categoryId: number | null` a `MercadonaProduct`/`toMercadonaProduct`; nueva `fetchMercadonaAisles(): Promise<Result<Map<number, {rootName: string | null; position: number | null; name: string}>>>` en `lib/mercadona.ts` (un `select` de `id,name,root_name,position`). Tests con `toMercadonaProduct`.
4. **Agrupación** (`shoppingList.ts`): `ShoppingStore` gana `aisles?: { id: number | null; name: string; rows: ShoppingRow[]; checked: ShoppingRow[] }[]` solo para `mercadona`: parámetro nuevo opcional `aisles` en `buildShoppingList` (el mapa del punto 3); las filas con producto vinculado se agrupan por `categoryId`, ordenadas por `position` (`nulls last`), nombre de sección = `name`; las **no vinculadas** forman un último grupo «Sin vincular» (`id: null`). Las demás tiendas no cambian. Las filas siguen ordenadas por nombre dentro del grupo (`Intl.Collator('es')`). Sin mapa de pasillos (error de red): una sola sección como hoy, sin fallar. `splitBought`/`splitFreshWeeks` deben conservar la estructura (revisar y cubrir con tests).
5. **UI**: `ShoppingPage.tsx` dibuja los pasillos de Mercadona como subencabezados (`text-label`, `text-muted-foreground`) dentro del `FoldSection` de la tienda; **imágenes más grandes** en la fila: `THUMB_SIZE` de 32 a 56 px en `ShoppingRow.tsx` (pedir a imgix `size*DENSITY`, `ProductThumb` ya lo hace), con hueco reservado para que no salte el diseño; el resto de tiendas sin miniatura. Comprobar a 390 px, claro y oscuro. Cuidar el contraste y la zona táctil ≥ 44 px de la fila.
6. Tests: `shoppingList.test.ts` (orden por `position`, `null` al final, «Sin vincular» al final, sin mapa), `ShoppingPage.test.tsx` (subencabezados), `lib/mercadonaFormat.test.ts`.

### C. Cambiar el comercio desde la fila
1. **Migración** `<fecha>_set_food_store.sql`: RPC `public.set_food_store(hid uuid, fid uuid, new_store public.store_kind) returns void`, `security invoker` (las políticas de `foods` ya permiten a un miembro cambiar su alimento), exige `private.is_household_member(hid)` (`not_member`), `update public.foods set default_store = new_store where id = fid and household_id = hid` y `not_found` si no actualiza ninguna fila. Es lo mismo que guarda la ficha, sin tener que reenviar todo el borrador. pgTAP: miembro cambia, otro hogar `not_member`/`not_found`, valor inválido falla, `anon` no ejecuta.
2. **Cliente**: `setFoodStore(householdId, foodId, store): Promise<Result<StoreKind>>` en `lib/foods.ts` (llama a `markPlanChanged()` como `saveFood`).
3. **UI**: en el editor de la fila (`ShoppingRow.tsx`, tras «Dónde») un `Segmented` «Comercio» con `STORE_OPTIONS`; al elegir, guarda al momento (optimista con reversión y mensaje de error), la fila pasa de grupo al recargarse y sale un aviso flotante «Pasa a {Tienda}». Durante la revisión de la importación, los alimentos **ya existentes** no editan comercio hoy (`NewFoodEditor` solo cubre nuevos, que ya traen `FoodFields`): añadir en `ReviewStep` el mismo `Segmented` para los alimentos del catálogo con fila de compra solo si el diseño existente lo admite sin rediseño; **si no es trivial, dejarlo fuera y anotarlo** en el informe.
4. Tests: cliente, `ShoppingRow` (cambia y llama), pgTAP.

## PARTE 2 (se lanza al fusionar la parte 1)

### D. «Para qué comidas»
1. `src/lib/shoppingNeeds.ts`: `FoodNeed` gana `uses: NeedUse[]` con `NeedUse = { date: string; meal: MealType; dishName: string | null; grams: number }`. `Accumulator.update` recibe el uso y lo añade **solo a `needs`** (no a `byWeek`); `emptyNeed` lleva `uses: []`. Puntos de `acc.add` (122 principales con `dishOfIngredient` → nombre del plato; 125 batido → `dishName: null` con nota `shake`; 131 «a gusto» no suma gramos y no registra uso; 140/146/148 líneas fijas con `line.dishId`): nombre del plato = `view.catalog.dishes.get(dishId)?.name`, y en alimentos sueltos el nombre de la opción (`entry.option.name`). Varios comensales: sumar gramos por (fecha, comida, plato).
2. `shoppingList.ts`: `ShoppingRow` gana `uses: NeedUse[]` (vacío para filas de presencia y de casa).
3. Actualizar los literales de `FoodNeed`: `shoppingList.test.ts:8-16` (`need()` con `uses: []` por defecto), `shoppingStore.test.ts:38-40`, `shoppingNeeds.ts:37`. Tests nuevos en `shoppingNeeds.test.ts`: principales, fijos, tanda, batido, alimento suelto, dos personas.
4. UI: al desplegar la fila (zona del editor o bajo el nombre), lista «Para qué» con `Lun almuerzo · Lentejas · 200 g` (`weekdayShort`, `MEAL_LABEL`, `formatNumber` con `tabular-nums`), ordenada por fecha y comida, máximo 8 visibles y «y N más» si hay más. Texto en español; nada de hex sueltos.

### E. «¿Dónde sale?»
1. `src/lib/foodAppearances.ts` (puro, con tests): `foodAppearances(diet: Diet, foodId: string, dishes: Map<string, Dish>): Appearance[]` con `Appearance = { week: RotationWeek | null; weekday: Weekday | null; meal: MealType; dishName: string | null; optionName: string }`; recorre `slot.allOptions` (todas las opciones, no solo las elegidas, con marca «descartada» si `!selected`) y `option.items` donde `item.foodId === foodId` o `item.dishId` apunta a un plato con `ingredients.some((i) => i.foodId === foodId)`; incluye alternativas «o» (`itemGroups`). Un `weekday` nulo = «todos los días».
2. `DietDetailPage.tsx`: componente `FoodSearch` entre «Elegir opciones» y `DietSchedule`: campo de búsqueda con sugerencias de los alimentos de la dieta (buscar por `foodSearch.ts`, tolerante a plural y artículos), y al elegir uno, la lista agrupada «Semana 1 · Lun · Almuerzo · Lentejas». El platos se cargan con la función existente de platos del catálogo (no una consulta nueva por alimento). Estado del campo con `usePersistedState` (`diets:foodSearch:<dietId>`).
3. Tests: puro (plato, suelto, alternativa «o», sin coincidencias, semana nula) y de componente.

## NOT Building
- Caché global de datos al volver a una pantalla (queda como mejora futura, no obligatoria).
- Reordenar manualmente pasillos o secciones; ordenar por la distribución real de un súper concreto (se usa el orden de la API de Mercadona).
- Imágenes en las demás tiendas; vincular productos desde la fila.
- Persistir búsquedas de «Alimentos» (`query`) ni estado transitorio (avisos, `heldRows`, `optimistic`).
- Edición de la dieta desde «¿Dónde sale?»; solo consulta.

## Validación (cada parte)
`npm run typecheck`, `npm run lint`, `npm test`, `npm run test:coverage` (≥ 80 %), `npm run db:test` (Parte 1), `npm run db:types` tras migrar, `npm run build` (vigilar el tamaño del precache), E2E de `shopping`, `mercadona` y `diets` con el preview aparte y `--workers=2`. `/code-review high` y un test por arreglo de lógica. `/impeccable critique` de la lista con pasillos y de la fila desplegada; comprobación a 390 px, claro y oscuro.

## Despliegue (lo hace la sesión principal)
Parte 1: `apply_migration` de `mercadona_aisles` y `set_food_store` (nombres sin fecha) + `list_migrations` → desplegar `mercadona-sync` y lanzarla una vez → fusionar. El cliente nuevo pide `root_name`/`position`: migración antes. Parte 2: sin migraciones ni funciones.

## Cerrar la fase (en el cambio de la Parte 2)
Fase 31 → `complete` con enlace al plan (movido a `plans/completed/`) o informe; notas a `.claude/rules/stock-y-compra.md` (estado persistido, pasillos, `uses`, comercio) y `mercadona.md` (columnas `root_name`/`position`); nada en `CLAUDE.md`. La Parte 1 deja la fase `in-progress` con su enlace.

## Risks
| Riesgo | Mitigación |
|---|---|
| El orden de la API de Mercadona no coincide con el del pasillo real | Es el mejor orden disponible; si no convence, ajuste posterior |
| Filas con producto antiguo sin `category_id` poblado hasta la primera sincronización | Caen en «Sin vincular»; la sesión principal lanza el sync tras desplegar |
| `FoodNeed.uses` rompe fixtures | 3 literales identificados arriba |
| Conflicto con la fase 30 en `shoppingList.ts` | Fusionar la 30 antes y rebasar |
