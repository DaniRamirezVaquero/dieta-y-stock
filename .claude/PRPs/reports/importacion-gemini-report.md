# Implementation Report: Importación directa con Gemini (subir PDF/Word → trozos → revisión)

## Summary
Fase 14 del PRD. En «Importar dieta» se sube el PDF o el Word. El navegador extrae el texto con pdf.js o mammoth, con importación dinámica.

Pasos de la importación:
1. **Índice**: nombre, semanas y platos.
2. **Resto de trozos en paralelo**: comidas fijas, una semana por trozo y lotes de 6 recetas.
3. **Validación por trozo** con el zod de la fase 4. Si un trozo no valida, se pide una corrección.
4. **Unión** de los trozos y entrada en la revisión de siempre.

Cada trozo es una llamada a la Edge Function `diet-import-chunk`, que responde 202 y llama a Gemini en segundo plano (`EdgeRuntime.waitUntil`). La respuesta se guarda en `diet_import_chunks`.

El ritmo y los topes los impone la RPC `claim_gemini_call`, que es solo para `service_role`.

El conductor es `src/import/AutoImportProvider.tsx`, montado en `AppLayout`. La importación sigue al cambiar de pantalla y una franja (`ImportStatusBar`) muestra el progreso y lleva a la revisión al acabar. Recargar o cerrar la app la abandona.

Copiar/pegar sigue debajo, en la sección «Con copiar y pegar».

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Large | Large |
| Files Changed | ~30 (≈19 nuevos, ≈11 modificados) | 44: 28 nuevos (incluidas 10 capturas y el PDF de prueba) y 16 modificados |

## Tasks Completed

| # | Task | Status | Notes |
|---|---|---|---|
| 1 | Migración `20261112130000_diet_import_jobs.sql` | Done | `diet_import_jobs`, `diet_import_chunks`, `gemini_calls`, `claim_gemini_call` |
| 2 | pgTAP `diet_import_jobs.test.sql` | Done | 30 tests |
| 3 | `supabase/functions/_shared/` | Done | Esquemas JSON, `gemini.ts`, `fakeAnswers.ts`; 29 tests en Vitest |
| 4 | Edge Function `diet-import-chunk` | Done | `supabase start` carga `supabase/functions/.env` (no hizo falta `[edge_runtime.secrets]`) |
| 5 | Esquema y prompt de la fase 4 | Done | `MAX_OPTIONS` 20, 2 reglas nuevas, `dietChunkSchema`, `parseDietJson`, `catalogLines` |
| 6 | `documentText.ts` | Done | `pdfjs-dist` + `mammoth`, importación dinámica |
| 7 | `dietChunks.ts` | Done | Plan, prompts, validación por trozo, unión |
| 8 | `dietImportJob.ts` | Done | Repositorio y mensajes en español |
| 9 | `dietImportRun.ts` | Done | `nextSteps` puro (ver Deviations) |
| 10 | `src/import/` | Done | Proveedor, `useAutoImport`, `ImportStatusBar`, montado en `AppLayout` |
| 11 | UI | Done | `ProgressBar`, `UploadCard`, `PasteStep`, `ImportDietPage` |
| 12 | E2E | Done | `diets-upload.spec.ts` + `e2e/fixtures/dieta-corta.pdf`: en la pantalla y en segundo plano yendo a «Hoy» |
| 13 | Documentación | Done | `CLAUDE.md` |

## Validation Results

| Comando | Resultado |
|---|---|
| `npm run lint` | 0 errores. Aviso nuevo `set-state-in-effect` en `ImportDietPage` (ver Deviations) |
| `npm run typecheck` | verde (comprobado también por la sesión principal) |
| `npm run test:coverage` | 904 tests (comprobado por la principal: 66 archivos, 904 pasan); 97,15 % sentencias, 91,69 % ramas, 97,14 % funciones, 98,73 % líneas |
| `npm run db:reset` | 9 migraciones |
| `npm run db:test` | 8 archivos, 278 tests |
| `npm run db:types` | estable al regenerar dos veces |
| `npm run build` | verde; precache 893,5 KiB (antes 1628 KiB con los chunks de pdf.js/mammoth) |
| `npm run test:e2e` | 21 pasados, 1 omitido (el de tema oscuro, solo en su proyecto) |

