# Plan: Fase 25 «Plan por persona»

## Summary
Cada persona de la casa come, ve y confirma lo suyo. Cuatro partes fusionables por separado y **en serie** (cada una parte de `master` con la anterior fusionada): **25a** opción por persona (A), **25b** confirmación por persona en la base, la propuesta de stock y el formulario de la casa (B, núcleo), **25c** «Mi día · Casa» en Hoy y Pendientes y pasar a por persona lo anterior (B, UI + D), **25d** lo que comí de verdad (C) y cierre de la fase.

## User Story
Como miembro de la casa, quiero elegir, ver y confirmar mis comidas por separado de mi pareja, para que mi día, mis macros y el stock cuenten lo que de verdad comí yo.

## Problem → Solution
Hoy la opción, la confirmación y los macros son de la casa: una opción por comida, una confirmación que gasta lo de los dos y, si cambias una cantidad, solo se marca `adjusted` con los macros planificados → opción por persona encima de la de la casa, confirmación por persona (la olla y la tanda con la primera que come), deshacer por persona, «Mi día» por defecto y macros de lo que se comió.

## Metadata
- **Complexity**: XL (partido en 4)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 25 «Plan por persona»
- **Estimated Files**: ~45 (entre las 4 partes)
- **Migraciones**: `20261205120000_plan_person_choices.sql` (25a), `20261205130000_meal_person_confirm.sql` (25b). 25c y 25d sin migración.

## Decisiones (Decisions Log del PRD, 28-11-2026)
1. **Elegir por persona**: la elección de la tarjeta de «Plan» sigue siendo de la casa; «Distinta para cada uno» abre una fila por persona con su punto de color.
2. **Tanda**: quien elige para sí una opción sin el plato de la tanda sale de la tanda ese día, como si comiera fuera: con n raciones y solo uno comiendo de la tanda quedan n − 1. La tarjeta lo avisa.
3. **Confirmar desde «Mi día»**: confirmo lo mío y, si la otra persona tiene esa comida pendiente (y no está fuera), la casilla «{Nombre} también: comió lo del plan» la confirma a la vez. Desde «Casa» salen los dos.
4. **Pendientes**: cada móvil cuenta solo lo suyo; «Casa» enseña las de los dos con quién falta.
5. **Confirmaciones viejas**: se conservan; sus salidas de stock quedan «de la comida» (`for_user` null) y vuelven solo al deshacer a la última persona.

Decisiones técnicas tomadas en el plan (no preguntar):
- Tabla nueva `plan_person_choices` (no columna en `plan_choices`): PK limpia por persona y la elección de la casa no cambia.
- `meal_confirmations` sigue siendo el registro **de la comida** (lo crea la primera persona que confirma; ahí cuelgan la olla, la tanda y las salidas viejas). `meal_logs` ya es por persona. Las salidas personales llevan `stock_movements.for_user`.
- **Modelo de tanda**: la primera persona que come cocina la tanda **entera** (todas las raciones, también la de ahora de quien aún no ha confirmado) y la guarda como plato preparado; **cada** persona que come gasta 1 ración de ese plato con su propia salida (`for_user`). Así cuadra en todos los órdenes: uno come y el otro fuera → quedan n − 1; deshacer a uno devuelve su ración; deshacer al último borra la tanda.
- «Para toda la semana» y «Copiar semana» solo tocan la elección de la casa; las de cada persona se quedan (documentado en la regla).
- `undo_meal_confirmation(hid, date, meal)` de 3 argumentos se mantiene como compatibilidad (deshace a todos) para el cliente viejo entre la migración y el despliegue; la de 4 argumentos es la nueva.

---

## UX Design

Lectura obligatoria P0 para toda parte con UI: `DESIGN.md` y `PRODUCT.md`. Componentes y tokens: `Card` (`rounded-card`, `shadow-recipiente`), `Segmented` (`src/components/`), `CheckboxRow`, `ChoiceInput`, `PersonDot` (`src/components/PersonDot.tsx`, colores `--person-1/2`), `Badge`, `FloatingNotice`; textos en español, zonas táctiles ≥ 44 px (`min-h-11`), cantidades con `tabular-nums`, iconos Lucide con `strokeWidth={1.9}`. Nada de hex sueltos.

### Before
```
Plan · Almuerzo                Hoy                         Confirmar almuerzo
(•) Tostada de jamón           Almuerzo · Tostada jamón    [usuario 1: Comí ▾] [usuario 2: Comí ▾]
( ) Tostada de aguacate        usuario 1 420 kcal · usuario 2 380     Sale del stock: jamón 160 g (los dos)
☐ usuario 1 fuera ☐ usuario 2 fuera       [Confirmar]                 [Confirmar]  → una confirmación de la casa
```
### After
```
Plan · Almuerzo                    Hoy   [Mi día | Casa]          Confirmar almuerzo (Mi día)
(•) Tostada de jamón               Almuerzo · Tostada aguacate ●   Tú: [Comí] [Con ajustes] [Otra] [Fuera]
( ) Tostada de aguacate            420 kcal                        Lo que comí: aguacate [ 90 ] g   (25d)
[Distinta para cada uno]           [Confirmar]                     Sale del stock: aguacate 90 g, pan 60 g
  ● usuario 1  ( ) jamón (•) aguacate                                   ☑ usuario 2 también: comió lo del plan
  ● Ana   (•) jamón ( ) aguacate                                   [Confirmar]
[Igual para los dos]
Tanda: «Ana no come de la tanda este día.»
```

### Interaction Changes
| Touchpoint | Before | After | Parte |
|---|---|---|---|
| Plan · tarjeta | Una opción para los dos | + «Distinta para cada uno» / «Igual para los dos», fila por persona con `PersonDot` | 25a |
| Hoy · tarjeta | Opción de la casa | Con opción distinta, cada persona con su punto y su opción | 25a |
| Compra / avisos | Opción de la casa | Suma la opción de cada uno | 25a |
| Confirmar | Una vez para la casa | Por persona; quien ya confirmó sale como «Ya confirmado» | 25b |
| Hoy · comida confirmada | «Deshacer» de la casa | «Deshacer» por persona y «Confirmar lo de {Nombre}» si falta | 25b |
| Hoy / Pendientes | Día de la casa | Abre en «Mi día» con `Segmented` «Mi día · Casa» (`?vista=casa`) | 25c |
| Confirmar desde Mi día | — | Solo yo + «{Nombre} también: comió lo del plan» | 25c |
| Fuera recurrente | Auto solo si toda la casa está fuera | Auto por persona | 25c |
| Confirmación · principales | Cambiar cantidad = `adjusted` con macros del plan | Mis principales editables (en unidad de ración si la hay) y kcal recalculadas | 25d |

---

## Mandatory Reading (todas las partes)

