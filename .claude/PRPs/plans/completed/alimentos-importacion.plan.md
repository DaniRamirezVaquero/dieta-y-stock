# Plan: Alimentos que faltan en la importación (fase 15)

## Summary

En el primer uso real, la importación con Gemini dejó **72 alimentos «Para resolver»** y la única salida era ir a Más → Alimentos. El diagnóstico muestra tres causas que se suman: el catálogo de producción estaba **vacío** (el catálogo inicial nunca se cargó y la importación no lo ofrece), los trozos de Gemini **no declaran** los alimentos que usan y el emparejamiento de nombres es **exacto**. El plan ataca las tres por orden de impacto: ofrecer el catálogo inicial dentro de la importación, emparejar los nombres de forma tolerante (plurales, espacios, artículos), pedir a Gemini en un trozo final los datos de los alimentos que nadie declaró y, para lo que siga faltando, **crearlo por defecto** como alimento nuevo, con sugerencias de parecidos y la opción de cambiarlo por uno que ya exista, sin salir de la revisión.

## User Story

Como usuario 1, al importar la dieta quiero que los alimentos que no tengo se creen solos (con sus datos estimados) y poder cambiar cualquiera por uno que ya tengo, para guardar la dieta sin salir de la importación ni rellenar decenas de fichas a mano.

## Problem → Solution

72 desplegables «Elige…» que solo ofrecen alimentos existentes, con el catálogo vacío y sin forma de crear nada → catálogo inicial a un toque, nombres que casan aunque cambie el plural, alimentos nuevos ya creados y con macros estimadas por Gemini, y una lista corta de «Por revisar» donde cada alimento se completa o se cambia por uno existente.

## Metadata

- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 15 · Alimentos que faltan en la importación
- **Estimated Files**: ~22 (8 de lógica + tests, 6 de UI + tests, 1 migración, 4 de la Edge Function, 1 pgTAP, docs)

---

## Diagnóstico (causa raíz, con evidencia)

### Causa 1 (principal en el primer uso): el catálogo de producción está vacío

- Consulta de solo lectura en producción (proyecto `uweuyuntaatindibplzs`, 13-11-2026): `households = 1`, **`foods = 0`, `dishes = 0`**, `diets = 0`. La RPC `load_starter_catalog` existe.
- `gemini_calls` de ese día: la importación corrió entre 09:35 y 09:40 UTC (3.8 Flash dio `busy` 6 veces; la hicieron 3.6 Flash, 9 `ok`, y Flash Lite para el índice). `diet_import_jobs` ya está vacío (lo limpia `claim_gemini_call`), así que no se puede ver lo que devolvió Gemini.
- El catálogo inicial (191 alimentos y 5 platos sacados de la dieta real) vive en la migración `supabase/migrations/20261101130100_starter_catalog.sql` como RPC idempotente `load_starter_catalog(hid)`, pero **solo se ofrece en `src/pages/catalog/FoodsPage.tsx:50-65` (`EmptyCatalog`)**, cuando el catálogo está vacío. La importación (`src/pages/diets/ImportDietPage.tsx`, `PasteStep`, `UploadCard`) nunca lo menciona.
- Con el catálogo vacío, el prompt dice «Alimentos que ya tengo: (ninguno todavía)» (`src/lib/dietPrompt.ts:133`), así que **cada** alimento de la dieta tiene que ir en `alimentos_nuevos`. Cualquiera que Gemini no declare acaba en «Para resolver».

### Causa 2: los trozos de Gemini no declaran todos los alimentos que usan

- La importación va en trozos **en paralelo** (`MAX_PARALLEL = 4`, `src/lib/dietImportRun.ts:12`): índice → fijas + una por semana + lotes de recetas (`planChunks`, `src/lib/dietChunks.ts:82-93`). Cada trozo ve el catálogo, pero **no lo que declaran los demás**. Uno usa «Pechuga de pollo» y no lo declara porque «es de otro trozo»; otro la llama «Pollo».
- En los esquemas de salida estructurada, `alimentos_nuevos` es **opcional** (`supabase/functions/_shared/dietJsonSchemas.ts:98-112`: `required: ['comidas']` / `['platos_nuevos']`). Con respuestas largas, el modelo suele omitirlo o quedarse corto.
- El trozo de recetas lo pide de forma explícita: «Usa `alimentos_nuevos` y `unidades_nuevas` solo para alimentos que no estén en la lista» (`dietChunks.ts:113`). Las fijas y las semanas solo tienen la regla 17 del prompt (`dietPrompt.ts:117`), perdida entre otras 20.
- Esta vez trabajaron los modelos de reserva (3.6 Flash), que siguen peor las reglas largas (ver Risks del PRD: «más fallos de catálogo»).
- `mergeChunks` (`dietChunks.ts:182-200`) une lo declarado y quita los repetidos, pero **no comprueba que todo lo usado esté declarado**.

### Causa 3: el emparejamiento de nombres es exacto

- `indexByName` (`src/lib/dietImport.ts:142-151`) y `sameName` (`src/lib/dietProblems.ts:21`) comparan con `normalizeSearch` (`src/lib/text.ts:3-5`), que solo quita acentos, pasa a minúsculas y recorta los extremos. «Huevos» ≠ «Huevo», «Pechuga pollo» ≠ «Pechuga de pollo», «Queso batido 0%» ≠ «Queso batido 0 %», y un doble espacio también rompe.
- `findProblems` agrupa por el nombre normalizado (`dietProblems.ts:70-73`), así que «Huevo» y «Huevos» salen como **dos** pendientes.

### Por qué «crear por defecto» solo no basta

- Un alimento creado sin datos no se puede guardar: `validateFoodDraft` (`src/lib/foods.ts:247-262`) exige kcal y macros, y `toImportPayload` (`src/lib/dietPayload.ts:75-80`) corta con «<nombre>: Revisa las kcal». Con 72 alimentos vacíos serían 72 formularios.
- Además duplicaría: «Huevo»/«Huevos» o «Pollo a la plancha»/«Pechuga de pollo» acabarían como alimentos distintos y el motor de cantidades los trataría por separado.
- Por eso «crear» es la red de seguridad final, no la solución principal.

---

## Solución recomendada frente a las alternativas

| # | Medida | Ataca | Coste | Decisión |
|---|---|---|---|---|
| A | **Catálogo inicial dentro de la importación** (paso 1 y revisión) cuando el catálogo está vacío; en la revisión, carga y **vuelve a emparejar** | Causa 1 | Bajo (reutiliza la RPC) | **Sí** |
| B | **Clave de nombre tolerante** (`foodKey`): sin acentos, sin puntuación, espacios colapsados, sin artículos ni «de», singular por palabra. Solo empareja automáticamente si la clave es **idéntica** | Causa 3 | Bajo, puro | **Sí** |
| C | **Trozo final `foods`**: tras los demás trozos, la app calcula qué alimentos se usan sin estar declarados ni en el catálogo y pide **sus datos** a Gemini en una llamada corta (solo nombres, sin el documento) | Causa 2 y datos | Medio (migración + función) | **Sí** |
| D | **Crear por defecto** lo que siga faltando, como alimento nuevo de la importación (categoría deducida del papel en los platos y unidades usadas ya añadidas), con «Sin datos» si no hay macros | Red de seguridad | Medio, puro | **Sí** (tu propuesta, como último paso) |
| E | **Sugerir parecidos** (similitud por palabras) y permitir **«Usar otro alimento»** (existente o nuevo de la importación) con deshacer | Duplicados | Medio, puro | **Sí**, como sugerencia **sin preseleccionar** |
| F | Preseleccionar el más parecido cuando la similitud sea alta | Duplicados | Bajo | **No**: «Pechuga de pavo» y «Pechuga de pollo» tienen la misma similitud que «Pollo a la plancha» y «Pechuga de pollo». Un emparejamiento erróneo cambia las macros en silencio, y crear de más es visible y se arregla |
| G | Fuzzy automático (Levenshtein, trigramas) | Causa 3 | Bajo | **No**: los nombres de alimentos cortos chocan mucho («Pera»/«Perejil», «Pan»/«Pasta»). La clave B cubre los casos seguros |
| H | Solo reforzar el prompt (`alimentos_nuevos` obligatorio en el esquema, regla más clara) | Causa 2 | Muy bajo | **No como única medida**: hacer obligatorio el campo no obliga a que esté completo. Los trozos en paralelo no pueden coordinarse. C lo garantiza con una sola llamada |
| I | Pasar el diccionario de sinónimos a mano («pollo» → «Pechuga de pollo») | Causa 3 | Alto de mantener | **No** (YAGNI); las sugerencias de E cubren el caso |
| J | Preguntar a Gemini en la revisión («Completar con Gemini») | Datos en el flujo manual | Medio-alto (trabajo de 1 trozo fuera del conductor) | **No en esta fase**. Ver «NOT Building» |

