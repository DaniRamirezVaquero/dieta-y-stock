# Plan: Fase 33 — Desayunos y meriendas en rotación

## Summary
Que desayuno, media mañana y merienda no haya que elegirlos día a día: las opciones marcadas en «Elige tus opciones» (fase 21) **se turnan solas, un día cada una** (A, B, A, B…; con tres, A, B, C…), lo elegido a mano para un día gana al turno, la compra pide lo de la rotación (que ya es la media: con dos habituales en 14 días, 7 de cada una) y en «Hoy» se cambia la de ese día con un toque. Además, el «+» de la compra admite alimentos con cantidad o «a ojo». **N2 en dos partes independientes, fusionables por separado**:
- **Parte A** (PRD 33 A, B y C) — **sin migración**: `planRotation.ts` (puro), `resolveWeek` y `plannedOption` usan el turno en lugar de `slot.options[0]`, `PlannedMeal.defaultOption`, «Plan» explica el turno y ofrece «Volver al turno», texto en «Elige tus opciones», «Cambiar desayuno» en la tarjeta de «Hoy». La compra, «Hoy», avisos, `meal_needs` y lo que se apunta solo (32) lo heredan sin código propio.
- **Parte B** (PRD 33 D) — migración `20261213130000_shopping_extras.sql`: tabla `shopping_extras` (alimento, semana de compra, gramos o «a ojo»), `withExtras` sobre `computeNeeds`, «Añadir a la lista» con «Comida · De casa».

Orden: **A primero** (es el núcleo de la ola J y lo que pide la 29 para rebasar poco), **B cuando se quiera**: no comparte ficheros con A (solo `src/types/database.ts`, que regenera B). La 34 depende de B.

## User Story
Como persona de la casa, quiero marcar una vez los dos o tres desayunos y meriendas que usamos esta quincena y que la app los reparta sola, para preparar la compra sin repasar 14 días de desayunos y poder cambiar el de hoy de un toque si me apetece el otro.

## Problem → Solution
Hoy, sin elección del día, `resolveWeek` (`src/lib/planResolve.ts:107`) y `plannedOption` (`src/lib/dayMenu.ts:19-23`) caen en `slot.options[0]` (la primera marcada): la compra pide 14 días de la opción A y nada de la B salvo que se elija día a día en «Plan». «Hoy» no permite cambiar la opción; el «+» de la compra solo apunta productos de casa de Mercadona. → Turno por días desde el inicio de la dieta sobre las marcadas de las comidas ligeras; `defaultOption` en el plan para que «sin elección» signifique «lo del turno»; «Cambiar desayuno» en la tarjeta; tabla `shopping_extras` para lo añadido a mano.

## Metadata
- **Complexity**: Medium (dos partes)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 33 — Desayunos y meriendas en rotación (A–D; Decisions Log 01-12 y 04-12-2026)
- **Estimated Files**: A ~18, B ~14
- **Rama del plan**: `feat/fase33-rotacion`. Cada parte, su PR desde una rama cortada de `master` actualizado: A `feat/fase33-a-rotacion`, B `feat/fase33-b-mas-comida`.

## Decisiones ya tomadas (no preguntar)
- **La rotación alterna día a día**: A, B, A, B…; con tres, A, B, C… (Decisions Log 04-12-2026).
- **Lo elegido a mano para un día gana** (`plan_choices` de la casa y `plan_person_choices` de cada persona); la rotación solo rellena los días sin elegir. No se borra nada.
- La compra pide lo de la rotación; lo que se desvíe lo absorbe el stock real en la siguiente lista (PRD 33B).

## Decisiones de arquitectura (tomadas en este plan)
1. **Las habituales ya existen: son `diet_options.selected`** (fase 21; migración `diet_choices`, `selected boolean not null default true`). «Elige tus opciones» ya deja marcar varias en desayuno, media mañana y merienda (`LIGHT_MEALS` en `src/lib/dietOptions.ts:11`, casillas en `LightMealChoices`), y `resolveSlot` entrega `slot.options` = las marcadas en orden de `position`. **No hace falta columna nueva**: la parte A no tiene migración.
2. **Solo rotan las comidas ligeras** (`LIGHT_MEALS`: desayuno, media mañana, merienda) con ≥ 2 marcadas y no libres. En almuerzo y cena «varias marcadas» significa «sin elegir» (`isUnchosen` en `dietChoices.ts`, contador «N sin elegir»), no habituales: siguen cayendo en la primera marcada, como hoy.
3. **El turno es por casa, no por persona.** Las marcas son de la dieta y la dieta es de la casa («por casa, iguales para las dos personas», fase 21); la elección del día también (`plan_choices`). Lo personal de la 25 es una excepción encima (`plan_person_choices` gana a la de la casa) y se respeta tal cual. Un turno por persona necesitaría marcas por persona (no existen) y la compra no ganaría nada: lo normal es desayunar lo mismo. Quien quiera otra cosa un día la cambia para sí (C, en «Mi día»).
4. **Índice del turno = días desde `diet.startsOn`**, módulo el número de marcadas: `index = daysBetween(startsOn, date) mod n`. El primer día de la dieta toca la primera marcada. Es **puro y estable**: depende solo de la fecha, así que elegir a mano un día no desplaza a los demás, y cambiar una semana no reescribe otras. Con 2 habituales y semanas de 7 días, el mismo día de la semana alterna cada semana (es lo que pide «día a día»). No usa `rotationWeekOn` ni `diet_week_shifts`: «Retomar la dieta» mueve la semana de almuerzos y cenas, no el turno de desayunos.
5. **Un solo cálculo, dos llamadores**: `rotationOption(slot, startsOn, date)` en `src/lib/planRotation.ts`. Lo llaman `resolveWeek` (Plan, «Copiar semana», tandas, «Para toda la semana») y `plannedOption` (Hoy, Pendientes, compra, `meal_needs`, `meal_defaults`). `PickOption` pasa a recibir también la dieta (`(slot, diet) => …`); `buildDayMenu` se la da (ya la tiene). `firstOption` sigue existiendo como valor por defecto de `buildDayMenu` (tests), sin turno.
6. **«Sin elección» = lo del turno**: `PlannedMeal` gana `defaultOption: DietOption | null` (lo que se come ese día sin elección guardada). Todo lo que hoy compara con `slot.options[0]` para mandar `optionId: null` compara con `meal.defaultOption`: `PlanPage.handleChoose` (línea 219), `wholeWeekChanges` (`planWholeWeek.ts:33`), `batchMealsBrokenBy` (`planBatches.ts:113`). Ayudante `choiceIdFor(meal, optionId)` en `planResolve.ts`.
7. **«Copiar semana» no copia turnos**: si en la semana de origen la comida no tenía elección (`src.isDefault`), en la de destino se deja el turno (si allí había una elección, se manda `null` para volver al turno); solo se copian las elecciones hechas a mano. Si no, copiar una semana de turnos fijaría a mano 7 días con el desfase de la semana anterior.
8. **La compra no tiene código nuevo para la media**: `computeNeeds` recorre cada día con `buildDayView` → `plannedOption`, así que con el turno pide exactamente lo de cada día (7 y 7 en 14 días). Se añade un test que lo demuestra.
9. **Lo que se apunta solo (32) sigue el turno sin tocarlo**: `mealDefaults.ts` sale de `DayView`, que sale de `plannedOption`. Cambiar en «Hoy» llama a `savePlan`/`setPersonChoices`, que ya hacen `markPlanChanged()` → `MealNeedsSync` resube `meal_defaults` y `meal_needs` a los 2 s.
10. **Cambiar en el día (C)**: en «Mi día» de una casa de dos o más, cambia **solo la de quien mira** (`set_person_choices`; si elige la de la casa, `null`); en «Casa» o en una casa de una persona, cambia **la de la casa** (`save_plan`; si elige la del turno, `null`; si la comida está en una tanda cuyo plato no lleva la nueva, la saca de la tanda como hace «Plan»). Lógica pura en `src/lib/mealSwitch.ts`.
11. **Lo añadido a mano en la compra (D) — VER «Dudas de producto resueltas» punto 2: se arrastra hasta comprarlo o quitarlo; lo que sigue describe la versión por semana y hay que ajustarlo** — originalmente por semana de compra: `shopping_extras.list_week` = el lunes de la lista en que se añadió (`range.mondays[0]`), y la lista cuenta los de sus semanas (`list_week ∈ mondays`, igual que las compras). Entra en el grupo principal, sin margen (no escala con el objetivo), con la nota «Añadido a mano». No pasa por `meal_needs` ni por los avisos. Un alimento «hay / no hay» añadido a mano sale en la lista aunque «haya» (se fuerza la fila).
12. **`shopping_extras` sin FK directa a `households`** (como `plan_away`): la FK compuesta a `foods (household_id, id)` con `on delete cascade` garantiza la casa y el borrado; con una FK directa a `households`, PostgREST la vería como tabla puente entre `households` y `foods` (PGRST201 en cualquier embed). Escritura directa con RLS (dato compartido de la casa → `is_household_member`), sin RPC: no hay nada que bloquear ni validar fuera de la fila. Solo `select`, `insert` y `delete` (sin `update`).