| Priority | File | Why |
|---|---|---|
| P0 | `CLAUDE.md`, `.claude/rules/consumo-y-plan.md`, `.claude/rules/stock-y-compra.md` | Reglas del área (confirmación, tandas, culillos, despliegue) |
| P0 | `DESIGN.md`, `PRODUCT.md` | Si la parte toca UI |
| P0 | `supabase/migrations/20261114130000_meal_confirmations.sql` | Tablas de confirmación, `consume_food`/`consume_dish`, `confirm_meal` original |
| P0 | `supabase/migrations/20261127120000_meal_other.sql` | `confirm_meal` vigente (con `other`) |
| P0 | `supabase/migrations/20261125120000_stock_consume.sql:49-140` | `undo_meal_confirmation` vigente |
| P0 | `supabase/migrations/20261124120000_meal_range.sql` | `resolve_meals` vigente |
| P0 | `supabase/migrations/20261102170000_meal_plan.sql` | `plan_choices`, `save_plan`, `plan_entries_valid` |
| P0 | `src/lib/planResolve.ts`, `src/lib/dayMenu.ts`, `src/lib/dayView.ts` | Resolución del plan y vista del día |
| P0 | `src/lib/mealConsumption.ts` | Propuesta de salida, tanda, culillos |
| P0 | `src/lib/mealLogs.ts`, `src/lib/mealIntake.ts` | Cliente de las RPC y macros |
| P1 | `src/lib/shoppingNeeds.ts`, `src/lib/mealNeeds.ts`, `src/lib/planBatches.ts`, `src/lib/plan.ts` | Compra, avisos, tandas |
| P1 | `src/lib/pendingMeals.ts`, `src/lib/mealAutoAway.ts`, `src/lib/mealRange.ts`, `src/lib/mealRangeLoad.ts` | Pendientes, auto-ausencia, rango |
| P1 | `src/pages/today/ConfirmMealForm.tsx`, `ConfirmMealPage.tsx`, `MealConfirmation.tsx`, `MealCard.tsx`, `useCulillos.ts`, `OtherMealCard.tsx`, `useOtherMeal.ts` | Confirmación |
| P1 | `src/pages/TodayPage.tsx`, `src/pages/PendingPage.tsx`, `src/pages/today/PendingSummary.tsx`, `DaySummary.tsx`, `src/pages/ResolveRangePage.tsx` | Hoy y Pendientes |
| P1 | `src/pages/plan/PlanMealCard.tsx`, `PlanPage.tsx` | Plan |
| P2 | `supabase/tests/meal_confirmations.test.sql`, `meal_other.test.sql`, `meal_range.test.sql`, `meal_plan_rls.test.sql` | Patrón pgTAP |
| P2 | `src/lib/planTestKit.ts`, `src/lib/dietTestKit.ts`, `src/lib/mealConsumption.test.ts`, `src/pages/today/ConfirmMealPage.test.tsx` | Patrón Vitest |

## External Documentation
No external research needed — feature uses established internal patterns (Supabase RPC `security definer`, pgTAP, Vitest + Testing Library con happy-dom).

---

## Patterns to Mirror

### RPC security definer con errores con nombre
```sql
-- SOURCE: supabase/migrations/20261102170000_meal_plan.sql:126-137
create function public.save_plan(hid uuid, choices jsonb, dropped_batch_meals jsonb default '[]')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if not private.plan_entries_valid(choices) ... then
    raise exception 'invalid_choice';
  end if;
```
Siempre `revoke execute ... from public, anon; grant execute ... to authenticated;`. Para mapear errores de datos: `exception when raise_exception then raise; when others then raise exception 'invalid_…'` (ver `resolve_meals`).

### Tabla sin FK directa a households (evita PGRST201)
```sql
-- SOURCE: supabase/migrations/20261114130000_meal_confirmations.sql:26-46 (meal_logs)
-- Sin FK directa a households (como plan_away): ... PostgREST vería la tabla como puente ...
constraint meal_logs_member_fkey foreign key (household_id, user_id)
  references public.household_members (household_id, user_id) on delete cascade,
```

### Cliente con Result
```ts
// SOURCE: src/lib/mealLogs.ts:117-121
export async function undoMealConfirmation(householdId: string, date: string, meal: MealType): Promise<Result<null>> {
  const { error } = await supabase.rpc('undo_meal_confirmation', { hid: householdId, on_date: date, which_meal: meal })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}
```
Los textos de los errores con nombre (`already_confirmed`, `confirmation_changed`, `invalid_choice`…) viven en `src/lib/catalogErrors.ts` (`catalogErrorMessage`): añade ahí los nuevos si hace falta.

### Guardado del plan con `markPlanChanged()`
```ts
// SOURCE: src/lib/plan.ts:115-125 (savePlan) — tras escribir, markPlanChanged() para que los avisos se recalculen.
```

### pgTAP
```sql
-- SOURCE: supabase/tests/meal_other.test.sql:1-40
begin; create extension if not exists pgtap with schema extensions; select plan(N);
-- usuarios en auth.users, pg_temp.login(uid), pg_temp.hid(), pg_temp.stock(...), pg_temp.qty(item)
-- throws_ok(pg_temp.sql_conf(...), 'P0001', 'already_confirmed', '...')
select * from finish(); rollback;
```

### Sin logging
El proyecto no registra en consola: errores al usuario por `Result.error` y `role="alert"`. Nada de `console.log`.

---

## NOT Building
- Copiar semana / «Para toda la semana» por persona (solo la elección de la casa).
- Tandas por persona: la tanda sigue siendo de la casa.
- Notificaciones push de pendientes (no existen).
- Editar los fijos de la receta por persona: son de la olla.
- Comida libre «¿Cómo fue?» (fase 29).
- Repartir por persona los gramos de las confirmaciones viejas.

---

# Parte 25a — Opción por persona (A)

**Rama**: la crea la sesión desde la rama de la fase. **Migración**: `supabase/migrations/20261205120000_plan_person_choices.sql`.

