# Plan: Importación de dieta (JSON + prompt, validación, revisión y vigencia)

## Summary
Cuarta fase del PRD: meter la dieta del nutricionista en minutos. La app genera un **prompt** (con la plantilla JSON y la lista de alimentos, unidades y platos que ya tiene la casa) que el usuario pega en Gemini o ChatGPT junto al PDF/Word de la dieta. El JSON que devuelve la IA se pega en la app, se **valida con zod**, se **resuelve contra el catálogo** (los platos repetidos se reutilizan sin revisarlos otra vez) y se **revisa** en una pantalla donde se arreglan nombres que no cuadran, se ajustan los platos y alimentos nuevos y se fija la **vigencia** (fecha de inicio y primera comida). Se guarda todo de una vez con una RPC atómica `import_diet`. Pantallas en «Más → Dietas»: lista con vigente/próxima/anteriores, detalle de una dieta y el asistente de importación.

## User Story
Como miembro de la casa (usuario 1 o su pareja), quiero importar la dieta nueva del nutricionista a partir de un JSON que me genera una IA gratuita, revisarla y fijar desde cuándo vale, para tener la dieta en la app en menos de 10 minutos sin teclear platos ni recetas que ya tenía.

## Problem → Solution
Hoy la dieta solo existe en el PDF y la biblioteca de platos de la fase 3 no está conectada a ninguna dieta → la dieta queda guardada como **bloques de comida** (comida × semana × día, o «todos los días») con **opciones alternativas**, cada una con **elementos** que apuntan a un plato de la biblioteca o a un alimento con cantidad fija, más su **vigencia**. Las fases 5 (cantidades, «Hoy») y 6 (planificación) leerán esta estructura.

## Metadata
- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 4 — Importación de dieta
- **Estimated Files**: ~42 (≈30 nuevos con tests, 12 modificados)

---

## UX Design

Lectura obligatoria antes de tocar UI: `DESIGN.md` (tokens, componentes, reglas «Calabaza», «One Ring», «No-Eyebrow», zonas táctiles) y `PRODUCT.md` (voz: tuteo breve, los botones nombran la acción). Componentes del proyecto a usar: `PageHeader`, `BackLink`, `Card`/`CardTitle`, `Badge`, `Button` (primario uno por recipiente), `Field`, `NativeSelect`, `Segmented`, `CheckboxRow`, `LinkRow`, `Loading`, `ConfirmDelete`, `IngredientEditor`, `UnitsEditor`. Tokens: `rounded-card/inner/control`, `bg-secondary` para paneles internos, `bg-warning-soft text-warning-foreground` + icono `TriangleAlert` solo para avisos (bloque «Para resolver»), `text-destructive` + `role="alert"` para errores, `tabular-nums` en cifras, `text-display/title/section/body/label`.

### Before
```
Más                              Dietas: no existe
┌──────────────────────────┐
│ Cocina                   │
│  🥕 Alimentos          › │
│  🍲 Platos             › │
└──────────────────────────┘
```

### After
```
Más → Cocina                 Dietas                         Importar dieta (paso 1)
┌──────────────────────┐     ┌──────────────────────────┐   ┌──────────────────────────┐
│ 📋 Dietas          › │     │ Dietas               [+] │   │ Importar dieta           │
│ 🥕 Alimentos       › │     │ 2 dietas                 │   │ Tarda unos minutos.      │
│ 🍲 Platos          › │     │ ┌──────────────────────┐ │   │ ┌──────────────────────┐ │
└──────────────────────┘     │ │Dieta 3 nov  [Vigente]│ │   │ │1. Copia el prompt    │ │
                             │ │Desde 3 nov (cena)    │ │   │ │Llévalo a Gemini o    │ │
                             │ │Semana 1 de 2         │ │   │ │ChatGPT con el PDF.   │ │
                             │ └──────────────────────┘ │   │ │[⧉ Copiar prompt]     │ │
                             │ Anteriores               │   │ │▸ Ver el prompt       │ │
                             │ ┌──────────────────────┐ │   │ └──────────────────────┘ │
                             │ │Dieta 20 oct          │ │   │ ┌──────────────────────┐ │
                             │ │20 oct – 2 nov        │ │   │ │2. Pega la respuesta  │ │
                             │ └──────────────────────┘ │   │ │[ textarea JSON     ] │ │
                             └──────────────────────────┘   │ │[Revisar]             │ │
                                                            │ └──────────────────────┘ │
                                                            └──────────────────────────┘
Revisión (paso 2)                         Plato nuevo (sub-vista)       Detalle de dieta
┌──────────────────────────────┐          ┌──────────────────────┐      ┌──────────────────────────┐
│ ‹ Volver a pegar             │          │ ‹ Volver a la revisión│      │ ‹ Dietas                 │
│ Revisa la dieta              │          │ Plato nuevo          │      │ Dieta 3 nov              │
│ 2 semanas · 38 comidas       │          │ Nombre [Crema de …]  │      │ Desde 3 nov (cena) ·     │
│ ┌ Vigencia ────────────────┐ │          │ ☑ Apto para tanda    │      │ vigente                  │
│ │Nombre [Dieta 3 nov     ] │ │          │ Días en nevera [3]   │      │ Desayuno                 │
│ │Empieza el [2026-11-03  ] │ │          │ Ingredientes         │      │ ┌ Todos los días ──────┐ │
│ │Primera comida [Cena  ▾ ] │ │          │ [IngredientEditor]…  │      │ │1 Tostada con tomate  │ │
│ └──────────────────────────┘ │          │ [Añadir ingrediente] │      │ │  Pan integral · 1 …  │ │
│ ⚠ Para resolver (1)          │          │ [Listo]              │      │ └──────────────────────┘ │
│ «Pechuga pollo» no está en   │          └──────────────────────┘      │ Almuerzo                 │
│ tus alimentos [Elige… ▾]     │                                        │ Semana 1                 │
│ Platos nuevos (1)            │                                        │ Lunes  Lentejas con … ›  │
│ ┌ Crema de calabacín ──────┐ │                                        │        o Salmón con …  › │
│ │Tanda · Pollo · Patata …  │ │                                        │ Sábado Comida libre      │
│ │[Revisar]                 │ │                                        │ [Borrar dieta]           │
│ └──────────────────────────┘ │                                        └──────────────────────────┘
│ Alimentos nuevos (1)  …      │
│ De tu biblioteca (3)         │
│ Lentejas con verduras… ·  …  │
│ Comidas                      │
│ Desayuno · 3 opciones, todos │
│ los días  …                  │
│ [Guardar dieta]              │
└──────────────────────────────┘
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Más → Cocina | Alimentos, Platos | **Dietas**, Alimentos, Platos | `LinkRow` con icono `ClipboardList` |
| `/mas/dietas` | — | Lista: vigente y próximas arriba, «Anteriores» debajo; acción `[+]` → importar | Cualquier miembro (dato compartido) |
| `/mas/dietas/importar` | — | Paso «pegar» → paso «revisar» (con sub-vistas para editar un plato o un alimento nuevo) → guarda y navega al detalle | El borrador vive en el estado del componente |
| `/mas/dietas/:dietId` | — | Detalle de solo lectura + «Borrar dieta» | Los platos enlazan a `dishPath(id)` |
| Borrar alimento/plato usado por una dieta | — | Mensaje «Lo usa alguna dieta. Borra la dieta antes.» | Nuevas claves en `catalogErrors` |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | all | Tokens y reglas visuales (obligatorio en fases de UI) |
| P0 | `PRODUCT.md` | all | Voz, usuarios, ritual quincenal |
| P0 | `CLAUDE.md` | all | Comandos, puertos 563xx, shadcn por `node node_modules/shadcn/...`, happy-dom, plantilla RLS |
| P0 | `supabase/migrations/20261101130000_catalog.sql` | all | Plantilla de tablas con FK compuestas, políticas «Miembros…», grants y RPC `save_food`/`save_dish` |
| P0 | `src/lib/dishes.ts` | all | Capa de datos, `DishDraft`, `validateDishDraft`, `Result` |
| P0 | `src/lib/foods.ts` | all | `FoodDraft`, `validateFoodDraft`, `Food` |
| P0 | `src/pages/catalog/DishFormPage.tsx` | all | Patrón de página de formulario (carga con `ignore`, errores, `focusInvalid`) |
| P0 | `src/pages/catalog/FoodFormPage.tsx` | 120-248 | Cuerpo del formulario a extraer en `FoodFields` |
| P1 | `src/pages/catalog/IngredientEditor.tsx` | all | Se reutiliza tal cual en la revisión |
| P1 | `src/pages/catalog/DishesPage.tsx` | all | Patrón de lista con vacío, búsqueda y error |
| P1 | `src/lib/catalogErrors.ts` | all | Traducción de errores de Postgres/RPC |
| P1 | `src/lib/text.ts`, `src/lib/dates.ts`, `src/lib/nutrition.ts`, `src/lib/result.ts` | all | Utilidades a reutilizar |
| P1 | `src/components/InviteCode.tsx` | all | Lógica de portapapeles a extraer |
| P1 | `supabase/tests/catalog_rls.test.sql` | 1-80 | Patrón pgTAP (`pg_temp.login`, `set_config('test.*')`) |
| P1 | `src/lib/dishes.test.ts`, `src/pages/catalog/DishFormPage.test.tsx` | 1-80 | Patrón de tests (`vi.hoisted`, `queryChain`, `createMemoryRouter`) |
| P1 | `e2e/catalog.spec.ts`, `e2e/helpers.ts` | all | Patrón E2E |
| P2 | `supabase/migrations/20261101130100_starter_catalog.sql` | 375-440 | Nombres exactos de platos y unidades del catálogo inicial (para el fixture) |
| P2 | `.claude/PRPs/plans/completed/catalogo-alimentos.plan.md` | 1008-1049 | Notas para la fase 4 y recuento de platos de las dietas reales |
| P2 | `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md` | 9-15, 60-80, 152-160, 222-226 | Estructura de la dieta real y decisiones resueltas |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| Zod 4 (`zod@^4.6`) | https://zod.dev/api, https://zod.dev/error-customization | `import * as z from 'zod'`; `schema.safeParse(x)` → `{ success, data, error }`; `error.issues[]` con `path` y `message`; mensajes propios con `{ error: '…' }` (en v4 `message` está deprecado); `z.preprocess(fn, schema)` para normalizar; `.superRefine((val, ctx) => ctx.addIssue({ code: 'custom', message, path }))` |
| Zod 4 locales | https://zod.dev/error-customization#internationalization | `z.config(z.locales.es())` pone en español los mensajes por defecto. GOTCHA: si `z.locales` no existe en la versión instalada, `import { es } from 'zod/locales'` y `z.config(es())` |
| PostgREST embedding | https://docs.postgrest.org/en/stable/references/api/resource_embedding.html | Con FK compuestas únicas entre dos tablas no hay ambigüedad; si aparece PGRST201, usar `tabla!nombre_constraint(...)` |
| Clipboard API | MDN `navigator.clipboard.writeText` | Puede fallar sin permiso: el fallback es mostrar el texto para copiar a mano (ya se hace en `InviteCode`) |

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/dishes.ts:8-50 — tipos de dominio en camelCase, filas de BD en snake_case con tipo XxxRow,
// borradores de formulario XxxDraft con números como texto, campos de error XxxField.
export type DishDraft = { id?: string; name: string; batchFriendly: boolean; fridgeDays: string; ingredients: IngredientDraft[] }
export type DishField = 'name' | 'fridgeDays' | 'ingredients'
const DISH_NAME_MAX = 80          // constantes con nombre, nunca números mágicos
```
Archivos: `src/lib/<dominio>.ts` (+ `.test.ts` al lado), páginas en `src/pages/<área>/<Nombre>Page.tsx`, migraciones `YYYYMMDDHHMMSS_<tema>.sql`, tests pgTAP `<tema>_rls.test.sql`.

### ERROR_HANDLING
```ts
// SOURCE: src/lib/result.ts:1-12 — nunca throw en la capa de datos; Result con mensaje en español y campo opcional
export type FailureDetail = { message: string; field?: string }
export const failure = (message: string, field?: string): Failure => (...)

// SOURCE: src/lib/dishes.ts:250-257 — RPC → mensaje traducido
export async function saveDish(householdId: string, input: SaveDishInput): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('save_dish', { hid: householdId, dish: input.dish, ingredients: input.ingredients })
  return error ? failure(catalogErrorMessage(error)) : { data, error: null }
}

// SOURCE: src/lib/catalogErrors.ts:9-27 — clave buscada en code y en message
const KNOWN_ERRORS: ReadonlyArray<readonly [string, string]> = [['not_member', 'No perteneces a esta casa. …'], …]
```
En la UI: `<p id={errorId} role="alert" className="text-body text-destructive">{error.message}</p>` y `focusInvalid(form)`.

### LOGGING_PATTERN
```ts
// No hay logging en el cliente: está prohibido `console.*` (checklist de la fase 3). Los errores se muestran al usuario.
```

