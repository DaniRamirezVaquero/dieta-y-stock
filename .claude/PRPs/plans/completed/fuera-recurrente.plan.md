# Plan: Fuera recurrente (fase 22)

## Summary
Reglas semanales de «fuera» por persona y comida (`plan_away_rules`) que se combinan **al leer** con las ausencias marcadas a mano, con anulación de un día (`plan_away_skips`) y una RPC única para el interruptor de «Fuera» de «Plan». Encima, toda comida en la que **toda la casa** está fuera se da por resuelta sola como «Fuera · normal» al llegar su hora, **derivada al leer** (sin escribir en `meal_confirmations`). Dos partes independientes (A y B), cada una con su PR.

## User Story
Como usuario 1, que desayuno fuera los lunes y miércoles, quiero decirlo una vez y que la app lo aplique cada semana (y que esas comidas no me queden pendientes), para no tener que marcarlo ni cerrarlo a mano.

## Problem → Solution
Hoy el «fuera» es una fila de `plan_away` por fecha, comida y persona: se marca a mano cada semana y, aunque esté marcada, la comida sigue pidiendo confirmación (`needsConfirmation`, `src/lib/pendingMeals.ts:46`, solo mira el menú). → Una regla «Usuario 1 · desayuno · L y X desde el 30-11» hace que `fetchPlanRange` devuelva esas ausencias como si existieran; quitar «Fuera» de un lunes concreto guarda una anulación; y si en una comida no come nadie en casa, al llegar su hora sale como «Fuera de casa · estaba planificado», sin pendientes y contando en las kcal del día.

## Metadata
- **Complexity**: Large (N3, dos partes)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: Phase 22 — Fuera recurrente (ola C, en paralelo con la 21; se fusiona antes)
- **Estimated Files**: A ≈ 14 (5 nuevos), B ≈ 12 (2 nuevos)

## Partes

| Parte | Qué | Migración | Depende de | Ficheros en común con la otra |
|---|---|---|---|---|
| **A** | Reglas + anulación: tablas, RPC `set_plan_away`, combinación al leer, `AwayRules` en «Plan» | `20261128120000_plan_away_rules.sql` | nada | ninguno |
| **B** | Auto-resolución derivada de las ausencias planificadas (pendientes, rango, «Hoy») | ninguna | nada (funciona con `plan_away` ya hoy; con A, también con reglas) | ninguno |

**A y B son independientes**: se pueden implementar a la vez en dos worktrees y fusionar en cualquier orden. Orden recomendado de fusión: B (sin migración) y luego A (con su migración aplicada antes). Las dos antes que la fase 21.

---

## Decisiones (lo «Por decidir en el plan» del PRD)

1. **La regla se combina al leer, no se materializa en `plan_away`.** Un único punto: `fetchPlanRange` (y `fetchBatchPlan`) leen `plan_away`, `plan_away_rules` y `plan_away_skips` y devuelven en `PlanRecords.away` la lista **efectiva** = manual ∪ (días cubiertos por una regla − anulaciones). Todo lo que hoy consume `PlanRecords.away` lo hereda sin código propio: `resolveWeek` (Plan), `buildDayView` (Hoy, confirmación, `awayMeals` → el formulario ya trae «Fuera» a quien lo está), `shoppingWeek` (compra), `mealNeedsFor`/`syncMealNeeds` (avisos de descongelar y de cocinar), `mealRangeLoad` y `fetchPendingMeals`. **`src/lib/planResolve.ts` no se toca.**
2. **Quitar una regla no reescribe el pasado.** Si la regla empieza hoy o después, se borra; si ya empezó, se le pone `ends_on = ayer` (Madrid). Lo garantiza la RLS: `delete` solo con `starts_on >= hoy`; `update` solo de la columna `ends_on`, solo sobre reglas activas y con `ends_on >= ayer`. Así las comidas pasadas que la regla dejó «Fuera» siguen así.
3. **La anulación de un día es una tabla aparte** (`plan_away_skips`, misma clave que `plan_away`), sin FK a la regla: anula cualquier regla de esa persona y comida ese día. Solo se escribe por la RPC `set_plan_away`, que sustituye al `insert`/`delete` directo de `setAway`:
   - `away = false`: borra la fila manual y, si una regla cubre ese día, inserta la anulación.
   - `away = true`: borra la anulación y, si ninguna regla lo cubre, inserta la fila manual.
   El interruptor de `PlanMealCard` no cambia: la RPC decide.
4. **La auto-resolución se deriva al leer** (sin fila en `meal_confirmations`/`meal_logs`). Se materializaba con una confirmación al abrir la app, pero: deshacer la recrearía en la siguiente apertura (bucle), dos móviles competirían por escribirla y un día sin abrir la app quedaría a medias. Derivada:
   - Condición: la comida pide confirmación (`needsConfirmation`), **todos los miembros** de la casa están en su `awayUserIds` efectivo, no hay confirmación real de esa fecha y comida, y ya pasó su hora de confirmar (`confirmStarted`: días anteriores siempre; hoy, desde `DEFAULT_MEAL_TIME − 30 min`, el mismo umbral que «en hora», para que nunca se vea un instante como pendiente).
   - Se representa como una `MealConfirmation` sintética con `auto: true`, logs `away`/`normal` y macros `intakeFor('away', 'normal', plannedMealMacros(...))` (lo mismo que `rangeMeals` con «Fuera»). `dayIntake` (resumen del día) la cuenta igual que una real.
   - **Cambiar o deshacer**: la tarjeta de «Hoy» enseña «Fuera de casa · estaba planificado» y, en vez de «Deshacer», un enlace «Cambiar» al formulario de siempre (`/comida/:date/:meal?como=fuera`), que ya llega con todos en «Fuera»: ahí se elige ligera/copiosa, «Comimos esto», «Saltada» u «Otra cosa». Una confirmación real siempre manda sobre la derivada; deshacer la real devuelve la derivada. «Comimos esto» hace las veces de «deshacer» del PRD. Para «no estuve fuera ese día» también vale quitar el «Fuera» en «Plan» (anulación).
   - **Solo una persona fuera** (confirmación de la casa hasta la 25): no hay auto-resolución; la comida sigue pendiente y el formulario ya trae a la ausente en «Fuera» (`initialStates` en `ConfirmMealForm.tsx:70`, que mira `awayMeals`). No se toca `ConfirmMealForm`.
5. **La gestión de las reglas va en «Plan»**, en un componente nuevo `AwayRules` justo debajo de `AwayRange` (una línea en `PlanPage.tsx`). Se ven las reglas de toda la casa; crear y quitar solo las que `can_edit_person` permite (la propia persona, o cualquiera si eres admin). El perfil no se toca.
6. **Sin FK directa a `households`** en las dos tablas nuevas, igual que `plan_away` (`20261102170000_meal_plan.sql:21-23`): con ella PostgREST vería la tabla como puente entre `households` y `household_members` y `households(name)` en `fetchMyMembership` daría PGRST201. La casa queda garantizada por la FK compuesta a `household_members (household_id, user_id) on delete cascade` (el borrado de la casa llega en cascada por ahí). Es la excepción documentada a la plantilla RLS de `CLAUDE.md`.

