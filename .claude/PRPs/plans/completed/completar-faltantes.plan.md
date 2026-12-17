# Plan: Lo que falta, relleno en la misma importación (fase 17)

## Summary
El factor limitante de Gemini es el **número de peticiones** (RPM/RPD por modelo y casa), no los tokens. Por eso lo que falta se pide **dentro de la importación**, en la única petición final que ya existe, en vez de con peticiones aparte después.

Situación actual (comprobada en el código):
- Cada trozo de la importación (`fixed`, `week`, `dishes`) ya declara en `alimentos_nuevos` los alimentos nuevos que usa, con macros por 100 g en crudo (regla de `src/lib/dietPrompt.ts:117`) y unidades nuevas con gramos (`:105`).
- Al final, **una** petición `foods` (fase 15, `createFoods` en `AutoImportProvider.tsx:134-150`) pide macros + gramos de unidades de los alimentos usados y no declarados, sin documento.
- **Hueco**: los platos que las comidas nombran pero no estaban en el índice (`outline.platos`) no tienen receta: `createMissingDishes` (fase 16) los crea vacíos en la revisión. Nadie la pide.

Esta fase:
- **A (automático, sin peticiones de más)**: la petición final pasa a ser una petición de **complementos**. Si faltan platos, es un trozo `dishes` **con el documento** que pide a la vez las recetas de esos platos, los datos de los alimentos no declarados y los de cualquier alimento nuevo que usen esas recetas. Si no faltan platos, sigue siendo el trozo `foods` de siempre. En el caso normal sigue siendo **1 petición**, la misma que hoy.
- **B (bajo demanda, solo si queda algo vacío)**: tarjeta en la revisión para los alimentos que siguen sin macros o con unidades sin gramos (copiar/pegar, petición final fallida, alimentos creados a mano). Su modo «copiar el prompt» no gasta peticiones de Gemini.
- **C (bajo demanda)**: botón «Proponer con Gemini» en la ficha de alimento (catálogo, alimento rápido, ficha de la revisión): 1 petición al pulsar.

De los alimentos solo se aprovechan **macros y gramos de unidades**; tipo, tienda, ubicación, ración y compra los pone la persona (en A los trae Gemini por el esquema y se quedan como propuesta editable, igual que hoy en la fase 15). De los platos, la receta completa (ingredientes, papeles, cantidades, pasos), como cualquier `platos_nuevos`.

## User Story
Como persona que importa la dieta de su nutricionista,
quiero que los alimentos y platos que faltan se creen ya con sus macros, gramos de unidades y receta en la misma importación,
para no buscarlos a mano y sin gastar peticiones de Gemini de más.

## Problem → Solution
Hoy: los platos nombrados fuera del índice llegan vacíos y bloquean «Guardar»; los alimentos que quedan sin datos (copiar/pegar, fallo del trozo final, creados a mano) y los del catálogo hay que buscarlos fuera.
Después: la importación con Gemini trae todo relleno con el mismo número de peticiones; para lo que quede vacío hay un botón (o un prompt para copiar sin gastar cupo).

## Metadata
- **Complexity**: Large (dividida en A, B y C; A es independiente y la más valiosa)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 17 — Lo que falta, en la misma importación
- **Estimated Files**: 14 (5 nuevos + 9 modificados, sin contar tests)

---

## Decisión: IA y no Open Food Facts / Mercadona

| Criterio | IA (Gemini) | Mercadona + Open Food Facts |
|---|---|---|
| Recetas de platos | Sí (del documento, o la habitual) | No |
| Macros de genéricos (pollo, arroz, fruta, aceite) | Sí, en crudo (BEDCA) | Mal: lo de granel no tiene EAN ni ficha en OFF |
| Gramos de unidades caseras | Sí | No |
| Peticiones | 0 extra (A) o 1 al pulsar (B, C) | ~3 por alimento + elegir producto a mano |

Mercadona/OFF se queda como afinado de un envasado concreto en la ficha (`MercadonaSection`).

---

## UX Design

