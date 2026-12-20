# Plan: Planificación semanal (opciones por día, «fuera» por persona, copiar semana y tandas)

## Summary
Sexta fase del PRD: decidir qué se come cada día entre las opciones de la dieta. La pestaña **Plan** (hoy un marcador de posición) pasa a ser un calendario semanal: para cada día y comida muestra la dieta vigente (con el **solape del lunes** resuelto por la vigencia de la fase 4), deja **elegir opción/alternativa** (por defecto la primera, sin tocar nada), marcar a **cada persona «fuera»**, **copiar las elecciones de otra semana** y **aceptar tandas** cuando un plato apto para tanda se repite. Se guardan solo las desviaciones (elecciones explícitas, ausencias y tandas); todo lo demás lo resuelve una función pura que podrán reutilizar «Hoy» (fase 5) y la lista de la compra (fase 7).

## User Story
Como miembro de la casa (usuario 1 o su pareja), quiero elegir en un calendario semanal qué opción de la dieta comemos cada día, marcar las comidas que alguno hace fuera y aceptar las tandas que propone la app, para tener la semana planificada en menos de 5 minutos con el almuerzo del lunes cubierto.

## Problem → Solution
Hoy la dieta solo se ve en «Más → Dietas» como lista de opciones y la pestaña Plan es un marcador → la pestaña Plan resuelve, para cada (fecha, comida), qué dieta manda, qué bloque toca (semana de rotación + día, o «todos los días») y qué opción se come; guarda en `plan_choices`, `plan_away`, `cooking_batches` y `cooking_batch_meals` solo lo que el usuario cambia, y propone tandas de platos aptos repetidos en la semana.

## Metadata
- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 6 — Planificación semanal (en paralelo con la fase 5)
- **Estimated Files**: ~28 (≈20 nuevos con tests, 8 modificados)

---

## Decisiones de diseño (cerradas con el usuario el 02-11-2026)

1. **Opción por comida, compartida por los dos**: los dos comen lo mismo (PRD). Una elección es `(fecha, comida) → option_id`. Sin fila = **primera opción** del bloque (PRD: «por defecto la primera»). Así una semana sin tocar ya está planificada.
2. **«Fuera» por persona** (respuesta del usuario): `(fecha, comida, user_id)`. Cualquier miembro puede marcar a cualquiera (el plan es dato compartido, como planifica usuario 1 por los dos). Una comida libre (`is_free`) no se marca.
3. **Copiar semana** (respuesta del usuario, opción «Copiar semana»): en la semana que se planifica, «Copiar de…» + una de las 4 semanas anteriores. Copia la opción elegida de cada comida cuando **el bloque de origen y el de destino son el mismo** (`slot.id` igual): eso cubre los desayunos/medias mañanas/meriendas «todos los días» de la misma dieta (lunes→lunes, martes→martes…) y los almuerzos/cenas solo si es la misma semana de rotación de la misma dieta. **Lo marcado «fuera» no se copia**. No toca bloques con una sola opción ni comidas libres.
4. **Tandas confirmadas** (respuesta del usuario): la app propone la tanda; al aceptarla se guarda `cooking_batches` (plato, día de cocinar) + `cooking_batch_meals` (qué comidas cubre). Las **raciones** y **dónde va cada ración** no se guardan: se derivan (raciones = personas no ausentes en cada comida cubierta; ubicación por `dishes.fridge_days`). Así un «fuera» posterior ajusta las raciones solo. La fase 7 creará el stock de plato preparado a partir de esto.
5. **Propuesta de tanda**: dentro de la **semana visible** (lunes–domingo), un plato con `batch_friendly = true` que aparece en **≥ 2 comidas** con ≥ 1 ración y que no están ya en una tanda. Día de cocinar por defecto = el de la primera comida; se puede adelantar hasta 2 días. Ubicación de cada ración: el mismo día que se cocina → «recién hecha»; si `daysBetween(cook_on, fecha) < fridge_days` → nevera; si no → congelador.
6. **Solape entre dietas (lunes)**: no se guarda nada. Para cada (fecha, comida) manda la dieta con mayor `starts_on` tal que `starts_on < fecha` o (`starts_on = fecha` y la comida va igual o después de `first_meal` en `MEAL_ORDER`). Es la regla de vigencia de la fase 4. La tarjeta de una comida servida por una dieta anterior **en un día en que empieza otra** lleva la etiqueta «Dieta anterior».
7. **Bloque que toca**: semana de rotación con `rotationWeekOn(diet, fecha)` (fase 4) y día `isoWeekday(fecha)`; manda el bloque de ese (semana, día) y, si no hay, el de «todos los días» (regla documentada en el comentario de `diet_slots`). Sin bloque → esa comida no aparece ese día.
8. **Coherencia de tandas al cambiar el plan**: cuando una elección deja una comida de una tanda sin el plato de la tanda, la RPC `save_plan` la saca de la tanda en la misma transacción y borra la tanda si le quedan < 2 comidas. El cliente calcula qué comidas se rompen (función pura) porque solo él sabe cuál es la opción por defecto. Al leer, una comida de tanda cuyo plato ya no está (p. ej. se importó otra dieta) se ignora y la tanda con < 2 comidas válidas se muestra como «Ya no cuadra» con «Deshacer tanda».
9. **Permisos**: dato compartido de la casa → `private.is_household_member` en SELECT/INSERT/UPDATE/DELETE de las cuatro tablas (plantilla de `CLAUDE.md`).

---

## UX Design

Lectura obligatoria antes de tocar UI: `DESIGN.md` (recipientes, «Calabaza», «One Ring», «No-Eyebrow», «Name-Beside-Color», zonas táctiles ≥ 44 px, cifras tabulares) y `PRODUCT.md` (tuteo breve, los botones nombran la acción). Componentes a usar: `PageHeader` (con `action`), `Card`/`CardTitle`/`CardDescription`, `Badge`, `Button` (un primario por recipiente), `CheckboxRow`, `NativeSelect`, `BackButton`, `Loading`, `PersonDot` (solo en la leyenda de raciones si hace falta), iconos Lucide `ChevronLeft`/`ChevronRight`/`CookingPot`/`Copy`. Tokens: `rounded-card/inner/control`, `bg-secondary` para paneles internos, `text-display/title/section/body/label`, `tabular-nums` en raciones y fechas numéricas, `text-destructive` + `role="alert"` para errores. Nada de calabaza: una tanda propuesta es una sugerencia, no un aviso.

### Before
```
Plan
┌──────────────────────────────┐
│ Aquí armarás la semana de    │
│ comidas de los dos.          │
└──────────────────────────────┘
```

