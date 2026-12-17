# Informe: fase 17 «Lo que falta, en la misma importación»

- **Plan**: [completar-faltantes.plan.md](../plans/completed/completar-faltantes.plan.md)
- **Fecha**: 14-11-2026
- **Estado**: completa (implementada, revisada y con los hallazgos aplicados).

## Resumen

Implementada en serie con dos subsesiones Sonnet (A, y luego B+C), sin migraciones.

- **A, complementos en la misma importación:** la petición final de la importación con Gemini pasa a ser de complementos. Si faltan platos (los que las comidas nombran fuera del índice), es un trozo `dishes` con `complement: true` que lleva el documento y pide sus recetas junto con los datos de los alimentos no declarados. Si no faltan platos, sigue siendo el `foods` de siempre. En el caso normal (≤ 6 platos y ≤ 40 alimentos) es una sola petición, la misma que antes. El trozo es opcional: si falla, no cabe o no valida, la importación se une sin él.
- **B, tarjeta «Completar los datos» en la revisión:** solo sale si quedan alimentos sin macros o con unidades sin gramos. «Completar con Gemini» gasta 1 petición; «Prefiero copiar el prompt» no gasta ninguna.
- **C, «Proponer con Gemini» en `FoodFields`:** sale en la ficha del catálogo, en el alimento rápido y en la ficha de la revisión. Solo aparece si falta algo.
- **Reglas comunes:** solo se rellenan los macros (si están los cuatro vacíos) y los gramos de las unidades que ya existen y están vacías. Nunca se pisa lo escrito ni un alimento cambiado por otro. Al prompt solo van nombres y unidades.

## Tareas

| # | Tarea | Estado |
|---|---|---|
| A1 | `undeclaredDishes` (`normalizeSearch`, tope `MAX_NEW_DISHES`, ahora exportado) | hecha |
| A2 | `ChunkSpec.complement?`, `complementSpecs`, `complementPrompt`, `planComplement` (pura: pide solo los alimentos si el documento no cabe) | hecha |
| A3 | `parseChunkAnswer` del complemento: no falla si falta un plato; conserva todos los alimentos y unidades nuevos; `readJson` exportado | hecha |
| A4 | Conductor: `complementNeeded` y `complementRequested`; el complemento es opcional (`isOptional` mira `memo` y `skipped`) | hecha |
| A5 | `fakeAnswers.ts`: la semana usa `FAKE_EXTRA_DISH` y `dishes` trae su receta (+ test); `e2e/diets-upload.spec.ts` espera «Platos nuevos (2)» | hecha |
| B1 | `foodData.ts`: `missingData`, `foodDataPrompt`, `parseFoodDataAnswer` (zod propio), `applyFoodData`; `isBlank` movido aquí | hecha |
| B2 | `dietFoodData.ts`: `dataTargets`, `applyDraftData` (recalcula los objetivos al aplicar) | hecha |
| B3 | `useFoodDataJob` + `foodDataRun.ts` (pura): sobre `diet_import_jobs`/`foods`, una corrección, borra siempre el trabajo, deshabilitado durante una importación | hecha |
| B4 | `FoodDataCard` en `ReviewStep`, encima de `ProblemsPanel` | hecha |
| C1 | `SuggestDataButton` dentro de `FoodFields`, sin cambiar sus props | hecha |
| D1 | E2E: `diets.spec.ts` (tarjeta → Kéfir 61 kcal → guardar) y `catalog.spec.ts` (botón → 61 kcal → guardar) | hecha |
| D2 | Notas en `CLAUDE.md` (A y B/C) | hecha |

## Archivos

- **Nuevos:**
  - `src/lib/foodData.ts`, `dietFoodData.ts`, `foodDataRun.ts`, `useFoodDataJob.ts`
  - `src/pages/diets/import/FoodDataCard.tsx`, `src/pages/catalog/SuggestDataButton.tsx`
  - `supabase/functions/_shared/fakeAnswers.test.ts`
  - Un test por cada fichero nuevo.
- **Modificados:**
  - `src/lib/dietChunks.ts`, `dietImportRun.ts`, `dietSchema.ts`
  - `src/import/AutoImportProvider.tsx`
  - `src/pages/catalog/FoodFields.tsx`
  - `src/pages/diets/import/ReviewStep.tsx`, `NewFoodsSection.tsx`
  - `supabase/functions/_shared/fakeAnswers.ts`
  - `e2e/diets.spec.ts`, `diets-upload.spec.ts`, `catalog.spec.ts`
  - `CLAUDE.md`
  - Tests ampliados.

## Desviaciones del plan

- **`planComplement` y `foodDataRun.ts` son funciones puras aparte**, para probar con tests unitarios el caso de documento demasiado largo y la decisión por fila.
- **`useFoodDataJob` lee los contextos directamente**, para que `FoodFields` no rompa en las pantallas que se prueban sin proveedores.
- **Si la respuesta no trae nada de lo pedido**, el trabajo falla con el mensaje de «no encaja» y no rellena nada.

## Validación

