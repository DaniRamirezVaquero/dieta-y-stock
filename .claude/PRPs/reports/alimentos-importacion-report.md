# Implementation Report: Alimentos que faltan en la importación (fase 15)

## Summary
Fase 15 del PRD. La revisión de una dieta importada ya no obliga a salir de la importación cuando la dieta usa alimentos que no están en el catálogo. Ataca las tres causas del diagnóstico del plan (catálogo vacío, alimentos que Gemini usa sin declararlos y emparejamiento exacto):

1. **Catálogo inicial dentro de la importación**: con 0 alimentos, el paso 1 muestra «Tu catálogo está vacío» con «Cargar alimentos y platos». La revisión ofrece «Cargar y volver a emparejar», que rehace el borrador a partir del texto.
2. **Nombres tolerantes**: `foodKey` (`src/lib/foodNames.ts`) ignora plurales, artículos, signos y espacios. Solo se usa para comparar alimentos (índice, problemas, unión de trozos y colisiones); platos y unidades siguen con `normalizeSearch`.
3. **Trozo final `foods`**: cuando acaban los demás trozos, la app calcula los alimentos usados que nadie declaró y pide sus datos a Gemini sin el documento (cadena Flash Lite → reserva). Si falla, no valida o la migración no está desplegada, se une sin él.
4. **Alimentos creados por defecto**: `createMissingFoods` (llamada en `draftFor`) convierte lo que siga faltando en alimentos nuevos con `origin: 'missing'`, con la categoría deducida del papel en los platos y las unidades usadas ya añadidas.
5. **Parecidos y «usar otro alimento»**: la ficha tiene «¿Qué alimento es?», con «Crear «X»» por defecto, los parecidos (sin preseleccionar) y las categorías. `useOtherFood` y `undoOtherFood` deshacen con exactitud, también en cadenas A→B→C. Los reemplazados no se guardan.
6. **Guardar coherente**: «Guardar dieta (faltan N)» cuenta los problemas más los alimentos nuevos sin datos válidos (`pendingCount`). El payload responde «Completa los datos de…» y el foco va a «Alimentos nuevos».

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Large | Large |
| Files Changed | ~22 | 40: 9 nuevos y 31 modificados (incluidos el fixture, los E2E y `CLAUDE.md`) |
| Confidence | 7/10 | Hecho de una pasada; 7 desviaciones menores |

## Tasks Completed

| # | Task | Estado |
|---|---|---|
| 1 | `foodNames.ts` (`foodKey`, `nameTokens`, `similarFoods`) con TDD | ✅ |
| 2 | `foodKey` en las comparaciones de alimentos | ✅ |
| 3 | `createMissingFoods`, `foodsNeedingData`, `pendingCount` | ✅ |
| 4 | `useOtherFood`, `undoOtherFood`, `importFoods` | ✅ |
| 5 | Payload («Completa los datos de…», colisión por `foodKey`) | ✅ |
| 6 | Migración `20261115150000_diet_import_foods_chunk.sql`, pgTAP, esquema, cadena de modelos y respuesta fija | ✅ |
| 7 | `undeclaredFoods`, `planFoodChunks`, `foodsPrompt`, `parseChunkAnswer` de `foods` | ✅ |
| 8 | Paso `foodsNeeded` en `nextSteps` y `createFoods` en el conductor | ✅ |
| 9 | Orquestación en `ImportDietPage` (catálogo, reemparejar, foco, usar otro) | ✅ |
| 10 | `StarterCatalogCard`, `NewFoodsSection`, `rowStyles.ts`, selector en `NewFoodEditor` | ✅ |
| 11 | Viñeta en `CLAUDE.md` | ✅ |

## Validation Results

| Comando | Resultado |
|---|---|
| `npm run typecheck` | ✅ 0 errores (comprobado también por la sesión principal) |
| `npm run lint` | ✅ 0 errores (avisos que ya había) |
| `npx vitest run` | ✅ 1532/1532 (comprobado también por la sesión principal) |
| `npm run test:coverage` | ✅ 97,15 % sentencias · 91,39 % ramas · 97,44 % funciones · 98,84 % líneas |
| `npm run db:reset` | ✅ migración aplicada |
| `npm run db:test` | ✅ 12 ficheros, 536 tests |
| `npm run build` | ✅ precache de 7 entradas, 1005 KiB |
| `npm run test:e2e` | ⚠️ 29 pasan, 1 omitido y 2 fallan: `notifications.spec` (claro y oscuro), por falta de `VITE_VAPID_PUBLIC_KEY` en `.env.local`. No es de esta fase |