---

## UX Design

Lectura obligatoria P0: `DESIGN.md` (Cards, Buttons, Inputs/Fields, Chips, «Comida (componente de firma)», Named Rules) y `PRODUCT.md` (voz: tuteo breve, los botones nombran la acción).

### Before
```
Plan › Lunes 30                        Hoy › Desayuno (todos fuera)
┌──────────────────────────────┐       ┌──────────────────────────────┐
│ Desayuno · Tostada…          │       │ 08:00 Desayuno               │
│ ☐ usuario 1 fuera   ☐ usuario 2 fuera   │       │ [ Apuntar cómo fue ]         │  ← y queda en «Pendientes»
└──────────────────────────────┘       └──────────────────────────────┘
[ Fuera varios días ]   (rango, a mano cada semana)
```

### After
```
Plan › Lunes 30
┌──────────────────────────────┐
│ Desayuno · Tostada…          │
│ ☑ usuario 1 fuera   ☐ usuario 2 fuera   │   ← marcado por la regla; desmarcarlo = «este lunes como en casa»
└──────────────────────────────┘
[ Fuera varios días ]
[ Fuera cada semana ]  ▾          (botón outline con icono Repeat, aria-expanded)
┌──────────────────────────────┐
│ ● usuario 1 · Desayuno            │   ← fila de regla: punto + nombre (Name-Beside-Color)
│   Lunes y miércoles · desde  │     texto secundario ink-muted, tabular-nums
│   el lunes 30                │
│                  [ Quitar ]  │   ← ghost, min-h-11; solo si can_edit
├──────────────────────────────┤
│ Quién   [ usuario 1 ▾ ]           │   ← NativeSelect (solo personas que puedes editar; oculto si es una)
│ Comida  [ Desayuno ▾ ]       │   ← NativeSelect con MEAL_LABEL
│ Días    ☐Lun ☑Mar …          │   ← fieldset + 7 CheckboxRow en grid de 2 columnas (≥ 44 px)
│ Desde [30/11]  Hasta [    ]  │   ← Field type=date (Hasta opcional, «Sin fin» por defecto)
│ Esas comidas salen fuera     │
│ cada semana, sin tocar nada. │
│ [ Guardar regla ]            │   ← primario, uno por recipiente
└──────────────────────────────┘

Hoy › Desayuno (todos fuera, pasada su hora)
┌──────────────────────────────┐
│ 08:00 Desayuno          ✓    │   ← plegada: CircleCheck como confirmada
│ ✓ Fuera de casa · estaba     │
│   planificado                │
│ Cambiar                      │   ← enlace subrayado min-h-11 (no «Deshacer»)
└──────────────────────────────┘
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| «Plan», interruptor «Fuera» | inserta/borra `plan_away` | RPC `set_plan_away` (anula la regla ese día o la restablece) | misma UI y actualización optimista (`applyAway`) |
| «Plan», nueva sección | — | «Fuera cada semana»: lista, crear, quitar | errores con `role="alert"` y foco al campo (como `AwayRange`) |
| «Hoy», comida con todos fuera | botón «Apuntar cómo fue» y pendiente | «Fuera de casa · estaba planificado» + «Cambiar» | solo desde su hora de confirmar |
| «Pendientes» / «Te faltan N» | cuenta esas comidas | no las cuenta | — |
| «Marcar varios días» | las marcaría | cuentan como «ya estaban» | `rangeMeals.already` |
| Compra / avisos | piden lo de las reglas | no lo piden | heredado de `fetchPlanRange` |
| «Fuera varios días» › «Quitar ausencias» | borra las marcadas | igual: **no** anula reglas | fuera de alcance; la regla se anula día a día |

Al cerrar cada parte con UI: comprobar a 390 px en claro y oscuro y `/impeccable critique` de «Plan › Fuera cada semana» (A) y de «Hoy» con una comida auto-resuelta (B).

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `CLAUDE.md` y `.claude/rules/consumo-y-plan.md` | all | Plantilla RLS, despliegue, notas del área |
| P0 | `DESIGN.md`, `PRODUCT.md` | Components, Do/Don't; voz | UI de las dos partes |
| P0 (A) | `supabase/migrations/20261102170000_meal_plan.sql` | 1-105 | `plan_away`, su RLS, por qué no tiene FK a `households`, estilo de RPC (`save_plan`) |
| P0 (A) | `src/lib/plan.ts` | all | `fetchPlanRange`, `setAway`, `setAwayRange`, `fetchBatchPlan` |
| P0 (A) | `src/lib/plan.test.ts` | 1-60 | `queryChain`/`vi.mock` de supabase |
| P0 (A) | `src/pages/plan/AwayRange.tsx` (+ `.test.tsx`) | all | Componente hermano a imitar |
| P0 (B) | `src/lib/pendingMeals.ts` | all | `isConfirmable`, `needsConfirmation`, `pendingMeals`, `fetchPendingMeals` |
| P0 (B) | `src/lib/mealRange.ts`, `src/lib/mealRangeLoad.ts` | all | `rangeMeals`, `hasResolvableMeal`, `loadRange` |
| P0 (B) | `src/pages/today/MealConfirmation.tsx`, `src/pages/TodayPage.tsx` | 70-120 / 105-220 | Dónde se enseña y se usa la confirmación |
| P1 | `src/lib/mealIntake.ts` | all | `plannedMealMacros`, `intakeFor`, `dayIntake` |
| P1 | `src/lib/dayView.ts` | 40-85 | `awayMeals`, `DayPerson`, `DayView` |
| P1 | `src/lib/mealLogs.ts` | 1-30 | `MealConfirmation`, `MealLog` |
| P1 | `src/lib/mealConfirmationText.ts` | 20-45 | `confirmationSummary` |
| P1 | `supabase/tests/diet_week_shifts.test.sql` | 1-60 | Esqueleto pgTAP: usuarios, `pg_temp.login`, fechas relativas a Madrid |
| P1 | `supabase/migrations/20261101120000_profiles.sql` | 51-60 | `private.can_edit_person` |
| P2 | `src/lib/planWeek.ts` | 40-117 | `applyAway`, `PlanPerson` |
| P2 | `src/lib/catalogErrors.ts` | 1-60 | Mapa de errores por nombre de restricción / mensaje |
| P2 | `supabase/seed.sql` | 1-70 | Ids demo y `monday` |

## External Documentation
No external research needed — feature uses established internal patterns. (Postgres: privilegios por columna con `grant update (col)`; `extract(isodow from date)` = 1 lunes … 7 domingo, igual que `isoWeekday` de `src/lib/dates.ts:52`.)

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/planResolve.ts:7-10
export type PlanChoice = { date: string; meal: MealType; optionId: string }
export type PlanAway = { date: string; meal: MealType; userId: string }
```
Filas de BD en snake_case (`plan_date`, `user_id`) mapeadas a camelCase en `src/lib/*.ts`; tipos `XxxRow` locales.