### REPOSITORY_PATTERN
```ts
// SOURCE: src/lib/dishes.ts:105-121 — select con columnas explícitas, mapeo Row → dominio, filtro por hogar
export async function fetchDishes(householdId: string): Promise<Result<Dish[]>> {
  const { data, error } = await supabase.from('dishes').select(DISH_COLUMNS).eq('household_id', householdId).order('name')
  if (error) return failure(error.message)
  return { data: (data as unknown as DishRow[]).map(toDish), error: null }
}
// SOURCE: src/lib/dishes.ts:259-264 — borrar comprobando que existía
export async function deleteDish(dishId: string): Promise<Result<null>> {
  const { data, error } = await supabase.from('dishes').delete().eq('id', dishId).select('id')
  if (error) return failure(catalogErrorMessage(error, DELETE_FAILED))
  if (data.length === 0) return failure(GONE_MESSAGE)
  return { data: null, error: null }
}
```

### SERVICE_PATTERN (RPC atómica)
```sql
-- SOURCE: supabase/migrations/20261101130000_catalog.sql:145-150, 208-255
create function public.save_dish(hid uuid, dish jsonb, ingredients jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  …
  insert into public.dish_ingredients (…)
  select hid, did, (i.item->>'food_id')::uuid, … (i.ord - 1)::smallint
  from jsonb_array_elements(ingredients) with ordinality as i(item, ord);
  return did;
end;
$$;
revoke execute on function public.save_dish(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_dish(uuid, jsonb, jsonb) to authenticated;
```

### PAGE_PATTERN
```tsx
// SOURCE: src/pages/catalog/DishFormPage.tsx:30-60 — householdId de useAuth, carga con bandera ignore
const auth = useAuth()
const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
useEffect(() => {
  if (!householdId) return
  let ignore = false
  fetchFoods(householdId).then(({ data }) => { if (ignore) return; if (data) setFoods(data); else setLoadError(LOAD_ERROR) })
  return () => { ignore = true }
}, [householdId, dishId])
if (!householdId) return null
if (loadError) return (<><BackLink to={ROUTES.dishes} label="Platos" /><p role="alert" className="text-body text-destructive">{loadError}</p></>)
if (!draft || !foods) return <Loading />
```

### TEST_STRUCTURE
```ts
// SOURCE: src/lib/dishes.test.ts:1-26 — supabase mockeado con vi.hoisted y una cadena thenable
const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))
function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'order', 'delete', 'maybeSingle']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}
// SOURCE: src/pages/catalog/DishFormPage.test.tsx:7-75 — mocks de useAuth y de la capa de datos con importOriginal,
// router de memoria con las rutas vecinas como <p>, userEvent.
```
```sql
-- SOURCE: supabase/tests/catalog_rls.test.sql:1-30 — usuarios, login por jwt claims, casas A y C
begin; create extension if not exists pgtap with schema extensions; select plan(N);
create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true); $$;
```

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `package.json` / `package-lock.json` | UPDATE | Dependencia `zod@^4.6.0` |
| `src/components/ui/textarea.tsx` | CREATE | shadcn `textarea`, con el estilo de `Input` |
| `supabase/migrations/20261101140000_diets.sql` | CREATE | Enum `meal_type`, tablas `diets`, `diet_slots`, `diet_options`, `diet_option_items`, RLS y RPC `import_diet` |
| `supabase/tests/diets_rls.test.sql` | CREATE | RLS, aislamiento entre casas, RPC atómica, FK de borrado |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/dietLabels.ts` | CREATE | `MealType`, `MEAL_LABEL`, `MEAL_ORDER`, `WEEKDAY_LABEL` |
| `src/lib/dates.ts` (+ test) | UPDATE | `addDays`, `mondayOf`, `daysBetween`, `isoWeekday`, `defaultDietStart`, `isValidISODate` |
| `src/lib/catalogErrors.ts` (+ test) | UPDATE | Claves de dietas |
| `src/lib/dietSchema.ts` (+ test) | CREATE | Esquema zod v1, `parseDietText`, `formatIssue` |
| `src/lib/dietImport.ts` (+ test) | CREATE | `ImportDraft`, `buildImportDraft` (resolución por nombre contra el catálogo) |
| `src/lib/dietProblems.ts` (+ test) | CREATE | `findProblems`, `resolveDish`, `resolveFood`, `resolveUnit` |
| `src/lib/dietPayload.ts` (+ test) | CREATE | `toImportPayload` (validación final → JSON de la RPC) |
| `src/lib/dietPrompt.ts` (+ test) | CREATE | `buildDietPrompt` |
| `src/lib/diets.ts` (+ test) | CREATE | `fetchDiets`, `fetchDiet`, `deleteDiet`, `importDiet`, `dietTimeline`, `rotationWeekOn`, `formatItem` |
| `src/lib/clipboard.ts` (+ test) | CREATE | `copyText` extraído de `InviteCode` |
| `src/components/InviteCode.tsx` | UPDATE | Usa `copyText` |
| `src/pages/catalog/FoodFields.tsx` | CREATE | Campos del alimento extraídos de `FoodFormPage` |
| `src/pages/catalog/DishFields.tsx` | CREATE | Campos del plato extraídos de `DishFormPage` |
| `src/pages/catalog/FoodFormPage.tsx`, `DishFormPage.tsx` | UPDATE | Usan los componentes extraídos (sin cambio de comportamiento) |
| `src/pages/diets/DietsPage.tsx` (+ test) | CREATE | Lista |
| `src/pages/diets/DietDetailPage.tsx` (+ test) | CREATE | Detalle + borrar |
| `src/pages/diets/DietSchedule.tsx` | CREATE | Render de bloques/opciones por comida (detalle) |
| `src/pages/diets/ImportDietPage.tsx` (+ test) | CREATE | Asistente: estado y navegación entre vistas |
| `src/pages/diets/import/PasteStep.tsx` | CREATE | Copiar prompt + pegar JSON |
| `src/pages/diets/import/ReviewStep.tsx` | CREATE | Vigencia, resumen, platos/alimentos nuevos, guardar |
| `src/pages/diets/import/ProblemsPanel.tsx` | CREATE | Bloque «Para resolver» |
| `src/pages/diets/import/NewDishEditor.tsx` | CREATE | Sub-vista de plato nuevo |
| `src/pages/diets/import/NewFoodEditor.tsx` | CREATE | Sub-vista de alimento nuevo |
| `src/routes/paths.ts`, `src/routes/router.tsx` | UPDATE | Rutas de dietas |
| `src/pages/MorePage.tsx` (+ test) | UPDATE | Fila «Dietas» |
| `src/test/fixtures/dieta-ejemplo.json` | CREATE | Dieta de ejemplo (unit + E2E) |
| `e2e/diets.spec.ts` | CREATE | Importar de principio a fin y reimportar |
| `CLAUDE.md` | UPDATE | Plantilla RLS (escritura por miembro en datos compartidos) y nota de zod |
| `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md` | UPDATE | Fase 4 → in-progress + enlace (ya hecho al crear el plan) |

## NOT Building

- Planificación por días, elección de alternativas, solape real del lunes y tandas (fase 6). Aquí solo se guarda `starts_on` + `first_meal` y se muestra la vigencia.
- Cálculo de gramos y «Hoy» (fase 5).
- Editar una dieta ya guardada (solo ver y borrar; para corregir, se borra y se reimporta).
- Leer el PDF/Word en la app o llamar a una IA desde la app (el usuario usa Gemini/ChatGPT gratis).
- Guardar el JSON original en la base.
- Persistir el borrador de importación (si se sale de la pantalla, se vuelve a pegar el JSON).
- Coincidencia difusa automática de nombres (solo exacta sin acentos/mayúsculas + elección manual en «Para resolver»).
- Batido de whey (fase 5) — el prompt prohíbe añadirlo.
- Importar medidas desde el PDF.
- Mostrar la ficha de cocina (fase 5). Aquí solo se generan, revisan y guardan los pasos (ver «Ampliación 02-11-2026»).

---

## Decisiones de diseño (cerradas en el plan)

1. **Modelo de la dieta**: `diets` (vigencia) → `diet_slots` (comida + semana + día, o semana/día nulos = «todos los días»; `is_free` = comida libre) → `diet_options` (alternativas ordenadas; la primera es la de por defecto, PRD) → `diet_option_items` (un plato **o** un alimento con cantidad fija opcional). Desayuno/media mañana/merienda suelen ser bloques «todos los días» con varias opciones; almuerzo y cena, bloques por semana y día. El modelo admite cualquier combinación. Si una comida tiene bloque «todos los días» y bloque de un día concreto, el del día manda (regla para la fase 6, documentada en el comentario de la tabla).
2. **Vigencia**: `starts_on` + `first_meal`. Una dieta vale desde `starts_on` en su `first_meal` hasta el día anterior al `starts_on` de la siguiente; las comidas de `starts_on` anteriores a `first_meal` siguen con la dieta anterior (hueco del lunes). Única por `(household_id, starts_on)`. Por defecto: `starts_on` = hoy si es lunes, si no el lunes siguiente; `first_meal` = `dinner` si ya hay alguna dieta, `breakfast` si es la primera.
3. **Rotación**: `rotation_weeks` 1 o 2. La semana 1 empieza el lunes de la semana de `starts_on`.
4. **Cantidades**: los elementos con plato no llevan cantidad (la calcula la fase 5). Los elementos con alimento llevan `amount` + `unit_id` (unidad casera) o `amount` sin unidad (= gramos) o nada (= «a gusto»). Rangos («1-2 cucharadas») → el menor; el texto original se conserva en `description` de la opción.
5. **Resolución por nombre**: igualdad con `normalizeSearch` (sin acentos ni mayúsculas) contra el catálogo de la casa. Los `platos_nuevos`/`alimentos_nuevos`/`unidades_nuevas` cuyo nombre ya existe se ignoran y se usa lo existente (señal de éxito: «los platos repetidos reutilizan su receta sin revisarla»). Lo que no se encuentra va a «Para resolver» con un `NativeSelect`.
6. **Ids generados en el cliente** (`crypto.randomUUID()`) para alimentos, unidades, platos, bloques y opciones nuevos: así `IngredientEditor` funciona igual con alimentos aún no guardados y la RPC inserta en plano, sin mapear claves.
7. **Permisos**: la dieta es un dato compartido de la casa → cualquier miembro la importa y la borra (`private.is_household_member`), como el catálogo (regla del PRD corregida el 01-11-2026).
8. **JSON con claves en español** (lo ve el usuario); enums tolerantes a acentos y mayúsculas («Media mañana» → `media_manana`) y números tolerantes a coma decimal en texto («1,5»).

---

## Step-by-Step Tasks

### Task 1: Dependencias y `Textarea`
- **ACTION**: `npm install zod@^4.6.0`. Añadir el componente shadcn: `node node_modules/shadcn/dist/index.js add textarea`.
- **IMPLEMENT**: Revisar `src/components/ui/textarea.tsx`: que importe `cn` de `@/lib/utils` (no del paquete `cn`) y dejarle las mismas clases visuales que `Input` (`rounded-control border border-field-border bg-background px-3 py-2 text-body placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring aria-invalid:border-destructive aria-invalid:border-2`) más `min-h-40 w-full`. Quitar clases `dark:` o de colores sueltos que traiga el preset.
- **MIRROR**: `src/components/ui/input.tsx`.
- **GOTCHA**: `npx shadcn` falla por `allow-scripts`; usar la ruta de `node_modules`.
- **VALIDATE**: `npm run typecheck`.

### Task 2: Migración `20261101140000_diets.sql`
- **ACTION**: CREATE `supabase/migrations/20261101140000_diets.sql` (timestamp mayor que `20261101130100`).
- **IMPLEMENT** (SQL completo):
```sql
-- Fase 4: dietas importadas. Una dieta tiene bloques (comida × semana × día, o semana/día nulos =
-- «todos los días»), cada bloque sus opciones alternativas y cada opción sus elementos: un plato de la
-- biblioteca o un alimento con cantidad fija. Si una comida tiene bloque «todos los días» y bloque de
-- un día concreto, manda el del día (fase 6).
--
-- Regla de permisos: dato compartido de la casa → lo escribe cualquier miembro.

create type public.meal_type as enum ('breakfast', 'mid_morning', 'lunch', 'snack', 'dinner');

create table public.diets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- Vigencia: desde starts_on en first_meal hasta el día anterior al starts_on de la siguiente dieta.
  starts_on date not null check (starts_on >= '2000-01-01'),
  first_meal public.meal_type not null default 'breakfast',
  rotation_weeks smallint not null default 1 check (rotation_weeks between 1 and 2),
  created_at timestamptz not null default now(),
  constraint diets_household_id_key unique (household_id, id)
);
-- También cubre las búsquedas por household_id.
create unique index diets_household_start_key on public.diets (household_id, starts_on);