### Files to Change
| File | Action |
|---|---|
| `supabase/migrations/20261205120000_plan_person_choices.sql` | CREATE |
| `supabase/tests/plan_person_choices.test.sql` | CREATE |
| `supabase/seed.sql` | UPDATE (una elección personal de Ana en un almuerzo con ≥ 2 opciones, esta semana) |
| `src/types/database.ts` | UPDATE (`npm run db:types`) |
| `src/lib/planResolve.ts` (+test) | UPDATE: `PersonChoice`, `PlanRecords.personChoices`, `PlannedMeal.personOptions`, opt-outs de tanda |
| `src/lib/plan.ts` (+test) | UPDATE: cargar `plan_person_choices`, `setPersonChoices`, opt-outs en `fetchBatchPlan` |
| `src/lib/dayMenu.ts` (+test) | UPDATE: `personMenu` |
| `src/lib/dayPortions.ts` (+test) | UPDATE: `diners` por comida |
| `src/lib/dayView.ts` (+test) | UPDATE: `DayPerson.menu`, `mealGroups` |
| `src/lib/planBatches.ts` (+test) | UPDATE: raciones sin quien sale de la tanda |
| `src/lib/shoppingNeeds.ts` (+test) | UPDATE: por grupos |
| `src/lib/mealNeeds.ts` (+test) | UPDATE: alimentos de todas las opciones de la comida |
| `src/lib/mealConsumption.ts` (+test) | UPDATE: propuesta por grupos |
| `src/lib/mealIntake.ts`, `mealOther.ts`, `mealRange.ts`, `mealAutoAway.ts` | UPDATE: `plannedMealMacros(person, meal, person.menu)` |
| `src/lib/planText.ts` / `src/pages/plan/PlanMealCard.tsx`, `PlanPage.tsx` (+tests) | UPDATE: UI «Distinta para cada uno» |
| `src/pages/today/MealCard.tsx`, `CookingCardPage.tsx` (+tests) | UPDATE: enseñar la opción de cada uno |
| `src/lib/plan.ts` callers en `src/lib/today.ts`, `planWeek.ts` | UPDATE si construyen `PlanRecords` a mano (añadir `personChoices: []`) |

### Task A1: Migración `plan_person_choices`
```sql
-- Fase 25A: opción por persona. Encima de la elección de la casa (plan_choices), cada persona puede comer otra
-- opción del mismo bloque ese día. Sin fila = come la de la casa. Dato compartido de la casa: cualquier miembro.
create table public.plan_person_choices (
  household_id uuid not null,
  plan_date date not null,
  meal public.meal_type not null,
  user_id uuid not null,
  option_id uuid not null,
  updated_at timestamptz not null default now(),
  primary key (household_id, plan_date, meal, user_id),
  -- Sin FK directa a households (como plan_away y meal_logs: evita PGRST201); la casa llega por las compuestas.
  constraint plan_person_choices_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade,
  constraint plan_person_choices_option_fkey foreign key (household_id, option_id)
    references public.diet_options (household_id, id) on delete cascade
);
create index plan_person_choices_option_idx on public.plan_person_choices (household_id, option_id);

alter table public.plan_person_choices enable row level security;
create policy "Miembros ven las elecciones por persona" on public.plan_person_choices
  for select to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.plan_person_choices from anon, authenticated;
grant select on public.plan_person_choices to authenticated;

-- choices: [{plan_date, meal, user_id, option_id|null}] (null = vuelve a la de la casa), 1–100, sin repetir
-- (fecha, comida, persona). Todo o nada. Errores: not_member, invalid_choice.
create function public.set_person_choices(hid uuid, choices jsonb) returns void
language plpgsql security definer set search_path = '' as $$ ... $$;
```
- Validar: miembro; `jsonb_typeof = 'array'`, 1–100; cada elemento con fecha, comida y `user_id` miembro de la casa; sin duplicados `(plan_date, meal, user_id)`; la opción (si no es null) es de la casa y de un bloque de esa comida (mismo `join diet_options/diet_slots ... s.meal <> meal` que `save_plan`). Errores de formato → `invalid_choice` (`when raise_exception then raise; when others then raise exception 'invalid_choice'`).
- Borra las de `option_id` null; `insert ... on conflict (household_id, plan_date, meal, user_id) do update set option_id = excluded.option_id, updated_at = now()`.
- `revoke/grant` como siempre.
- **GOTCHA**: cuando `option_id` coincide con la de la casa, el cliente manda null (no guardar duplicados); el servidor no lo sabe (la opción por defecto la decide el cliente), así que no lo comprueba.

### Task A2: pgTAP `plan_person_choices.test.sql`
Casos (≈10): miembro inserta y lee; null borra; opción de otro bloque (desayuno en almuerzo) → `invalid_choice`; persona que no es de la casa → `invalid_choice`; duplicado en el mismo array → `invalid_choice`; no miembro → `not_member`; otra casa no ve las filas (RLS); `insert` directo denegado (`42501`); borrar la opción de la dieta borra en cascada; borrar el hogar borra en cascada.

### Task A3: Tipos y resolución (`planResolve.ts`, `dayMenu.ts`)
```ts
// planResolve.ts
export type PersonChoice = { date: string; meal: MealType; userId: string; optionId: string }
export type PlanRecords = { choices: PlanChoice[]; personChoices: PersonChoice[]; away: PlanAway[]; batches: CookingBatch[]; ruleAway?: PlanAway[] }
export type PlannedMeal = { ...; personOptions: Record<string, DietOption> } // solo las que son de slot.options y ≠ option
// Quién sale de la tanda en esa comida: su opción personal no lleva el plato de la tanda.
export function batchOptOuts(meal: PlannedMeal, dishId: string): string[]
```
- `resolveWeek` rellena `personOptions` (ignora la que no está en `slot.options`, y en comida libre queda `{}`).
- `dayMenu.ts`: `export function personMenu(menu: MenuEntry[], personChoices: PersonChoice[], date: string, userId: string): MenuEntry[]` — sustituye `option` por la elegida por esa persona si está en `entry.slot.options`; si no, deja la de la casa.
- Todos los sitios que construyen `PlanRecords` (tests y kits: `planTestKit.ts`, `src/lib/today.ts`, `mealRangeLoad.ts`, `pendingMeals.ts`…) añaden `personChoices` (`[]` por defecto). Busca `choices:` con `grep -rn "away: \[\]" src` para encontrarlos.

### Task A4: Raciones por comida (`dayPortions.ts`) y vista del día (`dayView.ts`)
- `computeDayPortions(menu, person, catalog, diners: number | ((meal: MealType) => number))`: `composeMeals` usa `typeof diners === 'number' ? diners : diners(entry.meal)` en `fixedMacros`. Tests: con una función, los fijos `batch` se dividen entre los de esa comida.
- `DayPerson` gana `menu: MenuEntry[]` (su menú: `personMenu(menu, data.plan.personChoices, date, userId)`). `buildDayView`: `diners(meal)` = personas con objetivo (`status === 'ready'`) cuya opción en esa comida es la misma que la de la persona calculada (mismo `option?.id`). Mantener el criterio actual de no descontar las ausencias.
- `homePortions(view, person, meal, menu = person.menu)` (antes `view.menu`) y mismo `diners` por comida.
- Nuevo:
```ts
// Quienes comen en casa esa comida, agrupados por la opción que comen (la de la casa primero). Sin opción o libre: [].
export function mealGroups(view: DayView, meal: MealType, eaters?: string[]): Array<{ entry: MenuEntry; people: DayPerson[] }>
```
  `eaters` (opcional) sustituye a «no está fuera según el plan»: es la lista de quienes comen ahora (para la confirmación). Las personas se toman con `eatingAtHome` si están en `eaters` y el plan las tenía fuera.
