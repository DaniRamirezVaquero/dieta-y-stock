# Plan: Importación directa con Gemini (subir PDF/Word → trozos → revisión)

## Summary
Fase 14 del PRD: en «Importar dieta» el usuario sube el PDF o el Word de la dieta y llega a la pantalla de revisión de la fase 4 sin salir de la app. El navegador extrae el texto (pdf.js / mammoth), la app reparte el trabajo en **trozos** (un índice corto, las comidas fijas, una semana de rotación por trozo y las recetas nuevas en lotes) y cada trozo es una llamada a una Edge Function de Supabase que llama a la capa gratuita de Gemini **en segundo plano** (`EdgeRuntime.waitUntil`) y guarda la respuesta en `diet_import_chunks`. El cliente consulta el estado, valida cada trozo con zod (con un reintento de corrección por trozo), los une y entra en la revisión de siempre. Copiar/pegar sigue debajo como respaldo y recibe el JSON unido si algo falla al final.

## User Story
Como Daniel (o su pareja), quiero subir el PDF de la dieta nueva en la app y llegar directamente a la revisión, para no tener que ir a Gemini, copiar el prompt, pegar el JSON y corregir errores a mano cada dos semanas.

## Problem → Solution
Hoy el paso 1 de «Importar dieta» obliga a copiar un prompt, ir a Gemini/ChatGPT con el PDF, copiar la respuesta y pegarla (y repetir si no valida) → el paso 1 tiene «Subir la dieta»: un botón para elegir el archivo, una barra de progreso de 1–3 min y, al acabar, la revisión con la dieta ya validada. Si la API falla o se agota la cuota, la app lo dice y deja el flujo manual a mano (con el JSON parcial pegado si llegó a unirse).

## Metadata
- **Complexity**: Large (integración externa, Edge Function nueva, tabla con RLS y RPC, UI)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 14 — Importación directa con Gemini (depende de la 4; no toca motor ni plan)
- **Estimated Files**: ~30 (≈19 nuevos con tests, ≈11 modificados)

---

## Decisiones de diseño (propuestas en este plan; confirmar con Daniel antes de implementar)

1. **Primero un índice corto («outline»)**. La primera llamada solo devuelve `{ nombre, semanas, platos[] }` (nombre de la dieta, nº de semanas de rotación y los nombres de todos los platos cocinados). Es una salida pequeña (~10–30 s). Con ella el cliente sabe cuántos trozos de semana crear y qué platos no están en el catálogo, y **todos los demás trozos salen en paralelo** (comidas fijas + 1 por semana + recetas en lotes de 6). Los trozos de semana reciben la lista de nombres para usar exactamente los mismos. Alternativa descartada: cortar el texto por marcadores («Lunes», «2 semana»), que solo servía para el PDF de la POC.
2. **Llamadas por importación**: 1 índice + 1 fijas + N semanas + ⌈platos nuevos / 6⌉. Dieta de ejemplo (2 semanas, ~18 platos nuevos): 1+1+2+3 = 7; con reintentos ~10. Tope por trabajo: **16 llamadas**; tope por casa y día: **30**. Ritmo ≤ 5/min y ≤ 20/día de Gemini 3.8 Flash los impone la base de datos (RPC `claim_gemini_call`, atómica). Cuando la cuota diaria del modelo principal se agota, se usa el de reserva.
3. **Modelos por variable de entorno**: `GEMINI_MODEL` (por defecto `gemini-3.8-flash`, 5 RPM / 20 RPD) y `GEMINI_FALLBACK_MODEL` (por defecto `gemini-3.5-flash-lite`, 15 RPM / 500 RPD). Intento 1 y 2 de un trozo con el principal; desde el 3.º, o tras un timeout o un 429 de cuota diaria, con el de reserva. `thinkingLevel: low` solo con el principal (con Flash Lite la POC no mostró razonamiento y no está probado que acepte el parámetro).
4. **El documento no se guarda**: el texto extraído vive en memoria del cliente y viaja dentro del prompt de cada llamada. En base de datos solo quedan las respuestas de los trozos mientras dura el trabajo; el cliente **borra el trabajo** (y en cascada sus trozos) al terminar, y al empezar uno nuevo borra los de más de 1 día que se quedaran colgados. El registro de llamadas (`gemini_calls`) no lleva contenido, solo casa, trabajo, modelo y hora.
5. **La importación sigue en segundo plano dentro de la app** (decidido por Daniel el 11-11-2026). El conductor no vive en la pantalla «Importar dieta», sino en un proveedor de React (`AutoImportProvider`) montado en `AppLayout`, por encima de las rutas. Si el usuario se va a «Hoy», «Plan» o cualquier otra pantalla, la importación continúa. Encima del contenido de cualquier pantalla (salvo la propia de importar) aparece una **franja de estado**: «Importando la dieta · 3 de 7» con enlace «Ver»; al acabar, «La dieta está lista para revisar» con «Revisar»; si falla, un Aviso con el motivo y «Ver». La dieta unida se queda en el proveedor hasta que el usuario abre «Importar dieta», que entra sola en la revisión. Bloquear el móvil tampoco la rompe: las llamadas siguen en el servidor y el cliente continúa al volver. Límite: si se **recarga o se cierra la app** (o Android la mata), se pierde el estado en memoria (el texto del documento no se guarda en ningún sitio) y la importación se abandona; lo ya llamado se borra con la limpieza. Solo hay una importación a la vez por app; el botón de subir se desactiva mientras hay una en marcha. Cerrar sesión o cambiar de casa la cancela.
6. **PDF escaneado (sin texto)**: si pdf.js saca menos de 200 caracteres, la app dice «Este PDF no tiene texto (parece escaneado). Usa copiar y pegar con Gemini, que lee imágenes.» y no llama a la API. No se envía el PDF en base64 (la POC no lo probó y multiplicaría el tamaño de cada llamada).
7. **Validación por trozo en el cliente** con el mismo zod de la fase 4 (versión «trozo» que admite 0 comidas), y comprobaciones de alcance (el trozo de la semana k solo aporta bloques de la semana k; el de recetas, solo los platos pedidos y todos ellos). Si un trozo no valida, se repite **una vez** con su respuesta anterior y `fixRequestText(errores)`. Si vuelve a fallar, el trabajo falla con mensaje claro y el flujo manual queda disponible.
8. **Ajustes del esquema y del prompt de la fase 4** que salen de la POC (afectan también al flujo manual): `MAX_OPTIONS` 12 → 20 (la media mañana real trae 12 frutas + castañas), regla «no añadas días que no estén en el texto» y regla «si la dieta da una lista de frutas u opciones, cada una es una opción». Los `alimentos_nuevos` que repiten uno del catálogo se descartan al unir (Flash Lite los duplica a veces; `buildImportDraft` ya los ignora, pero se quitan antes para que no cuenten en límites ni en la revisión).
9. **Modo falso para E2E y desarrollo** (`GEMINI_FAKE=1` en los secretos de la función): devuelve respuestas fijas por tipo de trozo con el modelo `fake` (límites altos). Nunca se activa en producción.
10. **Permisos**: el trabajo de importación es dato compartido de la casa → `private.is_household_member` en SELECT/INSERT/DELETE de `diet_import_jobs` y SELECT/INSERT de `diet_import_chunks`. Los trozos solo los **actualiza la Edge Function** con la service role (tras comprobar con el JWT del usuario que el trozo es de su casa). `gemini_calls` y `claim_gemini_call` son solo de `service_role`.

---

## UX Design

### Before
```
┌──────────────────────────────────┐
│ ‹ Dietas                         │
│ Importar dieta                   │
│ Tarda unos minutos.              │
│ ┌──────────────────────────────┐ │
│ │ 1. Copia el prompt           │ │
│ │ Llévalo a Gemini o ChatGPT…  │ │
│ │ [ Copiar prompt ]            │ │
│ │ ▸ Ver el prompt              │ │
│ └──────────────────────────────┘ │
│ ┌──────────────────────────────┐ │
│ │ 2. Pega la respuesta         │ │
│ │ JSON de la dieta [........]  │ │
│ │ [ Revisar dieta ]            │ │
│ └──────────────────────────────┘ │
└──────────────────────────────────┘
```

### After
```
┌──────────────────────────────────┐        ┌──────────────────────────────────┐
│ ‹ Dietas                         │        │ ┌──────────────────────────────┐ │
│ Importar dieta                   │        │ │ Sube la dieta                │ │
│ Sube el PDF o el Word.           │        │ │ Leyendo la semana 2…         │ │
│ ┌──────────────────────────────┐ │        │ │ ████████████░░░░░░  4 de 7   │ │
│ │ Sube la dieta                │ │  ───►  │ │ Puedes ir a otra pantalla;   │ │
│ │ PDF o Word, hasta 10 MB. La  │ │        │ │ te avisamos al acabar.      │ │
│ │ app lo lee con Gemini y te   │ │        │ │ [ Cancelar ]                 │ │
│ │ deja revisarla.              │ │        │ └──────────────────────────────┘ │
│ │ [📄 Elegir PDF o Word ]      │ │        └──────────────────────────────────┘
│ │ El texto se envía a Gemini   │ │                     │ todo valida
│ │ (Google). Sin datos          │ │                     ▼
│ │ personales en el documento.  │ │        «Revisa la dieta» (ReviewStep de la fase 4)
│ └──────────────────────────────┘ │
│ Con copiar y pegar               │        Error: Aviso calabaza en la tarjeta
│ ┌ 1. Copia el prompt ┐ (igual)   │        «Gemini no responde ahora mismo. Vuelve a
│ ┌ 2. Pega la respuesta ┐ (igual) │        probar en unos minutos o usa copiar y pegar.»
└──────────────────────────────────┘        [ Volver a probar ]  + flujo manual debajo
```