### After
```
Plan (semana)                               Revisar tanda (sub-vista)
┌──────────────────────────────────┐        ┌──────────────────────────────────┐
│ Plan                     [‹] [›] │        │ ‹ Volver al plan                 │
│ 2–8 nov · Dieta 3 nov, semana 1  │        │ Tanda de Pollo al curry con arroz│
│ [Lun][Mar][Mié][Jue][Vie][Sáb][Dom]       │ Cocinar el [Martes 3 nov      ▾] │
│   2    3    4    5    6    7    8 │        │ Comidas                          │
│ ┌ 🍲 Pollo al curry con arroz ──┐ │        │ ☑ Mar 3 · Almuerzo · 2 raciones  │
│ │ Sale 4 veces esta semana.     │ │        │ ☑ Mié 4 · Cena · 1 ración        │
│ │ [Preparar tanda]              │ │        │ ☑ Sáb 7 · Almuerzo · 2 raciones  │
│ └───────────────────────────────┘ │        │ ☐ Dom 8 · Cena · 2 raciones      │
│ ┌ Tandas ───────────────────────┐ │        │ ┌ 5 raciones ──────────────────┐ │
│ │ Lentejas con verduras y pollo │ │        │ │ 2 recién hechas · 1 a la     │ │
│ │ Se cocina el lun 2 · 4 rac.   │ │        │ │ nevera · 2 al congelador     │ │
│ │ [Deshacer tanda]              │ │        │ └──────────────────────────────┘ │
│ └───────────────────────────────┘ │        │ [Guardar tanda]                  │
│ Lunes 2                           │        └──────────────────────────────────┘
│ ┌ Desayuno ─────────────────────┐ │
│ │ ◉ Tostada integral con tomate…│ │        Semana sin dieta
│ │ ○ Yogur con avena             │ │        ┌──────────────────────────────────┐
│ │ ○ Yogur con plátano           │ │        │ No hay dieta para esta semana    │
│ │ ☐ usuario 1 fuera ☐ usuario 2 fuera    │ │        │ Importa la dieta para planificar.│
│ └───────────────────────────────┘ │        │ [Importar dieta]                 │
│ ┌ Almuerzo     [Dieta anterior] ┐ │        └──────────────────────────────────┘
│ │ Lentejas con verduras y pollo │ │
│ │ [Tanda]                       │ │
│ │ ☐ usuario 1 fuera ☐ usuario 2 fuera    │ │
│ └───────────────────────────────┘ │
│ ┌ Cena ─────────────────────────┐ │
│ │ Comida libre                  │ │
│ └───────────────────────────────┘ │
│ [⧉ Copiar de otra semana]         │
│   Semana [26 oct – 1 nov ▾] [Copiar]
└──────────────────────────────────┘
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Pestaña Plan (`/plan`) | Marcador | Semana actual con tira de días, comidas del día elegido y propuestas de tanda | Semana en `?semana=YYYY-MM-DD` (lunes); día elegido en estado local (hoy si cae en la semana, si no el lunes) |
| `[‹]` / `[›]` | — | Semana anterior / siguiente | Botones de icono 44 px con `aria-label` «Semana anterior» / «Semana siguiente» |
| Tira de días | — | 7 botones `aria-pressed` «Lun 2»… | Lector: «Lunes 2 de noviembre» (`sr-only`) |
| Elegir opción | — | Radios dentro de `fieldset` con `legend` = comida | Guardado inmediato y optimista; si falla, vuelve atrás y muestra el error |
| «Fuera» | — | `CheckboxRow` «{nombre} fuera» por miembro, en dos columnas | Oculto en comidas libres |
| Propuesta de tanda | — | Tarjeta por plato → sub-vista «Revisar tanda» → «Guardar tanda» | La sub-vista sustituye el contenido, como en `ImportDietPage` |
| Tandas guardadas | — | Sección «Tandas» con «Deshacer tanda»; etiqueta «Tanda» en las comidas cubiertas | Una tanda que ya no cuadra lo dice y solo ofrece deshacer |
| Copiar | — | «Copiar de otra semana» → `NativeSelect` con las 4 semanas anteriores → «Copiar» | Mensaje `role="status"`: «Copiadas 12 elecciones.» o «No había nada que copiar.» |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | all | Tokens y reglas visuales (obligatorio en fases de UI) |
| P0 | `PRODUCT.md` | all | Voz, usuarios, ritual semanal |
| P0 | `CLAUDE.md` | all | Comandos, puertos 563xx, plantilla RLS, happy-dom, shadcn por `node node_modules/shadcn/...` |
| P0 | `supabase/migrations/20261101140000_diets.sql` | all | Tablas `diets`/`diet_slots`/`diet_options`, FK compuestas, políticas «Miembros…», RPC `import_diet` (patrón a copiar) |
| P0 | `src/lib/diets.ts` | all | Tipos `Diet`, `DietSlot`, `DietOption`, `DietItem`, `DietSummary`; `fetchDiets`, `fetchDiet`, `rotationWeekOn`, `dietTimeline` |
| P0 | `src/lib/dates.ts`, `src/lib/dietLabels.ts` | all | `addDays`, `daysBetween`, `isoWeekday`, `mondayOf`, `todayISO`, `formatDay`; `MEAL_ORDER`, `MEAL_LABEL`, `WEEKDAY_LABEL`, `WEEKDAY_SHORT` |
| P0 | `src/pages/diets/DietDetailPage.tsx`, `src/pages/diets/DietSchedule.tsx` | all | Patrón de página con carga + `ignore`, y cómo se pintan opciones |
| P1 | `src/pages/diets/ImportDietPage.tsx` | 50-120 | Patrón de sub-vistas con `useState<View>` y `BackButton` |
| P1 | `src/lib/dishes.ts` | 25-135 | `Dish` (`batchFriendly`, `fridgeDays`) y `fetchDishes` |
| P1 | `src/lib/household.ts` | 1-80 | `Member` (`userId`, `displayName`, `color`) y `fetchMembers` |
| P1 | `src/lib/catalogErrors.ts` | all | `KNOWN_ERRORS`, `catalogErrorMessage`, constantes `SAVE_FAILED`/`LOAD_FAILED` |
| P1 | `src/components/CheckboxRow.tsx`, `NativeSelect.tsx`, `PageHeader.tsx`, `BackLink.tsx` | all | Componentes a reutilizar |
| P1 | `supabase/tests/diets_rls.test.sql` | 1-80 | Patrón pgTAP (`pg_temp.login`, ids deterministas, payload de dieta) |
| P1 | `src/lib/diets.test.ts`, `src/pages/diets/DietDetailPage.test.tsx` | 1-80 | Patrón de tests (`vi.hoisted`, `queryChain`, `createMemoryRouter`, mocks con `importOriginal`) |
| P1 | `e2e/diets.spec.ts`, `e2e/helpers.ts` | all | E2E: alta, casa, catálogo inicial, importar fixture |
| P2 | `src/test/fixtures/dieta-ejemplo.json` | all | Fixture: 2 semanas; «Pollo al curry con arroz» (apto para tanda) sale en semana 1 el mar (almuerzo), mié (cena), sáb (almuerzo), dom (cena) y como 2.ª opción del almuerzo del lunes; cena del sábado libre |
| P2 | `src/routes/router.tsx`, `src/routes/paths.ts` | all | Ruta `plan` (hoy `PlaceholderPage`) |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| PostgREST upsert | https://supabase.com/docs/reference/javascript/upsert | No hace falta: las elecciones van por RPC (`on conflict … do update` en SQL) |
| PostgREST filtros de rango | https://supabase.com/docs/reference/javascript/gte | `.gte('plan_date', monday).lte('plan_date', sunday)` |
| `fieldset`/`legend` con radios | WAI-ARIA APG Radio Group | Radios nativos en un `fieldset` con `legend` visible; no hace falta `role="radiogroup"` |

No se necesita más investigación externa: la fase usa patrones internos ya establecidos.

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/diets.ts:9-35 — tipos de dominio en camelCase, filas en snake_case (XxxRow), constantes con nombre
export type DietSummary = { id: string; name: string; startsOn: string; firstMeal: MealType; rotationWeeks: RotationWeek }
const GONE_MESSAGE = 'Ya no existe. Vuelve a la lista y recarga.'
const DAYS_PER_WEEK = 7
```
Archivos: `src/lib/<dominio>.ts` (+ `.test.ts` al lado), páginas en `src/pages/<área>/<Nombre>Page.tsx` con sus piezas al lado, migración `YYYYMMDDHHMMSS_<tema>.sql`, pgTAP `<tema>_rls.test.sql`.

### ERROR_HANDLING
```ts
// SOURCE: src/lib/result.ts — nunca throw en la capa de datos
export const failure = (message: string, field?: string): Failure => (...)
export const success = <T>(data: T): Result<T> => ({ data, error: null })

// SOURCE: src/lib/diets.ts:131-135 — RPC → mensaje traducido
export async function importDiet(householdId: string, payload: ImportPayload): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('import_diet', { hid: householdId, payload })
  return error ? failure(importErrorMessage(error)) : { data, error: null }
}
// SOURCE: src/lib/catalogErrors.ts:9-25 — claves cortas de RPC o nombres de constraint
const KNOWN_ERRORS: ReadonlyArray<readonly [string, string]> = [['not_member', '…'], ['invalid_diet', '…'], …]
```
UI: `<p role="alert" className="text-body text-destructive">{error}</p>`.

### LOGGING_PATTERN
No hay logging en cliente: `console.*` prohibido. Los errores se muestran al usuario.

### REPOSITORY_PATTERN
```ts
// SOURCE: src/lib/diets.ts:115-129 — columnas explícitas, mapeo Row → dominio, borrar comprobando que existía
export async function fetchDiets(householdId: string): Promise<Result<DietSummary[]>> {
  const { data, error } = await supabase.from('diets').select(DIET_COLUMNS).eq('household_id', householdId).order('starts_on', { ascending: false })
  if (error) return failure(error.message)
  return { data: (data as unknown as SummaryRow[]).map(toSummary), error: null }
}
export async function deleteDiet(dietId: string): Promise<Result<null>> {
  const { data, error } = await supabase.from('diets').delete().eq('id', dietId).select('id')
  if (error) return failure(catalogErrorMessage(error, DELETE_FAILED))
  if (data.length === 0) return failure(GONE_MESSAGE)
  return { data: null, error: null }
}
```

### SERVICE_PATTERN (RPC atómica, SQL)
```sql
-- SOURCE: supabase/migrations/20261101140000_diets.sql:184-200
create function public.import_diet(hid uuid, payload jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare … begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  …
end; $$;
revoke execute on function public.import_diet(uuid, jsonb) from public, anon;
grant execute on function public.import_diet(uuid, jsonb) to authenticated;
```