Lectura obligatoria: `DESIGN.md` (estilo «Táper», paleta «Huerta»: `Card`, `rounded-card`, `bg-warning-soft`, `ProgressBar`, ≥ 44 px, Figtree, `tabular-nums`) y `PRODUCT.md` (voz).

### Before
```
Importación con Gemini → Revisión
┌─────────────────────────────────────┐
│ Platos nuevos                       │
│ [Hummus casero   Revisa el plato >] │ ← vacío, sin ingredientes
│ Alimentos nuevos (12)               │
│ ⚠ 2 sin datos.                      │ ← copiar/pegar o fallo del trozo final
│ [Guardar dieta] (deshabilitado)     │
└─────────────────────────────────────┘
```

### After
```
Importación con Gemini (mismo progreso, mismo nº de peticiones)
→ Revisión
┌─────────────────────────────────────┐
│ Platos nuevos                       │
│ [Hummus casero  Garbanzos · Tahini >] ← con receta
│ (solo si algo quedó vacío)          │
│ ┌ Completar los datos ────────────┐ │
│ │ 2 alimentos no tienen macros.   │ │
│ │ [✦ Completar con Gemini]        │ │ ← 1 petición
│ │ Prefiero copiar el prompt       │ │ ← 0 peticiones
│ └─────────────────────────────────┘ │
└─────────────────────────────────────┘
Ficha de alimento: bajo «Macros por 100 g» → [✦ Proponer con Gemini] (solo si falta algo)
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Importación con Gemini | Trozo final solo de alimentos | Trozo final de complementos (platos + alimentos) | El contador «x de y» sigue igual: 1 trozo más al final, como hoy |
| Plato que falta en la revisión | Vacío, «Revisa el plato» | Con receta; si Gemini no la dio, vacío como hoy | |
| Revisión con alimentos vacíos | «N sin datos» | + tarjeta «Completar los datos» (B) | Solo si quedan vacíos |
| Ficha de alimento | — | Botón «Proponer con Gemini» (C) | Solo si faltan macros o gramos |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md`, `PRODUCT.md` | all | Tokens, componentes, voz |
| P0 | `src/lib/dietChunks.ts` | all | `ChunkSpec`, `planChunks`, `undeclaredFoods`, `planFoodChunks`, `foodsPrompt`, `instruction` (recetas), `chunkPrompt`, `fixPrompt`, `scopeSlots`, `parseChunkAnswer`, `mergeChunks`, `readJson` (privado) |
| P0 | `src/lib/dietImportRun.ts` | all | `nextSteps`, `isOptional`, paso `foodsNeeded`, guarda «una sola vez» |
| P0 | `src/import/AutoImportProvider.tsx` | 30-256 | `Run` (`foodsRequested`, `text`, `memo`), `createRest`, `createFoods`, `mergeAndFinish`, `runTick` |
| P0 | `src/lib/dietPrompt.ts` | 95-148 | Reglas de recetas (`:108`) y de alimentos (`:117`); `buildDietPrompt`, `catalogLines` |
| P0 | `src/lib/dietSchema.ts` | 60-220 | Elemento con `plato` (`:72`), `MAX_NEW_DISHES`, `MAX_NEW_FOODS`, `dietChunkSchema`, `extractJson`, `BROKEN_JSON_MESSAGE`, `DIET_FILE_VERSION` |
| P0 | `src/lib/foods.ts` | 39-80, 144-163, 266-330 | `FoodDraft`, `UNIT_GRAMS_MAX`, `validateFoodDraft` |
| P0 | `src/lib/dietProblems.ts` | 244-330 | `usedNewFoods`, `foodsNeedingData`, `defaultedFieldsHint` |
| P0 | `src/lib/dietImportJob.ts` | all | `startImportJob`, `addChunks`, `runChunk`, `fetchChunks`, `deleteImportJob`, `importFailureMessage` |
| P0 | `src/pages/catalog/FoodFields.tsx`, `MercadonaSection.tsx` | 34-135 / 25-120 | Dónde va el botón; patrón de acción asíncrona en la ficha |
| P1 | `src/lib/openFoodFacts.ts` | 1-40 | Validación de macros con zod |
| P1 | `src/pages/diets/import/UploadCard.tsx`, `PasteStep.tsx`, `ReviewStep.tsx`, `NewFoodsSection.tsx` | all | Tarjeta con estados y foco; copiar/pegar; montaje; `isBlank` |
| P1 | `src/lib/dietImportRun.test.ts`, `src/import/AutoImportProvider.test.tsx`, `src/lib/dietChunks.test.ts` | all | Tests a ampliar |
| P2 | `supabase/functions/_shared/dietJsonSchemas.ts`, `gemini.ts:125-140`, `fakeAnswers.ts` | — | Esquema `dishes` (platos + `alimentos_nuevos` + `unidades_nuevas`), modelo de recetas (3.6 Flash → principal), respuestas falsas |