Franja de estado en cualquier otra pantalla (encima del contenido, dentro de `AppLayout`):
```
┌──────────────────────────────────┐   ┌──────────────────────────────────┐   ┌──────────────────────────────────┐
│ ┌──────────────────────────────┐ │   │ ┌──────────────────────────────┐ │   │ ┌──────────────────────────────┐ │
│ │ ⟳ Importando la dieta  3 de 7│ │   │ │ ✓ La dieta está lista para   │ │   │ │ ⚠ No se ha podido importar   │ │
│ │ ███████░░░░░░░        [Ver]  │ │   │ │   revisar        [Revisar]   │ │   │ │   la dieta.          [Ver]   │ │
│ └──────────────────────────────┘ │   │ └──────────────────────────────┘ │   │ └──────────────────────────────┘ │
│ Viernes 31  (pantalla «Hoy»)     │   │ Viernes 31                       │   │ Viernes 31                       │
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Paso 1 de «Importar dieta» | Copiar prompt → Gemini → pegar | Botón «Elegir PDF o Word» (primario) | `<input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document">` oculto tras un `Button` |
| Progreso | — | Texto de fase + barra `role="progressbar"` con «n de N» tabular | Antes del índice: «Leyendo el documento…» sin número |
| Espera por ritmo | — | «Esperando turno de Gemini…» (no es un error) | Cuando la RPC devuelve `rate` |
| Fallo | Errores de zod a mano | Aviso con el motivo + «Volver a probar»; el flujo manual sigue debajo | Si se llegó a unir, el JSON queda en «Pega la respuesta» |
| Éxito | «Revisar dieta» | Va solo a «Revisa la dieta»; «Volver» lleva al paso 1 con el JSON unido en el textarea | Mismo `buildImportDraft` |
| Salir de la pantalla a mitad | — | La importación sigue; franja de estado en las demás pantallas con enlace a «Importar dieta» | Recargar o cerrar la app sí la abandona |
| Acaba fuera de la pantalla | — | Franja «La dieta está lista para revisar» + «Revisar» → entra directa en «Revisa la dieta» | La dieta unida espera en el proveedor |
| Subtítulo | «Tarda unos minutos.» | «Sube el PDF o el Word.» | |
| Flujo manual | Tarjetas 1 y 2 | Mismas tarjetas bajo el título de sección «Con copiar y pegar» | Sin cambios de comportamiento |

Franja de estado (`ImportStatusBar`): recipiente `Card` compacto (`rounded-card`, `shadow-recipiente`, relleno 12 px, margen inferior 12 px) con texto Body, cifra `tabular-nums`, `ProgressBar` mientras trabaja y un enlace con aspecto de botón `variant="outline"` (44 px) a `ROUTES.importDiet`. Estado «lista»: icono `CircleCheck` en `text-primary` (verde = acción, no aviso). Estado de error: patrón **Aviso** (calabaza, `TriangleAlert`, `role="alert"`). Progreso y «lista» con `role="status"` (se anuncia sin robar el foco). No hay botón de cerrar: desaparece al abrir «Importar dieta» con la dieta lista o tras ver el error allí.

Tokens y componentes (`DESIGN.md`): tarjetas `Card` (recipiente 20 px, sombra recipiente), botón primario único en la tarjeta de subida (`Button` por defecto, 44 px, icono Lucide `FileUp` 20 px trazo 1,9), botón secundario `variant="outline"` para «Cancelar» / «Volver a probar», título de sección `text-section` con 18 px encima, barra de progreso nueva `ProgressBar` (carril `bg-muted` + relleno `bg-primary`, `rounded-full`, alto 8 px, cifra `tabular-nums`), aviso de error con el patrón **Aviso** (`rounded-card bg-warning-soft p-3 text-body text-warning-foreground`, icono `TriangleAlert` 20 px, `role="alert"`), nota de privacidad en `text-label text-muted-foreground`. Sin colores sueltos; claro y oscuro por tokens. Voz: tuteo breve, los botones nombran la acción.

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 142-303 | Tokens, recipientes, botones, Aviso, reglas (obligatorio en UI) |
| P0 | `PRODUCT.md` | all | Voz y principios |
| P0 | `src/pages/diets/ImportDietPage.tsx` | all | Orquestador; `handleReview` (102-112) es el punto de entrada a la revisión |
| P0 | `src/pages/diets/import/PasteStep.tsx` | all | Tarjetas actuales del paso 1; se reordenan |
| P0 | `src/lib/dietSchema.ts` | 1-30, 100-232, 380-411 | `MAX_OPTIONS`, `dietFileSchema` y su `superRefine`, `fixRequestText`, `extractJson`, `parseDietText`, `formatIssue` |
| P0 | `src/lib/dietPrompt.ts` | all | `TEMPLATE`, `RULES`, `buildDietPrompt`; los prompts de trozo lo reutilizan |
| P0 | `supabase/migrations/20261102170000_meal_plan.sql` | 1-90 | Plantilla de tablas, FK compuestas, RLS, `revoke`/`grant`, comentarios |
| P0 | `supabase/tests/meal_plan_rls.test.sql` | 1-60 | Plantilla pgTAP (login, casas A/C, `lives_ok`/`throws_ok`) |
| P0 | Informe de la POC: `C:\Users\usuario\AppData\Local\Temp\claude\D--DANIEL-Apps-Gesti-n-Dieta-y-Stock\59988315-4e21-4f84-835c-3f0cebcf67a2\scratchpad\gemini-poc\INFORME.md` | all | Latencias, 503, esquema Gemini, fallos de calidad |
| P1 | `…\gemini-poc\bench.ts` y `…\gemini-poc\schema.mjs` | all | Llamada `generateContent` que funcionó, reintentos, esquema JSON a mano, instrucciones por trozo |
| P1 | `…\gemini-poc\extract-pdfjs.mjs` | all | Reconstrucción de líneas con pdf.js por coordenada Y |
| P1 | `src/lib/diets.ts` | 128-157 | Patrón de repositorio (`Result`, `failure`, `supabase.rpc`) |
| P1 | `src/lib/catalogErrors.ts` | all | Mapeo de errores a mensajes en español |
| P1 | `src/lib/result.ts` | all | `Result`, `failure`, `success` |
| P1 | `src/pages/diets/ImportDietPage.test.tsx` | 1-100 | Mocks con `vi.hoisted` + `vi.mock` de `@/lib/*` |
| P1 | `src/lib/dietImport.ts` | 151-190 | `buildImportDraft` ignora `alimentos_nuevos` ya existentes |
| P1 | `e2e/diets.spec.ts`, `e2e/helpers.ts` | 1-60 | Flujo E2E de importación (signUp, createHousehold, cargar catálogo) |
| P2 | `vitest.config.ts`, `vite.config.ts`, `playwright.config.ts` | all | `include` de tests, PWA, servidor E2E en 4173 |
| P2 | `src/test/fixtures/dieta-ejemplo.json` | all | Forma de una dieta válida |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| Salida estructurada | https://ai.google.dev/gemini-api/docs/structured-output | `generationConfig.responseMimeType: "application/json"` + `responseJsonSchema`; la POC lo usó con `generateContent` y funcionó |
| Límites | https://ai.google.dev/gemini-api/docs/rate-limits + AI Studio (visto por Daniel el 02-11-2026) | 3.8 Flash: 5 RPM / 20 RPD; 3.5 Flash Lite: 15 RPM / 500 RPD; RPD se reinicia a medianoche del Pacífico |
| Errores | https://ai.google.dev/gemini-api/docs/troubleshooting | 429 `RESOURCE_EXHAUSTED` (detalle `RetryInfo.retryDelay` «23s» y `QuotaFailure` con `quotaId` que contiene `PerDay` para la diaria), 503 `UNAVAILABLE` (saturación: reintentar ≥ 20 s), 500 |
| Términos | https://ai.google.dev/gemini-api/terms | Capa gratuita usa el contenido; aceptado por Daniel (uso personal, sin datos personales) |
| Edge Functions: límites | https://supabase.com/docs/guides/functions/limits | Plan gratuito: 150 s de reloj, también en tareas en segundo plano |
| Tareas en segundo plano | https://supabase.com/docs/guides/functions/background-tasks | `EdgeRuntime.waitUntil(promise)`; la respuesta sale ya y la promesa sigue |
| Secretos | https://supabase.com/docs/guides/functions/secrets | Local: `supabase/functions/.env`; nube: `supabase secrets set`; `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` vienen de serie |
| CORS | https://supabase.com/docs/guides/functions/cors | Responder `OPTIONS` y añadir cabeceras CORS en toda respuesta (el navegador llama desde otro origen) |
| pdf.js en Vite | https://github.com/mozilla/pdf.js (pdfjs-dist) | `GlobalWorkerOptions.workerSrc` con la URL del worker (`pdfjs-dist/build/pdf.worker.min.mjs?url`) |
| mammoth | https://github.com/mwilliamson/mammoth.js | `extractRawText({ arrayBuffer })` en navegador |

```
KEY_INSIGHT: una dieta entera tarda 3–7 min en 3.8 Flash; por trozos, Flash Lite tarda ~10 s y 3.6 Flash 35–70 s (POC).
APPLIES_TO: tamaño de trozo (1 semana; 6 recetas), timeout 110 s, cambio a reserva tras timeout.
GOTCHA: 3.8 Flash por trozo NO está medido; si un trozo de semana pasa de 100 s, poner GEMINI_MODEL=gemini-3.5-flash-lite (solo secreto, sin código).

KEY_INSIGHT: con todos los campos `required` y `null` explícitos la salida engorda (~20 k tokens).
APPLIES_TO: esquemas JSON de Gemini (Task 3): los campos que admiten null van fuera de `required`.
GOTCHA: `thinkingLevel: "minimal"` da 400 en 3.8 Flash; usar "low".

KEY_INSIGHT: Flash Lite duplica a veces alimentos del catálogo en `alimentos_nuevos` y puede inventar el fin de semana de la semana 2.
APPLIES_TO: unión de trozos (descartar duplicados) y reglas nuevas del prompt.
```

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/diets.ts:153-156 — funciones de repositorio async que devuelven Result, nombres en inglés, textos en español
export async function importDiet(householdId: string, payload: ImportPayload): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('import_diet', { hid: householdId, payload })
  return error ? failure(importErrorMessage(error)) : { data, error: null }
}
```
Archivos de lógica pura en `src/lib/dietXxx.ts` (camelCase), componentes en `src/pages/diets/import/PascalCase.tsx`, constantes en `UPPER_SNAKE`, comentarios breves en español explicando el porqué.

### ERROR_HANDLING
```ts
// SOURCE: src/lib/catalogErrors.ts:1-30 — claves cortas de la base → frase en español con qué pasa y qué hacer
const KNOWN_ERRORS: ReadonlyArray<readonly [string, string]> = [
  ['not_member', 'No perteneces a esta casa. Vuelve a entrar en la app.'],
  ...
]
export function catalogErrorMessage(error: ErrorLike, fallback = SAVE_FAILED): string {
  if (!error) return fallback
  const known = KNOWN_ERRORS.find(([key]) => error.code === key || error.message?.includes(key))
  return known ? known[1] : fallback
}
```
```tsx
// SOURCE: src/pages/diets/ImportDietPage.tsx:86-95 — fallo de carga: texto con role="alert" y color destructive
<p role="alert" className="text-body text-destructive">{LOAD_ERROR}</p>
```

### LOGGING_PATTERN
No hay logging en el cliente (los errores se muestran al usuario). En la Edge Function: `console.error('diet-import-chunk', { chunkId, status, reason })` solo en fallos, **sin** el prompt ni la respuesta (pueden traer la dieta) y nunca la clave.

### REPOSITORY_PATTERN
```ts
// SOURCE: src/lib/diets.ts:128-136
export async function fetchDiets(householdId: string): Promise<Result<DietSummary[]>> {
  const { data, error } = await supabase
    .from('diets')
    .select(DIET_COLUMNS)
    .eq('household_id', householdId)
    .order('starts_on', { ascending: false })

  if (error) return failure(error.message)
  return { data: (data as unknown as SummaryRow[]).map(toSummary), error: null }
}
```

### SQL_TABLE_RLS_PATTERN
```sql
-- SOURCE: supabase/migrations/20261102170000_meal_plan.sql:33-45, 59-90
create table public.cooking_batches (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  ...
  constraint cooking_batches_household_id_key unique (household_id, id),
  constraint cooking_batches_dish_fkey foreign key (household_id, dish_id)
    references public.dishes (household_id, id)
);
create index cooking_batches_dish_idx on public.cooking_batches (household_id, dish_id);
alter table public.cooking_batches enable row level security;
create policy "Miembros ven las tandas" on public.cooking_batches
  for select to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.cooking_batches from anon, authenticated;
