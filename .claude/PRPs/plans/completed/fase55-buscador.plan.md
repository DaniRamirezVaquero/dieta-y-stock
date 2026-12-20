# Plan · Fase 55: Buscador y cantidad estándar

Nivel **N2**: sin migración ni Edge Functions, pero toca varias pantallas. Una sola sesión. Rama base `feat/fase55-buscador`.
Fuente: PRD `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`, «Phase 55» A, D y E (B y C son la 55b).
Bocetos, **referencia obligatoria**: `.claude/PRPs/bocetos/fase55/buscador.html` y `cantidad.html`.
Lectura P0: `DESIGN.md`, `PRODUCT.md`, `.claude/rules/{mercadona,importacion-y-catalogo,stock-y-compra}.md`.

## Decisiones del usuario 1 (12-12-2026)

- Mercadona sale **siempre debajo de lo propio** al escribir: «Tus alimentos» → «En Mercadona» (5 y «Ver más») → «Crear «X» a mano».
- Tocar un producto que no se tiene abre la **ficha ya rellena** (nombre, tienda, formato, macros); «Guardar y usar» vuelve con él elegido. Nunca se crea sin ver la ficha.

## Fuera de alcance

- **Confirmar comida** (`ConfirmMealForm`, `SwapFoodSheet`, `OtherMealCard`, `MainsEditor`, `ConsumptionLineRow`): lo hace la fase 45 con estas piezas. No se toca.
- Se quedan con `SearchSelect` tal cual, porque eligen dentro de una lista cerrada: platos de `AddStockPage`, `MealSettingsFields` (proteína del batido), selectores de alimento de `DrinkChoice`, `ProblemsPanel`, `NewFoodEditor` («Usar uno que ya tengo»). Los filtros (`SearchBox`, «¿Dónde sale?», listas del catálogo) tampoco cambian.
- Sin precios. Los cuatro macros siguen siendo obligatorios para guardar un alimento.

## Reparto

| Tarea | Quién | Ficheros que puede escribir | Hecho cuando |
|---|---|---|---|
| E. Cantidad con unidad en stock y dieta | **Codex** (si falla, Gemini Hydrogen; si no, Sonnet) | `src/lib/amountUnits.ts`, `src/components/AmountWithUnit.tsx`, `src/lib/stockUse.ts`, `src/lib/stockPart.ts`, `src/pages/stock/{UseFoodForm,StockItemPage,MovePart}.tsx`, el campo de gramos de `src/pages/diets/choices/DrinkChoice.tsx`, y sus `.test.ts(x)` | están todos los tests de «Tests E» y pasan |
| A y D. Buscador, alta desde producto, migración de pantallas | Sonnet | el resto | «Tests A» y «Tests D» |
| Compra (`AddFoodToList`, `shoppingExtras`) | Sonnet, tras recibir E (usa `AmountWithUnit`) | `src/pages/shopping/*`, `src/lib/shoppingExtras*` | — |
| Revisión de lo delegado | Sonnet | — | `git diff` y comprobar que están **todos** los tests pedidos |

Codex y Sonnet trabajan a la vez porque no comparten ficheros. Codex no toca `e2e/`.

## A. Buscador

### A1. Piezas compartidas
- `src/lib/mercadona.ts`: `SEARCH_LIMIT = 20` (máximo de la RPC; sin SQL). Se pide una vez y se enseñan 5: «Ver más» no vuelve a la red. Exportar `VISIBLE_PRODUCTS = 5`.
- `src/lib/useMercadonaSearch.ts`: `useMercadonaSearch(query: string, enabled = true): { status: 'idle'|'searching'|'done'|'error'; products: MercadonaProduct[] }`. Debounce 300 ms, mínimo 2 caracteres, descarta respuestas viejas (`forQuery`). Sustituye la lógica repetida de `MercadonaPicker` y `useFoodNameSearch`, que pasan a usarlo.
- `src/components/ProductRows.tsx`: filas de producto extraídas de `MercadonaPicker` (hoy duplicadas en `FoodNameSearch`), con `limit` y «Ver N más» (44 px, texto `primary`; al pulsar, el foco va a la primera fila nueva). `trailing: 'check' | 'plus'`. `MercadonaPicker` y `FoodNameSearch` la usan y heredan las 5 + «Ver más».
- `STORE_ICON` sale de `ShoppingPage.tsx:58` a `src/lib/storeIcons.ts`. `ProductThumb` acepta `icon?: LucideIcon` para su hueco sin foto.