- `view.menu` sigue siendo el menú de la casa (lo usan el orden de comidas, `needsConfirmation`, `hasResolvableMeal`…).
- `plannedMealMacros(person, meal, menu)`: los llamadores pasan `person.menu` (`mealAutoAway.ts`, `mealRange.ts`, `ConfirmMealForm.tsx:229`, `mealOther.ts`). `mealOther.dishServing` sustituye la entrada en `person.menu`.

### Task A5: Compra, avisos y propuesta de salida
- `shoppingNeeds.computeNeeds`: el bucle `for (const entry of view.menu)` pasa a `for (const meal of view.menu.map(e => e.meal)) for (const { entry, people: present } of mealGroups(view, meal))`; el resto del cuerpo igual, con `present` del grupo (fijos por ración × `present.length`, tanda una vez por tanda con `batchesSeen`, platos preparados por grupo). Test del success signal: usuario 1 jamón, usuario 2 aguacate → la lista pide los dos, cada uno con sus gramos; fijos por ración de cada opción solo × 1.
- `mealNeeds.mealNeedsFor`: los `foodIds`/`dishIds` de una comida salen de **todas** las opciones que se comen ese día (la de la casa ∪ las personales con personas no fuera). Lee `src/lib/mealNeeds.ts` entero antes de tocarlo; `dinerIds` sin cambios.
- `mealConsumption.consumptionProposal`: la entrada `entry` pasa a `meal: MealType`; dentro, `mealGroups(view, meal, eaters)` y el cuerpo actual por grupo (cada grupo con su `entry` y sus `eaters`), sumando las líneas del mismo `key` (gramos y `covers`). La tanda solo en el grupo cuya opción lleva `batch.dishId`. Ajustar llamadores (`ConfirmMealForm`, `mealUsage`, tests). `mealUsage(meal, view, date)` igual.
- `mealFoodIds(entry, catalog)` (mealNeeds) sigue por entrada; en `ConfirmMealForm` («¿Congelas lo fresco?») unir las de los grupos.

### Task A6: Tandas
- `planBatches.mealServings(meal, peopleCount, dishId?)`: resta `awayUserIds ∪ batchOptOuts(meal, dishId)` (sin `dishId`, como hoy). Llamadores en `proposeBatches`, `splitServings`, `batchSummary` pasan el plato de la tanda.
- `plan.fetchBatchPlan`: además de `away`, devuelve como «fuera de la tanda» a quien tenga en esas comidas una `plan_person_choices` cuya opción no lleva el plato: dos consultas (`plan_person_choices` de las fechas de la tanda; `diet_option_items(option_id, dish_id, alt_group, selected)` de esas opciones; lleva el plato si hay un item con `dish_id = batch.dishId` y `alt_group is null or selected`). Se añaden a `away` del `BatchContext` (comentario: `away` = fuera ∪ fuera de la tanda). Test con supabase simulado como en `plan.test.ts`.
- Con eso `planBatch` (mealConsumption) ya no cuenta raciones para quien sale de la tanda.

### Task A7: UI de «Plan» (`PlanMealCard.tsx`, `PlanPage.tsx`)
- Props nuevas: `onChoosePerson: (meal: PlannedMeal, userId: string, option: DietOption | null) => void` y `onSameForAll: (meal: PlannedMeal) => void`.
- Con `slot.options.length ≥ 2` y `people.length ≥ 2`, bajo `OptionChoice`: botón ghost «Distinta para cada uno» (icono `Users`). Al pulsar (estado local) o si ya hay alguna en `personOptions`, se ve por persona un `fieldset` con `legend` «{PersonDot} {Nombre}» y las opciones como radios (`ChoiceInput`, `name={`${date}-${meal}-${userId}`}`), marcada `personOptions[userId] ?? option`. Elegir la de la casa manda `null`. Debajo, «Igual para los dos» (borra las personales de esa comida).
- La elección de arriba («para la casa») queda rotulada «Para la casa» cuando el desglose está abierto.
- Tanda: si `meal.batchId` y alguien sale de la tanda: nota `text-label text-muted-foreground` con `CookingPot`: «{Nombre} no come de la tanda este día.».
- `PlanPage`: `handleChoosePerson` llama a `setPersonChoices(householdId, [{date, meal, userId, optionId}])` (nuevo en `plan.ts`, con `markPlanChanged()`) con el mismo patrón de «guardando» y error por comida que `handleChoose` (ver `PlanPage.tsx:205-225`). Cambiar la opción de la casa **no** saca de la tanda a quien tiene una personal (lo hace solo `batchMealsBrokenBy` con la de la casa, como hoy).
- Test (`PlanPage.test.tsx`): abrir «Distinta para cada uno», elegir para Ana → llama a la RPC con su fila; «Igual para los dos» manda null para las dos personas; nota de tanda.

### Task A8: «Hoy» y ficha de cocina
- `MealCard.tsx`: si las personas de la comida no comen todas la misma opción, bajo el título una línea por persona: `PersonDot` + «{Nombre}: {opción}». Las cantidades de cada persona salen ya de su `portions` (calculadas con su menú).
- `CookingCardPage.tsx`: una sección por grupo de `mealGroups` (si hay más de uno, título con la opción y los nombres). Lee el fichero y `src/lib/cookingCard.ts` antes; si `cookingCard` recibe `entry`, llámalo por grupo.

### Done 25a
- [ ] pgTAP verde (`npm run db:test`), tipos regenerados, seed ampliado.
- [ ] Success signal en tests: usuario 1 jamón / usuario 2 aguacate → cada `DayPerson.portions` con lo suyo; `computeNeeds` pide jamón y aguacate; la confirmación (aún de la casa) propone lo de cada uno.
- [ ] Tanda: con Ana en otra opción, `mealServings` y `planBatch` cuentan una ración menos.
- [ ] Regla `consumo-y-plan.md`: párrafo «Opción por persona (fase 25A)». PRD: no cambiar el estado de la fase (lo cierra 25d).
- [ ] Despliegue: `apply_migration` de `plan_person_choices` **antes** de fusionar (el cliente la pide en `fetchPlanRange`: sin la tabla no carga el plan en ninguna pantalla).

---

# Parte 25b — Confirmación por persona: base, propuesta y formulario de la casa (B, núcleo)

**Migración**: `supabase/migrations/20261205130000_meal_person_confirm.sql`. Al acabar, la app confirma y deshace por persona; la pantalla de confirmación sigue enseñando a todas las personas **que aún no han confirmado** (como «Casa»). «Mi día» es 25c.