grant select, delete on public.cooking_batches to authenticated;
```
RPC: `language plpgsql security definer set search_path = ''`, nombres calificados (`public.x`), errores con claves cortas (`raise exception 'not_found'`).

### SERVICE_PATTERN (orquestador que solo coordina)
```tsx
// SOURCE: src/pages/diets/ImportDietPage.tsx:102-112
function handleReview() {
  const result = parseDietText(text)
  if (!result.ok) {
    setParseErrors(result.errors)
    return
  }
  setParseErrors([])
  setError(null)
  setDraft(buildImportDraft(result.file, catalog, { today: todayISO(), hasPreviousDiet: diets.length > 0 }))
  setView({ kind: 'review' })
}
```

### TEST_STRUCTURE
```ts
// SOURCE: src/pages/diets/ImportDietPage.test.tsx:8-34
const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchFoods: vi.fn(), ... }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  fetchDiets: mocks.fetchDiets,
  importDiet: mocks.importDiet,
}))
```
```sql
-- SOURCE: supabase/tests/meal_plan_rls.test.sql:1-22 — begin; plan(n); usuarios en auth.users; pg_temp.login; casas A y C con create_household/join_household
create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
```

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261112130000_diet_import_jobs.sql` | CREATE | Tablas `diet_import_jobs`, `diet_import_chunks`, `gemini_calls`; RLS; RPC `claim_gemini_call` |
| `supabase/tests/diet_import_jobs.test.sql` | CREATE | pgTAP: RLS, aislamiento entre casas, límites de la RPC |
| `supabase/functions/diet-import-chunk/index.ts` | CREATE | Edge Function: auth, cuota, llamada a Gemini en segundo plano |
| `supabase/functions/_shared/gemini.ts` | CREATE | Lógica pura (sin Deno): validar petición, elegir modelo, cuerpo de la llamada, clasificar respuesta |
| `supabase/functions/_shared/gemini.test.ts` | CREATE | Vitest de lo anterior |
| `supabase/functions/_shared/dietJsonSchemas.ts` | CREATE | Esquemas JSON de Gemini por tipo de trozo |
| `supabase/functions/_shared/fakeAnswers.ts` | CREATE | Respuestas del modo falso (E2E) |
| `supabase/functions/.env.example` | CREATE | Variables de la función documentadas |
| `src/lib/documentText.ts` (+ `.test.ts`) | CREATE | Extraer texto de PDF/Word en el navegador, límites |
| `src/lib/dietChunks.ts` (+ `.test.ts`) | CREATE | Plan de trozos, prompts por trozo, validación por trozo, unión |
| `src/lib/dietImportJob.ts` (+ `.test.ts`) | CREATE | Repositorio: crear/borrar trabajo, crear/leer trozos, invocar la función; mensajes de error |
| `src/lib/dietImportRun.ts` (+ `.test.ts`) | CREATE | Decisión pura del siguiente paso (qué trozo lanzar, reintentar, fallar, unir) |
| `src/import/autoImportContext.ts` | CREATE | Contexto y tipos del estado de la importación (patrón de `src/auth/authContext.ts`) |
| `src/import/AutoImportProvider.tsx` (+ `.test.tsx`) | CREATE | Conductor del trabajo por encima de las rutas (sondeo cada 2 s), sobrevive a cambiar de pantalla |
| `src/import/useAutoImport.ts` | CREATE | Hook consumidor (patrón de `src/auth/useAuth.ts`) |
| `src/import/ImportStatusBar.tsx` (+ `.test.tsx`) | CREATE | Franja de estado en las demás pantallas |
| `src/layouts/AppLayout.tsx` (+ test) | UPDATE | Montar el proveedor y la franja |
| `src/pages/diets/import/UploadCard.tsx` (+ `.test.tsx`) | CREATE | Tarjeta «Sube la dieta» con progreso y errores |
| `src/components/ProgressBar.tsx` (+ `.test.tsx`) | CREATE | Barra de progreso accesible con tokens |
| `src/lib/dietSchema.ts` (+ test) | UPDATE | `MAX_OPTIONS` 20, esquema de trozo (0 comidas), `parseDietJson` |
| `src/lib/dietPrompt.ts` (+ test) | UPDATE | 2 reglas nuevas; exportar piezas para los prompts de trozo |
| `src/pages/diets/import/PasteStep.tsx` | UPDATE | Tarjeta de subida arriba, sección «Con copiar y pegar» |
| `src/pages/diets/ImportDietPage.tsx` (+ test) | UPDATE | Recibir la dieta unida y entrar en la revisión |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `vitest.config.ts` | UPDATE | Incluir `supabase/functions/_shared/**/*.test.ts` |
| `package.json` / `package-lock.json` | UPDATE | `pdfjs-dist`, `mammoth` |
| `vite.config.ts` | UPDATE (si hace falta) | Que el worker de pdf.js no rompa el precache del PWA |
| `e2e/fixtures/dieta-corta.pdf` | CREATE | PDF de texto pequeño para el E2E |
| `e2e/diets-upload.spec.ts` | CREATE | Subir PDF → progreso → revisión → guardar (modo falso) |
| `CLAUDE.md` | UPDATE | Comandos/avisos de la Edge Function y secretos |
| `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md` | UPDATE (solo la principal) | Fase 14 `in-progress` y enlace al plan |

## NOT Building

- Reanudar un trabajo tras **recargar o cerrar la app** (decisión 5). Salir de la pantalla sí se cubre.
- Notificaciones del sistema (Web Push) al terminar: llegan en la fase 10; aquí basta la franja de estado.
- Varias importaciones a la vez.
- OCR de PDF escaneados o envío del PDF en base64 a Gemini (decisión 6).
- Otros proveedores (Groq, Mistral, Ollama: descartados en la POC) o capa de pago.
- Streaming (`streamGenerateContent`): cada trozo cabe en < 110 s.
- Realtime de Supabase: basta con sondear cada 2 s.
- Guardar el documento o su texto en Storage o en la base.
- Cambios en la pantalla de revisión, en el motor, en el plan o en `import_diet`.
- Despliegue en la nube (`supabase functions deploy` y `supabase secrets set`): lo hace Daniel tras la PR (se deja anotado en el informe y en `CLAUDE.md`).
- Pantalla de uso/cuota o ajustes de modelo en la app.

---

## Step-by-Step Tasks

### Task 1: Migración `supabase/migrations/20261112130000_diet_import_jobs.sql`
- **ACTION**: crear las tres tablas, RLS, permisos y la RPC.
- **IMPLEMENT**:
```sql
-- Fase 14: importación directa con Gemini. Un trabajo por importación; cada trozo es una llamada a la
-- Edge Function diet-import-chunk, que guarda aquí la respuesta. El cliente borra el trabajo al terminar:
-- no se guarda el documento. Regla de permisos: dato compartido de la casa → cualquier miembro.

create table public.diet_import_jobs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint diet_import_jobs_household_id_key unique (household_id, id)
);
create index diet_import_jobs_household_idx on public.diet_import_jobs (household_id, created_at);

-- kind: outline (índice), fixed (comidas fijas), week (una semana de rotación), dishes (un lote de recetas).
create table public.diet_import_chunks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  job_id uuid not null,
  kind text not null check (kind in ('outline', 'fixed', 'week', 'dishes')),
  week smallint check (week between 1 and 4),
  position smallint not null default 0,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempts smallint not null default 0 check (attempts between 0 and 10),
  model text,
  answer text check (char_length(answer) <= 200000),
  error text check (char_length(error) <= 200),
  retry_after timestamptz,
  updated_at timestamptz not null default now(),
  constraint diet_import_chunks_week_kind check ((kind = 'week') = (week is not null)),
  constraint diet_import_chunks_job_fkey foreign key (household_id, job_id)
    references public.diet_import_jobs (household_id, id) on delete cascade
);
create index diet_import_chunks_job_idx on public.diet_import_chunks (household_id, job_id);

-- Registro de llamadas a Gemini para el ritmo y las cuotas (sin contenido). Solo service_role.
create table public.gemini_calls (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  job_id uuid not null,   -- sin FK: el trabajo se borra al terminar y la llamada sigue contando
  chunk_id uuid not null,
  model text not null check (char_length(model) between 1 and 60),
  called_at timestamptz not null default now()
);
create index gemini_calls_model_idx on public.gemini_calls (model, called_at);
create index gemini_calls_household_idx on public.gemini_calls (household_id, called_at);
create index gemini_calls_job_idx on public.gemini_calls (job_id);

alter table public.diet_import_jobs enable row level security;
alter table public.diet_import_chunks enable row level security;
alter table public.gemini_calls enable row level security;

create policy "Miembros ven sus importaciones" on public.diet_import_jobs
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean importaciones" on public.diet_import_jobs
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros borran importaciones" on public.diet_import_jobs
  for delete to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros ven los trozos" on public.diet_import_chunks
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros crean trozos" on public.diet_import_chunks
  for insert to authenticated with check ((select private.is_household_member(household_id)));

revoke all on public.diet_import_jobs from anon, authenticated;
revoke all on public.diet_import_chunks from anon, authenticated;
revoke all on public.gemini_calls from anon, authenticated;
grant select, insert, delete on public.diet_import_jobs to authenticated;
-- Los trozos los actualiza solo la Edge Function (service_role) con la respuesta de Gemini.
grant select, insert on public.diet_import_chunks to authenticated;
-- Al insertar, el cliente solo fija el trozo; estado, intentos y respuesta son de la función.
-- (Un check de columna: status = 'queued', attempts = 0, answer/model/error/retry_after null.)
```
  Añadir a `diet_import_chunks` un `check` o una política de INSERT que obligue a `status = 'queued' and attempts = 0 and answer is null and model is null and error is null and retry_after is null` (más simple: incluirlo en el `with check` de «Miembros crean trozos»).
  RPC:
```sql
-- Reserva una llamada a Gemini si caben: casa (por día), trabajo (total), modelo (por día y por minuto).
-- El día es el del Pacífico, que es cuando Google reinicia el cupo diario. Atómica por modelo.
-- Devuelve {ok:true} o {ok:false, reason: household_daily|job_budget|daily|rate, wait_s?}.
create function public.claim_gemini_call(
  p_chunk uuid, p_model text, p_rpm int, p_rpd int, p_job_max int, p_household_daily int
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid;
  v_job uuid;
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'America/Los_Angeles')) at time zone 'America/Los_Angeles';
  v_oldest timestamptz;
begin
  select household_id, job_id into v_household, v_job from public.diet_import_chunks where id = p_chunk;
  if not found then raise exception 'not_found'; end if;
  perform pg_advisory_xact_lock(hashtext('gemini_calls:' || p_model));

  if (select count(*) from public.gemini_calls where household_id = v_household and called_at >= v_day_start) >= p_household_daily then
    return jsonb_build_object('ok', false, 'reason', 'household_daily');
  end if;
  if (select count(*) from public.gemini_calls where job_id = v_job) >= p_job_max then
    return jsonb_build_object('ok', false, 'reason', 'job_budget');
  end if;
  if (select count(*) from public.gemini_calls where model = p_model and called_at >= v_day_start) >= p_rpd then
    return jsonb_build_object('ok', false, 'reason', 'daily');
  end if;
  select min(called_at) into v_oldest from (
    select called_at from public.gemini_calls
    where model = p_model and called_at > now() - interval '60 seconds'
    order by called_at desc limit p_rpm
  ) recent having count(*) >= p_rpm;
  if v_oldest is not null then
    return jsonb_build_object('ok', false, 'reason', 'rate',
      'wait_s', greatest(1, ceil(extract(epoch from (v_oldest + interval '60 seconds' - now())))::int));
  end if;

  insert into public.gemini_calls (household_id, job_id, chunk_id, model) values (v_household, v_job, p_chunk, p_model);
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.claim_gemini_call(uuid, text, int, int, int, int) from public, anon, authenticated;
grant execute on function public.claim_gemini_call(uuid, text, int, int, int, int) to service_role;
```
- **MIRROR**: SQL_TABLE_RLS_PATTERN.
- **GOTCHA**: timestamp posterior a `20261102170000` (último). Sin FK directa desde `diet_import_chunks` a `households` además de la compuesta: ojo con PGRST201 en embeds de `households` (ver comentario de `plan_away` en `20261102170000_meal_plan.sql:20-23`); aquí no hay tabla puente entre `households` y `household_members`, así que la FK directa vale, pero comprobar que `fetchMyMembership` sigue funcionando (E2E de auth). `on delete cascade` en la FK compuesta de trozos → trabajo es correcto (borrar el trabajo borra sus trozos); la del hogar también. `now()` es la hora de inicio de la transacción: suficiente.
- **VALIDATE**: `npm run db:reset` sin errores; `npm run db:types` y `npm run typecheck`.

### Task 2: pgTAP `supabase/tests/diet_import_jobs.test.sql`
- **ACTION**: tests de RLS y de la RPC.
- **IMPLEMENT** (mismo arranque que `meal_plan_rls.test.sql`: usuarios 1111/2222/3333, casas A y C):
  1. RLS activado en las tres tablas.
  2. Un miembro de A (no admin, 2222) crea un trabajo y un trozo `outline` en `queued`; lo ve; lo borra (cascada borra el trozo).
  3. Intruso (3333) no ve el trabajo ni el trozo de A (0 filas) y no puede insertar trozos con `household_id` de A (`throws_ok` 42501) ni un trozo de su casa apuntando al trabajo de A (FK compuesta → `throws_ok` 23503).
  4. Un miembro no puede insertar un trozo con `status = 'done'` o `answer` relleno (42501) ni actualizar un trozo (`update … ` afecta 0 filas o 42501: comprobar que no hay grant de UPDATE → `throws_ok` 42501).
  5. `authenticated` no puede ejecutar `claim_gemini_call` (`throws_ok` 42501) ni leer `gemini_calls` (42501).
  6. Como `service_role` (`set local role service_role`; resetear claims): con `p_rpm=2` dos llamadas → `ok:true`, la tercera → `reason = 'rate'` y `wait_s` entre 1 y 60; con `p_rpd=2` y llamadas antiguas insertadas a mano con `called_at = now() - interval '2 minutes'` → `daily`; `p_job_max=3` → `job_budget`; `p_household_daily=…` → `household_daily`; trozo inexistente → `throws_ok … 'not_found'`; cada `ok:true` inserta exactamente una fila.
- **MIRROR**: TEST_STRUCTURE (SQL).
- **GOTCHA**: `plan(n)` exacto. Para probar «día» sin depender de la hora real basta con contar: insertar filas con `called_at = now() - interval '2 minutes'` (mismo día del Pacífico salvo justo a medianoche; asumible).
- **VALIDATE**: `npm run db:test` todo verde.

### Task 3: Lógica compartida de la función `supabase/functions/_shared/`
- **ACTION**: crear `dietJsonSchemas.ts`, `gemini.ts`, `fakeAnswers.ts` sin dependencias de Deno (solo TS estándar) y `gemini.test.ts` (Vitest).
- **IMPLEMENT**:
  - `dietJsonSchemas.ts`: esquemas JSON escritos a mano a partir de `…\gemini-poc\schema.mjs`, pero **los campos que admiten null fuera de `required`** y con `racion_min_g`/`racion_max_g` en el ingrediente. Exporta `CHUNK_KINDS = ['outline','fixed','week','dishes'] as const`, `type ChunkKind` y `JSON_SCHEMAS: Record<ChunkKind, object>`:
    - `outline`: `{ nombre: string|null, semanas: integer 1–4, platos: string[] }`, required `['semanas','platos']`.
    - `fixed` y `week`: `{ comidas: slot[], alimentos_nuevos: newFood[], unidades_nuevas: newUnit[] }`, required `['comidas']`.
    - `dishes`: `{ platos_nuevos: newDish[], alimentos_nuevos, unidades_nuevas }`, required `['platos_nuevos']`.
    - `slot` required `['comida','opciones']` (`semana`, `dia`, `libre` opcionales; `dia` como `anyOf [enum, null]`); `element` sin required (plato **o** alimento); `ingredient` required `['alimento','papel']`; `newDish` required `['nombre','ingredientes']`; `newFood` y `newUnit` como en la POC.
  - `gemini.ts`:
    - Constantes: `MAX_PROMPT_CHARS = 80_000`, `GEMINI_TIMEOUT_MS = 110_000`, `MAX_ATTEMPTS = 4`, `STALE_RUNNING_MS = 140_000`, `BUSY_RETRY_S = 20`, `RATE_RETRY_S = 60`, `DEFAULTS = { model: 'gemini-3.8-flash', fallback: 'gemini-3.5-flash-lite', rpm: 5, rpd: 20, fallbackRpm: 15, fallbackRpd: 500, jobMax: 16, householdDaily: 30 }`, `FAKE_MODEL = 'fake'`.
    - `parseChunkRequest(body: unknown): { ok: true; chunkId: string; prompt: string } | { ok: false; error: 'bad_request' }` (uuid con regex, prompt string 1..MAX_PROMPT_CHARS).
    - `canRun(chunk: { status; attempts; updated_at }, now: Date): 'ok' | 'already_running' | 'too_many_attempts' | 'finished'` (`running` reciente → `already_running`; `running` con `updated_at` > 140 s → ok; `attempts >= MAX_ATTEMPTS` → too_many; `done`/`failed` → ok también, porque el reintento de corrección vuelve a lanzar un trozo `done`).
    - `pickModels(chunk: { attempts; error }, env): string[]` → orden de preferencia: `[principal, reserva]`, o solo `[reserva]` si `attempts >= 2` o `error` ∈ `timeout|daily`.
    - `buildGeminiBody(prompt, schema, { thinking: boolean })` → `{ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0.2, ...(thinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) } }`.
    - `classifyGemini(status: number, json: unknown): { kind: 'ok'; text: string } | { kind: 'retry'; error: 'busy'|'rate'|'daily'|'timeout'; retryAfterS: number } | { kind: 'fail'; error: 'bad_request'|'empty'|'blocked' }`:
      200 con `candidates[0].content.parts[].text` no vacío y `finishReason` distinto de `MAX_TOKENS`/`SAFETY` → ok; 200 vacío → `empty`; `SAFETY` → `blocked`; `MAX_TOKENS` → `retry busy` (el siguiente intento irá a otro modelo si toca); 429 → si algún `details[].violations[].quotaId` contiene `PerDay` → `daily` (retry 0 s), si no `rate` con `retryDelay` (`"23s"` → 23) o `RATE_RETRY_S`; 500/503/504 → `busy` 20 s; resto 4xx → `bad_request`.
    - `answerForFake(kind, week)` reexporta de `fakeAnswers.ts`.
  - `fakeAnswers.ts`: respuestas JSON (como texto) por tipo, con nombres del catálogo inicial (`20261101130100_starter_catalog.sql`: «Pan integral», «Tomate», «Lentejas», «Zanahoria», «Cebolla», «Aceite de oliva virgen extra»):
    - outline: `{"nombre":"Dieta de prueba","semanas":1,"platos":["Lentejas estofadas de prueba"]}`
    - fixed: un desayuno «todos los días» con «Tostada con tomate»: Pan integral 1 `tostada` (comprobar que la unidad existe en el catálogo inicial; si no, `cantidad`/`unidad` null) + Tomate a gusto.
    - week (semana 1): almuerzo lunes con el plato «Lentejas estofadas de prueba»; cena lunes `libre: true`.
    - dishes: receta de «Lentejas estofadas de prueba» (Lentejas `hidrato_principal` 60–90 g, Zanahoria periférico 50 g ración, Cebolla periférico 1 ud tanda — o en gramos si «ud» no existe —, Aceite básico `cuenta_kcal`, 3 pasos).
  - `gemini.test.ts`: casos de `parseChunkRequest`, `canRun`, `pickModels`, `buildGeminiBody` (con y sin thinking) y `classifyGemini` (200 ok, 200 vacío, MAX_TOKENS, SAFETY, 429 con RetryInfo, 429 PerDay, 503, 400).
- **MIRROR**: estilo de `src/lib/*.ts` (funciones puras, constantes con nombre, comentarios en español).
- **IMPORTS**: entre archivos de `_shared` con extensión `.ts` explícita (Deno la exige; Vite la acepta con `allowImportingTsExtensions`).
- **GOTCHA**: nada de `Deno.*`, `jsr:` ni `npm:` en `_shared`: lo importa Vitest. Estos archivos no los comprueba `tsc -b` (fuera de `src`); el test sí los ejecuta.
- **VALIDATE**: `npx vitest run supabase/functions/_shared` en verde (tras Task 4.1).