| Comando | Resultado |
|---|---|
| `npm run typecheck` | OK (comprobado también en la sesión principal) |
| `npm run lint` | 0 errores; avisos de React en `FoodDataCard.tsx` y `SuggestDataButton.tsx` |
| `npm run test:coverage` | 119 ficheros, 1830 tests en verde (repetido en la sesión principal), 96,8 % |
| `npm run db:reset` / `db:test` | OK / 577 tests |
| `npm run build` | OK |
| `npm run test:e2e` | 40 pasan, 1 omitido, 3 fallan; ninguno de la fase |

- **`notifications.spec.ts` (2):** falta `VITE_VAPID_PUBLIC_KEY` en `.env.local`; es del entorno.
- **`shopping.spec.ts`:** falla en la pasada completa por el estado que dejan otras pruebas. Ejecutado aparte (en la sesión principal), pasa.
- **Tests de pantallas lentos:** en una pasada de cobertura, `AddStockPage`, `DishFormPage` e `ImportDietPage` dieron timeout de 5 s. Con `--testTimeout=30000` pasan. Parece la carga de la máquina; no se midió si la fase los ralentiza.

## Avisos

- **Base local:** no tenía la migración `diet_import_foods_chunk` (de la fase 15), así que hubo que lanzar `db:reset`, que borró los datos locales de demo.
- **`vite preview` viejo en el 4173:** Playwright reutilizaba uno que servía un build antiguo; se paró.
- **Despliegue:** solo hay que redesplegar `diet-import-chunk` por las respuestas falsas (`npx supabase functions deploy diet-import-chunk`); en producción `GEMINI_FAKE` no actúa. Sin migraciones. El cliente se publica en Vercel al fusionar.

## Capturas (390 px)

En `shots/completar-faltantes/`: `tarjeta-inicial`, `tarjeta-manual`, `tarjeta-terminada` y `ficha-boton`, cada una en `-claro` y `-oscuro`.

## Critique y revisión

Hallazgos consolidados en [completar-faltantes-findings.md](completar-faltantes-findings.md):
- **Revisión de código** (Opus, `/code-review high`): 0 CRITICAL, 0 HIGH, 4 MEDIUM, 7 LOW.
- **Dos critiques de diseño** (Sonnet, 390 px, en claro y oscuro).

**Corregido** (los 16 puntos de «Aplicar», con test previo en los puntos de lógica):
- **JSON:** la lista entre vallas o con texto alrededor ya se acepta (`normalizeAnswer`).
- **Trabajo de la tarjeta:**
  - Vive en `ImportDietPage` (`useFoodDataCard`) y sobrevive a abrir un editor y volver.
  - El hook trabaja con callbacks (`onDone`/`onFail`), sin efectos de sondeo; ya no hay avisos de React en producción.
  - Una fila sin memo falla en seguida.
- **Importación:** `skipped` ya no puede volver opcional un trozo obligatorio.
- **Validación de macros:** se descartan si las kcal no cuadran (`kcalMismatch`).
- **Detalles de código:** `.catch` en `runChunk`, `pendingText` movido a `dietFoodData.ts`, y los tests de `MAX_JOB_MS`, fallos de consulta, desmontar y `replacement`.
- **Interfaz de la tarjeta:**
  - Está bajo «Alimentos nuevos» y es el único aviso.
  - Mensaje de fallo propio (`ASK_FAILED_MESSAGE`).
  - Resultado con `Check` y «Revisar los alimentos», o aviso si no se rellenó nada; etiqueta «Propuesto» en las filas.
  - `Loader2` y `aria-busy` mientras trabaja.
  - Modo manual con pasos 1-2-3.
  - Acciones secundarias `ghost` y foco al bloque del fallo.
- **Botón de la ficha:**
  - A ancho completo y deshabilitado sin nombre («Escribe el nombre primero»).
  - Mensaje fijo al terminar y foco a kcal (o al mensaje).
  - Mismo aviso de privacidad que la tarjeta.

**Validación tras los fixes:**
- `typecheck` limpio.
- 1845 tests en verde (96,8 %), comprobado también en la sesión principal.
- `db:reset`, `db:test` (577) y `build` bien.
- E2E: 41 pasan; solo falla `notifications.spec.ts`, por la falta de `VITE_VAPID_PUBLIC_KEY` (es del entorno).
- Los dos éxitos con Gemini (tarjeta y botón) se verificaron en vivo a 390 px, en claro y oscuro.
- Capturas nuevas: `ficha-exito-*` y `revision-propuesto-claro`.

**Anotado (no se aplica):**
- Si el complemento falla por el cupo del modelo de recetas, se pierden también los datos de los alimentos que llevaba. Con platos que faltan y ningún alimento hay 1 petición más que antes. Es una decisión de diseño: la tarjeta lo cubre.
- Los dos `role="status"` del modo manual se anuncian por separado.
- Las capturas `ficha-exito-claro` y `tarjeta-terminada-*` salen con los campos en el esquema de color contrario. Es un fallo del script de captura (ningún componente base cambió en la fase; `ficha-boton-claro` se ve bien); conviene rehacerlas si se usan en la PR.
- Avisos de lint en los tests nuevos (variables reasignadas fuera del componente en los mocks).