### PAGE_PATTERN
```tsx
// SOURCE: src/pages/diets/DietDetailPage.tsx:17-50 — householdId de useAuth, carga con bandera ignore, errores con role=alert
const auth = useAuth()
const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
useEffect(() => {
  if (!householdId) return
  let ignore = false
  fetchDiet(dietId).then(({ data, error }) => { if (ignore) return; … })
  return () => { ignore = true }
}, [householdId, dietId])
if (!householdId) return null
if (loadError) return <p role="alert" className="text-body text-destructive">{loadError}</p>
if (!diet) return <Loading />
```

### TEST_STRUCTURE
```ts
// SOURCE: src/lib/diets.test.ts:1-22
const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))
function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'order', 'delete', 'maybeSingle']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}
// Añadir 'gte', 'lte', 'insert', 'in' a la lista de métodos en los tests nuevos.

// SOURCE: src/pages/diets/DietDetailPage.test.tsx:1-20 — mocks de useAuth y de la capa de datos con importOriginal
const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchDiet: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/diets', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/diets')>()), fetchDiet: mocks.fetchDiet }))
```
```sql
-- SOURCE: supabase/tests/diets_rls.test.sql:1-15 — usuarios, login por jwt claims, ids deterministas
begin; create extension if not exists pgtap with schema extensions; select plan(N);
create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true); $$;
```

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261102170000_meal_plan.sql` | CREATE | `plan_choices`, `plan_away`, `cooking_batches`, `cooking_batch_meals`, RLS, RPC `save_plan` y `create_cooking_batch` |
| `supabase/tests/meal_plan_rls.test.sql` | CREATE | RLS, aislamiento entre casas, FK compuestas, RPC, cascadas |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/dates.ts` (+ test) | UPDATE | `formatWeekRange` («2–8 nov», «27 oct – 2 nov») y `formatDayLong` («Martes 3 nov») |
| `src/lib/catalogErrors.ts` (+ test) | UPDATE | Claves `invalid_choice`, `invalid_batch`, `cooking_batch_meals_pkey`, `plan_away_member_fkey`, `plan_choices_option_fkey` |
| `src/lib/planResolve.ts` (+ test) | CREATE | Puro: `weekDates`, `dietFor`, `slotFor`, `resolveWeek`, `relevantDietIds` |
| `src/lib/planBatches.ts` (+ test) | CREATE | Puro: `mealServings`, `proposeBatches`, `batchSummary`, `cookDayOptions`, `batchMealsBrokenBy` |
| `src/lib/planCopy.ts` (+ test) | CREATE | Puro: `copyWeekChoices`, `copySourceWeeks` |
| `src/lib/plan.ts` (+ test) | CREATE | Datos: `fetchPlanRecords`, `savePlan`, `setAway`, `createBatch`, `deleteBatch` |
| `src/lib/planWeek.ts` (+ test) | CREATE | `loadPlanWeek`: junta dietas, registros, miembros y platos y devuelve la semana resuelta |
| `src/pages/plan/PlanPage.tsx` (+ test) | CREATE | Orquesta semana, día, sub-vista de tanda, guardado optimista y errores |
| `src/pages/plan/DayStrip.tsx` | CREATE | Tira de 7 días |
| `src/pages/plan/PlanMealCard.tsx` | CREATE | Una comida: radios, etiquetas, «fuera» |
| `src/pages/plan/BatchSection.tsx` | CREATE | Propuestas + tandas guardadas |
| `src/pages/plan/BatchEditor.tsx` | CREATE | Sub-vista «Revisar tanda» |
| `src/pages/plan/CopyWeek.tsx` | CREATE | «Copiar de otra semana» |
| `src/routes/router.tsx` | UPDATE | `plan` → `<PlanPage />` |
| `e2e/plan.spec.ts` | CREATE | Planificar una semana de principio a fin |
| `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md` | UPDATE | Fase 6 → in-progress + enlace (hecho al crear el plan) |

## NOT Building

- Cantidades, gramos, kcal y la vista «Hoy» (fase 5). Plan solo dice **qué** se come.
- Stock de platos preparados, raciones sobrantes como stock y lista de la compra (fase 7). Aquí solo se guarda la tanda y se **muestra** dónde iría cada ración.
- Elegir opciones distintas por persona (comen lo mismo; solo «fuera» es por persona).
- Tandas que crucen semanas (la propuesta mira solo la semana visible) y descartar propuestas de forma persistente (la tarjeta sigue ahí hasta que se acepta o cambia el plan).
- Copiar entre dietas distintas por nombre de opción (solo mismo bloque, `slot.id`) y copiar lo marcado «fuera».
- Editar la dieta o sus opciones desde el plan.
- Estimación de kcal de comidas fuera (es de la confirmación, fase 9).
- Arrastrar y soltar, vista de mes o vista de semana en tabla.
- Planificar la comida libre del sábado (PRD: fuera de alcance).

---

## Step-by-Step Tasks

### Task 1: Migración `20261102170000_meal_plan.sql`
- **ACTION**: CREATE `supabase/migrations/20261102170000_meal_plan.sql`. Timestamp elegido para no chocar con la fase 5 en paralelo (ver Risks).
- **IMPLEMENT** (SQL completo; cabecera de comentario en el estilo de `20261101140000_diets.sql`):
```sql
-- Fase 6: planificación semanal. Solo se guardan las desviaciones: la opción elegida de una comida
-- (sin fila = la primera del bloque), quién come fuera y las tandas aceptadas. Qué dieta y qué bloque
-- tocan cada día lo calcula la app con la vigencia de la fase 4 (src/lib/planResolve.ts).
--
-- Regla de permisos: dato compartido de la casa → lo escribe cualquier miembro.

create table public.plan_choices (
  household_id uuid not null references public.households (id) on delete cascade,
  plan_date date not null,
  meal public.meal_type not null,
  option_id uuid not null,
  updated_at timestamptz not null default now(),
  primary key (household_id, plan_date, meal),
  -- Si se borra la dieta, sus elecciones desaparecen y la comida vuelve a la opción por defecto.
  constraint plan_choices_option_fkey foreign key (household_id, option_id)
    references public.diet_options (household_id, id) on delete cascade
);
create index plan_choices_option_idx on public.plan_choices (household_id, option_id);

create table public.plan_away (
  household_id uuid not null references public.households (id) on delete cascade,
  plan_date date not null,
  meal public.meal_type not null,
  user_id uuid not null,
  primary key (household_id, plan_date, meal, user_id),
  constraint plan_away_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade
);
create index plan_away_member_idx on public.plan_away (household_id, user_id);

create table public.cooking_batches (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  dish_id uuid not null,
  cook_on date not null,
  created_at timestamptz not null default now(),
  constraint cooking_batches_household_id_key unique (household_id, id),
  -- NO ACTION, como diet_option_items_dish_fkey: un plato con tanda no se borra.
  constraint cooking_batches_dish_fkey foreign key (household_id, dish_id)
    references public.dishes (household_id, id)
);
create index cooking_batches_dish_idx on public.cooking_batches (household_id, dish_id);

-- Una comida está como mucho en una tanda (la clave primaria lo garantiza).
create table public.cooking_batch_meals (
  household_id uuid not null references public.households (id) on delete cascade,
  batch_id uuid not null,
  plan_date date not null,
  meal public.meal_type not null,
  primary key (household_id, plan_date, meal),
  constraint cooking_batch_meals_batch_fkey foreign key (household_id, batch_id)
    references public.cooking_batches (household_id, id) on delete cascade
);
create index cooking_batch_meals_batch_idx on public.cooking_batch_meals (household_id, batch_id);

alter table public.plan_choices enable row level security;
alter table public.plan_away enable row level security;
alter table public.cooking_batches enable row level security;
alter table public.cooking_batch_meals enable row level security;
```
  Después, para **cada una de las 4 tablas**, las 4 políticas como en `diets` (`"Miembros ven las elecciones"`/`"Miembros crean elecciones"`/`"Miembros editan elecciones"`/`"Miembros borran elecciones"`; ídem «las ausencias», «las tandas», «las comidas de tanda»), `to authenticated`, `(select private.is_household_member(household_id))` en `using` y `with check`. Luego `revoke all … from anon, authenticated;` y `grant select, insert, update, delete … to authenticated;` para las 4.

  RPC de elecciones (también la usa «Copiar»):