---

## UX Design (lectura P0: `DESIGN.md` §«Patrones aprobados (04-12-2026)», §«Prohibido», §Components «Buttons», «Segmentado», «Comida»; `PRODUCT.md` §«Voz»)

### Antes
```
Plan · Desayuno (martes)         Hoy · Desayuno 8:00              Compra · [+]
◉ Avena con plátano              Avena con plátano                ┌ Añadir a la lista ──────┐
○ Tostadas con huevo             [ He comido esto ]               │ Productos de Mercadona  │
(todos los días la primera)      (sin forma de cambiarla)         │ [buscar…]               │
                                                                  └─────────────────────────┘
```
### Después
```
Plan · Desayuno (martes)            Hoy · Desayuno 8:00               Compra · [+]
○ Avena con plátano                 Tostadas con huevo                ┌ Añadir a la lista ──────────┐
◉ Tostadas con huevo                ⇄ Cambiar desayuno                │ [ Comida | De casa ]        │
⇄ Por turno: hoy toca esta.         ┌─────────────────────────────┐   │ Alimento [Naranja       ▾]  │
  Si eliges otra, cambia solo       │ ✓ Tostadas con huevo        │   │ Cantidad [ 1 ] [kg|ud|A ojo]│
  este día.                         │   Avena con plátano         │   │ [ Añadir a la lista ]       │
(elegida a mano:)                   └─────────────────────────────┘   │ «Naranja · 1 kg» está en la │
Elegida para este día.              [ He comido esto ]                │ lista.            [Hecho]   │
⇄ Volver al turno                                                     └─────────────────────────────┘
Elige tus opciones · Desayuno                                         Fila: Naranja 1 kg
«Las que marques se turnan: un día cada una, en este orden.»         «Añadido a mano»        [✕]
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Elige tus opciones · Desayuno / Media mañana / Merienda | Casillas | Igual + Label `ink-muted` bajo el título: «Las que marques se turnan: un día cada una, en este orden.» | Solo en comidas ligeras con ≥ 2 opciones |
| Plan · comida ligera con turno, sin elección | Radio en la primera | Radio en la del turno + nota Label con icono `Repeat2` (14 px, `ink-muted`): «Por turno: hoy toca esta. Si eliges otra, cambia solo este día.» | `rotates(slot) && meal.isDefault` |
| Plan · comida ligera con turno, elegida a mano | — | Nota «Elegida para este día.» + botón ghost albahaca «Volver al turno» (`Repeat2`, ≥ 44 px) | Llama a `onChoose(meal, meal.defaultOption)` → manda `null` |
| Hoy · tarjeta sin confirmar de comida con turno | Solo el plato | Bajo el título, botón ghost albahaca «Cambiar desayuno» (`ArrowLeftRight` 20 px, ≥ 44 px, `aria-expanded`/`aria-controls`). Desplegado: lista de **píldoras apiladas** a todo el ancho (una por habitual, ≥ 44 px de zona táctil, `aria-pressed`; la de hoy en albahaca con tic, como las píldoras de estado de «Confirmar comida»). Un toque guarda, pliega y devuelve el foco al botón | No es `<select>` (§Prohibido: 2–5 opciones = píldoras). Nombres largos: la píldora parte línea, nunca corta («Cam…») |
| Hoy · en «Mi día» de una casa de dos | — | Cambia solo lo tuyo; texto de ayuda Label bajo las píldoras: «Solo para ti. Para los dos, cámbialo en «Casa».» | En «Casa» o con una persona, sin texto |
| Compra · «+» | Buscador de Mercadona (productos de casa) | `Segmented` «Comida · De casa» (`aria-label` «Qué añades»), abre en «Comida»: buscador de alimentos del catálogo, campo de cantidad + `Segmented` de unidad (la de compra si la hay, «g», la de ración y «A ojo»), «Añadir a la lista» | «De casa» = `AddHouseholdItem` de hoy, sin cambios |
| Compra · fila añadida a mano | — | Nota «Añadido a mano» bajo el nombre; ✕ de 44 px «Quitar lo añadido de {nombre}» mientras no está comprada | Si la fila también la pide el plan, el ✕ quita solo lo añadido |

Todo a 360/390 px sin desbordar, claro y oscuro, zonas táctiles ≥ 44 px, `tabular-nums` en cantidades, colores solo por tokens.

---

## Mandatory Reading
| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `.claude/rules/consumo-y-plan.md` | 34, 36, 38, 48 | Marcas de la 21 (`dietOptions.ts`, un solo camino de resolución), opciones propias, opción por persona, lo que se apunta solo |
| P0 | `.claude/rules/stock-y-compra.md` | 24, 29 | Alcance de la lista, productos de casa y `AddHouseholdItem` |
| P0 | `src/lib/planResolve.ts` | 1–129 | `PlannedMeal`, `resolveWeek` (línea 107: `slot.options[0]`) |
| P0 | `src/lib/dayMenu.ts` | 1–80 | `PickOption`, `firstOption`, `plannedOption`, `personMenu`, `buildDayMenu` |
| P0 | `src/lib/dietOptions.ts` | 1–92 | `LIGHT_MEALS`, `resolveSlot` (`options` = marcadas) |
| P0 | `src/lib/dietChoices.ts` | 40–130 | `slotMarks`, `lightSlots`, `isUnchosen` |
| P0 | `src/pages/plan/PlanMealCard.tsx` | 1–192 | `OptionChoice`, `WholeWeekButton` |
| P0 | `src/pages/plan/PlanPage.tsx` | 195–235 | `handleChoose` |
| P0 | `src/pages/today/MealCard.tsx` | 196–360 | Props, `shown`, `mixed`, `stamped`, `resolvedAway`, título |
| P1 | `src/lib/planWholeWeek.ts`, `src/lib/planCopy.ts`, `src/lib/planBatches.ts` | todo / todo / 95–120 | Lo que compara con `options[0]` |
| P1 | `src/lib/plan.ts` | 130–148, 255–275 | `savePlan`, `setPersonChoices` (ya hacen `markPlanChanged`) |
| P1 | `src/lib/shoppingNeeds.ts` | 1–172 | `NeedNote`, `FoodNeed`, `Accumulator`, `computeNeeds` |
| P1 | `src/lib/shoppingList.ts` | 28–200 | `ShoppingRow`, `rowFor`, `presenceRow`, `householdRow` |
| P1 | `src/lib/shoppingWeek.ts` | 1–90 | `loadShoppingStatic`, `loadShoppingStock` |
| P1 | `src/pages/shopping/ShoppingPage.tsx` | 215–250, 540–660 | `needs`, `list`, `removeHousehold`, `AddHouseholdItem` |
| P1 | `src/pages/shopping/AddHouseholdItem.tsx`, `ShoppingRow.tsx` | todo / 40–50, 260–280 | Patrón del «+», `NOTE_TEXT`, ✕ |
| P1 | `supabase/migrations/20261102170000_meal_plan.sql`, `20261128120000_plan_away_rules.sql` | 1–80 / 1–75 | Plantilla de tabla sin FK directa a `households`, RLS y grants |
| P2 | `src/pages/today/OtherMealCard.tsx` | buscador | `SearchSelect` de alimentos a imitar |
| P2 | `src/components/Segmented.tsx`, `src/lib/fractions.ts` | todo | Segmentado y `parseAmount` |
| P2 | `supabase/tests/household_items.test.sql` | 1–50 | Ayudantes pgTAP |
| P2 | `src/lib/planTestKit.ts`, `src/lib/planResolve.test.ts`, `src/lib/dayMenu.test.ts` | todo | Fixtures de dietas y plan |

## External Documentation
No hace falta: todo son patrones ya usados en el repo.

---

## Patterns to Mirror

### LOGICA_PURA (comentario de una línea, sin efectos)
```ts
// SOURCE: src/lib/planResolve.ts:58-67
// Manda el bloque de ese día de la rotación; si no hay, el de «todos los días».
export function slotFor(diet: Diet, date: string, meal: MealType): DietSlot | null {
  const week = rotationWeekOn(diet, date)
  ...
}
```

### CLIENT_SAVE (resultado tipado, `markPlanChanged` dentro)
```ts
// SOURCE: src/lib/plan.ts:137-147
export async function savePlan(householdId: string, changes: ChoiceChange[], dropped: BatchMeal[]): Promise<Result<null>> {
  const { error } = await supabase.rpc('save_plan', { ... })
  if (error) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data: null, error: null }
}
```

### SQL_TABLA_CASA (sin FK directa a households, RLS por miembro, grants de columna)
```sql
-- SOURCE: supabase/migrations/20261128120000_plan_away_rules.sql:13-73
create table public.plan_away_rules ( id uuid primary key default gen_random_uuid(), household_id uuid not null, ...
  constraint plan_away_rules_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade, ...);
