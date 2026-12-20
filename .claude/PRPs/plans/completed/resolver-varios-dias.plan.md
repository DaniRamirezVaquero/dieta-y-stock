# Plan: Resolver varios días

## Summary
Tras un viaje o unos días sin apuntar, las comidas no se pueden cerrar de golpe. `confirm_meal` va comida a comida, no deja más de 7 días atrás y «Pendientes» solo enseña 3 días. Esta fase añade:
- el estado **«Sin registrar»** (`unrecorded`), que no cuenta como 0 kcal;
- una RPC de **rango** (`resolve_meals`), atómica y sin límite de días hacia atrás, solo para los estados que no tocan stock;
- la pantalla **«Resolver varios días»** (desde «Pendientes» y con el botón de día completo de «Hoy»);
- **ausencias por rango** hacia delante en «Plan».

## User Story
Como persona de la casa que vuelve de un viaje, quiero marcar todas las comidas de esos días como «Fuera», «Saltada» o «Sin registrar» de una vez, para no tener pendientes ni medias falsas.

## Problem → Solution
Del 4 al 11 de noviembre no hay forma de cerrar las comidas: `confirm_meal` rechaza las de hace más de 7 días y habría que confirmar 40 una a una. A partir de ahora:
- un formulario con rango, estado y personas lo resuelve en una sola llamada atómica, que se salta las comidas ya confirmadas;
- «Sin registrar» deja la comida cerrada sin inventar kcal;
- hacia delante, «Fuera varios días» en «Plan» crea las ausencias, de modo que esas comidas no se planifican ni se compran.

## Metadata
- **Complexity**: Large (migración + RPC + lógica pura + 3 pantallas)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 2, Resolver varios días
- **Estimated Files**: ~16 (incluidos los tests)

## Decisiones (resuelven las Open Questions del PRD que tocan esta fase)
1. **«Sin registrar» hacia delante = `plan_away` por rango**, no un estado aparte. Una ausencia hacia delante ya significa «no se planifica ni se compra» y no hace falta otro concepto. Cuando pasen esos días, se cierran con el rango hacia atrás, igual que el resto.
2. **`confirm_meal` no cambia.** Conserva sus 7 días de plazo porque es la RPC que gasta stock. Para lo antiguo se usa `resolve_meals`, también para una sola comida o un solo día, y esa no tiene límite hacia atrás. `CONFIRM_MAX_DAYS_BACK` e `isConfirmable` tampoco cambian. El PRD pedía relajar el plazo «solo para los estados sin stock»: aquí se consigue con una RPC aparte, sin tocar la que gasta.
3. **Qué macros se guardan en el rango**, con `intakeFor`, igual que hoy al confirmar una sola comida:
   - «Fuera»: lo planificado de esa persona × `AWAY_FACTOR.normal`. En el rango no se pregunta el tamaño.
   - «Saltada»: 0.
   - «Sin registrar»: `null`. `dayIntake` ya ignora los logs sin macros, así que no cuenta.
4. **Límites.**
   - Rango de 1 a **31 días** (`RANGE_MAX_DAYS`).
   - Hacia atrás, `hasta ≤ hoy`. Si el rango incluye hoy, entran todas las comidas de hoy: la persona decide.
   - Hacia delante en «Plan», `desde ≥ hoy`.
   - Como máximo 200 comidas por llamada a la RPC.
5. **Qué comidas entran.** Las que piden confirmación (`needsConfirmation`: no son libres y tienen opción) y que aún no están confirmadas. Por cada una se guarda un `meal_logs` por cada persona elegida (1 o 2), todas con el mismo estado. Las ya confirmadas no se tocan y la pantalla dice cuántas hay.
6. **Deshacer.** No hay «deshacer rango». Cada comida se deshace como hoy, con `undo_meal_confirmation`, que funciona igual porque no tienen salidas de stock.

---

## UX Design

### Pendientes (`/pendientes`)
```
Por confirmar
  Ayer: Comida ›  Cena ›
┌───────────────────────────────────────┐
│ ¿Varios días sin apuntar?             │
│ [ Resolver varios días ]  (outline)   │
└───────────────────────────────────────┘
```
La tarjeta sale siempre, también con «Todo al día», porque el viaje puede quedar fuera de los 3 días que se enseñan.