create table public.diet_slots (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  diet_id uuid not null,
  meal public.meal_type not null,
  week smallint check (week between 1 and 2),
  -- ISO: 1 = lunes … 7 = domingo.
  weekday smallint check (weekday between 1 and 7),
  is_free boolean not null default false,
  constraint diet_slots_diet_fkey foreign key (household_id, diet_id)
    references public.diets (household_id, id) on delete cascade,
  constraint diet_slots_household_id_key unique (household_id, id),
  constraint diet_slots_day_pair check ((week is null) = (weekday is null))
);
create unique index diet_slots_key on public.diet_slots (diet_id, meal, coalesce(week, 0), coalesce(weekday, 0));
create index diet_slots_household_diet_idx on public.diet_slots (household_id, diet_id);

create table public.diet_options (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  slot_id uuid not null,
  position smallint not null default 0,
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 500),
  constraint diet_options_slot_fkey foreign key (household_id, slot_id)
    references public.diet_slots (household_id, id) on delete cascade,
  constraint diet_options_household_id_key unique (household_id, id)
);
create index diet_options_household_slot_idx on public.diet_options (household_id, slot_id);

create table public.diet_option_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  option_id uuid not null,
  dish_id uuid,
  food_id uuid,
  amount numeric(6,2) check (amount > 0),
  unit_id uuid,
  position smallint not null default 0,
  constraint diet_option_items_option_fkey foreign key (household_id, option_id)
    references public.diet_options (household_id, id) on delete cascade,
  -- NO ACTION (como dish_ingredients_food_fkey): borrar un plato o alimento usado por una dieta da 23503.
  constraint diet_option_items_dish_fkey foreign key (household_id, dish_id)
    references public.dishes (household_id, id),
  constraint diet_option_items_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id),
  constraint diet_option_items_unit_fkey foreign key (food_id, unit_id)
    references public.food_units (food_id, id),
  constraint diet_option_items_target check ((dish_id is null) <> (food_id is null)),
  -- La cantidad de un plato la calcula la app; la unidad necesita cantidad.
  constraint diet_option_items_amount check (
    (dish_id is null or (amount is null and unit_id is null)) and (unit_id is null or amount is not null)
  )
);
create index diet_option_items_household_option_idx on public.diet_option_items (household_id, option_id);
create index diet_option_items_dish_idx on public.diet_option_items (household_id, dish_id);
create index diet_option_items_food_idx on public.diet_option_items (household_id, food_id);
create index diet_option_items_unit_idx on public.diet_option_items (food_id, unit_id);

alter table public.diets enable row level security;
alter table public.diet_slots enable row level security;
alter table public.diet_options enable row level security;
alter table public.diet_option_items enable row level security;
```
  Después, para **cada una de las 4 tablas**, las 4 políticas exactamente como en el catálogo (`"Miembros ven las dietas"` / `"Miembros crean dietas"` / `"Miembros editan dietas"` / `"Miembros borran dietas"`; ídem «los bloques», «las opciones», «los elementos»), todas `to authenticated` con `(select private.is_household_member(household_id))` en `using` y en `with check`. Después `revoke all … from anon, authenticated;` y `grant select, insert, update, delete … to authenticated;` para las 4.

  RPC:
```sql
-- Importación atómica: alimentos, unidades y platos nuevos + la dieta con sus bloques, opciones y
-- elementos. Los ids de lo nuevo vienen del cliente (uuid), así lo nuevo se referencia sin mapear claves.
-- security invoker: RLS y las FK compuestas impiden tocar o referenciar otra casa.
create function public.import_diet(hid uuid, payload jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  did uuid;
  weeks smallint := (payload->'diet'->>'rotation_weeks')::smallint;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  if exists (
    select 1 from jsonb_array_elements(payload->'diet'->'slots') s
    where (s->>'week')::smallint > weeks
       or (not coalesce((s->>'is_free')::boolean, false) and jsonb_array_length(coalesce(s->'options', '[]')) = 0)
  ) then
    raise exception 'invalid_diet';
  end if;

  insert into public.foods (id, household_id, name, category, kcal_100g, protein_100g, carbs_100g,
    fat_100g, default_store, default_location, is_pantry_staple, max_serving_g)
  select (f->>'id')::uuid, hid, trim(f->>'name'), (f->>'category')::public.food_category,
    (f->>'kcal_100g')::numeric, (f->>'protein_100g')::numeric, (f->>'carbs_100g')::numeric,
    (f->>'fat_100g')::numeric, (f->>'default_store')::public.store_kind,
    (f->>'default_location')::public.storage_location,
    coalesce((f->>'is_pantry_staple')::boolean, false), nullif(f->>'max_serving_g', '')::numeric
  from jsonb_array_elements(coalesce(payload->'foods', '[]')) f;

  insert into public.food_units (id, household_id, food_id, name, grams)
  select (u->>'id')::uuid, hid, (u->>'food_id')::uuid, trim(u->>'name'), (u->>'grams')::numeric
  from jsonb_array_elements(coalesce(payload->'units', '[]')) u;

  insert into public.dishes (id, household_id, name, batch_friendly, fridge_days)
  select (d->>'id')::uuid, hid, trim(d->>'name'), coalesce((d->>'batch_friendly')::boolean, false),
    (d->>'fridge_days')::smallint
  from jsonb_array_elements(coalesce(payload->'dishes', '[]')) d;

  insert into public.dish_ingredients (household_id, dish_id, food_id, role, amount, unit_id,
    basis, counts_kcal, position)
  select hid, (d->>'id')::uuid, (i.item->>'food_id')::uuid, (i.item->>'role')::public.ingredient_role,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid,
    nullif(i.item->>'basis', '')::public.quantity_basis,
    coalesce((i.item->>'counts_kcal')::boolean, false), (i.ord - 1)::smallint
  from jsonb_array_elements(coalesce(payload->'dishes', '[]')) d,
    jsonb_array_elements(d->'ingredients') with ordinality as i(item, ord);

  insert into public.diets (household_id, name, starts_on, first_meal, rotation_weeks)
  values (hid, trim(payload->'diet'->>'name'), (payload->'diet'->>'starts_on')::date,
    (payload->'diet'->>'first_meal')::public.meal_type, weeks)
  returning id into did;

  insert into public.diet_slots (id, household_id, diet_id, meal, week, weekday, is_free)
  select (s->>'id')::uuid, hid, did, (s->>'meal')::public.meal_type, (s->>'week')::smallint,
    (s->>'weekday')::smallint, coalesce((s->>'is_free')::boolean, false)
  from jsonb_array_elements(payload->'diet'->'slots') s;

  insert into public.diet_options (id, household_id, slot_id, position, name, description)
  select (o.item->>'id')::uuid, hid, (s->>'id')::uuid, (o.ord - 1)::smallint, trim(o.item->>'name'),
    nullif(trim(o.item->>'description'), '')
  from jsonb_array_elements(payload->'diet'->'slots') s,
    jsonb_array_elements(coalesce(s->'options', '[]')) with ordinality as o(item, ord);

  insert into public.diet_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, position)
  select hid, (o->>'id')::uuid, nullif(i.item->>'dish_id', '')::uuid, nullif(i.item->>'food_id', '')::uuid,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid, (i.ord - 1)::smallint
  from jsonb_array_elements(payload->'diet'->'slots') s,
    jsonb_array_elements(coalesce(s->'options', '[]')) o,
    jsonb_array_elements(o->'items') with ordinality as i(item, ord);

  return did;
end;
$$;

revoke execute on function public.import_diet(uuid, jsonb) from public, anon;
grant execute on function public.import_diet(uuid, jsonb) to authenticated;
```
- **MIRROR**: SERVICE_PATTERN y `20261101130000_catalog.sql` (políticas y grants).
- **GOTCHA**: `jsonb ->> 'week'` de un `null` JSON da SQL `null` → el cast a smallint da `null` (correcto). Los nombres de constraint son los que traduce `catalogErrors`: no cambiarlos. Las FK compuestas `(household_id, dish_id)` exigen que `dishes` tenga `unique (household_id, id)` (ya existe: `dishes_household_id_key`); ídem `foods_household_id_key` y `food_units_food_id_key`.
- **VALIDATE**: `npm run db:reset` sin errores; `npx supabase db lint` sin errores.

### Task 3: Tests pgTAP `supabase/tests/diets_rls.test.sql`
- **ACTION**: CREATE siguiendo `catalog_rls.test.sql` (usuarios admin `1111…`, viewer `2222…`, intruso `3333…`; casa A con el admin y el viewer unido por código; casa C del intruso).
- **IMPLEMENT**: helper `pg_temp.payload(hid, start date, extra jsonb)` que construye un payload mínimo válido: 1 alimento nuevo con id fijo (`aaaaaaaa-…`) y una unidad, 1 plato nuevo que lo usa como `main_protein`, la dieta con `rotation_weeks` 2 y 3 bloques (desayuno «todos los días» con 1 opción y un elemento de alimento con `amount` + `unit_id`; almuerzo semana 1 lunes con 2 opciones, una con `dish_id`; cena semana 1 sábado `is_free`). Casos (≈ 24 aserciones):
  1. El admin importa (`lives_ok`) y devuelve un uuid; se crean 1 dieta, 3 bloques, 3 opciones, N elementos, el alimento, la unidad y el plato con sus ingredientes.
  2. La posición de las opciones respeta el orden (`position` 0 y 1).
  3. El viewer ve la dieta, los bloques, las opciones y los elementos (`count`).
  4. El viewer importa otra dieta con otro `starts_on` (`lives_ok`).
  5. Misma `starts_on` → `throws_ok(…, '23505', …)` y no queda nada a medias (el alimento nuevo de ese payload no existe: atomicidad).
  6. Semana 2 con `rotation_weeks` 1 → `throws_ok(…, 'P0001', 'invalid_diet')`.
  7. Bloque no libre sin opciones → `invalid_diet`.
  8. Elemento con `dish_id` y `food_id` a la vez → `23514` (check `diet_option_items_target`).
  9. Elemento de plato con `amount` → `23514`.
  10. El intruso: no ve nada de la casa A (`count` = 0 en las 4 tablas); `import_diet` con `hid` de A → `not_member`; con su propia casa pero referenciando un `food_id` de la casa A → `23503` (FK compuesta).
  11. El intruso no puede borrar la dieta de A (`delete` afecta 0 filas: comprobar con `count` después).
  12. Borrar un plato usado por una dieta → `23503`; borrar un alimento usado por un elemento → `23503`.
  13. El viewer borra una dieta → desaparecen sus bloques, opciones y elementos (cascada) y siguen el plato y el alimento.
  14. `delete from households` de A borra todo en cascada (como en el test del catálogo, si lo hace).
- **MIRROR**: TEST_STRUCTURE (pgTAP).
- **GOTCHA**: `throws_ok` con códigos de `raise exception` → `P0001`. Ajustar `select plan(N)` al número exacto. La base local es compartida entre worktrees: solo la subsesión que implementa lanza `db:reset`.
- **VALIDATE**: `npm run db:test` (todos los archivos pasan).

### Task 4: Tipos, etiquetas y errores
- **ACTION**: `npm run db:types`. CREATE `src/lib/dietLabels.ts`. UPDATE `src/lib/catalogErrors.ts` (+ test).
- **IMPLEMENT**:
```ts
// src/lib/dietLabels.ts
import type { Database } from '@/types/database'

export type MealType = Database['public']['Enums']['meal_type']
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7
export type RotationWeek = 1 | 2

export const MEAL_ORDER: MealType[] = ['breakfast', 'mid_morning', 'lunch', 'snack', 'dinner']
export const MEAL_LABEL: Record<MealType, string> = {
  breakfast: 'Desayuno', mid_morning: 'Media mañana', lunch: 'Almuerzo', snack: 'Merienda', dinner: 'Cena',
}
export const WEEKDAY_LABEL: Record<Weekday, string> = {
  1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo',
}
```
  En `KNOWN_ERRORS` añadir (antes de las claves genéricas que puedan solaparse):
  `['diets_household_start_key', 'Ya tienes una dieta que empieza ese día. Elige otro día o borra la otra.']`,
  `['invalid_diet', 'La dieta tiene comidas que no encajan con sus semanas. Revisa el JSON.']`,
  `['diet_option_items_dish_fkey', 'Lo usa alguna dieta. Borra la dieta antes.']`,
  `['diet_option_items_food_fkey', 'Lo usa alguna dieta. Borra la dieta antes.']`,
  `['diet_option_items_unit_fkey', 'Esa unidad la usa alguna dieta. Borra la dieta antes de quitarla.']`.
- **GOTCHA**: `catalogErrorMessage` usa `includes`: `diet_option_items_food_fkey` no contiene `dish_ingredients_food_fkey`, no hay solape. Al borrar un alimento usado por un plato **y** por una dieta, Postgres informa de la primera FK que falla: cualquiera de los dos mensajes vale. Probar que `save_food` al quitar una unidad usada por una dieta (Postgres da `diet_option_items_unit_fkey`) muestra el mensaje nuevo.
- **VALIDATE**: `npm test -- catalogErrors`; `npm run typecheck`.

### Task 5: Utilidades de fechas (`src/lib/dates.ts`)
- **ACTION**: UPDATE `src/lib/dates.ts` + tests en `dates.test.ts`.
- **IMPLEMENT**: todas trabajan con cadenas `YYYY-MM-DD` en UTC (como `formatDay`):
  - `isValidISODate(text): boolean` (regex `^\d{4}-\d{2}-\d{2}$` y que `new Date(\`${text}T00:00:00Z\`)` reproduzca la misma cadena con `toISOString().slice(0,10)`).
  - `addDays(iso, days): string`.
  - `daysBetween(from, to): number` (entero, `to − from`).
  - `isoWeekday(iso): Weekday` (lunes 1 … domingo 7; `getUTCDay() || 7`).
  - `mondayOf(iso): string`.
  - `defaultDietStart(todayIso): string` — hoy si es lunes; si no, el lunes siguiente.