alter table public.plan_away_rules enable row level security;
create policy "..." on public.plan_away_rules for select to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.plan_away_rules from anon, authenticated;
grant select, delete on public.plan_away_rules to authenticated;
grant insert (household_id, user_id, meal, weekdays, starts_on, ends_on) on public.plan_away_rules to authenticated;
```

### UI_MAS (tarjeta del «+» que se queda abierta)
`src/pages/shopping/AddHouseholdItem.tsx`: `Card` con `CardTitle`, foco al primer `input` al abrir, `aria-busy`, mensaje `aria-live="polite"` ««X» está en la lista.», error `role="alert"`, botón «Hecho».

### TEST_PGTAP
`supabase/tests/household_items.test.sql:1-30`: `pg_temp.login`, `pg_temp.hid`, tres usuarios (admin, pareja, intruso), `create_household` / `join_household`.

### TEST_LOGICA
`src/lib/planResolve.test.ts` con `planTestKit.ts` (dietas y opciones de prueba); tablas de casos con `it.each` donde haya varias fechas.

---

## Reparto
| Parte | Tarea | Quién | Ficheros que puede escribir | Hecho cuando |
|---|---|---|---|---|
| A | A1 `planRotation.ts` (puro) + tests | Codex | `src/lib/planRotation.ts`, `src/lib/planRotation.test.ts` | Tabla de A1 en verde; nada más tocado |
| A | A2 `mealSwitch.ts` (puro) + tests | Codex | `src/lib/mealSwitch.ts`, `src/lib/mealSwitch.test.ts` | Tabla de A2 en verde |
| A | A3–A8 Resolución, Plan, «Elige tus opciones», «Hoy», revisión de lo de Codex | Sonnet | El resto de A | Validación de A |
| B | B1 Migración `shopping_extras` + pgTAP + `db:types` | Sonnet | `supabase/migrations/20261213130000_shopping_extras.sql`, `supabase/tests/shopping_extras.test.sql`, `src/types/database.ts` | `npm run db:reset && npm run db:test` verde |
| B | B2 `shoppingExtras.ts` (puro: `withExtras`, `extraGrams`, `amountUnits`) + `presenceRow` forzada, con tests | Codex | `src/lib/shoppingExtras.ts` (+test), `src/lib/shoppingList.ts` (solo `presenceRow`) y `src/lib/shoppingList.test.ts` | Tablas de B2 en verde |
| B | B3–B6 Datos, «+», fila, revisión | Sonnet | El resto de B | Validación de B |

Codex: `codex exec --sandbox workspace-write --skip-git-repo-check "<tarea>"`, con la firma y la tabla de casos de este plan como contrato; después `git diff` y `npm test` antes de seguir. Si falla o no tiene cuota, lo hace Sonnet y se anota. **Migraciones, SQL, pgTAP, commits, push y producción: nunca Codex.** Un solo escritor por fichero: mientras Codex hace A1/A2, Sonnet no toca esos ficheros (puede ir adelantando A5 en `LightMealChoices`).

---

# PARTE A — Turno de habituales y «Cambiar desayuno» (sin migración)
**PR**: `feat(plan): rotate breakfasts and snacks among the marked options (phase 33, part A)`

## Files to Change (Parte A)
| File | Action | Why |
|---|---|---|
| `src/lib/planRotation.ts` (+test) | CREATE | `rotates`, `rotationOption` |
| `src/lib/mealSwitch.ts` (+test) | CREATE | Qué guarda «Cambiar desayuno» |
| `src/lib/planResolve.ts` (+test) | UPDATE | `defaultOption`, `choiceIdFor`, turno en `resolveWeek` |
| `src/lib/dayMenu.ts` (+test) | UPDATE | `PickOption` con dieta; `plannedOption` con turno |
| `src/lib/planWholeWeek.ts` (+test) | UPDATE | `null` si coincide con el turno de ese día |
| `src/lib/planCopy.ts` (+test) | UPDATE | No copia turnos |
| `src/lib/planBatches.ts` (+test) | UPDATE | `null` → `meal.defaultOption` |
| `src/lib/shoppingNeeds.test.ts` | UPDATE | 14 días con dos habituales → 7 y 7 |
| `src/pages/plan/PlanPage.tsx` | UPDATE | `handleChoose` con `choiceIdFor` |
| `src/pages/plan/PlanMealCard.tsx` | UPDATE | Nota del turno y «Volver al turno» |
| `src/pages/diets/choices/LightMealChoices.tsx` | UPDATE | Texto del turno |
| `src/pages/today/MealSwitch.tsx` (+test) | CREATE | Botón y píldoras de «Cambiar desayuno» |
| `src/pages/today/MealCard.tsx` | UPDATE | Pinta `MealSwitch` bajo el título; prop `rotation` |
| `src/pages/TodayPage.tsx` | UPDATE | Pasa `rotation` (una prop) |
| `e2e/plan.spec.ts` o `e2e/today.spec.ts` | UPDATE | Un caso del turno y de «Cambiar desayuno» |
| `.claude/rules/consumo-y-plan.md` | UPDATE | Viñeta de la fase (en el cierre) |

### Task A1: `src/lib/planRotation.ts` (Codex)
```ts
import { daysBetween } from '@/lib/dates'
import { LIGHT_MEALS } from '@/lib/dietOptions'
import type { DietOption, DietSlot } from '@/lib/diets'