### Files to Change
| File | Action |
|---|---|
| `supabase/migrations/20261205130000_meal_person_confirm.sql` | CREATE |
| `supabase/tests/meal_person_confirm.test.sql` | CREATE; ajustar `meal_confirmations.test.sql`, `meal_other.test.sql`, `meal_range.test.sql`, `stock_rls.test.sql` si llaman a la RPC de deshacer o comprueban «ya confirmada» |
| `src/types/database.ts` | UPDATE |
| `src/lib/mealLogs.ts` (+test) | UPDATE |
| `src/lib/mealConsumption.ts` (+test) | UPDATE: dueño de cada línea, nuevo modelo de tanda, `started` |
| `src/pages/today/ConfirmMealPage.tsx`, `ConfirmMealForm.tsx`, `PlanStockCard.tsx`, `useCulillos.ts` (+tests) | UPDATE |
| `src/pages/today/MealConfirmation.tsx`, `MealCard.tsx` (+tests) | UPDATE: deshacer por persona, «Confirmar lo de {Nombre}» |
| `src/lib/catalogErrors.ts` | UPDATE si hace falta texto para `already_confirmed` («{…} ya está confirmada: vuelve a cargar.») |

### Task B1: Migración
```sql
-- Fase 25B: confirmación por persona. meal_confirmations sigue siendo el registro de la comida (lo crea la primera
-- persona que confirma; de él cuelgan la olla, la tanda y las salidas de antes de esta fase). Cada persona tiene su
-- meal_log y sus salidas (stock_movements.for_user). Las salidas con for_user null son de la comida: vuelven al
-- deshacer a la última persona que comió.
alter table public.stock_movements
  add column for_user uuid,  -- sin FK, como user_id: quien se va de la casa no rompe el historial
  add constraint stock_movements_for_user_meal check (for_user is null or plan_date is not null);
```
1. **`private.consume_food` / `private.consume_dish`**: `drop function` de las versiones de 6 argumentos y recrear con un séptimo `owner uuid` (sin default), copiando el cuerpo de `20261114130000_meal_confirmations.sql:133-228` y poniendo `for_user` = `owner` en los tres `insert into public.stock_movements` con `plan_date`. Comprobar con `grep -n "consume_food\|consume_dish" supabase/migrations/*.sql` que nadie más las llama (solo `confirm_meal`).
2. **`confirm_meal`** (`create or replace`, misma firma; partir de `20261127120000_meal_other.sql`):
   - `lines`: cada elemento admite `user_id` opcional (dueño). `cooked` igual.
   - `insert into meal_confirmations ... on conflict do nothing`; después `perform 1 ... for update` de esa fila (dos móviles a la vez se ordenan aquí).
   - Por persona: si ya tiene `meal_log` → `raise exception 'already_confirmed'` (no lo atrapa el bloque de `invalid_confirmation`: usar `when raise_exception then raise` antes de `when others`). Insertar el log.
   - `ate_before` := existe un log de **otra** persona de esa comida con estado `eaten`/`adjusted`/`other` (antes de insertar los de esta llamada).
   - Línea con `user_id`: tiene que ser una persona de esta llamada que come; si no, `invalid_confirmation`. Línea sin `user_id` (de la comida) o `cooked` con `ate_before` → `already_confirmed` (otro móvil fue el primero: el cliente recarga). Sigue valiendo «líneas o cooked sin nadie que coma → invalid_confirmation».
   - **Orden**: primero `cooked` (insertar el plato preparado con su movimiento `cooked`, `for_user` null), después las líneas (así la ración de la tanda de quien come ahora puede salir de lo recién cocinado). `consume_*` con `owner = (l->>'user_id')::uuid` (null si no viene).
   - `missing`: se **acumula** (`missing = c.missing || gaps`), no se sustituye.
   - Comentario de cabecera explicando todo esto y que un cliente viejo (sin `user_id`) deja todas las salidas como «de la comida».
3. **`undo_meal_confirmation(hid, on_date, which_meal, person uuid)`** nueva (4 argumentos), `security definer`:
   - miembro; bloquear la confirmación (`for update`); `not_found` si `person` no tiene log.
   - `rest_eats` := queda otro log (≠ person) que come.
   - Salidas a devolver: las de `for_user = person` y, si **no** `rest_eats`, también las de la comida (`for_user is null`) y la tanda (`cooked`).
   - Comprobaciones `confirmation_changed` iguales que la versión vigente, pero solo sobre los envases de las salidas que se van a devolver (consumos) y, si se devuelve la tanda, sobre sus envases `cooked` (movimientos de otra fecha/comida **o** de esta comida con `for_user` de una persona que no se deshace).
   - Borrar esas salidas y el log de `person`; si no queda ningún log, borrar `meal_confirmations` (cascada). Si se devuelve la tanda, `delete from stock_items` de sus envases (como hoy).
4. **`undo_meal_confirmation(hid, on_date, which_meal)`** (3 argumentos): `create or replace` que llama a la de 4 para cada log de la comida (primero las personas que no comen, después las que comen) — compatibilidad con el cliente anterior. Comentario: «se puede borrar en la siguiente migración de la confirmación».
5. **`resolve_meals`** (`create or replace`): `insert ... on conflict do nothing` sin `continue`; por persona, si ya tiene log se salta; la comida cuenta en `resolved` si se insertó al menos un log y en `already` si no. El resto igual.
6. `revoke/grant` de las funciones nuevas o recreadas.

### Task B2: pgTAP `meal_person_confirm.test.sql`
Escenarios (contar gramos con `pg_temp.qty`), todos con 2 personas:
1. A confirma con línea suya → solo su salida, `for_user = A`; B confirma después → su salida; deshacer A devuelve solo lo de A.
2. `already_confirmed` si A confirma dos veces; B puede confirmar con la confirmación ya creada.
3. Olla (línea sin `user_id`): A la manda; B no puede mandarla después (`already_confirmed`).
4. **Tanda**: A come, `cooked` = 4 raciones y una línea `dish_id` de 1 ración con `user_id = A` → plato preparado con 3. B come después con 1 ración del plato → 2. Alternativa: B `away` → siguen 3 (n − 1 con 4).
5. Deshacer A con B ya comida → la tanda y la olla siguen; la ración de A vuelve (3 si B comió). Deshacer después B → todo vuelve y el plato preparado desaparece.
6. Deshacer en el otro orden (B primero, luego A) → mismo resultado final.
7. A come y B `away`; deshacer A → como no queda nadie que coma, también vuelve la olla y la tanda; la confirmación sigue con el log de B.
8. `confirmation_changed` si tras la confirmación hubo un `consume` manual en el envase de la salida de A (deshacer A falla; deshacer B, sin salidas, funciona).
9. Confirmación «vieja» (salidas con `for_user` null, dos logs que comen): deshacer A no devuelve nada; deshacer B devuelve todo.
10. Versión de 3 argumentos deshace a todos.
11. `resolve_meals` con A ya confirmada y B no: inserta B, `resolved = 1`; con las dos confirmadas: `already = 1`.
12. Línea con `user_id` de alguien que no está en `people` o que no come → `invalid_confirmation`.
Ajustar los tests existentes que esperaban `already_confirmed` al confirmar la misma comida con **otra** persona.