- **MIRROR**: `formatDay` / `todayISO` (comentario de una línea con ejemplo).
- **VALIDATE**: tests: 2026-11-01 (domingo) → `defaultDietStart` 2026-11-02; 2026-11-02 (lunes) → 2026-11-02; `addDays` cruzando fin de mes y de año; `isValidISODate('2026-02-30') === false`.

### Task 6: Esquema zod (`src/lib/dietSchema.ts`)
- **ACTION**: CREATE + test.
- **IMPLEMENT**:
```ts
import * as z from 'zod'
z.config(z.locales.es())

export const DIET_FILE_VERSION = 1
const MAX_TEXT_LENGTH = 200_000
const NAME_MAX = 80
const OPTION_NAME_MAX = 120
const DESCRIPTION_MAX = 500
const MAX_SLOTS = 120, MAX_OPTIONS = 12, MAX_ITEMS = 20, MAX_NEW_DISHES = 60, MAX_NEW_FOODS = 120, MAX_INGREDIENTS = 30

// «Media mañana» → «media_manana»: la IA no siempre respeta acentos, mayúsculas ni guiones bajos.
const slug = (value: unknown) =>
  typeof value === 'string' ? value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase().replace(/[\s-]+/g, '_') : value
const looseEnum = <const T extends readonly [string, ...string[]]>(values: T) => z.preprocess(slug, z.enum(values))
// «1,5» → 1.5; vacío o null → null.
const looseNumber = z.preprocess(
  (value) => (typeof value === 'string' ? (value.trim() === '' ? null : Number(value.replace(',', '.'))) : value),
  z.number().positive().max(5000).nullable(),
)
const text = (max: number) => z.string().trim().min(1).max(max)
```
  Esquema (claves en español, objetos no estrictos para tolerar campos extra de la IA):
  - `element`: `{ plato?: text(80), alimento?: text(80), cantidad?: looseNumber, unidad?: z.string().trim().max(30).nullable() }` con `.superRefine`: exactamente uno de `plato`/`alimento` («Cada elemento lleva un plato o un alimento, no los dos.»); si `plato`, sin `cantidad` ni `unidad` («Los platos no llevan cantidad: la calcula la app.»); `unidad` sin `cantidad` → «Pon la cantidad de «{unidad}».».
  - `option`: `{ nombre: text(120), texto?: z.string().trim().max(500).nullable(), elementos: z.array(element).min(1).max(MAX_ITEMS) }`.
  - `slot`: `{ comida: looseEnum(['desayuno','media_manana','almuerzo','merienda','cena']), semana: z.union([z.literal(1), z.literal(2)]).nullable().default(null), dia: looseEnum(['lunes','martes','miercoles','jueves','viernes','sabado','domingo']).nullable().default(null), libre: z.boolean().default(false), opciones: z.array(option).max(MAX_OPTIONS).default([]) }`. `semana` también con `z.preprocess` de texto numérico.
  - `ingredient`: `{ alimento: text(80), papel: looseEnum(['proteina_principal','hidrato_principal','periferico','basico']), cantidad?: looseNumber, unidad?: …, base?: looseEnum(['racion','tanda']).nullable(), cuenta_kcal?: z.boolean().default(false) }`.
  - `newDish`: `{ nombre: text(80), apto_tanda: z.boolean().default(false), dias_nevera: z.number().int().min(1).max(14).default(3), ingredientes: z.array(ingredient).min(1).max(MAX_INGREDIENTS) }`.
  - `newFood`: `{ nombre: text(80), tipo: looseEnum(['proteina','hidrato','otro']), kcal: z.number().min(0).max(900), proteina/hidratos/grasa: z.number().min(0).max(100), tienda: looseEnum(['fruteria','carniceria','mercadona','otra']), ubicacion: looseEnum(['despensa','nevera','congelador']), basico: z.boolean().default(false), unidades: z.array({ nombre: text(30), gramos: z.number().positive().max(5000) }).max(10).default([]) }` (macros con `z.preprocess` de coma decimal también).
  - `newUnit`: `{ alimento: text(80), nombre: text(30), gramos: z.number().positive().max(5000) }`.
  - `dietFileSchema = z.object({ version: z.literal(DIET_FILE_VERSION), nombre: z.string().trim().max(NAME_MAX).nullable().default(null), semanas: z.union([z.literal(1), z.literal(2)]), comidas: z.array(slot).min(1).max(MAX_SLOTS), platos_nuevos: z.array(newDish).max(MAX_NEW_DISHES).default([]), alimentos_nuevos: z.array(newFood).max(MAX_NEW_FOODS).default([]), unidades_nuevas: z.array(newUnit).max(MAX_NEW_FOODS).default([]) })` con `.superRefine` a nivel de archivo:
    - `semana` y `dia` van juntos (los dos o ninguno) → path `['comidas', i, 'dia']`.
    - `semana` ≤ `semanas`.
    - Bloques repetidos (misma comida, semana y día) → «Esta comida está repetida.».
    - `libre` ⇒ `opciones` vacías; no libre ⇒ al menos una opción.
    - En `platos_nuevos`: como mucho una `proteina_principal` y un `hidrato_principal`; `periferico` con `cantidad` y `base`; nombres de plato repetidos.
  - `export type DietFile = z.infer<typeof dietFileSchema>`.
  - `export type ParseResult = { ok: true; file: DietFile } | { ok: false; errors: string[] }`.
  - `export function extractJson(raw: string): string` — quita las vallas ```` ```json … ``` ```` y se queda desde el primer `{` hasta el último `}`.
  - `export function parseDietText(raw: string): ParseResult`: vacío → «Pega el JSON que te ha dado la IA.»; > `MAX_TEXT_LENGTH` → «Es demasiado largo: pega solo el JSON de la dieta.»; `JSON.parse` falla → «No es un JSON válido. Copia la respuesta entera de la IA, desde la primera llave hasta la última.»; zod falla → `errors = issues.map(formatIssue)`.
  - `export function formatIssue(issue: z.core.$ZodIssue): string` → ruta legible + mensaje: `['comidas', 3, 'opciones', 0, 'elementos', 1, 'cantidad']` → «Comida 4 › opción 1 › elemento 2 › cantidad: …». Etiquetas: `comidas`→«Comida», `opciones`→«opción», `elementos`→«elemento», `platos_nuevos`→«Plato nuevo», `ingredientes`→«ingrediente», `alimentos_nuevos`→«Alimento nuevo», `unidades_nuevas`→«Unidad nueva», `unidades`→«unidad»; índices +1; claves de hoja tal cual. Sin ruta → solo el mensaje.
- **MIRROR**: constantes con nombre de `foods.ts`; comentarios de una línea en español.
- **GOTCHA**: en zod 4 los `.default()` dentro de `z.preprocess` no se aplican si el preprocess devuelve `undefined`… comprobar con test que `semana`/`dia` ausentes dan `null`. `z.literal(1)` no acepta `"1"`: envolver con `z.preprocess` numérico. Si `z.locales.es` no existe, usar `import { es } from 'zod/locales'`.
- **VALIDATE**: tests: el fixture pasa; ```` ```json ```` con texto alrededor pasa; «Media Mañana» y «Miércoles» pasan; `"1,5"` → 1.5; cada regla del `superRefine` produce su mensaje con la ruta formateada; versión 2 → error; texto vacío y JSON roto dan los mensajes de arriba.

### Task 7: Borrador de importación (`src/lib/dietImport.ts`)
- **ACTION**: CREATE + test.
- **IMPLEMENT**:
```ts
export type Catalog = { foods: Food[]; dishes: Dish[] }
export type Target =
  | { kind: 'dish'; id: string }
  | { kind: 'food'; id: string }
  | { kind: 'missingDish'; name: string }
  | { kind: 'missingFood'; name: string }
export type ItemDraft = { key: string; target: Target; amount: number | null; unitName: string | null }
export type OptionDraft = { key: string; name: string; description: string; items: ItemDraft[] }
export type SlotDraft = { key: string; meal: MealType; week: RotationWeek | null; weekday: Weekday | null; isFree: boolean; options: OptionDraft[] }
export type NewUnit = { id: string; foodId: string; name: string; grams: number }   // unidad nueva en un alimento existente
export type NewFood = FoodDraft & { id: string }                                     // units con id (uuid) para poder referenciarlas
// sources: nombres originales de los ingredientes que no se pudieron resolver (clave = key del ingrediente)
export type NewDish = { draft: DishDraft & { id: string }; sources: Record<string, { food: string | null; unit: string | null }> }
export type ImportDraft = {
  name: string; startsOn: string; firstMeal: MealType; rotationWeeks: RotationWeek
  newFoods: NewFood[]; newUnits: NewUnit[]; newDishes: NewDish[]; reusedDishIds: string[]; slots: SlotDraft[]
}
export type BuildContext = { today: string; hasPreviousDiet: boolean; newId?: () => string }

export function buildImportDraft(file: DietFile, catalog: Catalog, context: BuildContext): ImportDraft
```
  Reglas de `buildImportDraft` (todas puras, inmutables):
  - `newId = context.newId ?? (() => crypto.randomUUID())`. Mapas de traducción de enums JSON → BD (`MEAL_FROM_JSON`, `WEEKDAY_FROM_JSON` 1…7, `CATEGORY_FROM_JSON`, `STORE_FROM_JSON`, `LOCATION_FROM_JSON`, `ROLE_FROM_JSON`, `BASIS_FROM_JSON`).
  - Índices por `normalizeSearch(name)`: alimentos y platos del catálogo.
  - **Alimentos nuevos**: si el nombre ya existe en el catálogo, se ignora; si no, `NewFood` con `id = newId()`, campos como texto con `formatNumber` (como `foodToDraft`), `maxServingG: ''`, unidades con `{ key: id, id, name, grams }`. Duplicados dentro del propio archivo: el primero gana.
  - **Unidades nuevas**: alimento resuelto (catálogo o nuevo) y sin unidad de ese nombre → si es de un alimento nuevo se añade a sus `units`; si es de uno existente, `NewUnit`. Si el alimento no se encuentra, se ignora (el problema saldrá por los elementos que la usen).
  - `findFood(name)` busca en catálogo → nuevos. `findDish(name)` en catálogo → nuevos.
  - **Platos nuevos**: si el nombre existe en el catálogo → no se crea y su id entra en `reusedDishIds` (si algún elemento lo usa). Si no, `NewDish` con `draft.id = newId()` y cada ingrediente como `IngredientDraft` (`key = newId()`, `foodId` resuelto o `''`, `unitId` resuelto o `''` = gramos, `amount` con coma decimal, `basis` por defecto `'serving'`, `countsKcal`). Si no se resolvió el alimento o la unidad (no gramos), se guarda en `sources[key]`.
  - **Bloques**: un `SlotDraft` por `comidas[i]` (`key = newId()`); opciones con `name`, `description = texto ?? ''`; elementos con `target` (`dish`/`food` o `missingDish`/`missingFood` con el nombre original), `amount` y `unitName` (el original; la resolución de la unidad se hace en `dietProblems`/`dietPayload`). Un plato que solo existe como nuevo se referencia por su `draft.id` (`kind: 'dish'`).
  - `reusedDishIds`: ids del catálogo usados por algún elemento, sin repetir, en orden de aparición.
  - `name = file.nombre || \`Dieta del ${formatDay(startsOn)}\``; `startsOn = defaultDietStart(context.today)`; `firstMeal = context.hasPreviousDiet ? 'dinner' : 'breakfast'`; `rotationWeeks = file.semanas`.
  - Exportar también `GRAM_ALIASES = ['g', 'gr', 'gramo', 'gramos', 'ml']` y `findUnit(units, name): { kind: 'grams' } | { kind: 'unit'; id: string } | null` (null = no existe; `null`/vacío/alias → gramos).
  - Exportar `allFoods(draft, catalog): Food[]` — catálogo + nuevos convertidos a `Food` (lo que necesita `IngredientEditor`, con unidades del catálogo + `newUnits` de ese alimento); para nuevos con números inválidos usar 0.
- **MIRROR**: `foodToDraft`, `dishToDraft` de la fase 3; `normalizeSearch` de `text.ts`.
- **GOTCHA**: no mutar `file` ni `catalog`. `IngredientDraft.amount` es texto con coma (`String(n).replace('.', ',')`), como `dishToDraft`. El primer elemento del ingrediente principal no lleva cantidad (si la IA la pone en un `proteina_principal`, se descarta: el rol manda).
- **VALIDATE**: tests con un catálogo mínimo y `newId` determinista: platos existentes se reutilizan (y sus `platos_nuevos` se ignoran); alimento nuevo con el nombre de uno existente con otras mayúsculas/acentos se ignora; unidad nueva en alimento existente → `newUnits`; nombre no encontrado → `missingFood`/`missingDish`; ingrediente con alimento desconocido → `foodId ''` y `sources`; defaults de vigencia.