### Task 4: Edge Function `supabase/functions/diet-import-chunk/index.ts` y configuración
- **ACTION**: crear la función, el `.env.example` y ajustar `vitest.config.ts`.
- **IMPLEMENT**:
  1. `vitest.config.ts`: `include: ['src/**/*.test.{ts,tsx}', 'supabase/functions/_shared/**/*.test.ts']` (cobertura sigue solo en `src`).
  2. `supabase/functions/.env.example`:
```
# Copia a supabase/functions/.env (no se commitea). En la nube: npx supabase secrets set --env-file ...
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.8-flash
GEMINI_FALLBACK_MODEL=gemini-3.5-flash-lite
# 1 = respuestas fijas sin llamar a Gemini (E2E y desarrollo). Nunca en producción.
GEMINI_FAKE=0
```
  3. `index.ts` (Deno):
```ts
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { JSON_SCHEMAS, type ChunkKind } from '../_shared/dietJsonSchemas.ts'
import { ... } from '../_shared/gemini.ts'

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void }

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
```
     Flujo de `Deno.serve`:
     - `OPTIONS` → 204 con CORS. Otro método ≠ POST → 405.
     - Configuración: si `GEMINI_FAKE !== '1'` y falta `GEMINI_API_KEY` → `503 { error: 'not_configured' }`.
     - `parseChunkRequest(await req.json().catch(() => null))` → 400 `bad_request`.
     - Cliente de usuario: `createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })`; `select id, household_id, job_id, kind, week, status, attempts, error, updated_at from diet_import_chunks where id = chunkId` con `.maybeSingle()` (RLS decide) → sin fila: `404 not_found`.
     - `canRun` → 409 con el motivo si no es `ok`.
     - Cliente admin (`SUPABASE_SERVICE_ROLE_KEY`). Para cada modelo de `pickModels` (en modo falso, solo `FAKE_MODEL` con límites 1000/100000): `rpc('claim_gemini_call', { p_chunk, p_model, p_rpm, p_rpd, p_job_max, p_household_daily })`. `ok` → usar ese modelo. `daily` → probar el siguiente. `rate` → actualizar trozo `{ status: 'queued', retry_after: now + wait_s, error: 'rate', updated_at }` y `429 { error: 'rate', retryAfter: wait_s }`. `household_daily`/`job_budget` (o `daily` en todos) → trozo `{ status: 'failed', error: reason }` y `429 { error: reason }`.
     - Marcar `{ status: 'running', attempts: attempts + 1, model, error: null, answer: null, retry_after: null, updated_at: now }` con `.eq('status', chunk.status)` para no pisar a otra ejecución (si no actualiza ninguna fila → 409 `already_running`).
     - `EdgeRuntime.waitUntil(runChunk(admin, chunk, model, prompt))` y `202 { status: 'running' }`.
     - `runChunk`: en modo falso, guardar `answerForFake(kind, week)` como `done` tras ~1 s. Si no: `fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify(buildGeminiBody(prompt, JSON_SCHEMAS[kind], { thinking: model === primary })), signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS) })`; `AbortError`/`TimeoutError` → retry `timeout` 0 s; error de red → retry `busy` 20 s. Según `classifyGemini`: ok → `{ status: 'done', answer: text, error: null }`; retry → `{ status: attempts + 1 >= MAX_ATTEMPTS ? 'failed' : 'queued', error, retry_after: now + retryAfterS }`; fail → `{ status: 'failed', error }`. Siempre `updated_at: now`. Todo dentro de `try/catch` que deja el trozo en `failed` con `error: 'internal'` y `console.error` sin contenido.
- **MIRROR**: LOGGING_PATTERN; `Result`-like con claves cortas.
- **GOTCHA**:
  - La clave nunca se devuelve ni se registra. El prompt y la respuesta no se registran.
  - `verify_jwt` queda por defecto (true): el gateway exige sesión. No añadir `[functions]` a `config.toml` salvo que haga falta.
  - Secretos locales: crear `supabase/functions/.env` con `GEMINI_FAKE=1` para el E2E (y la clave real de `C:\Users\usuario\.secrets\gemini.env` solo para la prueba manual). Comprobar que `supabase start` los carga: `curl -X POST http://127.0.0.1:56321/functions/v1/diet-import-chunk -H "Authorization: Bearer <anon>" -d '{}'` debe dar 400/401, no `not_configured`. Si `supabase start` no carga `supabase/functions/.env`, usar `[edge_runtime.secrets]` en `config.toml` con `GEMINI_FAKE = "env(GEMINI_FAKE)"` etc., o `npx supabase functions serve --env-file supabase/functions/.env` y documentarlo en `CLAUDE.md`.
  - Tras crear la carpeta de funciones con Supabase ya arrancado puede hacer falta `npm run db:stop && npm run db:start` (o `supabase-stack.ps1 stop/start`, ver reglas globales) para que el edge runtime vea la función.
  - En local, `SUPABASE_URL` dentro de la función apunta a `http://kong:8000`: no construir URLs del cliente con ella.
- **VALIDATE**: `curl` de arriba; en modo falso, una llamada con JWT de `dani@demo.test` y un trozo creado a mano deja el trozo en `done`.

### Task 5: Esquema y prompt de la fase 4
- **ACTION**: actualizar `src/lib/dietSchema.ts` y `src/lib/dietPrompt.ts` (+ tests).
- **IMPLEMENT**:
  - `dietSchema.ts`: `MAX_OPTIONS = 20`. Convertir `dietFileSchema` en una fábrica interna `buildDietFileSchema(minSlots: number)` (mismo objeto y mismo `superRefine`, `comidas: z.array(slot).min(minSlots).max(MAX_SLOTS)`) y exportar `dietFileSchema = buildDietFileSchema(1)` y `dietChunkSchema = buildDietFileSchema(0)`. Extraer de `parseDietText` una `parseDietJson(json: unknown, schema = dietFileSchema): ParseResult` que hace el `safeParse` y el `formatIssue`; `parseDietText` la usa tras `JSON.parse`.
  - `dietPrompt.ts`: añadir a `RULES` (antes de la última):
    - `'Si la dieta da una lista de frutas, de opciones o de alternativas para una comida («fruta de temporada: manzana, pera, kiwi…»), cada una es una opción del bloque (hasta 20).'`
    - `'No añadas días que no estén en la dieta: si la semana 2 solo trae de lunes a viernes, no pongas sábado ni domingo en la semana 2.'`
    Exportar `catalogLines(catalog): { foods: string; dishes: string }` (los dos bloques finales) para reutilizarlos en el prompt del índice.
  - Tests: `dietSchema.test.ts` (13 opciones válidas, 21 no; `dietChunkSchema` admite `comidas: []`; `parseDietJson` devuelve los mismos mensajes); `dietPrompt.test.ts` (las reglas nuevas están; el contador `toBeGreaterThanOrEqual(19)` sigue valiendo).
- **MIRROR**: el estilo actual del archivo.
- **GOTCHA**: en zod 4, `.extend()` sobre un objeto con `superRefine` lanza error: por eso la fábrica, no `extend`. No cambiar textos de errores existentes (los tests y el E2E los usan).
- **VALIDATE**: `npx vitest run src/lib/dietSchema.test.ts src/lib/dietPrompt.test.ts`.

### Task 6: Extraer texto `src/lib/documentText.ts` (+ test)
- **ACTION**: `npm install pdfjs-dist mammoth` (versiones actuales; la POC usó `pdfjs-dist@^6.5.438` y `mammoth@^1.13.0`) y escribir el extractor.
- **IMPLEMENT**:
```ts
export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const MAX_PDF_PAGES = 20
export const MIN_TEXT_CHARS = 200
export const MAX_TEXT_CHARS = 60_000
// Mensajes: TOO_BIG 'El archivo pasa de 10 MB. …', WRONG_TYPE 'Sube un PDF o un Word (.docx).',
// TOO_MANY_PAGES 'El PDF tiene más de 20 páginas. …', SCANNED 'Este PDF no tiene texto (parece escaneado). Usa copiar y pegar con Gemini, que lee imágenes.',
// EMPTY_WORD 'El Word está vacío.', TOO_LONG 'El documento es demasiado largo para importarlo de una vez.', READ_FAILED 'No hemos podido leer el archivo. Prueba a guardarlo otra vez como PDF.'
export async function extractDocumentText(file: File): Promise<Result<string>>
```
  - Tipo por extensión o MIME (`.pdf` / `.docx`; `.doc` antiguo → WRONG_TYPE).
  - PDF: `const pdfjs = await import('pdfjs-dist')`; `const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')`; `pdfjs.GlobalWorkerOptions.workerSrc = workerUrl`; `getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise`; páginas > 20 → error; por página `getTextContent()` y reconstrucción de líneas por coordenada Y (copiar la lógica de `extract-pdfjs.mjs`: salto de línea cuando `|y − lastY| > 2` o `hasEOL`), páginas separadas por línea en blanco. Función pura exportada `linesFromTextItems(items)` para testearla sin pdf.js.
  - Word: `const mammoth = await import('mammoth')`; `extractRawText({ arrayBuffer })` → `value`.
  - Normalizar (`\r\n` → `\n`, colapsar 3+ saltos), comprobar MIN/MAX.
  - Cualquier excepción → READ_FAILED (sin `console`).
- **TESTS** (`documentText.test.ts`): `vi.mock('pdfjs-dist', …)`, `vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'worker.js' }))`, `vi.mock('mammoth', …)`; casos: tamaño > 10 MB, tipo no admitido, PDF con texto, PDF escaneado (texto vacío), > 20 páginas, docx, excepción → READ_FAILED, `linesFromTextItems` agrupa por Y.
- **GOTCHA**:
  - Importación dinámica: pdf.js y mammoth no entran en el bundle inicial.
  - Si `import('mammoth')` falla en el build del navegador (Buffer/stream), usar `import('mammoth/mammoth.browser.js')` y declarar el módulo en `src/vite-env.d.ts`. Si `mammoth` no trae tipos, declarar `extractRawText` mínimo ahí mismo.
  - PWA: el worker de pdf.js (~1 MB) puede pasar del límite de precache de Workbox (2 MiB por archivo) o hinchar el precache. Si el build avisa, añadir en `VitePWA({ workbox: { globIgnores: ['**/pdf.worker*'] } })` (la app no tiene modo offline).
  - `File.arrayBuffer` existe en happy-dom; si no, crear el `File` con `new File([bytes], 'dieta.pdf', { type: 'application/pdf' })`.
- **VALIDATE**: test verde; `npm run build` sin errores ni avisos nuevos de precache.