### Resolver varios días (`/pendientes/varios-dias?desde=&hasta=`)
```
‹ Pendientes
Resolver varios días
 Desde [04/11/2026]   Hasta [11/11/2026]
 ¿Qué pasó?  [ Fuera | Saltadas | Sin registrar ]
   «Sin registrar» cierra las comidas sin contar sus kcal.
 Quién  ☑ usuario 1  ☑ usuario 2                  (solo si hay 2 personas)
 ───────────────────────────────────
 38 comidas de 8 días · 2 ya estaban confirmadas   (role=status, se recalcula)
 [ Marcar 38 comidas ]                (primario, deshabilitado si son 0)
```
Al guardar se vuelve a «Pendientes» con el aviso «38 comidas marcadas como fuera.» en el `role="status"` que hay siempre montado.

### Hoy, botón de día completo
En un día con alguna comida por confirmar que ya se pueda confirmar (anterior a hoy, u hoy a partir de la hora de la primera pendiente), bajo el resumen del día:
```
[ Marcar el día entero… ]  (ghost, CalendarCheck) → /pendientes/varios-dias?desde=D&hasta=D
```

### Plan, fuera varios días
Junto a «Cambiar semana de la dieta», el botón «Fuera varios días» abre una tarjeta (mismo patrón de interruptor que `DietWeekPicker`):
```
 Desde [hoy]  Hasta [  ]   Quién ☑ usuario 1 ☑ usuario 2
 [ Marcar fuera ]   [ Quitar ausencias ] (ghost)
 «Esos días no se planifican ni se compran.»
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Comidas de hace más de 7 días | No se pueden cerrar | Rango con Fuera, Saltada o Sin registrar | Sin stock |
| Estado de una comida | 4 estados | + «Sin registrar» | `confirmationSummary` |
| Resumen del día | Cuenta lo apuntado | Igual, y las «Sin registrar» no suman 0 | `dayIntake` ya ignora el `null` |
| Plan | Ausencia comida a comida | + rango por fechas y personas | Inserción y borrado en bloque |

Componentes y tokens (de `DESIGN.md`):
- Componentes: `Field type="date"` (como `MeasurementForm.tsx:107`), `Segmented`, `CheckboxRow`, `Card`, `Button` (primario, outline, ghost), `BackLink` y `PageHeader`.
- Texto: `text-section`, `text-body`, `text-label` y `text-muted-foreground`. Cantidades con `tabular-nums`.
- Zonas táctiles ≥ 44 px, iconos Lucide (`CalendarRange`, `CalendarCheck`) y solo tokens, sin hex.

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md`, `PRODUCT.md` | all | Tokens y voz (obligatorio al tocar UI) |
| P0 | `supabase/migrations/20261114130000_meal_confirmations.sql` | 1-75, 225-300, 428-436 | Tablas, constraints (`meal_logs_away_size`, rangos de macros), cabecera de `confirm_meal`, grants |
| P0 | `src/lib/mealLogs.ts` | all | `MealStatus`, `MealLog`, `fetchMealConfirmations` y patrón de RPC + `catalogErrorMessage` |
| P0 | `src/lib/mealIntake.ts` | all | `intakeFor`, `plannedMealMacros`, `AWAY_FACTOR` y `dayIntake` |
| P0 | `src/lib/pendingMeals.ts` | all | `needsConfirmation`, `pendingMeals` y `fetchPendingMeals` (cómo construir menús de varios días) |
| P0 | `src/lib/shoppingWeek.ts` | 34-75 | Cargar `DayData` una vez y `buildDayView` por fecha (patrón del cargador de rango) |
| P1 | `src/lib/today.ts` | 15-90 | `DayData` y `fetchDayData` |
| P1 | `src/lib/planResolve.ts` | 11, 53-59 | `PlanRecords` y `relevantDietIds` |
| P1 | `src/lib/plan.ts` | 40-100 | `fetchPlanRecords` (por lunes) y `setAway` (inserción directa, `UNIQUE_VIOLATION`, `markPlanChanged`) |
| P1 | `src/lib/mealConfirmationText.ts` | all | `statusText`/`SAME_FOR_ALL`: añadir `unrecorded` |
| P1 | `src/pages/PendingPage.tsx` | all | Dónde va la tarjeta y la región `role="status"` |
| P1 | `src/pages/TodayPage.tsx` | 110-210 | Dónde va el botón de día completo (bajo `DaySummary`) |
| P1 | `src/pages/plan/DietWeekPicker.tsx`, `PlanPage.tsx` | all, ~200-380 | Patrón de interruptor con `aria-expanded`, avisos siempre montados y montaje antes de `CopyWeek` |
| P2 | `src/pages/profile/MeasurementForm.tsx` | 100-120 | `Field type="date"` con `max` |
| P2 | `src/lib/catalogErrors.ts` | all | Mapa de errores de RPC |
| P2 | `supabase/tests/diet_week_shifts.test.sql` | all | Patrón pgTAP: `login`, casas A y C, `throws_ok`, fechas relativas a hoy |
| P2 | `src/routes/router.tsx`, `src/routes/paths.ts` | all | Rutas |