## External Documentation
No external research needed — todo sobre la infraestructura de las fases 14-16.

---

## Patterns to Mirror

### TROZO OPCIONAL DEL FINAL
// SOURCE: src/lib/dietImportRun.ts:54-56, 113-118
```ts
const isOptional = (row: ChunkRow) => row.kind === 'foods'
...
const missing = rows.some((row) => row.kind === 'foods') ? [] : undeclaredFoods(parts, catalog)
if (missing.length > 0) return { steps: [{ kind: 'foodsNeeded', missing, parts }], done, total, waiting }
return { steps: [{ kind: 'merge', parts }], done, total, waiting }
```

### CREAR EL TROZO FINAL (extra: si no se puede, se une sin él)
// SOURCE: src/import/AutoImportProvider.tsx:134-150
```ts
const createFoods = useCallback(async (current, missing, parts, merge) => {
  current.foodsRequested = true
  const specs = planFoodChunks(missing, Object.keys(current.memo).length)
  const prompts = specs.map((spec) => foodsPrompt(spec, missing))
  if (!prompts.every(promptFits)) return merge(parts)
  ...
```

### PARTE QUE NO FALLA SI FALTA ALGO
// SOURCE: src/lib/dietChunks.ts:227-233
```ts
if (spec.kind === 'foods') {
  // Se queda con lo pedido; lo que falte no es error: esos alimentos se crean sin datos en la revisión.
  const wantedFoods = new Set(spec.foods.map(foodKey))
  ...
```

### VALIDACIÓN DE MACROS
// SOURCE: src/lib/openFoodFacts.ts:19-39 (`amount(max)` con `z.preprocess`, suma ≤ 100).

### ACCIÓN ASÍNCRONA EN LA FICHA
// SOURCE: src/pages/catalog/MercadonaSection.tsx:53-60 (estado local, `mounted` ref, `onChange(partial)`, `role="status"`).

### ERRORES / LOGGING / TESTS
`Result<T>` + `failure(MENSAJE)` (`dietImportJob.ts:73-78`); el cliente no registra; tests `describe` por función, `dietTestKit.ts`, happy-dom, `vi.mock('@/lib/dietImportJob')` + timers falsos (`AutoImportProvider.test.tsx`).

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `src/lib/dietChunks.ts` | UPDATE | A: `undeclaredDishes`, `complementSpecs`, `complementPrompt`, `ChunkSpec.complement?`, parseo del complemento; exportar `readJson` |
| `src/lib/dietImportRun.ts` | UPDATE | A: `complementNeeded` (antes `foodsNeeded`), trozo de complemento opcional, guarda por bandera |
| `src/import/AutoImportProvider.tsx` | UPDATE | A: `createComplement` (antes `createFoods`), `complementRequested` |
| `src/lib/foodData.ts` (+ test) | CREATE | B y C: qué falta de un `FoodDraft`, prompt de datos, lectura, volcado |
| `src/lib/dietFoodData.ts` (+ test) | CREATE | B: objetivos del borrador y volcado sobre `ImportDraft` |
| `src/lib/useFoodDataJob.ts` (+ test) | CREATE | B y C: conduce un trabajo de Gemini para una lista de alimentos |
| `src/pages/diets/import/FoodDataCard.tsx` (+ test) | CREATE | B |
| `src/pages/catalog/SuggestDataButton.tsx` (+ test) | CREATE | C |
| `src/pages/catalog/FoodFields.tsx` | UPDATE | C: montar el botón |
| `src/pages/diets/import/ReviewStep.tsx`, `NewFoodsSection.tsx` | UPDATE | B: montar la tarjeta; `isBlank` → `foodData.ts` |
| `supabase/functions/_shared/fakeAnswers.ts` (+ test) | UPDATE (si hace falta) | A: respuesta falsa del complemento para el E2E (ver Task A5) |
| `e2e/diets.spec.ts`, `e2e/catalog.spec.ts` | UPDATE | A/B y C |
| `CLAUDE.md` | UPDATE | Nota de la fase 17 |

