# Plan: Configurar la dieta (fase 21)

## Summary
Cada dieta guarda **qué opciones se comen de verdad** (opciones marcadas), **cuál de los «o» de un elemento** se usa y **la leche del café** del desayuno. «Hoy», «Plan», la compra, los avisos y la confirmación solo ven lo marcado y dejan de caer en `options[0]`. Un paso nuevo, «Elige tus opciones», aparece al terminar la importación y en la ficha de la dieta. «Plan» añade «Para toda la semana». La importación devuelve los «o» como alternativas del elemento, deja de fijar la bebida del desayuno y propone la «Conservación». Al confirmar, las cantidades sumadas dicen «para los dos».

Va en **cuatro partes**: **A → B → C** en serie y **D**, que es independiente. Todo el SQL va en A, en **una sola migración**.

## User Story
Como persona que planifica y compra para la casa, quiero decidir una vez por dieta, al cargarla, qué desayunos, meriendas y alternativas vamos a comer, para que la compra, «Hoy» y el plan salgan de eso y no de la primera opción de cada comida.

## Problem → Solution
Hoy `resolveWeek` (`src/lib/planResolve.ts:86`) y `plannedOption`/`firstOption` (`src/lib/dayMenu.ts:16-23`) usan `slot.options[0]` cuando no hay elección del día, así que «Hoy» y la compra salen de una opción que nadie eligió. Los «o» de un elemento («bebida de avena o leche desnatada», «pan integral o centeno») se guardan solo con la primera alternativa, o Gemini los parte en opciones enteras. Además la bebida del desayuno sale de lo que diga la dieta.
→ Las opciones llevan la marca `selected` y los elementos alternativos `alt_group` + `selected`. La dieta guarda la leche y el café del desayuno. `toDiet` (`src/lib/diets.ts`) entrega **ya resuelto** lo que se come: `slot.options` = las marcadas e `items` = los elementos elegidos más el café con leche. Por eso todos los consumidores (plan, Hoy, compra, `meal_needs`, pendientes, confirmación) lo heredan sin cambiar su código.

## Metadata
- **Complexity**: XL, partida en 4 (~35 ficheros)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: Phase 21: Configurar la dieta (antes 18)
- **Nivel del flujo**: N3. El plan se hace en Opus; cada parte, en su sesión Sonnet y su worktree.
- **Rama del plan**: `feat/configurar-dieta` (desde `origin/master` a962c6b). Ramas de las partes: `feat/configurar-dieta-a-modelo`, `-b-paso`, `-c-importacion`, `-d-para-los-dos`. Cada parte abre su PR a `master`.
- **Orden**: **A → B → C** en serie (B usa la RPC y los tipos de A; C navega a la pantalla de B y manda los campos que acepta el `import_diet` de A). **D** no depende de nada de esta fase y puede ir en paralelo con B o C, pero con la 22 abierta serían tres líneas de trabajo, y el PRD admite dos como máximo. Por eso: D **después** de fusionar la 22, o en serie tras C.
- **Con la fase 22 (ola C)**: la 22 se fusiona **antes**. A se rebasa sobre `master` con la 22 ya dentro (ver Risks).

---

## Decisiones de diseño (resuelven lo «Por decidir en el plan» del PRD)

1. **Dónde se guardan las elecciones**: en **marcas sobre las filas que ya existen**, sin tabla nueva. `diet_options.selected boolean not null default true` y `diet_option_items.selected` (ver la 2). Son datos de la dieta: misma RLS de casa (`is_household_member`), sin políticas nuevas. Se escriben con la RPC `set_diet_choices`, que valida las invariantes: cada bloque no libre conserva ≥ 1 opción marcada y cada grupo de «o», exactamente un elemento elegido. Se descartó la tabla nueva por dieta porque duplicaría la clave del bloque y la opción, obligaría a otro embed y a otro pgTAP de RLS, y una opción solo existe dentro de su dieta.
   - **Por defecto todo está marcado** (las filas que ya existen y lo que se importa). Quien se salta el paso tiene la app de hoy.
   - **Base para la 23**: una opción propia que «vale para todos los días de esa comida» será **una fila de `diet_options` por bloque de esa comida** (todas las semanas y días de la rotación), con `selected = true`. La 23 añadirá `own_group uuid` para tratarlas como una sola al editarlas o borrarlas. Este modelo ya lo admite sin cambios.
   - **Base para la 25**: la elección por persona se hará entre `slot.options`, que ya son solo las marcadas. El modelo admite **varias marcadas** también en comidas y cenas; en esta fase la UI pide **una** en esos bloques (PRD), pero no hay CHECK que lo impida.
2. **Alternativas de un elemento («o»)**: son **filas hermanas en `diet_option_items`** con el mismo `alt_group smallint` (1–20, dentro de su opción) y `selected` (exactamente una `true` por grupo). Un elemento sin «o» lleva `alt_group null`, siempre `selected = true` (CHECK). Así se reutiliza la forma del elemento (plato o alimento, cantidad y unidad) y el motor no cambia. Se descartaron una columna jsonb (sin FK a `foods` ni a unidades) y una tabla hija (otra forma de elemento, otra RLS y otro embed).
   - **Migración de la dieta actual**: solo columnas con valores por defecto. Las alternativas que se perdieron en «Plan semanal usuario 1» **no se reconstruyen** (en la base no quedó rastro, solo en las descripciones). Las tostadas siguen con «Pan integral» hasta que la 24 lo pase al genérico, y la bebida ya se borró a mano el 21-11. Si se quieren los «o», toca reimportar.
3. **Café con leche del desayuno**: **derivado al leer, no materializado**. `diets` gana `breakfast_coffee_food_id`, `breakfast_milk_food_id` (FK compuestas a `foods`, NO ACTION) y `breakfast_milk_g numeric(6,2) default 150`. `toDiet` añade a **cada opción de desayuno** dos elementos sintéticos: café (`amount null`, es básico, así que ni gasta ni cuenta) y leche (`amount = breakfast_milk_g` en gramos, por persona). Así cuentan para macros, compra (briks) y confirmación sin tocar el motor. Ids sintéticos: `drink-coffee:<optionId>` y `drink-milk:<optionId>`; ningún consumidor usa `item.id` para escribir (comprobado: `dayPortions`, `mealConsumption`, `shoppingNeeds` y `planBatches` usan `dishId`/`foodId`).
   - **«Ajustable en la casa»**: se elige en el paso «Elige tus opciones». Al importar, la propuesta es la de la última dieta de la casa que la tenga. Si no hay ninguna, el alimento cuya `foodKey` es la de «Leche Puleva Omega 3» y, para el café, el de «Café». En la práctica se queda para la casa sin necesitar un ajuste global, que además sería de admin.
   - Se descartó materializarlo como filas en `diet_option_items` porque cambiar la leche exigiría reescribir todas las opciones de desayuno, e `import_diet` y la 23 tendrían que repetir la regla.
   - La 24 pasará la leche a «a ojo por envase»: es un cambio en `foods` y no afecta a esto.
4. **«Para toda la semana»** va **dentro de la tarjeta de la comida** (`PlanMealCard`), debajo de la lista de opciones, como botón secundario. No va junto al `DietWeekPicker`: la acción es de una comida y una opción concretas, y un panel global obligaría a elegir de nuevo comida y opción. Pone la opción elegida en los 7 días de la semana visible para esa comida. En cada día usa la misma opción (mismo `id`) o, si el bloque es otro (almuerzos por día), la marcada con el mismo nombre (`normalizeSearch`). Los días sin ninguna de las dos se saltan y el aviso dice en cuántos se puso.
5. **Bloques «ligeros» y «principales»**: desayuno, media mañana y merienda (`breakfast`, `mid_morning`, `snack`) → **casillas** (marcar una o varias). Almuerzo y cena → **radio**, solo en los bloques con ≥ 2 opciones. Los bloques con 1 opción no se preguntan.
6. **El paso guarda de una vez**: borrador local y «Guardar opciones», que llama a `set_diet_choices` y después a `markPlanChanged()`. Las tandas del paso son **una lista de propuestas con enlace al editor de tandas de «Plan»** (`/plan?semana=<lunes>&tanda=<plato>`), que ya existe. No hay lógica de tandas nueva.
7. **Cambiar las marcas a mitad de dieta**: las `plan_choices` que apuntan a una opción desmarcada **se quedan** en la base, pero `resolveWeek`/`plannedOption` ya no las encuentran entre `slot.options` y caen en la primera marcada (`isDefault = true`). Las tandas afectadas salen como obsoletas en «Plan» (`batchSummary.isStale`), como hoy cuando cambia la opción.

---

## UX Design

### Before
```
Importar ▸ Revisar ▸ [Guardar] ─────────▸ Ficha de la dieta
Plan ▸ Lunes ▸ Desayuno
  ( ) Tostada con aguacate      ← 10 opciones, la 1.ª sin elegir es la que manda
  (•) Tostada con pavo
  …
Confirmar ▸ Sale del stock
  Bebida de avena          400 g     ← ¿de quién?
```