Un test de página («con la dieta ya importada entra directa en la revisión») falló una vez con la suite completa por el foco bajo carga. Pasó solo y en las ejecuciones siguientes; queda anotado como posible inestabilidad.

## Deviations from Plan

1. **`foodsNeeded` lleva también las partes.** Si `addChunks` falla (por ejemplo, con la migración sin desplegar), la importación une sin el trozo `foods` en vez de caerse. `Run` guarda `foodsRequested`.
2. **Alias de importación.** Se importa `useOtherFood as switchToOtherFood` en `ImportDietPage`, porque la regla de lint de hooks trata cualquier `use*` como hook.
3. **`origin` y `replacement` en `replaceFood`.** Se toman del borrador actual y no del editor.
4. **Deshacer en cadena.** Al deshacer un alimento, se le quitan sus claves a los de su cadena. Si no, deshacer B después le robaba a A lo que acababa de recuperar.
5. **«Pechuga pollo» en fixture y tests.** Ahora casa con «Pechuga de pollo», así que se cambió por «Pollo troceado» en `dieta-ejemplo.json` y en los tests. Hay un test explícito de que «Pechuga pollo» casa. Los tests de página y los E2E que resolvían un alimento con el desplegable usan ahora «¿Qué alimento es?» → «Usar este» (helper `swapNewFood`).
6. **Fila de «Usan otro alimento».** El título es «Huevos → Huevo», sin badge aparte.
7. **Fila en blanco.** No repite «Sin datos» en la línea de macros; queda solo el badge.

Además, se creó en local `supabase/functions/.env` desde el ejemplo con `GEMINI_FAKE=1`; está ignorado por git.

## Files Changed

- **Nuevos**: `src/lib/foodNames.ts` (+ test), `src/lib/dietMissingFoods.test.ts`, `src/pages/diets/import/NewFoodsSection.tsx`, `StarterCatalogCard.tsx`, `rowStyles.ts`, `supabase/migrations/20261115150000_diet_import_foods_chunk.sql`.
- **Lógica**: `dietImport.ts`, `dietProblems.ts`, `dietPayload.ts`, `dietChunks.ts`, `dietImportRun.ts`, `dietSchema.ts` (exporta `MAX_NEW_FOODS`) y `dietTestKit.ts`, con sus tests.
- **Conductor y UI**: `AutoImportProvider.tsx` (+ test), `ImportDietPage.tsx` (+ test), `NewFoodEditor.tsx`, `PasteStep.tsx`, `ReviewStep.tsx`.
- **Servidor**: `_shared/dietJsonSchemas.ts`, `_shared/gemini.ts` (+ test), `_shared/fakeAnswers.ts`, `functions/.env.example` y `supabase/tests/diet_import_jobs.test.sql`.
- **Otros**: `e2e/diets.spec.ts`, `e2e/helpers.ts`, `src/test/fixtures/dieta-ejemplo.json` y `CLAUDE.md`.

## Capturas

Se vieron en la sesión de implementación, a 390 px y en claro y oscuro, con la preview `dev`. No están guardadas en el repo:

- «Por revisar» con 37 alimentos nuevos y «Ver los 32 listos» plegado, sin desbordamiento horizontal.
- Badge «Sin datos» en «Pollo a la plancha» y «Parecido: Alitas de pollo».
- Selector «¿Qué alimento es?»: con otro alimento elegido sale «Usar este» sin el formulario.
- «Usan otro alimento (1)», y «faltan» baja.
- Tarjeta de catálogo vacío con una casa nueva (`vacio@demo.test`, solo en Supabase local), en oscuro.

## Critique y revisión

Critique de diseño con `/impeccable critique` (390 px, claro y oscuro) y revisión de código con `/code-review high`, en paralelo y sin editar. Detalle completo en [alimentos-importacion-findings.md](alimentos-importacion-findings.md). Hubo 19 puntos para aplicar (ningún CRITICAL) y **los 19 están corregidos**.