### ERROR_HANDLING
```ts
// SOURCE: src/lib/plan.ts:76-84
const { error } = await supabase.rpc('save_plan', { hid: householdId, choices: ..., dropped_batch_meals: ... })
if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
markPlanChanged()
return { data: null, error: null }
```
Lecturas: `if (x.error) return failure(LOAD_FAILED)`. RPC SQL: `raise exception 'not_member'` (ya mapeado en `catalogErrors.ts:13`).

### LOGGING_PATTERN
Sin logs en cliente (nada de `console.log`); los errores se devuelven como `Result` y se pintan en `role="alert"`.

### REPOSITORY_PATTERN
```ts
// SOURCE: src/lib/plan.ts:48-58
const inRange = <T extends {...}>(query: T) => query.eq('household_id', householdId).gte('plan_date', from).lte('plan_date', to)
const [choices, away, batchMeals] = await Promise.all([
  inRange(supabase.from('plan_choices').select('plan_date, meal, option_id')),
  inRange(supabase.from('plan_away').select('plan_date, meal, user_id')),
  ...
])
if (choices.error || away.error || batchMeals.error) return failure(LOAD_FAILED)
```

### SERVICE_PATTERN (RPC SQL)
```sql
-- SOURCE: supabase/migrations/20261102170000_meal_plan.sql:128-137
create function public.save_plan(hid uuid, choices jsonb, dropped_batch_meals jsonb default '[]')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  ...
revoke execute on function public.save_plan(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_plan(uuid, jsonb, jsonb) to authenticated;
```

### TEST_STRUCTURE
```ts
// SOURCE: src/lib/plan.test.ts:1-30
const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))
function queryChain(result: unknown): Chain {
  const chain: Chain = {}
  for (const method of ['select', 'eq', 'gte', 'lte', 'in', 'delete', 'insert', 'upsert']) chain[method] = vi.fn(() => chain)
  Object.assign(chain, { then: (resolve) => Promise.resolve(result).then(resolve) })
  return chain
}
```
pgTAP: `begin; create extension if not exists pgtap with schema extensions; select plan(N); … select * from finish(); rollback;`, usuarios `1111…`, `2222…` (pareja), `3333…` (intruso), `pg_temp.login(uid)`, fechas con `(now() at time zone 'Europe/Madrid')::date` (ver `diet_week_shifts.test.sql:1-60`).

---

# PARTE A — Reglas y anulación

## Files to Change (A)

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261128120000_plan_away_rules.sql` | CREATE | Tablas, RLS, RPC |
| `supabase/tests/plan_away_rules.test.sql` | CREATE | pgTAP de RLS y RPC |
| `supabase/seed.sql` | UPDATE | Una regla demo |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/planAwayRules.ts` | CREATE | Tipos y lógica pura (cobertura y lista efectiva, textos) |
| `src/lib/planAwayRules.test.ts` | CREATE | Tests puros |
| `src/lib/plan.ts` | UPDATE | Combinar al leer; `setAway` → RPC; CRUD de reglas |
| `src/lib/plan.test.ts` | UPDATE | Nuevas consultas y RPC |
| `src/lib/catalogErrors.ts` | UPDATE | Mensajes de las restricciones nuevas |
| `src/pages/plan/AwayRules.tsx` | CREATE | Sección «Fuera cada semana» |
| `src/pages/plan/AwayRules.test.tsx` | CREATE | Tests de componente |
| `src/pages/plan/PlanPage.tsx` | UPDATE | Una línea: `<AwayRules …/>` bajo `<AwayRange …/>` (+ import) |
| `src/pages/plan/PlanPage.test.tsx` | UPDATE | Mock de las consultas nuevas (si las rutas `from(table)` fallan por tabla desconocida) |
| `.claude/rules/consumo-y-plan.md` | UPDATE | Nota de la fase (al cerrar) |

## Tasks (A)