### After
```
Importar ▸ Revisar ▸ [Guardar] ─▸ Elige tus opciones ─▸ [Guardar opciones] ─▸ Tandas propuestas
┌ Elige tus opciones ─────────────────────┐
│ ‹ Plan semanal usuario 1                      │
│ Marca lo que vais a comer de verdad. La  │
│ compra, «Hoy» y el plan salen de aquí.   │
│                                          │
│ Desayuno                                 │
│ ┌──────────────────────────────────────┐ │
│ │ [x] Tostada con aguacate             │ │
│ │ [ ] Tostada con pavo                 │ │
│ │ [x] Tortilla de claras…              │ │
│ └──────────────────────────────────────┘ │
│ Merienda … (igual)                       │
│                                          │
│ Almuerzos y cenas con alternativa        │
│ ┌ Semana 1 · lunes · Almuerzo ─────────┐ │
│ │ (•) Lentejas   ( ) Salmón con patata │ │
│ └──────────────────────────────────────┘ │
│                                          │
│ Lo que lleva «o»                         │
│ ┌ Tostada con aguacate ────────────────┐ │
│ │ (•) Pan integral  ( ) Pan de centeno │ │
│ └──────────────────────────────────────┘ │
│                                          │
│ Café con leche del desayuno              │
│ ┌──────────────────────────────────────┐ │
│ │ Leche  [Leche Puleva Omega 3     ▾]  │ │
│ │ Por persona [150] g                  │ │
│ │ Café   [Café                     ▾]  │ │
│ │ Cuenta en las kcal y en la compra.   │ │
│ └──────────────────────────────────────┘ │
│ [ Guardar opciones ]                     │
└──────────────────────────────────────────┘
Tras guardar: «Opciones guardadas.» + tarjeta «Tandas que puedes hacer» (plato · N comidas · Revisar en el plan ›)
                + botones «Ir al plan» / «Volver a la dieta»

Ficha de la dieta: botón «Elegir opciones» bajo la cabecera; las no marcadas no salen en el horario.

Plan ▸ Desayuno (solo las marcadas)
  (•) Tostada con aguacate
  ( ) Tortilla de claras…
  [ Para toda la semana ]            ← ghost; aviso: «Tostada con aguacate» en los 7 desayunos de la semana.

Confirmar ▸ Sale del stock
  Leche Puleva Omega 3     300 g   «de la nevera · para los dos»
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Fin de la importación | Va a la ficha | Va a «Elige tus opciones» (`/mas/dietas/:id/opciones`) | Parte C |
| Ficha de la dieta | Solo lectura | Botón «Elegir opciones»; el horario solo muestra lo marcado y los «o» elegidos | Parte B |
| Plan | Todas las opciones | Solo las marcadas; «Para toda la semana» | Parte A |
| Hoy / compra / avisos | Primera opción y bebida de la dieta | Primera marcada y café con leche | Parte A (lectura) |
| Confirmar | «400 g» | «400 g · para los dos» | Parte D |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | Components, Do's | Tokens, `CheckboxRow`, radios, tarjetas, 44 px |
| P0 | `PRODUCT.md` | Brand Commitments | Voz (tuteo breve, botones que nombran la acción) |
| P0 | `src/lib/diets.ts` | 1-160 | `DIET_DETAIL_COLUMNS`, `toDiet`: punto único de resolución |
| P0 | `src/lib/planResolve.ts` | 70-95 | `resolveWeek` (no cambia su código; cambia lo que recibe) |
| P0 | `src/lib/dayMenu.ts` | 1-65 | `firstOption`/`plannedOption` (Hoy, compra, `meal_needs`, pendientes) |
| P0 | `supabase/migrations/20261101140000_diets.sql` | 1-140, 219-322 | Tablas, RLS e `import_diet` v1 (se reescribe entera) |
| P0 | `supabase/migrations/20261102170000_meal_plan.sql` | 102-185 | Estilo de RPC: `plan_entries_valid`, `save_plan`, errores |
| P1 | `src/pages/plan/PlanPage.tsx` | 160-250 | `commit`, `handleChoose`, `handleCopy` (modelo de «Para toda la semana») |
| P1 | `src/pages/plan/PlanMealCard.tsx` | all | Dónde va el botón |
| P1 | `src/lib/planBatches.ts` | 1-46, 90-105 | `proposeBatches`, `batchMealsBrokenBy`, `ChoiceChange` |
| P1 | `src/lib/planTestKit.ts`, `src/lib/dietTestKit.ts` | all | Fixtures que hay que ampliar |
| P1 | `src/pages/diets/DietDetailPage.tsx`, `DietSchedule.tsx` | all | Ficha y horario |
| P1 | `src/pages/stock/ReviewStockPage.tsx` | 55-80 | `useBlocker` con borrador sin guardar |
| P1 | `src/lib/dietSchema.ts` | 70-110, 143-154 | `element`, `option`, `newFood` |
| P1 | `src/lib/dietPrompt.ts` | 98-121 | Reglas 102, 104, 111-113 que cambian |
| P1 | `supabase/functions/_shared/dietJsonSchemas.ts` | all | Esquema de Gemini (a mano) |
| P1 | `src/lib/dietImport.ts` | 254-300 | `ItemDraft` y construcción de elementos |
| P1 | `src/lib/dietPayload.ts` | 17-27, 117-150 | `itemPayload`, `slots` |
| P1 | `src/lib/mealConsumption.ts` | 1-200 | `ProposalLine`, `consumptionProposal` (D) |
| P1 | `src/pages/today/ConsumptionLineRow.tsx` | all | Dónde sale «para los dos» (D) |
| P2 | `supabase/tests/diet_week_shifts.test.sql` | 1-60 | Plantilla pgTAP (login, casas, payload mínimo) |
| P2 | `.claude/rules/consumo-y-plan.md`, `importacion-y-catalogo.md`, `stock-y-compra.md` | all | Notas de área |

## External Documentation
No hace falta investigar fuera: todo usa patrones del repo (Supabase RPC plpgsql, PostgREST embeds, zod 4, Gemini `responseJsonSchema` a mano).

---

## Patterns to Mirror

### RESULT + RPC (cliente)
```ts
// SOURCE: src/lib/diets.ts:177-193
export async function setDietWeek(householdId: string, dietId: string, monday: string, week: RotationWeek | null): Promise<Result<null>> {
  const { error } = await supabase.rpc('set_diet_week', { hid: householdId, diet: dietId, from_monday: monday, week: week as number })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}
```

### ERROR_HANDLING (códigos de RPC → texto)
```ts
// SOURCE: src/lib/catalogErrors.ts:40-46 — lista [clave, mensaje], se busca por contenido
['invalid_diet', 'La dieta tiene comidas que no encajan con sus semanas. Revisa el JSON.'],
['invalid_choice', 'No se ha podido guardar el plan. Recarga e inténtalo de nuevo.'],
```

### SQL — RPC con validación de JSON
```sql
-- SOURCE: supabase/migrations/20261102170000_meal_plan.sql:126-150
create function public.save_plan(hid uuid, choices jsonb, dropped_batch_meals jsonb default '[]')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  ...
  begin
    perform count(nullif(c->>'option_id', '')::uuid) from jsonb_array_elements(choices) c;
  exception when others then
    raise exception 'invalid_choice';
  end;
```

### Optimista en Plan
```ts
// SOURCE: src/pages/plan/PlanPage.tsx:221-247 (handleCopy): varios ChoiceChange, batchMealsBrokenBy, savePlan, reload()
const changes = copyWeekChoices(source.data.days, current.days)
const dropped = batchMealsBrokenBy(current.days, current.records.batches, changes)
const saved = await savePlan(householdId, changes, dropped)
```

### TEST_STRUCTURE (puro)
```ts
// SOURCE: src/lib/planTestKit.ts:6-20 — fixtures con ids legibles («o-tostada», «s-bk»)
export function option(id: string, name: string, dishIds: string[] = []): DietOption { … }
```

### pgTAP
```sql
-- SOURCE: supabase/tests/diet_week_shifts.test.sql:1-60 — begin; plan(N); auth.users; pg_temp.login(uid);
-- create_household / join_household; payload mínimo con import_diet; throws_ok / lives_ok / is(); finish(); rollback;
```

---

# Parte A — Modelo, lectura resuelta y «Para toda la semana»

Rama `feat/configurar-dieta-a-modelo`. Lleva **toda la migración de la fase**.

### Files to Change (A)
| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261129120000_diet_choices.sql` | CREATE | Columnas, FK, `set_diet_choices`, `import_diet` v2, datos de las dietas que ya existen |
| `supabase/tests/diet_choices.test.sql` | CREATE | pgTAP de la RPC y de `import_diet` v2 |
| `supabase/seed.sql` | UPDATE | «Leche Puleva Omega 3» (vaso 200 g, brik 1000 g) y el café con leche en la dieta demo |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/dietOptions.ts` | CREATE | Puro: resolver marcas, «o» y café con leche |
| `src/lib/dietOptions.test.ts` | CREATE | |
| `src/lib/diets.ts` | UPDATE | Tipos nuevos, columnas, `toDiet` → `dietOptions`, `setDietChoices`, `fetchLatestDrink` |
| `src/lib/diets.test.ts` | UPDATE | `toDiet` vía `fetchDiet` mockeado (si ya hay mocks), `setDietChoices` |
| `src/lib/catalogErrors.ts` | UPDATE | `invalid_selection`, FK de la leche y el café |
| `src/lib/planWholeWeek.ts` | CREATE | Puro: `wholeWeekChanges` |
| `src/lib/planWholeWeek.test.ts` | CREATE | |
| `src/pages/plan/PlanMealCard.tsx` | UPDATE | Botón «Para toda la semana» |
| `src/pages/plan/PlanPage.tsx` | UPDATE | `handleWholeWeek` |
| `src/pages/plan/PlanPage.test.tsx` | UPDATE | |
| `src/lib/planTestKit.ts`, `src/test/dayFixtures.ts`, `src/lib/mealOther.ts` y los tests que construyen `DietSlot`/`DietOption` a mano | UPDATE | Campos nuevos obligatorios (lista en Task A4) |

### Task A1: Migración `20261129120000_diet_choices.sql`
- **ACTION**: crear la migración. Cabecera en español como las demás («Fase 21: configurar la dieta…» y la regla de permisos: dato compartido de la casa → cualquier miembro).
- **IMPLEMENT**:
```sql
-- Fase 21: configurar la dieta. Cada dieta guarda qué opciones se comen (selected), cuál de los «o» de un
-- elemento se usa (alt_group + selected) y el café con leche del desayuno. La app solo enseña lo marcado
-- (src/lib/dietOptions.ts). Por defecto todo está marcado: sin configurar, la app se comporta como antes.
-- Regla de permisos: dato compartido de la casa → lo escribe cualquier miembro (RLS de diets.sql, sin cambios).

