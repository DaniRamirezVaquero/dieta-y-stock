# Plan: Fase 32 — Confirmar sin fricción

## Summary
Que solo haya que tocar la app cuando algo cambia: editar una comida ya confirmada sin deshacerla (D), «Comí otra cosa» directo desde la tarjeta (B), ✕ por elemento (C), cantidades en unidad casera con fracciones (E), «Se acabó» de lo que va «a ojo» (F), cambiar o añadir un alimento al confirmar (G) y, al final, que el servidor apunte solo cada comida del plan 2 h después de la hora de cada persona (A). **N3 en tres partes en serie**, cada una fusionable por separado: Parte 1 (D+B+C+G, migración `meal_edit`), Parte 2 (E+F, sin migración) y Parte 3 (A, migración `meal_auto_confirm`).

## User Story
Como persona de la casa, quiero que mis comidas del plan se apunten solas y poder corregir de un toque lo que cambió (quitar el yogur, decir que comí otra cosa, que se acabaron las espinacas), para no tener que confirmar cada comida a mano.

## Problem → Solution
Hoy cada comida pide «He comido esto» → formulario → «Confirmar»; corregir lo confirmado obliga a «Deshacer» y rehacer todos los ajustes; «Otra cosa» está dentro del formulario; quitar un alimento es escribir 0; las cantidades van en gramos salvo unidades exactas; lo «a ojo» nunca se marca como acabado al comer. → Edición atómica de lo guardado (`replace_meal_confirmation` + `meal_logs.detail`), «Comí otra cosa» y ✕ de un toque, campos en «¼ aguacate», «Se acabó» guardado con la confirmación, y un pg_cron que confirma solo con lo que la app dejó calculado.

## Metadata
- **Complexity**: XL (tres partes)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 32 — Confirmar sin fricción (A–G; Decisions Log 01-12 y 03-12-2026)
- **Estimated Files**: ~40

## Decisiones de arquitectura (tomadas en este plan; las de producto están en «Decisiones de producto»)
- **El servidor no sabe calcular raciones**: `computeDayPortions`, `consumptionProposal` y los macros solo existen en TypeScript. Por eso 32A sigue el patrón de `meal_needs`: **la app calcula y sube** «lo que se apuntaría solo» de hoy y mañana (`meal_defaults`, RPC `sync_meal_defaults`, conducido por el mismo `MealNeedsSync`), y el cron solo lo aplica con el núcleo de `confirm_meal` cuando toca. Si la foto está obsoleta (alguien confirmó a mano después), el cron no hace nada y la comida queda en «Pendientes».
- **Corte de despliegue**: `private.auto_confirm_config.since` = día de Madrid en que se aplica la migración (la propia migración inserta la fila). Nada anterior se apunta solo.
- **`detail` en `meal_logs`**: para «cargar lo guardado» (32D) hace falta guardarlo; hoy solo hay movimientos y macros. Las confirmaciones anteriores (y las automáticas) no tienen `detail`: al editarlas se parte del plan con el estado guardado.
- El parámetro `finished` (32F) entra ya en la migración de la Parte 1, para que la Parte 2 no necesite migración.
- Nombre del marcador: `meal_logs.auto_confirmed` / `MealLog.autoConfirmed`. **No** reutilizar `MealLog.auto`, que ya significa «fuera derivado» (22B).

---

## UX Design (lectura P0: `DESIGN.md` §Components «Buttons», «Confirmar y avisos», «Comida»; `PRODUCT.md` §Brand Commitments «Voz»)

### Antes
```
┌ Comida · 14:30 ─────────────────┐      ┌ ¿Cómo fue? ──────────────────┐
│ Lentejas con pollo              │      │ [La comí][Otra cosa]         │
│ [   He comido esto   ]          │ ───▶ │ [Fuera ][Me la salté]        │
│ Fuera o saltada                 │      │ Lo que comí  Pollo [150] g   │
└─────────────────────────────────┘      ├ Sale del stock ──────────────┤
 Confirmada:  ✓ Confirmada [Deshacer]    │ Yogur natural      [125] g   │
                                         └──────────────────────────────┘
```
### Después
```
┌ Comida · 14:30 ─────────────────┐      ┌ ¿Cómo fue? ──────────────────┐
│ Lentejas con pollo              │      │ Lo que comí                  │
│ [   He comido esto   ]          │      │ Pollo      [150] g      [✕]  │
│ Comí otra cosa · Fuera o saltada│      │ Aguacate   [ ¼ ] aguacate[✕] │
└─────────────────────────────────┘      │            = 50 g            │
 16:30 sin tocar nada:                   │ A ojo                        │
 ✓ Apuntada sola · [Cambiar]             │ Espinacas frescas · a ojo    │
 Confirmada a mano:                      │                  [Se acabó]  │
 ✓ Confirmada [Editar] [Deshacer]        ├ Sale del stock ──────────────┤
                                         │ Yogur natural [1] yogur [✕]  │
                                         │               = 125 g        │
                                         │ [Guardar cambios]            │
                                         └──────────────────────────────┘
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Tarjeta sin confirmar | «He comido esto» + «Fuera o saltada» | + enlace «Comí otra cosa» (`?como=otra`) | B. Mismo `TEXT_LINK`, en la misma línea, separados por « · » |
| Tarjeta confirmada | «Deshacer» | «Editar» (enlace, `?para=<id>&editar=1`) + «Deshacer» | D. Hasta 7 días (`isConfirmable`) |
| Apuntada sola | — | «Apuntada sola · Cambiar» → editar | A. Sin «Deshacer» (DESIGN: lo resuelto solo ofrece «Cambiar») |
| Fila de principal / línea con dueño | Campo | Campo + botón ✕ 44×44 (`aria-label` «Quitar {nombre}») → 0; la fila muestra «Quitado» + «Deshacer» | C. Reversible sin preguntar |
| Cantidades | g, o ud si exactas | Unidad de ración con ¼ («¼ aguacate») y `= N g` debajo | E. `parseAmount` acepta «1/4», «¼», «0,25» |
| Lo «a ojo» (`presence`) | No aparece | Línea fina «X · a ojo» + «Se acabó»/«Deshacer»; si ≥ 40 kcal, campo `kcalOnly` | F. Se guarda con la confirmación |
| Fila de principal / línea con dueño (G) | — | + «Cambiar» junto al ✕: buscador de alimentos con la cantidad equivalente propuesta; el original queda a 0 | G. Sin migración: las líneas nuevas van en `lines` con `user_id` |
| Final de «Lo que comí» (G) | — | «+ Añadir»: un alimento más; si se bajó una principal, propone compensar su macro | G |
| Botón final al editar | «Confirmar» | «Guardar cambios» | D |

---

## Mandatory Reading
| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `.claude/rules/consumo-y-plan.md` | 28, 31, 33, 41–43 | Confirmación, «otra cosa», fuera derivado, por persona (25B), principales (25D) |
| P0 | `src/pages/today/ConfirmMealForm.tsx` | 1–466 | Todo el formulario: estado, `parsed`, `logs()`, `submit()` |
| P0 | `src/pages/today/ConfirmMealPage.tsx` | 62–145 | `confirmed`, `?para=`, `?como=fuera`, `onStale` |
| P0 | `supabase/migrations/20261205130000_meal_person_confirm.sql` | 114–411, 488–497 | `confirm_meal`, `undo_meal_confirmation` (4 y 3 args), permisos |
| P0 | `src/lib/mealMains.ts` / `src/pages/today/MainsEditor.tsx` / `useMains.ts` | todo | Campos de principales, `kcalOnly`, `writtenGrams` |
| P0 | `src/lib/mealConsumption.ts` | 13–60, 195–296 | `ProposalLine`, `toLine` (descarta `isByEye`), `consumptionProposal` |
| P0 | `src/lib/mealConfirm.ts` | 1–49 | `confirmationConsumption` (se reutiliza en 32A) |
| P1 | `src/lib/mealLogs.ts` | 1–176 | Tipos, `fetchMealConfirmations`, `confirmMeal`, `undoMealConfirmation` |
| P1 | `src/pages/today/MealConfirmation.tsx`, `ConfirmedPeople.tsx`, `UndoMeal.tsx` | todo | Pie de la tarjeta |
| P1 | `src/lib/fractions.ts` | 1–55 | `parseAmount`, `formatQuarter`, `isQuarter` (35A) |
| P1 | `src/lib/stockView.ts` | 59–81 | `displayUnit`, `exactUnit` |
| P1 | `src/pages/today/PlanStockCard.tsx`, `ConsumptionLineRow.tsx` | todo | «Sale del stock», `LineRow` |
| P1 | `src/pages/today/useOtherMeal.ts`, `src/lib/mealOther.ts` | 1–80 / 15–40 | `OtherItem` (serializable) |
| P1 | `supabase/migrations/20261114120000_notifications.sql` | 14–26, 213–283, 400–411, 490–514 | `default_meal_time`, `meal_needs` + `sync_meal_needs`, hora por persona, cron |
| P1 | `src/notifications/MealNeedsSync.tsx`, `src/lib/mealNeedsSync.ts`, `src/lib/scheduleSignal.ts` | todo | Sincronización reutilizable (`sync` prop) |
| P1 | `supabase/migrations/20261202120000_food_stock_mode.sql` | 6–49 | `food_presence`, `set_food_presence` |
| P2 | `src/lib/today.ts` | 15–90 | `fetchDayData` (añadir presencia) |
| P2 | `src/lib/mealIntake.ts` | 37–61 | `actualMealMacros`, `intakeFor` |
| P2 | `src/lib/dayPortions.ts` | 101–192 | `fixedLines` (`counts`, `basis`) |
| P2 | `supabase/tests/meal_person_confirm.test.sql` | 1–60 | Ayudantes pgTAP |
| P2 | `src/lib/mealConfirm.test.ts` | 1–50 | Estructura de tests de lógica |

## External Documentation
No external research needed — pg_cron, jsonb y zod 4 ya se usan en el repo con los mismos patrones.

---

## Patterns to Mirror

### SQL_RPC (comprobación, bloqueo de la fila de la comida, errores con nombre)
```sql
-- SOURCE: supabase/migrations/20261205130000_meal_person_confirm.sql:156-175
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  ...
  loop
    insert into public.meal_confirmations (household_id, plan_date, meal, confirmed_by)
    values (hid, on_date, which_meal, uid) on conflict do nothing;
    perform 1 from public.meal_confirmations c
    where c.household_id = hid and c.plan_date = on_date and c.meal = which_meal for update;
    exit when found;
  end loop;