// Si las marcadas de este bloque se turnan: desayuno, media mañana o merienda, no libre y con ≥ 2 marcadas.
export function rotates(slot: Pick<DietSlot, 'meal' | 'isFree' | 'options'>): boolean

// Lo que se come ese día sin elección guardada: en un bloque que rota, la marcada nº (días desde el inicio de la dieta
// mod nº de marcadas), en el orden de `slot.options`; en el resto, la primera. null si es libre o no hay opciones.
export function rotationOption(slot: Pick<DietSlot, 'meal' | 'isFree' | 'options'>, startsOn: string, date: string): DietOption | null
```
- Índice siempre ≥ 0 (`((d % n) + n) % n`), aunque `date < startsOn` (no debería pasar; que no rompa).
- Comprobar que `src/lib/dietOptions.ts` no importa nada que cree un ciclo con `planRotation.ts` (si lo hubiera, mover `LIGHT_MEALS` a `dietLabels.ts` y reexportarla desde `dietOptions.ts`).

Tabla de tests (`startsOn = '2026-12-07'`, lunes; opciones A, B, C en ese orden):
| Caso | Esperado |
|---|---|
| desayuno [A, B], 07-12 / 08-12 / 09-12 | A / B / A |
| desayuno [A, B], 13-12 (domingo, día 6) / 14-12 (día 7) | A / B |
| desayuno [A, B], 14 días desde 07-12 | 7 A y 7 B |
| merienda [A, B, C], días 0–3 | A, B, C, A |
| media mañana [A, B], 08-12 | B |
| desayuno [A] (una marcada) | A todos los días; `rotates` false |
| almuerzo [A, B] (varias marcadas = sin elegir) | A todos los días; `rotates` false |
| desayuno libre (`isFree`) | null; `rotates` false |
| desayuno sin opciones | null |
| fecha anterior al inicio (06-12) | una de las marcadas (sin lanzar) |

### Task A2: `src/lib/mealSwitch.ts` (Codex)
```ts
import type { MealType } from '@/lib/dietLabels'
import type { DietOption } from '@/lib/diets'
import type { ChoiceChange } from '@/lib/planBatches'
import type { PersonChoiceChange } from '@/lib/plan'
import type { BatchMeal, CookingBatch } from '@/lib/planResolve'

export type MealSwitchInput = {
  date: string
  meal: MealType
  picked: DietOption
  // La de la casa ese día (elegida o del turno) y la del turno (sin elección).
  houseOption: DietOption
  defaultOption: DietOption | null
  // true en «Mi día» de una casa de dos o más: cambia solo lo de `userId`.
  perPerson: boolean
  userId: string
  batches: CookingBatch[]
}
export type MealSwitch =
  | { kind: 'house'; change: ChoiceChange; dropped: BatchMeal[] }
  | { kind: 'person'; change: PersonChoiceChange }

// Qué guarda «Cambiar desayuno»: la elección de la casa (null si vuelve al turno; sale de la tanda si la nueva no lleva
// su plato) o la de la persona (null si vuelve a la de la casa).
export function mealSwitch(input: MealSwitchInput): MealSwitch
```
Si `plan.ts` importa algo de React o de Supabase que no deba entrar en un módulo puro, definir el tipo `PersonChoiceChange` por estructura (`{ date; meal; userId; optionId: string | null }`) en lugar de importarlo.

Tabla de tests:
| Caso | Esperado |
|---|---|
| casa, elige B, turno A | `{ kind: 'house', change: { optionId: B }, dropped: [] }` |
| casa, elige A = turno | `optionId: null` |
| casa, comida en una tanda del plato P, B no lleva P | `dropped: [{ date, meal }]` |
| casa, comida en una tanda del plato P, B lleva P | `dropped: []` |
| tanda de otro día o de otra comida | `dropped: []` |
| persona, elige B, casa A | `{ kind: 'person', change: { userId, optionId: B } }` |
| persona, elige A = la de la casa | `optionId: null` |
| persona, la de la casa es elegida a mano (C) y elige el turno A | `optionId: A` (no es la de la casa) |

### Task A3: resolución con turno (Sonnet)
- `planResolve.ts`:
  - `PlannedMeal` gana `defaultOption: DietOption | null // lo que se come sin elección guardada: la del turno (33) o la primera`.
  - En `resolveWeek`: `const defaultOption = slot.isFree ? null : rotationOption(slot, diet.startsOn, date)`; `option = slot.isFree ? null : (saved ?? defaultOption)`. `isDefault: !saved` no cambia. `personOptions` compara con `option` como hoy.
  - `export const choiceIdFor = (meal: Pick<PlannedMeal, 'defaultOption'>, optionId: string): string | null => (optionId === meal.defaultOption?.id ? null : optionId)` con comentario «la del turno no se guarda: se guarda la ausencia de elección».
  - El comentario de `isDefault` dice «sin elección guardada (lo del turno)».
- `dayMenu.ts`:
  - `export type PickOption = (slot: DietSlot, diet: DietSummary) => DietOption | null`; `firstOption` ignora la dieta.
  - `plannedOption(choices, date)` devuelve `(slot, diet) => slot.options.find(… choice …) ?? rotationOption(slot, diet.startsOn, date)`; comentario: «sin elección, o si ya no es de este bloque, la del turno».
  - `buildDayMenu`: `pickOption(slot, summary)`.
  - Los llamadores (`dayView.ts:132`, `mealNeeds.ts:76`, `pendingMeals.ts:104`) no cambian.
- `planWholeWeek.ts:33`: `optionId: choiceIdFor(planned, match.id)`; comentario «null si es la del turno de ese día».
- `planBatches.ts:113`: `change.optionId === null ? meal.defaultOption : …`.
- `planCopy.ts`: si `src.isDefault`, solo se manda `{ optionId: null }` cuando `!dst.isDefault`; si no, nada. Con `src` elegida: `choiceIdFor(dst, src.option.id)`. Comentario de la función: «Copia las elecciones hechas a mano; donde el origen iba por turno, el destino sigue su propio turno».
- `PlanPage.tsx:219`: `optionId: choiceIdFor(meal, option.id)`.
- `PlannedMeal` se construye también en fixtures de tests (`planTestKit.ts` y tests que lo montan a mano): añadir `defaultOption`.

Tests:
- `planResolve.test.ts`: dieta con desayuno [A, B] desde el lunes → lunes A, martes B, miércoles A, `isDefault` true y `defaultOption` igual a `option`; con `plan_choices` del martes = A → martes A, `isDefault` false, `defaultOption` B; almuerzo con [A, B] marcadas → A todos los días; `personOptions` del martes con A cuando la de la casa es B → `{ ana: A }`; con B (igual que la de la casa) → vacío.
- `dayMenu.test.ts`: `plannedOption` igual que arriba con `buildDayMenu`; `personMenu` sobre un día de turno.
- `planWholeWeek.test.ts`: «Para toda la semana» con A en una semana de turno A/B → cambios solo en los días B con `optionId: A`; los días A no salen (ya la tienen); con B elegida a mano un día A, ese día sale con `null`.
- `planCopy.test.ts`: los cuatro casos de la decisión 7.
- `planBatches.test.ts`: `batchMealsBrokenBy` con `optionId: null` usa la del turno (tanda en un desayuno de turno B cuyo plato no lleva B → rota).
- `shoppingNeeds.test.ts`: con los ayudantes que ya tenga el fichero para montar `DayView`, 14 días con desayuno [A (100 g de avena), B (120 g de huevo)] y una persona → avena 700 g, huevo 840 g. Si montar 14 `DayView` es demasiado, el mismo caso en `dayMenu.test.ts` contando opciones de `buildDayMenu` en 14 fechas (7 y 7).
- Revisar los tests existentes que monten un desayuno con ≥ 2 opciones en una fecha distinta del inicio: ahora les toca la segunda. Ajustar la expectativa (no el código) y decirlo en el PR.