alter table public.diet_options add column selected boolean not null default true;

-- Alternativas de un elemento («pan integral o centeno»): filas hermanas de la misma opción con el mismo
-- alt_group; exactamente una con selected (lo garantizan import_diet y set_diet_choices). Sin «o», alt_group null.
alter table public.diet_option_items
  add column alt_group smallint check (alt_group between 1 and 20),
  add column selected boolean not null default true,
  add constraint diet_option_items_alt_selected check (alt_group is not null or selected);
create index diet_option_items_alt_idx on public.diet_option_items (household_id, option_id, alt_group)
  where alt_group is not null;

-- Café con leche del desayuno (por persona y desayuno). null = sin café / sin leche.
-- NO ACTION (como diet_option_items_food_fkey): borrar el alimento da 23503 mientras lo use una dieta.
alter table public.diets
  add column breakfast_coffee_food_id uuid,
  add column breakfast_milk_food_id uuid,
  add column breakfast_milk_g numeric(6,2) not null default 150
    check (breakfast_milk_g > 0 and breakfast_milk_g <= 1000),
  add constraint diets_breakfast_coffee_fkey foreign key (household_id, breakfast_coffee_food_id)
    references public.foods (household_id, id),
  add constraint diets_breakfast_milk_fkey foreign key (household_id, breakfast_milk_food_id)
    references public.foods (household_id, id);
create index diets_breakfast_coffee_idx on public.diets (household_id, breakfast_coffee_food_id);
create index diets_breakfast_milk_idx on public.diets (household_id, breakfast_milk_food_id);

-- Dietas que ya existen: la leche y el café por nombre, si la casa los tiene (idempotente).
update public.diets d set
  breakfast_coffee_food_id = coalesce(d.breakfast_coffee_food_id, (
    select f.id from public.foods f
    where f.household_id = d.household_id and lower(f.name) in ('café', 'cafe') order by f.created_at, f.id limit 1)),
  breakfast_milk_food_id = coalesce(d.breakfast_milk_food_id, (
    select f.id from public.foods f
    where f.household_id = d.household_id and lower(f.name) = 'leche puleva omega 3' order by f.created_at, f.id limit 1));

-- Guarda las marcas de la dieta. options: [{id, selected}], items: [{id, selected}] (solo elementos con
-- alt_group), drink: null = no tocar, o {coffee_food_id|null, milk_food_id|null, milk_g}.
-- Todo o nada: al final cada bloque no libre conserva ≥ 1 opción marcada y cada grupo, un elemento elegido.
create function public.set_diet_choices(hid uuid, diet uuid, options jsonb, items jsonb, drink jsonb default null)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  if not exists (select 1 from public.diets d where d.household_id = hid and d.id = diet) then
    raise exception 'not_found';
  end if;
  options := coalesce(options, '[]');
  items := coalesce(items, '[]');
  if jsonb_typeof(options) is distinct from 'array' or jsonb_typeof(items) is distinct from 'array'
     or jsonb_array_length(options) > 500 or jsonb_array_length(items) > 1000
     or (drink is not null and jsonb_typeof(drink) is distinct from 'object') then
    raise exception 'invalid_selection';
  end if;
  begin
    perform count((o->>'id')::uuid) + count((o->>'selected')::boolean) from jsonb_array_elements(options) o;
    perform count((i->>'id')::uuid) + count((i->>'selected')::boolean) from jsonb_array_elements(items) i;
    perform nullif(drink->>'coffee_food_id', '')::uuid, nullif(drink->>'milk_food_id', '')::uuid,
      nullif(drink->>'milk_g', '')::numeric;
  exception when others then
    raise exception 'invalid_selection';
  end;
  if exists (select 1 from jsonb_array_elements(options) o where o->>'selected' is null)
     or exists (select 1 from jsonb_array_elements(items) i where i->>'selected' is null) then
    raise exception 'invalid_selection';
  end if;

  -- Opciones y elementos tienen que ser de esta dieta (y los elementos, de un grupo de «o»).
  if exists (
    select 1 from jsonb_array_elements(options) o
    where not exists (
      select 1 from public.diet_options op
      join public.diet_slots s on s.household_id = op.household_id and s.id = op.slot_id
      where op.household_id = hid and op.id = (o->>'id')::uuid and s.diet_id = diet)
  ) or exists (
    select 1 from jsonb_array_elements(items) x
    where not exists (
      select 1 from public.diet_option_items i
      join public.diet_options op on op.household_id = i.household_id and op.id = i.option_id
      join public.diet_slots s on s.household_id = op.household_id and s.id = op.slot_id
      where i.household_id = hid and i.id = (x->>'id')::uuid and i.alt_group is not null and s.diet_id = diet)
  ) then
    raise exception 'invalid_selection';
  end if;

  update public.diet_options op set selected = (o->>'selected')::boolean
  from jsonb_array_elements(options) o
  where op.household_id = hid and op.id = (o->>'id')::uuid;

  update public.diet_option_items i set selected = (x->>'selected')::boolean
  from jsonb_array_elements(items) x
  where i.household_id = hid and i.id = (x->>'id')::uuid;

  if exists (
    select 1 from public.diet_slots s
    where s.household_id = hid and s.diet_id = diet and not s.is_free
      and not exists (select 1 from public.diet_options op where op.household_id = hid and op.slot_id = s.id and op.selected)
  ) or exists (
    select 1 from public.diet_option_items i
    join public.diet_options op on op.household_id = i.household_id and op.id = i.option_id
    join public.diet_slots s on s.household_id = op.household_id and s.id = op.slot_id
    where i.household_id = hid and s.diet_id = diet and i.alt_group is not null
    group by i.option_id, i.alt_group
    having count(*) filter (where i.selected) <> 1
  ) then
    raise exception 'invalid_selection';
  end if;

  if drink is not null then
    if (nullif(drink->>'coffee_food_id', '') is not null and not exists (
          select 1 from public.foods f where f.household_id = hid and f.id = (drink->>'coffee_food_id')::uuid))
       or (nullif(drink->>'milk_food_id', '') is not null and not exists (
          select 1 from public.foods f where f.household_id = hid and f.id = (drink->>'milk_food_id')::uuid))
       or coalesce(nullif(drink->>'milk_g', '')::numeric, 150) not between 1 and 1000 then
      raise exception 'invalid_selection';
    end if;
    update public.diets d set
      breakfast_coffee_food_id = nullif(drink->>'coffee_food_id', '')::uuid,
      breakfast_milk_food_id = nullif(drink->>'milk_food_id', '')::uuid,
      breakfast_milk_g = coalesce(nullif(drink->>'milk_g', '')::numeric, 150)
    where d.household_id = hid and d.id = diet;
  end if;