```sql
-- Guarda elecciones de opción y saca de su tanda las comidas que dejan de llevar el plato.
-- choices: [{plan_date, meal, option_id|null}] (null = volver a la primera opción).
-- dropped_batch_meals: [{plan_date, meal}] que calcula el cliente (solo él conoce la opción por defecto).
create function public.save_plan(hid uuid, choices jsonb, dropped_batch_meals jsonb default '[]')
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if jsonb_typeof(choices) is distinct from 'array' or jsonb_array_length(choices) > 100
     or jsonb_typeof(coalesce(dropped_batch_meals, '[]')) is distinct from 'array' then
    raise exception 'invalid_choice';
  end if;

  delete from public.plan_choices p
  using jsonb_array_elements(choices) c
  where p.household_id = hid and p.plan_date = (c->>'plan_date')::date
    and p.meal = (c->>'meal')::public.meal_type and nullif(c->>'option_id', '') is null;

  insert into public.plan_choices (household_id, plan_date, meal, option_id)
  select hid, (c->>'plan_date')::date, (c->>'meal')::public.meal_type, (c->>'option_id')::uuid
  from jsonb_array_elements(choices) c
  where nullif(c->>'option_id', '') is not null
  on conflict (household_id, plan_date, meal)
    do update set option_id = excluded.option_id, updated_at = now();

  delete from public.cooking_batch_meals m
  using jsonb_array_elements(coalesce(dropped_batch_meals, '[]')) d
  where m.household_id = hid and m.plan_date = (d->>'plan_date')::date and m.meal = (d->>'meal')::public.meal_type;

  -- Una tanda de una sola comida ya no es una tanda.
  delete from public.cooking_batches b
  where b.household_id = hid
    and (select count(*) from public.cooking_batch_meals m where m.household_id = hid and m.batch_id = b.id) < 2;
end;
$$;
revoke execute on function public.save_plan(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_plan(uuid, jsonb, jsonb) to authenticated;
```
  RPC de tanda:
```sql
-- Crea una tanda con sus comidas. Valida: ≥ 2 comidas, plato apto para tanda de la casa y día de cocinar
-- entre 2 días antes de la primera comida y ese mismo día. Una comida ya en otra tanda da 23505.
create function public.create_cooking_batch(hid uuid, dish uuid, cook_on date, meals jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  bid uuid;
  first_date date;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if jsonb_typeof(meals) is distinct from 'array' or jsonb_array_length(meals) < 2 then
    raise exception 'invalid_batch';
  end if;
  if not exists (select 1 from public.dishes d where d.household_id = hid and d.id = dish and d.batch_friendly) then
    raise exception 'invalid_batch';
  end if;
  select min((m->>'plan_date')::date) into first_date from jsonb_array_elements(meals) m;
  if cook_on is null or cook_on > first_date or cook_on < first_date - 2 then
    raise exception 'invalid_batch';
  end if;

  insert into public.cooking_batches (household_id, dish_id, cook_on) values (hid, dish, cook_on)
  returning id into bid;
  insert into public.cooking_batch_meals (household_id, batch_id, plan_date, meal)
  select hid, bid, (m->>'plan_date')::date, (m->>'meal')::public.meal_type
  from jsonb_array_elements(meals) m;
  return bid;
end;
$$;
revoke execute on function public.create_cooking_batch(uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.create_cooking_batch(uuid, uuid, date, jsonb) to authenticated;
```
- **MIRROR**: SERVICE_PATTERN; FK compuestas y políticas de `20261101140000_diets.sql`.
- **GOTCHA**: `cook_on` es también el nombre del parámetro y de la columna: en el `insert` no hay ambigüedad, pero si aparece «column reference is ambiguous», renombrar el parámetro a `cook_date` y la clave del cliente en consecuencia. `household_members` tiene PK `(household_id, user_id)`: la FK compuesta de `plan_away` es válida. Acción por defecto NO ACTION en `cooking_batches_dish_fkey` (no RESTRICT: rompería la cascada del hogar).
- **VALIDATE**: `npm run db:reset` sin errores; `npm run db:types`; `npm run typecheck`.

### Task 2: Tests pgTAP `supabase/tests/meal_plan_rls.test.sql`
- **ACTION**: CREATE, mismo arranque que `diets_rls.test.sql` (usuarios admin `1111…`, miembro `2222…`, intruso `3333…`; casa A con admin+miembro, casa C con el intruso; dieta mínima en cada casa con un bloque de almuerzo de dos opciones —la primera con un plato apto, la segunda con otro plato— y un plato no apto). Insertar las filas base como `postgres` antes de `pg_temp.login`.
- **IMPLEMENT** (un `ok`/`is`/`throws_ok` por caso; ajustar `plan(N)` al total):
  1. RLS habilitado en las 4 tablas (`select ok(relrowsecurity) from pg_class …`).
  2. Miembro (no admin) de A: `save_plan` inserta una elección; la vuelve a llamar con otra opción → hay una sola fila con la nueva (upsert); con `option_id` null → la fila desaparece.
  3. Intruso: `select count(*)` de las 4 tablas de A = 0; `save_plan(A, …)` → `throws_ok … 'not_member'`; `insert into plan_away` con household A → error de RLS (42501).
  4. Elección con `option_id` de la casa C desde A → error de FK `plan_choices_option_fkey` (23503).
  5. `plan_away`: insertar al miembro → ok; insertar con `user_id` del intruso en A → 23503 `plan_away_member_fkey`.
  6. `create_cooking_batch`: con 1 comida → `invalid_batch`; con plato no apto → `invalid_batch`; `cook_on` posterior a la primera comida → `invalid_batch`; 3 días antes → `invalid_batch`; válido (2 comidas, 1 día antes) → devuelve uuid y crea 2 filas en `cooking_batch_meals`.
  7. Otra tanda con una comida ya cubierta → `throws_ok` 23505.
  8. `save_plan(A, '[...]', '[{plan_date, meal}]')` sacando una comida de la tanda de 2 → la tanda desaparece (`count = 0` en `cooking_batches`).
  9. Borrar la dieta de A → sus `plan_choices` desaparecen (cascada por `plan_choices_option_fkey`).
  10. Borrar el plato de una tanda → 23503 `cooking_batches_dish_fkey`.
  11. Borrar la casa A (como `postgres`) → 0 filas de A en las 4 tablas.
  12. `anon` no puede ejecutar `save_plan` ni `create_cooking_batch` (`has_function_privilege('anon', …, 'execute')` = false).
- **MIRROR**: TEST_STRUCTURE (pgTAP).
- **GOTCHA**: `throws_ok` con código SQLSTATE (`'23503'`) o mensaje (`'not_member'`), como en `diets_rls.test.sql`. Cerrar con `select * from finish(); rollback;`.
- **VALIDATE**: `npm run db:test` → todos los tests (también los anteriores) en verde.

### Task 3: Fechas y errores
- **ACTION**: UPDATE `src/lib/dates.ts` y `src/lib/catalogErrors.ts` (+ sus tests).
- **IMPLEMENT**:
  - `formatWeekRange(monday: string): string` → mismo mes: «2–8 nov»; meses distintos: «27 oct – 2 nov»; años distintos: «29 dic 2026 – 4 ene 2027». Usar `Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' })` y quitar puntos como hace `formatDay`.
  - `formatDayLong(iso: string): string` → «Martes 3 nov» (con `WEEKDAY_LABEL[isoWeekday(iso)]` + día + mes corto). Importar `WEEKDAY_LABEL` como valor desde `./dietLabels`.
  - `catalogErrors.ts`, añadir a `KNOWN_ERRORS`:
    - `['invalid_choice', 'No se ha podido guardar el plan. Recarga e inténtalo de nuevo.']`
    - `['invalid_batch', 'Esa tanda no encaja: necesita al menos dos comidas y cocinarse antes de la primera.']`
    - `['cooking_batch_meals_pkey', 'Alguna de esas comidas ya está en otra tanda.']`
    - `['plan_away_member_fkey', 'Esa persona ya no está en la casa.']`
    - `['plan_choices_option_fkey', 'Esa opción ya no existe. Recarga el plan.']`
    - `['cooking_batches_dish_fkey', 'Lo usa alguna tanda del plan. Deshaz la tanda antes.']`
- **MIRROR**: `formatDay` en `dates.ts`; entradas existentes de `KNOWN_ERRORS`.
- **GOTCHA**: `cooking_batch_meals_pkey` es el nombre automático de la PK; comprobarlo en el error real de `db:test` (punto 7). `dates.ts` ya importa `Weekday` como tipo de `./dietLabels`: cambiar a un import con valor sin crear ciclo (`dietLabels` solo importa tipos).
- **VALIDATE**: `npx vitest run src/lib/dates.test.ts src/lib/catalogErrors.test.ts`.