### Task 8: Problemas y resolución (`src/lib/dietProblems.ts`)
- **ACTION**: CREATE + test.
- **IMPLEMENT**:
```ts
export type Problem =
  | { key: string; kind: 'dish'; name: string }                      // elemento con plato desconocido
  | { key: string; kind: 'food'; name: string }                      // elemento o ingrediente con alimento desconocido
  | { key: string; kind: 'unit'; foodId: string; foodName: string; unitName: string }  // unidad que ese alimento no tiene

export function findProblems(draft: ImportDraft, catalog: Catalog): Problem[]
export function resolveDish(draft: ImportDraft, name: string, dishId: string): ImportDraft
export function resolveFood(draft: ImportDraft, name: string, foodId: string): ImportDraft
export function resolveUnit(draft: ImportDraft, foodId: string, unitName: string, unitId: string | null): ImportDraft
export function isDishInUse(draft: ImportDraft, dishId: string): boolean
```
  - Agrupar por nombre normalizado (un problema por nombre, no por aparición); `key` estable: `${kind}:${normalizeSearch(name)}` (+ `:${foodId}` en unidades). Orden: platos, alimentos, unidades.
  - Unidades: elementos con `target.kind === 'food'` y `findUnit(unidades del alimento, unitName) === null`; ingredientes de platos nuevos con `sources[key].unit` no nula, `foodId` ya resuelto y `unitId === ''`.
  - `resolveDish`: todos los elementos `missingDish` con ese nombre → `{ kind: 'dish', id }`; si el id es del catálogo, añadirlo a `reusedDishIds`.
  - `resolveFood`: elementos `missingFood` → `food`; ingredientes con `sources[key].food` igual al nombre → `foodId` y `sources[key].food = null`; si además tenían unidad de origen, intentar resolverla contra el alimento elegido (si existe, `unitId` y `sources[key].unit = null`).
  - `resolveUnit(draft, foodId, unitName, unitId)`: `unitId` null = gramos. Elementos de ese alimento con esa unidad → `unitName` = nombre de la unidad elegida o `null`; ingredientes → `unitId` (`''` si gramos) y `sources[key].unit = null`.
  - Todas devuelven objetos nuevos (spread), nunca mutan.
- **VALIDATE**: tests: un nombre repetido en tres elementos genera un problema y `resolveFood` arregla los tres; resolver un alimento deja un problema de unidad si la unidad no existe en el elegido; `resolveUnit` con gramos; el ingrediente resuelto deja de aparecer; inmutabilidad (`expect(draft).toEqual(copiaPrevia)`).

### Task 9: Payload final (`src/lib/dietPayload.ts`)
- **ACTION**: CREATE + test.
- **IMPLEMENT**:
```ts
export type ImportField = 'name' | 'startsOn' | 'problems' | 'newDishes' | 'newFoods' | 'slots'
export type ImportPayload = Json   // { foods, units, dishes, diet }

export function toImportPayload(draft: ImportDraft, catalog: Catalog, existingStarts: string[]): Result<ImportPayload>
```
  Orden de validación (primer error gana, con su campo):
  1. Nombre 1–80 → «Escribe el nombre de la dieta.» / «El nombre admite hasta 80 caracteres.» (`name`).
  2. `isValidISODate(startsOn)` → «Elige el día en que empieza.»; si está en `existingStarts` → «Ya tienes una dieta que empieza el {formatDay}. Elige otro día o borra la otra.» (`startsOn`).
  3. `findProblems(...)` no vacío → «Resuelve {n} aviso(s) antes de guardar.» (`problems`).
  4. Cada alimento nuevo con `validateFoodDraft` → mensaje prefijado «{nombre}: {mensaje}» (`newFoods`). Su payload `food` lleva el `id` (ya lo pone `validateFoodDraft` porque `draft.id` existe) y sus `units` con id se aplanan a `units[]` con `food_id`.
  5. Cada plato nuevo **usado** por algún elemento (los no usados se descartan) con `validateDishDraft` → «{nombre}: {mensaje}» (`newDishes`). Nombre de plato nuevo igual (normalizado) a otro plato del catálogo o a otro nuevo → «Ya tienes un plato con el nombre «X».» (`newDishes`).
  6. Alimentos nuevos solo si se usan (en elementos o ingredientes de platos nuevos usados).
  7. Bloques: `week ≤ rotationWeeks` (si `rotationWeeks` 1 y hay semana 2 → «La dieta tiene semana 2: déjala en 2 semanas.», `slots`); bloques no libres con opciones.
  8. Elementos: `amount` → número; `unit_id` con `findUnit` (gramos → null); con unidad y sin cantidad imposible (lo impide el esquema).
  Salida:
```json
{ "foods": [{ "id", "name", "category", "kcal_100g", … }],
  "units": [{ "id", "food_id", "name", "grams" }],
  "dishes": [{ "id", "name", "batch_friendly", "fridge_days", "ingredients": [{ "food_id", "role", "amount", "unit_id", "basis", "counts_kcal" }] }],
  "diet": { "name", "starts_on", "first_meal", "rotation_weeks",
            "slots": [{ "id", "meal", "week", "weekday", "is_free",
                        "options": [{ "id", "name", "description", "items": [{ "dish_id", "food_id", "amount", "unit_id" }] }] }] } }
```
- **MIRROR**: `validateDishDraft` (Result con `field`).
- **GOTCHA**: los ids de opciones y bloques son los `key` del borrador (uuid). Las unidades de alimentos nuevos van en `units` (no dentro de `foods`) para que la RPC las inserte después de los alimentos.
- **VALIDATE**: tests de cada regla + un caso completo a partir del fixture (`buildImportDraft` → `toImportPayload`) comparando la forma del payload.

### Task 10: Prompt (`src/lib/dietPrompt.ts`)
- **ACTION**: CREATE + test.
- **IMPLEMENT**: `buildDietPrompt(catalog: Catalog): string`, texto en español, en este orden:
  1. «Te paso la dieta de mi nutricionista (PDF o Word). Conviértela en un JSON con exactamente esta estructura. Responde solo con el JSON, sin explicaciones ni bloques de código.»
  2. Plantilla JSON de ejemplo (constante `TEMPLATE`, ver abajo) con `JSON.stringify(TEMPLATE, null, 2)`.
  3. Reglas numeradas:
     - `comida`: desayuno, media_manana, almuerzo, merienda o cena.
     - Si una comida tiene las mismas opciones todos los días (lo normal en desayuno, media mañana y merienda), un solo bloque con `semana` y `dia` a null.
     - Almuerzos y cenas por día: un bloque por `semana` (1 o 2) y `dia` (lunes…domingo). `semanas`: 2 si la dieta tiene dos semanas distintas; si no, 1 y todos los bloques con `semana` 1.
     - Alternativas («o salmón con patatas») → opciones distintas del mismo bloque, en el orden de la dieta.
     - Comida libre → `libre: true` y `opciones: []`.
     - El plato principal de un almuerzo o una cena es un elemento con `plato`, sin cantidad. Lo fijo que acompaña (fruta, pan, yogur, café) y lo de los desayunos y meriendas son elementos con `alimento`, `cantidad` y `unidad`.
     - Copia las cantidades de la dieta. Unidad casera → `unidad` con el nombre de una unidad de ese alimento de la lista de abajo; si no está, añádela en `unidades_nuevas` con sus gramos estimados. Gramos → `unidad` null. Rangos («1-2») → el menor. Sin cantidad o «a gusto» → `cantidad` null.
     - `texto`: la frase original de la dieta para esa opción.
     - Usa exactamente los nombres de la lista de alimentos y de platos de abajo. Un plato que no esté en la lista → `platos_nuevos` con su receta: una `proteina_principal`, como mucho un `hidrato_principal` (sin cantidad: la app la calcula), los periféricos con cantidad por ración (`base: racion`) o por tanda (`base: tanda`), y los básicos (aceite, sal, ajo, especias) con `papel: basico`. El aceite de oliva cuenta en kcal (`cuenta_kcal: true`, 1 cucharada por ración). `apto_tanda: true` en guisos, legumbres, cremas y sopas; `dias_nevera`: 3.
     - Un alimento que no esté en la lista → `alimentos_nuevos` con macros por 100 g en crudo (tablas BEDCA), `tipo`, `tienda` (fruteria, carniceria, mercadona, otra) y `ubicacion` (despensa, nevera, congelador).
     - No inventes comidas ni platos que no estén en la dieta y no añadas batidos de proteína.
  4. «Alimentos que ya tengo (nombre: unidades):» + una línea por alimento del catálogo ordenado por nombre: `- Pechuga de pollo` o `- Huevo: ud (60 g)`; `formatNumber` para los gramos.
  5. «Platos que ya tengo:» + una línea por plato; si no hay, «(ninguno todavía)».
  `TEMPLATE`: versión 1, `nombre`, `semanas: 2`, un bloque de desayuno «todos los días» con una opción de alimentos (pan integral 1 tostada, tomate a gusto), un almuerzo semana 1 lunes con dos opciones (plato existente y plato nuevo), una cena semana 1 sábado libre, un `platos_nuevos` de ejemplo, un `alimentos_nuevos` y una `unidades_nuevas`.
- **GOTCHA**: el prompt solo depende del catálogo (función pura). Longitud con 191 alimentos ≈ 10 kB: aceptable para Gemini/ChatGPT.
- **VALIDATE**: test: contiene la plantilla parseable por `dietFileSchema` (extraer el bloque y `safeParse` → success), lista nombres y unidades del catálogo, «(ninguno todavía)» sin platos. Comprobar a mano una vez con Gemini usando una dieta real (validación manual).

### Task 11: Capa de datos (`src/lib/diets.ts`)
- **ACTION**: CREATE + test.
- **IMPLEMENT**:
```ts
export type DietSummary = { id: string; name: string; startsOn: string; firstMeal: MealType; rotationWeeks: RotationWeek }
export type DietItem = { id: string; dishId: string | null; foodId: string | null; name: string; amount: number | null; unitName: string | null; unitGrams: number | null }
export type DietOption = { id: string; name: string; description: string | null; items: DietItem[] }
export type DietSlot = { id: string; meal: MealType; week: RotationWeek | null; weekday: Weekday | null; isFree: boolean; options: DietOption[] }
export type Diet = DietSummary & { slots: DietSlot[] }
export type DietStatus = 'current' | 'upcoming' | 'past'
export type TimelineEntry = { diet: DietSummary; status: DietStatus; endsOn: string | null }

const DIET_COLUMNS = 'id, name, starts_on, first_meal, rotation_weeks'
const DIET_DETAIL_COLUMNS = `${DIET_COLUMNS}, diet_slots(id, meal, week, weekday, is_free, diet_options(id, position, name, description, diet_option_items(id, position, amount, dish_id, food_id, dishes(name), foods(name), food_units(name, grams))))`

export async function fetchDiets(householdId: string): Promise<Result<DietSummary[]>>   // order('starts_on', { ascending: false })
export async function fetchDiet(dietId: string): Promise<Result<Diet | null>>          // maybeSingle; ordenar slots por MEAL_ORDER, semana, día (null primero), opciones e items por position
export async function deleteDiet(dietId: string): Promise<Result<null>>                // como deleteDish
export async function importDiet(householdId: string, payload: ImportPayload): Promise<Result<string>> // rpc('import_diet', { hid, payload }) + catalogErrorMessage
export function dietTimeline(diets: DietSummary[], today: string): TimelineEntry[]
export function rotationWeekOn(diet: DietSummary, date: string): RotationWeek
export function formatItem(item: DietItem): string
```
  - `dietTimeline`: ordenar por `startsOn` ascendente; `endsOn` = día anterior al `startsOn` de la siguiente (`addDays(next, -1)`) o `null`; `current` = la última con `startsOn <= today`; las anteriores `past`; las posteriores `upcoming`. Devolver en orden: próximas (ascendente), vigente, anteriores (descendente).
  - `rotationWeekOn`: `Math.floor(daysBetween(mondayOf(startsOn), date) / 7) % rotationWeeks + 1` (fechas anteriores a la semana 1 → 1).
  - `formatItem`: plato → su nombre; alimento sin cantidad → «Tomate · a gusto»; con unidad → «Pan integral · 1 tostada» (`formatNumber(amount)` + nombre de unidad; plural no); gramos → «Pavo · 40 g».
- **MIRROR**: REPOSITORY_PATTERN; `toDish` (ordenar copias, nunca `sort` sobre el array original).
- **GOTCHA**: si PostgREST da PGRST201 en algún embedding, usar `diet_slots!diet_slots_diet_fkey(...)`, etc. `fetchDiet` con `as unknown as DietRow` como en `dishes.ts`.
- **VALIDATE**: tests con `queryChain` y `rpc` mockeados; `dietTimeline` con 0, 1 y 3 dietas (una futura); `rotationWeekOn` en el domingo de la semana 1, el lunes de la 2 y el lunes de la 3 (vuelve a 1).