## NOT Building
- Peticiones extra automáticas: lo automático va en la petición final que ya existe.
- Rellenar desde Mercadona / Open Food Facts en bloque.
- Migraciones o cambios de comportamiento en la Edge Function (se usan los tipos `dishes` y `foods`; la función toma el prompt del cliente).
- En B y C: tipo, tienda, ubicación, básico, ración o compra (solo macros y gramos de unidades existentes); recetas (B y C son solo de alimentos).
- Mejorar el modo copiar/pegar de la importación (la IA externa ya recibe las mismas reglas; lo que deje vacío lo cubre B sin gastar cupo).
- Pisar campos con valor o tocar alimentos cambiados por otro.

---

## Step-by-Step Tasks

## Parte A — complementos en la misma importación

### Task A1: Platos que nadie declaró (`dietChunks.ts`)
- **IMPLEMENT**: `undeclaredDishes(parts: ChunkPart[], catalog: Catalog): string[]` = nombres de `item.plato` en `comidas[].opciones[].elementos[]` de todas las partes cuyo `normalizeSearch` no esté en `catalog.dishes` ni en ningún `platos_nuevos` de las partes; sin repetir (gana la primera grafía), sin vacíos, recortados con `shorten`, y como mucho `MAX_NEW_DISHES - declarados`.
- **MIRROR**: `undeclaredFoods` (`dietChunks.ts:99-125`).
- **GOTCHA**: platos con `normalizeSearch`, alimentos con `foodKey` (regla de `CLAUDE.md`, fase 15).
- **VALIDATE**: tests: plato del índice con receta → no; plato solo en la semana → sí; repetido con otra grafía → uno; del catálogo → no.

### Task A2: Especificación y prompt del complemento (`dietChunks.ts`)
- **IMPLEMENT**:
  - `ChunkSpec` gana `complement?: true` (opcional para no tocar los literales existentes).
  - `complementSpecs(foods: MissingFood[], dishes: string[], firstPosition: number): ChunkSpec[]`: sin platos → `planFoodChunks(foods, firstPosition)` (como hoy). Con platos → lotes de `DISHES_PER_CHUNK` como `{ kind: 'dishes', complement: true, dishes: lote, foods: [] }`; el **primero** lleva además los primeros `FOODS_PER_CHUNK` alimentos en `foods`; los alimentos que sobren, en trozos `foods`. Caso normal (≤ 6 platos, ≤ 40 alimentos) = 1 trozo.
  - `complementPrompt(spec, foods: MissingFood[], catalog, text)`: para `kind: 'foods'` → `foodsPrompt(spec, foods)`. Para el complemento `dishes` → `[buildDietPrompt(catalog), instrucción, `${DOCUMENT_HEADER}\n\n${text}`].join('\n\n')` con la instrucción: «PARTE: lo que falta. Devuelve `platos_nuevos` con la receta de EXACTAMENTE estos platos, uno por nombre y con ese nombre exacto (la del documento; si no viene, la receta habitual en casa):\n{lista}» + si `spec.foods` no está vacío: «Y en `alimentos_nuevos`, EXACTAMENTE estos alimentos con macros por 100 g en crudo (tablas BEDCA) y, en `unidades`, los gramos de cada unidad casera indicada:\n{líneas como foodsPrompt}» + «Declara también en `alimentos_nuevos` cualquier otro alimento que usen estas recetas y no esté en la lista.»