### Task 4: Resolución pura `src/lib/planResolve.ts`
- **ACTION**: CREATE (+ `planResolve.test.ts`, cobertura 100 %).
- **IMPLEMENT**:
```ts
import { addDays, isoWeekday } from '@/lib/dates'
import { MEAL_ORDER, type MealType, type Weekday } from '@/lib/dietLabels'
import { rotationWeekOn, type Diet, type DietOption, type DietSlot, type DietSummary } from '@/lib/diets'

const DAYS_PER_WEEK = 7

export type PlanChoice = { date: string; meal: MealType; optionId: string }
export type PlanAway = { date: string; meal: MealType; userId: string }
export type BatchMeal = { date: string; meal: MealType }
export type CookingBatch = { id: string; dishId: string; cookOn: string; meals: BatchMeal[] }
export type PlanRecords = { choices: PlanChoice[]; away: PlanAway[]; batches: CookingBatch[] }

export type PlannedMeal = {
  date: string
  meal: MealType
  diet: DietSummary
  slot: DietSlot
  option: DietOption | null // null = comida libre
  isDefault: boolean // sin elección guardada (o con una que ya no es de este bloque)
  fromPreviousDiet: boolean // la sirve una dieta anterior un día en que empieza otra
  awayUserIds: string[]
  batchId: string | null
}
export type PlanDay = { date: string; weekday: Weekday; meals: PlannedMeal[] }

export const weekDates = (monday: string): string[] =>
  Array.from({ length: DAYS_PER_WEEK }, (_, index) => addDays(monday, index))

const mealKey = (date: string, meal: MealType) => `${date}|${meal}`

// Vigencia (fase 4): manda la dieta con mayor starts_on que ya ha empezado en esa comida.
export function dietFor<T extends DietSummary>(diets: T[], date: string, meal: MealType): T | null {
  const order = MEAL_ORDER.indexOf(meal)
  return diets
    .filter((diet) => diet.startsOn < date || (diet.startsOn === date && order >= MEAL_ORDER.indexOf(diet.firstMeal)))
    .reduce<T | null>((best, diet) => (!best || diet.startsOn > best.startsOn ? diet : best), null)
}

// Manda el bloque de ese día de la rotación; si no hay, el de «todos los días».
export function slotFor(diet: Diet, date: string, meal: MealType): DietSlot | null {
  const week = rotationWeekOn(diet, date)
  const weekday = isoWeekday(date)
  return (
    diet.slots.find((slot) => slot.meal === meal && slot.week === week && slot.weekday === weekday) ??
    diet.slots.find((slot) => slot.meal === meal && slot.week === null) ??
    null
  )
}

// Ids de las dietas que pueden servir alguna comida entre monday y sunday: la última que empezó antes
// (o el mismo lunes) y las que empiezan durante la semana.
export function relevantDietIds(diets: DietSummary[], monday: string): string[] { … }

export function resolveWeek(monday: string, diets: Diet[], records: PlanRecords): PlanDay[] { … }
```
  `resolveWeek`: para cada fecha de `weekDates(monday)` y cada `meal` de `MEAL_ORDER`: `diet = dietFor(diets, date, meal)`; si no hay → nada; `slot = slotFor(diet, date, meal)`; si no hay → nada. `option`: si `slot.isFree` → `null`; si no, la de `choices` (mapa por `mealKey`) si su `optionId` está en `slot.options`, si no `slot.options[0]` con `isDefault = true`. `fromPreviousDiet = diets.some((d) => d.startsOn === date && d.id !== diet.id)`. `awayUserIds` de `away`; `batchId` del mapa de comidas de `batches` por `mealKey`. Los días sin comidas se devuelven con `meals: []`.
  `relevantDietIds`: ordenar por `startsOn`; incluir la última con `startsOn <= monday` y todas con `monday < startsOn <= addDays(monday, 6)`.
- **MIRROR**: `dietTimeline` y `rotationWeekOn` en `diets.ts` (funciones puras sobre `DietSummary`).
- **GOTCHA**: Las fechas son cadenas ISO: comparar con `<`/`localeCompare`, nunca con `Date` local. Un `option_id` guardado de otra dieta (se importó otra después) se ignora y vuelve a la por defecto. No mutar los arrays de entrada (`[...x].sort`).
- **VALIDATE**: tests (ver «Testing Strategy»): vigencia con `first_meal = 'dinner'` el lunes (almuerzo con la anterior, cena con la nueva y `fromPreviousDiet` en el almuerzo), bloque del día gana a «todos los días», rotación de 2 semanas, opción guardada válida/ajena, comida libre, sin dieta, `relevantDietIds`.

### Task 5: Tandas puras `src/lib/planBatches.ts`
- **ACTION**: CREATE (+ test, cobertura 100 %).
- **IMPLEMENT**:
```ts
import { addDays, daysBetween } from '@/lib/dates'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import type { DietOption } from '@/lib/diets'
import type { BatchMeal, CookingBatch, PlanDay, PlannedMeal } from '@/lib/planResolve'

// Se puede adelantar la tanda hasta 2 días antes de la primera comida (mismo límite en create_cooking_batch).
export const MAX_COOK_DAYS_AHEAD = 2

export type BatchDish = { id: string; name: string; batchFriendly: boolean; fridgeDays: number }
export type BatchProposal = { dish: BatchDish; meals: PlannedMeal[]; cookOn: string }
export type BatchSummary = { servings: number; fresh: number; fridge: number; freezer: number; validMeals: PlannedMeal[]; isStale: boolean }
export type ChoiceChange = { date: string; meal: MealType; optionId: string | null }

export const optionHasDish = (option: DietOption | null, dishId: string) =>
  option?.items.some((item) => item.dishId === dishId) ?? false

export const mealServings = (meal: PlannedMeal, peopleCount: number) => Math.max(0, peopleCount - meal.awayUserIds.length)

export function proposeBatches(days: PlanDay[], dishes: Map<string, BatchDish>, peopleCount: number): BatchProposal[]
export function batchSummary(batch: CookingBatch, days: PlanDay[], dish: BatchDish, peopleCount: number): BatchSummary
export function cookDayOptions(firstDate: string): string[] // [first-2, first-1, first]
export function batchMealsBrokenBy(days: PlanDay[], batches: CookingBatch[], changes: ChoiceChange[]): BatchMeal[]
```
  - `proposeBatches`: recorrer comidas en orden (fecha, `MEAL_ORDER`); para cada comida con `option`, `batchId === null` y `mealServings > 0`, cada `item.dishId` cuyo plato en `dishes` sea `batchFriendly` (sin repetir el plato dentro de la misma comida) se apunta a ese plato. Plato con ≥ 2 comidas → propuesta con `cookOn = meals[0].date`. Ordenar propuestas por la primera comida.
  - `batchSummary`: comidas de `days` con `batchId === batch.id` y `optionHasDish(meal.option, batch.dishId)` = `validMeals`; por cada una `n = mealServings`: `date === batch.cookOn` → `fresh += n`; `daysBetween(cookOn, date) < dish.fridgeDays` → `fridge += n`; si no `freezer += n`. `isStale = batch.meals.length >= 2 && validMeals.length < 2` (comidas de la tanda fuera de la semana visible no cuentan como inválidas: contar como válidas las `batch.meals` que no están en `days`, y sumar `validMeals` solo de las visibles; documentarlo en un comentario).
  - `batchMealsBrokenBy`: para cada cambio, la comida de `days` en esa fecha y comida con `batchId`; la opción nueva = la del `optionId` en `meal.slot.options` o, si `null`, `slot.options[0]`; si `!optionHasDish(nueva, batch.dishId)` → se devuelve `{ date, meal }`.
- **MIRROR**: funciones puras de `diets.ts`; constante con nombre en vez de número mágico.
- **GOTCHA**: Una propuesta con el mismo plato dos veces en una comida (opción con dos elementos del mismo plato) cuenta una vez. Una comida con todos fuera (0 raciones) no entra en la propuesta, pero sí puede seguir en una tanda guardada (raciones 0).
- **VALIDATE**: tests con la semana 1 del fixture: el curry sale en 4 comidas por defecto (5 si se elige en el almuerzo del lunes); con «fuera» en una, las raciones bajan; reparto recién hecha/nevera/congelador con `fridgeDays = 3`; tanda obsoleta; `batchMealsBrokenBy` con cambio a otra opción y a `null`.