### Task 12: Portapapeles compartido
- **ACTION**: CREATE `src/lib/clipboard.ts` (+ test); UPDATE `InviteCode.tsx` para usarlo.
- **IMPLEMENT**:
```ts
export type CopyOutcome = 'copied' | 'manual'
// Sin API o sin permiso (iframe, navegador antiguo) → el usuario copia a mano.
export async function copyText(text: string): Promise<CopyOutcome> {
  if (!navigator.clipboard) return 'manual'
  try { await navigator.clipboard.writeText(text); return 'copied' } catch { return 'manual' }
}
```
  `InviteCode`: `setNotice(outcome === 'copied' ? 'Copiado' : COPY_FALLBACK_NOTICE)`.
- **VALIDATE**: tests existentes de `InviteCode`/`TodayPage`/`MorePage` siguen verdes; tests de `copyText` (sin clipboard, ok, rechazo).

### Task 13: Extraer `FoodFields` y `DishFields`
- **ACTION**: CREATE `src/pages/catalog/FoodFields.tsx` y `DishFields.tsx`; UPDATE `FoodFormPage.tsx` y `DishFormPage.tsx`.
- **IMPLEMENT**:
  - `FoodFields({ draft, onChange, invalid }: { draft: FoodDraft; onChange: (change: Partial<FoodDraft>) => void; invalid: (field: FoodField) => string | undefined })`: todo lo que hay entre `<form>` y el bloque de error en `FoodFormPage` (nombre, tipo, macros + aviso de kcal, tienda, ubicación, básico, máximo por ración, `UnitsEditor`). `kcalWarning` se mueve con él.
  - `DishFields({ draft, foods, onChange, invalid })`: nombre, apto para tanda, días en nevera y la sección de ingredientes (`IngredientEditor` + «Añadir ingrediente»).
  - Las páginas quedan con carga, `<form onSubmit>`, `<XxxFields …/>`, error, «Guardar» y `ConfirmDelete`.
- **GOTCHA**: refactor sin cambio de comportamiento: los tests de `FoodFormPage`/`DishFormPage` y el E2E de catálogo deben pasar sin tocarlos.
- **VALIDATE**: `npm test -- catalog`.

### Task 14: Lista y detalle de dietas
- **ACTION**: CREATE `DietsPage.tsx`, `DietDetailPage.tsx`, `DietSchedule.tsx` (+ tests de las dos páginas).
- **IMPLEMENT**:
  - **DietsPage**: carga `fetchDiets` (patrón `ignore`). `BackLink to={ROUTES.more} label="Más"`. `PageHeader title="Dietas" subtitle="{n} dieta(s)" action={<Button asChild size="icon" variant="outline" aria-label="Importar dieta"><Link to={ROUTES.importDiet}><Plus …/></Link></Button>}`. Timeline: próximas y vigente arriba; `h2 text-section` «Anteriores» antes de las pasadas. Tarjeta `Card` compacta (`p-3`) que es un `Link` a `dietPath(id)`: nombre en `text-section`; línea `text-label text-muted-foreground tabular-nums`: vigente «Desde {formatDay} ({MEAL_LABEL[firstMeal] en minúscula}) · semana {n} de {rotationWeeks}» (o sin «semana…» si es de 1 semana), próxima «Empieza el {formatDay}», pasada «{formatDay(inicio)} – {formatDay(fin)}»; `Badge` «Vigente» / «Próxima». Vacío: `Card` con `CardTitle` «Aún no tienes dietas», texto «Importa la de tu nutricionista: tarda unos minutos.» y `Button asChild` «Importar dieta». Error: `<p role="alert">No hemos podido cargar las dietas. Vuelve a intentarlo en un momento.</p>`. Cargando: `<Loading />`.
  - **DietDetailPage**: `fetchDiet(dietId)`; no existe → «Esta dieta ya no existe.»; `BackLink` a Dietas; `PageHeader title={name} subtitle="Desde {día} ({comida}) · {N} semana(s)"`; `<DietSchedule diet={diet} />`; `ConfirmDelete label="Borrar dieta" name={name}` → `deleteDiet` → navega a `ROUTES.diets`; error con `role="alert"`.
  - **DietSchedule**: por cada comida de `MEAL_ORDER` con bloques: `h2 text-section` con `MEAL_LABEL`. Bloque «todos los días» → `Card` con título `text-label text-muted-foreground` «Todos los días». Bloques por día → agrupados por semana (`h3 text-label` «Semana 1» solo si `rotationWeeks` 2) en una `Card` con filas: día (`text-label`, ancho fijo) + opciones; comida libre → «Comida libre» en `text-muted-foreground`. Cada opción: nombre en `text-body font-[650]`, las alternativas a partir de la segunda precedidas de «o»; debajo, en `text-label text-muted-foreground`, `items.map(formatItem).join(' · ')`; si un item es plato, su nombre es `Link` a `dishPath(dishId)` (zona táctil ≥ 44 px en la fila del plato: `min-h-11 inline-flex items-center`). Sin colores sueltos ni bordes de color.
- **MIRROR**: `DishesPage.tsx` (lista y vacío), `DishFormPage.tsx` (carga y borrado).
- **VALIDATE**: tests: estados vacío/error/cargando; orden y badges con fechas fijas (pasar `today` vía `todayISO` mockeado o `vi.setSystemTime`); detalle muestra «Semana 2», «Comida libre», las alternativas con «o» y enlaza el plato; borrar navega a la lista y muestra el error si falla.

### Task 15: Asistente de importación
- **ACTION**: CREATE `ImportDietPage.tsx` (+ test) y `import/PasteStep.tsx`, `ReviewStep.tsx`, `ProblemsPanel.tsx`, `NewDishEditor.tsx`, `NewFoodEditor.tsx`.
- **IMPLEMENT**:
  - **ImportDietPage** (orquesta, sin lógica de negocio): carga en paralelo `fetchFoods`, `fetchDishes`, `fetchDiets` (patrón `ignore`; error → `role="alert"` «No hemos podido preparar la importación. Vuelve a intentarlo en un momento.»). Estado: `text` (JSON pegado), `draft: ImportDraft | null`, `view: { kind: 'paste' } | { kind: 'review' } | { kind: 'dish'; id: string } | { kind: 'food'; id: string }`, `saving`, `error: FailureDetail | null`. `catalog = { foods, dishes }`.
    - «Revisar» (desde PasteStep): `parseDietText(text)`; errores → se pasan a PasteStep; ok → `setDraft(buildImportDraft(file, catalog, { today: todayISO(), hasPreviousDiet: diets.length > 0 }))` y `view = review`.
    - «Guardar dieta»: `toImportPayload(draft, catalog, diets.map(d => d.startsOn))` → error con campo; ok → `importDiet` → `navigate(dietPath(id))`; error → mostrar.
    - Al cambiar de vista, `window.scrollTo(0, 0)`.
  - **PasteStep** (`text`, `onTextChange`, `prompt`, `errors: string[]`, `onReview`): `PageHeader title="Importar dieta" subtitle="Tarda unos minutos."` con `BackLink` a Dietas. Card «1. Copia el prompt» (`CardTitle`) + «Llévalo a Gemini o ChatGPT junto al PDF o el Word de la dieta.» + `Button variant="outline"` con icono `Copy` «Copiar prompt» (`copyText`; aviso «Copiado» o «Mantén pulsado el texto de abajo para copiarlo» en `role="status"`) + `<details>` «Ver el prompt» con un `Textarea readOnly` (para copiar a mano; `onFocus` selecciona todo). Card «2. Pega la respuesta» + `Label`/`Textarea` «JSON de la dieta» (`spellCheck={false}`, `autoComplete="off"`, `aria-invalid` y `aria-describedby` al error) + `Button` primario «Revisar». Errores: `<div id role="alert">` con «La respuesta no encaja con la plantilla:» y `<ul>` de hasta 6 mensajes (+ «y {n} más.»), seguido de «Pídele a la IA que lo corrija con estos mensajes o pega otra respuesta.».
  - **ReviewStep** (`draft`, `catalog`, `onChange(draft)`, `onEditDish(id)`, `onEditFood(id)`, `onBack`, `onSave`, `saving`, `error`): `BackLink`-like botón «Volver a pegar» (no navega: `onBack`). `PageHeader title="Revisa la dieta" subtitle="{rotationWeeks} semana(s) · {n} comidas"` (n = bloques no libres).
    1. `Card` «Vigencia»: `Field` «Nombre» (`maxLength 80`), `Field type="date"` «Empieza el», `NativeSelect` «Primera comida» (opciones `MEAL_ORDER`) con `hint` «Las comidas de antes siguen con la dieta anterior.», `Segmented showLabel` «Semanas» (1 / 2) — errores enlazados por campo (`name`, `startsOn`).
    2. `ProblemsPanel` si `findProblems` no está vacío.
    3. «Platos nuevos ({n})» (solo los usados): por plato una `Card` compacta: nombre `text-section`; `summarizeDish` adaptado (nombres de alimento sacados de `allFoods`); badges `Badge` «Tanda» si `batchFriendly`, `Badge` de aviso (`bg-warning-soft text-warning-foreground`) «Revisar» si tiene `sources` pendientes o falla `validateDishDraft`; `Button variant="outline"` «Revisar plato» → `onEditDish`.
    4. «Alimentos nuevos ({n})»: `Card` por alimento con «{kcal} kcal · P {p} · H {h} · G {g}» `tabular-nums`, `Badge` tienda, botón «Revisar alimento» → `onEditFood`.
    5. «De tu biblioteca ({n})»: `Card` con texto «Se usan tal cual:» y la lista de nombres (`text-label text-muted-foreground`), sin acciones.
    6. «Comidas»: `Card` con una línea por comida de `MEAL_ORDER`: «Desayuno · 3 opciones, todos los días» / «Almuerzo · 14 días · 2 libres» (pluralizar bien).
    7. Error (`role="alert"`, enlazado al campo) + `Button` primario «Guardar dieta» («Guardando…»; deshabilitado mientras guarda). Si hay problemas, el botón sigue activo y al pulsarlo sale el error de `toImportPayload` y el foco va al panel.
  - **ProblemsPanel** (`problems`, `draft`, `catalog`, `onChange`): bloque aviso (`rounded-card bg-warning-soft p-3 text-warning-foreground`, icono `TriangleAlert`, `role="status"`) con «**Hay {n} nombre(s) que no encontramos.** Elige a qué corresponde cada uno.». Debajo, por problema, un `NativeSelect`: plato → «Plato «X»» con opciones platos del catálogo + nuevos; alimento → «Alimento «X»» con `allFoods` agrupados por categoría (como `IngredientEditor`); unidad → «Unidad «rodaja» de Calabacín» con «g» + unidades del alimento. Al elegir: `onChange(resolveXxx(...))`. Primera opción vacía «Elige…».
  - **NewDishEditor** (`dish`, `foods = allFoods(...)`, `onDone(draftActualizado)`, `onCancel`): botón «Volver a la revisión» arriba; `PageHeader title="Plato nuevo"`; `<form>` con `DishFields` y `Button` primario «Listo»: `validateDishDraft` → error con `role="alert"` + `focusInvalid`; ok → `onDone` con `sources` vaciado (el usuario lo ha revisado).
  - **NewFoodEditor**: igual con `FoodFields` y `validateFoodDraft`.
  - Actualizar el `draft` desde las sub-vistas reemplazando el plato/alimento por id (inmutable).
- **MIRROR**: PAGE_PATTERN; `DishFormPage` (error enlazado + `focusInvalid`); textos con tuteo breve.
- **GOTCHA**: mantener el `draft` en `ImportDietPage` (las sub-vistas no son rutas: así no se pierde al editar). Un plato nuevo editado puede cambiar de nombre: los elementos lo referencian por id, no hay que tocar nada más. `allFoods` debe recalcularse cuando cambia un alimento nuevo (nombre/categoría/unidades) para que `IngredientEditor` lo muestre. El `Textarea` del JSON con `font-sans` (una sola familia, regla de DESIGN.md). Teclado móvil: `inputMode` por defecto.
- **VALIDATE**: test de página con fixture: pegar JSON roto → mensajes; pegar fixture → revisión con «Platos nuevos (1)», «Alimentos nuevos (1)», «De tu biblioteca»; resolver el problema con el select; editar el plato nuevo y volver; guardar llama a `importDiet` con el payload y navega al detalle; error de la RPC se muestra.

### Task 16: Rutas y «Más»
- **ACTION**: UPDATE `paths.ts`, `router.tsx`, `MorePage.tsx` (+ test).
- **IMPLEMENT**: `ROUTES.diets: '/mas/dietas'`, `ROUTES.importDiet: '/mas/dietas/importar'`, `dietPath = (id) => \`${ROUTES.diets}/${id}\``. En el router, junto al catálogo (sin `RequireAdmin`): `mas/dietas`, `mas/dietas/importar` (antes de `:dietId`), `mas/dietas/:dietId`. En `MorePage`, sección «Cocina»: primera fila `LinkRow icon={ClipboardList} label="Dietas" to={ROUTES.diets}` + separador.
- **VALIDATE**: test de `MorePage` encuentra el enlace «Dietas»; `npm run typecheck`.