### Task A4: «Plan» (Sonnet)
- `PlanMealCard.tsx`, en `OptionChoice` (solo si `rotates(meal.slot)`), debajo del `fieldset`:
  - `meal.isDefault`: `<p className="flex items-start gap-2 text-label font-normal text-muted-foreground">` con `Repeat2` (`mt-px size-3.5 shrink-0`, `strokeWidth={1.9}`, `aria-hidden`) y «Por turno: hoy toca esta. Si eliges otra, cambia solo este día.» (mismo patrón que `RuleNotes`).
  - Elegida a mano y `meal.defaultOption` distinta de `meal.option`: «Elegida para este día.» y botón `variant="ghost"` como `WholeWeekButton` («-ml-0.5 gap-2.5 self-start px-0.5 text-primary»), icono `Repeat2` 20 px, texto «Volver al turno», `aria-label` «Volver al turno: «{defaultOption.name}»», `onClick={() => !busy && onChoose(meal, meal.defaultOption)}`.
- «Hoy toca» se dice igual en días pasados y futuros (es el día de la tarjeta).
- `PlanPage.test.tsx`: la nota sale en un desayuno de turno; «Volver al turno» manda `save_plan` con `option_id: null`.

### Task A5: «Elige tus opciones» (Sonnet)
`LightMealChoices.tsx`: bajo el `h2`, si algún bloque de la sección tiene ≥ 2 opciones (siempre, por `lightSlots`), `<p className="text-label text-muted-foreground">Las que marques se turnan: un día cada una, en este orden.</p>`. Test en el de la página de opciones (o uno nuevo `LightMealChoices.test.tsx`): el texto sale en desayuno y no en almuerzo.

### Task A6: «Cambiar desayuno» en «Hoy» (Sonnet)
- `src/pages/today/MealSwitch.tsx`:
```tsx
type MealSwitchProps = {
  entry: MenuEntry           // la de la casa
  shown: DietOption          // lo que se ve en la tarjeta (en «Mi día», lo de quien mira)
  date: string
  householdId: string
  userId: string
  perPerson: boolean
  batches: CookingBatch[]
  onChanged: () => void      // recarga del día
}
```
  - Botón ghost albahaca con `ArrowLeftRight` y «Cambiar {comida en minúscula}» («Cambiar desayuno», «Cambiar merienda», «Cambiar media mañana»), `aria-expanded`, `aria-controls`. El mismo elemento plegado y desplegado (no pierde el foco).
  - Desplegado: `role="group"` con `aria-label` «{Comida} de hoy»; una píldora por `entry.slot.options`, a todo el ancho, `aria-pressed` = es `shown`; la elegida con `bg-primary text-primary-foreground` y `Check`; las demás `bg-secondary`. Reutilizar el componente de píldoras de «Confirmar comida» si existe (`Pills` en `src/pages/today/` o `src/components/`); si su API no admite apilar, píldoras propias con las mismas clases.
  - Tocar la elegida pliega sin guardar. Tocar otra: `mealSwitch(...)` → `savePlan(householdId, [change], dropped)` o `setPersonChoices(householdId, [change])`; mientras, `aria-busy` y se ignoran toques; al acabar bien, pliega, foco al botón y `onChanged()`; con error, `role="alert"` debajo y queda abierta.
  - En `perPerson`, Label bajo las píldoras: «Solo para ti. Para los dos, cámbialo en «Casa».»
- `MealCard.tsx`: nueva prop opcional `rotation?: { batches: CookingBatch[]; perPerson: boolean; userId: string }`. Pinta `<MealSwitch>` justo bajo el `h2` (dentro de `{!stamped && …}`) solo si: `rotation`, `rotates(entry.slot)`, `!entry.isFree`, `!mixed`, `!resolvedAway` y nadie de los que se ven tiene registro real (`confirmation?.logs.some((log) => isShown(log.userId) && !log.auto)` es false). `shown` = `shown.option` de la tarjeta. `onChanged = onUndone` (en `TodayPage` es `day.reload`; si se renombra, que sea en un commit aparte).
- `TodayPage.tsx`: `rotation={userId ? { batches: day.batches, perPerson: mine && day.people.length > 1, userId } : undefined}` (comprobar el nombre del campo de todas las personas en `DayView`; `people` en `dayView.ts:29`). **Es la única línea de `TodayPage` que toca la 33.**
- `MealSwitch.test.tsx`: plegado/desplegado con `aria-expanded`; en «Casa» elegir B llama a `save_plan` con B y, con la del turno, con `null`; en «Mi día» llama a `set_person_choices`; error visible y la lista sigue abierta; no sale en una comida confirmada (test en `MealCard` si hay test de la tarjeta; si no, en el de `TodayPage`).

### Task A7: E2E (Sonnet)
En `e2e/today.spec.ts` (o `plan.spec.ts`), con el seed (desayuno «Avena con plátano» y «Tostadas con huevo», ambas marcadas; la dieta empieza el lunes de esta semana):
- «Hoy» enseña la del turno de hoy (calcular en el test con la misma regla: días desde el lunes, par → Avena, impar → Tostadas).
- «Cambiar desayuno» → la otra → la tarjeta enseña la otra; volver a la primera deja el turno (recargar y seguir viéndola).
- «Plan» de esta semana: el martes enseña «Tostadas con huevo» con la nota «Por turno».
- Repasar que los E2E existentes no asumen la avena todos los días (hoy ninguno la nombra; `grep` antes de cerrar).

### Task A8: revisión de lo de Codex e integración (Sonnet)
`git diff` de A1 y A2; que los comentarios estén en español y con el estilo del repo; `npm test`.

### Validación de la parte A
`npm run typecheck && npm run lint && npm test && npm run test:coverage && npm run build`. E2E: `npx playwright test e2e/today.spec.ts e2e/plan.spec.ts e2e/shopping.spec.ts e2e/pending.spec.ts`. Preview a 390 px en claro y oscuro de «Hoy» (desayuno con «Cambiar desayuno» desplegado, en «Mi día» y en «Casa»), de «Plan» (nota del turno y «Volver al turno») y de «Elige tus opciones». `/impeccable critique` de la tarjeta de «Hoy» con el selector abierto: aplicar P0 y P1.

### Cierre de la parte A
- `.claude/rules/consumo-y-plan.md`: viñeta «Desayunos y meriendas en rotación (fase 33, parte A; sin migración)»: `rotates`/`rotationOption` (`planRotation.ts`) son el **único** cálculo del turno (comidas ligeras con ≥ 2 marcadas; índice = días desde `startsOn` mod n; no depende de las elecciones); `resolveWeek` y `plannedOption` lo usan; `PlannedMeal.defaultOption` y `choiceIdFor` (lo del turno se guarda como `null`); «Copiar semana» no copia turnos; la compra, `meal_needs` y `meal_defaults` lo heredan; «Cambiar desayuno» (`MealSwitch`, `mealSwitch.ts`): «Mi día» → `set_person_choices`, «Casa» → `save_plan`.
- PRD: la fila sigue `in-progress`.