### A1: Migración `20261128120000_plan_away_rules.sql`
- **ACTION**: crear el fichero con este SQL (comentarios en español como el resto).
- **IMPLEMENT**:
```sql
-- Fase 22: «fuera» recurrente. Una regla dice «esta persona hace esta comida fuera estos días de la semana, desde
-- starts_on y hasta ends_on (null = sin fin)». No se materializa en plan_away: el cliente la combina al leer
-- (src/lib/planAwayRules.ts), así que quitarla limpia el futuro sin tocar lo ya pasado.
-- Una anulación (plan_away_skips) dice «este día, esta comida, esta persona come en casa aunque haya regla».
--
-- Sin FK directa a households, como plan_away (20261102170000_meal_plan.sql): con ella PostgREST vería estas tablas
-- como puente entre households y household_members y `households(name)` daría PGRST201. La casa queda garantizada
-- por la FK compuesta a household_members y el borrado de la casa llega en cascada por ahí.
--
-- Permisos: la regla es un dato de la persona → la escribe ella o el admin (private.can_edit_person). La anulación es
-- el mismo interruptor del plan que plan_away → cualquier miembro, y solo por la RPC set_plan_away.

create table public.plan_away_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  user_id uuid not null,
  meal public.meal_type not null,
  weekdays smallint[] not null, -- ISO: 1 = lunes … 7 = domingo
  starts_on date not null,
  ends_on date, -- incluido; null = sin fin
  created_at timestamptz not null default now(),
  constraint plan_away_rules_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade,
  constraint plan_away_rules_weekdays_check
    check (cardinality(weekdays) between 1 and 7 and weekdays <@ '{1,2,3,4,5,6,7}'::smallint[]),
  constraint plan_away_rules_dates_check check (ends_on is null or ends_on >= starts_on)
);
create index plan_away_rules_member_idx on public.plan_away_rules (household_id, user_id);

create table public.plan_away_skips (
  household_id uuid not null,
  plan_date date not null,
  meal public.meal_type not null,
  user_id uuid not null,
  primary key (household_id, plan_date, meal, user_id),
  constraint plan_away_skips_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade
);
create index plan_away_skips_member_idx on public.plan_away_skips (household_id, user_id);

alter table public.plan_away_rules enable row level security;
alter table public.plan_away_skips enable row level security;

-- «Hoy» es el de Madrid, como set_diet_week y resolve_meals.
create policy "Miembros ven las reglas de fuera" on public.plan_away_rules
  for select to authenticated using ((select private.is_household_member(household_id)));
-- Solo desde hoy: una regla nueva no reescribe comidas pasadas.
create policy "Cada persona crea sus reglas de fuera" on public.plan_away_rules
  for insert to authenticated
  with check ((select private.can_edit_person(household_id, user_id))
    and starts_on >= (now() at time zone 'Europe/Madrid')::date);
-- Terminar una regla activa (solo ends_on, por el grant de columna), como pronto ayer.
create policy "Cada persona termina sus reglas de fuera" on public.plan_away_rules
  for update to authenticated
  using ((select private.can_edit_person(household_id, user_id))
    and (ends_on is null or ends_on >= (now() at time zone 'Europe/Madrid')::date))
  with check ((select private.can_edit_person(household_id, user_id))
    and ends_on is not null and ends_on >= (now() at time zone 'Europe/Madrid')::date - 1);
-- Borrar solo si aún no ha empezado (o empieza hoy): las que ya empezaron se terminan.
create policy "Cada persona borra sus reglas de fuera sin empezar" on public.plan_away_rules
  for delete to authenticated
  using ((select private.can_edit_person(household_id, user_id))
    and starts_on >= (now() at time zone 'Europe/Madrid')::date);

create policy "Miembros ven las anulaciones de fuera" on public.plan_away_skips
  for select to authenticated using ((select private.is_household_member(household_id)));

revoke all on public.plan_away_rules from anon, authenticated;
revoke all on public.plan_away_skips from anon, authenticated;
grant select, delete on public.plan_away_rules to authenticated;
grant insert (household_id, user_id, meal, weekdays, starts_on, ends_on) on public.plan_away_rules to authenticated;
grant update (ends_on) on public.plan_away_rules to authenticated;
grant select on public.plan_away_skips to authenticated;

-- ¿Alguna regla de esa persona cubre esa comida ese día?
create function private.away_rule_covers(hid uuid, person uuid, on_date date, which_meal public.meal_type)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.plan_away_rules r
    where r.household_id = hid and r.user_id = person and r.meal = which_meal
      and extract(isodow from on_date)::smallint = any (r.weekdays)
      and r.starts_on <= on_date and (r.ends_on is null or on_date <= r.ends_on)
  );
$$;
revoke execute on function private.away_rule_covers(uuid, uuid, date, public.meal_type) from public, anon;

-- El interruptor «Fuera» de una comida y una persona en «Plan». Con regla ese día, quitarlo guarda una anulación
-- y ponerlo la borra; sin regla, pone o quita la fila de plan_away. Idempotente (un doble toque no es un error).
create function public.set_plan_away(hid uuid, on_date date, which_meal public.meal_type, person uuid, away boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  covered boolean;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if on_date is null or which_meal is null or person is null or away is null
    or not exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = person) then
    raise exception 'invalid_away';
  end if;
  covered := private.away_rule_covers(hid, person, on_date, which_meal);

  if away then
    delete from public.plan_away_skips s
    where s.household_id = hid and s.plan_date = on_date and s.meal = which_meal and s.user_id = person;
    if not covered then
      insert into public.plan_away (household_id, plan_date, meal, user_id)
      values (hid, on_date, which_meal, person) on conflict do nothing;
    end if;
  else
    delete from public.plan_away p
    where p.household_id = hid and p.plan_date = on_date and p.meal = which_meal and p.user_id = person;
    if covered then
      insert into public.plan_away_skips (household_id, plan_date, meal, user_id)
      values (hid, on_date, which_meal, person) on conflict do nothing;
    end if;
  end if;
end;
$$;
revoke execute on function public.set_plan_away(uuid, date, public.meal_type, uuid, boolean) from public, anon;
grant execute on function public.set_plan_away(uuid, date, public.meal_type, uuid, boolean) to authenticated;
```
- **GOTCHA**: `private.away_rule_covers` lo llama solo `set_plan_away` (security definer); no hace falta `grant` a `authenticated`. La FK de miembro hace que, si alguien sale de la casa, sus reglas y anulaciones desaparezcan. `plan_away` conserva su escritura directa (la usa `setAwayRange`).
- **VALIDATE**: `npm run db:reset` sin errores (⚠ base local compartida: avisar si la sesión de la fase 21 puede estar lanzando `db:reset` o el E2E a la vez).

### A2: pgTAP `supabase/tests/plan_away_rules.test.sql`
- **MIRROR**: esqueleto de `diet_week_shifts.test.sql:1-60` (casa A con admin `1111…` y pareja `2222…`, casa C con intruso `3333…`; `test.today` = hoy de Madrid; `test.next_mon` = próximo lunes).
- **IMPLEMENT** (≈ 24 asserts):
  - RLS de `plan_away_rules`: la pareja crea su regla (`lives_ok`); la pareja **no** crea una regla del admin (`throws_ok … '42501'`); el admin sí crea una de la pareja; el intruso no ve ninguna (`is(count, 0)`); `starts_on` ayer → `42501`; `weekdays '{0}'`, `'{}'` o `'{1,8}'` → `23514`; `ends_on < starts_on` → `23514`.
  - Terminar: `update … set ends_on = hoy - 1` de una regla insertada como `postgres` con `starts_on = hoy - 14` → ok; `set ends_on = hoy - 2` → 0 filas (o `42501`); cambiar `weekdays` por `update` → `42501` (privilegio de columna); `update` de una regla ya terminada hace días → 0 filas.
  - Borrar: regla que empieza mañana → se borra; regla que empezó hace 14 días → `delete` afecta 0 filas.
  - `set_plan_away`: sin regla, `away=true` crea fila en `plan_away`; `away=false` la borra; dos veces seguidas sin error. Con regla (lunes) en un lunes: `away=false` → 0 filas en `plan_away`, 1 en `plan_away_skips`; `away=true` → borra la anulación y no crea `plan_away`. Con regla y fila manual a la vez, `away=false` deja 0 manual y 1 anulación. Intruso → `not_member`; persona que no es de la casa → `invalid_away`.
  - Las anulaciones no se escriben desde la API: `insert into plan_away_skips` como pareja → `42501`.
  - Borrar la casa (como `postgres`, `delete from households where id = hid_a`) deja 0 reglas y 0 anulaciones.
- **GOTCHA**: para insertar reglas «pasadas» en el test, hacerlo con `reset role` (como `postgres`) y volver a `pg_temp.login` después. Para fechas «lunes» usar `test.next_mon` (no fijas) y comprobar `extract(isodow …)`.
- **VALIDATE**: `npm run db:test` en verde.

