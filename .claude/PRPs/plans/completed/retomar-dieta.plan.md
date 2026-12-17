# Plan: Retomar la dieta (elegir la semana de la rotación)

## Summary
La semana de rotación de una dieta se calcula hoy solo desde `starts_on`, así que tras un viaje el plan «salta» semanas que no se hicieron. Añadimos **cambios de semana** guardados por dieta: «a partir del lunes L, esta dieta va por la semana N», y las semanas siguientes siguen el orden desde ahí. `rotationWeekOn` los tiene en cuenta y, como toda la app (Plan, Hoy, Pendientes, Compra, `meal_needs`, avisos de descongelar, Dietas) calcula la semana con esa función y carga las dietas con `fetchDiets`/`fetchDiet`, el arreglo llega a todo desde un único sitio. En «Plan» se elige la semana de la dieta de la semana que se está viendo.

## User Story
Como persona que lleva la casa, quiero decir en «Plan» qué semana de la dieta toca esta semana (y que las siguientes sigan desde ahí), para retomar la dieta donde la dejé tras un viaje y que la compra y los avisos vuelvan a cuadrar.

## Problem → Solution
`rotationWeekOn` = `(semanas desde el lunes de starts_on) % rotation_weeks + 1`, sin forma de corregirlo → tabla `diet_week_shifts` (`diet_id`, `from_monday`, `week`) que reinicia la cuenta en cada cambio; RPC `set_diet_week` para guardarlo o quitarlo; selector en «Plan».

## Metadata
- **Complexity**: Medium (migración + RPC + 1 función pura + 1 componente; ~12 ficheros)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 1 — Retomar la dieta
- **Estimated Files**: 12–14

## Decisión de alcance (reinterpretación del PRD)
El PRD habla de «pausar la dieta entre dos fechas o retomarla en un día concreto». Los bloques de la dieta están atados a **días de la semana** (`diet_slots.weekday`, 1 = lunes), así que «retomar el miércoles en el día 3 de la semana 1» equivale exactamente a «la semana del calendario que contiene ese miércoles es la semana 1». Por eso esta fase guarda **cambios de semana por lunes** y no pausas por días:
- Retomar tras un viaje = en la semana de la vuelta, elegir la semana de la dieta que toca.
- Elegir a mano la semana de cualquier semana del calendario (petición del 17-11) = lo mismo.
- Qué comer *durante* el viaje (los días 4–11) no es de esta fase: lo cubre la fase 2 (resolver un rango como «Fuera» o «Sin registrar» y ausencias por rango).

---

## UX Design

### Before
```
┌ Plan ──────────────────── ‹ › ┐
│ 9 – 15 nov                     │
│ Dieta de ejemplo, semana 2     │  ← va por la 2 aunque solo se hizo la 1
│ [L][M][X][J][V][S][D]          │
│ ... comidas ...                │
│ [Copiar de otra semana]        │
└────────────────────────────────┘
```