## External Documentation
No hace falta investigar fuera: solo se usan patrones internos.

GOTCHA de Postgres: `alter type … add value` no puede ir en la misma transacción que **use** el valor nuevo (un CHECK, un índice o un INSERT). El cuerpo de una función plpgsql no se valida al crearla, así que puede ir en la misma migración. En el pgTAP sí se usa, pero va en otra transacción.

---

## Patterns to Mirror

### RPC security definer (cabecera, plazos y errores)
```sql
-- SOURCE: supabase/migrations/20261114130000_meal_confirmations.sql:229-265
create function public.confirm_meal(hid uuid, on_date date, which_meal public.meal_type, people jsonb, ...) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); ...
begin
  if not (select private.is_household_member(hid)) then raise exception 'not_member'; end if;
  if on_date is null or ... jsonb_typeof(people) is distinct from 'array' ... then raise exception 'invalid_confirmation'; end if;
  begin
    insert into public.meal_confirmations (household_id, plan_date, meal, confirmed_by) values (hid, on_date, which_meal, uid);
  exception when unique_violation then raise exception 'already_confirmed'; end;
  -- personas: miembro de la casa, sin repetir; insert en meal_logs (status, away_size, kcal…)
```
Grants (líneas 433-436): `revoke execute … from public, anon; grant execute … to authenticated;`

### Llamada a la RPC desde el cliente
```ts
// SOURCE: src/lib/mealLogs.ts:117-139
const { data, error } = await supabase.rpc('confirm_meal', { hid: householdId, on_date: input.date, which_meal: input.meal, people: input.logs.map(...) })
return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: parseMissing(data), error: null }
```

### Intake
```ts
// SOURCE: src/lib/mealIntake.ts:27-32
export function intakeFor(status: MealStatus, awaySize: AwaySize | null, planned: Macros | null): Macros | null {
  if (status === 'skipped') return ZERO_MACROS
  if (planned === null) return null
  if (status === 'away') return scaleMacros(planned, AWAY_FACTOR[awaySize ?? 'normal'])
  return planned
}
```
Añadir `if (status === 'unrecorded') return null` como **primera** línea.

### Cargador de varios días
```ts
// SOURCE: src/lib/shoppingWeek.ts:35-75 (Promise.all de miembros, perfiles, medidas, actividad, dietas, alimentos, platos y plan → fetchDiet de relevantDietIds → DayData → buildDayView(data, date) dentro de try/catch → failure(LOAD_FAILED))
```

### Ausencia directa
```ts
// SOURCE: src/lib/plan.ts:80-100 (insert en plan_away; error.code UNIQUE_VIOLATION no es error; delete por household/fecha/comida/persona; markPlanChanged())
```