### Task 17: Fixture y E2E
- **ACTION**: CREATE `src/test/fixtures/dieta-ejemplo.json` y `e2e/diets.spec.ts`.
- **IMPLEMENT**:
  - **Fixture** (realista, con nombres exactos del catálogo inicial): `version 1`, `nombre "Dieta de ejemplo"`, `semanas 2`. Desayuno «todos los días» con 3 opciones (p. ej. «Tostada integral con tomate y pavo»: Pan integral 1 tostada [unidad nueva en `unidades_nuevas`: «tostada» 30 g si el catálogo no la tiene — comprobar en la migración], Tomate a gusto, Fiambre de pavo 98 % 2 loncha; «Yogur con avena»: Yogur alto en proteínas 1 ud, Copos de avena 30 g…). Media mañana y merienda «todos los días» con 2 opciones de alimentos (Manzana 1 ud si existe la unidad, si no en gramos…). Almuerzo y cena de lunes a domingo para las semanas 1 y 2 (28 + 28 bloques o al menos semana 1 completa y semana 2 completa), sábado cena `libre: true`, usando los platos «Lentejas con verduras y pollo», «Salmón a la plancha con patatas cocidas», «Faji-pizza integral» (existentes) y **un plato nuevo** «Pollo al curry con arroz» con receta en `platos_nuevos` (Pechuga de pollo proteína, Arroz basmati hidrato, Cebolla periférico 1 ud por tanda, **Leche de coco** periférico 50 g por ración con `cuenta_kcal`, **Curry en polvo** básico — alimento nuevo en `alimentos_nuevos`), una alternativa «o …» en algún almuerzo, y **un elemento con un nombre mal escrito** («Pechuga pollo») para que salga en «Para resolver».
  - **E2E** (`test('importa una dieta, resuelve un nombre, la ve vigente y reimporta reutilizando los platos')`): `signUp` + `createHousehold`; cargar el catálogo inicial (Más → Alimentos → «Cargar alimentos y platos»); Más → Dietas → vacío → «Importar dieta»; rellenar el textarea con el fixture (leído con `fs.readFileSync` desde `src/test/fixtures`); «Revisar»; ver «Platos nuevos (1)», «Alimentos nuevos (1)» y «Hay 1 nombre…»; elegir «Pechuga de pollo» en el select; «Guardar dieta» → detalle con «Dieta de ejemplo», «Semana 2», «Comida libre»; volver a Dietas → `Badge` «Vigente» o «Próxima» según la fecha (aceptar cualquiera de las dos con regex). Reimportar el mismo fixture: «Revisar» → **no** aparece «Platos nuevos» (el plato y el alimento ya existen) y aparece «Pollo al curry con arroz» en «De tu biblioteca»; cambiar «Empieza el» a otra fecha (+14 días); guardar → la lista muestra 2 dietas. Borrar una dieta desde su detalle.
  - Probar también a 390 px (viewport móvil de `playwright.config.ts`).
- **GOTCHA**: el E2E incrusta `.env.local` en el build; si cambia, parar el `vite preview` del puerto 4173. Los nombres del fixture deben existir **exactamente** en `20261101130100_starter_catalog.sql` (comprobar con `grep` antes de escribirlo); si «Pan integral» ya tiene la unidad «tostada», quitarla de `unidades_nuevas`.
- **VALIDATE**: `npm run test:e2e` (todo verde).

### Task 18: Documentación y cierre de UI
- **ACTION**: UPDATE `CLAUDE.md`; capturas; critique.
- **IMPLEMENT**:
  - `CLAUDE.md` → plantilla RLS: «SELECT con `is_household_member`; INSERT/UPDATE/DELETE con `is_household_member` si es un dato compartido de la casa (catálogo, dietas, stock, plan) o `is_household_admin` si es un ajuste global; datos de una persona con `private.can_edit_person`». Añadir: «Validación de JSON externo con zod 4 (`src/lib/dietSchema.ts`, mensajes en español con `z.config(z.locales.es())`)».
  - Capturas a 390 px en claro y oscuro de: Dietas (vacío y con dietas), Importar (paso 1 con errores), Revisión (con «Para resolver»), Plato nuevo, Detalle. Devolverlas en el mensaje final (las subsesiones no escriben en `.claude/`).
  - `/impeccable critique` de las pantallas nuevas (lo hace la subsesión B del flujo).
- **VALIDATE**: ver Validation Commands.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `parseDietText` fixture | `dieta-ejemplo.json` | `ok: true` | |
| `parseDietText` con vallas | «Aquí tienes:\n```json\n{…}\n```» | `ok: true` | ✔ |
| `parseDietText` vacío / roto / gigante | `''`, `'{'`, 300 kB | mensajes propios | ✔ |
| enums tolerantes | «Media Mañana», «Miércoles», «Proteína_Principal» | aceptados | ✔ |
| números con coma | `"cantidad": "1,5"` | 1.5 | ✔ |
| reglas de archivo | semana sin día, semana 2 con `semanas` 1, bloque repetido, libre con opciones, no libre sin opciones | issue con ruta «Comida N › …» | ✔ |
| elemento plato+alimento / plato con cantidad | — | issue | ✔ |
| `buildImportDraft` reutiliza platos | plato del archivo ya en catálogo | `reusedDishIds` y sin `NewDish` | |
| alimento nuevo duplicado | «pechuga de POLLO» | ignorado, se usa el existente | ✔ |
| unidad nueva en alimento existente | `unidades_nuevas` | `newUnits` | |
| nombres no encontrados | «Pechuga pollo» | `missingFood` + problema | |
| `resolveFood` | 3 apariciones | las 3 resueltas, inmutable | |
| unidad inexistente tras resolver | alimento elegido sin «rodaja» | problema `unit` | ✔ |
| `toImportPayload` | fixture resuelto | payload con foods/units/dishes/diet | |
| `toImportPayload` errores | nombre vacío, fecha inválida, fecha repetida, problemas, plato nuevo inválido, nombre de plato repetido | `failure` con campo | ✔ |
| platos/alimentos nuevos sin uso | no referenciados | descartados del payload | ✔ |
| `buildDietPrompt` | catálogo pequeño / sin platos | plantilla parseable, líneas de unidades, «(ninguno todavía)» | ✔ |
| `dietTimeline` | 0, 1, 3 dietas | estados y `endsOn` | ✔ |
| `rotationWeekOn` | semana 1/2/3 | 1, 2, 1 | ✔ |
| `formatItem` | plato, a gusto, unidad, gramos | textos | |
| fechas | fin de mes/año, domingo/lunes, 30 feb | correctos | ✔ |
| `catalogErrorMessage` | claves nuevas | mensajes | |
| `copyText` | sin API / ok / rechazo | `manual` / `copied` / `manual` | ✔ |
| Páginas | vacío, error, cargando, flujo completo, borrar | ver Task 14-15 | |

### Edge Cases Checklist
- [x] Empty input (texto vacío, dieta sin platos nuevos, catálogo vacío)
- [x] Maximum size input (200 kB, límites de arrays)
- [x] Invalid types (zod, enums, números en texto)
- [x] Concurrent access (dos miembros importan con la misma fecha → `diets_household_start_key`)
- [x] Network failure (errores de carga y de la RPC con `role="alert"`)
- [x] Permission denied (intruso: `not_member`, FK compuestas, RLS)

---

## Validation Commands

### Static Analysis
```bash
npm run typecheck
npm run lint
```
EXPECT: cero errores de tipos; oxlint sin avisos nuevos.

### Unit Tests
```bash
npm test
npm run test:coverage
```
EXPECT: todo verde; cobertura ≥ 80 % (el umbral lo exige la config).

### Database Validation
```bash
npm run db:reset
npm run db:test
npx supabase db lint
npm run db:types
```
EXPECT: migración aplicada, todos los pgTAP pasan, lint limpio, `database.ts` con `meal_type`, las 4 tablas y `import_diet`.

### Build
```bash
npm run build
```
EXPECT: build de producción sin errores.

### Browser Validation
```bash
npm run test:e2e
```
EXPECT: todos los E2E pasan (auth, perfiles, catálogo y dietas). Preview `dev` (`.claude/launch.json`) para las capturas a 390 px en claro y oscuro.

### Manual Validation
- [ ] Copiar el prompt desde el móvil y pegarlo en Gemini con una dieta real (PDF) y en ChatGPT con una en Word; el JSON resultante pasa la validación o los mensajes permiten pedir la corrección a la IA.
- [ ] Importar la dieta real de principio a fin en < 10 min (señal del PRD).
- [ ] Importar una segunda dieta real: los platos repetidos aparecen en «De tu biblioteca» sin revisarlos (señal del PRD).
- [ ] Borrar un plato usado por una dieta muestra «Lo usa alguna dieta. Borra la dieta antes.».
- [ ] La pareja (miembro) puede importar y borrar dietas.

---

## Acceptance Criteria
- [ ] Todas las tareas completadas
- [ ] Todas las validaciones pasan
- [ ] Tests escritos y pasando (unit, pgTAP, E2E)
- [ ] Sin errores de tipos ni de lint
- [ ] Coincide con el UX Design y `DESIGN.md` (390 px, claro y oscuro)
- [ ] Señal del PRD: la dieta de ejemplo se importa de principio a fin; al reimportar, los platos repetidos se reutilizan sin revisarlos

## Completion Checklist
- [ ] Código con los patrones descubiertos (Result, `catalogErrorMessage`, `ignore`, FK compuestas, políticas «Miembros…»)
- [ ] Errores en español y sin `throw` en la capa de datos
- [ ] Sin `console.*`
- [ ] Tests con `vi.hoisted` + `queryChain`
- [ ] Sin valores mágicos (constantes con nombre para límites)
- [ ] Inmutabilidad en todo el borrador (`dietImport`, `dietProblems`, `dietPayload`)
- [ ] `CLAUDE.md` actualizado
- [ ] Sin alcance añadido (ver NOT Building)
- [ ] Autocontenido — sin preguntas durante la implementación

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| La IA devuelve JSON que no encaja (nombres, enums, estructura) | A | M | Enums y números tolerantes; mensajes con ruta legible para pedir la corrección; «Para resolver» para nombres; plantilla y catálogo dentro del prompt |
| Dietas reales con estructuras no previstas (p. ej. «pre-entreno», cenas que se repiten por semana) | M | M | Modelo genérico de bloques; probar con 2–3 dietas reales en la validación manual; si aparece una comida nueva, ampliar el enum en una migración posterior |
| Asistente con mucho estado en una sola página | M | M | Lógica pura en `dietImport`/`dietProblems`/`dietPayload` con tests; la página solo orquesta; sub-vistas por estado y no por ruta |
| Embedding PostgREST ambiguo en `fetchDiet` | B | M | Constraints con nombre; `tabla!constraint(...)` si aparece PGRST201; probar contra la base local |
| Prompt largo con todo el catálogo | B | B | ≈ 10 kB; dentro de lo que aceptan Gemini y ChatGPT gratis |
| Archivos > 400 líneas en el asistente | M | B | Partido en `import/*`; extraer más si se pasa de 300 líneas |
| Base local compartida entre worktrees | M | M | Solo la subsesión que implementa (A) o la de fixes (D) lanza `db:reset` |
| Zod 4 locales con otra API | B | B | Fallback `import { es } from 'zod/locales'` |

## Notes
- La fase 5 leerá `diet_slots`/`diet_options`/`diet_option_items` (elementos con plato → escalar sus principales; con alimento → cantidad fija que se reparte primero, PRD «Reparto entre comidas»). La fase 6 usará `starts_on`, `first_meal`, `rotationWeekOn` y la regla «el bloque del día manda sobre el de todos los días»; la opción por defecto es la de `position` 0.
- `import_diet` reutiliza las columnas de `save_food`/`save_dish` pero con ids del cliente; si cambian las columnas del catálogo, cambiar las tres funciones.
- No hay fases en paralelo con esta (PRD: Parallel «-»), así que no hay conflictos previstos en `router.tsx`, `paths.ts`, `database.ts` ni en los timestamps de migraciones.
- Trabajo en la rama `feat/importacion-dieta` (creada desde `master` actualizado a `4caf673`).

## Ampliación 02-11-2026: pasos breves de los platos

Decidido con el usuario durante la implementación (PRD: «Resolved Questions» → «Receta a mano al cocinar» y fila «Ficha de cocina» del Decisions Log). Se aplica en la ronda de fixes de esta fase, antes de cerrarla; la ficha que los muestra es de la fase 5.