### Task B3: Cliente (`mealLogs.ts`)
```ts
export type ConsumptionLine = ({ foodId: string; quantity: number } | { dishId: string; quantity: number }) & { userId?: string | null }
export async function undoMealConfirmation(householdId: string, date: string, meal: MealType, userId: string): Promise<Result<null>>
// rpc('undo_meal_confirmation', { hid, on_date, which_meal, person: userId })
```
`linePayload` añade `user_id` si viene. `withoutByEye` conserva `userId`. Tests de payload.

### Task B4: Propuesta (`mealConsumption.ts`)
```ts
export type LineRole = 'main' | 'fixed' | 'shake' | 'dish' | 'cook'
export type ProposalLine = { ...actual; owner: string | null; role: LineRole }
// key: `${role}:${foodId|dishId}:${owner ?? 'meal'}`
export function consumptionProposal(input: { meal; view; eaters; stock; batch; date; started: boolean }): Proposal
```
- Ya no se suman las líneas de distintas personas: cada persona que come tiene sus `main`, `shake` y `fixed` por ración (`owner` = ella); los fijos `basis === 'batch'` (olla) son `owner: null` y **solo si `!started`**.
- `started` = la comida ya tiene un log que come (lo calcula el llamador con las confirmaciones reales).
- Platos preparados que cubren: por persona, línea `dish` de 1 ración con `owner` (como `covered` hoy, pero el reparto es 1 por persona del grupo).
- **Tanda** (solo si `!started`): `planBatch` cuenta para cada persona con objetivo 1 ración «ahora» si come ahora **o** si según el plan no está fuera (ni fuera de la tanda) en esta comida, más las de las comidas que quedan. Líneas `cook` (`owner: null`): principales del plato × raciones de cada persona y fijos del plato × total. `BatchCook.servings` = total; `eatenNow` = quienes comen ahora; `leftovers` = total − eatenNow (texto). Para cada persona que come ahora, línea `dish` de 1 ración del plato de la tanda (`owner`). `cookedLeftovers` devuelve `servings: cook.servings` (todo; las raciones de ahora salen con las líneas `dish`).
- Con `started` y tanda: lo cocinado ya está en el stock como plato preparado, así que la ración de quien come ahora sale como línea `dish` normal (por `preparedByDish`). Si no hay raciones (alguien la gastó), se proponen los ingredientes como hoy sin tanda.
- `allocationText`, `leftoverAfter`, `takenFrom`: sin cambios (orden del servidor intacto). `mealUsage`: suma por alimento de las líneas.
- Tests (`mealConsumption.test.ts`): dueño de cada línea; olla solo sin `started`; tanda con A sola (4 raciones cocinadas, 1 `dish` de A); tanda con `started` (1 `dish` de B); persona fuera de la tanda (25a) no cuenta.

### Task B5: Formulario y página
- `ConfirmMealPage`: «ya confirmada» solo si **todas** las personas tienen log (reales). Pasa al formulario `confirmed: MealLog[]` (logs reales de esa comida) y `started`.
- `ConfirmMealForm`: solo enseña controles para las personas sin log; las que ya tienen, una línea «{Nombre}: ya confirmado ({texto de `confirmationSummary`})». `logs()` solo de las pendientes. Las líneas se mandan con `userId = line.owner` (las de «Otra cosa» con `userId` de su persona: `useOtherMeal`/`OtherMealCard` ya son por persona; añade el dueño en `mergeConsumption`). `cooked` solo si `!started`.
- `PlanStockCard` («Sale del stock»): agrupa por dueño con subtítulo `PersonDot` + nombre, y «De la olla» para `owner: null` (solo si hay más de un grupo). `useCulillos`: las claves ya llevan el dueño; «Usar todo» sobre la línea de una persona.
- `already_confirmed` al guardar: mensaje y recarga del día (`day.reload`).
- `MealConfirmation.tsx` (tarjeta confirmada en «Hoy»): cada persona con su estado y su «Deshacer» (`undoMealConfirmation(..., userId)`); con alguna persona sin log y la comida confirmable: enlace «Confirmar lo de {Nombre}» a `/comida/:date/:meal`. Las auto (fase 22) siguen con «Cambiar».
- Tests: confirmar con una persona ya confirmada manda solo la otra y sin olla ni `cooked`; deshacer por persona llama con su `userId`; agrupación de «Sale del stock».

### Done 25b
- [ ] pgTAP de todos los órdenes de la tanda (B2) en verde; tests puros de B4.
- [ ] La app sigue confirmando a los dos a la vez desde la pantalla (como «Casa») y deshace por persona.
- [ ] Regla `consumo-y-plan.md`: párrafo «Confirmación por persona (fase 25B)» (modelo de tanda, `for_user`, `started`, deshacer, compatibilidad de 3 argumentos, `missing` acumulado) y actualizar la frase de la fase 9 sobre `undo_meal_confirmation`. `stock-y-compra.md`: `for_user` en el libro.
- [ ] Despliegue: `apply_migration` de `meal_person_confirm` **antes** de fusionar (el cliente nuevo llama a la de 4 argumentos).

---

# Parte 25c — «Mi día · Casa» y lo anterior por persona (B UI + D)

Sin migración.

### Files to Change
| File | Action |
|---|---|
| `src/lib/pendingMeals.ts` (+test) | UPDATE: pendiente por persona |
| `src/lib/mealAutoAway.ts` (+test) | UPDATE: auto-ausencia por persona |
| `src/lib/mealLogs.ts` | UPDATE: `MealLog.auto?` |
| `src/lib/mealRange.ts`, `mealRangeLoad.ts` (+tests) | UPDATE: por persona |
| `src/pages/TodayPage.tsx`, `src/pages/PendingPage.tsx`, `src/pages/today/PendingSummary.tsx`, `usePendingMeals.ts`, `DaySummary.tsx`, `MealCard.tsx`, `MealConfirmation.tsx` (+tests) | UPDATE |
| `src/pages/today/ConfirmMealPage.tsx`, `ConfirmMealForm.tsx` (+tests) | UPDATE: `?para=yo` y «{Nombre} también» |
| `src/pages/ResolveRangePage.tsx` (+test) | UPDATE |
| `src/routes/paths.ts` | UPDATE: helpers con `vista`/`para` |
| `e2e/` del flujo de Hoy si existe uno que confirme | UPDATE |