Resultado esperado en el caso real: con el catálogo inicial cargado, la mayoría de los 72 casan por nombre exacto o con la clave B. Lo que quede ya viene declarado con datos (C) o se crea vacío (D), y la revisión solo pide atención para «Sin datos» y para los parecidos.

### Qué hacer hoy con la importación ya gastada (sin esta fase)

El JSON unido está en `sessionStorage` (`diet-import-text`, `ImportDietPage.tsx:26-42`) mientras no se cierre la pestaña o la PWA: Más → Alimentos → «Cargar alimentos y platos», volver a Dietas → Importar → «Revisar dieta». La revisión se rehace contra el catálogo nuevo sin volver a llamar a Gemini. Con esta fase, el paso A lo hace desde la propia revisión.

---

## UX Design

Lectura P0: `DESIGN.md` (estilo «Táper», paleta «Huerta») y `PRODUCT.md` (voz: tuteo breve, los botones nombran la acción; principio 3: «nada obliga a teclear lo que la app ya puede deducir»).

### Before

```
┌ Revisa la dieta ─────────────────────┐
│ Para resolver (72)                   │
│ ⚠ Hay 72 nombres que no encontramos. │
│   Elige a qué corresponde cada uno.  │
│ Alimento «Huevos»          [Elige… ▾]│  ← solo alimentos existentes
│ Alimento «Huevo»           [Elige… ▾]│  ← (el catálogo está vacío)
│ … 70 más …                           │
│ Vigencia · Platos nuevos · Comidas   │
│ [ Guardar dieta (faltan 72) ]        │  ← no hay salida sin irse
└──────────────────────────────────────┘
```

### After

```
Paso 1 (catálogo vacío)                 Revisión
┌──────────────────────────────────────┐ ┌──────────────────────────────────────┐
│ ⚠ Tu catálogo está vacío.            │ │ (catálogo vacío: misma tarjeta con   │
│   Carga los alimentos de tu dieta    │ │  «Cargar y volver a emparejar»)      │
│   antes de importar: así la IA usa   │ │                                      │
│   sus nombres.                       │ │ Alimentos nuevos (14)                │
│ [ Cargar alimentos y platos ]        │ │ ⚠ 3 sin datos. Complétalos o usa uno │
└──────────────────────────────────────┘ │   que ya tengas.                     │
                                        │ Por revisar (5)                      │
                                        │ ┌ Pollo a la plancha             › ┐ │
                                        │ │ Sin datos · Parecido: Pechuga de │ │
                                        │ │ pollo                            │ │
                                        │ └──────────────────────────────────┘ │
                                        │ ┌ Kéfir                          › ┐ │
                                        │ │ 61 kcal · P 3,3 · H 4 · G 3,5    │ │
                                        │ │ [Revisa los datos]               │ │
                                        │ └──────────────────────────────────┘ │
                                        │ [ Ver los 9 listos ˅ ]               │
                                        │ Usan otro alimento (1)               │
                                        │ ┌ Huevos → Huevo                 › ┐ │
                                        │ [ Guardar dieta (faltan 5) ]         │
                                        └──────────────────────────────────────┘

Ficha del alimento nuevo (sub-vista existente NewFoodEditor)
┌──────────────────────────────────────┐
│ ‹ Volver a la revisión               │
│ Alimento nuevo · Pollo a la plancha  │
│ ¿Qué alimento es?                    │
│ [ Crear «Pollo a la plancha» ▾ ]     │  opciones: Crear (por defecto)
│                                      │  · Parecidos: Pechuga de pollo…
│                                      │  · Proteína / Hidrato / Otro
│ (si «Crear»: FoodFields de siempre)  │
│ [ Listo ]                            │  (si «usar otro»: [ Usar este ])
└──────────────────────────────────────┘
```

### Interaction Changes

| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Paso 1 con catálogo vacío | Nada | Aviso + «Cargar alimentos y platos»; tras cargar, el prompt y la subida usan el catálogo nuevo | Reutiliza `loadStarterCatalog` |
| Revisión con catálogo vacío | Nada | La misma tarjeta encima: «Cargar y volver a emparejar» rehace el borrador desde el texto | Avisa de que se pierden los cambios de la revisión |
| Alimento que no casa | Desplegable «Elige…» en «Para resolver» | Ya creado en «Alimentos nuevos», con datos de Gemini o «Sin datos» | «Para resolver» queda para platos y unidades |
| Alimento parecido a otro | Nada | Badge neutro «Parecido: X» y grupo «Parecidos» primero en el selector | Nunca preseleccionado |
| Cambiar por uno existente | Imposible si el alimento no existía | Selector «¿Qué alimento es?» en la ficha → «Usar este»; la fila pasa a «Usan otro alimento (n)» | Se deshace eligiendo «Crear…» otra vez |
| 70+ alimentos | 70 desplegables | «Por revisar» abierto y «Listos» plegados | Filas de ≥ 48 px |
| Botón de guardar | «faltan N» = problemas | «faltan N» = problemas + alimentos nuevos sin datos válidos | Al guardar con pendientes, el foco va a la sección que falla |

### Componentes y tokens (de `DESIGN.md`)