### Task 6: Copiar semana `src/lib/planCopy.ts`
- **ACTION**: CREATE (+ test, cobertura 100 %).
- **IMPLEMENT**:
```ts
import { addDays } from '@/lib/dates'
import type { ChoiceChange } from '@/lib/planBatches'
import type { PlanDay } from '@/lib/planResolve'

export const COPY_WEEKS_BACK = 4

// Lunes de las semanas que se ofrecen como origen, de la más reciente a la más antigua.
export const copySourceWeeks = (monday: string): string[] =>
  Array.from({ length: COPY_WEEKS_BACK }, (_, index) => addDays(monday, -7 * (index + 1)))

// Lunes→lunes…: copia la opción del mismo bloque (slot.id igual) cuando cambia algo. No copia «fuera».
export function copyWeekChoices(source: PlanDay[], target: PlanDay[]): ChoiceChange[]
```
  Para cada índice de día `i` (0–6) y cada comida de `target[i]` con `option` y `slot.options.length > 1`: buscar en `source[i].meals` la misma `meal`; si `src.slot.id === dst.slot.id` y `src.option` y `src.option.id !== dst.option.id` → `{ date: dst.date, meal, optionId: src.option.isDefault ? null : src.option.id }`. (Si el origen usaba la opción por defecto, se guarda `null` para que el destino también vuelva a la por defecto.)
- **GOTCHA**: `isDefault` está en `PlannedMeal`, no en la opción: usar `src.isDefault`. Cuidado con el ajuste anterior: cuando `src.isDefault` y `dst.isDefault` y misma opción, no hay cambio.
- **VALIDATE**: tests: desayuno «todos los días» se copia de semana 1 a semana 2 de la misma dieta; almuerzo de semana 1 a semana 2 (bloques distintos) no se copia; semana anterior de otra dieta no copia nada; origen por defecto → `null`; sin cambios → `[]`.

### Task 7: Capa de datos `src/lib/plan.ts`
- **ACTION**: CREATE (+ test con `queryChain` ampliado y `rpc` mockeado).
- **IMPLEMENT**:
```ts
export async function fetchPlanRecords(householdId: string, monday: string): Promise<Result<PlanRecords>>
// Tres consultas en paralelo, de monday a addDays(monday, 6):
//  plan_choices:   select('plan_date, meal, option_id').eq('household_id', hid).gte('plan_date', monday).lte('plan_date', sunday)
//  plan_away:      select('plan_date, meal, user_id') con los mismos filtros
//  cooking_batch_meals: select('plan_date, meal, cooking_batches(id, dish_id, cook_on)') con los mismos filtros,
//    agrupando por cooking_batches.id → CookingBatch { id, dishId, cookOn, meals } (meals solo las de la semana).
// El primer error → failure(LOAD_FAILED).

export async function savePlan(householdId: string, changes: ChoiceChange[], dropped: BatchMeal[]): Promise<Result<null>>
// rpc('save_plan', { hid, choices: changes.map(c => ({ plan_date: c.date, meal: c.meal, option_id: c.optionId })),
//   dropped_batch_meals: dropped.map(d => ({ plan_date: d.date, meal: d.meal })) }) → catalogErrorMessage(error)

export async function setAway(householdId: string, entry: PlanAway, away: boolean): Promise<Result<null>>
// away: insert({ household_id, plan_date, meal, user_id }); si no: delete().eq(...4 columnas)
// Un 23505 al insertar (doble toque) se trata como éxito.

export async function createBatch(householdId: string, input: { dishId: string; cookOn: string; meals: BatchMeal[] }): Promise<Result<string>>
// rpc('create_cooking_batch', { hid, dish: dishId, cook_on: cookOn, meals: [{ plan_date, meal }] })

export async function deleteBatch(batchId: string): Promise<Result<null>>
// como deleteDiet: delete().eq('id', batchId).select('id'); 0 filas → GONE_MESSAGE
```
- **MIRROR**: REPOSITORY_PATTERN y ERROR_HANDLING (`diets.ts`).
- **GOTCHA**: El embebido `cooking_batches(...)` llega como objeto (FK a uno); si PostgREST se queja de ambigüedad, usar `cooking_batches!cooking_batch_meals_batch_fkey(id, dish_id, cook_on)`. Tipar las filas con un `XxxRow` y `as unknown as` como en `diets.ts`.
- **VALIDATE**: `npx vitest run src/lib/plan.test.ts` (éxito, error de cada consulta, agrupación de tandas, 23505 en `setAway`, `deleteBatch` sin filas).

### Task 8: Carga de la semana `src/lib/planWeek.ts`
- **ACTION**: CREATE (+ test con `fetchDiets`, `fetchDiet`, `fetchPlanRecords`, `fetchMembers`, `fetchDishes` mockeados).
- **IMPLEMENT**:
```ts
export type PlanPerson = { userId: string; name: string; person: 1 | 2 }
export type PlanWeek = {
  monday: string
  days: PlanDay[]
  diets: Diet[] // las relevantes, para el subtítulo
  records: PlanRecords
  people: PlanPerson[]
  dishes: Map<string, BatchDish>
}
export async function loadPlanWeek(householdId: string, monday: string): Promise<Result<PlanWeek>>
```
  `Promise.all([fetchDiets, fetchPlanRecords, fetchMembers, fetchDishes])`; con los resúmenes, `relevantDietIds` → `Promise.all(ids.map(fetchDiet))` (descartar `null`); `days = resolveWeek(monday, diets, records)`; `people` desde `members` (`color === 'p2' ? 2 : 1`, `name = displayName`); `dishes` = `Map` por id con `{ id, name, batchFriendly, fridgeDays }`. Cualquier error → `failure(LOAD_FAILED)`.
  Exportar también `withRecords(week: PlanWeek, records: PlanRecords): PlanWeek` (recalcula `days` sin volver a la red; lo usa el guardado optimista).
- **GOTCHA**: No llamar a `fetchDiet` para todas las dietas, solo las relevantes (normalmente 1, el lunes de cambio 2).
- **VALIDATE**: tests: semana con una dieta, semana con cambio de dieta (2 `fetchDiet`), sin dietas (`days` con `meals: []`), error en cualquier fuente.

### Task 9: Componentes de la pantalla Plan
- **ACTION**: CREATE `src/pages/plan/DayStrip.tsx`, `PlanMealCard.tsx`, `BatchSection.tsx`, `BatchEditor.tsx`, `CopyWeek.tsx`.
- **IMPLEMENT**:
  - `DayStrip({ days, selected, onSelect })`: `div role="group" aria-label="Día de la semana"` con 7 `button` `aria-pressed`, `min-h-11 flex-1 rounded-inner`, dos líneas (`WEEKDAY_SHORT` en `text-label`, número del día en `tabular-nums`), `sr-only` con `formatDayLong`. Estilo del elegido como el segmento activo de `Segmented` (`bg-card shadow-elegido dark:bg-secondary` sobre carril `bg-secondary dark:bg-card rounded-control p-1`).
  - `PlanMealCard({ meal, people, onChoose, onAway, busy })`: `Card` con cabecera (`MEAL_LABEL` en `text-section`) y etiquetas a la derecha (`Badge` «Dieta anterior» si `fromPreviousDiet`; `Badge` con icono `CookingPot` «Tanda» si `batchId`). Cuerpo: libre → «Comida libre» (`text-body text-muted-foreground`) y nada más; una opción → nombre en `text-title`; varias → `fieldset` (`legend` `sr-only` con «{Comida} del {formatDayLong}») con un `label` por opción (`min-h-11`, `input type="radio" name="{date}-{meal}"` con `accent-primary size-[22px]`, nombre de la opción en `text-body font-[650]`, `description` debajo en `text-label text-muted-foreground` si existe). Pie (si no es libre): `grid grid-cols-2 gap-2` con un `CheckboxRow` por persona, `label = "{name} fuera"`.
  - `BatchSection({ proposals, batches, onReview, onUndo })`: por propuesta, `Card` con `CookingPot` + `CardTitle` = nombre del plato, `CardDescription` «Sale {n} veces esta semana.» y `Button` «Preparar tanda» (primario, único del recipiente). Si hay tandas guardadas, `h2 text-section` «Tandas» y una `Card` por tanda: nombre del plato, «Se cocina el {formatDayLong(cookOn)} · {servings} raciones» (`tabular-nums`) o, si `isStale`, «Ya no cuadra con el plan.»; `Button variant="outline"` «Deshacer tanda».
  - `BatchEditor({ proposal, people, onCancel, onSave, saving, error })`: `BackButton` «Volver al plan»; `h1 text-display` «Tanda de {plato}»; `NativeSelect` «Cocinar el» con `cookDayOptions` (etiqueta `formatDayLong`); `h2 text-section` «Comidas» y un `CheckboxRow` por comida «{WEEKDAY_SHORT} {día} · {MEAL_LABEL} · {n} raciones/ración», todas marcadas al entrar; panel `bg-secondary rounded-inner p-3` con `batchSummary` de las marcadas («{servings} raciones» en `text-section tabular-nums` + «2 recién hechas · 1 a la nevera · 2 al congelador», omitiendo las partes a 0); error `role="alert"`; `Button` «Guardar tanda» deshabilitado con < 2 marcadas o mientras guarda.
  - `CopyWeek({ monday, onCopy, busy, message })`: `Button variant="outline"` con `Copy` «Copiar de otra semana» que despliega (estado local) un `NativeSelect` «Semana» con `copySourceWeeks(monday)` (etiqueta «Semana del {formatWeekRange}») + `Button` «Copiar»; `message` en `<p role="status">`.