### Task C1: Pendiente y auto-ausencia por persona (lógica pura)
```ts
// pendingMeals.ts
export type PendingMeal = { date: string; meal: MealType; userIds: string[] } // quienes aún no tienen log
export function pendingMeals(days, confirmations, household: { away: PlanAway[]; memberIds: string[] }): PendingMeal[]
// una persona está pendiente si la comida pide confirmación, no tiene log real y no está fuera según el plan
// (lo de fuera se resuelve solo: C1 auto). Una comida sin nadie pendiente no sale.
export const isAwayFor = (awayUserIds: string[], userId: string) => awayUserIds.includes(userId)
```
- `isAllAway` desaparece (o queda solo si algún sitio lo necesita: búscalo).
- `mealAutoAway.ts`: `withAutoAway(view, date, now): MealConfirmation[]` devuelve las confirmaciones del día con, para **cada persona** fuera según el plan, sin log real y ya en hora (`confirmStarted`), un log derivado `{ status: 'away', awaySize: 'normal', macros: intakeFor('away', 'normal', plannedMealMacros(person, meal, person.menu)), auto: true }` (añadido a la confirmación real si existe, o en una confirmación nueva con `auto: true` si todos sus logs son derivados). `MealLog` gana `auto?: true`. Sustituye a `autoAwayConfirmations` en `TodayPage` y `loadRange`.
- Tests: usuario 2 fuera por regla y usuario 1 en casa → usuario 2 auto, usuario 1 pendiente; real de usuario 2 manda; las dos fuera → como hoy.

### Task C2: «Mi día · Casa»
- `TodayPage` y `PendingPage`: `Segmented` «Mi día · Casa» bajo la cabecera; `?vista=casa` (por defecto «Mi día», sin parámetro). Usa el `Segmented` existente con su `aria-label` «Ver».
- «Mi día»: solo la persona actual (`auth.user.id`): `MealCard` con mi opción y mis cantidades, mi estado de confirmación y mi «Confirmar» (`/comida/:date/:meal?para=yo`); `DaySummary` solo mío; avisos (`DayWarnings`, `StockNotices`) igual que hoy (son de la casa). «Casa»: como al final de 25b (las dos personas y quién falta).
- `PendingSummary`/`PendingPage`: «Mi día» cuenta y lista las comidas donde `userIds` incluye al usuario; «Casa», todas, con los nombres de quien falta (`PersonDot` + nombre).
- Si el usuario no tiene perfil/medida (`DayPerson.portions === null`), «Mi día» lo dice con el texto que ya usa `MealCard` para esa persona.

### Task C3: Confirmar desde «Mi día»
- `ConfirmMealPage` con `?para=yo`: el formulario solo enseña al usuario actual. Si la otra persona tiene esa comida pendiente y **no** está fuera según el plan, `CheckboxRow` «{Nombre} también: comió lo del plan» (desmarcada). Marcada: se añade su log `eaten` con `intakeFor('eaten', null, plannedMealMacros(other, meal, other.menu))` y sus líneas personales a la cantidad propuesta (la propuesta se calcula con `eaters` = [yo, ella]).
- Sin `para`: como «Casa» (todas las pendientes).
- Tras confirmar, vuelve a «Hoy» con la misma vista.
- Tests: con la casilla, una sola llamada con los dos logs; sin ella, solo el mío; la casilla no sale si la otra está fuera o ya confirmó.

### Task C4: Rango y «Marcar el día entero» por persona (D)
- `rangeMeals(views, confirmations, status, userIds)`: por persona, se salta quien ya tiene log (real o auto); una comida entra con los logs de las personas elegidas que faltan; `already` cuenta las comidas en las que todas las elegidas ya estaban.
- `hasResolvableMeal(view, date, now, userIds?)`: con `userIds`, solo cuenta comidas donde falte alguna de esas personas.
- `ResolveRangePage`: desde «Mi día», la persona elegida por defecto es el usuario (`?quien=yo` o el parámetro que ya use para personas: lee la página); desde «Casa», las dos como hoy.
- «Otra cosa» (fase 20) ya es por persona desde 25b: añadir test de que el log y las líneas de «otra cosa» llevan su persona.
- «Usar todo» y «¿Se acabó?» (24C): «Usar todo» ya va por línea con dueño (25b); «¿Se acabó?» de «Hoy» sigue siendo de la casa (`mealUsage`). Test de «Usar todo» sobre la línea de una persona.

### Done 25c
- [ ] Success signal: cada «Hoy» abre en lo suyo; cada uno deja sus pendientes a 0 desde su móvil (test de `PendingPage` con dos usuarios).
- [ ] Auto-ausencia por persona y rango por persona con tests.
- [ ] Regla `consumo-y-plan.md`: actualizar los párrafos de fuera recurrente B (ya por persona), S2 (rango) y añadir «Mi día · Casa (fase 25)».
- [ ] E2E del flujo de Hoy si hay specs que confirmen (`e2e/`): adaptar a «Mi día».

---

# Parte 25d — Lo que comí de verdad (C) y cierre de la fase

Sin migración.

### Files to Change
| File | Action |
|---|---|
| `src/lib/mealIntake.ts` (+test) | UPDATE: `actualMealMacros` |
| `src/lib/mealConsumption.ts` (+test) | UPDATE si hace falta saber el ingrediente de cada `main` |
| `src/pages/today/ConfirmMealForm.tsx`, `PlanStockCard.tsx`, nuevo `src/pages/today/MainsEditor.tsx` (+tests) | UPDATE/CREATE |
| `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md` | UPDATE: fase 25 `complete` con enlace al plan |
| `.claude/PRPs/plans/fase-25-plan-por-persona.plan.md` → `plans/completed/` | MOVE |
| `.claude/rules/consumo-y-plan.md` | UPDATE |

### Task D1: Macros de lo comido (`mealIntake.ts`)
```ts
// Macros de una persona con sus principales corregidas: lo planificado (con su parte de los fijos y el batido)
// menos los macros planificados de cada principal más los de su cantidad real. Sin objetivo: null.
export function actualMealMacros(portion: MealPortion | undefined, grams: Map<string, number>, catalog: Catalog): Macros | null
// grams: ingredientId → gramos comidos (solo las cambiadas)
```
Usa `macrosOfGrams` de `src/lib/nutrition.ts` (el mismo que `dayPortions.fixedMacros`). Tests: 180 → 200 g sube solo esa persona; 0 g quita esa principal; sin cambios = `portion.macros`.