### A3: Seed
- **ACTION**: en `supabase/seed.sql`, tras la dieta, una regla demo que **no** toque la semana actual (el E2E depende de las raciones de hoy):
```sql
  -- Fase 22: Ana cena fuera los viernes desde dentro de dos semanas (no cambia la semana del E2E).
  insert into public.plan_away_rules (household_id, user_id, meal, weekdays, starts_on)
  values (hid, ana_id, 'dinner', '{5}', monday + 14);
```
- **VALIDATE**: `npm run db:reset` y en «Plan» › dos semanas adelante › viernes, Ana sale fuera en la cena.

### A4: Tipos
- `npm run db:types` → `src/types/database.ts` (tablas `plan_away_rules`, `plan_away_skips`, función `set_plan_away`). **No editar a mano.**

### A5: Lógica pura `src/lib/planAwayRules.ts`
- **IMPLEMENT**:
```ts
import { isoWeekday } from '@/lib/dates'
import { MEAL_LABEL, WEEKDAY_LABEL, type MealType, type Weekday } from '@/lib/dietLabels'
import type { PlanAway } from '@/lib/planResolve'

export type AwayRule = {
  id: string
  userId: string
  meal: MealType
  weekdays: Weekday[] // ordenados 1…7
  startsOn: string
  endsOn: string | null
}
export type AwayRuleInput = Omit<AwayRule, 'id'>

const key = (entry: PlanAway) => `${entry.date}|${entry.meal}|${entry.userId}`

// ¿La regla cubre esa comida ese día? Mismo criterio que private.away_rule_covers.
export function ruleCovers(rule: AwayRule, date: string, meal: MealType): boolean

// Las ausencias efectivas de esas fechas: las marcadas a mano más las que cubre una regla, menos las anuladas.
// Sin duplicados; el orden no importa (resolveWeek agrupa por comida).
export function effectiveAway(manual: PlanAway[], rules: AwayRule[], skips: PlanAway[], dates: string[]): PlanAway[]

// «Lunes y miércoles», «Lunes, martes y viernes», «Todos los días» (7), «De lunes a viernes» (1–5).
export function weekdaysText(weekdays: Weekday[]): string

// «Desayuno · lunes y miércoles · desde el lunes 30» / «… · hasta el viernes 18». Usa formatDayInline de dates.ts.
export function ruleSummary(rule: AwayRule): string

// Qué hacer al quitarla: 'delete' si empieza hoy o después (Madrid), 'end' con ends_on = ayer si ya empezó.
export function removalFor(rule: AwayRule, today: string): { kind: 'delete' } | { kind: 'end'; endsOn: string }

// Validación del formulario antes de enviar (mensajes en español; null si vale).
export function ruleInputError(input: AwayRuleInput, today: string): string | null
//   sin días → 'Elige al menos un día.'; startsOn vacío o < today → 'Elige un «Desde» de hoy en adelante.';
//   endsOn < startsOn → '«Hasta» no puede ser antes de «Desde».'
```
- **GOTCHA**: `effectiveAway` solo emite fechas de `dates`; `ruleCovers` compara cadenas ISO (`startsOn <= date`) y `isoWeekday(date)`. `removalFor` con `startsOn === today` → `delete` (coincide con la política de borrado).
- **VALIDATE**: `planAwayRules.test.ts` (ver Testing Strategy).

### A6: `src/lib/plan.ts`
- **IMPLEMENT**:
  1. Tipos fila: `type RuleRow = { id: string; user_id: string; meal: MealType; weekdays: number[]; starts_on: string; ends_on: string | null }`, `toRule(row)` (ordena y castea `weekdays` a `Weekday[]`). Exportar `RULE_COLUMNS = 'id, user_id, meal, weekdays, starts_on, ends_on'`.
  2. `fetchPlanRange`: añadir al `Promise.all`
     - `supabase.from('plan_away_rules').select(RULE_COLUMNS).eq('household_id', householdId).lte('starts_on', to).or(\`ends_on.is.null,ends_on.gte.${from}\`)`
     - `inRange(supabase.from('plan_away_skips').select('plan_date, meal, user_id'))`
     y devolver `away: effectiveAway(manual, rules, skips, datesBetween(from, to))` (helper local con `addDays`/`daysBetween` de `dates.ts`). Error de cualquiera → `failure(LOAD_FAILED)`.
  3. `fetchBatchPlan`: además de `plan_away` por `in('plan_date', dates)`, leer reglas de la casa (sin filtro de fechas) y `plan_away_skips` `.in('plan_date', dates)`, y devolver `away: effectiveAway(manual, rules, skips, dates)`.
  4. `setAway(householdId, entry, away)`: misma firma; cuerpo → `supabase.rpc('set_plan_away', { hid, on_date: entry.date, which_meal: entry.meal, person: entry.userId, away })`; error → `failure(catalogErrorMessage(error, SAVE_FAILED))`; ok → `markPlanChanged()`. Se elimina `UNIQUE_VIOLATION` si queda sin uso.
  5. CRUD:
```ts
export async function fetchAwayRules(householdId: string): Promise<Result<AwayRule[]>> // todas, orden starts_on
export async function createAwayRule(householdId: string, input: AwayRuleInput): Promise<Result<null>> // insert + markPlanChanged
export async function removeAwayRule(rule: AwayRule, today = todayInMadrid()): Promise<Result<null>>
//   removalFor → delete().eq('id', rule.id).select('id')  |  update({ ends_on }).eq('id', rule.id).select('id')
//   0 filas → failure(GONE_MESSAGE) (como deleteBatch); ok → markPlanChanged()
```
- **IMPORTS**: `effectiveAway`, `removalFor`, tipos de `@/lib/planAwayRules`; `daysBetween` de `@/lib/dates`.
- **GOTCHA**: `markPlanChanged()` tras crear/quitar reglas para que `syncMealNeeds` recalcule los avisos. `setAwayRange(away=false)` **no cambia**: solo borra lo marcado a mano (documentarlo en el comentario).
- **VALIDATE**: `plan.test.ts`: añadir `'or'` a los métodos de `queryChain`; rutas por tabla con `plan_away_rules`/`plan_away_skips`; casos en Testing Strategy.

### A7: `src/lib/catalogErrors.ts`
- Añadir: `['plan_away_rules_member_fkey', 'Esa persona ya no está en la casa.']`, `['plan_away_rules_weekdays_check', 'Elige al menos un día.']`, `['plan_away_rules_dates_check', '«Hasta» no puede ser antes de «Desde».']`, `['invalid_away', 'No se ha podido cambiar. Recarga el plan e inténtalo de nuevo.']`. Comprobar cómo trata `42501` (RLS): si no hay mensaje, el genérico `SAVE_FAILED` vale (la validación del cliente lo evita).