### After
```
┌ Plan ──────────────────── ‹ › ┐
│ 9 – 15 nov                     │
│ Dieta de ejemplo, semana 1     │
│ [L][M][X][J][V][S][D]          │
│ ... comidas ...                │
│ [⟳ Cambiar semana de la dieta] │  ← botón outline, como «Copiar de otra semana»
│ ┌ Card ──────────────────────┐ │  ← al abrir
│ │ Semana de la dieta  [1 ▾]  │ │  NativeSelect: Semana 1 … Semana N
│ │ Las semanas siguientes     │ │  hint
│ │ siguen el orden desde aquí.│ │
│ │ [Volver al orden normal]   │ │  ghost; solo si hay un cambio en ESTE lunes
│ └────────────────────────────┘ │
│ «A partir de esta semana,      │  role=status
│  Dieta de ejemplo va por la    │
│  semana 1.»                    │
│ [Copiar de otra semana]        │
└────────────────────────────────┘
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Plan, semana con dieta de ≥ 2 semanas | Solo se ve «semana N» en el subtítulo | Botón «Cambiar semana de la dieta» → tarjeta con selector | Oculto si ninguna dieta de esa semana tiene `rotationWeeks > 1` |
| Elegir otra semana en el selector | — | Guarda al momento (`set_diet_week`), recarga la semana y anuncia en `role="status"` | Selector deshabilitado mientras guarda |
| «Volver al orden normal» | — | Borra el cambio de ESTE lunes; vuelve a mandar el cálculo anterior (otro cambio previo o `starts_on`) | Solo visible si existe un cambio con `fromMonday === monday` |
| Hoy / Pendientes / Compra / Dietas / avisos | Semana por `starts_on` | Semana con los cambios | Sin cambios de código en esas pantallas |
| Dos dietas en la misma semana (una empieza a mitad) | — | Un selector por cada dieta con `rotationWeeks > 1`, etiqueta «Semana de «{nombre}»» | Con una sola: «Semana de la dieta» |

Componentes y tokens (`DESIGN.md`): `Button variant="outline"` con icono Lucide `CalendarSync` (strokeWidth por defecto como `Copy` en `CopyWeek`), `Card`, `NativeSelect` (select nativo: lista corta), `Button variant="ghost"`, mensajes `text-body text-muted-foreground tabular-nums` (`role="status"`) y error `text-body text-destructive` (`role="alert"`). Zonas táctiles ≥ 44 px (ya las dan `Button` y `NativeSelect`). Sin colores sueltos. Textos en español, tuteo, el botón nombra la acción.

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 252–310 | Botones, tarjetas, campos, Do/Don't |
| P0 | `PRODUCT.md` | all | Voz y producto |
| P0 | `src/lib/diets.ts` | 1–190 | `DietSummary`, `DIET_COLUMNS`, `toSummary`, `rotationWeekOn`, patrón de RPC (`importDiet`) |
| P0 | `src/pages/plan/PlanPage.tsx` | all | Dónde va el selector; `reload`, `working`, `dietSubtitle` |
| P0 | `src/pages/plan/CopyWeek.tsx` | all | Componente a imitar (botón que abre tarjeta con `NativeSelect`) |
| P0 | `supabase/migrations/20261101140000_diets.sql` | 1–140 | Plantilla de tabla hija de `diets` (`diet_slots`), políticas, grants |
| P0 | `supabase/migrations/20261111130000_stock.sql` | 264–316 | RPC `security definer` con `hid`, validación y `raise exception '<clave>'`, revoke/grant |
| P1 | `src/lib/catalogErrors.ts` | 1–65 | `KNOWN_ERRORS` + `catalogErrorMessage` |
| P1 | `src/lib/diets.test.ts` | 1–40, 150–180 | `queryChain`, `summary`, tests de `rotationWeekOn` |
| P1 | `supabase/tests/diets_rls.test.sql` | 1–60 | Estructura pgTAP (`pg_temp.login`, casas A y C, payload de dieta) |
| P1 | `src/test/dayFixtures.ts` | 155–170 · `src/lib/planTestKit.ts` 35–42 | Fixtures de `DietSummary`/`Diet` que hay que ampliar |
| P2 | `e2e/plan.spec.ts`, `e2e/helpers.ts` | 1–70 | `importDietStartingToday` (la dieta de ejemplo tiene **2 semanas**) |
| P2 | `src/lib/planResolve.ts` | 30–50 · `src/lib/dayMenu.ts` 35–45 · `src/lib/dayView.ts` 40–46 | Consumidores de `rotationWeekOn` (no se tocan) |

## External Documentation
No external research needed — feature uses established internal patterns.

---

## Patterns to Mirror

### NAMING_CONVENTION / tabla hija de diets
```sql
-- SOURCE: supabase/migrations/20261101140000_diets.sql:24-38
create table public.diet_slots (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  diet_id uuid not null,
  ...
  constraint diet_slots_diet_fkey foreign key (household_id, diet_id)
    references public.diets (household_id, id) on delete cascade,
```
PK sustituta `id` (como `diet_slots` y `meal_times`): con PK compuesta que incluya `household_id` y FK a `households` + `diets`, PostgREST podría verla como tabla puente y volver ambiguos los embeds (ver CLAUDE.md, `meal_times`).

### RLS / grants
```sql
-- SOURCE: supabase/migrations/20261101140000_diets.sql:88-89, 132-136
create policy "Miembros ven las dietas" on public.diets
  for select to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.diets from anon, authenticated;
grant select, insert, update, delete on public.diets to authenticated;
```
Aquí: solo `grant select` + política SELECT; escribir solo por la RPC (como el stock).

### RPC security definer
```sql
-- SOURCE: supabase/migrations/20261111130000_stock.sql:264-316 (forma) y 20261114130000_meal_confirmations.sql:257-259
create function public.set_stock_quantity(hid uuid, item uuid, quantity numeric, reason public.stock_movement_kind)
returns ... language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  ...
revoke execute on function public.set_stock_quantity(uuid, uuid, numeric, public.stock_movement_kind) from public, anon;
grant execute on function public.set_stock_quantity(uuid, uuid, numeric, public.stock_movement_kind) to authenticated;
```

### SERVICE_PATTERN (cliente → RPC)
```ts
// SOURCE: src/lib/diets.ts:155-160
export async function importDiet(householdId: string, payload: ImportPayload): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('import_diet', { hid: householdId, payload })
  if (error) return failure(importErrorMessage(error))
  markPlanChanged()
  return { data, error: null }
}
```

### ERROR_HANDLING
```ts
// SOURCE: src/lib/catalogErrors.ts:13,43,61-65
['not_member', 'No perteneces a esta casa. Vuelve a entrar en la app.'],
['invalid_choice', 'No se ha podido guardar el plan. Recarga e inténtalo de nuevo.'],
export function catalogErrorMessage(error: ErrorLike, fallback = SAVE_FAILED): string { ... }
```
Ojo: la clave se busca **por contenido** (`message.includes(key)`): una clave nueva no puede estar contenida en otra anterior ni contener una posterior (ver comentarios de `ean_not_found`).

### LOGGING_PATTERN
No hay logging en cliente: los errores se devuelven como `Result` (`failure(message)`) y se pintan en `role="alert"`. Nada de `console.log`.

### UI (botón que abre tarjeta)
```tsx
// SOURCE: src/pages/plan/CopyWeek.tsx:24-56
{!open && (<Button type="button" variant="outline" onClick={() => setOpen(true)}><Copy aria-hidden />Copiar de otra semana</Button>)}
{open && (<Card><NativeSelect label="Semana" value={current} onChange={setSource} options={...} hint="..." /> ... </Card>)}
{message && <p role="status" className="text-body text-muted-foreground tabular-nums">{message}</p>}
```

### TEST_STRUCTURE
```ts
// SOURCE: src/lib/diets.test.ts:18-23, 156-162
function queryChain(result: unknown) { ... chain.then = (resolve) => Promise.resolve(result).then(resolve) }
describe('rotationWeekOn', () => {
  const diet = summary('a', '2026-11-04', 2)
  it('cuenta semanas desde el lunes de la semana de inicio', () => { expect(rotationWeekOn(diet, '2026-11-08')).toBe(1) })
```

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261122120000_diet_week_shifts.sql` | CREATE | Tabla, RLS, RPC `set_diet_week` |
| `supabase/tests/diet_week_shifts.test.sql` | CREATE | pgTAP de permisos y validación |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/diets.ts` | UPDATE | `WeekShift`, `weekShifts` en `DietSummary`, embed, `rotationWeekOn`, `setDietWeek`, `weekShiftAt` |
| `src/lib/diets.test.ts` | UPDATE | Tests de rotación con cambios, mapeo y `setDietWeek` |
| `src/lib/catalogErrors.ts` (+ test si existe) | UPDATE | Clave `invalid_week` |
| `src/test/dayFixtures.ts`, `src/lib/planTestKit.ts` y literales `DietSummary` de tests | UPDATE | `weekShifts: []` |
| `src/pages/plan/DietWeekPicker.tsx` | CREATE | Selector «Semana de la dieta» |
| `src/pages/plan/DietWeekPicker.test.tsx` | CREATE | Tests del componente |
| `src/pages/plan/PlanPage.tsx` | UPDATE | Montar el selector, guardar y recargar |
| `src/pages/plan/PlanPage.test.tsx` | UPDATE | Integración (selector visible/oculto, guarda y recarga) |
| `e2e/plan.spec.ts` | UPDATE (o `e2e/diet-week.spec.ts` CREATE) | Flujo completo |
| `CLAUDE.md` | UPDATE | Nota breve de la fase (ver Task 9) |

## NOT Building
- Pausas por días ni «qué se come durante la pausa» (fase 2: rango y ausencias).
- Cambiar `starts_on` ni crear una dieta nueva copiada.
- UI en «Dietas» o en el detalle de la dieta (solo muestran la semana ya corregida, sin código nuevo).
- Historial de cambios de semana ni deshacer más allá de «Volver al orden normal».
- Tocar `plan_choices` ni `cooking_batches`: una elección que deje de ser de su bloque ya sale como `isDefault` (lo resuelve `planResolve`), y una tanda sigue siendo de su plato.

---

## Step-by-Step Tasks

### Task 1: Migración `diet_week_shifts` + RPC `set_diet_week`
- **ACTION**: crear `supabase/migrations/20261122120000_diet_week_shifts.sql` (timestamp posterior al último, `20261121120000_activity_semisedentary.sql`).
- **IMPLEMENT**:
  ```sql
  -- Salirse del plan, fase 1: cambios de semana de la rotación. «Desde el lunes from_monday, la dieta va por la
  -- semana week»; las semanas siguientes siguen el orden desde ahí, hasta el siguiente cambio. Sin filas, la
  -- semana sale de starts_on como antes. La semana del cliente (rotationWeekOn en src/lib/diets.ts) es la única
  -- que la calcula: ningún SQL repite la rotación.
  --
  -- Regla de permisos: dato compartido de la casa → cualquier miembro, y solo por la RPC set_diet_week
  -- (security definer, valida lunes y semana); nadie escribe directamente en la tabla.
  create table public.diet_week_shifts (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households (id) on delete cascade,
    diet_id uuid not null,
    from_monday date not null check (extract(isodow from from_monday) = 1),
    week smallint not null check (week between 1 and 4),
    created_at timestamptz not null default now(),
    constraint diet_week_shifts_diet_fkey foreign key (household_id, diet_id)
      references public.diets (household_id, id) on delete cascade,
    constraint diet_week_shifts_key unique (household_id, diet_id, from_monday)
  );
  -- El unique (household_id, diet_id, …) ya cubre las búsquedas por household_id.

  alter table public.diet_week_shifts enable row level security;
  create policy "Miembros ven los cambios de semana" on public.diet_week_shifts
    for select to authenticated using ((select private.is_household_member(household_id)));
  revoke all on public.diet_week_shifts from anon, authenticated;
  grant select on public.diet_week_shifts to authenticated;

  -- week null = quitar el cambio de ese lunes. Errores: not_member, not_found (la dieta no es de la casa),
  -- invalid_week (no es lunes, es anterior a la semana de inicio o la semana no existe en la rotación).
  create function public.set_diet_week(hid uuid, diet uuid, from_monday date, week smallint)
  returns void language plpgsql security definer set search_path = '' as $$
  declare
    d record;
  begin
    if not (select private.is_household_member(hid)) then
      raise exception 'not_member';
    end if;
    select dt.starts_on, dt.rotation_weeks into d from public.diets dt where dt.id = diet and dt.household_id = hid;
    if not found then
      raise exception 'not_found';
    end if;
    if from_monday is null or extract(isodow from from_monday) <> 1
      or from_monday < d.starts_on - (extract(isodow from d.starts_on)::int - 1) then
      raise exception 'invalid_week';
    end if;
    if week is null then
      delete from public.diet_week_shifts s
      where s.household_id = hid and s.diet_id = diet and s.from_monday = set_diet_week.from_monday;
      return;
    end if;
    if week < 1 or week > d.rotation_weeks then
      raise exception 'invalid_week';
    end if;
    insert into public.diet_week_shifts (household_id, diet_id, from_monday, week)
    values (hid, diet, from_monday, week)
    on conflict (household_id, diet_id, from_monday) do update set week = excluded.week;
  end;
  $$;
  revoke execute on function public.set_diet_week(uuid, uuid, date, smallint) from public, anon;
  grant execute on function public.set_diet_week(uuid, uuid, date, smallint) to authenticated;
  ```
- **MIRROR**: tabla hija de diets; RPC definer de stock.
- **GOTCHA**: el parámetro `from_monday` choca de nombre con la columna dentro del `delete`: cualifica como `set_diet_week.from_monday` (o renombra el parámetro a `monday`; si lo renombras, cámbialo también en el cliente). `search_path = ''` obliga a cualificar todo con `public.`/`private.`. No uses RESTRICT en la FK (rompería la cascada del hogar). Supabase-js manda `week` como número: `smallint` lo acepta; `null` llega como `null`.
- **VALIDATE**: `npm run db:reset` sin errores.

### Task 2: Test pgTAP `supabase/tests/diet_week_shifts.test.sql`
- **ACTION**: crear con la misma cabecera que `diets_rls.test.sql` (`begin; create extension if not exists pgtap …; select plan(N);`, usuarios, `pg_temp.login`, casas A y C). Crear una dieta de 2 semanas en la casa A con `public.import_diet` (copia `pg_temp.payload` del test de dietas, reducido) y otra de 1 semana.
- **IMPLEMENT** (un `select` por caso):
  1. Miembro de A: `set_diet_week(A, dieta2, lunes_valido, 2)` → `lives_ok`; la fila existe con `week = 2`.
  2. Repetir con `1` → actualiza (sigue 1 fila, `week = 1`).
  3. `week = null` → borra la fila.
  4. Fecha que no es lunes → `throws_ok … 'invalid_week'`.
  5. Lunes anterior a la semana de `starts_on` → `invalid_week`; el lunes de la semana de `starts_on` (aunque `starts_on` sea miércoles) → vale.
  6. `week = 3` en dieta de 2 semanas → `invalid_week`; `week = 2` en la de 1 semana → `invalid_week`; `week = 0` → `invalid_week`.
  7. Intruso (casa C) con `hid = A` → `not_member`; con `hid = C` y la dieta de A → `not_found`.
  8. Intruso no ve filas de A (`select count(*) … = 0`).
  9. `insert` directo como authenticated → `throws_ok` (42501, sin permiso).
  10. Borrar la dieta borra sus cambios (cascada).
- **VALIDATE**: `npm run db:test` en verde.

### Task 3: Tipos
- **ACTION**: `npm run db:types` (con Supabase local arrancado).
- **VALIDATE**: `src/types/database.ts` contiene `diet_week_shifts` y `set_diet_week`.

### Task 4: `src/lib/diets.ts` — modelo, carga y cálculo
- **IMPLEMENT**:
  - `export type WeekShift = { fromMonday: string; week: RotationWeek }`.
  - `DietSummary` gana `weekShifts: WeekShift[]` (orden ascendente por `fromMonday`).
  - `DIET_COLUMNS = 'id, name, starts_on, first_meal, rotation_weeks, diet_week_shifts(from_monday, week)'` (así lo heredan `fetchDiets`, `fetchDiet` y `DIET_DETAIL_COLUMNS`).
  - `SummaryRow` gana `diet_week_shifts: Array<{ from_monday: string; week: number }> | null`; `toSummary` mapea, descarta semanas inválidas con `toRotationWeek` (filtra `null`) y ordena.
  - `rotationWeekOn(diet: Pick<DietSummary, 'startsOn' | 'rotationWeeks' | 'weekShifts'>, date)`:
    ```ts
    // La semana 1 empieza el lunes de la semana de starts_on; antes de eso, semana 1. Un cambio de semana
    // (weekShifts) reinicia la cuenta desde su lunes; manda el último que ya ha empezado.
    export function rotationWeekOn(diet, date): RotationWeek {
      const monday = mondayOf(date)
      const shift = diet.weekShifts.filter((s) => s.fromMonday <= monday).at(-1)
      const from = shift ? shift.fromMonday : mondayOf(diet.startsOn)
      const offset = shift ? shift.week - 1 : 0
      const weeks = Math.max(0, Math.floor(daysBetween(from, date) / DAYS_PER_WEEK))
      return toRotationWeek(((offset + weeks) % diet.rotationWeeks) + 1) ?? 1
    }
    ```
    Mantén «antes del inicio, semana 1» (los cambios nunca son anteriores a la semana de inicio: lo garantiza la RPC). Si `rotationWeeks === 1`, siempre 1.
  - `export const weekShiftAt = (diet: Pick<DietSummary, 'weekShifts'>, monday: string): WeekShift | null => diet.weekShifts.find((s) => s.fromMonday === monday) ?? null`.
  - `export async function setDietWeek(householdId: string, dietId: string, monday: string, week: RotationWeek | null): Promise<Result<null>>` → `supabase.rpc('set_diet_week', { hid: householdId, diet: dietId, from_monday: monday, week })`; error → `failure(catalogErrorMessage(error, SAVE_FAILED))`; éxito → `markPlanChanged()` y `{ data: null, error: null }`. Importa `SAVE_FAILED` de `@/lib/catalogErrors`.
- **GOTCHA**: `markPlanChanged()` es imprescindible: dispara `MealNeedsSync` 2 s después y así los avisos de descongelar del servidor usan la semana nueva. Si el tipo generado de `week` es `number`, pásalo tal cual; con `null` puede que el tipo generado no admita null: castea solo esa propiedad con un comentario, sin `any`.
- **VALIDATE**: `npm run typecheck` (fallarán los fixtures hasta la Task 5).

### Task 5: Fixtures y tests existentes
- **ACTION**: añadir `weekShifts: []` a `summary` de `src/test/dayFixtures.ts`, al objeto de `src/lib/planTestKit.ts:40` (y acepta `weekShifts` en `extra`), a `summary` de `src/lib/diets.test.ts` y a cada literal `DietSummary`/`Diet` que el typecheck marque (≈ 20 sitios con `rotationWeeks:`; los mocks de filas de Supabase llevan `diet_week_shifts: []`).
- **VALIDATE**: `npm run typecheck` en verde; `npm test` sin regresiones.

### Task 6: Tests nuevos de `diets.ts`
- **IMPLEMENT** en `src/lib/diets.test.ts`, dentro de `describe('rotationWeekOn')` y uno nuevo para `setDietWeek`:
  - Caso de noviembre: dieta de 2 semanas que empieza el lunes 2026-11-02, cambio `{ fromMonday: '2026-11-09', week: 1 }` → 9-nov … 15-nov = 1; 16-nov = 2; 23-nov = 1.
  - Dos cambios: el último que ya ha empezado manda; antes del primero, cálculo por `starts_on`.
  - Cambio futuro (fromMonday > fecha) no afecta.
  - 3 y 4 semanas con offset (cambio a semana 3 en dieta de 4 → 3, 4, 1).
  - Día a mitad de semana (domingo) usa el lunes de su semana.
  - `toSummary`/`fetchDiets` mapea `diet_week_shifts` desordenados → ordenados; `null` → `[]`; semana 7 se descarta.
  - `weekShiftAt` encuentra solo el del lunes exacto.
  - `setDietWeek`: llama a `rpc('set_diet_week', { hid, diet, from_monday, week })`, llama a `markPlanChanged` (mock de `@/lib/scheduleSignal`, mira cómo lo mockea `diets.test.ts` para `importDiet`/`deleteDiet`), y con error `{ message: 'invalid_week' }` devuelve el texto de `invalid_week`; con error desconocido, `SAVE_FAILED`.
- **VALIDATE**: `npx vitest run src/lib/diets.test.ts`.

### Task 7: Clave de error
- **ACTION**: en `KNOWN_ERRORS` de `src/lib/catalogErrors.ts`, añadir `['invalid_week', 'Esa semana no vale para esta dieta. Recarga el plan e inténtalo de nuevo.']`.
- **GOTCHA**: comprobar que ninguna clave existente contiene `invalid_week` ni al revés.
- **VALIDATE**: test en `catalogErrors.test.ts` (si existe) o cubierto por el de `setDietWeek`.

### Task 8: `DietWeekPicker` + `PlanPage`
- **ACTION**: crear `src/pages/plan/DietWeekPicker.tsx` y montarlo en `PlanPage` justo **antes** de `<CopyWeek …/>`.
- **IMPLEMENT**:
  ```tsx
  type DietWeekPickerProps = {
    monday: string
    diets: DietSummary[]           // week.diets (las dietas de la semana visible)
    busy: boolean
    message: string | null
    error: string | null
    onChange: (diet: DietSummary, week: RotationWeek | null) => void  // null = volver al orden normal
  }
  ```
  - Filtra `diets` con `rotationWeeks > 1` **y** `mondayOf(diet.startsOn) <= monday`; si no queda ninguna, `return null`.
  - Cerrado: `Button variant="outline"` con `<CalendarSync aria-hidden />` «Cambiar semana de la dieta». Abierto: `Card` con, por dieta, `NativeSelect` (`label` = «Semana de la dieta» si hay una, «Semana de «{nombre}»» si hay varias; `value = String(rotationWeekOn(diet, monday))`; opciones `Semana 1…N` con `ROTATION_WEEKS.slice(0, diet.rotationWeeks)`; `hint` «Las semanas siguientes siguen el orden desde aquí.»). Al cambiar → `onChange(diet, semana)` (no guardes si es la misma que ya sale). Si `weekShiftAt(diet, monday)` existe: `Button variant="ghost"` «Volver al orden normal» → `onChange(diet, null)`. Deshabilitar selector y botón con `busy`. `NativeSelect` no tiene `disabled`: si hace falta, añade la prop opcional `disabled` a `src/components/NativeSelect.tsx` (pasa al `<select>`), sin cambiar nada más.
  - Error en `<p role="alert" className="text-body text-destructive">`, mensaje en `<p role="status" className="text-body text-muted-foreground tabular-nums">`, como `CopyWeek`.
  - En `PlanPage`: estados `weekMessage`/`weekError` (límpialos en `goToWeek`, como `copyMessage`). `handleDietWeek = async (diet, week) => { setWorking(true); setWeekMessage(null); setWeekError(null); const { error } = await setDietWeek(householdId, diet.id, monday, week); setWorking(false); if (error) setWeekError(error.message); else { setWeekMessage(week === null ? `«${diet.name}» vuelve a su orden normal.` : `A partir de esta semana, «${diet.name}» va por la semana ${week}.`); reload() } }`. Pásale `busy={working}`.
  - El subtítulo (`dietSubtitle`) y los menús se actualizan solos al recargar, porque `loadPlanWeek` vuelve a traer las dietas con sus cambios.
- **MIRROR**: `CopyWeek.tsx` entero; `handleCopy` de `PlanPage`.
- **GOTCHA**: `week.diets` puede traer la dieta anterior y la que empieza a mitad de semana: el filtro `mondayOf(startsOn) <= monday` deja las dos solo si las dos ya existen esa semana (la nueva empieza dentro de esta semana, así que su `mondayOf` = `monday` y es válida). El valor del `NativeSelect` es `string`: convierte con `ROTATION_WEEKS.find((w) => String(w) === value)`, como `ReviewStep.tsx:164`. No uses un `SearchSelect` (lista corta → select nativo, `DESIGN.md`).
- **VALIDATE**: tests del componente y de `PlanPage` (abajo); `npm run lint`.

### Task 9: E2E y documentación
- **E2E** (en `e2e/plan.spec.ts` como test nuevo o en `e2e/diet-week.spec.ts`), con `signUp`, `createHousehold`, «Cargar alimentos y platos» y `importDietStartingToday(page, currentMonday())` (dieta de 2 semanas):
  1. «Plan» → subtítulo `Dieta de ejemplo, semana 1`. «Semana siguiente» → `semana 2`.
  2. «Cambiar semana de la dieta» → elegir `Semana 1` → `role=status` «A partir de esta semana, «Dieta de ejemplo» va por la semana 1.» y subtítulo `semana 1`.
  3. «Semana siguiente» → `semana 2` (sigue el orden desde el cambio).
  4. Volver atrás → «Cambiar semana de la dieta» → «Volver al orden normal» → subtítulo `semana 2`.
  5. «Hoy» de esa semana no se puede comprobar sin cambiar el reloj: basta el plan (la función es la misma).
- **CLAUDE.md**: una viñeta «Retomar la dieta (salirse del plan, fase 1)»: `diet_week_shifts` + `set_diet_week` (definer, solo por RPC); `rotationWeekOn` es el **único** cálculo de la semana (si algún día se calcula en SQL, tiene que aplicar los cambios); `DIET_COLUMNS` trae los cambios embebidos; despliegue = `apply_migration` de `diet_week_shifts` (nombre sin fecha) → fusionar.
- **Seed**: no se amplía. La «Dieta demo» del seed es de 1 semana y un cambio de semana no tiene sentido en ella; para probar a mano, importar `src/test/fixtures/dieta-ejemplo.json` (2 semanas). Anotarlo en el informe.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| Sin cambios | dieta 2 sem., 4-nov | igual que hoy (tests existentes) | No |
| Caso noviembre | inicio 2-nov, cambio 9-nov → 1 | 9–15 nov = 1, 16 = 2, 23 = 1 | No |
| Dos cambios | cambios 9-nov→1 y 23-nov→2 | 16 = 2, 23 = 2, 30 = 1 | Sí |
| Cambio futuro | cambio 30-nov, fecha 16-nov | cálculo por `starts_on` | Sí |
| Domingo | 15-nov con cambio 9-nov | usa el lunes 9 | Sí |
| 4 semanas | cambio →3 | 3, 4, 1 | Sí |
| Mapeo | filas desordenadas, `null`, semana 7 | ordenadas, `[]`, descartada | Sí |
| `setDietWeek` | ok / `invalid_week` / desconocido | `markPlanChanged`, texto, `SAVE_FAILED` | Sí |
| `DietWeekPicker` | dieta de 1 semana | no se pinta | Sí |
| `DietWeekPicker` | dieta de 2 sem., sin cambio en el lunes | sin «Volver al orden normal» | Sí |
| `DietWeekPicker` | cambio en este lunes | botón visible → `onChange(diet, null)` | No |
| `DietWeekPicker` | elegir la semana que ya sale | no llama a `onChange` | Sí |
| `DietWeekPicker` | dos dietas | dos selectores con «Semana de «X»» | Sí |
| `PlanPage` | elegir semana | llama a `setDietWeek` y recarga, anuncia el estado; con error, `role=alert` | No |

### Edge Cases Checklist
- [x] Dieta de 1 semana (sin selector)
- [x] Semana anterior al inicio de la dieta (sin selector; la RPC lo rechaza)
- [x] Cambio en un lunes ya existente (upsert)
- [x] Quitar un cambio que no existe (delete sin filas, no falla)
- [x] Otra casa (`not_member` / `not_found`)
- [x] Doble toque (`busy` deshabilita)
- [x] Dos dietas en la misma semana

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
npx vitest run src/lib/diets.test.ts src/pages/plan
```

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: verde y ≥ 80 %.

### Database Validation
```bash
npm run db:reset
npm run db:test
npm run db:types
```
EXPECT: migración aplicada, pgTAP verde, tipos regenerados sin diff inesperado.

### Build
```bash
npm run build
```

### E2E
```bash
npx playwright test e2e/plan.spec.ts --workers=1
```
(Si cambió `.env.local`, parar antes el `vite preview` del 4173.)

### Browser Validation
`npm run dev` (preview `dev`), cuenta nueva, importar `dieta-ejemplo.json`, «Plan»: comprobar el selector a 390 px en claro y oscuro.

### Manual Validation
- [ ] Tras elegir semana 1 en la semana actual, «Hoy» muestra el menú de la semana 1 y «Compra» de la semana siguiente pide lo de la semana 2.
- [ ] «Dietas» muestra «semana 1 de 2» en la dieta vigente.

---

## Acceptance Criteria
- [ ] Todas las tareas hechas
- [ ] typecheck, lint, cobertura ≥ 80 %, `db:test`, build y E2E en verde
- [ ] Plan, Hoy, Pendientes, Compra, Dietas y `meal_needs` usan la semana corregida sin código nuevo en esas pantallas
- [ ] Selector solo con dietas de ≥ 2 semanas; «Volver al orden normal» solo con un cambio en ese lunes
- [ ] Pantalla comprobada a 390 px en claro y oscuro

## Completion Checklist
- [ ] RPC `security definer`, `search_path = ''`, `hid` comprobado, tabla solo con `select`
- [ ] Sin `console.log`, errores como `Result`
- [ ] Textos en español
- [ ] `CLAUDE.md` actualizado
- [ ] Nada de alcance extra (pausas por días, UI en Dietas)

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Algún sitio calcula la semana sin `rotationWeekOn` | L | M | Buscado: solo `dayMenu`, `dayView`, `planResolve`, `PlanPage`, `DietsPage`, `DietDetailPage`; ningún SQL usa `rotation_weeks` salvo `import_diet` |
| El embed `diet_week_shifts(...)` rompe algún select de `diets` | L | H | PK sustituta (como `diet_slots`); probar `fetchDiets`/`fetchDiet` en E2E |
| Elecciones guardadas de semanas que cambian de bloque | M | L | `planResolve` ya las trata como `isDefault` cuando la opción no es del bloque; no se borran (si se vuelve al orden normal, reaparecen) |
| Fixtures de tests con `DietSummary` literal | H | L | Task 5, guiada por el typecheck |
| Fases 2 y 3 en paralelo | M | M | Ficheros compartidos: `src/types/database.ts` (regenerar al fusionar), `src/lib/catalogErrors.ts` (claves nuevas), `CLAUDE.md`; timestamps de migración distintos (esta usa `20261122120000`) |

## Notes
- Despliegue: `apply_migration` con nombre `diet_week_shifts` en el proyecto `uweuyuntaatindibplzs` **antes** de fusionar (el cliente nuevo pide el embed `diet_week_shifts` y fallaría `fetchDiets` en toda la app). Comprobar con `list_migrations`.
- Para el caso real de noviembre: en «Plan», semana del 9 o del 16-nov según dónde se quiera retomar, elegir «Semana 1».