- **Base de datos**: columna `steps text[] not null default '{}'` en `public.dishes`, añadida en la migración de esta fase (`20261101140000_diets.sql`, aún sin commitear) con `alter table`, no en la de catálogo ya publicada. Check: como mucho 8 pasos y cada uno ≤ 200 caracteres (constantes con nombre en el cliente, mismos límites en el check). `import_diet` inserta `steps` desde `payload->'dishes'`; `save_dish` (fase 3) también los acepta y guarda para poder editarlos desde la biblioteca. Regenerar `src/types/database.ts` (`npm run db:types`).
- **Esquema JSON** (`dietSchema.ts`): `platos_nuevos[].pasos` opcional, array de 0–8 strings no vacíos y recortados (`trim`), ≤ 200 caracteres cada uno; ausente = `[]`. Mensajes de error en español con la ruta legible, como el resto.
- **Prompt** (`dietPrompt.ts`): en la regla de `platos_nuevos`, añadir «Incluye `pasos`: de 3 a 6 frases cortas en imperativo para cocinarlo en casa (sin cantidades: la app las calcula)». Actualizar la plantilla de ejemplo con un plato con `pasos`.
- **Borrador y payload** (`dietImport.ts`, `dietPayload.ts`): el plato nuevo lleva `steps: readonly string[]`; inmutable como el resto.
- **Revisión** (`NewDishEditor.tsx`) y **biblioteca** (`DishFields.tsx` / `DishFormPage.tsx`): lista editable de pasos (añadir, editar, quitar; textos ≤ 200 caracteres), con el mismo patrón visual que los ingredientes y los tokens de `DESIGN.md`.
- **Fixture y tests**: el plato nuevo «Pollo al curry con arroz» del fixture lleva 4 pasos; tests de esquema (pasos ausentes → `[]`, demasiados, vacíos, demasiado largos), de payload (los pasos llegan a `dishes`) y pgTAP del check de `steps`.
- **Aceptación añadida**: un plato nuevo importado con `pasos` los guarda y se ven y editan en la biblioteca; un plato que ya existía no cambia sus pasos al reimportar.

## Ampliación 02-11-2026 (2): rotación de 1 a 4 semanas

Decidido con el usuario: una dieta puede traer 3 semanas (o 4). Hoy todo está fijado a 1–2. Se aplica en la misma ronda de fixes.

- **Constante única** `MAX_ROTATION_WEEKS = 4` (cliente) y el mismo límite en la base: `check (rotation_weeks between 1 and 4)` en `20261101140000_diets.sql`, y `import_diet` validando `semana`/`rotation_weeks` contra ese rango.
- **Tipo**: `RotationWeek` deja de ser `1 | 2`; pasa a `number` validado (o unión 1–4 derivada de la constante), sin casts sueltos (`diets.ts`, `dietImport.ts`).
- **Esquema** (`dietSchema.ts`): `semanas` y `semana` enteros 1..`MAX_ROTATION_WEEKS` (respetando la tolerancia actual de números como texto); mensajes de error sin el «1 o 2» fijo.
- **Prompt** (`dietPrompt.ts:86`): «un bloque por `semana` (1 a N) … `semanas`: el número de semanas distintas que trae la dieta (1 a 4); si todas las semanas son iguales, 1».
- **Payload** (`dietPayload.ts:109`): mensaje genérico, p. ej. «La dieta tiene la semana {n}: amplíala a {n} semanas.», sin «2» literal.
- **Revisión**: el selector de semanas ofrece 1–4 (si es un `NativeSelect` o segmentado, que quepa a 390 px).
- **Tests**: esquema (3 y 4 válidas, 5 rechazada, `semana` > `semanas` rechazada), payload, `rotationWeekOn` con 3 semanas (p. ej. semana 3 → vuelve a 1), pgTAP del nuevo check. Fixture: añadir un caso de 3 semanas en un test de esquema (no hace falta cambiar el fixture realista de 2).
- **Aceptación añadida**: una dieta de 3 semanas se importa y el detalle muestra las 3 semanas; `rotationWeekOn` alterna 1→2→3→1.

## Ampliación 02-11-2026 (3): varias principales por plato con reparto en %

Decidido con el usuario al probar una dieta real: hay platos con dos fuentes principales de proteína (revuelto de huevo y gambas, noodles con gambones y huevo) o de hidrato. Se permite más de una principal por tipo; cada una lleva el **porcentaje** del macro que aporta, la IA propone el % que hace coherente la receta y el usuario lo corrige en el plato. Se aplica en la misma ronda de fixes, antes del commit.

- **Base de datos** (en `20261101140000_diets.sql`, sin commitear; la migración del catálogo ya está publicada y no se toca):
  - `drop index public.dish_ingredients_one_main_protein; drop index public.dish_ingredients_one_main_carb;`
  - `alter table public.dish_ingredients add column share_pct numeric(5,2) not null default 100 check (share_pct > 0 and share_pct <= 100);` — porcentaje de la proteína (o del hidrato) del plato que aporta ese ingrediente; solo cuenta en `main_protein`/`main_carb` (en el resto se queda en 100 y se ignora). El default 100 deja válidos los platos existentes y el catálogo inicial sin tocar `load_starter_catalog`.
  - `save_dish` e `import_diet` guardan `share_pct` (ausente → 100) y comprueban por plato que, para cada papel principal presente, la suma de `share_pct` es 100 (tolerancia ±0,5) → si no, `raise exception 'invalid_shares'`.
  - `catalogErrors`: quitar las claves `dish_ingredients_one_main_*` y añadir `invalid_shares` → «Los porcentajes de las principales tienen que sumar 100.».
- **Cliente — biblioteca y revisión** (`dishes.ts`, `IngredientEditor.tsx`, `DishFields.tsx`):
  - `IngredientDraft.share: string` y `DishIngredient.share: number` (columna `share_pct` en `DISH_COLUMNS`).
  - `validateDishDraft`: fuera «Solo puede haber una…»; para cada papel principal con 2+ ingredientes, cada % entre 1 y 100 y la suma 100 (±0,5) → «Los porcentajes de la proteína principal suman {n} %: tienen que sumar 100.» (`ingredients`). Con una sola principal de un tipo, se guarda 100 sin preguntar.
  - `IngredientEditor`: si hay 2+ principales del mismo tipo, cada una muestra un campo «% de la proteína» / «% del hidrato» (`inputMode="decimal"`, `tabular-nums`) y el bloque de ingredientes ofrece «Repartir a partes iguales» para ese tipo. Con una sola principal no se ve el campo. Al añadir o quitar una principal se reparte a partes iguales si los % dejan de sumar 100.
  - `summarizeDish`: con varias principales las muestra todas («Huevo 40 % · Gambas peladas 60 % · 2 más» o solo nombres si cabe mejor; decidir con `DESIGN.md`).
- **Esquema JSON** (`dietSchema.ts`): quitar la regla de una principal; `ingredientes[].porcentaje` opcional (número 1–100, tolerante a texto). Por plato y tipo: si ningún principal trae `porcentaje` → reparto a partes iguales al construir el borrador; si unos sí y otros no, o no suman 100 (±0,5) → issue «Los porcentajes de la proteína principal tienen que sumar 100.» con ruta del plato.
- **Prompt** (`dietPrompt.ts`): «Si el plato tiene varias fuentes principales de proteína (o de hidrato), ponlas todas como principales y da a cada una `porcentaje`: la parte de la proteína (o del hidrato) del plato que aporta, según lo que sea coherente en esa receta (p. ej. revuelto de huevo y gambas: huevo 40, gambas 60). Los porcentajes de cada tipo suman 100. Con una sola principal no hace falta.» Actualizar la plantilla con un plato de dos proteínas.
- **Borrador y payload** (`dietImport.ts`, `dietPayload.ts`): `share` en los ingredientes (texto con coma como `amount`), `share_pct` en el payload.
- **Tests**: esquema (dos principales sin % → válido y reparto igual; 40/60 válido; 40/50 rechazado; mezcla con y sin %), `validateDishDraft`, `IngredientEditor`/`DishFormPage` (campo visible solo con 2+, «Repartir a partes iguales»), payload, pgTAP (`save_dish` e `import_diet` con 60/40 ok, 60/30 → `invalid_shares`, plato del catálogo inicial con `share_pct` 100), fixture: el revuelto o un plato nuevo con dos proteínas y %.
- **Fase 5** (nota para su plan): los gramos de cada principal = objetivo del macro de la comida × `share_pct` / 100 ÷ macro por gramo del alimento; el máximo por ración (`max_serving_g`) y el batido se aplican sobre la suma de proteína de las principales.
- **Aceptación añadida**: el JSON de la dieta real con «Revuelto de espárragos con huevo y gambas» (dos proteínas principales) se importa; el plato muestra los dos % y se pueden editar en la biblioteca.

## Ampliación 02-11-2026 (4): rango por ración de los principales de cada plato

Decidido con el usuario tras calcular platos de cuchara reales: sin topes, cuadrar los hidratos da 157 g de lentejas o 165 g de garbanzos **en crudo** por ración. La IA propone, al importar, un rango razonable por ración para cada principal **en ese plato** (el pollo de unas lentejas no es el de un pollo a la plancha). El motor que lo usa es de la fase 5 (PRD «Resolved Questions» → «Cantidades incoherentes en platos de cuchara»); aquí solo se genera, valida, revisa y guarda. Misma ronda de fixes.

- **Base de datos**: `min_amount numeric` y `max_amount numeric` (nullable, en gramos del alimento tal como está en el catálogo: legumbres y arroz en crudo) en `public.dish_ingredients`, en la migración de esta fase. Checks: solo con `role in ('main_protein','main_carb')`; `min_amount > 0`; `max_amount >= min_amount`; tope de cordura (constante con nombre, p. ej. ≤ 1000 g). `import_diet` y `save_dish` los guardan. Regenerar tipos.
- **Catálogo inicial**: los platos del catálogo inicial no tienen rango. Rellenarlos con la misma vía que los datos de referencia (RPC idempotente en una migración, ver `CLAUDE.md`), con valores razonables en crudo, p. ej. lentejas/garbanzos 60–90 g, arroz 60–90 g, pechuga de pollo 100–200 g en guisos, sepia 120–250 g. Si complica la ronda, dejar los del catálogo inicial vacíos y anotarlo para la fase 5 (que usará máximo del alimento → rango por categoría como respaldo).
- **Esquema JSON**: en cada principal de `platos_nuevos[].ingredientes`, `racion_min_g` y `racion_max_g` opcionales (números > 0, tolerando texto numérico como el resto; `max >= min`); en periféricos/básicos se rechazan con un mensaje claro.
- **Prompt**: «Para la `proteina_principal` y el `hidrato_principal` añade `racion_min_g` y `racion_max_g`: lo que comería un adulto en una ración normal de ese plato, en gramos en crudo (legumbres, arroz y pasta en seco)». Plantilla de ejemplo actualizada.
- **Borrador, payload y editores** (`NewDishEditor`, `DishFields`/`DishFormPage`): dos campos «mín. g» / «máx. g» junto a cada principal, `inputMode="decimal"`, `tabular-nums`, tokens de `DESIGN.md`; inmutable.
- **Tests**: esquema (rangos válidos, `max < min`, rango en un periférico), payload, pgTAP de los checks; fixture: «Pollo al curry con arroz» con rangos (pollo 120–200, arroz 60–90).
- **Aceptación añadida**: un plato nuevo importado guarda los rangos de sus principales y se editan en la biblioteca.

## Ampliación 02-11-2026 (5): ajustes del prompt tras probar una dieta real

Al pasar por la app el JSON que Gemini/ChatGPT generó con una dieta real, la IA interpretó mal varias cosas que la validación no puede detectar. Se corrigen con reglas nuevas en `dietPrompt.ts` (y sus tests: cada regla aparece en el prompt). Misma ronda de fixes, después de las ampliaciones (3) y (4), que también tocan el prompt.

- **Alternativas dentro de una frase**: «filete de ternera **o** de pavo», «pollo asado **o** paella», «con huevo duro **o** pollo» → opciones separadas del mismo bloque, cada una con su plato o sus alimentos. No fundirlas en una sola opción ni quedarse solo con la primera.
- **Respetar el tipo exacto del alimento**: si la dieta dice pan integral o de centeno, usar «Pan integral» / «Pan de centeno» de la lista aunque la unidad casera no exista en ese alimento (declararla en `unidades_nuevas`); nunca cambiar a otro alimento porque ya tenga la unidad.
- **Bebidas sin calorías** (café solo, té, infusiones, agua): `cantidad` null. Si la dieta permite leche en el café, la leche es otro elemento con su cantidad.
- **Desglosar lo que la dieta desglosa**: «1 yema y 2 claras» → Huevo 1 ud + Claras de huevo 2 claras (unidad nueva si hace falta), no 3 huevos.
- **El plato contiene lo que lo nombra**: el alimento que da nombre al plato (el falafel del «Falafel con salsa de yogur») es siempre un ingrediente; si es la fuente de proteína o de hidrato del plato, va como principal. Un plato puede quedarse sin proteína principal si de verdad no la tiene: la app lo compensa con el batido y con las demás comidas, así que no hay que inventarla.
- **Cantidades por ración realistas**: los periféricos de ensalada y verdura van en gramos por ración (lechuga 50–80 g, no «1 ud» de una lechuga entera) o por tanda si se cocinan para varios días.
- **Tests**: el prompt contiene cada regla nueva; la plantilla de ejemplo sigue pasando el esquema.