### Task 7: Trozos `src/lib/dietChunks.ts` (+ test)
- **ACTION**: lógica pura de trozos: plan, prompts, validación y unión.
- **IMPLEMENT**:
```ts
export type ChunkKind = 'outline' | 'fixed' | 'week' | 'dishes'
export type ChunkSpec = { kind: ChunkKind; week: RotationWeek | null; position: number; dishes: string[] }
export type Outline = { nombre: string | null; semanas: RotationWeek; platos: string[] }
export const DISHES_PER_CHUNK = 6
export const MAX_OUTLINE_DISHES = 60

export const outlineSchema // zod: nombre string trim max 80 nullish → null, semanas int 1–4 (RotationWeek), platos array de text(80) max 60 (sin duplicados por normalizeSearch: se quitan, no fallan)
export function parseOutline(answer: string): { ok: true; outline: Outline } | { ok: false; errors: string[] }

// Tras el índice: fijas + una por semana + lotes de recetas de los platos que no están en el catálogo.
export function planChunks(outline: Outline, catalog: Catalog): ChunkSpec[]

export function outlinePrompt(text: string, catalog: Catalog): string
export function chunkPrompt(spec: ChunkSpec, outline: Outline, text: string, catalog: Catalog): string
export function fixPrompt(prompt: string, answer: string, errors: string[]): string // prompt + '\n\nTu respuesta anterior:\n' + answer + '\n\n' + fixRequestText(errors)

export type ChunkPart = Pick<DietFile, 'comidas' | 'platos_nuevos' | 'alimentos_nuevos' | 'unidades_nuevas'>
export function parseChunkAnswer(spec: ChunkSpec, outline: Outline, answer: string):
  { ok: true; part: ChunkPart } | { ok: false; errors: string[] }

export function mergeChunks(outline: Outline, parts: ChunkPart[], catalog: Catalog): DietFile
```
  - `outlinePrompt`: corto, sin `TEMPLATE`: «Te paso el texto de la dieta de mi nutricionista. Devuelve un JSON con: `nombre` (el título de la dieta o null), `semanas` (número de semanas distintas de almuerzos y cenas, de 1 a 4; si la semana 2 solo trae de lunes a viernes, siguen siendo 2) y `platos`: los nombres de todos los platos cocinados de la dieta, uno por plato y sin repetir; cada alternativa «o …» es un plato distinto. Si un plato coincide con uno de la lista de platos que ya tengo, usa exactamente ese nombre.» + `catalogLines(catalog).dishes` + `'DIETA (texto extraído del documento):\n\n' + text`.
  - `chunkPrompt`: `buildDietPrompt(catalog)` + instrucción del trozo + texto. Instrucciones (adaptadas de `bench.ts`, que funcionaron):
    - fixed: «PARTE: comidas fijas. Devuelve solo las comidas que tienen las mismas opciones todos los días (normalmente desayuno, media mañana y merienda), con `semana` y `dia` a null, una opción por cada alternativa. Si una opción lleva un plato, usa exactamente uno de estos nombres: …».
    - week k: «PARTE: semana k de N. Devuelve solo las comidas que cambian según el día (almuerzos y cenas) de la semana k: un bloque por comida y día que aparezca en el texto, con `semana`: k. No añadas días que no estén en el texto. Para el plato de cada opción usa exactamente uno de estos nombres: …».
    - dishes: «PARTE: recetas. Devuelve solo `platos_nuevos` con la receta de EXACTAMENTE estos platos, uno por nombre y con ese nombre exacto: … Usa `alimentos_nuevos` y `unidades_nuevas` solo para alimentos que no estén en la lista.»
    - Todos acaban con `'DIETA (texto extraído del documento):\n\n' + text`.
  - `parseChunkAnswer`: `JSON.parse(extractJson(answer))` (error → BROKEN de `dietSchema`); envolver en `{ version: DIET_FILE_VERSION, nombre: null, semanas: outline.semanas, comidas: [], platos_nuevos: [], alimentos_nuevos: [], unidades_nuevas: [], ...json }` y `parseDietJson(wrapped, dietChunkSchema)`. Alcance: fixed → quedarse con `semana === null`; week → con `semana === spec.week`, y si no queda ninguno: error `Falta la semana ${k}: no ha devuelto ninguna comida.`; dishes → quedarse con los platos pedidos (por `normalizeSearch`) y, si falta alguno, error `Falta la receta de «X».` por cada uno; en fixed/week, vaciar `platos_nuevos`; en dishes, vaciar `comidas`.
  - `planChunks`: `fixed` (position 0), `week` 1..semanas, y los platos del índice que no están en `catalog.dishes` (por `normalizeSearch`) en lotes de `DISHES_PER_CHUNK`; sin platos nuevos, ningún lote.
  - `mergeChunks`: `comidas` concatenadas en el orden de los trozos; `platos_nuevos` sin repetir por nombre normalizado; `alimentos_nuevos` sin repetir y **sin los que ya están en el catálogo**; `unidades_nuevas` sin repetir por (alimento, nombre) normalizados; `nombre` del índice; `semanas` del índice; `version` 1. El resultado se valida después con `parseDietJson(merged)` (lo hace el conductor).
- **TESTS**: `planChunks` (2 semanas, 13 platos nuevos → 1 fixed + 2 week + 3 dishes; platos del catálogo excluidos; sin platos nuevos), prompts (contienen la instrucción, los nombres, el texto y el catálogo), `parseChunkAnswer` (cada tipo: válido, JSON roto, fuera de alcance filtrado, semana vacía, receta que falta), `mergeChunks` (duplicados fuera; un alimento del catálogo en `alimentos_nuevos` se quita), y un test de integración que une las respuestas de `supabase/functions/_shared/fakeAnswers.ts` y pasa `dietFileSchema` (asegura que el E2E llega a la revisión).
- **MIRROR**: `dietImport.ts` (`normalizeSearch`, funciones puras), `dietPrompt.ts`.
- **IMPORTS**: `@/lib/dietSchema` (`dietChunkSchema`, `parseDietJson`, `extractJson`, `fixRequestText`, `DIET_FILE_VERSION`, `type DietFile`), `@/lib/dietPrompt` (`buildDietPrompt`, `catalogLines`), `@/lib/dietImport` (`type Catalog`), `@/lib/text` (`normalizeSearch`), `@/lib/dietLabels` (`type RotationWeek`, `isRotationWeek`).
- **VALIDATE**: `npx vitest run src/lib/dietChunks.test.ts`.

### Task 8: Repositorio `src/lib/dietImportJob.ts` (+ test)
- **ACTION**: acceso a datos y a la función.
- **IMPLEMENT**:
```ts
export type ChunkRow = { id: string; kind: ChunkKind; week: RotationWeek | null; position: number;
  status: 'queued' | 'running' | 'done' | 'failed'; attempts: number; answer: string | null;
  error: string | null; retryAfter: string | null }
export type RunOutcome = { kind: 'started' } | { kind: 'wait'; seconds: number } | { kind: 'busy' } | { kind: 'error'; message: string }

const STALE_JOB_HOURS = 24
export async function startImportJob(householdId: string): Promise<Result<string>>  // borra los trabajos de la casa con created_at < now − 24 h y crea uno
export async function addChunks(householdId: string, jobId: string, specs: ChunkSpec[]): Promise<Result<ChunkRow[]>>
export async function fetchChunks(jobId: string): Promise<Result<ChunkRow[]>>
export async function runChunk(chunkId: string, prompt: string): Promise<RunOutcome> // supabase.functions.invoke('diet-import-chunk', { body: { chunkId, prompt } })
export async function deleteImportJob(jobId: string): Promise<void>  // sin error visible: es limpieza
export function importFailureMessage(reason: string): string
```
  - `runChunk`: `202` → started; `FunctionsHttpError` → leer `await error.context.json()` (try/catch): `429 rate` → wait(retryAfter); `409 already_running` → busy; `not_configured` → NOT_CONFIGURED; `household_daily`/`job_budget`/`daily` → mensaje de cuota; otros/red (`FunctionsFetchError`, `FunctionsRelayError`) → GEMINI_DOWN.
  - `importFailureMessage` (claves → textos, tuteo):
    - `not_configured`: «La importación con Gemini no está activada en este servidor. Usa copiar y pegar.»
    - `household_daily` / `daily` / `job_budget`: «Hoy ya se ha usado todo el cupo gratuito de Gemini. Prueba mañana o usa copiar y pegar.»
    - `busy` / `timeout` / `rate` / `internal` / red (por defecto): «Gemini no responde ahora mismo. Vuelve a probar en unos minutos o usa copiar y pegar.»
    - `blocked` / `bad_request` / `empty`: «Gemini no ha podido leer esta dieta. Usa copiar y pegar.»
    - `invalid`: «La respuesta de Gemini no encaja con la plantilla ni tras corregirla. Usa copiar y pegar.»
- **TESTS**: mock de `@/lib/supabase` con `from().delete().eq().lt()`, `insert().select()`, `functions.invoke`; casos de cada `RunOutcome` y de los mensajes.
- **MIRROR**: REPOSITORY_PATTERN, ERROR_HANDLING.
- **GOTCHA**: tras `npm run db:types`, usar los tipos generados (`Database['public']['Tables']['diet_import_chunks']`), no `as unknown as` salvo en embeds. `functions.invoke` necesita sesión: la tiene (pantalla protegida).
- **VALIDATE**: test verde; `npm run typecheck`.

### Task 9: Conductor puro `src/lib/dietImportRun.ts` (+ test)
- **ACTION**: decidir el siguiente paso a partir de las filas, sin efectos.
- **IMPLEMENT**:
```ts
export const MAX_PARALLEL = 4
export type ChunkMemo = { fixSent: boolean; prompt: string; validated?: { ok: true; value: unknown } | { ok: false; errors: string[] } }
export type Step =
  | { kind: 'run'; chunkId: string; prompt: string }
  | { kind: 'wait' }                              // hay trozos en marcha o esperando turno
  | { kind: 'fail'; reason: string }              // clave para importFailureMessage
  | { kind: 'outlineReady'; outline: Outline }    // crear el resto de trozos
  | { kind: 'merge'; parts: ChunkPart[] }         // todos válidos
export function nextSteps(input: {
  rows: ChunkRow[]; memo: Record<string, ChunkMemo>; outline: Outline | null; inFlight: Set<string>; now: number
}): Step[]
```
  Reglas: `failed` → `fail(error)`; `done` sin validar → validar (outline con `parseOutline`, el resto con `parseChunkAnswer`); inválido sin `fixSent` → `run` con `fixPrompt`; inválido con `fixSent` → `fail('invalid')`; outline válido y sin más trozos → `outlineReady`; `queued` con `retryAfter` vencido y no en vuelo → `run` (hasta `MAX_PARALLEL` contando `running` + en vuelo); todos los no-outline válidos → `merge`.
  La validación se guarda en `memo` (la hace el hook llamando a funciones de `dietChunks`; `nextSteps` recibe ya el resultado para seguir siendo pura). Alternativa equivalente: que `nextSteps` llame a `parseOutline`/`parseChunkAnswer` (son puras) y devuelva también el `memo` nuevo. Elegir lo que deje la función < 50 líneas, separando helpers.
- **TESTS**: cada regla (fallo, corrección única, paralelo máximo, `retryAfter` en el futuro, outline listo, unión).
- **VALIDATE**: `npx vitest run src/lib/dietImportRun.test.ts`.