- **GOTCHA**: el prompt con documento puede no caber (`promptFits`): entonces el provider pide solo los alimentos (Task A4) y los platos se quedan vacíos como hoy.
- **VALIDATE**: tests: sin platos = igual que hoy; 1 plato + 3 alimentos = 1 trozo con ambos; 7 platos + 45 alimentos = 2 `dishes` + 1 `foods`; el prompt lleva documento, lista de platos y unidades.

### Task A3: Leer el complemento (`dietChunks.ts`)
- **IMPLEMENT**: en `scopeSlots`, el complemento `dishes` se trata como `dishes` (`comidas: []`). En `parseChunkAnswer`, si `spec.complement`: quedarse con los `platos_nuevos` pedidos (`normalizeSearch`) y con **todos** los `alimentos_nuevos`/`unidades_nuevas` (las recetas pueden traer alimentos nuevos), y que falte un plato **no** sea error (como `foods`). Solo es error un JSON roto o que no valide.
- **GOTCHA**: `mergeChunks` ya quita los alimentos que estén en el catálogo y repite por nombre: no cambiar.
- **VALIDATE**: tests: falta un plato → ok con el resto; plato no pedido → descartado; alimento nuevo de la receta → se queda.

### Task A4: Conductor (`dietImportRun.ts` + `AutoImportProvider.tsx`)
- **IMPLEMENT**:
  - `isOptional(row, memo)` = `row.kind === 'foods' || memo[row.id]?.spec.complement === true`. Un trozo opcional sin memo cuenta como hecho y vacío (igual que hoy para `foods`): para eso, el provider guarda en `skipped` los ids de complemento que no encuentre al crearlos.
  - `Input` gana `complementRequested: boolean`; la guarda «una sola vez» pasa de `rows.some(row => row.kind === 'foods')` a esa bandera.
  - Paso `foodsNeeded` → `complementNeeded: { foods: MissingFood[]; dishes: string[]; parts }`, con `foods = undeclaredFoods(parts, catalog)` y `dishes = undeclaredDishes(parts, catalog)`; se emite si alguno no está vacío.
  - Provider: `foodsRequested` → `complementRequested` (pásalo a `nextSteps`); `createFoods` → `createComplement(current, foods, dishes, parts, merge)`: `complementSpecs` → `complementPrompt` (con `current.text`); si algún prompt con documento no cabe → `complementSpecs(foods, [], …)` (solo alimentos); si tampoco → `merge(parts)`. Emparejar filas por `kind` + `position` (como hoy).
- **GOTCHA**: un trozo `dishes` normal (no complemento) sigue siendo obligatorio: si falla, la importación falla. No cambies eso. Los platos del complemento usan el modelo de recetas (3.6 Flash, con reserva): un trozo de alimentos se convierte en uno de recetas cuando faltan platos (mismo número de peticiones, otro modelo). Anótalo en `CLAUDE.md`.
- **VALIDATE**: tests de `nextSteps`: sin nada que pedir → merge; con platos → `complementNeeded` una sola vez; complemento fallido → merge sin él; complemento inválido tras corrección → hecho. Test del provider: el prompt del complemento lleva el documento.

### Task A5: E2E de A
- **IMPLEMENT**: con `GEMINI_FAKE=1`, el índice falso y las semanas falsas (`fakeAnswers.ts`) deben producir un plato usado y no listado. Si hoy no pasa, añade a la respuesta falsa de `week` un elemento con un plato que no esté en la de `outline`, y haz que la respuesta falsa de `dishes` incluya su receta (la función de respuesta falsa elige por `kind`: comprueba `answerForFake`). Lógica pura en `_shared`, con test de Vitest. Despliega `diet-import-chunk` por coherencia (en producción el modo falso no actúa). Caso E2E: subir el documento de prueba → revisión → ese plato tiene ingredientes.
- **GOTCHA**: no rompas los E2E de las fases 14-16, que cuentan platos y alimentos de la respuesta falsa: actualiza sus números si cambian.
- **VALIDATE**: `npm run test:e2e -- diets`.