---

# PARTE B — «+» de comida en la compra (migración `shopping_extras`)
**PR**: `feat(shopping): add foods to the list by hand (phase 33, part B)`

Rama `feat/fase33-b-mas-comida`, cortada de `master` (antes o después de fusionar A: no comparten ficheros).

## Files to Change (Parte B)
| File | Action | Why |
|---|---|---|
| `supabase/migrations/20261213130000_shopping_extras.sql` | CREATE | Tabla, RLS y grants |
| `supabase/tests/shopping_extras.test.sql` | CREATE | pgTAP |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/shoppingExtras.ts` (+test) | CREATE | `withExtras`, `extraGrams`, `amountUnits` (puros) |
| `src/lib/shoppingExtrasData.ts` | CREATE | `fetchShoppingExtras`, `addShoppingExtra`, `removeShoppingExtras` |
| `src/lib/shoppingNeeds.ts` | UPDATE | `NeedNote` gana `'extra'` |
| `src/lib/shoppingList.ts` (+test) | UPDATE | `presenceRow` con `'extra'` sale aunque «haya» |
| `src/lib/shoppingWeek.ts` (+test) | UPDATE | `ShoppingStock.extras` |
| `src/pages/shopping/AddToList.tsx` | CREATE | `Segmented` «Comida · De casa» |
| `src/pages/shopping/AddFoodToList.tsx` (+test) | CREATE | Buscador de alimentos + cantidad |
| `src/pages/shopping/ShoppingPage.tsx` (+test) | UPDATE | `withExtras`, `AddToList`, quitar lo añadido |
| `src/pages/shopping/StoreShoppingPage.tsx` | UPDATE | `withExtras` |
| `src/pages/shopping/ShoppingRow.tsx` | UPDATE | `NOTE_TEXT.extra`, ✕ en filas añadidas |
| `supabase/seed.sql` | UPDATE | Una naranja añadida a mano en la semana del seed |
| `e2e/shopping.spec.ts` | UPDATE | Añadir y quitar un alimento |

### Task B1: migración `supabase/migrations/20261213130000_shopping_extras.sql` (Sonnet)
Si al implementar ya existe otra migración con fecha igual o posterior (29 y 36 van en paralelo), subir la fecha a la siguiente libre (`20261213130000`…) y cambiarla en este plan y en «Despliegue». El nombre en producción no lleva fecha.
```sql
-- Fase 33D: lo que se añade a mano a la lista de la compra (un alimento del catálogo, con cantidad o «a ojo»), sin
-- pasar por la dieta. Vale para la semana de compra en que se añadió (list_week, el lunes de la lista, como las
-- compras); la app lo suma a lo que pide el plan (src/lib/shoppingExtras.ts) y no entra en meal_needs.
--
-- Sin FK directa a households, como plan_away (20261102170000_meal_plan.sql): con ella PostgREST vería esta tabla como
-- puente entre households y foods y los embeds darían PGRST201. La casa queda garantizada por la FK compuesta a foods,
-- y el borrado de la casa (o del alimento) llega en cascada por ahí.
--
-- Permisos: dato compartido de la casa → lo escribe cualquier miembro. Los productos de casa (is_household) tienen su
-- propio camino (add_household_item) y no se admiten aquí.

create table public.shopping_extras (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  food_id uuid not null,
  list_week date not null,
  grams numeric(9, 2), -- null = «a ojo»
  created_at timestamptz not null default now(),
  constraint shopping_extras_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id) on delete cascade,
  constraint shopping_extras_list_week_check check (extract(isodow from list_week) = 1),
  constraint shopping_extras_grams_check check (grams is null or (grams > 0 and grams <= 100000))
);
create index shopping_extras_food_idx on public.shopping_extras (household_id, food_id);
create index shopping_extras_week_idx on public.shopping_extras (household_id, list_week);

alter table public.shopping_extras enable row level security;

create policy "Miembros ven lo añadido a la lista" on public.shopping_extras
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros añaden comida a la lista" on public.shopping_extras
  for insert to authenticated
  with check (
    (select private.is_household_member(household_id))
    and not exists (
      select 1 from public.foods f
      where f.household_id = shopping_extras.household_id and f.id = shopping_extras.food_id and f.is_household
    )
  );
create policy "Miembros quitan lo añadido a la lista" on public.shopping_extras
  for delete to authenticated using ((select private.is_household_member(household_id)));

revoke all on public.shopping_extras from anon, authenticated;
grant select, delete on public.shopping_extras to authenticated;
grant insert (household_id, food_id, list_week, grams) on public.shopping_extras to authenticated;
```
`supabase/tests/shopping_extras.test.sql` (ayudantes de `household_items.test.sql`; alimentos creados en la prueba: uno normal, uno `is_household = true` con `stock_mode = 'presence'`, uno de la casa del intruso):
1. un miembro (admin) añade 500 g para un lunes → `lives_ok`;
2. la pareja lo ve (count 1);
3. «a ojo» (`grams` null) → `lives_ok`;
4. el intruso no ve ninguno (count 0);
5. el intruso no puede añadir en la casa A → `42501`;
6. `grams = 0` → `23514`;
7. `list_week` en martes → `23514`;
8. un producto de casa (`is_household`) → `42501`;
9. un alimento de otra casa con el `household_id` propio → `23503` (FK compuesta);
10. `update` no está permitido → `42501`;
11. la pareja borra uno → `lives_ok` y quedan los demás;
12. borrar el alimento borra lo añadido (count 0);
13. `anon` no lee → `42501`.

Después: `npm run db:reset && npm run db:test` y `npm run db:types`.

### Task B2: `src/lib/shoppingExtras.ts` y `presenceRow` (Codex)
```ts
import type { Food } from '@/lib/foods'
import type { NeedsResult } from '@/lib/shoppingNeeds'

export type ShoppingExtra = { id: string; foodId: string; listWeek: string; grams: number | null }
// Unidad del campo de cantidad: gramos, una unidad del alimento (grams por unidad) o «a ojo».
export type AmountUnit = { key: string; label: string; grams: number | null }

// Suma lo añadido a mano a lo que pide el plan, en su semana de compra: sin margen (no escala), con la nota 'extra' y,
// si va «a ojo», como «a gusto». Solo cuenta lo de `mondays`. No modifica la entrada.
export function withExtras(result: NeedsResult, extras: ShoppingExtra[], mondays: string[]): NeedsResult

// Las unidades del campo: la de compra del alimento (si la tiene) primero, porque es la propuesta; luego «g», la de
// ración (si la tiene y no repite nombre) y «A ojo» al final.
export function amountUnits(food: Food): AmountUnit[]