## Deviations from Plan
- **`nextSteps`**: devuelve `{ steps, done, total, waiting }` en lugar de `Step[]`. El memo guarda la especificación de cada trozo, porque la lista de platos de un lote de recetas no está en la base.
- **Alcance del trozo antes de zod**: `parseChunkAnswer` filtra los bloques ajenos (p. ej. una semana inventada) antes de validar, para que no provoquen una corrección innecesaria.
- **`vite.config.ts`**: `globIgnores` para los chunks de pdf.js y mammoth.
- **Aviso `set-state-in-effect` en `ImportDietPage`**: se mantiene. El efecto sincroniza la página con un resultado que termina fuera de ella. Evitarlo obligaría a cambiar el estado durante el render, y `consume()` no se puede llamar ahí. Es el mismo patrón que `AuthProvider`.

## Prueba real con Gemini (no superada)
Una importación de la dieta de la POC con la clave real duró 299 s y **no llegó a la revisión**.

Llamadas: 16 en total, 11 a `gemini-3.8-flash` y 5 a `gemini-3.5-flash-lite`.

- **Índice**:
  1. 3.8 Flash agotó los 110 s.
  2. Flash Lite devolvió una respuesta inválida.
  3. Flash Lite con la corrección: válida.
- **Fijas, semana 1, semana 2 y un lote de recetas**: salieron a la vez en 3.8 Flash y todas tardaron más de 80 s o agotaron el timeout. Un lote de recetas quemó 4 llamadas.
- **`pickModels` hizo lo previsto**: tras un timeout, o desde el 3.er intento, solo la reserva.
- **Corte**: el **tope de 16 llamadas por trabajo** (`job_budget`), no la cuota diaria (principal 11/20, casa 16/30). El mensaje que se muestra («cupo gratuito agotado») es engañoso para este caso.
- **Sin dato**: no queda registro de qué error tuvo cada reintento (se sobrescribe), así que no se distinguen los timeouts de los 503.
- **Sin probar**: el `.docx` real.

**Conclusión**: 3.8 Flash no cabe en 110 s por trozo, como ya advertía el riesgo del plan. Flash Lite midió unos 10 s por trozo en la POC.

**Propuesta pendiente de decisión**:
- `GEMINI_MODEL=gemini-3.5-flash-lite` (solo secreto).
- Subir `jobMax` de 16 a ~24.
- Dar a `job_budget` un mensaje propio.
- Guardar el último error de cada intento.

## Ajustes tras la prueba real (12-11-2026)
Decididos por usuario 1. El principal sigue siendo 3.8 Flash; Flash Lite no vale como principal, pero sí para el índice.

- **Modelos**:
  - Índice con `GEMINI_OUTLINE_MODEL` (Flash Lite por defecto).
  - Reserva y límites configurables por secreto (`GEMINI_*_MODEL/_RPM/_RPD`). Para la prueba, la reserva fue `gemini-3.6-flash` con 5 RPM / 20 RPD.
- **Tiempos y topes**:
  - Timeout de 135 s; un trozo se da por colgado a los 145 s.
  - Tope de 24 llamadas por trabajo, con mensaje propio para `job_budget`.
- **Registro**: `gemini_calls.outcome`, `http_status` y `duration_ms` por intento; `claim_gemini_call` devuelve el `call_id`.
- **Fallo de fondo del índice, corregido**: Flash Lite daba nombres de plato de más de 80 caracteres y el índice no validaba. Ahora se recortan por palabra entera y el prompt pide nombres cortos.
- **`pickModels`**: el índice también pasa a la reserva tras un timeout.
- **Validación**:
  - Typecheck y 912 tests verdes (comprobados también por la principal).
  - pgTAP con 281 tests; build y E2E (21) verdes.