## Parte B — tarjeta de la revisión (solo si queda algo vacío)

### Task B1: `src/lib/foodData.ts` (común a B y C)
- **IMPLEMENT**:
  - `type FoodData = { macros: { kcal; protein; carbs; fat } | null; unitGrams: Map<string, number> }` (clave `normalizeSearch(unidad)`).
  - `isBlankMacros(draft)` (es `isBlank` de `NewFoodsSection.tsx`: muévelo y úsalo allí); `unitsWithoutGrams(draft)`; `missingData(draft): MissingFood | null` (null si macros con algún valor y todas las unidades con gramos).
  - `foodDataPrompt(foods: MissingFood[], forGemini: boolean)`: macros por 100 g en crudo (BEDCA; si el nombre dice cocido, así) y gramos de las unidades indicadas, JSON `{ "alimentos_nuevos": [{ nombre, kcal, proteina, hidratos, grasa, unidades: [{ nombre, gramos }] }] }` con EXACTAMENTE esos nombres; con `forGemini`, «Rellena `tipo`, `tienda` y `ubicacion` con lo más probable: solo se usarán los macros y los gramos.» (lo exige el esquema `foods`). Solo nombres: sin catálogo ni documento.
  - `foodDataSpecs(foods)`: lotes de `FOODS_PER_CHUNK`, `kind: 'foods'`; `promptFits`.
  - `parseFoodDataAnswer(answer, names)`: `readJson` → `alimentos_nuevos` | `alimentos` | array raíz → zod propio (coma decimal, `amount` con topes 900 / 100, suma ≤ 100 → si no, `macros: null`; gramos `> 0` y `≤ UNIT_GRAMS_MAX`); descarta no pedidos; clave `foodKey`; errores en español (`BROKEN_JSON_MESSAGE` o «La respuesta no trae los datos de ninguno de los alimentos pedidos.»). No uses `dietChunkSchema`.
  - `applyFoodData(draft, data)`: macros solo si los cuatro vacíos; gramos solo en unidades vacías; conserva `key`/`id`; devuelve `{ draft, macros: boolean, units: number }`.
- **VALIDATE**: tests de cada función (vacío, parcial, coma decimal, valores imposibles, plural, JSON roto, ids conservados).

### Task B2: `src/lib/dietFoodData.ts`
- **IMPLEMENT**: `dataTargets(draft)` = `usedNewFoods(draft)` sin `replacement` y con `missingData !== null`; `targetCounts`; `applyDraftData(draft, data)` recalculando objetivos al aplicar (respeta lo editado entre medias). Revisa `defaultedFieldsHint` para que no diga que faltan datos ya rellenos.
- **VALIDATE**: tests.

### Task B3: Hook `useFoodDataJob` (`src/lib/useFoodDataJob.ts`)
- **IMPLEMENT**: `{ state, start(foods: MissingFood[]), cancel }`; `householdId` de `useAuth()`; `startImportJob` → `addChunks(foodDataSpecs)` → bucle `POLL_MS`: lanzar (`MAX_PARALLEL`, `STALE_RUNNING_MS`), validar con `parseFoodDataAnswer`, una corrección con `fixPrompt`, abandonar si vuelve a fallar o si `runChunk` da `error`; al acabar, unir mapas → `finished { data }` o `failed { message: importFailureMessage(primer error) }`; `deleteImportJob` siempre. Topes `MAX_JOB_MS`, `MAX_POLL_FAILURES`. Cancelar/desmontar borra el trabajo. Deshabilitado mientras `useAutoImport().state.phase` sea `reading`/`working` (texto «Espera a que acabe la importación.»). Si la decisión por fila pasa de ~40 líneas, función pura aparte con test.
- **GOTCHA**: reutiliza `diet_import_jobs` también desde el catálogo (RLS de casa; el trigger solo borra trabajos de más de 1 h). Anotarlo en `CLAUDE.md`.
- **VALIDATE**: test con mocks y timers falsos.