- **MIRROR**: `DietSchedule.tsx` (tarjetas por comida), `Segmented.tsx` (estilo de pulsado), `ImportDietPage` sub-vistas.
- **GOTCHA**: Zonas táctiles ≥ 44 px (radios dentro de un `label` de `min-h-11`). Las dos personas lado a lado (regla de `DESIGN.md`). Sin calabaza. Un solo primario por recipiente. Plural: «1 ración» / «2 raciones», «Sale 2 veces».
- **VALIDATE**: se prueban a través de `PlanPage.test.tsx`; `npm run typecheck`, `npm run lint`.

### Task 10: `src/pages/plan/PlanPage.tsx` y ruta
- **ACTION**: CREATE `PlanPage.tsx` (+ `PlanPage.test.tsx`); UPDATE `src/routes/router.tsx` (sustituir el `PlaceholderPage` de `plan` por `<PlanPage />`; quitar el import de `PlaceholderPage` solo si deja de usarse —stock y compra lo siguen usando—).
- **IMPLEMENT**:
  - `monday` desde `useSearchParams().get('semana')` si `isValidISODate` y es lunes; si no, `mondayOf(todayISO())`. Flechas: `setSearchParams({ semana: addDays(monday, ±7) })`.
  - Estado: `week: PlanWeek | null`, `loadError`, `actionError`, `selectedDate`, `view: { kind: 'week' } | { kind: 'batch'; proposal: BatchProposal }`, `copyMessage`, `busy`.
  - Carga con `loadPlanWeek` y bandera `ignore` (PAGE_PATTERN); `reload()` tras crear/deshacer tanda y tras copiar.
  - Cabecera: `PageHeader title="Plan"` `subtitle = "{formatWeekRange(monday)} · {dieta}"` donde dieta = `"{name}, semana {rotationWeekOn(diet, monday)}"` si hay una, `"{a} → {b}"` si hay dos, o nada; `action` = dos botones de icono 44 px (`ChevronLeft`/`ChevronRight`, `aria-label` «Semana anterior»/«Semana siguiente»).
  - Sin comidas en toda la semana → `Card` «No hay dieta para esta semana» + `CardDescription` «Importa la dieta para planificar.» + `Link` con estilo de botón a `ROUTES.importDiet` «Importar dieta».
  - Orden del contenido: `DayStrip` → `BatchSection` (propuestas de `proposeBatches` + tandas con `batchSummary`) → `h2 text-section` con `formatDayLong(selectedDate)` → `PlanMealCard` de ese día (o «Sin dieta este día.») → `CopyWeek`.
  - Elegir opción (optimista): `change = { date, meal, optionId: option.id === slot.options[0].id ? null : option.id }`; `dropped = batchMealsBrokenBy(days, records.batches, [change])`; actualizar `records` en local (quitar/poner la elección; quitar las comidas `dropped` de sus tandas y las tandas con < 2) y `setWeek(withRecords(...))`; `savePlan`; si falla → restaurar el `week` anterior y `actionError`.
  - «Fuera» (optimista, igual) con `setAway`.
  - Copiar: `loadPlanWeek(householdId, source)` → `copyWeekChoices(source.days, week.days)`; vacío → «No había nada que copiar.»; si no, `savePlan(changes, batchMealsBrokenBy(...))` → `reload()` y «Copiadas {n} elecciones.».
  - Tanda: «Preparar tanda» → `view = batch`; «Guardar tanda» → `createBatch` → `reload()` y volver a la semana; error en la sub-vista. «Deshacer tanda» → `deleteBatch` → `reload()`.
- **MIRROR**: PAGE_PATTERN, sub-vistas de `ImportDietPage`.
- **GOTCHA**: `useSearchParams` de `react-router` (v7, como el resto del proyecto). El día elegido se reinicia al cambiar de semana (hoy si cae dentro, si no el lunes). No dejar `console.*`. Cuidado con dos peticiones optimistas seguidas sobre la misma comida: deshabilitar los controles de esa tarjeta mientras guarda (`busy` con la clave de la comida).
- **VALIDATE**: `PlanPage.test.tsx` (ver «Testing Strategy»); `npm run dev` y comprobar a 390 px en claro y oscuro.

### Task 11: E2E `e2e/plan.spec.ts`
- **ACTION**: CREATE, mismo arranque que `e2e/diets.spec.ts` (alta, casa «Casa del usuario 1» con «Usuario 1», «Cargar alimentos y platos»).
- **IMPLEMENT**: importar el fixture fijando «Empieza el» al lunes de la semana actual (calcularlo en el test con `Date` local: `const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7))` y formatear `YYYY-MM-DD`) y guardar. Ir a «Plan»:
  1. Se ve el subtítulo con «Dieta de ejemplo, semana 1».
  2. Elegir el día «Lun»; en «Almuerzo» marcar «Pollo al curry con arroz»; en «Desayuno» marcar «Yogur con avena».
  3. Aparece la propuesta «Pollo al curry con arroz» con «Sale 5 veces esta semana.».
  4. Elegir «Mié» y marcar «Usuario 1 fuera» en la cena.
  5. «Preparar tanda» → se ve «4 raciones» (5 comidas, una con usuario 1 fuera, 1 persona) → «Guardar tanda» → sección «Tandas» con «Se cocina el Lunes …»; la etiqueta «Tanda» en el almuerzo del lunes.
  6. Recargar la página: siguen la elección del desayuno, el «fuera» y la tanda.
  7. «Semana siguiente» → «Copiar de otra semana» → «Copiar» (la anterior por defecto) → «Copiadas …»; el lunes el desayuno «Yogur con avena» está marcado.
  8. «Semana anterior» → «Deshacer tanda» → vuelve la propuesta.
- **MIRROR**: `e2e/diets.spec.ts`, `e2e/helpers.ts`.
- **GOTCHA**: El E2E corre contra `vite preview` con `.env.local` incrustado: si cambia, parar el `vite preview` del puerto 4173. Usar `getByRole('radio', { name: … })` y `getByRole('checkbox', { name: 'usuario 1 fuera' })`. Si el test corre un lunes por la noche, nada cambia: la fecha de inicio es el lunes actual y `first_meal` = desayuno (primera dieta).
- **VALIDATE**: `npm run test:e2e` (los dos proyectos: `mobile-chrome` y `mobile-390-dark`).