### A2. `src/components/FoodSearchSelect.tsx`
Envuelve `SearchSelect`, no lo duplica: `SearchSelect` gana props opcionales para lo que hace falta (fila con miniatura, sección remota bajo lo propio, pie fijo, límite de opciones al buscar, altura fija). Sin esas props se comporta **exactamente** como ahora.

```ts
type FoodSearchSelectProps = {
  label: string; value: string; placeholder: string
  hint?: string; errorId?: string; labelAddon?: ReactNode; searchLabel?: string; emptyText?: string
  foods: readonly Food[]                                  // ya filtrados por quien lo usa: esa es la restricción
  groupBy?: (food: Food) => string                        // grupos al abrir sin buscar
  extraOptions?: ReadonlyArray<SearchOption<string>>      // p. ej. «Dejar para luego» o los platos de OwnItemRow
  onChange: (value: string) => void                       // un alimento propio o una opción extra
  mercadona?: boolean                                     // def. true
  onCreate: (prefill: { name: string; product?: MercadonaProduct }) => void
}
```

- **Sin escribir**: «Crear alimento nuevo…» arriba y la lista de hoy, con foto (`food.mercadonaProduct?.thumbnailUrl`) o el icono de su tienda, 44 px.
- **Con 2 o más letras**: «Tus alimentos» (máx. 3 y «Ver N más»; sin sección si no hay), «En Mercadona» (esqueleto de 2 filas mientras busca; formato debajo del nombre; `Plus` a la derecha) y pie fijo «Crear «X» a mano» (`sentenceCase`). La opción de arriba se oculta. Con una letra solo filtra lo propio.
- **Nada en ningún sitio**: «No está en tus alimentos ni en Mercadona.» **Error de red**: «No hemos podido buscar en Mercadona.», y lo propio y el pie siguen funcionando.
- **Sin duplicar**: un producto ya vinculado a un alimento de `foods` no sale en «En Mercadona»; ese alimento sale en «Tus alimentos» aunque su nombre no coincida con lo escrito.
- Elegir marca la fila y cierra en el mismo render. Intro elige solo si hay exactamente una opción propia. `data-search-select-trigger` y nombres accesibles, como hoy.
- **Altura fija** (85dvh, máx. 640 px) para que la hoja no salte al escribir. Con el teclado abierto, hoja y pie quedan por encima de él con `window.visualViewport` (hook pequeño, con respaldo si no existe). **No** tocar el `meta viewport`: movería la barra inferior en toda la app.

### A3. Ficha ya rellena desde un producto
- Extraer la parte pura de `useMercadonaProduct.choose` (nombre, tienda, `mercadonaTouched`, formato de compra) a `src/lib/productDraft.ts`: `productChange(draft, product, { useProductName })`. La usan el hook y el alta rápida, en lugar de repetirla.
- `quickFoodDraft({ name, mercadonaProduct })` aplica `productChange`; con producto, el nombre es el del producto.
- `QuickFoodForm`: si `initial` trae producto y los macros están vacíos, `bringMacros(producto)` se lanza **una vez** al montar (guardia con ref por StrictMode). Los estados «cargando», «aproximados» y «error» ya existen en `MercadonaSection`. También mejora el alta desde el ticket.
- Los tests que monten `QuickFoodForm` con producto deben mockear `fetchProductEan` y Open Food Facts.

### A4. Pantallas que pasan a `FoodSearchSelect`