### Task B4: `FoodDataCard` (`src/pages/diets/import/`)
- **IMPLEMENT**: montada en `ReviewStep` encima de `ProblemsPanel`; sale si `dataTargets(draft).length > 0` o el trabajo no está `idle`. Título «Completar los datos»; texto con recuentos («2 alimentos no tienen macros y 1 unidad no tiene gramos.», omitiendo lo que sea 0) + «Gemini los propone; revísalos antes de guardar.»; «Completar con Gemini» (Lucide `Sparkles`, `strokeWidth={1.9}`); nota muted «Solo se envían los nombres a Gemini (Google).»; enlace «Prefiero copiar el prompt» (`min-h-11`) → «Copiar el prompt» (`copyText(foodDataPrompt(…, false))`, textarea de solo lectura si `'manual'`), textarea «Respuesta de la IA» (`Field`), «Aplicar respuesta». Estados como `UploadCard`; al terminar, `onChange(applyDraftData(últimoBorrador, data).draft)` una sola vez y `role="status"` con lo rellenado y lo que sigue vacío; foco al título.
- **VALIDATE**: tests de componente.

## Parte C — botón de la ficha

### Task C1: `SuggestDataButton` (`src/pages/catalog/`)
- **IMPLEMENT**: en `FoodFields`, bajo `h2#food-macros` (sin cambiar props: vale para `FoodFormPage`, `QuickFoodForm` y `NewFoodEditor`). Sale si hay nombre y `missingData(draft) !== null` (o el trabajo no está `idle`). `variant="outline"` «Proponer con Gemini» + nota «Propone los macros y los gramos de las unidades vacías.»; trabajando: deshabilitado, «Buscando…» en `role="status"` siempre montado, «Cancelar». Al terminar: dato por `foodKey(draft.name)` (si el nombre cambió y no casa: «Has cambiado el nombre: vuelve a pedirlo.»); `applyFoodData` sobre el borrador actual → `onChange` solo con lo tocado; «Propuestos los macros[ y los gramos de N unidades]. Revísalos antes de guardar.»; foco a kcal si se rellenaron macros. Fallo → `role="alert"`.
- **MIRROR**: `MercadonaSection.tsx`.
- **VALIDATE**: tests (oculto sin nada que hacer, solo lo vacío, nombre cambiado, fallo).

## Cierre

### Task D1: E2E de B y C
- B (`e2e/diets.spec.ts`): pegar un JSON que use «Kéfir» sin declararlo → tarjeta → «Completar con Gemini» (falso: Kéfir 61 · 3,3 · 4 · 3,5) → «61 kcal» → guardar. C (`e2e/catalog.spec.ts`): alimento nuevo «Kéfir» → «Proponer con Gemini» → kcal 61 → guardar. Si el seed ya tiene «Kéfir», usa otro nombre y ajusta `fakeAnswers.ts`.

### Task D2: Documentación
- `CLAUDE.md`, «Lo que falta (fase 17)»: trozo final de complementos (`complementSpecs`, `complement: true`, opcional, con documento si faltan platos, modelo de recetas); `undeclaredDishes` con `normalizeSearch`; B/C con `foodData.ts` + `useFoodDataJob` sobre `diet_import_jobs` y tipo `foods`; solo macros y gramos vacíos; Mercadona/OFF siguen en la ficha.

---

## Testing Strategy

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `undeclaredDishes` | plato solo en la semana | listado | |
| `undeclaredDishes` | plato del índice / del catálogo | no | sí |
| `complementSpecs` | 0 platos | igual que hoy (`foods`) | |
| `complementSpecs` | 1 plato + 3 alimentos | 1 trozo `dishes` con ambos | |
| `complementSpecs` | 7 platos + 45 alimentos | 2 `dishes` + 1 `foods` | sí |
| `parseChunkAnswer` complemento | falta un plato | ok con el resto | sí |
| `nextSteps` | platos que faltan | `complementNeeded` una vez | |
| `nextSteps` | complemento fallido | merge sin él | sí |
| provider | prompt con documento no cabe | solo alimentos | sí |
| `parseFoodDataAnswer` | coma decimal, suma 120 | gramos sí, `macros: null` | sí |
| `applyDraftData` | editado entre medias | intacto | sí |
| `SuggestDataButton` | nombre cambiado | no aplica | sí |