- **Aviso** (`role="status"`, `bg-warning-soft text-warning-foreground rounded-inner`, icono `TriangleAlert` de 20 px, lo importante en negrita): tarjeta de catálogo vacío y resumen «N sin datos». Mismo marcado que `ProblemsPanel.tsx:84-92`.
- **Cards / filas**: `Card` con `className="p-0"` y el botón de fila `CARD_BUTTON_CLASS` de `ReviewStep.tsx:19-20` (`min-h-11`, foco con `outline-ring`). Sombra `shadow-recipiente` (la de `Card`). Sin bordes de color a la izquierda.
- **Badge de aviso** (`<Badge variant="warning">`): «Sin datos», «Revisa los datos». **Badge neutro** (`<Badge>`): «Parecido: Pechuga de pollo», «→ Huevo».
- **Botón primario** (albahaca, uno por recipiente): «Cargar alimentos y platos», «Guardar dieta», «Listo» / «Usar este». **Botón outline** para «Ver los N listos» (`aria-expanded`).
- **Select**: `NativeSelect` con `groups` (ya admite grupos, `src/components/NativeSelect.tsx:7-16`).
- Macros con `tabular-nums`; tipografía `text-section` (títulos de fila) y `text-label text-muted-foreground` (línea de macros). Iconos Lucide (`TriangleAlert`, `ChevronRight`, `ChevronDown`).
- Textos: «Tu catálogo está vacío.», «Carga los alimentos de tu dieta antes de importar: así la IA usa sus nombres.», «Cargar alimentos y platos», «Cargar y volver a emparejar», «¿Qué alimento es?», «Crear «X»», «Usar este», «Sin datos», «Parecido: X», «Por revisar (n)», «Ver los n listos», «Usan otro alimento (n)», «Completa los datos de n alimentos nuevos.».

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 142-303 | Tokens, Aviso, Badges, filas, zonas táctiles |
| P0 | `PRODUCT.md` | 17-76 | Voz y principios |
| P0 | `src/lib/dietImport.ts` | all | `ImportDraft`, `NewFood`, `buildImportDraft`, `indexByName`, `unitsOfFood`, `allFoods` |
| P0 | `src/lib/dietProblems.ts` | all | `findProblems`, `resolveFood`, `mapItems`, `mapSources`, `replaceNewFood`, `usedNewFoods` |
| P0 | `src/lib/dietPayload.ts` | all | `clashingName`, validación de `newFoods` |
| P0 | `src/lib/dietChunks.ts` | all | `ChunkSpec`, `planChunks`, `parseChunkAnswer`, `mergeChunks` |
| P0 | `src/lib/dietImportRun.ts` | all | `nextSteps` y sus `Step` |
| P0 | `src/import/AutoImportProvider.tsx` | 85-160 | `createRest`, `mergeAndFinish`, `tick` |
| P0 | `src/pages/diets/ImportDietPage.tsx` | all | Orquestación, `draftFor`, vistas |
| P0 | `src/pages/diets/import/ReviewStep.tsx` | all | Secciones y botón de guardar |
| P1 | `src/pages/diets/import/ProblemsPanel.tsx` | all | Aviso y selects |
| P1 | `src/pages/diets/import/NewFoodEditor.tsx` | all | Sub-vista de edición |
| P1 | `src/lib/foods.ts` | 36-56, 134-155, 179-262, 328-331 | `FoodDraft`, `emptyFoodDraft`, `validateFoodDraft`, `validateUnits`, `loadStarterCatalog` |
| P1 | `src/pages/catalog/FoodsPage.tsx` | 50-102 | `EmptyCatalog` y `handleLoadStarter` |
| P1 | `supabase/functions/_shared/dietJsonSchemas.ts` | all | Esquemas por tipo de trozo |
| P1 | `supabase/functions/_shared/gemini.ts` | 125-150, 230-235 | `chainFor`, `pickModels`, `isChunkKind` |
| P1 | `supabase/functions/_shared/fakeAnswers.ts` | all | Respuestas fijas por tipo |
| P1 | `supabase/migrations/20261112130000_diet_import_jobs.sql` | 10-30 | `check (kind in …)` |
| P2 | `src/lib/dietPrompt.ts` | 98-148 | Reglas y `catalogLines` |
| P2 | `src/lib/dietTestKit.ts` | all | Catálogo y ids de los tests |
| P2 | `src/lib/dietProblems.test.ts`, `src/pages/diets/ImportDietPage.test.tsx`, `src/lib/dietImportRun.test.ts` | all | Estilo de los tests |
| P2 | `supabase/tests/diet_import_jobs.test.sql` | all | pgTAP del trabajo de importación |

## External Documentation