// Gramos a guardar: null con «a ojo»; si no, cantidad × gramos de la unidad (redondeado a 2 decimales). 'invalid' si
// falta la cantidad, no es > 0 o pasa de 100 000 g (la pantalla lo trata como error).
export function extraGrams(amount: number | null, unit: AmountUnit): number | null | 'invalid'
```
- `withExtras`: para cada extra con `listWeek ∈ mondays`, en `needs` y en `byWeek.get(listWeek)` (creándola si no existe): `grams += extra.grams ?? 0` (no toca `scalableGrams`), `toTaste = toTaste || extra.grams === null`, `notes` con `'extra'` una vez, `firstDate = earliest(firstDate, listWeek)`, `uses` sin cambios. Copia los `Map` y los `FoodNeed` que toca.
- `shoppingNeeds.ts`: `export type NeedNote = 'batch' | 'shake' | 'extra'`.
- `shoppingList.ts` `presenceRow`: `if (presence?.inStock && !fromList && !need.notes.includes('extra'))` → cubierto; si no, la fila de siempre. Comentario: «lo añadido a mano sale aunque haya».

Tabla de tests (`shoppingExtras.test.ts` y `shoppingList.test.ts`):
| Caso | Esperado |
|---|---|
| plan pide 300 g de naranja; extra 1000 g en `mondays[0]` | `grams` 1300, `scalableGrams` igual que antes, `notes` incluye `'extra'` |
| solo el extra (el plan no lo pide) | necesidad nueva de 1000 g, `uses` vacío, `firstDate` = lunes |
| dos extras del mismo alimento (500 + «a ojo») | 500 g y `toTaste` true, `'extra'` una vez |
| extra de una semana fuera de `mondays` | sin cambios |
| `byWeek` | el extra va a la semana de su `listWeek` |
| la entrada no cambia | `result.needs` original intacto |
| `buildShoppingList` con extra de 1000 g, stock 0, margen 5 % | fila de 1000 g (sin margen sobre el extra) |
| alimento «hay / no hay» en «hay» con `'extra'` | fila pendiente; sin `'extra'`, cubierto |
| `amountUnits` con unidad de compra «brik» (1000 g) y de ración «vaso» (200 g) | `[brik, g, vaso, A ojo]` con la de compra primero |
| `amountUnits` sin unidades | `[g, A ojo]` |
| `extraGrams(2, brik)` / `(1.5, g)` / `(0, g)` / `(null, A ojo)` / `(200000, g)` | 2000 / 1.5 / 'invalid' / null / 'invalid' |

### Task B3: datos (Sonnet)
- `src/lib/shoppingExtrasData.ts`:
```ts
export async function fetchShoppingExtras(householdId: string, mondays: string[]): Promise<Result<ShoppingExtra[]>>
export async function addShoppingExtra(householdId: string, foodId: string, listWeek: string, grams: number | null): Promise<Result<null>>
// Quita todo lo añadido a mano de ese alimento en esa semana de compra.
export async function removeShoppingExtras(householdId: string, foodId: string, listWeek: string): Promise<Result<null>>
```
  Errores con `failure(LOAD_FAILED)` / `catalogErrorMessage(error, SAVE_FAILED)` como `plan.ts`. `grams` de la base llega como `number | string`: `Number(...)`.
- `shoppingWeek.ts`: `ShoppingStock` gana `extras: ShoppingExtra[]`; `loadShoppingStock` lo pide en el mismo `Promise.all`. Test en `shoppingWeek.test.ts` si mockea Supabase.
- `ShoppingPage.tsx` y `StoreShoppingPage.tsx`: `withExtras(computeNeeds(...), stockState.extras, statics.range.mondays)`.

### Task B4: «Añadir a la lista» (Sonnet)
- `AddToList.tsx`: `Card` con `CardTitle` «Añadir a la lista» y `Segmented` (`aria-label` «Qué añades», opciones «Comida» y «De casa»; abre en «Comida»). «De casa» pinta `AddHouseholdItem` sin su `Card` exterior (sacar el contenido a un componente interno o aceptar `bare`), para no anidar tarjetas. Un solo botón «Hecho» al final.
- `AddFoodToList.tsx` (props `householdId`, `foods: Food[]` sin productos de casa, `listWeek: string`, `onAdded: () => Promise<void>`):
  - Buscador de alimentos con el mismo `SearchSelect` que `OtherMealCard` (sin grupos especiales; orden alfabético); foco al abrir.
  - Elegido el alimento: campo «Cantidad» (`inputMode="decimal"`, `parseAmount` de `fractions.ts`, `tabular-nums`) y `Segmented` de unidad con `amountUnits(food)`; «A ojo» oculta el campo.
  - «Añadir a la lista» (primario). `extraGrams` → `'invalid'` = error «Escribe una cantidad mayor que 0.» junto al campo (foco al campo). Bien: `addShoppingExtra(...)`, `await onAdded()`, mensaje `aria-live` «Naranja · 1 kg está en la lista.» (o «Naranja · a ojo está en la lista.»), se vacía el buscador y se queda abierto.
- `ShoppingPage.tsx`: sustituye `AddHouseholdItem` por `AddToList` con `foods={swapChoices}` (ya filtra los de casa), `listWeek={statics.range.mondays[0]}` y `onAdded={refreshStock}` para «Comida» (`refreshHousehold` para «De casa»).
- Test `AddFoodToList.test.tsx`: elige un alimento, 2 briks → `insert` con 2000 g y el lunes de la lista; «A ojo» → `grams` null; 0 → error y sin llamada; mensaje tras añadir.

### Task B5: la fila (Sonnet)
- `ShoppingRow.tsx`: `NOTE_TEXT.extra = 'Añadido a mano'`; el ✕ (línea ~265) también con `row.notes.includes('extra')`, `aria-label` «Quitar lo añadido de {nombre}» en ese caso (el de casa sigue «Quitar {nombre} de la lista»).
- `ShoppingPage.tsx`: `onRemove` de una fila con `'extra'` → `removeShoppingExtras(householdId, row.foodId, row.listWeek)` y `refreshStock()`; una de casa, como hoy. Mismo manejo de error que `removeHousehold`.
- Test en `ShoppingPage.test.tsx`: una fila añadida a mano enseña la nota y el ✕ borra en `shopping_extras`.

### Task B6: seed, E2E y revisión (Sonnet)
- `supabase/seed.sql`: tras el stock de demo, `insert into public.shopping_extras (household_id, food_id, list_week, grams)` con un alimento del seed que el plan no pida (p. ej. «Naranja» si existe en el catálogo inicial; si no, otro de fruta) y `list_week = monday`, 1000 g.
- `e2e/shopping.spec.ts`: «+» → «Comida» → buscar un alimento → 2 → unidad → «Añadir a la lista» → la fila sale con «Añadido a mano»; ✕ la quita.
- Revisión de lo de Codex (`git diff`, `npm test`).

### Validación de la parte B
`npm run typecheck && npm run lint && npm test && npm run test:coverage && npm run build`, `npm run db:reset && npm run db:test`. E2E: `npx playwright test e2e/shopping.spec.ts e2e/stock.spec.ts`. Preview a 390 px en claro y oscuro de «Compra» con el «+» abierto en «Comida» (alimento con unidad de compra y sin ella) y en «De casa», y de una fila «Añadido a mano». `/impeccable critique` del «+»: aplicar P0 y P1.

---

## Compartido con la fase 29 (y la 36)
La 29 toca la confirmación de la comida libre y «Hoy» (`MealCard`, `ConfirmMealForm`, `pendingMeals.ts`, `meal_status`/RPC). La 33 comparte:
- **`src/pages/today/MealCard.tsx`**: la 33 añade una prop opcional (`rotation`) y una línea bajo el título en la rama **no libre**; la 29 trabaja en la rama de la comida libre (`entry.isFree`). Conflicto previsible pequeño.
- **`src/pages/TodayPage.tsx`**: la 33 añade **una prop** en `<MealCard>`. La 36 también toca `TodayPage`.
- **No comparte**: `ConfirmMealForm`, `pendingMeals.ts` (la 33 no cambia la llamada a `plannedOption`), migraciones ni RPC de confirmación. `dayMenu.ts` solo lo toca la 33.
- Orden recomendado (ola J): **fusionar antes la 29** y rebasar la 33A; si la 33A llega antes, la 29 rebasa resolviendo solo esas dos zonas. La parte B no comparte nada con 29, 36, 37 ni 35b.

---

## NOT Building
- Turno por persona, por día de la semana o por semanas (descartado en el Decisions Log).
- Turno en almuerzo y cena (varias marcadas allí = sin elegir).
- Crear un alimento nuevo desde el «+» de la compra (se elige del catálogo; para uno nuevo, «Catálogo»).
- Limpieza de `shopping_extras` antiguos (son pocas filas; si hiciera falta, una fase aparte).
- Editar la cantidad de lo añadido (se quita y se vuelve a añadir).

## Testing Strategy (resumen; el detalle está en cada tarea)
### Edge Cases Checklist
- [ ] Desayuno con una sola marcada: sin nota de turno ni «Cambiar desayuno»
- [ ] Desayuno libre: nada nuevo
- [ ] Día con elección a mano: gana; «Volver al turno» la quita
- [ ] Opción personal de la 25 sobre un día de turno: se respeta; si coincide con la de la casa se ignora (como hoy)
- [ ] Dieta nueva a mitad de semana: el turno vuelve a empezar por la primera marcada el día de inicio
- [ ] Cambiar las marcas a mitad de dieta: el turno se recalcula para todos los días sin elección (ver riesgos)
- [ ] Opción propia (23) de «todos los días» en el desayuno: entra en el turno (es una marcada más)
- [ ] Comida confirmada: sin «Cambiar desayuno»
- [ ] «Mi día» con dos personas: cambia solo lo mío; «Casa»: lo de la casa
- [ ] Extra «a ojo» de un alimento al gramo: fila «a gusto» si no hay stock
- [ ] Extra de un alimento «hay / no hay» que «hay»: sale igual
- [ ] Extra + plan del mismo alimento: una fila, ✕ quita solo lo añadido

## Validation Commands
```bash
npm run typecheck && npm run lint && npm test && npm run test:coverage && npm run build
npm run db:reset && npm run db:test          # parte B
npx playwright test e2e/today.spec.ts e2e/plan.spec.ts e2e/shopping.spec.ts e2e/pending.spec.ts
```

## Acceptance Criteria
- [ ] Con «Avena» y «Tostadas» marcadas, «Plan» de dos semanas enseña A, B, A, B… sin elegir nada, y la lista de «Toda la dieta» pide 7 desayunos de cada una.
- [ ] Elegir a mano el martes deja el resto igual; «Volver al turno» lo deshace.
- [ ] En «Hoy», cambiar el desayuno son dos toques y lo que se apunta solo (32) es el nuevo.
- [ ] En «Mi día», el cambio no toca lo de la otra persona.
- [ ] Desde la compra se añade «Naranja · 1 kg» y «Perejil · a ojo» en segundos; salen en la lista con «Añadido a mano» y se pueden quitar.
- [ ] Typecheck, lint, tests (cobertura ≥ 80 %), build, pgTAP y E2E en verde; preview a 390 px en claro y oscuro.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Tests existentes con desayunos de ≥ 2 opciones esperan la primera en días que ahora son de la segunda | A | L | Ajustar expectativas (no código) y decirlo en el PR |
| Cambiar las marcas a mitad de dieta recoloca el turno de **todos** los días sin elección, también pasados sin confirmar (lo confirmado conserva su `detail`) | M | M | Es lo mismo que hoy pasa con `options[0]`; documentarlo en la regla. Si molesta, fase aparte (anclar el turno a la fecha del cambio) |
| Una opción propia de «todos los días» entra en el turno sin que nadie lo pida | M | M | Duda de producto abajo; se puede desmarcar en «Elige tus opciones» |
| Dos caminos de resolución (`resolveWeek` y `plannedOption`) se desalinean | L | H | Los dos llaman a `rotationOption`; tests gemelos en `planResolve.test.ts` y `dayMenu.test.ts` con la misma tabla |
| Conflicto con la 29/36 en `MealCard`/`TodayPage` | M | L | Cambios mínimos y localizados (ver «Compartido») |
| Desplegar el cliente B sin la tabla: `loadShoppingStock` falla y la compra no carga | M | H | Orden de despliegue: migración → fusionar |
| Fecha de migración repetida con otra fase de la ola J | M | L | Comprobar `supabase/migrations/` al implementar B1 |
| Base local compartida con otras sesiones | M | M | No lanzar `db:reset`/E2E a la vez; pila aparte en 573xx |

---

## Cerrar la fase
Al terminar la **última** de las partes A y B en fusionarse (en su PR):
- **PRD** (`.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`): fila 33 a `complete` con el enlace a este plan **movido** a `.claude/PRPs/plans/completed/fase33-rotacion.plan.md` (`git mv`) y las PR; en el apartado «Phase 33», «Cómo quedó» con las decisiones 2, 3, 4, 7, 10 y 11 de este plan.
- **`.claude/rules/consumo-y-plan.md`**: la viñeta de la parte A (si no la dejó ya su PR).
- **`.claude/rules/stock-y-compra.md`**: viñeta «Comida añadida a mano (fase 33, parte B; migración `shopping_extras`)»: tabla sin FK directa a `households`, por semana de compra (`list_week` ∈ `mondays`), `withExtras` tras `computeNeeds` (sin margen, nota `'extra'`, «a ojo» = a gusto, fuerza la fila de «hay / no hay»), no entra en `meal_needs`; «+» con «Comida · De casa»; ✕ quita lo añadido de esa semana; despliegue.
- **Memoria** `orden-fases-pendientes.md` la actualiza la sesión principal.

## Despliegue (lo hace la sesión principal)
**Parte A**: sin migración ni Edge Functions. Fusionar la PR con CI en verde (Vercel publica). Tras publicar, mirar «Plan» y la compra de la casa real: que el desayuno y la merienda alternen y que lo ya elegido a mano siga igual.

**Parte B**, en este orden:
1. `apply_migration` en producción (proyecto `uweuyuntaatindibplzs`) con el nombre **`shopping_extras`** (sin fecha) y el SQL del fichero; comprobar con `list_migrations` y `get_advisors` (seguridad: RLS activa en la tabla nueva).
2. Sin Edge Functions.
3. Fusionar la PR (el cliente pide `shopping_extras` al cargar la compra: sin la tabla, la compra no carga).

## Notes
- La compra «por la media» del PRD sale sola del turno día a día: no hace falta repartir cantidades a mano. Si un día se cambia, la lista siguiente lo recoge del stock real.
- La 34 («Necesidad y producto») reutiliza el «+» de comida de la parte B.

## Dudas de producto resueltas (04-12-2026, Decisions Log del PRD)
1. **Opciones propias en el turno**: sí, una opción propia marcada entra en el turno como cualquier otra (lo que hace ya este plan).
2. **Lo añadido a mano que no se compra** (parte B): **se arrastra hasta que se compre o se quite**. Esto **cambia la decisión 11 y la tarea de la migración de la parte B**: `list_week` pasa a ser «desde qué semana» y la lista cuenta los extras con `list_week <= mondays[último]` (no `∈ mondays`). Un extra deja de contar cuando se compra: al marcar comprada su fila (compra con `list_week` de esa lista) se borra el extra de ese alimento (en la misma operación del cliente que hoy registra la compra, o en `add_stock` si así es más simple y atómico; decídelo al implementar B y documéntalo). El ✕ lo quita como hasta ahora. Ajusta SQL, `withExtras`, tests pgTAP y unitarios y la viñeta de la regla en consecuencia. La sesión de la parte B parte de `master` actualizado: la PR #127 y la fase 42 (`shopping_skips`) tocan `shoppingList.ts`/`ShoppingRow.tsx`.
3. **«Cambiar desayuno» en «Mi día»**: solo lo de quien mira (lo que hace ya este plan); en «Casa», lo de la casa.