### A8: `src/pages/plan/AwayRules.tsx`
- **IMPLEMENT**:
```ts
type AwayRulesProps = {
  householdId: string
  people: PlanPerson[]        // de planWeek (userId, name, person: 1 | 2)
  userId: string              // quien usa la app
  isAdmin: boolean            // auth.membership.role === 'admin'
  onChanged: () => void       // recarga el plan (como AwayRange)
}
export function AwayRules(props: AwayRulesProps)
```
  - Estructura y comportamiento como `AwayRange`: `<section>` con botón `variant="outline"` «Fuera cada semana» (icono `Repeat` de Lucide, `aria-expanded`, `aria-controls`), `Card hidden={!open}`; al abrir, carga `fetchAwayRules` (estado `loading | failed | ready`) y enfoca el primer control.
  - Lista: una fila por regla **activa o futura** (`endsOn === null || endsOn >= today`), con `PersonDot` + nombre (Label) y debajo `ruleSummary` en `text-muted-foreground tabular-nums`; botón `ghost min-h-11` «Quitar» solo si `isAdmin || rule.userId === userId`. Sin reglas: «Aún no hay reglas.» Tras quitar: `role="status"` «Quitada la regla de {nombre}.».
  - Formulario (solo si hay alguna persona editable): `NativeSelect` «Quién» (personas editables; se oculta si es una), `NativeSelect` «Comida» (`MEAL_ORDER` con `MEAL_LABEL`), `fieldset` «Días» con 7 `CheckboxRow` (`WEEKDAY_LABEL`) en `grid grid-cols-2 gap-x-2`, `Field` «Desde» (`type=date`, `min=today`, por defecto `today`) y `Field` «Hasta» (opcional, `min=desde`, hint «Déjalo vacío si no tiene fin.»); texto de ayuda «Esas comidas salen fuera cada semana: ni se planifican ni se compran.»; botón primario «Guardar regla». Validación con `ruleInputError` → `role="alert"` enlazado con `errorId` y foco al campo culpable; ok → mensaje `role="status"` («Usuario 1 hará el desayuno fuera los lunes y miércoles.»), recarga la lista y `onChanged()`.
  - `busyRef` contra dobles toques (como `AwayRange`).
- **MIRROR**: `src/pages/plan/AwayRange.tsx` (estructura, foco, mensajes, `todayInMadrid`).
- **GOTCHA**: colores solo por tokens (`PersonDot` ya los usa); zonas táctiles ≥ 44 px; textos en español y tuteo; nada de calabaza (no es un aviso).
- **VALIDATE**: `AwayRules.test.tsx` y comprobación en la preview a 390 px claro/oscuro + `/impeccable critique`.

### A9: `src/pages/plan/PlanPage.tsx`
- Import `AwayRules` y, justo debajo de `<AwayRange householdId={householdId} people={current.people} onChanged={reload} />` (≈ línea 380):
```tsx
<AwayRules householdId={householdId} people={current.people} userId={auth.session.user.id} isAdmin={auth.membership?.role === 'admin'} onChanged={reload} />
```
  (usar la forma que ya tenga `PlanPage` para leer `auth`; `auth.status === 'signedIn'` ya está comprobado ahí, línea 45-46). **Nada más** en este fichero (lo toca la fase 21).

## Criterio de «hecho» (A)
- `db:reset`, `db:test`, `typecheck`, `lint`, `test`, `test:coverage` (≥ 80 %), `build` en verde; E2E de `plan` (los specs que toquen «Plan»).
- Con la regla «Usuario 1 · desayuno · L y X» creada desde «Plan»: los lunes y miércoles de las próximas semanas sale «Usuario 1 fuera»; la compra deja de pedir su desayuno; desmarcar un lunes lo vuelve a pedir; quitar la regla (ya empezada) deja los días pasados como estaban.
- Despliegue: `apply_migration` de `plan_away_rules` en producción **antes** de fusionar (el cliente nuevo pide las tablas y la RPC; sin ellas `fetchPlanRange` falla en toda la app). Sin Edge Functions.

---

# PARTE B — Auto-resolución de las ausencias planificadas

## Files to Change (B)

| File | Action | Justification |
|---|---|---|
| `src/lib/mealLogs.ts` | UPDATE | `MealConfirmation.auto?: true` |
| `src/lib/pendingMeals.ts` | UPDATE | `confirmStarted`, `isAllAway`; `pendingMeals` y `fetchPendingMeals` las excluyen |
| `src/lib/pendingMeals.test.ts` | UPDATE | Casos nuevos |
| `src/lib/mealAutoAway.ts` | CREATE | `autoAwayConfirmations` |
| `src/lib/mealAutoAway.test.ts` | CREATE | Tests puros |
| `src/lib/mealRangeLoad.ts` (+ test) | UPDATE | Añade las derivadas a `confirmations` |
| `src/lib/mealConfirmationText.ts` (+ test) | UPDATE | Texto de la derivada |
| `src/pages/TodayPage.tsx` (+ test) | UPDATE | Usa confirmaciones reales + derivadas |
| `src/pages/today/MealConfirmation.tsx` | UPDATE | «Cambiar» en vez de «Deshacer» si `auto` |
| `src/pages/ResolveRangePage.tsx` | UPDATE (si hace falta) | Pasar `now` a `loadRange` |
| `.claude/rules/consumo-y-plan.md` | UPDATE | Nota de la fase (al cerrar) |

## Tasks (B)

### B1: Tipo
- `src/lib/mealLogs.ts`: `export type MealConfirmation = { date: string; meal: MealType; missing: MissingLine[]; logs: MealLog[]; auto?: true }` con comentario «auto: derivada de una ausencia planificada de toda la casa (fase 22); no existe en la base de datos».

### B2: `src/lib/pendingMeals.ts`
- **IMPLEMENT**:
```ts
// Ya llegó la hora de confirmar esa comida: días anteriores, siempre; hoy, desde 30 min antes; mañana, nunca.
export function confirmStarted(date: string, meal: MealType, now: Date): boolean
// isConfirmable = confirmStarted && date >= today − CONFIRM_MAX_DAYS_BACK (reescribir así, mismo comportamiento)

// Toda la casa hace fuera una comida que pide confirmación (fase 22): se resuelve sola como «Fuera».
export function isAllAway(entry: MenuEntry, awayUserIds: string[], memberIds: string[]): boolean
//   needsConfirmation(entry) && memberIds.length > 0 && memberIds.every((id) => awayUserIds.includes(id))

export function pendingMeals(
  days: Array<{ date: string; menu: MenuEntry[] }>,
  confirmations: MealConfirmation[],
  plan: { away: PlanAway[]; memberIds: string[] } = { away: [], memberIds: [] },
): PendingMeal[]  // además excluye isAllAway(entry, awayIds(plan.away, date, meal), plan.memberIds)
```
  `fetchPendingMeals`: añadir `fetchMembers(householdId)` al `Promise.all` (fallo → `PENDING_LOAD_FAILED`) y pasar `{ away: plans.flatMap(p => p.data?.away ?? []), memberIds }`. Todas sus fechas son anteriores a hoy: no hace falta `now`.