No external research needed: todo se apoya en patrones internos (trozos de Gemini con salida estructurada ya probados en la fase 14).

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/dietProblems.ts:39-44 — verbo + objeto, funciones puras que devuelven un borrador nuevo
export function usedNewFoods(draft: ImportDraft): NewFood[] {
  const used = new Set<string>()
  for (const item of allItems(draft)) if (item.target.kind === 'food') used.add(item.target.id)
  for (const dish of usedNewDishes(draft)) for (const ingredient of dish.draft.ingredients) used.add(ingredient.foodId)
  return draft.newFoods.filter((food) => used.has(food.id))
}
```

### IMMUTABLE_DRAFT_UPDATE
```ts
// SOURCE: src/lib/dietProblems.ts:109-117 — siempre copias, nunca mutar el borrador
function mapItems(draft: ImportDraft, change: (item: ItemDraft) => ItemDraft): ImportDraft {
  return {
    ...draft,
    slots: draft.slots.map((slot) => ({
      ...slot,
      options: slot.options.map((option) => ({ ...option, items: option.items.map(change) })),
    })),
  }
}
```

### ERROR_HANDLING
```ts
// SOURCE: src/lib/dietPayload.ts:55-59 — Result con mensaje en español y campo para el foco
const problems = findProblems(draft, catalog)
if (problems.length > 0) {
  const plural = problems.length === 1 ? 'aviso' : 'avisos'
  return failure(`Resuelve ${problems.length} ${plural} antes de guardar.`, 'problems' satisfies ImportField)
}
```

### REPOSITORY_PATTERN
```ts
// SOURCE: src/lib/foods.ts:328-331 — acceso a Supabase en src/lib, devuelve Result
export async function loadStarterCatalog(householdId: string): Promise<Result<number>> {
  const { data, error } = await supabase.rpc('load_starter_catalog', { hid: householdId })
  return error ? failure(catalogErrorMessage(error, LOAD_FAILED)) : { data, error: null }
}
```

### LOGGING_PATTERN
No hay logs en el cliente (regla: sin `console.log`). En la Edge Function, cada intento queda en `gemini_calls` (`outcome`, `duration_ms`, `http_status`); el trozo nuevo lo hereda sin cambios.

### CHUNK_PIPELINE
```ts
// SOURCE: src/import/AutoImportProvider.tsx:98-113 — crear trozos: prompts, comprobar tamaño, insertar y memorizar
const createRest = useCallback(
  async (current: Run, outline: Outline) => {
    current.outline = outline
    const specs = planChunks(outline, current.catalog)
    const prompts = specs.map((spec) => chunkPrompt(spec, outline, current.text, current.catalog))
    if (!prompts.every(promptFits)) return failWith(current, importFailureMessage('document_too_long'))
    const added = await addChunks(current.householdId, current.jobId ?? '', specs)
    …
```

### TEST_STRUCTURE
```ts
// SOURCE: src/lib/dietProblems.test.ts:19-31 — borrador desde un DietFile mínimo y ids deterministas
function draftOf(elementos: Json[], extra: Json = {}) {
  const file = dietFileSchema.parse({ version: 1, semanas: 1, comidas: [ … ], ...extra })
  return buildImportDraft(file, CATALOG, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
}
```

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `src/lib/foodNames.ts` | CREATE | `foodKey`, `nameTokens`, `similarFoods` (puras) |
| `src/lib/foodNames.test.ts` | CREATE | Tabla de casos de la clave y de la similitud |
| `src/lib/dietImport.ts` | UPDATE | `NewFood.origin` y `NewFood.replacement`; índice de alimentos con `foodKey` |
| `src/lib/dietProblems.ts` | UPDATE | `foodKey` al agrupar y resolver; `createMissingFoods`, `useOtherFood`, `undoOtherFood`, `importFoods`, `foodsNeedingData`, `pendingCount` |
| `src/lib/dietProblems.test.ts` | UPDATE | Casos nuevos y ajuste de «Pechuga pollo» (ahora casa) |
| `src/lib/dietPayload.ts` | UPDATE | `clashingName` de alimentos con `foodKey`; error agregado de alimentos sin datos |
| `src/lib/dietPayload.test.ts` | UPDATE | Colisión por plural, alimentos reemplazados no se guardan, error agregado |
| `src/lib/dietChunks.ts` | UPDATE | Tipo `foods`, `undeclaredFoods`, `planFoodChunks`, `foodsPrompt`; `mergeChunks` con `foodKey` |
| `src/lib/dietChunks.test.ts` | UPDATE | Casos del trozo `foods` |
| `src/lib/dietImportRun.ts` | UPDATE | Paso `foodsNeeded`; el trozo `foods` no tumba la importación |
| `src/lib/dietImportRun.test.ts` | UPDATE | Casos del paso nuevo |
| `src/import/AutoImportProvider.tsx` | UPDATE | `createFoods` para el paso `foodsNeeded` |
| `src/pages/diets/ImportDietPage.tsx` | UPDATE | `createMissingFoods` en `draftFor`; carga del catálogo y reemparejado; vista de alimento con selector |
| `src/pages/diets/import/StarterCatalogCard.tsx` | CREATE | Aviso + botón de catálogo inicial (paso 1 y revisión) |
| `src/pages/diets/import/PasteStep.tsx` | UPDATE | Hueco para la tarjeta (prop `notice?: ReactNode`) |
| `src/pages/diets/import/ReviewStep.tsx` | UPDATE | Sección de alimentos nuevos por grupos; contador de guardar |
| `src/pages/diets/import/NewFoodsSection.tsx` | CREATE | «Por revisar», «Listos» plegados y «Usan otro alimento» (saca ese bloque de `ReviewStep`, que ya va por 212 líneas) |
| `src/pages/diets/import/NewFoodEditor.tsx` | UPDATE | Selector «¿Qué alimento es?» con parecidos |
| `src/pages/catalog/FoodsPage.tsx` | UPDATE | Ninguno funcional; solo si se extrae algo compartido (no hace falta: la tarjeta nueva es propia) |
| `src/pages/diets/ImportDietPage.test.tsx` | UPDATE | Flujos nuevos |
| `supabase/migrations/2026111515xxxx_diet_import_foods_chunk.sql` | CREATE | `check (kind in (…, 'foods'))` |
| `supabase/tests/diet_import_jobs.test.sql` | UPDATE | Se puede insertar un trozo `foods`; un tipo inventado sigue fallando |
| `supabase/functions/_shared/dietJsonSchemas.ts` | UPDATE | `CHUNK_KINDS` + esquema `foods` |
| `supabase/functions/_shared/gemini.ts` | UPDATE | Cadena de modelos de `foods` |
| `supabase/functions/_shared/fakeAnswers.ts` | UPDATE | Respuesta fija de `foods` |
| `supabase/functions/_shared/gemini.test.ts` | UPDATE | `pickModels` para `foods`, esquema |
| `supabase/functions/.env.example` | UPDATE | Comentario de la cadena de `foods` |
| `CLAUDE.md` | UPDATE | Nota de la fase 15 (trozo `foods`, clave de nombres, alimentos creados) |

## NOT Building

- «Completar con Gemini» desde la revisión (alternativa J): el flujo de copiar y pegar y las importaciones antiguas se quedan con «Sin datos» y relleno a mano.
- Emparejamiento difuso automático o preselección por similitud (alternativas F y G).
- Diccionario de sinónimos aprendido (alternativa I).
- Acción masiva «Usar todas las sugerencias».
- Cambiar el emparejamiento de **platos** y de **unidades** (siguen con `normalizeSearch`).
- Reforzar los esquemas de fijas y semanas (`alimentos_nuevos` sigue opcional; lo cubre el trozo `foods`).
- Guardar el borrador de la revisión entre sesiones.
- Tocar `FoodsPage` o la ficha del catálogo.

---

## Step-by-Step Tasks

### Task 1: Clave de nombre y similitud (`src/lib/foodNames.ts`)
- **ACTION**: crear el módulo puro con sus tests (TDD: tests primero).
- **IMPLEMENT**:
  - `const STOPWORDS = new Set(['de', 'del', 'el', 'la', 'los', 'las', 'al', 'a'])`; `const MIN_SINGULAR_LENGTH = 4`.
  - `singular(word)`: si `word.length < MIN_SINGULAR_LENGTH`, devuelve `word`. Si acaba en `ces` → cambia `ces` por `z` (nueces → nuez). Si no: quita una `s` final y después, si queda una `e` final precedida de `n`, `r`, `l`, `d`, `j` o `z`, quita la `e` (limones → limon; panes → pan; verdes → verd). Se aplica igual a singular y a plural, así que las dos formas dan la misma raíz (limón → limon, carne → carn y carnes → carn).
  - `nameTokens(name)`: `normalizeSearch(name)`, sustituye todo lo que no sea `[a-z0-9]` por espacio, parte por espacios, quita los vacíos y las `STOPWORDS` y aplica `singular`.
  - `foodKey(name) = nameTokens(name).join(' ')`. Si se queda vacía (nombre solo de stopwords), cae a `normalizeSearch(name)`.
  - `similarFoods<T extends { id: string; name: string }>(name, candidates, limit = 3): T[]`: puntuación = palabras comunes / máximo de palabras de los dos; descarta los < `SIMILAR_MIN_SCORE = 0.5` y los de clave idéntica (esos ya casan solos); ordena por puntuación y luego por nombre (`localeCompare('es')`).
- **MIRROR**: `src/lib/text.ts` (funciones cortas y exportadas, comentario de una línea).
- **IMPORTS**: `import { normalizeSearch } from '@/lib/text'`.
- **GOTCHA**: no uses la clave para mostrar: se muestra siempre el nombre original. No toques `normalizeSearch` (lo usan el buscador y las unidades).
- **VALIDATE**: `npx vitest run src/lib/foodNames.test.ts` con la tabla de Testing Strategy.

### Task 2: Emparejar alimentos con la clave
- **ACTION**: usar `foodKey` en todas las comparaciones de **alimentos** de la importación.
- **IMPLEMENT**:
  - `dietImport.ts`: `indexByName` recibe la función de clave (`key: (name: string) => string = normalizeSearch`). `foodIndex` usa `foodKey`; `dishIndex` sigue con `normalizeSearch`.
  - `dietProblems.ts`: `const sameFood = (a, b) => foodKey(a) === foodKey(b)`. Úsalo en `addFood` (clave `food:${foodKey(name)}`) y en `resolveFood` (en `mapItems` y en `mapSources`). `sameName` se queda para platos y unidades.
  - `dietChunks.ts` `mergeChunks`: `knownFoods` y el `uniqueBy` de `alimentos_nuevos` con `foodKey`; en `unidades_nuevas`, `${foodKey(unit.alimento)}|${normalizeSearch(unit.nombre)}`.
  - `dietPayload.ts`: `clashingName(existing, added, key = normalizeSearch)`; los alimentos lo llaman con `foodKey` y los platos con el valor por defecto.
- **MIRROR**: IMMUTABLE_DRAFT_UPDATE.
- **GOTCHA**: el test «agrupa por nombre…» de `dietProblems.test.ts:33` usa «Pechuga pollo» contra «Pechuga de pollo»: ahora **casa** y deja de ser problema. Cámbialo por un nombre que no exista («Pechuga pavo»/«pechuga PAVO») y añade un caso nuevo «“Pechuga pollo” casa con “Pechuga de pollo”». Revisa también `dietImport.test.ts` y `dietChunks.test.ts` por casos parecidos.
- **VALIDATE**: `npx vitest run src/lib/diet` en verde.

### Task 3: Alimentos creados por defecto (`createMissingFoods`)
- **ACTION**: convertir cada alimento sin resolver en un `NewFood` y apuntar a él todas sus referencias.
- **IMPLEMENT**:
  - En `dietImport.ts`: `export type NewFoodOrigin = 'ai' | 'missing'` y `export type FoodReplacement = { foodId: string; itemKeys: string[]; ingredientKeys: string[] }`. `NewFood = FoodDraft & { id: string; origin: NewFoodOrigin; replacement: FoodReplacement | null }`. `buildImportDraft` pone `origin: 'ai', replacement: null`.
  - En `dietProblems.ts`: `export function createMissingFoods(draft, catalog, newId = () => crypto.randomUUID()): ImportDraft`. Para cada `Problem` de tipo `food` (en el orden de `findProblems`):
    1. Categoría: si algún ingrediente de un plato nuevo **usado** con `sources[key].food` del mismo `foodKey` tiene `role === 'main_protein'` → `'protein'`; si `main_carb` → `'carb'`; si no, `'other'`. `isStaple` = todos sus usos son `staple`.
    2. Unidades: los nombres de unidad usados con ese nombre (los `item.unitName` de los elementos `missingFood` y los `source.unit` de los ingredientes), sin repetir (`normalizeSearch`), como `{ key: id, id, name, grams: '' }`.
    3. `{ ...emptyFoodDraft(), id, name: problem.name, category, isStaple, location: 'pantry', units, origin: 'missing', replacement: null }`.
    4. Añádelo a `newFoods` y llama a `resolveFood(next, problem.name, id, catalog)`; ya mapea las unidades por nombre.
  - `export function foodsNeedingData(draft): NewFood[]` = `usedNewFoods(draft).filter((food) => validateFoodDraft(food).error)`.
  - `export function pendingCount(draft, catalog): number` = `findProblems(...).length + foodsNeedingData(draft).length`.
- **MIRROR**: `resolveFood` (`dietProblems.ts:152-166`), `emptyFoodDraft` (`foods.ts:134`).
- **IMPORTS**: `emptyFoodDraft`, `validateFoodDraft` de `@/lib/foods`; `foodKey` de `@/lib/foodNames`.
- **GOTCHA**: `buildImportDraft` **no** llama a `createMissingFoods` (si lo hiciera, se romperían los tests de `resolveFood`). La llama `ImportDietPage` en `draftFor`. Un nombre vacío (`element.alimento ?? ''`) no crea nada: queda como problema. Las unidades con gramos vacíos hacen fallar `validateFoodDraft` («Revisa los gramos de «tostada»»): es lo que se quiere, porque la fila sale «Revisa los datos». Llama a `findProblems` una sola vez al principio y no dentro del bucle.
- **VALIDATE**: tests de la tabla de Testing Strategy (sección `createMissingFoods`).

### Task 4: Usar otro alimento y deshacerlo
- **ACTION**: cambiar un alimento nuevo (creado o de la IA) por otro, existente o nuevo, sin perder la vuelta atrás.
- **IMPLEMENT** en `dietProblems.ts`:
  - `export function useOtherFood(draft, newFoodId, targetId, catalog): ImportDraft`:
    - Recoge las claves de los elementos con `target.kind === 'food' && target.id === newFoodId` y de los ingredientes de **todos** los platos nuevos con `foodId === newFoodId`.
    - Elementos: `target.id = targetId`; `unitName` no cambia. Si el destino no tiene esa unidad, `findProblems` la saca como problema de unidad, igual que hoy.
    - Ingredientes: `foodId = targetId`. Si tenía `unitId`, se busca en el destino una unidad con el mismo nombre (`findUnit`): si existe, se usa su id; si no, `unitId = ''` y `sources[key] = { food: null, unit: <nombre> }`.
    - Guarda `replacement = { foodId: targetId, itemKeys, ingredientKeys }` en el alimento nuevo.
    - Rechazos (devuelve el borrador igual): `targetId === newFoodId`, destino que es un alimento nuevo con `replacement !== null`, o destino inexistente.
  - `export function undoOtherFood(draft, newFoodId, catalog): ImportDraft`: lleva las claves de `replacement` de vuelta al alimento nuevo, con las unidades mapeadas por nombre en sentido contrario, y pone `replacement = null`.
  - `export function importFoods(draft): NewFood[]`: los `newFoods` usados más los que tienen `replacement` (los que hay que listar en la revisión). `usedNewFoods` no cambia: un reemplazado no se usa y **no se guarda**.
  - Si un alimento A se cambió por el nuevo B y luego B se cambia por C: al hacerlo, las claves de A que están en B se mueven con B (B las «posee»). Deshacer B las devuelve a B. Deshacer A las lleva a A estén donde estén. Así nunca quedan referencias colgando. Escribe un test de esta cadena.
- **MIRROR**: `mapItems` / `mapSources`; `replaceNewFood` para cómo se pasa una unidad perdida a `sources`.
- **GOTCHA**: `replaceNewFood` (al editar) **conserva** `origin` y `replacement`, porque `NewFoodEditor` hace `{ ...current, ...change }`. Compruébalo en un test. `usedNewUnits` no se toca.
- **VALIDATE**: tests de la sección `useOtherFood` / `undoOtherFood`.

### Task 5: Payload coherente
- **ACTION**: que guardar refleje los alimentos creados y reemplazados.
- **IMPLEMENT** en `dietPayload.ts`, después del bloque de `problems`:
  - `const missing = foodsNeedingData(draft)`; si hay alguno: `failure(missing.length === 1 ? `Completa los datos de «${missing[0].name}».` : `Completa los datos de ${missing.length} alimentos nuevos.`, 'newFoods')`.
  - `clashingName` de alimentos con `foodKey` (Task 2). Los reemplazados no entran (no están en `usedNewFoods`).
- **GOTCHA**: el `ImportField` `'newFoods'` ya existe; `ImportDietPage.handleSave` debe enfocar la sección de alimentos nuevos con ese campo (Task 9).
- **VALIDATE**: tests de payload de la tabla.

### Task 6: Migración y Edge Function para el trozo `foods`
- **ACTION**: admitir un quinto tipo de trozo.
- **IMPLEMENT**:
  - Migración `supabase/migrations/20261115150000_diet_import_foods_chunk.sql` (usa un timestamp posterior a la última migración que haya en `master` y en la rama de la fase 11, si ya se fusionó): `alter table public.diet_import_chunks drop constraint diet_import_chunks_kind_check; alter table … add constraint diet_import_chunks_kind_check check (kind in ('outline','fixed','week','dishes','foods'));`. Comprueba antes el nombre real de la restricción con `\d public.diet_import_chunks` en local (Postgres la llama `<tabla>_<columna>_check` si es en línea). No hace falta tocar RLS ni `src/types/database.ts`, porque `kind` es `text`.
  - pgTAP (`diet_import_jobs.test.sql`): `lives_ok` al insertar un trozo `foods` del propio hogar y `throws_ok` con `kind = 'nope'`. Sube `plan(n)`.
  - `dietJsonSchemas.ts`: `CHUNK_KINDS` con `'foods'`; `JSON_SCHEMAS.foods = { type: 'object', properties: { alimentos_nuevos: extras.alimentos_nuevos }, required: ['alimentos_nuevos'] }`.
  - `gemini.ts` `chainFor`: `if (kind === 'foods') return [env.outlineModel, env.fallback]` (Flash Lite, 500 RPD, y 3.6 Flash de reserva; el 3.8 Flash no se gasta). `pickModels` sin cambios (la regla especial es solo de `outline`).
  - `fakeAnswers.ts`: `foods: { alimentos_nuevos: [ { nombre: 'Kéfir', tipo: 'otro', kcal: 61, proteina: 3.3, hidratos: 4, grasa: 3.5, tienda: 'mercadona', ubicacion: 'nevera', basico: false, unidades: [] } ] }`.
  - `.env.example`: añade al comentario de cadenas `#   alimentos (foods) : GEMINI_OUTLINE_MODEL -> GEMINI_FALLBACK_MODEL`.
- **GOTCHA**: en `diet_import_chunks_week_kind` (`(kind = 'week') = (week is not null)`) `foods` va con `week = null`. Despliegue: migración en producción **antes** que la función y que el cliente nuevo (si no, el `insert` del trozo falla con 23514 y la importación se cae).
- **VALIDATE**: `npm run db:reset`, `npm run db:test`, `npx vitest run supabase/functions/_shared`.

### Task 7: Lógica pura del trozo `foods` (`dietChunks.ts`)
- **ACTION**: calcular qué alimentos faltan y cómo pedirlos.
- **IMPLEMENT**:
  - `ChunkKind` con `'foods'`; `ChunkSpec` gana `foods: string[]` (vacío en los demás; actualiza `planChunks` y `OUTLINE_SPEC` en `AutoImportProvider`).
  - `export const FOODS_PER_CHUNK = 40`.
  - `export function undeclaredFoods(parts: ChunkPart[], catalog: Catalog): Array<{ name: string; units: string[] }>`: nombres usados en `comidas[].opciones[].elementos[].alimento` y en `platos_nuevos[].ingredientes[].alimento` cuyo `foodKey` no está en el catálogo ni en ningún `alimentos_nuevos`; sin repetir por `foodKey` (gana la primera grafía), con las unidades caseras usadas (sin las de gramos: `GRAM_ALIASES` de `dietImport.ts`). Tope: `MAX_NEW_FOODS − declarados` (exporta `MAX_NEW_FOODS` desde `dietSchema.ts`).
  - `export function planFoodChunks(missing, firstPosition): ChunkSpec[]`: lotes de `FOODS_PER_CHUNK`.
  - `export function foodsPrompt(spec: ChunkSpec, missing): string`, **sin el documento**: «Devuelve solo `alimentos_nuevos` con EXACTAMENTE estos alimentos, uno por nombre y con ese nombre exacto: macros por 100 g en crudo (tablas BEDCA), `tipo` (proteina, hidrato u otro), `tienda` (fruteria, carniceria, mercadona u otra), `ubicacion` (despensa, nevera o congelador), `basico` (aceite, sal, especias…) y, en `unidades`, los gramos de cada unidad casera indicada.» + la lista `- Nombre (unidades: tostada, ud)`.
  - `parseChunkAnswer` para `foods`: valida con `dietChunkSchema`, se queda con los `alimentos_nuevos` cuyo `foodKey` está en `spec.foods` (los que sobran se descartan), **no** da error por los que falten y devuelve `{ comidas: [], platos_nuevos: [], alimentos_nuevos: kept, unidades_nuevas: [] }`.
  - `mergeChunks` ya une `alimentos_nuevos` de todas las partes (con `foodKey` desde la Task 2).
- **GOTCHA**: `ChunkPart` no cambia. El prompt corto cabe siempre en `MAX_PROMPT_CHARS`, pero comprueba igualmente `promptFits`.
- **VALIDATE**: tests de `dietChunks.test.ts` de la tabla.

### Task 8: Conductor (`dietImportRun.ts` + `AutoImportProvider.tsx`)
- **ACTION**: lanzar el trozo `foods` tras los demás, sin que pueda tumbar la importación.
- **IMPLEMENT**:
  - `Step` gana `{ kind: 'foodsNeeded'; missing: Array<{ name: string; units: string[] }> }`. `Input` gana `catalog: Catalog`.
  - En `nextSteps`, donde hoy se devuelve `merge` (`dietImportRun.ts:90`): si no hay ninguna fila `foods` y `undeclaredFoods(parts, catalog)` no está vacío → `foodsNeeded`; si no, `merge` como ahora.
  - Un trozo `foods` que, tras la corrección (`fixSent`), sigue sin validar **no** devuelve `fail`: cuenta como hecho con una parte vacía (sus alimentos se crearán sin datos). Un `failed` del servidor (cuota, `busy` agotado) en un trozo `foods` tampoco tumba la importación: se une sin él. El resto de tipos se queda como está.
  - `AutoImportProvider`: `createFoods(current, missing)` como `createRest` (prompts con `foodsPrompt`, `addChunks`, memo). `tick` lo llama en `foodsNeeded`; pasa `catalog: current.catalog` a `nextSteps`.
- **MIRROR**: CHUNK_PIPELINE.
- **GOTCHA**: la barra de progreso sube de total al añadir el trozo (p. ej. 6/6 → 6/7); es aceptable y no hace falta otro texto. Que `foodsNeeded` salga **una sola vez**: la guarda es «no existe ninguna fila `foods`», no «la parte está vacía».
- **VALIDATE**: `dietImportRun.test.ts` (tabla); E2E de la importación con `GEMINI_FAKE=1` sigue en verde.

### Task 9: Orquestación en `ImportDietPage`
- **ACTION**: crear los alimentos que falten, ofrecer el catálogo inicial y la vista con selector.
- **IMPLEMENT**:
  - `draftFor = (file, from) => createMissingFoods(buildImportDraft(file, from.catalog, {...}), from.catalog)`.
  - Estado `loadingStarter` y `starterError`. `handleLoadStarter(rematch: boolean)`: `loadStarterCatalog(householdId)` → `fetchFoods` + `fetchDishes` → `setLoaded({ ...loaded, catalog })`. Si `rematch`: vuelve a parsear `text` (`parseDietText`) y `setDraft(draftFor(file, …))`; si el texto no valida, deja el borrador como está y muestra el error.
  - Paso 1: si `catalog.foods.length === 0`, `PasteStep` recibe `notice={<StarterCatalogCard … onLoad={() => handleLoadStarter(false)} />}`. El prompt (`useMemo` sobre `loaded`) y `UploadCard` ya usan el catálogo nuevo.
  - Revisión: si `catalog.foods.length === 0`, `ReviewStep` recibe la misma tarjeta con `rematch` y el texto «Cargar y volver a emparejar» y la pista «Se rehace la revisión: perderás los cambios que hayas hecho aquí».
  - Vista `food`: `NewFoodEditor` recibe `options` (alimentos del catálogo y nuevos sin `replacement`, sin él mismo), `similar` (`similarFoods(food.name, options)`), `onUseOther(targetId)` → `useOtherFood` + volver, y `onUndoOther` → `undoOtherFood`.
  - `handleSave`: con `field === 'newFoods'`, enfoca `NEW_FOODS_SECTION_ID`.
- **GOTCHA**: `ImportDietPage` solo orquesta: nada de lógica de nombres aquí. No llames a `createMissingFoods` dos veces sobre el mismo borrador (los ids cambiarían). La tarjeta solo sale con 0 alimentos: un catálogo con 3 no la ve.
- **VALIDATE**: `ImportDietPage.test.tsx` (tabla).

### Task 10: UI de la revisión y de la ficha
- **ACTION**: la sección de alimentos nuevos escala a 70 o más, y la ficha permite elegir.
- **IMPLEMENT**:
  - `StarterCatalogCard.tsx`: `Card` con el bloque Aviso (`role="status"`, `bg-warning-soft`, `TriangleAlert`), «**Tu catálogo está vacío.** Carga los alimentos de tu dieta antes de importar: así la IA usa sus nombres.», error con `role="alert"` y botón primario (`label` por prop).
  - `NewFoodsSection.tsx` (id `NEW_FOODS_SECTION_ID`, `tabIndex={-1}`): título «Alimentos nuevos (n)» (n = `importFoods` sin reemplazar); si hay `foodsNeedingData`, Aviso «**n sin datos.** Complétalos o usa uno que ya tengas.».
    - «Por revisar (k)»: los que no validan **o** tienen parecidos (`similarFoods` contra catálogo + nuevos). Fila: nombre (`text-section`); línea de macros `tabular-nums` o «Sin datos» si kcal y las tres macros están vacías; badges «Sin datos»/«Revisa los datos» (`warning`) y «Parecido: X» (neutro, el primero).
    - «Listos (m)»: plegados tras un botón outline «Ver los m listos» con `aria-expanded` y `ChevronDown`. Si k = 0, abiertos.
    - «Usan otro alimento (r)»: fila «Huevos → Huevo».
    - Todas las filas reutilizan `CARD_BUTTON_CLASS` (muévelo a un `import/rowStyles.ts` compartido) y llaman a `onEditFood`.
  - `ReviewStep`: sustituye el bloque `usedFoods` (`ReviewStep.tsx:159-178`) por `<NewFoodsSection …/>`. El botón dice `Guardar dieta (faltan ${pendingCount})` cuando `pendingCount > 0`. Añade la prop `notice?: ReactNode` para la tarjeta del catálogo, encima de `ProblemsPanel`.
  - `ProblemsPanel`: la rama `food` se queda como respaldo (no debería salir tras `createMissingFoods`). Cambia la frase: «Elige a qué corresponde cada uno.» sirve para platos y unidades.
  - `NewFoodEditor`: arriba, `NativeSelect` «¿Qué alimento es?» con `options=[{ value: SELF, label: `Crear «${food.name}»` }]`, `groups=[{ label: 'Parecidos', options: similar }, …por categoría]` (sin los parecidos repetidos). Con `SELF` se ve el formulario de siempre y «Listo»; con otro valor se oculta el formulario y sale «Usar este». Si el alimento ya tiene `replacement`, el select parte del destino y elegir `SELF` llama a `onUndoOther`. El `PageHeader` dice «Alimento nuevo» o «Alimento de la dieta» según `origin`; el subtítulo es el nombre.
- **MIRROR**: Aviso de `ProblemsPanel.tsx:84-92`; filas de «Platos nuevos» de `ReviewStep.tsx:133-157`.
- **GOTCHA**: zonas táctiles ≥ 44 px (filas ≥ 48 px); nada de bordes de color a la izquierda; colores solo por tokens; el texto largo de la fila se trunca con `min-w-0`, sin desbordar a 390 px. No calcules `similarFoods` en cada render de cada fila sin memo: con 70 × 260 alimentos son unas 18 000 comparaciones de tokens por render. Calcúlalo una vez por borrador con `useMemo` en `NewFoodsSection`.
- **VALIDATE**: preview a 390 px en claro y oscuro (Manual Validation) y `/impeccable critique`.

### Task 11: Documentación
- **ACTION**: dejar constancia en `CLAUDE.md`, en una viñeta corta «Alimentos que faltan (fase 15)»: `foodKey` en `src/lib/foodNames.ts` para todo lo que compara alimentos en la importación; `createMissingFoods` en `draftFor`; trozo `foods` sin documento, con cadena Flash Lite → reserva y que no tumba la importación; despliegue migración → función → cliente.
- **VALIDATE**: lectura.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `foodKey` plural | «Huevos», «huevo» | iguales | |
| `foodKey` -es | «Limones»/«Limón», «Panes»/«Pan» | iguales | ✓ |
| `foodKey` -ces | «Nueces»/«Nuez» | iguales | ✓ |
| `foodKey` artículos | «Pechuga de pollo»/«Pechuga pollo» | iguales | |
| `foodKey` signos y espacios | «Queso batido 0%»/«Queso  batido 0 %» | iguales | ✓ |
| `foodKey` palabras cortas | «Té»/«Tés» (< 4 letras, no se singularizan) | distintos (aceptado) | ✓ |
| `foodKey` solo stopwords | «de la» | `normalizeSearch` | ✓ |
| `foodKey` no junta distintos | «Pechuga de pollo»/«Pechuga de pavo», «Pan»/«Pasta», «Pera»/«Perejil» | distintos | ✓ |
| `similarFoods` | «Pollo a la plancha» contra [«Pechuga de pollo», «Arroz»] | [«Pechuga de pollo»] | |
| `similarFoods` umbral y límite | 5 candidatos ≥ 0,5 | 3, por puntuación | ✓ |
| `similarFoods` excluye clave idéntica | «Huevos» contra «Huevo» | [] | ✓ |
| buildImportDraft con clave | elemento «Huevos», catálogo «Huevo» | `target: food` | |
| findProblems agrupa por clave | «Huevo» y «Huevos» sin catálogo | 1 problema | |
| `createMissingFoods` básico | 2 alimentos sin resolver | 2 `NewFood` `origin: 'missing'`, 0 problemas de alimento | |
| `createMissingFoods` categoría | ingrediente `main_protein` | `category: 'protein'` | |
| `createMissingFoods` unidades | elemento con «tostada» | unidad «tostada» con gramos vacíos; elemento resuelto; sin problema de unidad | ✓ |
| `createMissingFoods` nombre vacío | `alimento: ''` | sigue como problema | ✓ |
| `createMissingFoods` idempotente | se aplica 2 veces | la 2.ª no cambia nada | ✓ |
| `foodsNeedingData` / `pendingCount` | creado vacío + problema de plato | 2 | |
| `useOtherFood` a existente | creado «Huevos» → «Huevo» | referencias movidas, `replacement` guardado, no está en `usedNewFoods` | |
| `useOtherFood` unidades | ingrediente con «tostada» y destino sin ella | `unitId ''`, `sources.unit = 'tostada'`, problema de unidad | ✓ |
| `undoOtherFood` | tras el anterior | borrador igual al original (ids incluidos) | |
| Cadena A→B→C | A en B, B en C, deshacer B, deshacer A | sin referencias colgando | ✓ |
| Rechazos | destino = sí mismo, destino reemplazado, destino inexistente | borrador igual | ✓ |
| `replaceNewFood` conserva origen | editar un creado | `origin` y `replacement` intactos | ✓ |
| Payload sin datos | 1 creado vacío | «Completa los datos de «X».», `newFoods` | |
| Payload varios sin datos | 3 vacíos | «Completa los datos de 3 alimentos nuevos.» | |
| Payload reemplazado | «Huevos» → «Huevo» | no va en `foods` | |
| Payload colisión por plural | nuevo «Huevos» con catálogo «Huevo» (forzado a mano) | «Ya tienes un alimento con el nombre «Huevos».» | ✓ |
| `undeclaredFoods` | partes que usan «Kéfir» sin declararlo | [{ name: 'Kéfir', units: [...] }] | |
| `undeclaredFoods` declarado en otro trozo / catálogo / plural | — | [] | ✓ |
| `undeclaredFoods` tope | 130 sin declarar | `MAX_NEW_FOODS − declarados` | ✓ |
| `planFoodChunks` | 85 nombres | 3 trozos (40/40/5) | |
| `parseChunkAnswer` foods | devuelve 1 de 2 y uno de más | parte con 1, sin error | ✓ |
| `nextSteps` foodsNeeded | todo hecho, faltan alimentos, sin fila foods | `foodsNeeded` | |
| `nextSteps` merge con foods | fila foods hecha | `merge` con su parte | |
| `nextSteps` foods inválido tras fix | — | `merge` sin su parte, sin `fail` | ✓ |
| `nextSteps` foods `failed` | — | `merge` | ✓ |
| `pickModels` foods | intento 0 / timeout | [outline, fallback] / [fallback] | |
| `ImportDietPage` catálogo vacío | 0 alimentos | aviso y botón; al pulsar se llama a la RPC y el prompt lista el catálogo | |
| `ImportDietPage` reemparejar | revisión con catálogo vacío → cargar | los alimentos del catálogo dejan de salir como nuevos | |
| `ImportDietPage` crear por defecto | dieta con alimento desconocido | sale en «Por revisar» con «Sin datos»; guardar dice «faltan 1» y enfoca la sección | |
| `ImportDietPage` usar otro | ficha → «¿Qué alimento es?» → existente → «Usar este» | fila en «Usan otro alimento»; guarda con `food_id` del existente | |
| `ImportDietPage` deshacer | elegir «Crear «X»» otra vez | vuelve a «Por revisar» | |
| `ImportDietPage` completar y guardar | rellenar kcal y macros → Listo → Guardar | payload con el alimento nuevo | |

Actualiza los tests existentes que lo necesiten: «revisa, resuelve el aviso…» (`ImportDietPage.test.tsx:147`) usaba el select de alimento; ahora el aviso que se resuelve con el select debe ser de plato o de unidad, y el alimento sale ya creado.

### Edge Cases Checklist
- [x] Catálogo vacío (tarjeta en paso 1 y en revisión)
- [x] 70+ alimentos nuevos (Por revisar / Listos plegados; `similarFoods` memorizado)
- [x] Nombre vacío o solo stopwords
- [x] Plural irregular o palabras cortas (aceptado: se crea; se arregla con «Usar otro alimento»)
- [x] Alimento nuevo cambiado por otro nuevo y cadenas de reemplazos
- [x] Unidad que el destino no tiene (problema de unidad, como hoy)
- [x] Trozo `foods` que falla o no valida (no tumba la importación)
- [x] Cuota de Flash Lite agotada (pasa a la reserva y, si no, se une sin datos)
- [x] La RPC del catálogo inicial falla (error con `role="alert"`, la revisión sigue)
- [x] Texto pegado inválido al reemparejar (no se pierde el borrador)
- [x] Concurrencia: la pareja carga el catálogo mientras tanto (la RPC es idempotente; `fetchFoods` trae lo que haya)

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
npx vitest run src/lib/foodNames.test.ts src/lib/dietProblems.test.ts src/lib/dietPayload.test.ts src/lib/dietChunks.test.ts src/lib/dietImportRun.test.ts src/lib/dietImport.test.ts supabase/functions/_shared
npx vitest run src/pages/diets
```
EXPECT: todo en verde.

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: sin regresiones; cobertura ≥ 80 %.

### Database Validation
```bash
npm run db:reset
npm run db:test
```
EXPECT: migración aplicada; pgTAP en verde (incluido el trozo `foods`).

### Build y E2E
```bash
npm run build
npm run test:e2e
```
EXPECT: build sin aumento notable del precache; E2E de importación (con `GEMINI_FAKE=1`) en verde. Si cambia `.env.local`, parar antes el `vite preview` del 4173.

### Browser Validation
```bash
npm run dev
```
EXPECT: con `dani@demo.test`, importar pegando un JSON con alimentos desconocidos («Kéfir», «Huevos», «Pollo a la plancha»): «Huevos» casa con «Huevo», «Pollo a la plancha» sale en «Por revisar» con «Parecido: Pechuga de pollo», y «Kéfir» con «Sin datos». Para probar el catálogo vacío, crea una casa nueva con una cuenta de prueba.

### Manual Validation (pruebas de aceptación, 390 px, claro y oscuro)
- [ ] Casa nueva sin alimentos → Importar dieta: se ve «Tu catálogo está vacío.» → «Cargar alimentos y platos» → el bloque del prompt lista los alimentos.
- [ ] Revisión con catálogo vacío → «Cargar y volver a emparejar» → baja el número de alimentos nuevos y desaparecen los que ya existen.
- [ ] Un alimento sin datos sale en «Por revisar» con «Sin datos»; el botón dice «Guardar dieta (faltan n)»; al pulsarlo, el foco va a «Alimentos nuevos» y se lee el mensaje.
- [ ] En la ficha, «¿Qué alimento es?» enseña primero «Crear «X»» y después «Parecidos»; elegir un existente → «Usar este» → la fila pasa a «Usan otro alimento» y «faltan» baja.
- [ ] Volver a «Crear «X»» lo devuelve a «Por revisar».
- [ ] Con 70 alimentos (JSON de prueba), «Listos» sale plegado y la página no se desborda en horizontal a 390 px.
- [ ] Guardar → detalle de la dieta; en Más → Alimentos aparecen los creados (no los reemplazados) y no hay duplicados por plural.
- [ ] Contraste del Aviso y de los badges en oscuro; zonas táctiles ≥ 44 px (filas ≥ 48 px); foco visible.
- [ ] `/impeccable critique` sobre la revisión y la ficha.
- [ ] (Tras desplegar) Importación real con Gemini en una casa con el catálogo inicial: «Alimentos nuevos» trae macros y la lista «Por revisar» es corta.

---

## Acceptance Criteria
- [ ] Todas las tareas hechas
- [ ] Todos los comandos de validación pasan
- [ ] Tests escritos y en verde (cobertura ≥ 80 %)
- [ ] Sin errores de tipos ni de lint
- [ ] Coincide con el UX Design (390 px, claro y oscuro)
- [ ] Ningún alimento del catálogo se duplica al guardar (tampoco por plural)
- [ ] Una importación con Gemini nunca falla por culpa del trozo `foods`

## Completion Checklist
- [ ] La lógica nueva es pura y está en `src/lib/` (`foodNames.ts`, `diet*.ts`); `ImportDietPage` solo orquesta
- [ ] Mensajes en español, con tuteo y botones que nombran la acción
- [ ] Colores solo por tokens; utilidades `rounded-*` y `shadow-*` de `DESIGN.md`
- [ ] Sin `console.log`
- [ ] Sin valores mágicos (`FOODS_PER_CHUNK`, `SIMILAR_MIN_SCORE`, `MIN_SINGULAR_LENGTH` con nombre)
- [ ] `CLAUDE.md` actualizado
- [ ] Autocontenido

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| La clave junta dos alimentos distintos («verde» → «verd» no choca, pero algún par raro sí) | B | M | Solo plural, artículos y signos; tests de «no junta»; la ficha permite separar creando otro |
| Gemini devuelve macros malas en el trozo `foods` | M | M | Siempre visibles y editables en la revisión, como hoy con `alimentos_nuevos`; validación zod (kcal ≤ 900, macros ≤ 100) |
| Una llamada más por importación | A | B | Flash Lite (500 RPD), prompt sin documento; solo si falta algo |
| Despliegue desordenado (cliente nuevo antes que la migración) | M | A | Orden fijo: `db push` → `functions deploy` → Vercel; está en CLAUDE.md |
| Fase 11 (API de Mercadona) en curso en paralelo | A | M | Archivos compartidos: `supabase/migrations/` (timestamp posterior a los de la 11), `src/lib/foods.ts` (aquí solo se lee) y `CLAUDE.md`. El PRD lleva cambios sin commitear de la fase 11: al cerrar esta fase, haz commit solo de las líneas de la 15 (`git add -p`) o coordínalo con esa rama |
| Cambio de tipo `NewFood` rompe tests que comparan `newFoods` con `toEqual` | A | B | Actualizar las expectativas con `origin: 'ai', replacement: null` |
| Rendimiento de `similarFoods` con 70 × 260 | M | B | `useMemo` por borrador; los tokens se calculan una vez |

## Notes
- Datos de producción consultados solo con `select` (13-11-2026): 1 hogar, 0 alimentos, 0 platos, 0 dietas; 19 llamadas a Gemini entre 09:35 y 09:40 UTC. No se escribió nada.
- El catálogo inicial carga también 5 platos de la dieta real; al reemparejar, los platos de la dieta que coincidan pasan a «De tu biblioteca».
- Despliegue de esta fase: `npx supabase db push` (migración), `npx supabase functions deploy diet-import-chunk` y el despliegue del cliente en Vercel. No hay secretos nuevos.
- Si en el uso real el trozo `foods` resulta innecesario (con el catálogo cargado casi nunca falta nada), se puede retirar sin tocar el resto: D y E siguen funcionando solos.