end;
$$;
revoke execute on function public.set_diet_choices(uuid, uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.set_diet_choices(uuid, uuid, jsonb, jsonb, jsonb) to authenticated;
```
  - **`import_diet` v2**: `create or replace function public.import_diet(hid uuid, payload jsonb)` con el **cuerpo de la v1 copiado íntegro** (`20261101140000_diets.sql`, desde `create function public.import_diet` hasta el `$$;` final) y **solo** estos cambios:
    1. Validación nueva, justo después de la de los bloques: cada grupo de «o» tiene exactamente un elemento con `selected` y cada bloque no libre, al menos una opción `selected`. Si no, `invalid_diet`.
       ```sql
       if exists (
         select 1 from jsonb_array_elements(payload->'diet'->'slots') s,
           jsonb_array_elements(coalesce(s->'options', '[]')) o,
           jsonb_array_elements(o->'items') i
         where nullif(i->>'alt_group', '') is not null
         group by o->>'id', i->>'alt_group'
         having count(*) filter (where coalesce((i->>'selected')::boolean, true)) <> 1
       ) or exists (
         select 1 from jsonb_array_elements(payload->'diet'->'slots') s
         where not coalesce((s->>'is_free')::boolean, false)
           and not exists (select 1 from jsonb_array_elements(coalesce(s->'options', '[]')) o
                           where coalesce((o->>'selected')::boolean, true))
       ) then
         raise exception 'invalid_diet';
       end if;
       ```
    2. `insert into public.foods`: añadir la columna `keeping` con `coalesce(nullif(f->>'keeping', '')::public.food_keeping, 'freezes')` (corrige además que la «Conservación» elegida en la revisión se perdía).
    3. `insert into public.diets`: añadir `breakfast_coffee_food_id`, `breakfast_milk_food_id` y `breakfast_milk_g` con `nullif(payload->'diet'->>'breakfast_coffee_food_id', '')::uuid`, el mismo `nullif` para la leche y `coalesce(nullif(payload->'diet'->>'breakfast_milk_g', '')::numeric, 150)`.
    4. `insert into public.diet_options`: añadir `selected` con `coalesce((o.item->>'selected')::boolean, true)`.
    5. `insert into public.diet_option_items`: añadir `alt_group` (`nullif(i.item->>'alt_group', '')::smallint`) y `selected` (`coalesce((i.item->>'selected')::boolean, true)`).
    6. Mantener `revoke`/`grant` como en la v1. Un payload antiguo (sin los campos nuevos) sigue valiendo.
- **GOTCHA**:
  - `diets` pasa a tener dos FK a `foods`. Todo embed `foods(...)` **desde `diets`** necesita la pista `foods!diets_breakfast_milk_fkey`. Los embeds de `diet_option_items → foods` no cambian. Comprobar que `fetchMyMembership` (`households(name)`) no da PGRST201: `diets` tiene PK propia y no es tabla puente, así que no debería, pero la E2E de entrar lo confirma.
  - El CHECK `diet_option_items_alt_selected` se cumple en las filas que ya existen (`alt_group` null y `selected` true por defecto).
  - `security invoker`: las tablas ya admiten `update` por miembro (RLS de `diets.sql`). La RPC solo centraliza la validación, igual que `import_diet`.
- **VALIDATE**: `npm run db:reset` sin errores; `npm run db:test`.

### Task A2: pgTAP `supabase/tests/diet_choices.test.sql`
- **MIRROR**: `diet_week_shifts.test.sql` (usuarios, `pg_temp.login`, casas A y C, payload mínimo).
- **IMPLEMENT** (≈ 22 pruebas). Payload: un desayuno «todos los días» con 2 opciones. La opción 1 lleva un elemento normal y un grupo `alt_group 1` con 2 elementos (el primero `selected`). Un almuerzo de un día con 2 opciones y una cena libre. Dos alimentos «Café» y «Leche Puleva Omega 3» en `foods` del payload.
  - `import_diet` v2 guarda `selected`, `alt_group`, `keeping` y el café con leche (`is()` sobre las columnas).
  - `import_diet` con un grupo de 2 elegidos → `throws_ok … 'invalid_diet'`; con 0 elegidos → igual; con un bloque sin ninguna opción marcada → igual.
  - Un payload **sin** los campos nuevos sigue importando: todo `selected = true` y `breakfast_milk_g = 150`.
  - `set_diet_choices` por la pareja (miembro, no admin): desmarcar una opción del desayuno → `lives_ok` y `selected = false`.
  - Desmarcar las dos del desayuno → `invalid_selection`, y nada cambia (todo o nada: la primera sigue `true`).
  - Cambiar la alternativa elegida (mandar el par `true/false`) → `lives_ok`; mandar solo el nuevo `true` → `invalid_selection`.
  - Elemento sin `alt_group` en `items` → `invalid_selection`.
  - Opción de otra dieta de la misma casa → `invalid_selection`.
  - `drink` con la leche → se guarda; `drink` null → no toca; `milk_g` 0 → `invalid_selection`; leche de la casa C → `invalid_selection`.
  - Intruso (casa C) con el `hid` de A → `not_member`; dieta inexistente → `not_found`.
  - `anon` no puede ejecutar `set_diet_choices` (`throws_ok` con permiso denegado, como en los demás tests).
  - Borrar el alimento de la leche mientras lo usa la dieta → `throws_ok … '23503'`.
- **VALIDATE**: `npm run db:test` en verde.

### Task A3: Seed
- **IMPLEMENT**: en `supabase/seed.sql`, junto a los alimentos de la casa demo, añadir «Leche Puleva Omega 3» (other, 47 kcal, 3,1 P, 4,7 HC, 1,6 G por 100 g, Mercadona, nevera, `keeping 'keeps'`, unidades «vaso» 200 g y «brik» 1000 g, `purchase_unit` = brik si el seed rellena ese campo en otros alimentos). Comprobar que existe «Café» básico; si no, añadirlo como el del catálogo inicial (`20261101130100_starter_catalog.sql:186`). Tras insertar la dieta demo: `update public.diets set breakfast_coffee_food_id = …, breakfast_milk_food_id = … where id = did`.
- **GOTCHA**: el seed solo corre en local. En producción, el `update` por nombre de la migración cubre «casita».
- **VALIDATE**: `npm run db:reset`; en «Hoy», el desayuno demo lleva café y leche.

### Task A4: Tipos y lectura resuelta
- **ACTION**: `npm run db:types`. En `src/lib/diets.ts`:
```ts
export type BreakfastDrink = {
  coffeeFoodId: string | null
  coffeeName: string | null
  milkFoodId: string | null
  milkName: string | null
  milkGrams: number
}
// Un «o» dentro de un elemento: sus alternativas en orden; selectedId = la elegida.
export type ItemGroup = { group: number; alternatives: DietItem[]; selectedId: string }
// items = lo que se come (elegidos de cada «o» + café con leche en el desayuno); allItems = lo guardado, sin el café.
export type DietOption = {
  id: string; name: string; description: string | null
  selected: boolean
  items: DietItem[]
  itemGroups: ItemGroup[]
}
// options = las marcadas (si un bloque no tuviera ninguna, todas); allOptions = todas, en su orden.
export type DietSlot = { id; meal; week; weekday; isFree; options: DietOption[]; allOptions: DietOption[] }
export type Diet = DietSummary & { slots: DietSlot[]; breakfastDrink: BreakfastDrink }
```
  - `DIET_DETAIL_COLUMNS` = `${DIET_COLUMNS}, breakfast_coffee_food_id, breakfast_milk_food_id, breakfast_milk_g, coffee:foods!diets_breakfast_coffee_fkey(name), milk:foods!diets_breakfast_milk_fkey(name), diet_slots(id, meal, week, weekday, is_free, diet_options(id, position, name, description, selected, diet_option_items(id, position, amount, dish_id, food_id, alt_group, selected, dishes(name), foods(name), food_units(name, grams))))`. `DIET_COLUMNS` **no cambia** (`DietSummary` sigue igual, así que no se tocan sus fixtures).
  - `DietRow` gana esas columnas; `toDiet` construye las filas en bruto y llama a `resolveSlot(rawSlot, drink)` de `dietOptions.ts`.
- **`src/lib/dietOptions.ts`** (puro, sin Supabase):
```ts
export type RawItem = DietItem & { altGroup: number | null; selected: boolean }
export type RawOption = { id: string; name: string; description: string | null; selected: boolean; items: RawItem[] }
export const LIGHT_MEALS: MealType[] = ['breakfast', 'mid_morning', 'snack']
export const DEFAULT_MILK_G = 150
// Café (sin cantidad) y leche (milkGrams g por persona) al final de una opción de desayuno.
export function drinkItems(optionId: string, drink: BreakfastDrink): DietItem[]
// Elementos sin «o» + el elegido de cada grupo (si un grupo no tuviera ninguno, el primero), en su posición.
export function eatenItems(items: RawItem[]): DietItem[]
export function itemGroups(items: RawItem[]): ItemGroup[]
export function resolveOption(raw: RawOption, meal: MealType, drink: BreakfastDrink): DietOption
export function resolveSlot(raw: { …slot sin options; options: RawOption[] }, drink: BreakfastDrink): DietSlot
```
  - `drinkItems` devuelve `[]` para lo que sea null. Café: `{ id: 'drink-coffee:'+optionId, dishId: null, foodId, name: coffeeName ?? 'Café', amount: null, unitName: null, unitGrams: null }`. Leche: igual, con `amount: milkGrams`. Solo se añaden en `meal === 'breakfast'`.
  - `resolveSlot`: `allOptions` = todas resueltas; `options` = las `selected` o, si no hay ninguna (no debería pasar), `allOptions`.
- **Fixtures**: `planTestKit.option()` → `selected: true, itemGroups: []`; `slot()` → `allOptions: options`; `diet()` → `breakfastDrink: NO_DRINK` (exportar `NO_DRINK` en `dietOptions.ts`: todo null y `milkGrams: 150`). `src/lib/mealOther.ts:52` (opción sintética) → `selected: true, itemGroups: []`. El resto de literales que da `npm run typecheck` (previsiblemente `src/test/dayFixtures.ts`, `cookingCard.test.ts`, `dayMenu.test.ts`, `dayPortions.test.ts`, `mealNeeds.test.ts`, `mealRange.test.ts`, `pendingMeals.test.ts`, `DietDetailPage.test.tsx`, `TodayPage.test.tsx`, `FoodDataCard.test.tsx`, `dietFoodData.test.ts`): **ampliar el helper** (`option`/`slot`/`diet`) o añadir los campos, sin cambiar lo que comprueba cada test.
- **`setDietChoices`** en `diets.ts`:
```ts
export type DietChoicesInput = {
  options: Array<{ id: string; selected: boolean }>
  items: Array<{ id: string; selected: boolean }>
  drink: { coffeeFoodId: string | null; milkFoodId: string | null; milkGrams: number } | null
}
export async function setDietChoices(householdId: string, dietId: string, input: DietChoicesInput): Promise<Result<null>>
// rpc('set_diet_choices', { hid, diet, options, items, drink: drink && { coffee_food_id, milk_food_id, milk_g } }); error → catalogErrorMessage(error, SAVE_FAILED); markPlanChanged()
// La última leche y el último café guardados en una dieta de la casa (para proponerlos al importar).
export async function fetchLatestDrink(householdId: string): Promise<Result<Omit<BreakfastDrink, 'coffeeName' | 'milkName'> | null>>
// .from('diets').select('breakfast_coffee_food_id, breakfast_milk_food_id, breakfast_milk_g').eq('household_id', hid)
//   .not('breakfast_milk_food_id', 'is', null).order('starts_on', { ascending: false }).limit(1).maybeSingle()
```
- **`catalogErrors.ts`**: `['invalid_selection', 'Cada comida necesita al menos una opción, y cada «o», una elegida. Revisa y vuelve a guardar.']` y `['diets_breakfast_milk_fkey', 'Es la leche del café de alguna dieta. Cámbiala en «Elige tus opciones» antes de borrarla.']`, más lo mismo para `diets_breakfast_coffee_fkey`.
- **GOTCHA**: `resolveWeek`, `plannedOption`, `handleChoose` (`option.id === meal.slot.options[0].id ? null : …`), `batchMealsBrokenBy`, `copyWeekChoices` y `PlanMealCard` **no cambian**: ya usan `slot.options`, que ahora son las marcadas. No crear un segundo camino de resolución.
- **VALIDATE**: `npm run typecheck`; `npm test`.

### Task A5: «Para toda la semana»
- **`src/lib/planWholeWeek.ts`**:
```ts
// Cambios para poner `option` en esa comida los 7 días de la semana: en cada día, la misma opción (id) o la
// marcada con el mismo nombre (normalizeSearch). optionId null si es la primera marcada. Sin los días que
// ya la tienen ni los que no la ofrecen.
export function wholeWeekChanges(days: PlanDay[], meal: MealType, option: DietOption): ChoiceChange[]
// En cuántos días de la semana quedaría esa opción (para decidir si se ofrece el botón y para el aviso).
export function wholeWeekReach(days: PlanDay[], meal: MealType, option: DietOption): number
```
- **`PlanMealCard`**: prop nueva `wholeWeek: { reach: number } | null` y `onWholeWeek(meal)`. Se muestra si `slot.options.length >= 2` y `reach >= 2`. `<Button variant="ghost" className="self-start">Para toda la semana</Button>` bajo el `fieldset`, con `aria-label={`Poner «${option.name}» en toda la semana`}`. Si `busy`, se ignora el toque (no desactivar: se perdería el foco, como el resto de la tarjeta).
- **`PlanPage.handleWholeWeek(meal)`**: `changes = wholeWeekChanges(current.days, meal.meal, meal.option)`. Sin cambios → aviso `«${name}» ya está toda la semana.`. Si no: `dropped = batchMealsBrokenBy(...)`, `setWorking(true)`, `savePlan`, y en error `setMealErrors` con la clave de esa comida. En éxito: `setNotice` con `«${name}» en los ${reach} ${plural(MEAL_LABEL)} de la semana.` (más el texto de tandas de `handleCopy` si hay `dropped`) y `reload()`. Plural de la comida: añadir `MEAL_LABEL_PLURAL` en `src/pages/plan/planText.ts` (desayunos, medias mañanas, almuerzos, meriendas, cenas).
- **GOTCHA**: la 22 también toca `PlanPage`/`PlanMealCard`. Rebasar antes de empezar A5 y no reordenar el JSX que no sea el de esta tarea.
- **VALIDATE**: tests de `planWholeWeek` y de `PlanPage`.

### Tests A
| Test | Input | Expected |
|---|---|---|
| `resolveSlot` marcadas | 3 opciones, la 2.ª `selected: false` | `options` = [1, 3]; `allOptions` = 3 |
| `resolveSlot` sin marcadas | todas `false` | `options` = `allOptions` |
| `eatenItems` | pan integral (g1, sel) + centeno (g1) + tomate | [pan integral, tomate] en orden de posición |
| `eatenItems` grupo sin elegido | g1 sin `selected` | el primero del grupo |
| `itemGroups` | dos grupos | 2 grupos con `selectedId` |
| `drinkItems` | leche 150, café | 2 elementos al final; leche `amount` 150, `unitGrams` null |
| `drinkItems` | leche null | solo el café (o nada si los dos son null) |
| `resolveOption` no desayuno | merienda con bebida configurada | sin café con leche |
| `dayPortions` (integración) | desayuno con leche 150 g y 2 comensales | `fixedLines` lleva la leche 150 g por persona y cuenta kcal |
| `shoppingNeeds` (integración) | 7 desayunos × 2 personas | leche 2100 g en la necesidad |
| `resolveWeek` | elección guardada de una opción desmarcada | sale la primera marcada, `isDefault: true` |
| `wholeWeekChanges` | desayuno «todos los días», opción 2 | 7 cambios (o menos con los que ya la tienen), `optionId` null si es la 1.ª marcada |
| `wholeWeekChanges` | almuerzos por día, mismo nombre en 3 días | 3 cambios con el id de cada día |
| `PlanPage` | toque en «Para toda la semana» | `savePlan` con los cambios y aviso «… en los 7 desayunos de la semana.» |
| `PlanPage` | opción solo en 1 día | sin botón |
| `setDietChoices` | error `invalid_selection` | mensaje de `catalogErrors` |

### Hecho (A)
- Migración y pgTAP en verde (`db:reset`, `db:test`); tipos regenerados.
- «Plan», «Hoy» y la compra muestran solo lo marcado (con todo marcado, igual que ahora) y el desayuno lleva café con leche si la dieta lo tiene.
- «Para toda la semana» funciona con desayunos «todos los días» y con almuerzos por día.
- Despliegue: `apply_migration diet_choices` en producción **antes** de fusionar (el cliente nuevo pide `selected`, `alt_group` y las FK de la leche en `fetchDiet`: sin la migración, no carga ninguna dieta). Comprobar con `list_migrations` y, en «casita», `select breakfast_milk_food_id from diets` (que la leche se haya encontrado por nombre).

---

# Parte B — Paso «Elige tus opciones»

Rama `feat/configurar-dieta-b-paso`, desde `master` con A fusionada. Sin migración.

### Files to Change (B)
| File | Action | Justification |
|---|---|---|
| `src/lib/dietChoices.ts` | CREATE | Puro: borrador, secciones, validación, payload, propuesta de bebida |
| `src/lib/dietChoices.test.ts` | CREATE | |
| `src/pages/diets/DietChoicesPage.tsx` | CREATE | Pantalla |
| `src/pages/diets/choices/LightMealChoices.tsx` | CREATE | Casillas de desayuno, media mañana y merienda |
| `src/pages/diets/choices/MainMealChoices.tsx` | CREATE | Radios de comidas y cenas con alternativa |
| `src/pages/diets/choices/ItemGroupChoices.tsx` | CREATE | Los «o» |
| `src/pages/diets/choices/DrinkChoice.tsx` | CREATE | Café con leche |
| `src/pages/diets/choices/BatchHints.tsx` | CREATE | Tandas propuestas tras guardar |
| `src/pages/diets/DietChoicesPage.test.tsx` | CREATE | |
| `src/routes/paths.ts`, `src/routes/router.tsx` | UPDATE | `dietChoicesPath`, ruta `mas/dietas/:dietId/opciones` |
| `src/pages/diets/DietDetailPage.tsx` (+ test) | UPDATE | Botón «Elegir opciones» |
| `src/pages/diets/DietSchedule.tsx` | UPDATE | Solo lo marcado y los «o» elegidos (ya sale así de `items`); marca «Elegida: X de N» |

### Task B1: `src/lib/dietChoices.ts`
```ts
export type ChoiceDraft = {
  options: Record<string, boolean>   // optionId → marcada
  items: Record<string, string>      // `${optionId}|${group}` → itemId elegido
  drink: { coffeeFoodId: string | null; milkFoodId: string | null; milkGrams: string } // texto del campo
}
export type SlotChoice = { slot: DietSlot; label: string } // «Todos los días» o «Semana 1 · lunes»
export type GroupChoice = { option: DietOption; group: ItemGroup; slotLabel: string }
export function draftFromDiet(diet: Diet, proposedDrink?: ChoiceDraft['drink']): ChoiceDraft
// Bloques de desayuno, media mañana y merienda con ≥ 2 opciones (casillas), por comida en MEAL_ORDER.
export function lightSlots(diet: Diet): Array<{ meal: MealType; slots: SlotChoice[] }>
// Almuerzos y cenas con ≥ 2 opciones (radio), por semana y día.
export function mainSlots(diet: Diet): SlotChoice[]
// Grupos de «o» de las opciones marcadas en el borrador.
export function groupChoices(diet: Diet, draft: ChoiceDraft): GroupChoice[]
export function toggleOption(draft: ChoiceDraft, optionId: string, selected: boolean): ChoiceDraft
export function pickMainOption(draft: ChoiceDraft, slot: DietSlot, optionId: string): ChoiceDraft // marca esa y desmarca las demás del bloque
export function pickItem(draft: ChoiceDraft, optionId: string, group: number, itemId: string): ChoiceDraft
// null o el primer error: { slotId, message: 'Marca al menos una opción.' } / { field: 'milk', message: 'De 1 a 1000 g.' }
export function validateDraft(diet: Diet, draft: ChoiceDraft): { key: string; message: string } | null
export function hasChanges(diet: Diet, draft: ChoiceDraft): boolean
export function choicesInput(diet: Diet, draft: ChoiceDraft): DietChoicesInput // todas las opciones y elementos de grupo
// Propuesta de café con leche: la de la última dieta; si no, por foodKey («Leche Puleva Omega 3», «Café»).
export function proposeDrink(foods: Food[], latest: { coffeeFoodId: string | null; milkFoodId: string | null; milkGrams: number } | null): ChoiceDraft['drink']
```
- **GOTCHA**: en `mainSlots`, si un bloque trae varias marcadas (por defecto, todas), el radio sale con la **primera marcada** y al guardar se desmarcan las demás de ese bloque (decisión 5). Que el usuario lo vea: el subtítulo de la sección dice «Elige una por día; las demás no saldrán en el plan.».
- `proposeDrink` usa `foodKey` (`src/lib/foodNames.ts`) y descarta ids que ya no estén en `foods`.

### Task B2: Pantalla `DietChoicesPage` (`/mas/dietas/:dietId/opciones`)
- Carga `fetchDiet(dietId)`, `fetchFoods(householdId)` y, si la dieta no tiene leche, `fetchLatestDrink`. Usa `Loading` y el error de carga con `role="alert"`, como `DietDetailPage`.
- Estructura: `BackLink` a `dietPath(id)` («{nombre de la dieta}»); `PageHeader title="Elige tus opciones" subtitle={diet.name}`; entradilla en `text-body text-muted-foreground`: «Marca lo que vais a comer de verdad. La compra, «Hoy» y el plan salen de aquí.»
- Secciones (`h2 text-section`, con 18 px encima y 8 px debajo, como dice DESIGN), cada bloque en una `Card`:
  - **Desayuno / Media mañana / Merienda** (`LightMealChoices`): una `Card` por bloque con `fieldset` + `legend` (sr-only si solo hay un bloque «todos los días»; visible «Semana 1 · lunes» si los hay por día) y un `CheckboxRow` por opción (nombre en 650; descripción debajo en `text-label text-muted-foreground`). Error del bloque debajo con `role="alert"` y `id` enlazado en `aria-describedby` del `fieldset`.
  - **Almuerzos y cenas con alternativa** (`MainMealChoices`): solo si hay alguno. Una `Card` por bloque con `legend` «Semana N · día · Almuerzo» y radios (`ChoiceInput type="radio"`, filas `min-h-11`, mismo marcado que `PlanMealCard.OptionChoice`).
  - **Lo que lleva «o»** (`ItemGroupChoices`): por cada grupo, `Card` con `legend` = nombre de la opción y radios con `formatItem(item)`.
  - **Café con leche del desayuno** (`DrinkChoice`): solo si la dieta tiene desayunos. `SearchSelect` «Leche» (alimentos de la casa más «Sin leche»), `Field` «Por persona» en g (`inputMode="decimal"`, `tabular-nums`) y `SearchSelect` «Café» (más «Sin café»). Nota: «Cada desayuno lleva un café con esta leche por persona. Cuenta en las kcal y en la compra.».
- Pie: `Button` primario «Guardar opciones» (único primario de la pantalla). Al pulsar: `validateDraft`. Si hay error, se enfoca su bloque o campo. Si no, `setDietChoices(householdId, diet.id, choicesInput(...))`. Durante el guardado, el botón con `aria-busy` y el texto «Guardando…».
- Tras guardar: `role="status"` «Opciones guardadas.», se recarga la dieta y se muestra `BatchHints`:
  - Carga `loadPlanWeek(householdId, monday)` del lunes `max(mondayOf(diet.startsOn), mondayOf(todayISO()))` y llama a `proposeBatches(week.days, week.dishes, week.people.length)`.
  - Con propuestas: `Card` «Tandas que puedes hacer» con una `LinkRow` por plato («Lentejas · 3 comidas» → `/plan?semana=<lunes>&tanda=<dishId>`).
  - Sin propuestas: nada.
  - Después, `Button variant="outline"` «Ir al plan» (`ROUTES.plan` con `?semana=`) y `Link` «Volver a la dieta».
- Salir con cambios sin guardar: `useBlocker` como `ReviewStockPage` (mismo diálogo y textos: «¿Salir sin guardar?»…).
- **Ficha**: en `DietDetailPage`, bajo la cabecera, `Button asChild variant="outline"` → `<Link to={dietChoicesPath(diet.id)}>Elegir opciones</Link>`. En `DietSchedule`, `OptionList` sigue recibiendo `slot.options` (ya solo las marcadas). Si `slot.allOptions.length > slot.options.length`, añadir una línea `text-label text-muted-foreground` «{n} sin elegir».
- **UX/Tokens**: solo `Card`, `CheckboxRow`, `ChoiceInput`, `SearchSelect`, `Field`, `Button`, `LinkRow`, `rounded-card`, `text-section`/`text-body`/`text-label`; nada de calabaza (aquí no hay avisos). Zonas táctiles ≥ 44 px.
- **VALIDATE**: test de la pantalla; preview a 390 px en claro y oscuro; `/impeccable critique` de la pantalla.

### Tests B
| Test | Input | Expected |
|---|---|---|
| `draftFromDiet` | dieta con marcas guardadas | el borrador las refleja |
| `lightSlots` | desayuno de 1 opción | no sale |
| `mainSlots` | almuerzo de 2 opciones el lunes de la semana 1 | 1 bloque «Semana 1 · lunes» |
| `pickMainOption` | bloque con 3 marcadas | 1 marcada |
| `groupChoices` | grupo en una opción desmarcada en el borrador | no sale |
| `validateDraft` | desayuno sin ninguna marcada | error con la clave del bloque |
| `validateDraft` | leche «0» | error del campo |
| `choicesInput` | — | todas las opciones y solo los elementos de grupo; leche en número |
| `proposeDrink` | con la última dieta | sus ids; sin ella, «Leche Puleva Omega 3» por `foodKey`; sin nada, null |
| Página | desmarcar y guardar | `setDietChoices` con el payload y «Opciones guardadas.» |
| Página | error `invalid_selection` | mensaje con `role="alert"`, el borrador se conserva |
| Página | tras guardar con platos aptos repetidos | enlace «Revisar en el plan» a `?semana=…&tanda=…` |
| Ficha | — | botón «Elegir opciones» con su enlace |

### Hecho (B)
- Desde la ficha de una dieta ya importada se marcan opciones, «o» y leche en < 3 min, y «Plan», «Hoy» y la compra lo reflejan al volver.
- Critique de diseño hecha y lo importante aplicado.

---

# Parte C — Importación: «o» como alternativas, bebida y «Conservación»

Rama `feat/configurar-dieta-c-importacion`, desde `master` con B fusionada. Sin migración (`import_diet` v2 ya está en A). **Hay que redesplegar `diet-import-chunk`.**

### Files to Change (C)
| File | Action | Justification |
|---|---|---|
| `src/lib/dietSchema.ts` (+ test) | UPDATE | `elemento.alternativas`, `alimento_nuevo.conservacion` |
| `supabase/functions/_shared/dietJsonSchemas.ts` (+ `gemini.test.ts` si mira campos) | UPDATE | Mismo cambio para Gemini |
| `src/lib/dietPrompt.ts` (+ test) | UPDATE | Plantilla y reglas |
| `src/lib/dietImport.ts` (+ test) | UPDATE | `ItemDraft.altGroup`/`selected`; expandir alternativas; `keeping` desde `conservacion` |
| `src/lib/dietPayload.ts` (+ test) | UPDATE | `alt_group`, `selected`, café con leche en `diet` |
| `src/lib/dietProblems.ts` | UPDATE | Solo si cuenta los elementos (las alternativas también se resuelven) |
| `src/pages/diets/ImportDietPage.tsx` (+ test) | UPDATE | Propuesta de bebida y navegación al paso |
| `src/pages/diets/import/ReviewStep.tsx` | UPDATE | Mostrar «o» en el elemento (texto «Pan integral o Pan de centeno») |
| `src/lib/dietChunks.ts` / `mergeChunks` | REVISAR | Que el unido conserve `alternativas` (si copia elementos campo a campo) |
| `supabase/functions/_shared/fakeAnswers.ts` | UPDATE | Un elemento con `alternativas` y un alimento con `conservacion` para el E2E |
| `e2e/diets.spec.ts`, `e2e/diets-upload.spec.ts` | UPDATE | Tras guardar se llega a «Elige tus opciones» |

### Task C1: Esquema
- `dietSchema.ts`: `const alternative = z.object({ plato, alimento, cantidad, unidad }).superRefine(<misma regla que element>)`. Sacar la regla a una función `checkTarget(item, ctx)` y reutilizarla. `element` gana `alternativas: z.array(alternative).max(MAX_ALTERNATIVES /* 4 */).default([])`. Las alternativas de un elemento son todas platos o todas alimentos (issue «Las alternativas de un elemento son del mismo tipo: todas platos o todas alimentos.»).
- `newFood` gana `conservacion: looseEnum(['se_congela', 'aguanta', 'semanal']).nullish()`.
- `FIELD_NAME`: `alternativas: 'la lista de alternativas'`, `conservacion: 'la conservación'`; `PATH_LABEL`: `alternativas: 'alternativa'`.
- `dietJsonSchemas.ts`: `const alternative = { type: 'object', properties: { plato: nstr, alimento: nstr, cantidad: nnum, unidad: nstr } }`; `element.properties.alternativas = { type: 'array', items: alternative }` (no es recursivo); `newFood.properties.conservacion = en(['se_congela', 'aguanta', 'semanal'])`, fuera de `required`.

### Task C2: Prompt (`dietPrompt.ts`)
- Plantilla: en el desayuno de ejemplo, `{ alimento: 'Pan integral', cantidad: 1, unidad: 'tostada', alternativas: [{ alimento: 'Pan de centeno', cantidad: 1, unidad: 'tostada' }] }` y el `texto` «1 tostada de pan integral o de centeno con tomate a gusto». En `alimentos_nuevos`, `conservacion: 'aguanta'` en el curry.
- Reglas (cambiar el texto, mantener la numeración secuencial):
  - **102** → «Las alternativas de **plato** de un almuerzo o una cena («lentejas o salmón con patatas») son opciones distintas del mismo bloque, en el orden de la dieta.»
  - **111** → «Si una frase ofrece alternativas con «o» para el plato principal de un almuerzo o una cena («pollo asado o paella»), cada alternativa es una opción distinta. Si el «o» está **dentro de un elemento** («pan integral o de centeno», «yogur natural o griego», «1 vaso de bebida de avena o leche desnatada»), es un solo elemento: el primero va en `alimento` (o `plato`) y los demás en `alternativas`, cada uno con su cantidad y su unidad. No crees opciones nuevas por eso ni te quedes solo con el primero.»
  - **112** → mantener «respeta el tipo exacto», quitando el «o»: «Respeta el tipo exacto de alimento («Pan integral», «Pan de centeno» de la lista) aunque la unidad casera no exista en ese alimento (decláralo en `unidades_nuevas`); nunca cambies a otro alimento porque ya tenga esa unidad.»
  - **113** → «No pongas la bebida del desayuno (café, té, infusión, «+ bebida», vaso o taza de leche o de bebida vegetal para beber): la app añade sola el café con leche. Sí pon la leche o la bebida vegetal cuando es ingrediente de una receta («tortilla con bebida de avena»). Fuera del desayuno, las bebidas sin calorías llevan `cantidad` null.»
  - Nueva, tras la 117: «`conservacion` de cada alimento nuevo: `semanal` si es fresco que no aguanta ni se congela bien (hojas verdes, fruta fresca blanda, frescos lácteos que caducan pronto), `aguanta` si no se congela pero dura semanas (yogures, quesos curados, huevos), `se_congela` para lo demás (carne, pescado, pan).»
- **GOTCHA**: `promptFits` y el tamaño de los trozos: la plantilla crece unas líneas. Comprobar en el test de `dietChunks` que los prompts siguen cabiendo.

### Task C3: Borrador y payload
- `ItemDraft` gana `altGroup: number | null` y `selected: boolean`. En `buildImportDraft`, cada `element` con alternativas da `1 + n` `ItemDraft` seguidos con el mismo `altGroup` (1, 2… dentro de la opción) y `selected` solo en el primero. Sin alternativas: `altGroup null, selected true`. La resolución de plato o alimento (`dishIndex`/`foodIndex`, `missingDish`/`missingFood`) es la misma para cada alternativa (sacar la lambda actual a `targetOf(element)`).
- `newFoods[].keeping` = `{ se_congela: 'freezes', aguanta: 'keeps', semanal: 'weekly' }[item.conservacion] ?? 'freezes'`.
- `itemPayload` añade `alt_group: item.altGroup, selected: item.selected`. `options` añade `selected: true`. `diet` añade `breakfast_coffee_food_id`, `breakfast_milk_food_id` y `breakfast_milk_g` desde `draft.breakfastDrink` (campo nuevo de `ImportDraft`, `{ coffeeFoodId, milkFoodId, milkGrams } | null`, por defecto null).
- `ImportDietPage`: al montar el borrador (`draftFor`), `draft.breakfastDrink = proposeDrink(catalog.foods, latest)` con `fetchLatestDrink` (B1). Al guardar, `navigate(dietChoicesPath(saved.data))` en lugar de `dietPath`.
- `ReviewStep`: un grupo se ve como una sola línea «Pan integral 1 tostada o Pan de centeno 1 tostada». Los avisos (`findProblems`) de cada alternativa salen como los de cualquier elemento.
- **GOTCHA**:
  - `dietProblems`, `dietMissingFoods`/`createMissingFoods`, `dietMissingDishes` y `usedNewFoods` recorren `option.items`: al ser filas normales, las alternativas se resuelven y se crean igual. Comprobar con un test que un alimento solo usado como alternativa se guarda.
  - `useOtherFood`/`useOtherDish` cambian por clave de elemento: no cambian.

### Tests C
| Test | Input | Expected |
|---|---|---|
| `dietSchema` | elemento con 2 alternativas de alimento | válido |
| `dietSchema` | alternativa de plato en un elemento de alimento | error en español |
| `dietSchema` | `conservacion: 'Semanal'` | `'semanal'` (looseEnum) |
| `buildImportDraft` | elemento + 1 alternativa | 2 `ItemDraft` con el mismo `altGroup`, solo el primero `selected` |
| `buildImportDraft` | alimento nuevo `semanal` | `keeping: 'weekly'` |
| `toImportPayload` | grupo | `alt_group`/`selected` en los dos; `options[].selected` true |
| `toImportPayload` | `breakfastDrink` | ids y gramos en `diet` |
| `buildDietPrompt` | — | reglas nuevas presentes; ya no dice «Si la dieta permite leche en el café» |
| `JSON_SCHEMAS` | — | `alternativas` y `conservacion` presentes |
| `ImportDietPage` | guardar | navega a `/mas/dietas/<id>/opciones` |
| E2E `diets.spec.ts` | importar el JSON de ejemplo | llega a «Elige tus opciones» y guarda |

### Hecho (C)
- Una dieta con «pan integral o centeno» se importa como un elemento con alternativa, elegible en el paso.
- Las bebidas del desayuno no se fijan.
- Los alimentos nuevos traen la «Conservación» propuesta y se guarda.
- Despliegue: `npx supabase functions deploy diet-import-chunk` **antes** de fusionar (el esquema de Gemini va en la función). Sin migración.

---

# Parte D — Confirmar: «para los dos»

Rama `feat/configurar-dieta-d-para-los-dos`. Va **después de A–C** (fusionadas). D1 es solo confirmación; D2 y D3, añadidas el 27-11-2026 tras revisar A–C, cierran lo que quedó pendiente en B y C. **Lleva una migración pequeña** (D2). Cuello de botella del PRD: la 20 ya está fusionada; la 24C irá después de esta parte.

### Files to Change (D)
| File | Action | Justification |
|---|---|---|
| `src/lib/mealConsumption.ts` (+ test) | UPDATE | `ProposalLine.diners` |
| `src/lib/mealOther.ts` (+ test) | UPDATE | Sus `ProposalLine` con `diners: 1` |
| `src/lib/mealConfirmationText.ts` (+ test) | UPDATE | `forWhomText(n)` |
| `src/pages/today/ConsumptionLineRow.tsx` | UPDATE | Mostrarlo |
| `src/pages/today/ConfirmMealPage.test.tsx` | UPDATE | |

### Task D1
- `ProposalLine` gana `diners: number` (cuántas personas cubre la línea). En `consumptionProposal`: las líneas de alimento y de plato preparado llevan `diners = eaters.length`. Con tanda (tras el arreglo #57, ya en master), la línea del plato de la tanda incluye también las raciones que se guardan para quien no come ahora; `diners` sigue siendo `eaters.length` (quién come ahora), porque el texto dice para quién es lo que se sirve, no lo que se guarda. En `mealOther.ts` y en cualquier otro constructor de `ProposalLine` (lo dirá `typecheck`), `diners: 1`.
- `forWhomText(diners: number): string | null` en `mealConfirmationText.ts`: 1 → null; 2 → «para los dos»; n → `para ${n}`.
- `LineRow`: en la línea de información, tras `allocation.text` y el `hint` («2 ud»), añadir ` · ${forWhomText(line.diners)}` si no es null, **también cuando falta algo** (va al final). Ejemplo: «de la nevera · 2 vasos · para los dos».
- **GOTCHA**: `hint` sigue saliendo solo con unidades enteras (`unitHint`). No se amplía a medias unidades en esta fase. En el campo editable no cambia nada: la cantidad sigue siendo el total.

### Tests D
| Test | Input | Expected |
|---|---|---|
| `consumptionProposal` | 2 comensales | todas las líneas `diners: 2` |
| `consumptionProposal` | 1 comensal (otro fuera) | `diners: 1` |
| `forWhomText` | 1 / 2 / 3 | null / «para los dos» / «para 3» |
| Página de confirmar | comida de los dos | «… · para los dos» en la línea de la leche |

### Hecho (D)
- Confirmar una comida de los dos dice «para los dos» en cada línea sumada. Con una persona fuera, no lo dice.
- Guardar «Sin café» y «Sin leche» se respeta al volver a entrar y al importar la siguiente dieta.
- En una dieta de varias semanas, cada semana se pliega y el texto dice «una por comida».

### Task D2: «Bebida elegida» (respetar «Sin café» / «Sin leche»)
Problema: `breakfast_coffee_food_id`/`breakfast_milk_food_id` a `null` significan a la vez «sin elegir» y «elegido no tomar». Por eso (B) `useDietChoices` vuelve a proponer el café con leche en una dieta guardada con «Sin café» y «Sin leche», y (C) la importación propone la leche de la última dieta **con leche** (`fetchLatestDrink` filtra `breakfast_milk_food_id is not null`), saltándose una más reciente que quedó «Sin leche».

- **Migración** `supabase/migrations/20261130120000_diet_drink_chosen.sql` (fecha posterior a la última de `master`; si al empezar hay una igual o posterior, súbela). Nombre para `apply_migration`: `diet_drink_chosen`.
  - `alter table public.diets add column breakfast_drink_chosen boolean not null default false;`
  - Dietas que ya existen: `update public.diets set breakfast_drink_chosen = true where breakfast_coffee_food_id is not null or breakfast_milk_food_id is not null;` (si tienen algo, se eligió o se propuso y guardó; las que no tienen nada quedan «sin elegir», como hoy).
  - `create or replace function public.set_diet_choices(...)`: copia **exacta** del cuerpo de `20261129120000_diet_choices.sql` con un único cambio: en el `update public.diets d set ...` del bloque `if drink is not null`, añadir `breakfast_drink_chosen = true`. Repetir `revoke`/`grant`.
  - `create or replace function public.import_diet(...)`: copia exacta del cuerpo v2 de esa misma migración con un único cambio: el `insert into public.diets` añade la columna `breakfast_drink_chosen` con valor `coalesce((payload->'diet'->>'breakfast_drink_chosen')::boolean, false)`. Repetir `revoke`/`grant`.
- **pgTAP** (`supabase/tests/diet_choices.test.sql`, ampliar y subir el `plan(n)`): `set_diet_choices` con `drink` `{coffee_food_id: null, milk_food_id: null, milk_g: 150}` deja `breakfast_drink_chosen = true` y las dos columnas a null; sin `drink` no la toca; `import_diet` con `breakfast_drink_chosen: true` la guarda y sin el campo queda `false`.
- **Seed**: las dietas demo con café con leche, `breakfast_drink_chosen = true`.
- **Cliente** (tras `npm run db:types`):
  - `src/lib/diets.ts`: `DRINK_COLUMNS` añade `breakfast_drink_chosen`; `DrinkRow` y el tipo `BreakfastDrink` ganan `chosen: boolean`; `toDiet` lo rellena.
  - `fetchLatestDrink`: en lugar de `.not('breakfast_milk_food_id', 'is', null)`, `.eq('breakfast_drink_chosen', true)`. Devuelve también una dieta «Sin café ni leche» (ids null): así se respeta la elección.
  - `src/lib/dietChoices.ts`: `needsDrinkProposal(diet)` pasa a ser «tiene desayunos y `!diet.breakfastDrink.chosen`» (quitar la condición «sin café ni leche y todo marcado» que añadió B: ya no hace falta). `proposeDrink(foods, latest)`: si `latest` existe, se usa tal cual aunque sus ids sean null («Sin leche» se propone como «Sin leche»); solo sin `latest` se cae al nombre («Leche Puleva Omega 3», «Café»).
  - Importación (`dietPayload.ts` / `ImportDietPage`, parte C): el payload envía `breakfast_drink_chosen: true` cuando la persona deja o cambia la bebida propuesta en el paso de importación (siempre que el paso se muestra).
- **Tests**: `dietChoices.test.ts` (`needsDrinkProposal` con `chosen` true/false; `proposeDrink` con `latest` sin leche → sin leche); `diets.test.ts` (filtro de `fetchLatestDrink` y mapeo de `chosen`); `dietPayload.test.ts` (campo enviado); `DietChoicesPage.test.tsx` (regresión: guardar «Sin café» y «Sin leche», recargar → no se propone café con leche). Cada uno, regresión que falle antes del cambio.

### Task D3: Pantalla «Elige tus opciones»: semanas plegables y texto
- `src/pages/diets/choices/MainMealChoices.tsx`: el texto «Elige una por día; las demás no saldrán en el plan.» pasa a «Elige una por comida; las demás no saldrán en el plan.».
- Con `diet.rotationWeeks > 1`, las tarjetas de almuerzos y cenas se agrupan por semana en secciones plegables («Semana 1», «Semana 2»…), con el patrón de plegable que ya use el proyecto (busca `Collapsible` en `src/components/ui`; si no existe, añádelo con `node node_modules/shadcn/dist/index.js add collapsible` y comprueba que importa `cn` de `@/lib/utils`). Abierta por defecto la **primera semana con algo sin elegir** (o la 1 si todo está elegido); el disparador muestra «Semana N · {n} sin elegir» si hay pendientes. Zona táctil ≥ 44 px, tokens de `DESIGN.md`. Con una sola semana, sin plegable (como ahora).
- El agrupado por semana es lógica pura en `src/lib/dietChoices.ts` (`mainSlotsByWeek(slots): { week, slots, pending }[]`) con su test.
- `useBlocker`/scroll al primer pendiente al guardar con errores: si apunta a una tarjeta de una semana plegada, abrir esa semana antes de hacer scroll.
- Test de página: con 2 semanas, la 2 empieza plegada si la 1 tiene pendientes; al guardar con un pendiente en la 2, se abre la 2.
- Preview a 390 px en claro y oscuro con «Plan semanal usuario 1» o el seed de 2 semanas, y `/impeccable critique` sobre la pantalla.

---

## NOT Building
- Elegir o confirmar por persona (25); varias opciones marcadas en almuerzos y cenas desde la UI (el modelo lo admite).
- Opciones propias (23), genéricos y «a ojo» (24): la leche sigue siendo un alimento normal que gasta gramos.
- Reconstruir los «o» perdidos de «Plan semanal usuario 1» (decisión 2).
- Café o infusión fuera del desayuno (sigue libre, sin macros ni stock).
- Proponer la «Conservación» para alimentos que ya existen (lo hizo la 19).
- Crear tandas desde el paso (se enlaza al editor de «Plan»).
- Medias unidades en el «hint» de la confirmación.

## Validation Commands
```bash
npm run typecheck
npm run lint
npm test
npm run test:coverage            # ≥ 80 %
npm run db:reset && npm run db:test   # A
npm run db:types                 # A
npm run build
npx playwright test e2e/plan.spec.ts e2e/today.spec.ts e2e/shopping.spec.ts   # A
npx playwright test e2e/diets.spec.ts                                           # B y C
npx playwright test e2e/diets-upload.spec.ts                                    # C
npx playwright test e2e/consumption.spec.ts                                     # D
```
Preview: `npm run dev` con Supabase local (`npm run db:start`; `dani@demo.test` / `demo-1234`). Pantallas: `/plan`, `/mas/dietas/<id>`, `/mas/dietas/<id>/opciones` y `/comida/<fecha>/breakfast`, a 390 px en claro y oscuro.

## Acceptance Criteria
- [ ] Tras importar una dieta y elegir opciones en < 3 min, «Hoy», «Plan» y la lista de la compra solo enseñan lo elegido.
- [ ] Los desayunos llevan café con leche Puleva y la compra pide briks, no «bebida de avena».
- [ ] Ninguna pantalla cae en una opción sin marcar.
- [ ] «Para toda la semana» deja la misma opción los 7 días.
- [ ] Confirmar dice «para los dos».
- [ ] Validación, `db:test` y E2E en verde; critique de la pantalla nueva hecha.

## Completion Checklist (al cerrar la fase, en la última parte)
- [ ] PRD: fase 21 `complete` con enlace al plan movido a `plans/completed/`.
- [ ] Notas técnicas en las reglas: modelo de marcas, café con leche y «Para toda la semana» → `.claude/rules/consumo-y-plan.md`; alternativas «o», `conservacion` y `import_diet` v2 → `importacion-y-catalogo.md`; la leche en la compra → una línea en `stock-y-compra.md`.
- [ ] Recordar el orden de despliegue: migración `diet_choices` (A) → `diet-import-chunk` (C) → fusionar.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Compartido con la 22**: `src/lib/planResolve.ts` (la 22 combina el «fuera» recurrente en `resolveWeek`; A no cambia su código, pero cambia los tipos `DietSlot`/`DietOption` que usa), `src/pages/plan/PlanPage.tsx` y `PlanMealCard.tsx` (gestión de reglas de la 22 y «Para toda la semana» de A), `src/lib/planTestKit.ts` y `PlanPage.test.tsx` | Alta | Media | La 22 se fusiona antes. A se rebasa sobre `master` con la 22 dentro **antes de la Task A4**. En A5, cambios mínimos en el JSX, sin reordenar |
| **Tipos generados** (`src/types/database.ts`): la 22 añade su tabla y A, columnas y una RPC | Alta | Baja | Tras rebasar, `npm run db:reset && npm run db:types`; nunca resolver el conflicto a mano |
| **Timestamps de migración**: resuelto al rebasar sobre master con la 22 fusionada (la suya es `20261128120000_plan_away_rules.sql`, anterior) | Baja | Media | A usa `20261129120000_diet_choices.sql`. Si al rebasar la de la 22 es igual o posterior, renombrar la de A a una fecha posterior **antes** de aplicarla en producción. El nombre para `apply_migration` es `diet_choices` |
| Migración sin aplicar al fusionar A | Media | Alta (`fetchDiet` pide columnas nuevas: no carga ninguna dieta, ni «Hoy» ni «Plan») | `apply_migration` antes de fusionar; `list_migrations` |
| Embeds ambiguos por las dos FK nuevas de `diets` a `foods` (PGRST201) | Media | Alta | Pista `!diets_breakfast_*_fkey` en `DIET_DETAIL_COLUMNS`; E2E de entrar y de dietas |
| Fixtures de `DietSlot`/`DietOption` en muchos tests | Alta | Baja | Ampliar los helpers (`planTestKit`, `dayFixtures`) en lugar de cada literal; `typecheck` da la lista |
| La leche no se encuentra por nombre en «casita» | Baja | Media | Comprobarlo tras `apply_migration`; si no, elegirla en el paso (B) |
| Gemini ignora `alternativas` y sigue partiendo opciones | Media | Media | Reglas 102/111 explícitas y plantilla con ejemplo. Probarlo con la dieta real en el PR de C (con visto bueno: gasta peticiones) |
| Base local compartida entre worktrees (`db:reset` de la 22, E2E en el puerto 4173) | Media | Media | Avisar antes de `db:reset`; una parte con E2E a la vez; parar el `vite preview` que quede |
| Cuello de botella de la confirmación (20 → 21D → 24C → 25) | Baja | Media | D toca solo `ProposalLine` y `LineRow`; fusionarla antes de empezar la 24 |

## Notes
- Por qué derivar en `toDiet`: es el único sitio por el que pasan todas las dietas (`fetchDiet` lo usan `planWeek`, `today`, `pendingMeals`, `mealRangeLoad`, `mealNeedsSync`, `shoppingWeek` y `DietDetailPage`). Lo comprobé con `grep "fetchDiet("`. Ninguna SQL lee `diet_option_items` para gastar stock (`confirm_meal` recibe las líneas del cliente).
- Confianza para hacer cada parte de una pasada: A 8/10 (fixtures y rebase sobre la 22), B 8/10, C 7/10 (prompt y E2E con la función), D 9/10.