**Prueba A (PDF), tres intentos sin llegar a la revisión**:
- El índice con Flash Lite ya va bien: 2–4 s.
- 3.8 Flash dio 503 (saturado) en casi todos los trozos, y a los ~60 s pasó a 429 de cuota diaria de Google.
- 3.6 Flash como reserva hizo bien 2 de 3 lotes de recetas (23–25 s), pero también dio 503 en semana y recetas.

**Prueba B (Word)**: no se lanzó, porque no quedaba cupo diario del principal.

**Volumen**: la dieta genera 46 platos nuevos, que son 12 llamadas sin reintentos (1 índice + 1 fijas + 2 semanas + 8 lotes de recetas). Con 20 al día del principal cabe como mucho una importación diaria.

## Prueba real tras los fixes (12-11-2026, cupo fresco)
**A (PDF, casa demo): llega a «Revisa la dieta» y valida, en 335 s.**
- La franja en «Hoy» funcionó y llevó a la revisión.
- **Contenido**: desayuno 8 opciones, media mañana 13, almuerzo 12 (1 libre), merienda 11 y cena 12.
- **Catálogo**: 23 platos nuevos y 5 de la biblioteca. Un alimento nuevo (Jibia).
- **Lo que no se vio**: platos sin receta o nombres sin resolver.
- **Sin contrastar**: dice 2 semanas, pero no se comparó con el PDF si hay días inventados.

Intentos (13 llamadas):

| Modelo | Llamadas | Resultado |
|---|---|---|
| Flash Lite (índice) | 1 | ok en 1,7 s |
| 3.8 Flash (fijas y semanas) | 3 | las 3 con timeout a los 135 s |
| 3.6 Flash (recetas y reserva) | 9 | 7 ok (19–94 s), 2 timeout |

**B (Word): sin medir.**
- **Intento 1 (casa demo)**: Flash Lite dio 503 y 3.8 Flash volvió a dar timeouts y 503 (6 llamadas, 0 ok). Acabó en «cupo agotado» por el tope de la casa. Sumando las dos pruebas, 3.8 Flash lleva 9 llamadas y **ninguna correcta**.
- **Intento 2 (casa nueva)**: falló porque la fase 7a había reseteado la base compartida con una migración que no está en esta rama, y faltaban las tablas de esta fase.

**Conclusión (corregida por usuario 1)**: 3.8 Flash ya había llegado a su límite diario de 20 peticiones en Google, sumando todas las pruebas del día. A 3.6 Flash solo le quedan 4. Por eso no es un fallo del modelo, y estos datos no sirven para juzgar su latencia. Hay que repetir A y B con el cupo recién renovado de los dos modelos, contando cuántas peticiones consume cada importación, y con la base reseteada desde esta rama. Los 335 s de A incluyen las esperas de los timeouts de 3.8 Flash antes de pasar a la reserva.

## Critique y revisión
Se hicieron en paralelo y sin editar: la critique de diseño con Sonnet (`/impeccable critique`, 390 px) y la revisión de código con Opus (`/code-review high`). Ninguna dio nada CRITICAL. Los hallazgos consolidados están en [importacion-gemini-findings.md](importacion-gemini-findings.md): 16 para aplicar (3 HIGH) y 6 para anotar. Los aplicó una subsesión con Sonnet; el `destroy()` de pdf.js lo terminó la sesión principal.