| Pantalla | `foods` | Mercadona | Alta |
|---|---|---|---|
| `AddFoodToList` (compra) | sin casa | sí | **nueva** |
| `SwapFood` (compra, cambiar en la dieta) | sin casa ni el actual | sí | **nueva**; desaparece el enlace «Crea el alimento». Sigue pidiendo confirmar |
| `IngredientEditor` (platos, también en la importación) | catálogo por categoría | sí | la que tiene |
| `OwnItemRow` (nueva opción) | catálogo, con los platos en `extraOptions` | sí | la que tiene (`useNewFood`) |
| `AddStockPage` (alimento) | sin básicos ni casa | sí | la que tiene |
| `ReceiptLineRow` (ticket) | catálogo, «Dejar para luego» en `extraOptions` | **no**: la línea ya tiene su selector de producto | la que tiene |

- `useNewFood` se mueve a `src/pages/catalog/useNewFood.ts` y `start(key, { name, product })` acepta el producto. Donde el alta es propia (`AddStockPage`, `DishFormPage`, `NewDishEditor`, `ReceiptReview`) basta con pasar el producto a `quickFoodDraft`; no refactorizar más.
- **Compra**: `ShoppingPage` tiene `useNewFood`. Mientras se crea, pinta `QuickFoodForm` y deja la página **montada y oculta** (`hidden`), para no perder la fila abierta ni lo escrito. Los hijos reciben `onCreateFood(prefill, done: (food: Food) => void)`. Al volver: el alimento entra en `statics.data.foods`, queda elegido, se recuperan el scroll y el foco en el desplegable, y un `role="status"` siempre montado dice «Alimento «X» creado y elegido.». `ShoppingPage.tsx` ya tiene 877 líneas: saca esto a `src/pages/shopping/useShoppingNewFood.ts`.

## D. Sin parpadeo (`AddHouseholdItem`)
- Estado `picked` (último producto tocado): la fila se marca en el mismo toque. `selectedId = picked?.id`.
- «X está en la lista» sale al responder `addHouseholdItem`, **sin esperar** a `onAdded` (que recarga en segundo plano).
- Tocar otro producto mientras el anterior se guarda **ya no se ignora**: se marca y también se guarda. El mismo producto en vuelo no se envía dos veces. Una respuesta vieja no cambia la marca del nuevo.
- Si falla: se quita la marca (si sigue siendo la suya) y sale el error con el nombre del producto.
- `AddFoodToList`: el aviso sale al guardar, sin esperar a la recarga.

## E. Cantidad con unidad

`src/lib/amountUnits.ts` (puro):
```ts
export type AmountUnit = { key: string; label: string; grams: number }
export const GRAMS_UNIT: AmountUnit                       // { key: 'g', label: 'g', grams: 1 }
// La propuesta primero (ración → compra; con prefer 'purchase', al revés), luego las demás y 'g' al final.
// Sin nombres repetidos (sin distinguir mayúsculas). Sin unidades: solo 'g', que es entonces la propuesta.
export function foodAmountUnits(food: Food | undefined, prefer?: 'portion' | 'purchase'): AmountUnit[]
export function toGrams(amount: number, unit: AmountUnit): number                       // 2 decimales
export function convertText(text: string, from: AmountUnit, to: AmountUnit): string     // '3' vasos → '600'; texto no válido: igual
export function amountFieldText(amount: number, unit: AmountUnit): string               // ¼ con glifo en unidades
```

`src/components/AmountWithUnit.tsx`: `Field` + `NativeSelect` «Unidad» (columna de 136 px, separación 8) y, en una unidad que no sea gramos, debajo «= 1.440 g» en Label `ink-muted` tabular. Opciones «Docena (720 g)». Con una sola unidad **no hay desplegable** y la unidad va en la etiqueta: «Usar (g)». Admite los botones −/+ (44 px) como `before` / `after`.