### Task 10: Proveedor `src/import/` (la importación sobrevive a cambiar de pantalla)
- **ACTION**: conducir el trabajo desde un proveedor montado en `AppLayout`, no desde la página.
- **IMPLEMENT**:
  - `src/import/autoImportContext.ts` (como `src/auth/authContext.ts`):
```ts
export type AutoImportState =
  | { phase: 'idle' }
  | { phase: 'reading' }                                   // extrayendo texto o esperando el índice
  | { phase: 'working'; done: number; total: number; waiting: boolean }
  | { phase: 'ready'; file: DietFile; json: string }        // unida y válida, esperando a que se abra la revisión
  | { phase: 'failed'; message: string; partialJson: string | null }
export type AutoImportValue = {
  state: AutoImportState
  start: (file: File, catalog: Catalog) => void            // ignora la llamada si ya hay una en marcha
  cancel: () => void
  consume: () => void                                      // vuelve a idle tras pasar el resultado o el error a la página
}
export const AutoImportContext = createContext<AutoImportValue | null>(null)
```
  - `src/import/useAutoImport.ts`: igual que `useAuth` (error claro si falta el proveedor).
  - `src/import/AutoImportProvider.tsx`: recibe `householdId` de `useAuth()`. Toda la lógica que antes iba en el hook de página:
    - `start(file, catalog)`: `extractDocumentText` → error → `failed`. `startImportJob` → `addChunks([outline])` → bucle. El `catalog` se guarda en un `useRef` al empezar (el de ese momento manda toda la importación).
    - Bucle con `setTimeout` de 2 s (`POLL_MS = 2000`, inyectable por prop para los tests): `fetchChunks` → `nextSteps` → ejecutar pasos (`runChunk` sin esperar a que termine Gemini; `wait` de `runChunk` → `waiting: true`; `outlineReady` → `addChunks(planChunks(...))` y guardar prompts en `memo`; `merge` → `mergeChunks` → `parseDietJson`: ok → `ready` con `JSON.stringify(merged, null, 2)` y `deleteImportJob`; no ok → `failed` con «La dieta unida no encaja con la plantilla. La tienes en «Pega la respuesta» para corregirla a mano.» y `partialJson`; `fail` → `failed` + `deleteImportJob`).
    - Progreso: `total` = nº de trozos (incluido el índice); `done` = trozos validados.
    - Texto, prompts, `memo`, `jobId` y bandera `stopped` en `useRef` (no deben re-renderizar).
    - Si cambia `householdId` (cerrar sesión, otra casa) o se desmonta el proveedor: parar el bucle y `deleteImportJob` (best effort), estado `idle`. `cancel()` hace lo mismo a petición del usuario.
    - Un fallo de red en `fetchChunks` no corta a la primera: hasta 3 seguidos, luego `failed` con el mensaje por defecto.
    - El valor del contexto con `useMemo` para no re-renderizar toda la app en cada sondeo más de lo necesario (solo cambia `state` cuando cambian fase o números).
  - `src/import/ImportStatusBar.tsx`: lee `useAutoImport()` y `useLocation()`; no pinta nada en `idle` ni cuando `pathname === ROUTES.importDiet`. `reading`/`working` → «Importando la dieta» + «n de N» + `ProgressBar` + enlace «Ver»; `waiting` → «Esperando turno de Gemini»; `ready` → «La dieta está lista para revisar» + enlace «Revisar»; `failed` → Aviso «No se ha podido importar la dieta.» + enlace «Ver». Todos los enlaces a `ROUTES.importDiet` (`Link` de react-router con clases de `buttonVariants({ variant: 'outline' })`).
  - `src/layouts/AppLayout.tsx`: envolver el contenido en `<AutoImportProvider>` y pintar `<ImportStatusBar />` dentro de `<main>`, antes de `<Outlet />`.
- **TESTS** (`AutoImportProvider.test.tsx`, con `@/lib/documentText` y `@/lib/dietImportJob` mockeados y `pollMs={0}` o `vi.useFakeTimers`): llega a `ready` con las `fakeAnswers`; un fallo de cuota llega a `failed` con su mensaje; `start` dos veces no crea dos trabajos; cambiar de casa cancela y borra el trabajo; desmontar el componente que llamó a `start` (una ruta hija) **no** para la importación. `ImportStatusBar.test.tsx`: cada estado, y oculta en `/mas/dietas/importar`. `AppLayout.test.tsx`: monta proveedor y franja.
- **GOTCHA**: StrictMode monta dos veces en desarrollo: el bucle arranca solo con `start`, no en un `useEffect` sin dependencias; la limpieza del efecto de `householdId` no debe cancelar en el doble montaje de StrictMode (comprobar que el `householdId` cambió de verdad comparando con un `useRef`). Nada de `setState` tras desmontar. Los tests existentes que renderizan `AppLayout` necesitan mock de `useAuth` o envolverlo: revisar `AppLayout.test.tsx` y `App.test.tsx`.
- **VALIDATE**: `npx vitest run src/import src/layouts`.

### Task 11: UI — `ProgressBar`, `UploadCard`, `PasteStep`, `ImportDietPage`
- **ACTION**: componentes y cableado.
- **IMPLEMENT**:
  - `src/components/ProgressBar.tsx`: `<div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={label}>` con carril `h-2 rounded-full bg-muted` y relleno `h-full rounded-full bg-primary transition-[width] duration-200` (ancho en %); `done`/`total` opcionales (sin ellos, indeterminado: sin `aria-valuenow` y relleno al 30 % con `motion-safe:animate-pulse`). Test: valores ARIA y porcentaje.
  - `src/pages/diets/import/UploadCard.tsx`: `Card` con `CardTitle` «Sube la dieta»; en `idle`: `CardDescription` «PDF o Word, hasta 10 MB. La app lo lee con Gemini y te deja revisarla.», `Button` «Elegir PDF o Word» con `FileUp` que hace `inputRef.current?.click()`, `<input type="file" hidden accept=… onChange>` (al elegir, `start(file, catalog)` y limpiar `value` para poder repetir el mismo archivo), nota `text-label text-muted-foreground` «El texto se envía a Gemini (Google). Sube solo dietas sin datos personales.». En `reading`/`working`: texto de fase con `role="status"` («Leyendo el documento…», «Preparando las comidas… n de N», «Esperando turno de Gemini…»), `ProgressBar`, «Tarda 1–3 minutos. Puedes seguir usando la app: te avisamos arriba al acabar. No la cierres ni la recargues.» y `Button variant="outline"` «Cancelar». En `failed`: Aviso (`rounded-card bg-warning-soft p-3 text-body text-warning-foreground`, `TriangleAlert`, `role="alert"`) con el mensaje y `Button variant="outline"` «Volver a probar» (llama a `consume()` y vuelve a `idle`). Mientras trabaja, el resto de la pantalla sigue usable.
  - `PasteStep.tsx`: nuevas props `upload: ReactNode` (la tarjeta). Orden: `UploadCard`, título de sección `<h2 className="mt-[18px] text-section">Con copiar y pegar</h2>`, tarjetas 1 y 2 como hoy. Subtítulo de `PageHeader` «Sube el PDF o el Word.».
  - `UploadCard` lee `useAutoImport()` y llama a `start(file, catalog)` (recibe `catalog` por props). Mientras el estado no es `idle` (otra importación en marcha), el botón de subir está desactivado y se ve el progreso.
  - `ImportDietPage.tsx`: lee `useAutoImport()` (el hook va arriba, sin condiciones). Un `useEffect` sobre `state.phase` y `loaded`: si `ready` → `handleTextChange(json)`, `setParseErrors([])`, `setError(null)`, `enterReview(state.file)` y `consume()` (extraer de `handleReview` una función `enterReview(file)` que hace `setDraft(buildImportDraft(...))` y `setView({ kind: 'review' })`, para no duplicar). Si `failed` con `partialJson` → `handleTextChange(partialJson)` (el error se sigue viendo en la tarjeta hasta «Volver a probar», que llama a `consume()`). Así funciona igual si la importación acaba con la página abierta o fuera de ella. Ojo: el catálogo de la revisión es el que carga la página; si cambió durante la importación, `buildImportDraft` lo resuelve como siempre (problemas en la revisión).
- **TESTS**:
  - `UploadCard.test.tsx` (con `useAutoImport` mockeado o con los módulos de `@/lib` mockeados): idle muestra botón y nota; elegir archivo llama a `start`; `working` muestra «3 de 7» y la barra; `failed` muestra el aviso y «Volver a probar».
  - `ImportDietPage.test.tsx`: renderizar dentro de `AutoImportProvider` (o con `useAutoImport` mockeado). Con estado `ready` al montar → entra directa en «Revisa la dieta» y llama a `consume`; con `failed` + `partialJson` → el JSON aparece en «JSON de la dieta» y se ve el aviso; un fallo de cuota deja «Copiar prompt» visible. El flujo completo (subir → trozos → revisión) se prueba en `AutoImportProvider.test.tsx` y en el E2E.
- **MIRROR**: `PasteStep.tsx` (Card, CardTitle, CardDescription, Button, iconos `strokeWidth={1.9} aria-hidden`), patrón Aviso de `TargetSummary.tsx:97`.
- **GOTCHA**: un solo botón primario por tarjeta («Elegir PDF o Word»). En la tarjeta 1 del flujo manual «Copiar prompt» ya es `outline`: no tocarlo. Zonas táctiles ≥ 44 px. `aria-describedby` del botón hacia la nota de privacidad.
- **VALIDATE**: tests verdes; preview a 390 px en claro y oscuro (idle, trabajando, error).

### Task 12: E2E `e2e/diets-upload.spec.ts` y fixture
- **ACTION**: PDF de prueba y test de punta a punta en modo falso.
- **IMPLEMENT**:
  - `e2e/fixtures/dieta-corta.pdf`: PDF de 1 página con texto (Helvetica, ASCII, > 200 caracteres: título, desayuno, media mañana, semana 1 con lunes a viernes). Generarlo con un script de un solo uso en la carpeta de notas (Node, escribiendo el PDF a mano con `/Length` y tabla `xref` correctos) y comprobarlo con `pdfjs-dist/legacy/build/pdf.mjs` en Node (que saque el texto). Solo se commitea el PDF.
  - Test 1 (en la pantalla): `signUp` + `createHousehold` + cargar catálogo inicial (como `diets.spec.ts`) → `/mas/dietas` → «Importar dieta» → `setInputFiles('e2e/fixtures/dieta-corta.pdf')` sobre el `input[type=file]` → ver progreso (`getByRole('progressbar')`) → `Revisa la dieta` visible → «Platos nuevos (1)» → `Guardar dieta` → título «Dieta de prueba».
  - Test 2 (en segundo plano): igual hasta subir el PDF; nada más ver el progreso, ir a «Hoy» con la barra inferior (navegación de la app, sin `page.goto`, que recarga) → la franja «Importando la dieta» o «La dieta está lista para revisar» está visible → esperar a «La dieta está lista para revisar» → «Revisar» → `Revisa la dieta` visible.
  - Para que el test 2 pille la franja en marcha, el modo falso tarda ~1 s por trozo (Task 4); no depender de verla en «Importando»: aceptar cualquiera de los dos textos con `getByText(/Importando la dieta|lista para revisar/)`.
  - Requisito: `supabase/functions/.env` con `GEMINI_FAKE=1` y Supabase local arrancado con la función servida.