### Test pgTAP
```sql
-- SOURCE: supabase/tests/diet_week_shifts.test.sql:1-48 (auth.users, pg_temp.login, create_household/join_household, casa C intrusa, lives_ok/throws_ok/is)
```

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261124120000_meal_range.sql` | CREATE | `unrecorded` en `meal_status` + RPC `resolve_meals` |
| `supabase/tests/meal_range.test.sql` | CREATE | pgTAP de la RPC |
| `src/types/database.ts` | UPDATE (generado) | `npm run db:types` |
| `src/lib/mealIntake.ts` (+ test) | UPDATE | `unrecorded` → `null` |
| `src/lib/mealConfirmationText.ts` (+ test) | UPDATE | «sin registrar» / «Sin registrar» |
| `src/lib/mealRange.ts` (+ test) | CREATE | Lógica pura: fechas del rango, comidas que entran, payload y resumen |
| `src/lib/mealRangeLoad.ts` (+ test) | CREATE | Cargador de vistas y confirmaciones del rango |
| `src/lib/mealLogs.ts` | UPDATE | `resolveMeals()` (llamada a la RPC) |
| `src/lib/plan.ts` (+ test) | UPDATE | `setAwayRange()` |
| `src/lib/catalogErrors.ts` | UPDATE | `invalid_range` |
| `src/routes/paths.ts`, `router.tsx` | UPDATE | `resolveRange: '/pendientes/varios-dias'` + `resolveRangePath(from, to)` |
| `src/pages/ResolveRangePage.tsx` (+ test) | CREATE | Formulario de rango hacia atrás |
| `src/pages/PendingPage.tsx` (+ test) | UPDATE | Tarjeta «¿Varios días sin apuntar?» y aviso al volver |
| `src/pages/TodayPage.tsx` (+ test) | UPDATE | Botón «Marcar el día entero…» |
| `src/pages/plan/AwayRange.tsx` (+ test), `PlanPage.tsx` | CREATE / UPDATE | Fuera varios días |
| `e2e/pending.spec.ts` (o el spec de today que ya exista) | CREATE/UPDATE | Flujo de rango |
| `CLAUDE.md` | UPDATE | Viñeta de la fase |
| `supabase/seed.sql` | NO cambia | El rango se prueba con fechas relativas |

## NOT Building
- Cambiar `confirm_meal` o su plazo de 7 días.
- Una opción «Sin registrar» en el formulario de una sola comida (`ConfirmMealForm`): el día completo ya la cubre.
- Tamaño de «Fuera» en el rango: siempre `normal`.
- Deshacer el rango de una vez.
- Que una comida en la que todos tienen `plan_away` deje de contar como pendiente: se cierra con el rango.
- Medias de kcal de varios días: hoy no existen. Lo que importa es que `dayIntake` no cuente las «Sin registrar».
- Qué se come durante el viaje («otra cosa»): es la fase 4.

---

## Step-by-Step Tasks

### Task 1: migración `20261124120000_meal_range.sql`
- **ACTION**: Crear la migración.
- **IMPLEMENT**:
  ```sql
  -- Salirse del plan, fase 2: resolver varios días. «Sin registrar» cierra una comida sin inventar lo comido
  -- (macros null). resolve_meals confirma muchas comidas de golpe, solo con estados que no tocan stock
  -- (away, skipped, unrecorded), sin el plazo de 7 días de confirm_meal (que gasta stock y lo mantiene).
  alter type public.meal_status add value if not exists 'unrecorded';

  -- meals: [{date, meal, people: [{user_id, status, away_size?, kcal?, protein?, carbs?, fat?}]}] (1–200).
  -- Se salta las comidas ya confirmadas. Devuelve {"resolved": n, "already": m}. Todo o nada.
  create function public.resolve_meals(hid uuid, meals jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$
  declare uid uuid := (select auth.uid()); m jsonb; p jsonb; d date; ml public.meal_type; pid uuid; seen uuid[];
    st public.meal_status; asz public.away_size; done int := 0; already int := 0; today date;
  begin
    if not (select private.is_household_member(hid)) then raise exception 'not_member'; end if;
    today := (now() at time zone 'Europe/Madrid')::date;
    if jsonb_typeof(meals) is distinct from 'array' or jsonb_array_length(meals) not between 1 and 200 then
      raise exception 'invalid_range';
    end if;
    begin
      for m in select * from jsonb_array_elements(meals) loop
        d := (m->>'date')::date; ml := (m->>'meal')::public.meal_type;
        if d is null or ml is null or d > today or jsonb_typeof(m->'people') is distinct from 'array'
          or jsonb_array_length(m->'people') not between 1 and 2 then raise exception 'invalid_range'; end if;
        insert into public.meal_confirmations (household_id, plan_date, meal, confirmed_by)
        values (hid, d, ml, uid) on conflict do nothing;
        if not found then already := already + 1; continue; end if;
        seen := '{}';
        for p in select * from jsonb_array_elements(m->'people') loop
          pid := (p->>'user_id')::uuid; st := (p->>'status')::public.meal_status;
          asz := nullif(p->>'away_size', '')::public.away_size;
          if pid is null or pid = any(seen) or st is null or st::text not in ('away', 'skipped', 'unrecorded')
            or not exists (select 1 from public.household_members hm where hm.household_id = hid and hm.user_id = pid) then
            raise exception 'invalid_range';
          end if;
          seen := seen || pid;
          insert into public.meal_logs (household_id, plan_date, meal, user_id, status, away_size, kcal, protein_g, carbs_g, fat_g)
          values (hid, d, ml, pid, st, asz,
            round(nullif(p->>'kcal','')::numeric, 1), round(nullif(p->>'protein','')::numeric, 1),
            round(nullif(p->>'carbs','')::numeric, 1), round(nullif(p->>'fat','')::numeric, 1));
        end loop;
        done := done + 1;
      end loop;
    exception
      when raise_exception then raise;          -- not_member / invalid_range tal cual
      when others then raise exception 'invalid_range';   -- fecha, enum, CHECK (away_size, macros), FK
    end;
    return jsonb_build_object('resolved', done, 'already', already);
  end;
  $$;
  revoke execute on function public.resolve_meals(uuid, jsonb) from public, anon;
  grant execute on function public.resolve_meals(uuid, jsonb) to authenticated;
  ```
- **GOTCHA**:
  - `st::text not in (…)` compara como texto para no usar el valor del enum como literal tipado en la misma transacción. En plpgsql eso solo se evalúa al ejecutar, así que también valdría como literal, pero el texto evita sorpresas.
  - `when raise_exception then raise` tiene que ir antes de `others`. Si no, `not_member` acabaría convertido en `invalid_range`.
  - Si la **misma** comida aparece dos veces en el array, la segunda cuenta como `already`: aceptable.
  - Se aplica en producción **antes** de fusionar. El conector MCP no ve el proyecto: hay que usar `npx supabase db query --linked --project-ref uweuyuntaatindibplzs -f <fichero>` con `begin; … insert into supabase_migrations.schema_migrations (version, name) values (to_char(now() at time zone 'utc','YYYYMMDDHH24MISS'), 'meal_range'); commit;`.
  - Con `add value` dentro de `begin/commit`, el valor nuevo no se puede **usar** en esa transacción, pero crear la función sí funciona.
- **VALIDATE**: `npm run db:reset` y `npm run db:types` (comprobar que `meal_status` incluye `unrecorded` y que aparece `resolve_meals`).

### Task 2: pgTAP `meal_range.test.sql`
Casas A (admin y pareja) y C (intruso). Fechas relativas a `current_date`.

| Caso | Expected |
|---|---|
| Rango de 2 comidas de hace 20 días, las dos personas «away» con macros | `lives_ok`; 2 confirmaciones, 4 logs; devuelve `resolved` 2 |
| La pareja (no admin) puede | `lives_ok` |
| Con una ya confirmada | `already` 1; sus logs no cambian |
| `unrecorded` sin macros | log con `kcal` null |
| `eaten` o `adjusted` | `invalid_range`, y no queda **nada** (atómico: ni la primera comida válida) |
| Fecha de mañana | `invalid_range` |
| `away` sin `away_size` (CHECK) | `invalid_range` |
| Persona que no es de la casa | `invalid_range` |
| 0 o 201 comidas | `invalid_range` |
| Intruso con la casa A | `not_member` |
| `anon` | 42501 |
| Insert directo en `meal_confirmations` | 42501 (ya existía; una aserción) |
| `undo_meal_confirmation` sobre una comida resuelta de hace 20 días | `lives_ok` (no tiene plazo) |
- **VALIDATE**: `npm run db:test` (y que cuenta por casa, no la tabla entera: la base puede tener datos de los E2E).

### Task 3: «Sin registrar» en el cliente
- `mealIntake.ts`: `intakeFor('unrecorded', …)` → `null`. Test.
- `mealConfirmationText.ts`: `statusText` añade `case 'unrecorded': return 'sin registrar'` (antes del `default`); `SAME_FOR_ALL.unrecorded = 'Sin registrar'`. Test con las dos personas en `unrecorded` («Sin registrar») y con estados mixtos.
- Buscar los `switch`/`Record` sobre `MealStatus` que el typecheck marque (`ConfirmMealForm`, `MealConfirmation`) y darles un texto. `ConfirmMealForm` **no** gana la opción.
- **VALIDATE**: typecheck y tests de los dos ficheros.

### Task 4: lógica pura `src/lib/mealRange.ts`
```ts
export const RANGE_MAX_DAYS = 31
export type RangeStatus = 'away' | 'skipped' | 'unrecorded'
export type RangeMeal = { date: string; meal: MealType; logs: MealLog[] }
export type RangeSummary = { meals: RangeMeal[]; days: number; already: number }

// Fechas de from a to (incluidas), o null si el rango no vale (from > to, más de RANGE_MAX_DAYS o fuera de límite).
export function rangeDates(from: string, to: string, limit: { max?: string; min?: string }): string[] | null
// Lo que se marcaría: por cada día, las comidas que piden confirmación (needsConfirmation) y no están confirmadas;
// un log por persona elegida con intakeFor(status, status === 'away' ? 'normal' : null, plannedMealMacros(person, meal, view.menu)).
export function rangeMeals(views: Array<{date: string; view: DayView}>, confirmations: MealConfirmation[],
  status: RangeStatus, userIds: string[]): RangeSummary
```
- `days` = días con al menos una comida que entra. `already` = comidas que piden confirmación y ya estaban confirmadas.
- **GOTCHA**:
  - Una persona elegida que no está en `view.people` (no es miembro) se ignora.
  - Si una comida se queda sin personas, no entra.
  - `plannedMealMacros` puede dar `null` (sin objetivo): «Fuera» se guarda entonces con macros `null`, como hace hoy `ConfirmMealForm`.
- **Tests**:
  - 2 días × 2 comidas × 2 personas;
  - una ya confirmada → `already`;
  - comida libre o sin opción → fuera;
  - «Saltada» → macros 0;
  - «Sin registrar» → `null`;
  - «Fuera» → planificado × 1;
  - una sola persona;
  - `rangeDates` con from > to, con 32 días y con `to > max` → `null`;
  - 1 día → `[d]`.

### Task 5: cargador `src/lib/mealRangeLoad.ts`
`loadRange(householdId, from, to): Promise<Result<{ views, confirmations }>>`
- Carga una sola vez los miembros, perfiles, medidas, actividad (`addDays(from, -ACTIVITY_LOAD_DAYS)`), dietas, alimentos y platos.
- Llama a `fetchPlanRecords` por cada lunes del rango (`mondayOf` de cada fecha, sin repetir) y une `choices`, `away` y `batches`.
- Llama a `fetchDiet` para la unión de `relevantDietIds(diets, monday)` de cada lunes.
- Llama a `fetchMealConfirmations(householdId, from, to)`.
- Construye `buildDayView(data, date)` por fecha dentro de `try/catch`.
- `stock: []`, `confirmations: []` en `DayData`: las confirmaciones van aparte.
- Mensaje de error: `LOAD_FAILED`.
- **MIRROR**: `loadShoppingStatic`.
- **GOTCHA**: `DayData.plan` es de una semana. Unir los registros de varias semanas en un solo `PlanRecords` vale, porque `buildDayView` filtra por fecha. Hay que comprobarlo en `dayView.ts`/`planResolve.ts` y, si no filtrara, construir un `DayData` por semana.
- **Tests**: con `vi.mock` de los `fetch*`, como en los tests de `shoppingWeek` si existen. Si no, mocks de módulo:
  - un rango que cruza dos semanas pide dos `fetchPlanRecords`;
  - un fallo da `failure`.

### Task 6: `resolveMeals` y `setAwayRange`
- `mealLogs.ts`: `resolveMeals(householdId, meals: RangeMeal[]): Promise<Result<{ resolved: number; already: number }>>`.
  - Payload `{ date, meal, people: logs.map(…) }`, igual que `confirmMeal`.
  - `markPlanChanged()` no hace falta: las confirmaciones no cambian `meal_needs`. Comprobar en `src/notifications` que nada lo pide.
- `plan.ts`: `setAwayRange(householdId, dates: string[], userIds: string[], away: boolean)`.
  - Con `away`: un `insert` de todas las filas (`MEAL_ORDER` × fechas × personas) con `.upsert(rows, { onConflict: 'household_id,plan_date,meal,user_id', ignoreDuplicates: true })`.
  - Sin `away`: `delete().eq('household_id').in('plan_date', dates).in('user_id', userIds)`.
  - En los dos casos, `markPlanChanged()`.
  - **GOTCHA**:
    - Comprobar que la PK de `plan_away` es `(household_id, plan_date, meal, user_id)` y que la política de insert (RLS de miembro) admite el upsert. `ignoreDuplicates` → `on conflict do nothing` solo necesita insert.
    - Las filas de comidas que ese día no existen en la dieta no molestan: `computeNeeds` y `resolveWeek` solo miran las del menú. Verificarlo con un test de `computeNeeds` con ausencia.
- `catalogErrors.ts`: `['invalid_range', 'No se ha podido marcar ese rango. Revisa las fechas e inténtalo de nuevo.']`.
- **Tests**: los dos con el mock de supabase que ya usan los tests de `plan.ts`/`mealLogs.ts`.

### Task 7: `ResolveRangePage`
Ruta `ROUTES.resolveRange = '/pendientes/varios-dias'`, más `resolveRangePath(from, to)`.

**Estado**:
- `desde`/`hasta` salen de `?desde=&hasta=`. Por defecto, `hasta` = ayer y `desde` = hace 7 días.
- `status` empieza en `away` y `userIds` en todos los miembros.
- Con fechas válidas (`rangeDates` con `max: today`), `loadRange` y `rangeMeals` (con *debounce* o al confirmar las fechas: basta con recargar en el `useEffect` de `[desde, hasta]`).

**UI**:
- `BackLink` a Pendientes y `PageHeader` «Resolver varios días».
- Dos `Field type="date"` (`max={today}`).
- `Segmented` «¿Qué pasó?»: Fuera / Saltadas / Sin registrar. La pista de «Sin registrar» va debajo.
- `CheckboxRow` por persona, solo si hay 2.
- Resumen en `role="status"` siempre montado: «38 comidas de 8 días · 2 ya estaban confirmadas», «No hay comidas por marcar en esas fechas.» o «Elige un rango de hasta 31 días.».
- Botón «Marcar N comidas», deshabilitado si N = 0 o mientras carga o guarda.

**Al guardar**:
- Si va bien, `navigate(ROUTES.pending, { state: { notice: '38 comidas marcadas como fuera.' } })`.
- Si falla, el error va en `role="alert"`.

**GOTCHA**:
- Con 0 personas elegidas, el botón queda deshabilitado con la pista «Elige al menos a una persona.».
- Doble envío: `if (saving) return`.
- Más de 200 comidas: con 31 días × 5 comidas no pasa de 155.

**Tests** (mocks de `loadRange` y `resolveMeals`):
- el resumen;
- los parámetros de la URL;
- el rango de más de 31 días;
- el payload con el estado y las personas elegidas;
- la navegación con el aviso;
- el error;
- el botón deshabilitado con 0 comidas.

### Task 8: Pendientes, Hoy y Plan
- **PendingPage**:
  - Tarjeta «¿Varios días sin apuntar?» con el `Button asChild variant="outline"` y un `Link` a `ROUTES.resolveRange`. Sale siempre que el día carga, también junto a «Todo al día».
  - El aviso de `location.state.notice` va al `role="status"` que ya existe.
  - Recargar los pendientes al volver (ya pasa al montar).
  - Tests.
- **TodayPage**:
  - Bajo `DaySummary`, cuando hay alguna comida del día que pide confirmación, no está confirmada y `isConfirmable(date, meal, now)`, **o** cuando la fecha es anterior a hoy, aparece el botón `ghost` «Marcar el día entero…» (`CalendarCheck`) con un `Link` a `resolveRangePath(date, date)`.
  - Tests: aparece con pendientes; no aparece con todo confirmado ni en un día futuro.
- **Plan** (`AwayRange.tsx`):
  - Interruptor como en `DietWeekPicker`: botón «Fuera varios días» con `aria-expanded` y una `Card` con `hidden`.
  - Dentro: `desde` (≥ hoy, `min={today}`), `hasta`, personas, «Marcar fuera» y «Quitar ausencias».
  - Avisos siempre montados dentro de la tarjeta: «Del 24 nov al 30 nov, Ana come fuera.» o «Ausencias quitadas.».
  - Llama a `setAwayRange` y luego a `reload()`.
  - Se monta antes de `DietWeekPicker`.
  - Tests: payload, error y aviso.

### Task 9: E2E, docs y validación
- **E2E** (`e2e/pending.spec.ts`, o ampliar el de today):
  1. Entrar con una cuenta de prueba que tenga la dieta del seed.
  2. Abrir `/pendientes/varios-dias?desde=<hace 10 días>&hasta=<hace 8 días>`.
  3. Comprobar que el resumen dice «N comidas de 3 días».
  4. Pulsar «Marcar N comidas» y comprobar que vuelve con el aviso.
  5. Ir a `/?dia=<hace 9 días>` (comprobar el formato de `todayPath`) y comprobar que la comida dice «Fuera de casa».
  6. Repetir el rango: «0 comidas… N ya estaban confirmadas».
- **CLAUDE.md**, viñeta: «Resolver varios días (salirse del plan, fase 2)», con:
  - `unrecorded` en `meal_status` (macros null, `intakeFor` → null);
  - `resolve_meals` (`security definer`, solo `away`/`skipped`/`unrecorded`, sin plazo hacia atrás, ≤ hoy en Madrid, 1–200 comidas, se salta las confirmadas, todo o nada; `confirm_meal` conserva sus 7 días);
  - la lógica en `mealRange.ts`/`mealRangeLoad.ts`;
  - las ausencias por rango con `setAwayRange` (5 comidas × días × personas);
  - el despliegue: aplicar `meal_range` antes de fusionar.

---

## Testing Strategy — Edge Cases
- [ ] Rango que cruza dos semanas y dos dietas (el lunes del cambio de dieta).
- [ ] Día sin dieta (antes de `starts_on`): 0 comidas.
- [ ] Persona sin objetivo + «Fuera»: macros null, sin fallo.
- [ ] Comida ya confirmada con stock: no se toca y cuenta en `already`.
- [ ] Doble toque en «Marcar»: una sola llamada.
- [ ] `hasta` > hoy en la URL: se recorta o se rechaza con el texto.
- [ ] Ausencia por rango hacia delante: la compra deja de pedir esas comidas (test de `computeNeeds` con `plan_away` de varias comidas).

## Validation Commands
```bash
npm run db:reset && npm run db:types
npm run typecheck
npm run lint
npx vitest run src/lib/mealRange.test.ts src/lib/mealRangeLoad.test.ts src/lib/mealIntake.test.ts src/lib/mealConfirmationText.test.ts src/pages/ResolveRangePage.test.tsx src/pages/PendingPage.test.tsx src/pages/TodayPage.test.tsx src/pages/plan
npm run test:coverage   # ≥ 80 %
npm run db:test
npm run build
npx playwright test e2e/pending.spec.ts e2e/today.spec.ts e2e/plan.spec.ts --workers=1
```

### Manual / Browser Validation (390 px, claro y oscuro)
- [ ] Pendientes → «Resolver varios días»: el resumen se actualiza al cambiar las fechas, el estado y las personas.
- [ ] Marcar un rango → aviso en Pendientes → las comidas salen como «Fuera de casa» o «Sin registrar» en «Hoy» de esos días.
- [ ] «Hoy» de un día pasado con pendientes → «Marcar el día entero…» abre el formulario con ese día.
- [ ] Plan → «Fuera varios días» → la compra de esa semana baja.

## Acceptance Criteria
- [ ] El rango del 4 al 11 se resuelve en una sola pantalla y una sola llamada, y quedan 0 pendientes.
- [ ] Las «Sin registrar» no suman 0 kcal en el resumen del día.
- [ ] `confirm_meal` no cambia y conserva los 7 días.
- [ ] Typecheck, lint, tests (≥ 80 %), pgTAP, build y E2E en verde.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| `add value` y el uso del enum en la misma transacción (migración o `db query` en producción) | Media | Alto | La función no usa el valor como literal tipado y el pgTAP va en otra transacción. Probarlo con `db:reset` |
| La migración no se aplica antes de fusionar: el cliente pide `resolve_meals` y `unrecorded` | Media | Alto | Orden del despliegue: migración → fusionar. Comprobar con un `select` a `schema_migrations` |
| El cargador de rango es pesado (31 días: 5 lunes y 31 `buildDayView`) | Baja | Medio | Una sola carga de catálogos; `buildDayView` es puro y rápido |
| En paralelo con la fase 3 (Revisar la despensa) | Media | Bajo | La 3 toca Stock y `set_stock_quantity`; esta, `meal_status` y las pantallas de Pendientes, Hoy y Plan. Timestamps de migración distintos (la 3, `20261125…`). Solo coinciden `router.tsx`/`paths.ts` y `database.ts` (regenerar tras fusionar) |
| `upsert` en `plan_away` sin permiso de update | Baja | Medio | `ignoreDuplicates` = `on conflict do nothing`; la política de update también existe |
| La comida en la que todos tienen `plan_away` sigue saliendo como pendiente | Alta | Bajo | Fuera de alcance; se cierra con el rango |

## Notes
- Producción: el conector MCP de Supabase no ve el proyecto. La migración se aplica con la CLI (ver la GOTCHA de la tarea 1).
- Hay ficheros sin commitear de otra sesión en el checkout: `supabase/migrations/20261123120000_history_catalog.sql`, `supabase/tests/history_catalog.test.sql` y el cambio de React Native en `CLAUDE.md`. No van en esta fase.