| Sitio | Unidad inicial | Al cambiar de unidad |
|---|---|---|
| `AddFoodToList` | compra, como hoy; «A ojo» es la última opción y quita el campo (desplegable a lo ancho) | se conserva el número |
| `UseFoodForm` | `displayUnit`, como hoy | cantidad inicial de la unidad (1, o 50 g) y sus pasos (¼ o gramos). «Usar» baja a su fila, a lo ancho; con una sola unidad, como hoy |
| `StockItemPage` «Cantidad que queda» | `exactUnit`, o g | **se convierte** (3 vasos → 600). Si no se toca nada, guardar no cambia los gramos por redondeo. Raciones de plato: sin desplegable |
| `MovePart` | paquete si lo hay, o g | se convierte. `partGrams` sigue mandando todo si se piden todos los paquetes; el tope es lo que queda |
| `DrinkChoice` leche | g, como se guarda hoy | se convierte; en el borrador (`milkGrams`) se siguen guardando **gramos** |

`AddStockPage`, `ShoppingRow`, `OwnItemRow` e `IngredientEditor` ya tienen desplegable: no se tocan por E. `amountUnits` de `shoppingExtras.ts` pasa a apoyarse en `foodAmountUnits(food, 'purchase')` más «A ojo», así que ofrece todas las unidades del alimento. No cambia lo que se guarda: siempre gramos.

## Tests

**A**
- `useMercadonaSearch`: debounce, respuesta vieja descartada, menos de 2 letras, error.
- `ProductRows`: 5 y «Ver N más» con el foco en la primera nueva.
- `FoodSearchSelect`: orden de secciones; sin escribir; «Ver N más» de lo propio; producto ya vinculado que no se duplica y sale como propio; tocar un producto llama a `onCreate` con él; pie con el nombre; nada en ningún sitio; error de red con lo propio aún elegible; `mercadona={false}` no llama a la red; Intro.
- `SearchSelect.test.tsx` pasa **sin cambios** (28 casos).
- `productDraft`; `QuickFoodForm` con producto: macros pedidos una vez y, si fallan, campos vacíos y guardar avisa.
- `ShoppingPage`: crear desde «Añadir a la lista» vuelve con el alimento elegido y el «+» abierto; cancelar conserva lo escrito; lo mismo desde «Cambiar este alimento en la dieta».
- Actualizar `src/test/pickOption.ts` (`createFromSearch` pulsa ahora «Crear «X» a mano») y `e2e/helpers.ts`.

**D** (`AddHouseholdItem.test.tsx`, nuevo)
- Regresión: marca la fila **antes** de que responda la RPC (debe fallar con el código actual).
- Dos toques seguidos guardan los dos y queda marcado el segundo; fallo que quita la marca; aviso antes de acabar la recarga.

**E**
- `amountUnits`: orden, sin repetidos, sin unidades, `undefined`, conversión con ½ y con texto no válido.
- `AmountWithUnit`: con y sin desplegable, equivalencia.
- `UseFoodForm`: cambiar a g y gastar gramos, pasos por unidad. `StockItemPage`: conversión y guardar sin tocar. `MovePart`: paquetes y gramos, todo el envase, tope. `DrinkChoice`: elegir «Vaso» guarda 200 g.
- `AddFoodToList`: desplegable y «A ojo».

**E2E** (solo estos specs): `shopping`, `stock`, `mercadona`, `catalog`, `plan`, `receipt`. Caso nuevo en `shopping`: buscar un producto de Mercadona que no se tiene, guardar la ficha y añadirlo a la lista.

## Validación
`npm run typecheck`, `npm run lint`, `npm test`, `npm run test:coverage` (≥ 80 %), `npm run build` y los E2E de arriba. `/code-review high`. Revisión visual en `.ui-review/fase55/`: los 5 estados del buscador, la compra (unidad, «A ojo», «De casa» recién tocado), la ficha desde un producto y los 4 sitios de cantidad, en claro y oscuro.

## Cerrar la fase (mismo cambio)
- PRD: la 55 pasa a `complete` con el enlace a este plan en `plans/completed/`; Decisions Log con las dos decisiones del 12-12-2026; la 45 anota que confirmar usa `FoodSearchSelect` y `AmountWithUnit`.
- Reglas: buscador y alta desde producto en `importacion-y-catalogo.md` y `mercadona.md`; cantidades y compra en `stock-y-compra.md`. `DESIGN.md`: «Selector con buscador» (variante de alimentos) y «Cantidad con unidad».
- Producción: nada que aplicar.