### Task 12: Documentación y PRD
- **ACTION**: UPDATE el PRD al cerrar (lo hace la sesión principal: fase 6 → `complete` cuando se fusione la PR). Si se añade alguna convención nueva (p. ej. «registros de plan = solo desviaciones; resolución en `planResolve.ts`»), una línea en `CLAUDE.md` › Notas.
- **VALIDATE**: revisión del diff.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `dietFor` vigencia del lunes | Dieta A (desde 26 oct) y B (desde 2 nov, `first_meal` dinner); 2 nov almuerzo / cena | A / B | Sí |
| `dietFor` sin dieta | Fecha anterior a todas | `null` | Sí |
| `slotFor` día gana a diario | Bloque diario y bloque (sem 1, lunes) de almuerzo | El del lunes | Sí |
| `slotFor` rotación | Dieta 2 semanas, fecha en la 2.ª semana | Bloque de semana 2 | No |
| `resolveWeek` opción por defecto | Sin elecciones | `options[0]`, `isDefault: true` | No |
| `resolveWeek` elección ajena | `optionId` de otro bloque | Por defecto | Sí |
| `resolveWeek` libre | `is_free` | `option: null` | Sí |
| `resolveWeek` ausencias y tandas | Registros de una comida | `awayUserIds`, `batchId` | No |
| `relevantDietIds` | Dietas antes, durante y después de la semana | La última anterior + las de la semana | Sí |
| `proposeBatches` fixture semana 1 | Por defecto | Curry con 4 comidas, `cookOn` = martes | No |
| `proposeBatches` excluye | Comida ya en tanda, plato no apto, 0 raciones | Sin propuesta para esas | Sí |
| `batchSummary` reparto | `cookOn` mar, comidas mar/mié/sáb/dom, `fridgeDays` 3, 2 personas | 2 recién / 2 nevera / 4 congelador | No |
| `batchSummary` obsoleta | Tanda cuyas comidas ya no llevan el plato | `isStale: true` | Sí |
| `batchMealsBrokenBy` | Cambio a otra opción / a `null` | La comida rota / ninguna | Sí |
| `copyWeekChoices` | Semana 1 → semana 2 misma dieta | Solo bloques diarios | No |
| `copyWeekChoices` otra dieta | Origen con otra dieta | `[]` | Sí |
| `formatWeekRange` | Mismo mes / cruce de mes / cruce de año | «2–8 nov» / «27 oct – 2 nov» / con años | Sí |
| `plan.ts` | Errores de cada consulta, agrupación de tandas, 23505 en `setAway` | `failure`/éxito | Sí |
| `loadPlanWeek` | 0, 1, 2 dietas relevantes; error | Semana resuelta / `failure` | Sí |
| `PlanPage` | Carga, vacío, error de carga | Contenido / «No hay dieta…» / `role=alert` | Sí |
| `PlanPage` elegir opción | Click en radio | `savePlan` con `optionId` (o `null` si es la primera) y radio marcado | No |
| `PlanPage` fallo al guardar | `savePlan` falla | Vuelve a la opción anterior + error | Sí |
| `PlanPage` fuera | Click en «Usuario 1 fuera» | `setAway(..., true)` | No |
| `PlanPage` tanda | Propuesta → editor → guardar | `createBatch` con las comidas marcadas; botón deshabilitado con < 2 | Sí |
| `PlanPage` copiar | Copiar sin cambios / con cambios | «No había nada que copiar.» / `savePlan` + «Copiadas…» | Sí |
| `PlanPage` navegación | `?semana=` inválida, flechas | Semana actual / `setSearchParams` ±7 | Sí |

### Edge Cases Checklist
- [x] Semana sin dieta / días anteriores al inicio de la primera dieta
- [x] Lunes de cambio de dieta con `first_meal` a mitad del día
- [x] Elección guardada que ya no pertenece al bloque (otra dieta importada)
- [x] Comida libre (sin opciones, sin «fuera»)
- [x] Las dos personas fuera (0 raciones)
- [x] Hogar con un solo miembro (pareja aún sin unirse)
- [x] Doble toque / dos guardados seguidos (controles deshabilitados mientras guarda; 23505 en «fuera» = éxito)
- [x] Fallo de red al guardar (vuelta atrás + mensaje)
- [x] Permisos: intruso de otra casa (pgTAP)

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
npx vitest run src/lib/planResolve.test.ts src/lib/planBatches.test.ts src/lib/planCopy.test.ts src/lib/plan.test.ts src/lib/planWeek.test.ts src/pages/plan
```
EXPECT: todo en verde; las tres librerías puras al 100 %.

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: sin regresiones y ≥ 80 % global.

### Database Validation
```bash
npm run db:reset
npm run db:test
npm run db:types
```
EXPECT: migraciones aplicadas, pgTAP en verde (incluidos los anteriores), `database.ts` con las tablas y RPC nuevas.

### Build y E2E
```bash
npm run build
npm run test:e2e
```
EXPECT: build sin errores; E2E en verde en `mobile-chrome` y `mobile-390-dark`.

### Browser Validation
```bash
npm run dev
```
EXPECT: Plan a 390 px en claro y oscuro: tira de días legible, radios ≥ 44 px, personas lado a lado, sin calabaza, una sola acción primaria por tarjeta.

### Manual Validation
- [ ] Importar la dieta de ejemplo empezando el lunes de esta semana y abrir Plan: el lunes sale con la dieta (y, si hay una anterior con `first_meal = 'dinner'`, el almuerzo lleva «Dieta anterior»).
- [ ] Cambiar opciones de varios días y recargar: persisten.
- [ ] Marcar «fuera» y ver que las raciones de la tanda bajan.
- [ ] Aceptar una tanda, cambiar una de sus comidas a otra opción: la comida sale de la tanda (o la tanda desaparece si quedaba con una).
- [ ] Copiar de la semana anterior en la semana 2 de la rotación: se copian los desayunos/medias mañanas/meriendas.
- [ ] Planificar una semana completa en < 5 min.
- [ ] `/impeccable critique` de la pantalla Plan (lo hace la subsesión de critique).

---

## Acceptance Criteria
- [ ] Todas las tareas hechas
- [ ] Todos los comandos de validación pasan
- [ ] Tests escritos y en verde (puros al 100 %, global ≥ 80 %)
- [ ] Sin errores de tipos ni de lint
- [ ] La UI sigue el diseño de arriba y `DESIGN.md`
- [ ] Señal de éxito del PRD: semana planificada en < 5 min con el almuerzo del lunes cubierto; un plato apto repetido se propone como una sola tanda

## Completion Checklist
- [ ] El código sigue los patrones descritos (Result, `XxxRow`, carga con `ignore`, RPC `security invoker` + `search_path = ''`)
- [ ] Errores traducidos en `catalogErrors.ts`, nunca el mensaje crudo de Postgres en la UI (salvo `LOAD_FAILED`)
- [ ] Sin `console.*`
- [ ] Tests con los patrones del proyecto (`vi.hoisted`, `queryChain`, `createMemoryRouter`, pgTAP con `pg_temp.login`)
- [ ] Sin números mágicos (`MAX_COOK_DAYS_AHEAD`, `COPY_WEEKS_BACK`, `DAYS_PER_WEEK`)
- [ ] Textos en español, tuteo, botones que nombran la acción
- [ ] Nada fuera de alcance (ver «NOT Building»)

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Fase 5 en paralelo** toca archivos compartidos: `src/types/database.ts` (regenerado), `src/lib/catalogErrors.ts`, `src/lib/dates.ts`, `src/routes/router.tsx`, quizá `src/lib/diets.ts` | A | M | Esta fase **no toca `diets.ts`** (lee `batch_friendly`/`fridge_days` con `fetchDishes`). En `catalogErrors.ts` y `dates.ts` solo añade al final. Tras fusionar la segunda rama: resolver conflictos y **regenerar `database.ts` con `npm run db:types`** sobre la base con las dos migraciones |
| Timestamps de migración de las dos fases | M | A | Esta usa `20261102170000_meal_plan.sql`. Antes de fusionar, comprobar que la de la fase 5 no tiene el mismo timestamp ni depende del orden |
| **Base local de Supabase compartida entre worktrees**: un `db:reset` aquí borra los datos y deja solo las migraciones de esta rama | A | M | Solo la subsesión que implementa (o la de fixes) lanza `db:reset`; avisar al usuario para que la otra fase lo relance desde su worktree antes de sus tests |
| «Hoy» (fase 5) necesita saber qué opción toca hoy y se está haciendo a la vez | A | M | La resolución vive en `src/lib/planResolve.ts` (`dietFor`, `slotFor`, `resolveWeek`) y no depende de UI. Si la fase 5 se fusiona antes usando la primera opción, al fusionar esta se cambia «Hoy» para leer `plan_choices` con `resolveWeek` (o con una `resolveDay` de una línea sobre `resolveWeek`). Anotarlo en el informe de la fase 5 |
| Elecciones que quedan colgando al importar otra dieta que cubre esas fechas | M | B | Se ignoran al resolver (vuelven a la por defecto); la FK con cascada limpia las de dietas borradas |
| Tanda obsoleta tras cambios fuera de esta pantalla (otra dieta importada) | B | B | `batchSummary.isStale` + «Deshacer tanda» |
| Tira de 7 días estrecha a 360 px | M | B | 7 × 44 px + huecos de 4 px caben en 328 px; comprobar a 360 y 390 px |

## Notes
- Respuestas del usuario (02-11-2026): «fuera» **por persona**; **copiar semana** = copiar elecciones de otra semana en los bloques que coinciden (sin copiar «fuera»); **tandas confirmadas** que se guardan.
- La opción por defecto no se guarda: elegir la primera borra la fila. Así una dieta nueva se planifica sola y el plan solo guarda lo que el usuario decide.
- Raciones y ubicación de las sobrantes se derivan para que un «fuera» posterior no deje datos incoherentes; la fase 7 usará `batchSummary` para el stock de plato preparado y los periféricos por tanda.
- `relevantDietIds` y `resolveWeek` son la API que deberían usar la fase 5 («Hoy») y la 7 (lista de la compra) para saber qué se come.