- **GOTCHA**: `isAllAway` vive aquí (no en `mealAutoAway.ts`) para evitar un ciclo de imports: `mealAutoAway` importa de `pendingMeals`, nunca al revés.

### B3: `src/lib/mealAutoAway.ts`
- **IMPLEMENT**:
```ts
import type { DayView } from '@/lib/dayView'
import { intakeFor, plannedMealMacros } from '@/lib/mealIntake'
import type { MealConfirmation } from '@/lib/mealLogs'
import { confirmStarted, isAllAway } from '@/lib/pendingMeals'

// Las comidas de `date` que se dan por resueltas solas: toda la casa fuera según el plan (regla o plan_away), ya
// en su hora de confirmar y sin confirmación real de esa fecha y comida. Salen como «Fuera» con estimación normal,
// igual que «Fuera» en resolve_meals, y dayIntake las cuenta. Una confirmación real siempre manda.
export function autoAwayConfirmations(
  view: Pick<DayView, 'menu' | 'people' | 'confirmations'>,
  date: string,
  now: Date,
): MealConfirmation[]
//   memberIds = view.people.map(p => p.member.userId)
//   para cada entry de view.menu:
//     confirmada = view.confirmations.some(c => c.date === date && c.meal === entry.meal)  ← compara FECHA y comida:
//       en loadRange, view.confirmations trae todo el rango
//     awayIds = view.people.filter(p => p.awayMeals.includes(entry.meal)).map(p => p.member.userId)
//     si !confirmada && isAllAway(entry, awayIds, memberIds) && confirmStarted(date, entry.meal, now):
//       { date, meal: entry.meal, missing: [], auto: true,
//         logs: view.people.map(p => ({ userId, status: 'away', awaySize: 'normal',
//                 macros: intakeFor('away', 'normal', plannedMealMacros(p, entry.meal, view.menu)) })) }
```

### B4: Consumidores
- **`src/lib/mealRangeLoad.ts`**: `loadRange(householdId, dates, now: Date = new Date())`; tras construir `views`, `confirmations: [...confirmations.data, ...views.flatMap(({ date, view }) => autoAwayConfirmations(view, date, now))]`. `rangeMeals` las cuenta como `already` sin cambios. En `ResolveRangePage.tsx:82` basta el valor por defecto (o pasar su `now` si ya lo tiene).
- **`src/pages/TodayPage.tsx`**: con `day.status === 'ready'`, `const confirmations = [...day.confirmations, ...autoAwayConfirmations(day, date, now)]` (memoizar con `useMemo` sobre `day`, `date`, `now`) y usarlo en: el filtro de `nowMeal` (línea ≈124), `DaySummary` (≈191), `hasResolvableMeal({ menu: day.menu, confirmations }, date, now)` (≈192) y el `find` de la confirmación de cada `MealCard` (≈213). `reloadKey={day.confirmations.length}` (≈188) se queda con las reales.
- **`src/lib/mealConfirmationText.ts`**: `export const AUTO_AWAY_TEXT = 'Fuera de casa · estaba planificado'`; `confirmationSummary` devuelve ese texto si `confirmation.auto`.
- **`src/pages/today/MealConfirmation.tsx`**: si `confirmation.auto`, el mismo bloque `bg-secondary` con `CircleCheck` y el resumen, pero en lugar de `UndoButton`, si `isConfirmable(date, entry.meal, now)`, un `Link` «Cambiar» a `confirmMealPath(date, entry.meal, 'fuera')` con las clases del enlace «Fuera o saltada» (`inline-flex min-h-11 items-center self-start text-body underline`). Sin `isConfirmable` (más de 7 días), solo el resumen.
- **No se tocan**: `ConfirmMealPage.tsx` (su comprobación de «ya confirmada», línea 69, usa las reales: con una derivada el formulario se abre), `ConfirmMealForm.tsx` (ya trae a todos en «Fuera» por `awayMeals`), `MealCard.tsx` (con `confirmation` definida ya pinta `CircleCheck` plegada).

## Criterio de «hecho» (B)
- `typecheck`, `lint`, `test`, `test:coverage` (≥ 80 %), `build` en verde; E2E de `today`/`pending` (los specs que toquen «Hoy», «Pendientes» y el rango).
- Con `plan_away` de las dos personas en el desayuno de ayer: no sale en «Pendientes» ni en «Te faltan N»; en «Hoy» de ayer sale «Fuera de casa · estaba planificado» y suma kcal en el resumen; «Cambiar» abre el formulario con los dos en «Fuera»; confirmar «ligera» la sustituye y «Deshacer» la devuelve. Con solo una persona fuera, sigue pendiente y el formulario la trae en «Fuera».
- Sin migración ni Edge Functions: se fusiona sin pasos previos.

---

## NOT Building
- Editar una regla (se quita y se crea otra); reglas fuera de «Plan» (perfil).
- Que «Quitar ausencias» del rango anule reglas (se anulan día a día desde la tarjeta).
- Pista «por la regla» en `PlanMealCard` (cambiaría `PlanAway` en `planResolve.ts`, compartido con la 21).
- Materializar la auto-resolución en `meal_confirmations`; auto-resolución por persona cuando solo una está fuera (fase 25, apartado D).
- Tocar `planResolve.ts`, `ConfirmMealForm`, `confirm_meal`, `resolve_meals` o `mealConsumption.ts`.

---

## Testing Strategy