### Edge Cases Checklist
- [x] Nada que pedir (ni trozo final, ni tarjeta, ni botón)
- [x] Muchos platos/alimentos (troceo)
- [x] Documento demasiado largo para el complemento
- [x] Respuesta que no encaja (corrección una vez; opcional)
- [x] Gemini no configurado / cupo agotado
- [x] Edición mientras trabaja
- [x] Salir de la pantalla a mitad (B y C)

---

## Validation Commands

```bash
npm run typecheck
npm run lint
npx vitest run src/lib/dietChunks src/lib/dietImportRun src/import src/lib/foodData src/lib/dietFoodData src/lib/useFoodDataJob src/pages/diets src/pages/catalog supabase/functions/_shared
npm run test:coverage
npm run db:reset
npm run db:test
npm run build
npm run test:e2e
```
EXPECT: cero errores, todo verde, cobertura ≥ 80 %.

### Manual Validation
- [ ] Importación (falsa) con un plato fuera del índice → la revisión lo trae con receta; el contador de trozos es el de antes.
- [ ] Copiar/pegar con alimentos sin declarar → tarjeta; modo manual sin gastar cupo; con Gemini, 1 petición.
- [ ] Catálogo → alimento nuevo → «Proponer con Gemini»; con todo relleno, el botón no sale.
- [ ] 390 px en claro y oscuro; `/impeccable critique` de la revisión y la ficha.

---

## Acceptance Criteria
- [ ] Con Gemini, los platos y alimentos que faltan llegan con receta / macros y gramos en la misma importación, sin peticiones de más en el caso normal.
- [ ] Lo que quede vacío se completa con un botón (1 petición) o copiando el prompt (0 peticiones).
- [ ] En cualquier ficha de alimento, «Proponer con Gemini» rellena los macros y gramos vacíos.
- [ ] Nunca se pisa lo escrito ni lo cambiado por otro.
- [ ] Sin migraciones; la función solo se redespliega por las respuestas falsas.
- [ ] Validaciones en verde; capturas a 390 px en claro y oscuro.

## Completion Checklist
- [ ] Lógica pura en `src/lib/`; las páginas solo orquestan
- [ ] Errores como `Result` y mensajes de `importFailureMessage`
- [ ] Tests con `dietTestKit.ts` y happy-dom
- [ ] Tokens de `DESIGN.md`, iconos Lucide, ≥ 44 px
- [ ] `CLAUDE.md` actualizado

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| El complemento con documento es más largo y lento (y usa el modelo de recetas, con su propio RPD) | Media | Bajo | Solo cuando faltan platos; si no cabe, solo alimentos; es opcional y nunca tumba la importación |
| La receta del complemento no es la del documento | Baja | Medio | Se manda el documento; la persona revisa el plato |
| Datos de la IA imprecisos (envasados, pesos de unidades) | Media | Medio | «Revísalos antes de guardar»; Mercadona/OFF en la ficha |
| Cambiar el conductor de la importación rompe las fases 14-15 | Media | Alto | Ampliar `dietImportRun.test.ts` y `AutoImportProvider.test.tsx` antes de tocarlo; los E2E de importación en verde |
| `FoodFields` se usa en 3 pantallas | Media | Medio | El botón no cambia props; revisar sus tests |
| Archivos compartidos con la fase 16 (`ReviewStep.tsx`, `NewFoodsSection.tsx`, `QuickFoodForm.tsx`, `dietMissingDishes.ts`) | Alta | Medio | Fase 16 commiteada antes de empezar; no paralelizar con otra fase de la importación o del catálogo |

## Notes
- Orden de implementación: A → B → C (A es independiente y aporta lo principal; B y C comparten `foodData.ts` y el hook). Si se quiere partir la fase, A sola es una entrega completa.
- Despliegue: cliente en Vercel; `diet-import-chunk` solo si cambian las respuestas falsas.
- Confianza en una pasada: 6/10 para todo junto (el conductor de la importación es delicado); 8/10 para A sola.