**Corregido**
- **Trozo colgado en `running`**: el cliente relanza el que pasa de 145 s, el trabajo tiene un tope de 10 min y, si falla el guardado, el trozo queda en `failed/internal`.
- **Tamaño del prompt**: límites compartidos en `_shared/limits.ts`, comprobados antes de crear el trabajo, y `fixPrompt` recortado o anulado.
- **`GEMINI_FAKE`**: solo funciona con Supabase local. El despliegue usa `supabase/functions/.env.production`.
- **Orden en la función**: se marca `running` antes de reservar el cupo, la reserva se revierte con guarda y los guardados también llevan guarda de estado.
- **Cupos**: tope por casa y modelo (la mitad del RPD), bloqueo por casa y `clock_timestamp()`. Hay pgTAP del corte del día del Pacífico.
- **Corrección perdida**: el reintento relanza el prompt vigente.
- **Limpieza**: los trabajos de más de 1 h se borran al crear uno nuevo y al reservar; `gemini_calls` se purga a los 30 días.
- **Errores de Gemini**: `MAX_TOKENS` hace un reintento en el siguiente modelo y luego falla con `too_long`. Un 404 pasa al siguiente modelo, 401/403 dan `not_configured` y un fallo de la RPC devuelve 500 sin tocar el trozo.
- **Proveedor**: try/catch en el sondeo y en `start`.
- **pdf.js**: el documento se libera (`loadingTask.destroy()`).
- **Diseño**:
  - Franja `sticky` y compacta (56 px).
  - «Revisar» en primario.
  - Franja de error con el motivo.
  - «Elegir otro archivo» abre el selector directamente, con enlace a «Con copiar y pegar».
  - Foco gestionado y foco en el `h1` de la revisión.
  - `aria-valuetext`.
  - Textos más cortos.
  - Carril de la barra en `bg-border`.
- **Carrera**: desmontar la ruta durante la lectura no la reproduce (hay test). Sí se cerró una vía real: una pérdida pasajera de la casa en la sesión cancelaba la importación.

**Anotado**
- Test del manejador `index.ts` con dependencias inyectadas.
- Revisar el timeout de 135 s con los `duration_ms` reales.
- Validar el contenido del prompt (antiabuso).
- Botón «Revisar dieta» y limpiar el JSON al volver de la revisión.
- Subtítulo de la pantalla.

**Validación tras los fixes**
- 962 tests en verde (cobertura del 97 %).
- Typecheck y lint con 0 errores.
- pgTAP con 290 tests y tipos estables.
- Build y E2E completo: 21 pasan y 1 se omite a propósito (comprobado por la sesión principal).

## Files Changed
- **Nuevos**:
  - Migración, pgTAP y `supabase/functions/` (`diet-import-chunk/index.ts`, `_shared/` ×4, `.env.example`).
  - `src/lib/{documentText,dietChunks,dietImportJob,dietImportRun}.ts` con sus tests.
  - `src/import/` (proveedor, contexto, hook, franja y tests).
  - `src/components/ProgressBar.tsx`, `src/pages/diets/import/UploadCard.tsx` y sus tests.
  - E2E y fixture.
  - Capturas `shots/importacion-gemini-*.png` (10).
- **Modificados**:
  - `dietSchema.ts`, `dietPrompt.ts` y sus tests.
  - `ImportDietPage.tsx` y su test, `PasteStep.tsx`.
  - `AppLayout.tsx` y su test.
  - `src/types/database.ts`.
  - `vite.config.ts`, `vitest.config.ts`, `package.json`/`package-lock.json`.
  - `CLAUDE.md` y el PRD.

## Capturas
A 390 px en claro y oscuro, en modo falso:
- `subida-idle`
- `subida-trabajando`
- `subida-error`
- `franja-trabajando`
- `franja-lista`

Las de «trabajando» muestran «Leyendo el documento…» con la barra indeterminada, todavía sin «n de N».

## Pending / Notes
- **Decidir lo del modelo y los topes** (arriba) y repetir la prueba real con PDF y `.docx`.
- **La fase 7a tiene que relanzar su `db:reset` desde su worktree.** Comparten la base local y el último `db:reset` se hizo aquí.
- **Despliegue tras la PR** (lo hace usuario 1): `npx supabase functions deploy diet-import-chunk` y `npx supabase secrets set --env-file supabase/functions/.env`, sin `GEMINI_FAKE`.
- `supabase/functions/.env` queda con `GEMINI_FAKE=1`; está en `.gitignore`.
- Pasos del flujo que faltan: critique de diseño y revisión de código.
- **Fusionada** en la PR #9 (12-11-2026). **Despliegue en la nube pendiente**: aún no existe proyecto de Supabase en la nube para esta app (solo `control-alquileres` y `gestor-clases`); cuando se cree, aplicar las migraciones en orden (la de esta fase, `20261112130000_diet_import_jobs.sql`, la última), desplegar `diet-import-chunk` y crear los secretos de Gemini sin `GEMINI_FAKE`.