```

### SQL_SYNC (la app sube un rango, el servidor lo reemplaza)
```sql
-- SOURCE: supabase/migrations/20261114120000_notifications.sql:235-251
create function public.sync_meal_needs(hid uuid, from_date date, to_date date, needs jsonb) returns void
language plpgsql security definer set search_path = '' as $$
...
  delete from public.meal_needs where household_id = hid and need_date between from_date and to_date;
  delete from public.meal_needs where household_id = hid and need_date < current_date - 2;
```

### SQL_HORA_POR_PERSONA y CRON
```sql
-- SOURCE: supabase/migrations/20261114120000_notifications.sql:405-411, 513-514
        meal_at := coalesce(
          (select mt.at from public.meal_times mt
           where mt.household_id = p.household_id and mt.user_id = p.user_id and mt.meal = n.meal
             and mt.day_kind = (case when extract(isodow from local_today) >= 6 then 'weekend' else 'workday' end)::public.day_kind),
          private.default_meal_time(n.meal)
        );
select cron.unschedule('send-notifications') where exists (select 1 from cron.job where jobname = 'send-notifications');
select cron.schedule('send-notifications', '*/5 * * * *', 'select private.invoke_send_notifications()');
```

### UI_QUITAR (botón ✕)
```tsx
// SOURCE: src/pages/today/OtherMealCard.tsx:69-77
function RemoveButton({ name, onClick }: RemoveProps) {
  return (
    <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${name}`} onClick={onClick}>
      <X className="size-5" strokeWidth={1.9} aria-hidden />
    </Button>
  )
}
```

### UI_ENLACES_DE_LA_TARJETA
```tsx
// SOURCE: src/pages/today/MealConfirmation.tsx:135-140
            <Button asChild className="w-full">
              <Link to={confirmMealPath(date, entry.meal, { person })}>{mine ? 'He comido esto' : 'Hemos comido esto'}</Link>
            </Button>
            <Link to={confirmMealPath(date, entry.meal, { mode: 'fuera', person })} className={TEXT_LINK}>
              Fuera o saltada
            </Link>
```

### CLIENT_RPC (Result + mensajes de catalogErrors)
```ts
// SOURCE: src/lib/mealLogs.ts:163-176
export async function undoMealConfirmation(householdId: string, date: string, meal: MealType, userId: string): Promise<Result<null>> {
  const { error } = await supabase.rpc('undo_meal_confirmation', { hid: householdId, on_date: date, which_meal: meal, person: userId })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}
```

### TEST_LOGICA
```ts
// SOURCE: src/lib/mealConfirm.test.ts:1-31
import { buildDayView } from '@/lib/dayView'
import { DAY, dayData } from '@/test/dayData'
const view = buildDayView(dayData(), DAY)
function consume({ eaters = ['u1'], cooking = true, started = false, zero = false } = {}) {
  const proposal = consumptionProposal({ meal: 'lunch', view, eaters, stock: [], batch: cooking ? batch : null, date: DAY, started })
  const plan = proposal.lines.map((line) => ({ line, value: zero ? 0 : line.quantity }))
  return confirmationConsumption({ proposal, plan, others: [], catalog: view.catalog, place: 'fridge', started })
}
```

### TEST_PGTAP
```sql
-- SOURCE: supabase/tests/meal_person_confirm.test.sql:1-17 (login con request.jwt.claims; ayudantes pg_temp.p/f/d/ck/conf)
begin;
create extension if not exists pgtap with schema extensions;
select plan(61);
create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
```
Copiar los ayudantes de ese fichero (no importarlos: cada test es autocontenido). La función del cron se prueba pasándole la hora, como `claim_due_notifications('2026-10-25 19:00:00+00')` en `notifications_rls.test.sql:324`.

---

## Reparto
| Parte | Tarea | Quién | Ficheros | Hecho cuando |
|---|---|---|---|---|
| 1 | T1.1 Migración `meal_edit` + pgTAP | Sonnet | `supabase/migrations/20261210130000_meal_edit.sql`, `supabase/tests/meal_edit.test.sql` | `npm run db:reset && npm run db:test` verde |
| 1 | T1.2 `mealDetail.ts` (zod + construir/leer) | Codex | `src/lib/mealDetail.ts`, `.test.ts` | tests verdes, cobertura ≥ 80 % |
| 1 | T1.2b `mealSwap.ts` (cantidad equivalente) | Codex | `src/lib/mealSwap.ts`, `.test.ts` | tests verdes, cobertura ≥ 80 % |
| 1 | T1.3–T1.7 Cliente D+B+C+G | Sonnet | `mealLogs.ts`, `paths.ts`, `ConfirmMealPage/Form`, `useMains`, `useOtherMeal`, `MainsEditor`, `PlanStockCard`, `ConsumptionLineRow`, `MealConfirmation`, `ConfirmedPeople` | typecheck, lint, test, E2E `consumption` |
| 2 | T2.1 `mealUnits.ts` (unidad casera) | Codex | `src/lib/mealUnits.ts`, `.test.ts`, `mealMains.ts` (+test) | tests verdes |
| 2 | T2.2 `mealByEye.ts` (a ojo, ≥ 40 kcal) | Codex | `src/lib/mealByEye.ts`, `.test.ts` | tests verdes |
| 2 | T2.3–T2.5 Cliente E+F | Sonnet | `mealConsumption.ts`, `today.ts`, `dayView.ts`, `ConfirmMealForm`, `PlanStockCard`, `ConsumptionLineRow`, `MainsEditor`, `ByEyeCard.tsx` | typecheck, lint, test, E2E `consumption` |
| 3 | T3.1 Migración `meal_auto_confirm` + pgTAP | Sonnet | `supabase/migrations/20261211120000_meal_auto_confirm.sql`, `supabase/tests/meal_auto_confirm.test.sql` | `db:test` verde |
| 3 | T3.2 `mealDefaults.ts` (foto de lo que se apunta solo) | Codex | `src/lib/mealDefaults.ts`, `.test.ts` | tests verdes |
| 3 | T3.3–T3.5 Sync + «Apuntada sola» | Sonnet | `mealDefaultsSync.ts`, `AppLayout.tsx`, `mealLogs.ts`, `MealConfirmation`, `ConfirmedPeople`, `mealConfirmationText.ts` | typecheck, lint, test |

Migraciones, SQL, pgTAP, commits y push: **nunca Codex**. A Codex se le da el fichero, la firma y la tabla de tests de este plan; después, `git diff` y `npm test` antes de seguir. Un solo escritor por fichero.

---

# PARTE 1 — Editar lo confirmado (D), «Otra cosa» directa (B), ✕ por elemento (C), cambiar o añadir (G)
**Migración**: sí (`meal_edit`). **PR**: `feat(today): edit confirmed meals, direct «other» and remove items (phase 32, part 1)`

## Files to Change (Parte 1)
| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261210130000_meal_edit.sql` | CREATE | `detail`, núcleo privado, `replace_meal_confirmation`, `finished` |
| `supabase/tests/meal_edit.test.sql` | CREATE | pgTAP de lo nuevo |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/mealDetail.ts` (+test) | CREATE | Forma del `detail`, zod en el límite |
| `src/lib/mealLogs.ts` (+test) | UPDATE | `detail` en `MealLog`, `replaceMealConfirmation`, `finished` |
| `src/routes/paths.ts` (+test) | UPDATE | `mode: 'otra'`, `edit: true` |
| `src/pages/today/ConfirmMealPage.tsx` | UPDATE | `?como=otra`, `?editar=1` |
| `src/pages/today/ConfirmMealForm.tsx` | UPDATE | Estado inicial, guardar con replace, ✕ |
| `src/pages/today/useMains.ts`, `useOtherMeal.ts` | UPDATE | Estado inicial |
| `src/lib/mealSwap.ts` (+test) | CREATE | Cantidad equivalente por macro del papel (G) |
| `src/pages/today/SwapFoodSheet.tsx` (+test) | CREATE | Buscador de «Cambiar» / «+ Añadir» (G), reutiliza las listas de `mealOther` |
| `src/lib/mealIntake.ts` (+test) | UPDATE | `extras` en `actualMealMacros` (✕ y, en la Parte 2, lo «a ojo») |
| `src/pages/today/MainsEditor.tsx`, `PlanStockCard.tsx`, `ConsumptionLineRow.tsx` | UPDATE | ✕ y «Quitado · Deshacer» |
| `src/pages/today/MealConfirmation.tsx`, `ConfirmedPeople.tsx` | UPDATE | «Comí otra cosa», «Editar» |
| `src/pages/today/ConfirmMealPage.test.tsx`, `ConfirmMealMine.test.tsx` | UPDATE | Casos nuevos |
| `e2e/consumption.spec.ts` | UPDATE | Editar y ✕ |
| `.claude/rules/consumo-y-plan.md` | UPDATE | Viñeta de cierre |

### Task 1.1: Migración `meal_edit` (Sonnet)
- **ACTION**: crear `supabase/migrations/20261210130000_meal_edit.sql`.
- **IMPLEMENT**:
  1. `alter table public.meal_logs add column detail jsonb` + `constraint meal_logs_detail_check check (detail is null or (jsonb_typeof(detail) = 'object' and pg_column_size(detail) <= 16384))`.
  2. `private.confirm_meal_core(hid uuid, on_date date, which_meal public.meal_type, people jsonb, lines jsonb, cooked jsonb, finished jsonb, actor uuid) returns jsonb` (`security definer`, `search_path = ''`): el cuerpo **íntegro** de `confirm_meal` de `20261205130000` sin la comprobación de miembro, con `uid` → `actor`, y además: (a) insertar `detail` = `case when jsonb_typeof(p->'detail') = 'object' then p->'detail' end`; (b) `finished`: `coalesce(finished,'[]')`, array de ≤ 50 uuid (si no, `invalid_confirmation`); por cada id, `perform 1 from public.foods f where f.id = x and f.household_id = hid and f.stock_mode = 'presence'` (si no, `invalid_presence`) y upsert en `food_presence` (`in_stock = false`, `list_week = null`, `changed_at = now()`, `changed_by = actor`) igual que `set_food_presence`. Exige al menos un `eater` si `finished` no está vacío (`invalid_confirmation`).
  3. `drop function public.confirm_meal(uuid, date, public.meal_type, jsonb, jsonb, jsonb)` y crear `public.confirm_meal(hid, on_date, which_meal, people, lines default '[]', cooked default null, finished jsonb default '[]')`: comprueba miembro y llama al núcleo con `(select auth.uid())`. Un cliente viejo que manda 6 argumentos con nombre sigue funcionando (el 7.º tiene valor por defecto).
  4. `private.undo_person(hid, on_date, which_meal, person) returns void`: el cuerpo de `undo_meal_confirmation` de 4 argumentos sin la comprobación de miembro. `public.undo_meal_confirmation(4 args)` = miembro + `private.undo_person`. `drop function public.undo_meal_confirmation(uuid, date, public.meal_type)` (la de 3 argumentos: su comentario dice que se puede borrar en la siguiente migración).
  5. `public.replace_meal_confirmation(hid, on_date, which_meal, people jsonb, lines jsonb default '[]', cooked jsonb default null, finished jsonb default '[]') returns jsonb`: miembro (`not_member`); plazo y forma como en el núcleo (`invalid_confirmation`); `perform … for update` de la fila de la comida y, si no existe, `not_found`; cada `user_id` de `people` debe tener ya su `meal_log` (si no, `not_found`); `perform private.undo_person(...)` por cada uno; `return private.confirm_meal_core(..., (select auth.uid()))`. Todo en la misma función: si algo falla (p. ej. `confirmation_changed`), nada cambia.
  6. Permisos: `revoke execute … from public, anon` en las públicas, `grant … to authenticated`; en las privadas `revoke … from public, anon, authenticated`.
- **MIRROR**: SQL_RPC; comentarios de cabecera en español como en `20261205130000`.
- **GOTCHA**: `undo_person` borra la confirmación si era el último registro: el bucle `insert … on conflict do nothing; perform … for update` del núcleo la vuelve a crear (no quitarlo). `when raise_exception then raise;` antes de `when others` en el bloque de personas. `create or replace` no cambia la firma: por eso `drop` + `create`.
- **VALIDATE**: `npm run db:reset && npm run db:test` y `npm run db:types`.

pgTAP `supabase/tests/meal_edit.test.sql` (copiar ayudantes de `meal_person_confirm.test.sql`):
| Test | Esperado |
|---|---|
| `confirm_meal` con 6 args con nombre | Funciona (compatibilidad) |
| `confirm_meal` guarda `detail` objeto; `detail` no objeto | Guardado / null |
| replace: A comió 150 g de pollo → replace con 100 g | Stock: −100 g netos; un solo `meal_log` de A con el `detail` nuevo |
| replace de A con otra persona `from_pot` | Solo vuelve lo de A; las líneas de la comida siguen |
| replace de quien no tiene registro | `not_found` |
| replace cuando lo salido ya se ajustó a mano | `confirmation_changed` y el registro y el stock siguen como antes |
| replace por un intruso | `not_member` |
| `finished` con un alimento `presence` | `food_presence.in_stock = false` |
| `finished` con un alimento `weighed` | `invalid_presence`, nada guardado |
| replace a «skipped» | Sin salidas de A; su registro `skipped` |
| La de 3 args ya no existe | `hasnt_function` |
| Privadas no ejecutables por `authenticated` | `has_function_privilege` falso |

### Task 1.2: `src/lib/mealDetail.ts` (Codex)
- **ACTION**: crear módulo puro + tests.
- **IMPLEMENT**: `MealDetail = { v: 1; mains: Record<string, number>; lines: Record<string, number>; other: OtherItem[]; added: AddedItem[] }`, con `AddedItem = { key: string; userId: string; foodId: string; grams: number; replaces?: string }` (`replaces` = clave `main:<userId>:<ingredientId>` o `line:<key>` del original, para pintar «en lugar de»; `added` vacío por defecto al leer un `detail` viejo) (gramos por `ingredientId`, cantidad por `ProposalLine.key`, lo de «otra cosa» ya aplicado). `mealDetailSchema` con zod 4 (`z.config(z.locales.es())` ya está en `dietSchema.ts`: reutilizar el patrón), números ≥ 0 y ≤ `MAX_GRAMS`, `other` con las tres formas de `OtherItem`. `parseMealDetail(raw: unknown): MealDetail | null` (null si no valida: nunca lanza). `buildMealDetail({ mains: Map, lines: Map, other: OtherItem[] }): MealDetail`.
- **GOTCHA**: solo se guardan lo corregido (mains/lines distintos de lo propuesto) y lo quitado (0): un `detail` vacío es válido.
- **VALIDATE**: `npx vitest run src/lib/mealDetail.test.ts`.

| Test | Input | Expected |
|---|---|---|
| ida y vuelta | build → parse | Igual |
| basura | `"x"`, `{v:2}`, `{mains:{a:-1}}` | `null` |
| `other` con plato cocinado | `kind:'dish'` con líneas | Se conserva |

### Task 1.2b: `src/lib/mealSwap.ts` (Codex)
- **ACTION**: módulo puro + tests.
- **IMPLEMENT**: `swapMacro(role: IngredientRole | 'line'): 'carbs' | 'protein' | 'kcal'` (`main_carb` → hidratos, `main_protein` → proteína, el resto → kcal). `equivalentGrams({ from: Food, grams: number, to: Food, macro }): number | null`: gramos de `to` con el mismo valor de `macro` que `grams` de `from`, redondeados a `portion_step_g` del alimento destino (o a 5 g) y limitados a `MAX_GRAMS`; `null` si `to` no tiene ese macro (> 0). `compensation({ planned, eaten, from, to, macro })` = `equivalentGrams` de la diferencia `planned − eaten` (0 o menos → `null`).
- **VALIDATE**: `npx vitest run src/lib/mealSwap.test.ts`.

| Test | Input | Expected |
|---|---|---|
| hidrato por hidrato | 200 g boniato (20 g H/100) → patata (17 g H/100) | ≈ 235 g, redondeado a 5 |
| proteína por proteína | 150 g pollo → pavo | misma proteína |
| sin el macro | hidrato → aceite | `null` |
| compensación | boniato planificado 200, comido 100 → patata | ≈ 120 g |
| nada que compensar | comido ≥ planificado | `null` |

### Task 1.3: Cliente de datos (Sonnet)
- **ACTION**: `mealLogs.ts`: `MealLog.detail?: MealDetail` (leído con `parseMealDetail` en `toLog`; añadir `detail` al `select`), `logPayload` manda `detail` si viene; `ConfirmInput.finished?: string[]` → `finished` en la RPC; `replaceMealConfirmation(householdId, input)` igual que `confirmMeal` con `rpc('replace_meal_confirmation', …)`. Tras confirmar, reemplazar o deshacer con éxito, `markPlanChanged()` (lo usará la Parte 3; hoy solo resincroniza `meal_needs`, inocuo).
- `paths.ts`: `confirmMealPath(date, meal, { mode?: 'fuera' | 'otra'; person?; edit?: boolean })` → `como=otra`, `editar=1`.
- **MIRROR**: CLIENT_RPC.
- **VALIDATE**: `npx vitest run src/lib/mealLogs.test.ts src/routes`.

### Task 1.4: «Comí otra cosa» directa (B) (Sonnet)
- **ACTION**: `MealConfirmation.tsx`: junto a «Fuera o saltada», enlace «Comí otra cosa» (`mine` → «Comí otra cosa»; casa → «Comimos otra cosa») a `confirmMealPath(…, { mode: 'otra', person })`. `ConfirmMealPage`: `startAs = como === 'fuera' ? 'away' : como === 'otra' ? 'other' : null` en lugar de `awayAtStart`; `initialStates` usa `startAs` (quien está fuera según el plan sigue en `away`).
- **GOTCHA**: los dos enlaces en una fila con `flex-wrap` y separador « · »; zona táctil ≥ 44 px cada uno (`TEXT_LINK` ya la da).
- **VALIDATE**: test en `ConfirmMealPage.test.tsx`: con `?como=otra` el segmentado sale en «Otra cosa» y se ve `OtherMealCard`.

### Task 1.5: ✕ por elemento (C) (Sonnet)
- **ACTION**: botón ✕ (UI_QUITAR) en: cada fila de `MainsEditor` (pone el texto a `'0'`), y en cada `LineRow` editable **con dueño** de «Sale del stock» (`fixed`, `shake`, `dish`; pone la línea a `'0'`). Una fila a 0 por ✕ se ve tachada en `text-muted-foreground` con «Quitado» y «Deshacer» (vuelve a lo propuesto: borra lo escrito). Las líneas de la olla (`owner === null`) no llevan ✕.
- **IMPLEMENT**: estado `removed: Set<string>` en el formulario (claves `main:<userId>:<ingredientId>` y `line:<key>`), solo para la presentación; el valor real sigue siendo el texto `'0'`. Quitar un `dish` (ración preparada) pone también a 0 las principales de ese plato de esa persona (sus campos `kcalOnly: 'prepared'`), para que bajen los macros. Quitar un `fixed`/`shake` con dueño resta sus macros (`macrosOfGrams(food, gramos)` si la línea cuenta en kcal; decisión 1): ampliar `actualMealMacros(portion, grams, catalog, extras?: Array<{ foodId: string; planned: number; eaten: number }>)` (suma `macrosOfGrams(food, eaten - planned)` de cada extra; quitar = `eaten: 0`). Test en `mealIntake.test.ts`.
- **GOTCHA**: el ✕ va a la derecha del campo y de la unidad; en 390 px la cantidad baja de línea antes que partir el nombre (ya lo hace `LineRow`). Al pulsar ✕ el foco pasa a «Deshacer»; al deshacer, vuelve al campo. «Usar todo» no se ofrece en una línea quitada.
- **VALIDATE**: tests de formulario: ✕ en yogur → «Sale del stock» manda 0 (no sale la línea en `confirm_meal`) y kcal de la cabecera bajan; «Deshacer» lo devuelve; ✕ en una principal → status `adjusted`.

### Task 1.5b: Cambiar o añadir (G) (Sonnet)
- **ACTION**: botón «Cambiar» (texto, junto al ✕) en cada fila de `MainsEditor` y en cada `LineRow` con dueño; enlace «+ Añadir» al final de «Lo que comí» de cada persona. Ambos abren `SwapFoodSheet` (hoja inferior, `rounded-sheet`): buscador tolerante con «Alimentos en casa» primero (mismas listas que `mealOther`; los del mismo `category` arriba) y, al elegir, campo de cantidad con la propuesta de `mealSwap` (`equivalentGrams` al cambiar; `compensation` al añadir si alguna principal de esa persona está por debajo de lo propuesto, si no 100 g) y «= mismo hidrato / proteína / kcal» debajo.
- **IMPLEMENT**: estado `added: AddedItem[]` en el formulario. «Cambiar» pone el original a `'0'` (como el ✕, con «Cambiado por patata · Deshacer» en la fila) y añade un `AddedItem` con `replaces`; «Deshacer» quita el añadido y devuelve el original. Cada añadido se pinta como fila propia con campo, ✕ y «en lugar de boniato» si reemplaza. Al confirmar: cada añadido es una línea `{food_id, quantity: grams, user_id}` de `lines` (se suma a una línea existente del mismo alimento y dueño si la hay) y un `extras` `{ foodId, planned: 0, eaten: grams }` en `actualMealMacros`; status `adjusted`; va en `detail.added` y se recarga al editar (D).
- **GOTCHA**: un alimento `presence` añadido no sale del stock (solo macros, como 25D); uno `by_pack` sí manda la línea (el servidor ya decide). En «Me la salté» o «Fuera» los añadidos no se envían. El buscador conserva el texto con `usePersistedState` solo mientras la hoja está abierta. Zona táctil ≥ 44 px en «Cambiar» y «+ Añadir».
- **VALIDATE**: tests de formulario: «Cambiar» boniato → patata propone la cantidad de `equivalentGrams`, manda 0 de boniato y una línea de patata con dueño; bajar boniato a 100 g y «+ Añadir» patata propone la compensación; editar una confirmación con `detail.added` lo carga; las kcal de la cabecera cambian.

### Task 1.6: Editar lo confirmado (D) (Sonnet)
- **ACTION**: «Editar» en `ConfirmedPeople` y en `Summary` (`MealConfirmation.tsx`) para registros reales (no `auto`) mientras `confirmable`; enlace a `confirmMealPath(date, meal, { person: userId | FOR_ME, edit: true })`.
- **IMPLEMENT** en `ConfirmMealPage`: con `editar=1` y `target` con registro, se pasa `confirmed` **sin** el registro del editado, `editing: MealLog` y `only = target`. Sin registro (alguien lo deshizo) → formulario normal. `ConfirmMealForm` recibe `editing?: MealLog`:
  - estado inicial: `choice` desde `status` (`adjusted` → `eaten`, `unrecorded` → `skipped`), `size` desde `awaySize`; textos de principales y líneas desde `editing.detail` (gramos → texto con `formatNumber`, en la Parte 2 con `amountText`); «otra cosa» desde `detail.other` (`useOtherMeal(day, entry, initial?)`, `useMains({…, initial?})`).
  - sin compañeros («también»: `companions = []`) y sin `FreezeCard` al editar.
  - `submit`: `replaceMealConfirmation` en vez de `confirmMeal`, con el mismo `logs()` (que ahora incluye `detail: buildMealDetail(...)`); botón «Guardar cambios». En la confirmación normal también se manda `detail`.
  - `ALREADY_CONFIRMED` no aplica; `not_found` → `onStale()` (recarga: alguien deshizo entre medias).
- **GOTCHA**: `started` se calcula con los **demás** registros (`confirmed` ya sin el editado): así, si el editado era el único `from_pot`, la olla y la tanda vuelven a proponerse, igual que el servidor tras `undo_person`. `key` del formulario incluye `editing?.userId`.
- **VALIDATE**: tests: editar carga 100 g escritos antes; guardar llama a `replace_meal_confirmation` con la persona editada y vuelve a «Hoy»; un `confirmation_changed` sale como alerta sin navegar.

### Task 1.7: Cierre de la Parte 1 (Sonnet)
- E2E (`e2e/consumption.spec.ts`, nuevo `test`): confirmar → «Editar» → ✕ en una línea → «Guardar cambios» → el stock vuelve; «Cambiar» una principal por otro alimento → sale del stock el nuevo y no el original; «Comí otra cosa» desde la tarjeta abre el formulario en «Otra cosa».
- Pantalla en 390 px claro/oscuro y `/impeccable critique` de `/comida/...`.
- Viñeta nueva en `.claude/rules/consumo-y-plan.md`: «Confirmar sin fricción, parte 1 (fase 32; migración `meal_edit`)»: núcleo `private.confirm_meal_core`/`private.undo_person`, `replace_meal_confirmation` todo o nada, `meal_logs.detail` (`mealDetail.ts`, zod), `finished` (aún sin uso en el cliente), ✕ y qué resta de macros, «Cambiar» / «+ Añadir» (`mealSwap`, `detail.added`), `?como=otra`, `?editar=1`, la de 3 args borrada, despliegue.
- **Despliegue**: `apply_migration` de `meal_edit` (nombre sin fecha) **antes** de fusionar —el cliente pide `detail` y sin la columna `fetchMealConfirmations` falla en «Hoy»—; comprobar con `list_migrations`; sin Edge Functions. Nunca `db push`.

---

# PARTE 2 — Unidades caseras (E) y «Se acabó» de lo «a ojo» (F)
**Migración**: no (usa `finished` de la Parte 1). **PR**: `feat(today): household units and «finished» for by-eye foods at confirm (phase 32, part 2)`

## Files to Change (Parte 2)
| File | Action | Justification |
|---|---|---|
| `src/lib/mealUnits.ts` (+test) | CREATE | Unidad del campo, texto ↔ gramos |
| `src/lib/mealMains.ts` (+test) | UPDATE | `wholeUnit` → `fieldUnit`; `parseAmount` |
| `src/lib/mealByEye.ts` (+test) | CREATE | Lo «a ojo» de la comida, umbral 40 kcal |
| `src/lib/mealConsumption.ts` (+test) | UPDATE | `ProposalLine.fieldUnit` |
| `src/lib/today.ts`, `src/lib/dayView.ts`, `src/test/dayData.ts` | UPDATE | `presence` en el día |
| `src/pages/today/ConfirmMealForm.tsx`, `useMains.ts`, `useCulillos.ts`, `PlanStockCard.tsx`, `ConsumptionLineRow.tsx`, `MainsEditor.tsx` | UPDATE | Textos en unidad; «Se acabó» |
| `src/pages/today/ByEyeList.tsx` | CREATE | Líneas finas «a ojo» + «Se acabó» |

### Task 2.1: `src/lib/mealUnits.ts` (Codex)
- **IMPLEMENT**:
  - `type FieldUnit = { name: string; grams: number }`.
  - `fieldUnit(food: Food | undefined, grams: number): FieldUnit | null`: si el alimento tiene unidad **de ración** (`portionUnitId`) y `grams / unit.grams` es múltiplo de ¼ (`isQuarter`) y ≥ ¼ → esa unidad; si no, la de `displayUnit` solo si son unidades **enteras** (comportamiento actual de `wholeUnit`, holgura 0,05 g); si no, `null` (gramos). Nunca fracciones de la unidad de compra («¼ paquete» de arroz no).
  - `amountText(grams, unit)`: con unidad, `formatQuarter(grams / unit.grams) ?? formatNumber(grams / unit.grams, 2)`; sin unidad, `formatNumber(grams, 2)`.
  - `gramsFromText(text, unit): number | null`: `parseAmount(text)` × `unit.grams` (o × 1), redondeo a 2 decimales; `null` si no vale o pasa de `MAX_GRAMS`.
  - `unitLabel(unit, amount)`: `pluralizeUnit(amount, unit.name)` sin la cifra (como `unitWord`).
- `mealMains.ts`: `MainField.unit` sale de `fieldUnit`; `writtenGrams` y `proposedText` usan `gramsFromText`/`amountText`; `mainLineText` devuelve **gramos** (`number | null | undefined`) en vez de texto (el formulario lo formatea en la unidad de la línea).
- **GOTCHA**: `parseAmount` rechaza negativos y «3/2»; «1,5» vale. `formatNumber` sin punto de millar (rule 37).
- **VALIDATE**: `npx vitest run src/lib/mealUnits.test.ts src/lib/mealMains.test.ts`.

| Test | Input | Expected |
|---|---|---|
| aguacate (ración 200 g), 50 g | `fieldUnit` | `{aguacate, 200}`, texto «¼» |
| yogur 125 g, 250 g | | «2», `= 250 g` |
| arroz (sin ración, paquete 1 kg), 250 g | | `null` (gramos) |
| tomate (ración 150 g), 100 g | | `null` (no es ¼) |
| «1/2», «½», «0,5» con aguacate | `gramsFromText` | 100 |
| «-1», «abc», «1/0» | | `null` |

### Task 2.2: `src/lib/mealByEye.ts` (Codex)
- **IMPLEMENT**: `BY_EYE_FIELD_MIN_KCAL = 40`. `byEyeOfMeal({ entry, catalog, diners, mainFoodIds }): ByEyeItem[]` con `ByEyeItem = { foodId; name; grams; kcal; field: boolean }`: de `fixedLines(entry, catalog)`, las de alimentos con `stockMode === 'presence'`, `grams !== null`, no `isStaple`; gramos por persona (`basis 'batch'` → ÷ `max(1, diners)`); `kcal = macrosOfGrams(food, grams).kcal`; `field = line.counts && kcal >= 40` (si no cuenta en kcal, campo inútil). Excluye los `mainFoodIds` (las principales «a ojo» ya tienen campo en `MainsEditor`). `finishableFoods(view, meal, eaters): string[]`: ids `presence` de las opciones de quienes comen (fijos y principales), sin repetir, en orden de nombre.
- `mealIntake.ts`: sin cambios de firma; lo «a ojo» con campo entra por los `extras` de `actualMealMacros` creados en la Parte 1 (T1.5).
- **VALIDATE**: tests: espinacas 50 g (12 kcal) → línea; aguacate 60 g (96 kcal, cuenta) → campo; frutos secos que no cuentan → línea; tanda ÷ comensales.

### Task 2.3: Presencia en el día (Sonnet)
- `fetchDayData` añade `fetchFoodPresence(householdId)` al `Promise.all` y `presence: Map<string, FoodPresence>` en `DayData` (si falla, mapa vacío, como el stock); `DayView.presence`. Actualizar `src/test/dayData.ts` y los tests que construyen `DayData` a mano.

### Task 2.4: Unidades en el formulario (E) (Sonnet)
- `toLine` (`mealConsumption.ts`) añade `fieldUnit: fieldUnit(food, quantity)` a las líneas en gramos (no a `servings`). En `ConfirmMealForm` todo texto de línea está en su unidad: `textOf` = `writtenOf(line) ?? amountText(culillos.baseOf(line), line.fieldUnit)`; `parsed` y `invalidKeys` con `gramsFromText`; `useCulillos.currentOf` y `PlanStockCard.written` igual; `mains.lineText` formatea los gramos de `mainLineText` con `amountText(…, line.fieldUnit)`. `LineRow`: con `fieldUnit`, unidad con `unitLabel` y `= N g` debajo (como `MainsEditor`), y sin el `hint`.
- **GOTCHA**: los tests de `ConfirmMealPage.test.tsx` que escriben gramos en alimentos con unidad de ración tienen que escribir unidades: revisar uno a uno, no cambiar los fixtures para esquivarlo. `allocationText`/`stockPerLine` siguen en gramos.
- **VALIDATE**: test: yogur propuesto 125 g sale «1 yogur · = 125 g»; escribir «2» manda 250 g a `confirm_meal`.

### Task 2.5: «Se acabó» (F) (Sonnet)
- `ByEyeList.tsx` dentro de «¿Cómo fue?» (tras los paneles, solo si alguien come el plan): título «A ojo», una fila por `finishableFoods` que esté «hay» (`isPresent`): «{Nombre} · a ojo» en `text-body`/`text-muted-foreground` y botón `variant="outline"` «Se acabó» (`aria-label` «Se acabó {nombre}»); marcado, la fila dice «Se acabó» y el botón pasa a «Deshacer». Estado `finished: Set<string>` en el formulario → `finished` en `confirmMeal`/`replaceMealConfirmation`.
- Los `ByEyeItem` con `field` salen como campo en el `MainsEditor` de cada persona (`kcalOnly: 'byEye'`, nota existente «va «a ojo»»), en su unidad (`fieldUnit`), y cuentan en `macrosOf` vía `extras`; se guardan en `detail.mains` con clave `byeye:<foodId>`.
- **GOTCHA**: «Se acabó» es de la casa, no de la persona: una sola fila por alimento aunque coman dos. Deshacer la confirmación **sí** devuelve el «hay» (decisión 2). Al editar, la lista arranca con las marcas guardadas.
- **VALIDATE**: test: marcar «Se acabó» en espinacas → `confirm_meal` recibe `finished: [id]`; aguacate 60 g con campo «¼» → kcal de la cabecera cambian al escribir «½».

### Task 2.6: Cierre de la Parte 2
- E2E: ampliar el test nuevo de `consumption.spec.ts` (o `today.spec.ts` si la dieta de prueba trae algo `presence`; si no, añadir uno al fixture `src/test/fixtures/dieta-hoy.json` como fijo) con «Se acabó» → en «Stock» sale «no hay».
- 390 px claro/oscuro + `/impeccable critique`.
- Viñeta en `consumo-y-plan.md`: «Confirmar sin fricción, parte 2 (sin migración)»: `mealUnits.ts` (ración con ¼, nunca fracciones de la de compra), textos del formulario en unidad, `mealByEye.ts` (umbral 40 kcal, solo si cuenta en kcal), «Se acabó» en `finished`, `DayView.presence`.
- **Despliegue**: solo fusionar (requiere la Parte 1 ya en producción).

---

# PARTE 3 — La comida se apunta sola (A)
**Migración**: sí (`meal_auto_confirm`). **PR**: `feat(today): auto-confirm plan meals two hours after each person's meal time (phase 32, part 3)`

## Files to Change (Parte 3)
| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261211120000_meal_auto_confirm.sql` | CREATE | Columna, foto, sync, cron |
| `supabase/tests/meal_auto_confirm.test.sql` | CREATE | pgTAP |
| `src/types/database.ts` | UPDATE | `db:types` |
| `src/lib/mealDefaults.ts` (+test) | CREATE | Qué se apuntaría solo (puro) |
| `src/lib/mealDefaultsSync.ts` (+test) | CREATE | Carga hoy y mañana y sube |
| `src/layouts/AppLayout.tsx` | UPDATE | `<MealNeedsSync sync={syncMealDefaults} />` |
| `src/lib/mealLogs.ts` | UPDATE | `autoConfirmed` |
| `src/lib/mealConfirmationText.ts` (+test), `MealConfirmation.tsx`, `ConfirmedPeople.tsx` | UPDATE | «Apuntada sola · Cambiar» |

### Task 3.1: Migración `meal_auto_confirm` (Sonnet)
- **IMPLEMENT**:
  1. `alter table public.meal_logs add column auto_confirmed boolean not null default false`.
  2. `create table private.auto_confirm_config (id boolean primary key default true check (id), since date not null)`; `insert … values (true, (now() at time zone 'Europe/Madrid')::date)`. Comentario: «desde el día en que se aplica: lo anterior sigue en Pendientes (Decisions Log 03-12-2026)».
  3. `public.meal_defaults (household_id uuid references households on delete cascade, plan_date date, meal meal_type, people jsonb not null, lines jsonb not null default '[]', cooked jsonb, basis uuid[] not null default '{}', updated_at timestamptz default now(), primary key (household_id, plan_date, meal))`. `people` = los objetos de persona de `confirm_meal` (`status 'eaten'`, macros, `from_pot`); `basis` = quién tenía registro **real** al calcularla. RLS: `select` para miembros; sin escrituras directas (`revoke all … grant select`).
  4. `public.sync_meal_defaults(hid, from_date, to_date, defaults jsonb) returns void` (`security definer`): miembro; rango ≤ 2 días y `from_date >= current_date - 1`; array ≤ 10; cada elemento con `date` en rango, `meal`, `people` array de 1–2 con `user_id` de la casa, `lines` array ≤ 100, `cooked` objeto o null, `basis` array; error único `invalid_defaults` (`when raise_exception then raise` antes de `when others`). Reemplaza el rango y borra lo de antes de `current_date - 2`.
  5. `private.meal_due_at(hid, uid, d date, m meal_type) returns timestamptz`: hora de `meal_times` (día laborable/fin de semana) o `private.default_meal_time(m)`, en la zona de `notification_settings.time_zone` (por defecto `Europe/Madrid`), **+ 2 h**.
  6. `private.auto_confirm_meals(at_time timestamptz default now()) returns int` (número de registros apuntados): por cada `meal_defaults` con `plan_date` entre `greatest(since, hoy_madrid - 1)` y `hoy_madrid`:
     - `due` = personas de `people` sin `meal_log` y con `meal_due_at(...) <= at_time`; si no hay, siguiente.
     - **Obsoleta**: si hay algún registro con `not auto_confirmed` cuyo `user_id` no está en `basis` → siguiente (alguien confirmó a mano después de calcularla).
     - `pot_taken` = algún registro `from_pot`. Líneas: las de dueño en `due`; las de la comida (`user_id` ausente) y `cooked` solo si `not pot_taken` **y** alguna persona de `due` lleva `from_pot` true; si no, fuera (así no salen dos veces cuando las horas de cada uno caen en pasadas distintas del cron).
     - `begin perform private.confirm_meal_core(hid, d, m, people_due, lines_due, cooked_due, '[]', null); update meal_logs set auto_confirmed = true where … user_id = any(due); n := n + …; exception when others then raise warning 'auto_confirm_meals %/%/%: %', hid, d, m, sqlerrm; end;` — un fallo deja esa comida en «Pendientes» y no para a las demás; el aviso queda en el log de Postgres.
  7. `cron.unschedule('auto-confirm-meals') where exists …; cron.schedule('auto-confirm-meals', '*/15 * * * *', 'select private.auto_confirm_meals()')`.
  8. `replace_meal_confirmation` no cambia: los registros nuevos nacen con `auto_confirmed = false` (editar una «apuntada sola» la convierte en real).
  9. Permisos: privadas sin `execute` para `public, anon, authenticated`; `sync_meal_defaults` para `authenticated`.
- **GOTCHA**: el núcleo con `actor = null` deja `confirmed_by` y `stock_movements.user_id` a null (ambas columnas lo admiten). La hora se compara con `at_time` (parámetro) para poder probarla. Sin Vault ni Edge Function: el cron llama a SQL directo. `confirm_meal_core` sigue limitando a 7 días hacia atrás.
- **VALIDATE**: `npm run db:reset && npm run db:test && npm run db:types`.

pgTAP `meal_auto_confirm.test.sql`:
| Test | Esperado |
|---|---|
| Foto de hoy, comida 14:30, `at_time` 16:29 Madrid | 0 apuntadas |
| Misma, 16:31 | Registro `eaten`, `auto_confirmed`, stock baja, `confirmed_by` null |
| Segunda pasada | 0 (idempotente) |
| Hora propia en `meal_times` (13:00) | Se apunta a las 15:00 |
| Fecha anterior a `since` | No se apunta |
| A confirmó a mano después de la foto (`basis` vacío) | Obsoleta: B no se apunta |
| A apuntada sola a las 16:00 con olla, B a las 16:30 | La olla sale una vez; B `from_pot`, solo sus líneas |
| Foto con un alimento de otra casa | Fallo atrapado, 0 apuntadas, el resto sigue |
| `sync_meal_defaults` de intruso / rango de 5 días | `not_member` / `invalid_defaults` |
| `authenticated` no ejecuta `auto_confirm_meals` | Falso |
| Existe el job `auto-confirm-meals` | `cron.job` lo tiene |

### Task 3.2: `src/lib/mealDefaults.ts` (Codex)
- **IMPLEMENT**: `mealDefaults({ view, date, batches: Map<MealType, BatchContext | null> }): DefaultMeal[]` con `DefaultMeal = { date; meal; logs: MealLog[]; lines: ConsumptionLine[]; cooked: CookedLeftovers | null; basis: string[] }`. Por cada `view.menu` con `needsConfirmation`: `real` = logs reales de esa comida (`view.confirmations`, sin `auto`); `eaters` = personas sin registro real y sin `awayMeals.includes(meal)`; si no hay, nada. `started = real.some(fromPot)`. `proposal = consumptionProposal({ meal, view, eaters, stock: view.stock, batch, date, started })`; `confirmationConsumption({ proposal, plan: lines a su cantidad propuesta, others: [], catalog, place: proposal.batch?.suggested ?? 'fridge', started })`. Logs: `status 'eaten'`, `awaySize null`, `macros = intakeFor('eaten', null, plannedMealMacros(eatingAtHome(view, p, meal), meal, p.menu))`, `fromPot = fromPot.has(id)`. `basis = real.map(userId)`.
- **VALIDATE**: tests con `dayData()`: comida con dos que comen → dos logs y líneas con dueño; uno fuera según el plan → solo el otro; uno ya confirmado con olla → `started`, sin líneas de la comida, `basis` con él; comida libre → nada; con tanda → `cooked`.

### Task 3.3: Sincronización (Sonnet)
- `mealDefaultsSync.ts`: `syncMealDefaults(householdId, today): Promise<Result<null>>`: para hoy y mañana, `fetchDayData` + `buildDayView`; las tandas de cada comida con `fetchBatchPlan` (como `useBatch` en `ConfirmMealPage`); `mealDefaults`; RPC `sync_meal_defaults`. Mismo mensaje de fallo silencioso que `NEEDS_SYNC_FAILED`. Montar `<MealNeedsSync sync={syncMealDefaults} />` en `AppLayout` junto al existente (se dispara al abrir, al volver y 2 s después de `markPlanChanged()`, que la Parte 1 ya llama tras confirmar/editar/deshacer).
- **GOTCHA**: cargar dos días completos es caro: no añadir más horizonte. Test con `supabase` mockeado como `mealNeedsSync.test.ts`.

### Task 3.4: «Apuntada sola · Cambiar» (Sonnet)
- `mealLogs.ts`: `auto_confirmed` en el `select`; `MealLog.autoConfirmed?: true`. `mealConfirmationText.ts`: `logText` → «se apuntó sola» si `autoConfirmed`; `AUTO_CONFIRMED_TEXT = 'Apuntada sola'`; `confirmationSummary` lo usa si todos los registros son `autoConfirmed`. `MealConfirmation`/`ConfirmedPeople`: un registro `autoConfirmed` no ofrece «Deshacer» ni «Editar» sino «Cambiar» → `confirmMealPath(…, { person, edit: true })` (la Parte 1 carga el estado; sin `detail`, parte del plan). `undoQuestion` sin cambios.
- **VALIDATE**: tests de `MealConfirmation` y `mealConfirmationText`.

### Task 3.5: Cierre de la Parte 3
- Prueba manual local: `npm run db:reset`, abrir «Hoy» (sube la foto), `select private.auto_confirm_meals(now() + interval '6 hours')` desde `npx supabase db query` y recargar: «Apuntada sola · Cambiar».
- Viñeta en `consumo-y-plan.md`: «La comida se apunta sola (fase 32, parte 3; migración `meal_auto_confirm`)»: foto `meal_defaults` (la app calcula, el servidor aplica), `basis` y obsolescencia, olla una sola vez, `since`, cron cada 15 min con `at_time`, `auto_confirmed` ≠ `MealLog.auto`, horizonte hoy + mañana, «Pendientes» sin cambios de código (lo apuntado ya tiene registro).
- **Despliegue**: `apply_migration` de `meal_auto_confirm` **el mismo día y justo antes** de fusionar (fija `since`; el cliente pide `auto_confirmed`); `list_migrations`; comprobar `select * from cron.job where jobname = 'auto-confirm-meals'`. Sin Edge Functions.

---

## NOT Building
- Que el servidor calcule raciones o propuestas (se sube la foto calculada por la app).
- Apuntar solas las comidas libres (fase 29) ni lo anterior al despliegue.
- Editar a varias personas a la vez o añadir «también» al editar.
- Reconstruir el `detail` de confirmaciones antiguas desde los movimientos.
- Devolver el «hay» al deshacer o editar una confirmación con «Se acabó».
- «Se acabó» de lo `by_pack` (ya está en «Stock» y en el aviso de abiertos).
- Aviso de «se apuntará sola a las …» en la tarjeta.

## Testing Strategy (resumen; el detalle está en cada tarea)
| Capa | Qué | Dónde |
|---|---|---|
| pgTAP | `confirm_meal` compatible, `replace_meal_confirmation`, `finished`, `sync_meal_defaults`, `auto_confirm_meals` | `meal_edit.test.sql`, `meal_auto_confirm.test.sql` |
| Vitest lógica | `mealDetail`, `mealUnits`, `mealMains`, `mealByEye`, `mealIntake`, `mealDefaults`, `mealConfirmationText` | `src/lib/*.test.ts` |
| Vitest UI | B, C, D, E, F en el formulario; «Editar»/«Cambiar» en la tarjeta | `ConfirmMealPage.test.tsx`, `ConfirmMealMine.test.tsx`, `MealConfirmation` |
| E2E | Editar + ✕ + «Comí otra cosa»; «Se acabó» | `e2e/consumption.spec.ts` |

### Edge Cases Checklist
- [ ] Editar cuando otro móvil deshizo entre medias (`not_found` → recarga)
- [ ] Editar a quien era el único de la olla (vuelve a proponerse olla/tanda)
- [ ] Editar tras ajustar a mano el envase (`confirmation_changed`, nada cambia)
- [ ] ✕ en la única línea y guardar (persona `adjusted`, sin salidas)
- [ ] Unidad «¼» con gramos que no son múltiplo (se queda en g)
- [ ] «Se acabó» de un alimento ya «no hay» (no sale)
- [ ] Dos personas con horas distintas: la olla sale una vez
- [ ] Persona sin objetivo: se apunta con macros null (decisión 6)
- [ ] Cambio de hora (marzo/octubre): `meal_due_at` en `timestamptz`

---

## Validation Commands
```bash
npm run typecheck && npm run lint
npm test && npm run test:coverage        # ≥ 80 %
npm run db:reset && npm run db:test      # pgTAP (Docker Desktop arrancado; si la base local está ocupada por otra sesión, pila aparte en 573xx)
npm run db:types && git diff --stat src/types/database.ts
npm run build                            # tsc -b + precache
npx playwright test e2e/consumption.spec.ts e2e/today.spec.ts e2e/pending.spec.ts
```
EXPECT: todo verde en cada parte antes de abrir su PR. Si cambia `.env.local`, parar el `vite preview` del 4173.

### Manual Validation (por parte)
- [ ] 390 px claro y oscuro de `/comida/:date/:meal` (normal, `?como=otra`, `?editar=1`) y de la tarjeta de «Hoy».
- [ ] `/impeccable critique` de la pantalla de confirmar.
- [ ] Parte 3: cron forzado con `at_time` y tarjeta «Apuntada sola · Cambiar».

## Acceptance Criteria
- [ ] Parte 1: corregir una comida confirmada no obliga a rehacer ajustes; quitar el yogur cuesta un toque; «Comí otra cosa» sin pasar por «Confirmar».
- [ ] Parte 2: «¼ aguacate = 50 g» en el campo; «Se acabó» de las espinacas se guarda con la confirmación, todo o nada.
- [ ] Parte 3: un día normal se queda sin pendientes sin tocar nada; nada anterior al despliegue se apunta solo.
- [ ] Sin errores de tipos ni de lint; tests nuevos para todo lo nuevo; reglas de `consumo-y-plan.md` actualizadas en cada parte.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Foto obsoleta (stock o plan cambiados sin abrir la app) | Media | Media | Resincroniza al abrir/volver/cambiar plan y tras confirmar; `confirm_meal` apunta faltas; `basis` evita pisar lo confirmado a mano |
| Nadie abre la app en 2 días → no hay foto | Baja | Baja | La comida queda en «Pendientes» como hoy (decisión 5) |
| Doble salida de la olla con horas distintas | Media | Alta | Regla «solo con alguien `from_pot` en la llamada y olla no empezada» + pgTAP |
| Romper el cliente viejo al cambiar `confirm_meal` | Baja | Alta | 7.º argumento con valor por defecto; test de 6 args |
| Textos en unidad rompen tests de gramos | Alta | Baja | Revisarlos uno a uno en T2.4 |
| `since` fijado un día antes de fusionar | Baja | Media | Aplicar la migración el mismo día de fusionar |
| Fallo silencioso del cron | Media | Media | `raise warning` por comida; la comida queda en «Pendientes» |

## Decisiones de producto (03-12-2026, cerradas; no preguntar)
1. ✕ en un fijo o batido: **sí** resta sus kcal (si cuenta en kcal).
2. Deshacer o editar una confirmación con «Se acabó»: **sí, vuelve a «hay»** (decisión del usuario 1). La confirmación guarda qué alimentos pasó a «no hay» y cuál era su estado anterior (con su `list_week`), p. ej. en `meal_confirmations` o en `meal_logs.detail` (`finished: [{food_id, prev_list_week}]`); `private.undo_person`/deshacer a la última persona lo restaura con la misma lógica que `set_food_presence(..., true, prev_list_week)`, y `replace_meal_confirmation` restaura y vuelve a aplicar lo nuevo, todo o nada. Al editar, la marca «Se acabó» aparece puesta con lo guardado. Si entretanto alguien marcó «hay» (p. ej. compró), deshacer no lo toca (solo restaura si sigue en «no hay» por esa confirmación). Tests pgTAP de ida y vuelta.
3. La tanda se cocina sola al apuntarse sola: **sí**, según el plan (decisión del usuario 1); las sobras van al sitio sugerido.
4. Si el cron no corre, recupera ayer y hoy.
5. Horizonte de lo que sube la app: hoy y mañana; lo que no se suba queda en «Pendientes» como ahora.
6. Persona sin objetivo: se apunta sola (stock; macros null).

## Notes
- Orden de despliegue de la fase: Parte 1 (`meal_edit` → fusionar) → Parte 2 (fusionar) → Parte 3 (`meal_auto_confirm` → fusionar). En cada migración: `apply_migration` con el nombre sin fecha, `list_migrations`, y después fusionar; nunca `npx supabase db push`.
- La 29 y la 33 van detrás: reutilizarán la foto (`mealDefaults`) y `replace_meal_confirmation` en vez de mecanismos propios.
- Confidence score: 7/10 para implementar en una pasada (lo más incierto: la regla de la olla en el cron y el volumen de tests a reescribir por las unidades).