### Task D2: Editor de principales en la confirmación
- `MainsEditor` dentro del panel de cada persona que «Comí» (`PersonPanel` de `ConfirmMealForm`): una fila por principal suya (`ProposalLine` con `role: 'main'` y `owner` = ella, o de `portion.mains` si es de la tanda) con la cantidad propuesta; si el alimento tiene unidad de ración (`displayUnit` de `stockView.ts`) y la propuesta es un número entero de unidades (`hint`), el campo va en unidades («1 hamburguesa») con `= N g` debajo; si no, en gramos. Reutiliza `LineRow` (`wideUnit`) y `formatNumber`/`parseDecimal` (`src/lib/decimal.ts`).
- Cambiar una principal: la persona pasa a `adjusted`, sus kcal de la cabecera se recalculan con `actualMealMacros` y su log manda esos macros. En «Sale del stock», esa línea ya no es editable (se edita en su panel) y enseña la cantidad corregida. Con tanda (`role: 'cook'`), cambiar la principal propia solo cambia los macros (lo de la olla ya está cocinado): texto bajo el campo «Solo cuenta para tus kcal: la tanda ya está hecha.».
- Los fijos de la receta no se editan aquí (siguen en «Sale del stock» como hoy).
- Errores de cantidad como los de «Sale del stock» (foco en el campo, `role="alert"`).
- Tests: 180 → 200 g sube kcal solo de esa persona y manda `adjusted` con esos macros; unidad de ración «1 hamburguesa» → 2 = gramos × 2; la línea de stock de esa persona sale con la cantidad nueva.

### Task D3: Cierre de la fase
- PRD: fase 25 `complete` con enlace a `.claude/PRPs/plans/completed/fase-25-plan-por-persona.plan.md` (mover el plan con `git mv`).
- Regla `consumo-y-plan.md`: párrafo «Lo que comí de verdad (fase 25C)» y quitar las frases «La fase 25 lo pasa a por persona» que ya no aplican (fase 20, 22B, 24C).
- `/impeccable critique` de la confirmación (390 px, claro y oscuro): P0 y P1 ahora.

### Done 25d
- [ ] Success signal: «comí 200 g en vez de 180» cuesta un cambio en un campo y sube las kcal solo de esa persona.
- [ ] Fase cerrada en el PRD, plan movido, reglas al día.

---

## Testing Strategy (resumen)
| Test | Parte | Caso clave |
|---|---|---|
| `plan_person_choices.test.sql` | a | RPC, RLS, cascadas |
| `planResolve/dayMenu/dayView/dayPortions.test.ts` | a | menú y raciones por persona, `diners` por comida |
| `shoppingNeeds.test.ts` | a | jamón y aguacate el mismo día |
| `planBatches.test.ts`, `plan.test.ts` | a | sale de la tanda |
| `meal_person_confirm.test.sql` | b | todos los órdenes de la tanda y deshacer |
| `mealConsumption.test.ts` | b | dueño, olla con `started`, tanda |
| `ConfirmMealPage.test.tsx` | b/c/d | persona ya confirmada, «{Nombre} también», principales editables |
| `pendingMeals/mealAutoAway/mealRange.test.ts` | c | por persona |
| `TodayPage/PendingPage.test.tsx` | c | «Mi día · Casa» |
| `mealIntake.test.ts` | d | `actualMealMacros` |

### Edge Cases Checklist
- [ ] Persona sin perfil o medida (sin cantidades): no rompe «Mi día» ni la propuesta.
- [ ] Casa de una sola persona: sin «Distinta para cada uno», sin casilla «también», sin selector «Mi día · Casa» si no aporta (decidir en C2: ocultar el selector con un solo miembro).
- [ ] Dos móviles confirmando a la vez la primera comida de una tanda: el segundo recibe `already_confirmed` y recarga.
- [ ] Opción personal que deja de ser del bloque (se cambió la dieta): se ignora (come la de la casa).
- [ ] Deshacer en cualquier orden con tanda, con «fuera» y con confirmaciones viejas.

---

## Validation Commands (cada parte)
```bash
npm run typecheck
npm run lint
npm test
npm run test:coverage   # ≥ 80 %
npm run db:reset && npm run db:test   # partes con SQL (a, b); ver aviso de base compartida
npm run db:types        # tras la migración
npm run build
npm run test:e2e -- <specs tocados>   # solo los specs del flujo tocado
```
EXPECT: todo en verde. UI comprobada en la preview a 390 px, claro y oscuro.

## Acceptance Criteria
- [ ] Cada parte fusionable por separado, con su migración aplicada antes de fusionar (a, b).
- [ ] Success signal de la fase cubierto por tests (a: compra; b: tanda; c: pendientes; d: macros).
- [ ] Sin errores de tipos ni de lint; cobertura ≥ 80 %.

## Completion Checklist
- [ ] Patrones del área (RPC, Result, pgTAP, tests puros) seguidos.
- [ ] Textos en español; tokens de `DESIGN.md`; zonas táctiles ≥ 44 px.
- [ ] Notas técnicas en `.claude/rules/consumo-y-plan.md` (no en `CLAUDE.md`).

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Stock de la tanda descuadrado en algún orden (uno come / otro fuera / el segundo confirma / deshacer) | M | H | Modelo «cocinar todo + 1 ración por persona», pgTAP B2 con los 7 órdenes |
| **Fase 27 en paralelo** (otra sesión, `fase27-dias`): las dos regeneran `src/types/database.ts`; quizá tocan `PlanPage.tsx` (27C enlaza a «Copiar de…» desde «Plan») | A | M | Al rebasar sobre `master`, resolver `database.ts` regenerando con `npm run db:types` (nunca a mano); en `PlanPage.tsx` integrar los dos cambios. La 27 ya está en master (PR #71, migración `20261204120000_copy_diet_days`): las de la 25 van después (`20261205120000`, `20261205130000`). `copy_diet_days` copia `diet_options` y `diet_option_items`: si la 25 les añadiera columnas, añadirlas también a esa RPC (no es el caso del plan) |
| Base local compartida con la sesión de la 27 (puertos 563xx) | A | M | Antes de `db:reset` o E2E, `SendMessage` a `fase27-dias` (`list_sessions {"linked": true}`) o pila aislada en 573xx desde el scratchpad |
| Cliente viejo tras aplicar la migración 25b y antes de que Vercel despliegue | M | L | `confirm_meal` misma firma (líneas sin dueño = de la comida); `undo` de 3 argumentos se mantiene |
| `diners` por comida cambia las raciones de fijos `batch` en casas con opciones distintas | M | M | Tests de `dayPortions` con función y sin ella (número = comportamiento actual) |
| 25b grande para una sesión | M | M | Si se alarga, la sesión puede partir B5 (UI) en un segundo commit de la misma PR |

## Notes
- Orden de fusión: 25a → 25b → 25c → 25d (cada parte parte de `master` con la anterior).
- Despliegue por parte: `apply_migration` (nombre sin fecha: `plan_person_choices`, `meal_person_confirm`) → comprobar con `list_migrations` → fusionar. Sin Edge Functions.
- La fase 29 (comida libre) depende de 25b: su estado de la confirmación es por persona.