- **GOTCHA**: el build del E2E incrusta `.env.local`; si cambia, parar el `vite preview` del puerto 4173. Los dos proyectos de Playwright (claro y oscuro) crean casas distintas: el límite de 30/día por casa no se toca; el modo falso usa el modelo `fake` con límites altos. Timeout del test ≥ 60 s.
- **VALIDATE**: `npm run test:e2e` completo en verde.

### Task 13: Documentación
- **ACTION**: `CLAUDE.md` y comprobación final.
- **IMPLEMENT**: en `CLAUDE.md`, sección Notas: «Edge Function `diet-import-chunk` (fase 14): secretos en `supabase/functions/.env` (copiar `.env.example`; `GEMINI_FAKE=1` para E2E; la clave real está en `C:\Users\usuario\.secrets\gemini.env`, nunca en el repo). La lógica pura vive en `supabase/functions/_shared/` sin APIs de Deno y se testea con Vitest. Despliegue: `npx supabase functions deploy diet-import-chunk` y `npx supabase secrets set --env-file supabase/functions/.env` (sin `GEMINI_FAKE`).» Ajustar la línea de comandos si hace falta `functions serve`.
- **VALIDATE**: leer el diff de `CLAUDE.md`.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `classifyGemini` 200 | candidato con texto | `ok` + texto | |
| `classifyGemini` 429 PerDay | `quotaId: …PerDay…` | `retry daily` | ✓ |
| `classifyGemini` 429 RetryInfo | `retryDelay: "23s"` | `retry rate 23` | ✓ |
| `classifyGemini` MAX_TOKENS / SAFETY | `finishReason` | `retry busy` / `fail blocked` | ✓ |
| `pickModels` | attempts 2 o error timeout | solo reserva | ✓ |
| `canRun` | running hace 10 s / 200 s | already_running / ok | ✓ |
| `extractDocumentText` | PDF sin texto | SCANNED | ✓ |
| `extractDocumentText` | 11 MB / .doc / 21 páginas | errores claros | ✓ |
| `planChunks` | 2 semanas, 13 platos nuevos | 1+2+3 trozos | |
| `parseChunkAnswer` week | bloques de otra semana | filtrados; vacío → error | ✓ |
| `parseChunkAnswer` dishes | falta una receta | `Falta la receta de «X».` | ✓ |
| `mergeChunks` | alimento del catálogo en nuevos | descartado | ✓ |
| fakeAnswers unidas | respuestas del modo falso | `dietFileSchema` OK | |
| `nextSteps` | inválido 1.ª vez / 2.ª vez | run fix / fail invalid | ✓ |
| `nextSteps` | 6 en cola | 4 run | ✓ |
| `dietFileSchema` | 13 y 21 opciones | OK / error | ✓ |
| `ProgressBar` | 3 de 7 | aria-valuenow 3, 43 % | |
| `AutoImportProvider` | se desmonta la ruta que llamó a `start` | la importación sigue y llega a `ready` | ✓ |
| `AutoImportProvider` | cambia `householdId` | cancela y borra el trabajo | ✓ |
| `ImportStatusBar` | `ready` en «Hoy» / en `/mas/dietas/importar` | franja con «Revisar» / nada | ✓ |
| `ImportDietPage` | subida feliz | «Revisa la dieta» | |

### pgTAP
RLS de las tres tablas, aislamiento A/C, inserción solo `queued`, sin UPDATE para `authenticated`, RPC solo `service_role`, cada límite de la RPC.

### Edge Cases Checklist
- [x] Archivo vacío, escaneado, demasiado grande, demasiadas páginas, tipo no admitido
- [x] 503 / 429 por minuto / 429 diario / timeout / respuesta truncada / bloqueo de seguridad
- [x] Trozo que no valida (corrección única)
- [x] Semana inventada o vacía, receta que falta, alimento duplicado del catálogo
- [x] Dos pestañas o doble clic (`already_running`, `.eq('status', …)` en la actualización)
- [x] Intruso de otra casa (RLS + 404)
- [x] Función sin clave (`not_configured`)
- [x] Salir de la pantalla a mitad (sigue en segundo plano; franja de estado)
- [x] Recargar o cerrar la app a mitad (se abandona; limpieza al empezar la siguiente)
- [x] Cerrar sesión durante la importación (cancela)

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
npx vitest run src/lib/dietChunks.test.ts src/lib/dietImportRun.test.ts src/lib/documentText.test.ts supabase/functions/_shared
```
EXPECT: verde.

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: verde y ≥ 80 % en líneas, funciones, ramas y sentencias.

### Database Validation
```bash
npm run db:reset
npm run db:test
npm run db:types
```
EXPECT: migración aplicada, pgTAP verde, tipos sin diferencias tras regenerar dos veces.

### Build
```bash
npm run build
```
EXPECT: sin errores ni avisos nuevos de precache del PWA.

### E2E
```bash
npm run test:e2e
```
EXPECT: todos verdes (incluido `diets-upload.spec.ts`, con `GEMINI_FAKE=1`).

### Browser Validation
Preview `dev` a 390 px en claro y oscuro: estado inicial, trabajando (modo falso), error (parar la función o quitar `GEMINI_FAKE` y la clave → `not_configured`). Capturas en `.claude/PRPs/reports/shots/`.

### Manual Validation (con la clave real, una vez)
- [ ] Poner la clave real en `supabase/functions/.env` (`GEMINI_FAKE=0`) y subir la dieta real (PDF de la POC en Descargas, sin la página de medidas si la trae; ver decisión del PRD).
- [ ] Llega a «Revisa la dieta» y valida; anotar tiempo total, nº de llamadas (`select model, count(*) from gemini_calls group by 1`) y la latencia de cada trozo (diferencia de `updated_at`).
- [ ] Ningún trozo pasa de 110 s; si 3.8 Flash lo roza, anotarlo y proponer `GEMINI_MODEL=gemini-3.5-flash-lite`.
- [ ] Un `.docx` (el de la POC: `…\gemini-poc\` o uno guardado desde Word) también llega a la revisión.
- [ ] Volver a dejar `GEMINI_FAKE=1` y no commitear `.env`.

---

## Acceptance Criteria
- [ ] Subir el PDF de ejemplo lleva a «Revisa la dieta» sin copiar ni pegar, con barra de progreso, y valida con zod
- [ ] Cada llamada a la función responde en < 1 s (202) y cada trozo termina en < 110 s (timeout)
- [ ] Ritmo ≤ 5/min y cuotas diarias impuestas por `claim_gemini_call` (pgTAP)
- [ ] Si la API falla, la app lo dice en español y el flujo manual sigue a mano
- [ ] El documento no se guarda; los trabajos se borran al terminar
- [ ] Ir a otra pantalla durante la importación no la para; la franja de estado lleva a la revisión al acabar
- [ ] Todos los comandos de validación pasan; cobertura ≥ 80 %
- [ ] Pantalla comprobada a 390 px en claro y oscuro

## Completion Checklist
- [ ] Código como los patrones descubiertos (repositorio con `Result`, lógica pura en `src/lib`, página que solo orquesta)
- [ ] Errores con claves cortas → mensajes en español
- [ ] Nada de la clave, el prompt ni la respuesta en logs
- [ ] RLS y pgTAP para las tablas nuevas; seed no necesita datos (los trabajos son efímeros)
- [ ] `CLAUDE.md` actualizado
- [ ] Sin alcance extra (ver NOT Building)

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| 3.8 Flash tarda > 110 s por trozo de semana (no medido) | M | M | Timeout → siguiente intento con Flash Lite; si pasa siempre, `GEMINI_MODEL` a Flash Lite por secreto |
| 503 frecuentes en 3.8 Flash | A | M | Reintento ≥ 20 s, cambio a reserva desde el 3.er intento, tope de 4 intentos |
| Cuota diaria de 20 con 7–10 llamadas por importación | M | M | Reserva con 500/día; tope por trabajo (16) y casa (30); mensaje claro y flujo manual |
| `supabase start` no carga `supabase/functions/.env` | M | B | `[edge_runtime.secrets]` o `functions serve --env-file` (Task 4) |
| pdf.js/mammoth en el build (worker, Buffer, precache PWA) | M | M | Importación dinámica, `?url` para el worker, `globIgnores`, `mammoth.browser.js` |
| El índice nombra un plato y la semana usa otro | M | B | La semana recibe la lista exacta; lo que no cuadre sale como «plato sin receta» en la revisión (fase 4) |
| 150 s de reloj de la Edge Function en la nube | B | A | Timeout de Gemini a 110 s; trozo `running` > 140 s se puede relanzar |
| La base local es compartida entre worktrees | M | M | Solo la subsesión que escribe lanza `db:reset`; si hay otra fase en paralelo, avisar para relanzarlo en su worktree |
| Archivos compartidos con la fase 7a (Stock, en paralelo en `.claude/worktrees/stock-lista-compra-fase-7`, migración `20261111130000_stock.sql`): `src/types/database.ts`, `src/lib/catalogErrors.ts` (la 7a añade `invalid_stock`, `stock_changed`, `purchase_unit_missing`), `CLAUDE.md` (Notas), el PRD (la 7a parte la fila 7 en 7a/7b y cambia Depends de 8–10; aquí solo la fila 14) y `e2e/helpers.ts` (la 7a mueve `currentMonday()` e `importDietStartingToday()`) | M | M | Esta fase se queda `20261111120000`. La que se fusione en segundo lugar hace rebase sobre master, renombra su migración a un timestamp posterior si hace falta y **regenera** `src/types/database.ts` con `npm run db:types` (sin resolver el conflicto a mano). En los demás archivos se conservan los cambios de las dos fases. En producción, las migraciones se aplican por MCP `apply_migration` en orden |

## Notes
- La POC del 02-11-2026 midió calidad y latencias; este plan sigue su recomendación de reserva (Flash Lite) y sus ajustes (MAX_OPTIONS, duplicados, reglas de prompt).
- PRD «Open Questions»: el PDF escaneado se resuelve detectándolo y mandando al flujo manual (decisión 6); la ejecución en una Edge Function real se comprueba en local con el edge runtime de Supabase y, en la nube, cuando Daniel la despliegue.
- El success signal del PRD (< 3 min) depende del modelo: con Flash Lite ~1 min; con 3.8 Flash hay que medirlo en la prueba manual.