### Unit Tests
| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `ruleCovers` | regla L y X desde 30-11, lunes 30-11 | true | — |
| `ruleCovers` | mismo, martes 1-12 / domingo antes de `startsOn` / día después de `endsOn` | false | sí |
| `ruleCovers` | `endsOn` = ese día | true (incluido) | sí |
| `effectiveAway` | manual + regla el mismo día | una sola entrada | sí |
| `effectiveAway` | regla + anulación ese día | sin entrada | — |
| `effectiveAway` | anulación sin regla, manual ese día | manual se queda (la anulación solo quita lo de la regla) | sí |
| `effectiveAway` | fechas fuera de `dates` | no aparecen | sí |
| `weekdaysText` | `[1,3]` / `[1,2,3,4,5]` / `[1..7]` / `[5]` | «Lunes y miércoles» / «De lunes a viernes» / «Todos los días» / «Viernes» | — |
| `removalFor` | empieza mañana / hoy / hace 10 días | delete / delete / end con ayer | sí |
| `ruleInputError` | sin días / desde ayer / hasta < desde / válido | mensajes / null | — |
| `fetchPlanRange` | filas de las 4 tablas | `away` efectivo | — |
| `fetchPlanRange` | falla `plan_away_rules` o `plan_away_skips` | `LOAD_FAILED` | sí |
| `fetchBatchPlan` | regla que cubre una comida de la tanda | `away` la incluye | — |
| `setAway` | true / false | `rpc('set_plan_away', {…, away})`, `markPlanChanged` | — |
| `setAway` | error `invalid_away` | mensaje mapeado | sí |
| `createAwayRule` / `removeAwayRule` | ok / 0 filas | null / `GONE_MESSAGE` | sí |
| `AwayRules` | abrir, crear, quitar, error de validación con foco, persona no editable sin «Quitar», una sola persona sin selector «Quién» | — | sí |
| `confirmStarted` | ayer / hoy antes y después de hora − 30 / mañana | true / false,true / false | — |
| `isConfirmable` | casos actuales | sin cambios (los tests existentes siguen verdes) | — |
| `isAllAway` | todos fuera / uno / casa sin miembros / comida libre | true / false / false / false | sí |
| `pendingMeals` | todos fuera ayer | no pendiente | — |
| `pendingMeals` | uno fuera ayer | pendiente | — |
| `autoAwayConfirmations` | todos fuera, ya en hora, sin real | una con `auto`, logs away/normal y macros ×1 | — |
| `autoAwayConfirmations` | con confirmación real / antes de hora / otra fecha confirmada en el rango | ninguna / ninguna / sí la crea | sí |
| `autoAwayConfirmations` | persona sin objetivo | `macros: null` | sí |
| `loadRange` | rango con una comida de todos fuera | `rangeMeals(...).already` la cuenta | — |
| `confirmationSummary` | `auto: true` | `AUTO_AWAY_TEXT` | — |
| `TodayPage` | comida derivada | texto, «Cambiar» con `?como=fuera`, sin «Deshacer», kcal en el resumen, no es «Ahora» | — |

### Edge Cases Checklist
- [ ] Regla de un día que no existe en la dieta (comida que ese día no está): no molesta, el plan solo mira el menú.
- [ ] Dos reglas solapadas de la misma persona y comida: unión, una anulación las anula a las dos.
- [ ] Persona que sale de la casa: sus reglas y anulaciones se borran en cascada.
- [ ] Dos móviles tocando «Fuera» a la vez: la RPC es idempotente.
- [ ] Permiso denegado: la pareja no puede crear ni quitar reglas del admin (RLS) y la UI no ofrece «Quitar».
- [ ] Auto-resolución en un día > 7 días atrás: se ve, sin «Cambiar».
- [ ] Fallo de red al cargar reglas: `fetchPlanRange` → `LOAD_FAILED` (la pantalla ya pinta su error).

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
npx vitest run src/lib/planAwayRules.test.ts src/lib/plan.test.ts src/pages/plan   # A
npx vitest run src/lib/pendingMeals.test.ts src/lib/mealAutoAway.test.ts src/lib/mealRange src/lib/mealConfirmationText.test.ts src/pages/TodayPage.test.tsx   # B
```

### Full Test Suite
```bash
npm test
npm run test:coverage
npm run build
```
EXPECT: sin regresiones, cobertura ≥ 80 %, precache sin cambios notables.

### Database Validation (A)
```bash
npm run db:reset
npm run db:test
npm run db:types
```
EXPECT: migración aplicada, pgTAP en verde, tipos regenerados sin diff inesperado.

### Browser Validation
```bash
npm run dev
```
Con `dani@demo.test` / `demo-1234`, a 390 px en claro y oscuro: A → «Plan» › «Fuera cada semana»; B → «Hoy» de un día con las dos personas fuera (marcar con «Fuera varios días» para hoy y esperar a la hora, o un día pasado). `/impeccable critique` de cada pantalla.

### E2E
```bash
npm run test:e2e -- <specs de plan (A) / today y pending (B)>
```
⚠ El E2E incrusta `.env.local` y usa la base local compartida con la fase 21.

---

## Acceptance Criteria
- [ ] Criterio de «hecho» de la parte (arriba) cumplido
- [ ] Validaciones en verde
- [ ] Tests nuevos escritos y en verde (un test por cada arreglo de lógica en la revisión)
- [ ] UI conforme a `DESIGN.md` y comprobada a 390 px en claro y oscuro

## Completion Checklist
- [ ] Sigue los patrones de `plan.ts`/`AwayRange`/pgTAP existentes
- [ ] Errores como `Result` con mensajes en español
- [ ] Sin `console.log` ni código muerto (quitar `UNIQUE_VIOLATION` si queda sin uso)
- [ ] Nota de la fase en `.claude/rules/consumo-y-plan.md` (cada parte añade la suya)
- [ ] Al cerrar la última parte: PRD → fase 22 `complete` con enlace a `plans/completed/fuera-recurrente.plan.md`; Open Questions que resuelva

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Compartido con la fase 21: `PlanPage.tsx`** | Alta | Bajo | A solo añade un import y una línea bajo `<AwayRange …/>`; la 21 se rebasa sobre la 22 |
| **Compartido con la 21: `src/lib/planResolve.ts`** | Baja | Medio | Esta fase **no lo toca** (la combinación va en `plan.ts`/`planAwayRules.ts`); `PlanAway` se reutiliza tal cual |
| **Compartido con la 21: `src/types/database.ts`** | Alta | Bajo | Solo lo cambia A con `db:types`; tras rebasar, la 21 lo regenera (no fusionar a mano) |
| **Compartido con la 21: timestamps de migraciones** | Media | Alto | A usa `20261128120000_plan_away_rules`; la 21 debe usar `20261129…` o posterior (nota en la carpeta compartida). En producción se aplican con `apply_migration` por nombre |
| Compartido con la 21: `ConfirmMealForm` («para los dos») | Baja | — | Esta fase no lo toca |
| Base local de Supabase compartida entre worktrees | Media | Medio | No lanzar `db:reset`/E2E a la vez que la sesión de la 21; avisar antes |
| Fusionar A sin aplicar la migración | Baja | Alto | `apply_migration` + `list_migrations` antes de fusionar; `fetchPlanRange` fallaría en toda la app |
| Rendimiento de `fetchPlanRange` (dos consultas más) | Baja | Bajo | Van en el mismo `Promise.all`; índices por `(household_id, user_id)`; pocas filas por casa |
| Quitar una regla vía API saltándose el cliente | Baja | Bajo | La RLS impide borrar reglas empezadas y reescribir `ends_on` hacia atrás |
| Fase 25 (confirmación por persona) | — | — | Su apartado D pasa `autoAwayConfirmations` a por persona: hoy exige toda la casa fuera |

## Notes
- B funciona sin A (con `plan_away` y el «fuera» por rango de la S2); con A, también para las reglas, sin código extra.
- La «media» del PRD es el resumen del día (`dayIntake` en `DaySummary`): no hay más medias en la app.
- Confianza de implementación en una pasada: 8/10 (A), 8/10 (B).