**Código**
1. **[HIGH] El trozo `foods` podía tumbar la importación** si fallaba al lanzarse. Ahora se marca como abandonado (`skipped`) y se une sin él.
2. **[MEDIUM] Fila `foods` sin memo.** Ya no bloquea la importación 10 min: cuenta como hecha y vacía.
3. **[MEDIUM] Unidad perdida al deshacer «usar otro».** `FoodReplacement` guarda ahora las unidades originales, y solo vuelven las referencias que siguen en el sustituto o en su cadena.
4. **[MEDIUM] Duplicado por plural en «-ces».** Nueva regla de singular: dulces/dulce → `dulc`, nueces/nuez → `nuec`.
5. **[LOW] Editor en cadena A→B→C.** Abre en el destino final y deshace al pulsar «Listo», no al cambiar el select.
6. **[LOW] Error tras cargar el catálogo.** Separa «ya está cargado, pero no hemos podido leerlo»; reintentar solo relee.
7. **[LOW] Gramos duplicados.** `isGramName` se exporta y se reutiliza.

**Diseño**
- **[P1] Destino cortado en «Usan otro alimento».** Fila de dos líneas con «Usa: X».
- **[P1] Aceptar un parecido costaba 4 toques.** Botones de 44 px «Usar X» y «Deshacer» en la propia Card.
- **[P2] Catálogo vacío.** La tarjeta es el único aviso; con el catálogo vacío, `ProblemsPanel` no muestra su aviso. «Elegir PDF o Word» pasa a outline. El texto dice «191 alimentos y 5 platos», y la pérdida de cambios va en `text-body`.
- **[P2] Datos y tipos.** «Sin datos» va como texto de macros y el badge solo dice «Revisa los datos». Hay una pista para los campos que se rellenaron por defecto.
- **[P2] Ficha.** Lleva la etiqueta «¿Es uno que ya tienes?», los parecidos como botones, los alimentos nuevos marcados «(nuevo)» en el select y una tarjeta con las macros del elegido y el botón «Usar <nombre>».
- **[P3]** «Ver el listo», ritmo de los subtítulos, aviso sin anidar y voz.

Ajustes de la subsesión de fixes sobre lo escrito:
- «Usa: X» sigue la cadena hasta el final.
- Los botones de la ficha llevan el rótulo «Parecidos».
- Se crea `src/lib/foodMacros.ts` para la línea de macros, con su test.
- `e2e/helpers.ts` se adapta a los textos nuevos.

**Validación tras los fixes**

| Comando | Resultado |
|---|---|
| `npm run typecheck` | ✅ 0 errores (comprobado por la sesión principal) |
| `npx vitest run` | ✅ 1549/1549 (comprobado por la sesión principal) |
| Cobertura | ✅ 97,15 % sentencias · 98,79 % líneas |
| `npm run lint` | ✅ 0 errores (8 avisos previos) |
| `npm run db:test` | ✅ 536 |
| `npm run build` | ✅ |
| `npm run test:e2e` | ⚠️ 28 pasan y 1 se omite. Fallan solo los 2 de notificaciones (VAPID). Un fallo suelto en `shopping` (oscuro) pasó al repetirlo |

Capturas rehechas a 390 px en claro y oscuro: revisión, ficha con parecidos y tarjeta del elegido, y catálogo vacío en el paso 1 y en la revisión. Ningún texto se corta ni se solapa.

**Queda anotado**
- Falsos positivos de «Parecido», por ejemplo «Pimientos dulces» → «Maíz dulce». Se aceptan: nunca se preselecciona y el botón dice el nombre.
- Dos tests sueltos inestables bajo carga: el de la revisión directa y el de `shopping` en oscuro.
- Las palabras de 3 letras no se pasan a singular.
- Cuentas de prueba locales (`critique15`, `vacio`, `vacio2`): desaparecen con `db:reset`.

## Pending / Notes

- [x] `/impeccable critique` de la revisión y la ficha.
- [x] Revisión de código.
- [ ] Probar el trozo `foods` contra la Edge Function local (hay que reiniciar Supabase para que cargue `supabase/functions/.env`) y, tras desplegar, con Gemini real.
- [ ] «Revisa los datos» no se puede provocar con un JSON válido: sin captura.
- [ ] Despliegue en este orden: `npx supabase db push` → `npx supabase functions deploy diet-import-chunk` → Vercel.
- [ ] El E2E de notificaciones necesita `VITE_VAPID_PUBLIC_KEY` en `.env.local` (no es de esta fase).
