# Plan: Fase 29 — Cómo fue la comida libre

## Summary
La tarjeta de una comida libre en «Hoy» ofrece «¿Cómo fue?» con **Ligera · Normal · Copiosa** por persona, como «Fuera». Sin marcar cuenta como normal (ya lo hace `freeMealIntake`, derivado al leer) y nunca sale en «Pendientes» ni la apunta el cron. Marcar ligera o copiosa guarda una confirmación **sin stock** con el estado nuevo `free` en `meal_status` (con `away_size` y los macros escalados por `AWAY_FACTOR`) por las RPC que ya existen (`confirm_meal`, `replace_meal_confirmation`, `undo_meal_confirmation`); volver a «Normal» deshace el registro. **N2, una sola parte**, migración pequeña `meal_free` (enum + CHECK; no se redefine ninguna función).

## User Story
Como persona de la casa, quiero decir de dos toques que la cena libre del sábado fue copiosa (o ligera), para que las kcal de mi día reflejen lo que de verdad comí, sin tener que apuntar nada si fue normal.

## Problem → Solution
Hoy una comida libre cuenta siempre como «normal» (su parte del objetivo) desde su hora de confirmar y no hay forma de decir otra cosa: `needsConfirmation` la descarta y la tarjeta solo dice «Come lo que quieras…». → Píldoras «¿Cómo fue?» en la tarjeta; la marca se guarda como `meal_logs.status = 'free'` + `away_size`, `dayIntake` la cuenta y `freeMealIntake` deja de derivar la «normal» de quien tiene registro.

## Metadata
- **Complexity**: Medium (N2)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 29 — Cómo fue la comida libre (apartado «Phase 29», ola J de «Parallelism Notes», Decisions Log «Comida libre (29, 28-11-2026)»)
- **Rama**: `feat/fase29-comida-libre` (desde `origin/master`, `d16bee8`)
- **Migración**: `supabase/migrations/20261213120000_meal_free.sql` (nombre en producción: `meal_free`)
- **Estimated Files**: ~16

## Decisiones ya tomadas en el PRD (no preguntar)
- Ligera · normal · copiosa como «Fuera», con `AWAY_FACTOR` 0,75 / 1 / 1,5 (`src/lib/mealIntake.ts`).
- Sin marcar = normal, derivada al leer con `freeMealIntake` (se reutiliza, no se recalcula).
- No aparece en «Pendientes». Guardar es una confirmación sin stock y se puede deshacer. Por persona (25).
- Reutiliza lo de la 32 (`replace_meal_confirmation`, núcleo `private.confirm_meal_core`), sin mecanismo propio.

## Decisiones de arquitectura (tomadas en este plan)
1. **Estado nuevo `free` en `meal_status`, no `away` con una marca.** Motivos:
   - El registro se describe solo: la fase 38 («en qué tipo de día se falla: dieta, fuera, libre») y cualquier informe distinguen «libre» de «fuera» sin cruzar con `diet_slots.is_free` del día (que además depende de la semana de rotación y de `diet_week_shifts`).
   - `away` ya tiene lecturas con significado propio («Fuera» en la cabecera plegada, `allLogged(done, 'away')`, `AUTO_AWAY_TEXT`, `CHOICE_OF_STATUS`, `resolve_meals`). Reutilizarlo obligaría a meter `entry.isFree` en todas ellas; con un estado nuevo el `Record<MealStatus, …>` de TypeScript señala cada sitio que hay que tocar.
   - Coste mínimo: **el servidor ya lo admite** salvo el CHECK. `private.confirm_meal_core` (última versión en `20261212140000_meal_by_eye.sql`) convierte el estado con `::public.meal_status`, trata como «come» solo `eaten`/`adjusted`/`other` (comparado como texto) y para cualquier otro no admite líneas, `cooked` ni `finished` y deja `from_pot = false`. Así que `free` se comporta como `away` sin redefinir el núcleo, `confirm_meal`, `replace_meal_confirmation` ni `undo_meal_confirmation`. Solo hay que ampliar `meal_logs_away_size` (`(status = 'away') = (away_size is not null)`, de `20261114130000_meal_confirmations.sql:46`) a `away` **o** `free`.
2. **RPC**: sin registro → `confirm_meal`; con registro `free` de otro tamaño → `replace_meal_confirmation`; volver a «Normal» → `undo_meal_confirmation` (la «normal» siempre es derivada: «solo se guarda lo que se cambia»). Las tres ya tienen el plazo de 7 días y la comprobación de miembro.
3. **El cron no la apunta, y no hace falta tocarlo** (comprobado): `private.auto_confirm_meals` (`20261211120000_meal_auto_confirm.sql:142-218`) solo aplica filas de `meal_defaults`; `mealDefaults.ts:31` descarta lo que no `needsConfirmation` (las libres) y `sync_meal_defaults` (`:102`) rechaza todo estado que no sea `eaten`. Una libre nunca entra en la foto, así que el cron nunca la toca; sin marcar sigue contando como normal al leer. `undo_meal_confirmation` deja una fila en `private.auto_confirm_skips` para esa comida y persona: inocua (nunca hay foto de una libre) y se limpia sola a los 2 días.
4. **`resolve_meals` no admite `free`** (sigue `away`/`skipped`/`unrecorded`): las libres no salen en el rango ni en «Resolver las comidas pendientes del día» (`mealRange.ts` filtra con `needsConfirmation`). Un pgTAP lo deja fijado.
5. **Macros guardados** = `intakeFor('free', size, plannedMealMacros(person, meal, menu))`, la misma base que `freeMealIntake` (menú de la casa). Sin objetivo → macros `null` (se guarda la marca igual, como «Fuera»).
6. **No hay doble cuenta**: `freeMealIntake` recibe las confirmaciones y se salta las comidas libres en las que la persona ya tiene registro (lo cuenta `dayIntake`). `eatenOn` ya las tiene: solo cambia la llamada interna.
7. **Registro ajeno en una libre** (p. ej. la comida dejó de ser libre o al revés tras cambiar la dieta, con un `eaten` guardado): la tarjeta no ofrece píldoras para esa persona y enseña lo guardado con el pie de siempre (`MealConfirmation`, con su «Deshacer»). `freeMarkOf` lo distingue (`kind: 'other'`).
8. **Desde cuándo**: las píldoras salen cuando `isConfirmable(date, meal, now)` (desde 30 min antes de su hora y hasta 7 días atrás, igual que el servidor). Antes, solo el texto de hoy. Pasados 7 días, lo guardado se enseña en solo lectura.

---

## UX Design (lectura P0: `DESIGN.md` §«Patrones aprobados (04-12-2026)», «Comidas plegables en "Hoy"», «Prohibido»; `PRODUCT.md` §«Voz»)

### Antes
```
┌ Cena · 21:30 ─────────────── ⌄ ┐
│ Comida libre                    │
│ Come lo que quieras: esta comida│
│ no cuenta en el reparto.        │
└─────────────────────────────────┘
```

### Después («Mi día», 390 px)
```
┌ Cena · 21:30 ─────────────── ⌄ ┐   plegada: «Comida libre · copiosa» si está marcada
│ Comida libre                    │
│ Come lo que quieras: esta comida│
│ no cuenta en el reparto.        │
│ ┌ ¿Cómo fue? ───── ≈ 1.050 kcal┐│   panel surface-tint (rounded-inner, p-2.5)
│ │ (Ligera) (Normal) (✓Copiosa) ││   Pills 36 px / 44 px táctil, aria-pressed
│ │ Sin marcar cuenta como normal.││   Label ink-muted
│ └───────────────────────────────┘│
└─────────────────────────────────┘
```

### Después («Casa», dos personas: una debajo de otra)
```
│ ┌ ● usuario 1 ─────────── ≈ 1.050 kcal┐│
│ │ (Ligera) (Normal) (✓Copiosa)   ││
│ └────────────────────────────────┘│
│ ┌ ● Ana ───────────── ≈ 610 kcal ┐│
│ │ (Ligera) (✓Normal) (Copiosa)   ││
│ └────────────────────────────────┘│
│ Sin marcar cuenta como normal.    │
```

### Interaction Changes
| Touchpoint | Antes | Después | Notas |
|---|---|---|---|
| Tarjeta de comida libre (desde su hora, ≤ 7 días) | Solo texto | Panel «¿Cómo fue?» con `Pills` por persona visible; «Normal» elegida si no hay registro | Un toque guarda. Éxito: plegada → abrir (1) + «Copiosa» (2) |
| Elegir Ligera/Copiosa | — | Guarda al momento (`confirm_meal` o `replace_meal_confirmation`); la píldora cambia al instante y el grupo queda `aria-busy` mientras guarda | Sin botón «Guardar» |
| Elegir Normal con marca | — | `undo_meal_confirmation`: vuelve a lo derivado | Sin pregunta: no hay stock que devolver |
| Kcal del panel | — | «≈ N kcal» del tamaño elegido, Label tabular a la derecha; «Sin objetivo» si no hay | Cambia al elegir |
| Cabecera plegada | «Comida libre» | «Comida libre · copiosa» / «· ligera» si todos los que se ven tienen la misma marca no normal | Sin `CircleCheck` ni sello: no es una comida «hecha» |
| Barra de «Hoy» (`DaySummary`) | Libre siempre normal | Suma lo marcado | Tras recargar el día |
| Error al guardar | — | Texto `role="alert"` bajo el panel y vuelve la píldora anterior; `already_confirmed`/`not_found` recargan el día | Mensajes de `catalogErrorMessage` |
| Pasados 7 días | — | Línea de solo lectura «● usuario 1 · copiosa · 1.050 kcal» (sin píldoras) | Mismo formato que `ConfirmedLines` |

Tokens y piezas: `Pills` (`src/components/Pills.tsx`, variante `pills`, 3 opciones con tic), `PersonDot`, panel `rounded-inner bg-secondary p-2.5`, texto `text-label text-muted-foreground`, cifras `tabular-nums`. Nada de hex ni `<select>`. Las tarjetas de persona van **una debajo de otra** (tres píldoras no caben en media pantalla a 360 px).

Textos (español, voz de `PRODUCT.md`): título del panel «¿Cómo fue?»; `aria-label` del grupo «Cómo fue tu cena libre» (quien mira) o «Cómo fue la cena libre de Ana»; nota «Sin marcar cuenta como normal.»; opciones «Ligera», «Normal», «Copiosa» (mismas que `SIZE_OPTIONS` de `PersonPanel.tsx`).

---

## Mandatory Reading
| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 327–354 | Patrones aprobados, plegables, prohibido |
| P0 | `.claude/rules/consumo-y-plan.md` | 33, 40, 46, 48, «Patrones aprobados» | Fuera derivado, barra de «Hoy» y `freeMealIntake`, 32 parte 1 y 3 |
| P0 | `supabase/migrations/20261212140000_meal_by_eye.sql` | 42–138 | `private.confirm_meal_core` (última versión): cómo trata un estado que no come |
| P0 | `supabase/migrations/20261114130000_meal_confirmations.sql` | 11–47 | `meal_status`, `away_size`, CHECK `meal_logs_away_size` |
| P0 | `supabase/migrations/20261127120000_meal_other.sql` | 1–8 | Patrón `add value` + comparar como texto en la misma transacción |
| P0 | `src/lib/freeMealIntake.ts` (+test) | todo | Se reutiliza y cambia de firma |
| P0 | `src/lib/mealIntake.ts` | 1–24, 62–78 | `AWAY_FACTOR`, `plannedMealMacros`, `intakeFor`, `dayIntake` |
| P0 | `src/pages/today/MealCard.tsx` | 189–380 | `isComplete`, `stamped`, rama `entry.isFree`, `MealConfirmation` |
| P1 | `src/pages/today/PersonPanel.tsx` | 1–90 | `SIZE_OPTIONS`, uso de `Pills` |
| P1 | `src/components/Pills.tsx` | todo | API |
| P1 | `src/lib/mealLogs.ts` | 1–60, 120–200 | `MealLog`, `confirmMeal`, `replaceMealConfirmation`, `undoMealConfirmation` |
| P1 | `src/lib/mealConfirmationText.ts` | 1–120 | `logText`, `SAME_FOR_ALL`, `confirmedText`, `confirmedGroups` |
| P1 | `src/pages/today/UndoMeal.tsx` | todo | Patrón de llamada + error + recarga |
| P1 | `src/pages/TodayPage.tsx` | 135–260 | Cómo se pasan `confirmations` y `onUndone` a `MealCard` |
| P1 | `src/pages/today/DaySummary.tsx` | 85–125 | `eatenOn` |
| P2 | `src/pages/today/ConfirmMealForm.tsx` | 60–80 | `CHOICE_OF_STATUS` (`Record<MealStatus, Choice>`) |
| P2 | `supabase/tests/meal_other.test.sql` | 1–75 | Ayudantes pgTAP a copiar |
| P2 | `e2e/consumption.spec.ts` | 1–100 | `setupHouse`, `page.clock`, importar dieta |

## External Documentation
No hace falta: enum + CHECK + RPC ya existentes, mismos patrones que `meal_other` y `meal_range`.

---

## Patterns to Mirror

### ENUM_NUEVO (misma transacción)
```sql
-- SOURCE: supabase/migrations/20261127120000_meal_other.sql:1-6
-- (se compara como texto: el valor nuevo del enum no se puede usar en la transacción que lo añade)
alter type public.meal_status add value if not exists 'other';
```

### CLIENT_RPC (llamar, error, recargar)
```ts
// SOURCE: src/pages/today/UndoMeal.tsx:22-34
const result = await undoMealConfirmation(householdId, date, meal, userId)
setBusy(false)
if (result.error) {
  setError(result.error.message)
```

### PILLS
```tsx
// SOURCE: src/pages/today/PersonPanel.tsx:68-73
<Pills label={`Cuánto comió ${name} fuera`} value={state.size} options={SIZE_OPTIONS}
  onChange={(size) => onChange({ ...state, size })} />
```

### TEST_LOGICA
```ts
// SOURCE: src/lib/freeMealIntake.test.ts:1-30 (makeDiet + slot(..., { isFree: true }) + buildDayView(dayData(...)))
```

### TEST_PGTAP
Copiar los ayudantes de `supabase/tests/meal_other.test.sql:1-75` (`pg_temp.login`, `pg_temp.hid`, `pg_temp.conf`, `pg_temp.sql_conf`, alta de casa con dos miembros). Cada test es autocontenido.

---

## Reparto
| Orden | Tarea | Quién | Ficheros | Hecho cuando |
|---|---|---|---|---|
| 1 | T1 Migración `meal_free` + pgTAP + tipos | Sonnet | `supabase/migrations/20261213120000_meal_free.sql`, `supabase/tests/meal_free.test.sql`, `src/types/database.ts` | `npm run db:reset && npm run db:test` verde; `db:types` solo añade `"free"` al enum |
| 2 | T2 Lógica pura | Codex | `src/lib/freeMeal.ts` (+test, nuevo), `src/lib/mealIntake.ts` (+test), `src/lib/freeMealIntake.ts` (+test), `src/lib/mealConfirmationText.ts` (+test) | `npx vitest run src/lib/freeMeal src/lib/mealIntake src/lib/freeMealIntake src/lib/mealConfirmationText` verde; cobertura ≥ 80 % de `freeMeal.ts` |
| 3 | T3 Revisión de lo de Codex (`git diff`, tests) | Sonnet | — | Diff revisado |
| 4 | T4 Hook y componente | Sonnet | `src/pages/today/useFreeMealSize.ts`, `src/pages/today/FreeMealSizes.tsx` (+test) | Tests del componente verdes |
| 5 | T5 Integración en «Hoy» | Sonnet | `MealCard.tsx`, `TodayPage.tsx`, `DaySummary.tsx`, `ConfirmMealForm.tsx` | `npm run typecheck && npm run lint && npm test` |
| 6 | T6 E2E | Sonnet | `e2e/consumption.spec.ts` | `npx playwright test e2e/consumption.spec.ts` |
| 7 | T7 Revisión visual y cierre | Sonnet | `DESIGN.md`, `.claude/rules/consumo-y-plan.md`, PRD | 390 px claro/oscuro, `/impeccable critique` |

Codex solo T2 (lógica pura con sus tests), con la firma y la tabla de tests de este plan, **después** de T1 (necesita `'free'` en `MealStatus`). Migraciones, SQL, pgTAP, `database.ts`, commits, push y producción: **nunca Codex**. Un solo escritor por fichero; Codex no toca `DaySummary.tsx` (el cambio de firma de `freeMealIntake` no lo rompe: `eatenOn` mantiene la suya).

---

## Files to Change
| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261213120000_meal_free.sql` | CREATE | `free` en `meal_status` y CHECK de `away_size` |
| `supabase/tests/meal_free.test.sql` | CREATE | pgTAP |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/freeMeal.ts` (+`.test.ts`) | CREATE | Marca de cada persona, macros por tamaño, qué RPC toca, título plegado |
| `src/lib/mealIntake.ts` (+test) | UPDATE | `intakeFor` escala `free` como `away` |
| `src/lib/freeMealIntake.ts` (+test) | UPDATE | Recibe las confirmaciones y se salta lo ya registrado |
| `src/lib/mealConfirmationText.ts` (+test) | UPDATE | Textos de `free` (`Record` exhaustivos) |
| `src/pages/today/useFreeMealSize.ts` | CREATE | Llama a la RPC que toque, estado de guardado y error |
| `src/pages/today/FreeMealSizes.tsx` (+`.test.tsx`) | CREATE | Panel «¿Cómo fue?» |
| `src/pages/today/MealCard.tsx` | UPDATE | Usa el panel en las libres; sin sello ni tic; título plegado; prop `menu` |
| `src/pages/TodayPage.tsx` | UPDATE | Pasa `menu={day.menu}` a `MealCard` |
| `src/pages/today/ConfirmMealForm.tsx` | UPDATE | `CHOICE_OF_STATUS.free` (exhaustivo) |
| `e2e/consumption.spec.ts` | UPDATE | Cena libre copiosa |
| `DESIGN.md`, `.claude/rules/consumo-y-plan.md`, PRD | UPDATE | Cierre |

## NOT Building
- Recalcular el resto del día tras una libre copiosa (como «Fuera»: la libre guarda su parte y no se compensa).
- «{Nombre} también» al marcar la propia (cada uno marca lo suyo; en «Casa» se marcan los dos en la misma tarjeta).
- Marcar una libre antes de su hora («el sábado será copiosa»).
- Libres en «Pendientes», en `resolve_meals` o en el rango.
- Detallar qué se comió (sigue fuera de alcance del PRD).
- Actualizar los macros guardados si después cambia el objetivo (igual que «Fuera»).

---

## Step-by-Step Tasks

### Task 1: Migración `meal_free` + pgTAP + tipos (Sonnet)
- **ACTION**: crear `supabase/migrations/20261213120000_meal_free.sql` (última en el repo: `20261212140000_meal_by_eye.sql`; ninguna rama remota usa fechas posteriores a la fecha de este plan).
- **IMPLEMENT** (SQL completo; no se redefine ninguna función):
```sql
-- Fase 29: cómo fue la comida libre. Estado nuevo `free` en meal_status: una comida libre (diet_slots.is_free)
-- marcada ligera o copiosa. Como `away`, lleva tamaño (away_size), macros escalados y no gasta stock; sin marcar
-- no hay registro y cuenta como normal al leer (src/lib/freeMealIntake.ts).
-- Se escribe con las RPC de siempre: confirm_meal (marcar), replace_meal_confirmation (cambiar el tamaño) y
-- undo_meal_confirmation (volver a normal). private.confirm_meal_core (20261212140000_meal_by_eye.sql) ya trata
-- como «no come» todo estado que no sea eaten/adjusted/other (sin líneas, cooked ni finished; from_pot false), así
-- que no se redefine. resolve_meals no lo admite (solo away/skipped/unrecorded) y el auto-apunte
-- (private.auto_confirm_meals) no lo toca: meal_defaults solo lleva comidas que piden confirmación y
-- sync_meal_defaults solo admite 'eaten'.
alter type public.meal_status add value if not exists 'free';

-- El tamaño va con «Fuera» y con «Libre». Se compara como texto: el valor nuevo del enum no se puede usar en la
-- transacción que lo añade.
alter table public.meal_logs drop constraint meal_logs_away_size;
alter table public.meal_logs add constraint meal_logs_away_size
  check ((status::text in ('away', 'free')) = (away_size is not null));
```
- **GOTCHA**: no escribir `status in ('away', 'free')` sin `::text` (convierte `'free'` al enum en la misma transacción → `unsafe use of new value`). Comprobar con `grep -n "meal_logs_away_size" supabase/migrations/*.sql` que ninguna migración posterior a `20261114130000` cambió el CHECK (a fecha del plan, ninguna).
- **pgTAP** `supabase/tests/meal_free.test.sql` (ayudantes de `meal_other.test.sql`; usuario 1 `1111…`, pareja `2222…`; fecha `current_date - 1`, comida `dinner`):

| # | Test | Esperado |
|---|---|---|
| 1 | `confirm_meal` del usuario 1 `{status:'free', away_size:'heavy', kcal:900, protein:40, carbs:90, fat:35}` | `lives_ok` |
| 2 | Su `meal_logs` | `status::text = 'free'`, `away_size = 'heavy'`, `kcal = 900`, `from_pot = false` |
| 3 | Ninguna salida de stock de esa fecha y comida | `count(stock_movements) = 0` |
| 4 | `free` sin `away_size` | `throws_ok … 'invalid_confirmation'` |
| 5 | `free` con una línea de stock (`pg_temp.line(pollo, 100)`) | `throws_ok … 'invalid_confirmation'` (nadie come) |
| 6 | `eaten` con `away_size` | `throws_ok … 'invalid_confirmation'` (el CHECK sigue valiendo para el resto) |
| 7 | `replace_meal_confirmation` del usuario 1 a `light`, `kcal 450` | `lives_ok`; `away_size = 'light'`, `kcal = 450` |
| 8 | Logueada la pareja: `confirm_meal` de **la suya** `heavy` y `replace_meal_confirmation` de **la del usuario 1** a `heavy` | `lives_ok` las dos (cualquier miembro edita lo de cualquiera, por persona); dos logs `free` |
| 9 | `undo_meal_confirmation(hid, fecha, 'dinner', usuario 1)` | `lives_ok`; ya no hay log del usuario 1 y el de la pareja sigue |
| 10 | Deshacer a la pareja | No queda `meal_confirmations` de esa comida |
| 11 | `resolve_meals` con `{status:'free', away_size:'heavy'}` | `throws_ok … 'invalid_range'` |
| 12 | `confirm_meal` de `free` con fecha `current_date - 8` | `throws_ok … 'invalid_confirmation'` (plazo de 7 días) |

- **VALIDATE**: `npm run db:reset && npm run db:test`; `npm run db:types` y `git diff src/types/database.ts` (solo `"free"` en `meal_status`).

### Task 2: Lógica pura (Codex)
Prompt autocontenido para Codex: los ficheros, las firmas y la tabla de tests de esta tarea; «hecho» = el comando de la tabla «Reparto» en verde. No tocar nada fuera de estos ocho ficheros.

**2a. `src/lib/mealIntake.ts`** — `intakeFor`: `free` escala como `away`:
```ts
// «Fuera» y «Libre» se estiman ligera / normal / copiosa sobre lo planificado.
if (status === 'away' || status === 'free') return scaleMacros(planned, AWAY_FACTOR[awaySize ?? 'normal'])
```
Tests nuevos en `mealIntake.test.ts`: `intakeFor('free', 'heavy', m)` = m × 1,5; `'light'` × 0,75; `null` → × 1; `planned` null → null.

**2b. `src/lib/freeMealIntake.ts`** — nueva firma (la de `eatenOn` no cambia):
```ts
export function freeMealIntake(
  view: Pick<DayView, 'menu' | 'people'>,
  confirmations: MealConfirmation[],
  date: string,
  now: Date,
  userId: string,
): Macros | null
// dentro del flatMap, tras confirmStarted:
// Con registro (la marcó ligera o copiosa, o hay otro registro): ya lo cuenta dayIntake.
if (hasLog(confirmations, date, entry.meal, userId)) return []
```
`hasLog` de `@/lib/pendingMeals`. `eatenOn` pasa `confirmations`. Actualizar el comentario de cabecera (quitar «la fase 29 añadirá…»). Tests: los existentes con `[]` como confirmaciones; nuevo «con un registro `free` de esa comida no deriva la normal»; nuevo «`eatenOn` con la libre marcada copiosa = sus macros guardados + el resto, sin sumar la normal».

**2c. `src/lib/freeMeal.ts`** (nuevo):
```ts
import type { MenuEntry } from '@/lib/dayMenu'
import type { DayPerson } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import { intakeFor, plannedMealMacros } from '@/lib/mealIntake'
import type { AwaySize, MealConfirmation, MealLog } from '@/lib/mealLogs'
import type { Macros } from '@/lib/nutrition'

// Cómo está la comida libre de una persona: sin registro (cuenta como normal), marcada, u otro registro guardado
// (p. ej. la comida dejó de ser libre después de confirmarla): ese no se toca desde aquí.
export type FreeMark =
  | { kind: 'derived' }
  | { kind: 'marked'; size: AwaySize }
  | { kind: 'other'; log: MealLog }

export function freeMarkOf(confirmation: MealConfirmation | undefined, userId: string): FreeMark
// log = confirmation?.logs.find((item) => item.userId === userId && !item.auto)
// sin log → derived; status 'free' → marked (awaySize ?? 'normal'); otro → other

// El tamaño que enseñan las píldoras; null si hay otro registro.
export function shownSize(mark: FreeMark): AwaySize | null

// Lo que cuenta esa libre con ese tamaño: su parte del objetivo (la de freeMealIntake) escalada. Sin objetivo, null.
export function freeMealMacros(person: DayPerson, meal: MealType, menu: MenuEntry[], size: AwaySize): Macros | null
// = intakeFor('free', size, plannedMealMacros(person, meal, menu))

// Qué hay que hacer al elegir un tamaño.
export type FreeSizeChange =
  | { kind: 'none' }
  | { kind: 'confirm'; log: MealLog }
  | { kind: 'replace'; log: MealLog }
  | { kind: 'undo' }

export function freeSizeChange(mark: FreeMark, size: AwaySize, userId: string, macros: Macros | null): FreeSizeChange
// other → none; mismo tamaño que el actual (derived = 'normal') → none;
// 'normal' → marked ? undo : none;
// ligera/copiosa → { kind: marked ? 'replace' : 'confirm', log: { userId, status: 'free', awaySize: size, macros, fromPot: false } }

// Cabecera plegada: «Comida libre», o «Comida libre · copiosa» si todos los que se ven la marcaron igual y no normal.
export function freeMealTitle(marks: FreeMark[]): string
```
Reutilizar `SIZE_TEXT` de `mealConfirmationText.ts` (exportarlo allí) para «ligera»/«copiosa»; no duplicar.

Tests `src/lib/freeMeal.test.ts`:
| Caso | Esperado |
|---|---|
| `freeMarkOf` sin confirmación / sin log de esa persona | `derived` |
| Log `free` `heavy` | `marked`, `heavy` |
| Log `free` sin `awaySize` | `marked`, `normal` |
| Log `eaten` | `other` |
| Log `auto: true` (derivado) | `derived` (se ignora) |
| `shownSize` de los tres | `'normal'`, el tamaño, `null` |
| `freeMealMacros` copiosa | `plannedMealMacros` × 1,5 (con `buildDayView` de una cena libre, como `freeMealIntake.test.ts`) |
| `freeMealMacros` sin objetivo | `null` |
| `freeSizeChange(derived, 'normal')` | `none` |
| `freeSizeChange(derived, 'heavy', u, m)` | `confirm` con `status 'free'`, `awaySize 'heavy'`, `macros m`, `fromPot false` |
| `freeSizeChange(marked heavy, 'light')` | `replace` con `light` |
| `freeSizeChange(marked heavy, 'heavy')` | `none` |
| `freeSizeChange(marked heavy, 'normal')` | `undo` |
| `freeSizeChange(other, 'heavy')` | `none` |
| `freeMealTitle([])`, `[derived]`, `[marked normal]` | «Comida libre» |
| `[marked heavy]`, `[marked heavy, marked heavy]` | «Comida libre · copiosa» |
| `[marked heavy, derived]`, `[marked light, marked heavy]` | «Comida libre» |

**2d. `src/lib/mealConfirmationText.ts`** — `export const SIZE_TEXT`; `logText`: `case 'free': return \`comida libre (${SIZE_TEXT[log.awaySize ?? 'normal']})\``; `SAME_FOR_ALL.free = 'Comida libre'`; `confirmedText`: `free: \`libre (${SIZE_TEXT[…]})\``. Tests: `logText` y `confirmedGroups` con un log `free` `heavy`.

### Task 3: Revisión de lo de Codex (Sonnet)
`git diff` de los ocho ficheros, `npx vitest run src/lib`, y comprobar que no tocó nada más. Corregir aquí si hace falta (un solo escritor: Codex ya terminó).

### Task 4: Hook y componente (Sonnet)
**`src/pages/today/useFreeMealSize.ts`**:
```ts
// Guarda el tamaño de una comida libre de una persona con la RPC que toque; null en `saving` si no guarda nada.
export function useFreeMealSize(householdId: string, date: string, meal: MealType, onSaved: () => void): {
  choose: (userId: string, change: FreeSizeChange, size: AwaySize) => Promise<void>
  pending: Record<string, AwaySize>   // lo elegido mientras guarda (la píldora cambia al instante)
  saving: string | null               // userId que guarda
  error: string | null
}
```
- `confirm` → `confirmMeal(householdId, { date, meal, logs: [change.log], lines: [], cooked: null })`; `replace` → `replaceMealConfirmation` con lo mismo; `undo` → `undoMealConfirmation(householdId, date, meal, userId)`; `none` → nada.
- Éxito: `onSaved()` (es `day.reload`, que no vacía la pantalla); `pending` de esa persona se borra cuando llega la confirmación nueva (o al terminar `onSaved`).
- Error: `error = result.error.message`, se borra `pending` (vuelve la píldora anterior) y `onSaved()` también si el mensaje es el de `already_confirmed` o `not_found` (otro móvil cambió la comida: recargar). Nunca tragar el error.
- Un guardado a la vez (`saving !== null` → las píldoras de todos quedan deshabilitadas vía `aria-busy` en el grupo y se ignoran los toques).

**`src/pages/today/FreeMealSizes.tsx`**:
```ts
type Props = {
  entry: MenuEntry            // la libre
  menu: MenuEntry[]           // menú de la casa del día (para plannedMealMacros)
  people: DayPerson[]         // quienes se ven
  mine: boolean               // «Mi día»: habla en segunda persona
  confirmation: MealConfirmation | undefined
  date: string
  now: Date
  householdId: string
  onChanged: () => void
}
```
- Por persona visible: `mark = freeMarkOf(confirmation, id)`. Si `mark.kind === 'other'`, esa persona no sale aquí (la tarjeta enseña su registro con `MealConfirmation`; ver T5).
- Si `isConfirmable(date, entry.meal, now)`: con una persona (o «Mi día»), un panel con título «¿Cómo fue?» a la izquierda y «≈ N kcal» a la derecha; con varias, un panel por persona (cabecera `PersonDot` + kcal), uno debajo de otro. `Pills` con `SIZE_OPTIONS` (moverlo a `freeMeal.ts` o exportarlo de `PersonPanel.tsx`; una sola definición), `value = pending[id] ?? shownSize(mark)`, `label` «Cómo fue tu {comida} libre» / «Cómo fue la {comida} libre de {Nombre}» (`MEAL_LABEL[meal].toLowerCase()`). kcal = `freeMealMacros(person, meal, menu, value)?.kcal`; sin objetivo, «Sin objetivo». Debajo, una vez, «Sin marcar cuenta como normal.» (Label `ink-muted`). Error: `<p role="alert">`.
- Si no es confirmable y ya pasó (`confirmStarted` y > 7 días) y hay marcas: una línea de solo lectura por grupo como `ConfirmedLines` («● usuario 1 · libre (copiosa) · 1.050 kcal»; reutilizar `ConfirmedLines` con los logs `free`). Antes de su hora: nada.
- Tests `FreeMealSizes.test.tsx` (`vi.mock('@/lib/mealLogs')`, vista con `buildDayView` + cena libre como en `freeMealIntake.test.ts`, `now` = 22:00 del día):

| Caso | Esperado |
|---|---|
| Sin registro | «Normal» `aria-pressed=true`; kcal = parte del objetivo |
| Toque en «Copiosa» | `confirmMeal` con log `{status:'free', awaySize:'heavy', macros ×1,5, fromPot:false}`, `lines: []`, `cooked: null`; `onChanged` llamado |
| Con log `free heavy`, toque en «Ligera» | `replaceMealConfirmation` con `light` |
| Con log `free heavy`, toque en «Normal» | `undoMealConfirmation(hid, fecha, 'dinner', userId)` |
| Error de la RPC | `role="alert"` con el mensaje; vuelve «Normal» |
| Antes de su hora (20:00) | Sin píldoras |
| Dos personas (vista casa) | Dos grupos con nombre; cada uno guarda solo lo suyo |
| Persona con log `eaten` en la libre | No sale su grupo |
| Sin objetivo | «Sin objetivo» y guarda con `macros: null` |

### Task 5: Integración en «Hoy» (Sonnet)
- `MealCard.tsx`:
  - Nueva prop `menu: MenuEntry[]`; `TodayPage.tsx` pasa `menu={day.menu}`.
  - Libre: `const marks = people.map((item) => freeMarkOf(confirmation, item.member.userId))`; `dish` = `entry.isFree ? freeMealTitle(marks) : …` (también el `h2`).
  - `stamped` exige `!entry.isFree`; `MealToggle confirmed={complete && !entry.isFree}` (una libre marcada no lleva tic ni sello: no es una comida «hecha»). `away`/`unrecorded` siguen igual.
  - Cuerpo de la libre: el texto actual «Come lo que quieras: esta comida no cuenta en el reparto.» y debajo `<FreeMealSizes … onChanged={onUndone} />` (renombrar la prop `onUndone` a `onChanged` en `MealCard` si queda más claro; actualizar `TodayPage`).
  - `MealConfirmation` en una libre solo si alguna persona visible tiene `mark.kind === 'other'` (le pasa solo esos logs); si no, no se pinta (así no sale «● usuario 1 · libre (copiosa)» repetido bajo las píldoras).
- `DaySummary.tsx`: sin cambios (usa `eatenOn`, que no cambia de firma). Verificar en su test que una libre marcada copiosa sube «comido».
- `ConfirmMealForm.tsx`: `CHOICE_OF_STATUS.free = 'away'` con comentario «una libre no llega a este formulario (`needsConfirmation`); se pone por ser exhaustivo».
- Buscar con `grep -rn "Record<MealStatus\|\[log.status\]\|log.status ===" src` otros sitios exhaustivos y añadir `free` donde haga falta (el typecheck los señala).
- **VALIDATE**: `npm run typecheck && npm run lint && npm test`.

### Task 6: E2E (Sonnet)
En `e2e/consumption.spec.ts`:
- `setupHouse(page, email, json = DIET_JSON)`; constante `FREE_DINNER_JSON` = `DIET_JSON` parseado con el bloque `"comida": "cena"` pasado a `"libre": true, "opciones": []` (sin tocar el fixture, que usan otros specs).
- Test «cena libre: copiosa sube lo comido y Normal lo devuelve»: `page.clock.setFixedTime(<hoy>T22:00:00)`, `setupHouse(..., FREE_DINNER_JSON)` (elegir opciones si lo pide, como los demás tests), ir a «Hoy», desplegar «Cena», leer la cifra «comido N / M kcal» de la barra, pulsar «Copiosa» (`getByRole('group', { name: /Cómo fue tu cena libre/ })`), esperar `aria-pressed=true` y que «comido» suba; recargar y sigue «Copiosa» y la cabecera plegada dice «Comida libre · copiosa»; pulsar «Normal» y «comido» vuelve a la cifra inicial. En «Pendientes» no sale la cena.
- **VALIDATE**: `npx playwright test e2e/consumption.spec.ts e2e/today.spec.ts e2e/pending.spec.ts` (si cambia `.env.local`, parar el `vite preview` del 4173).

### Task 7: Revisión visual (Sonnet)
- Tarjeta de cena libre a 390 px y 360 px, claro y oscuro, en «Mi día» y «Casa» (seed: `dani@demo.test` / `ana@demo.test`; para tener una libre, importar `FREE_DINNER_JSON` o marcar un bloque libre en una dieta de prueba).
- `/impeccable critique` sobre la tarjeta. Nada se sale por la derecha; píldoras ≥ 44 px táctiles.

---

## Testing Strategy (resumen)
| Nivel | Qué | Dónde |
|---|---|---|
| pgTAP | `free` + `away_size`, sin stock, replace, undo, `resolve_meals` lo rechaza, plazo | `supabase/tests/meal_free.test.sql` |
| Vitest lógica | `freeMeal`, `intakeFor`, `freeMealIntake`/`eatenOn`, textos | `src/lib/*.test.ts` |
| Vitest UI | Panel «¿Cómo fue?» | `src/pages/today/FreeMealSizes.test.tsx`; `DaySummary.test.tsx` (libre copiosa) |
| E2E | Copiosa → sube; Normal → vuelve; no sale en «Pendientes» | `e2e/consumption.spec.ts` |

### Edge Cases Checklist
- [ ] Dos móviles marcan a la vez la misma persona (`already_confirmed` → recarga y aviso)
- [ ] Otro móvil deshizo entre medias y aquí se cambia el tamaño (`not_found` → recarga)
- [ ] Persona sin objetivo (macros null; «Sin objetivo»; `dayIntake` no la cuenta, `freeMealIntake` tampoco: el día no cambia)
- [ ] Libre de hace 8 días: solo lectura
- [ ] Libre con un registro `eaten` de cuando no era libre: se ve como confirmada, sin píldoras
- [ ] Persona con «Fuera» en el plan en una libre (`menuFor` ya la trata como libre): mismas píldoras, se guarda `free`
- [ ] El cron no la apunta: ningún `meal_defaults` de una libre (cubierto por `mealDefaults.test.ts`: añadir un caso si no lo hay)

## Validation Commands
```bash
npm run typecheck && npm run lint
npm test && npm run test:coverage        # ≥ 80 %
npm run db:reset && npm run db:test      # Docker Desktop; si la base local está ocupada por otra sesión, pila aparte en 573xx
npm run db:types && git diff --stat src/types/database.ts
npm run build
npx playwright test e2e/consumption.spec.ts e2e/today.spec.ts e2e/pending.spec.ts
```

## Acceptance Criteria
- [ ] Una cena libre copiosa cuesta 2 toques (abrir la tarjeta + «Copiosa») y sube las kcal del día de esa persona.
- [ ] Sin tocar nada, el día cuenta igual que antes de la fase.
- [ ] «Normal» deshace la marca; nunca sale en «Pendientes» ni la apunta el cron.
- [ ] Por persona en «Casa»; en «Mi día», solo la propia.
- [ ] pgTAP, Vitest y E2E verdes; tipos y lint limpios; cobertura ≥ 80 %.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Doble cuenta (registro `free` + normal derivada) | Media | Alta | `freeMealIntake` salta lo registrado + test de `eatenOn` |
| Algún `switch`/`Record` sobre `MealStatus` sin `free` muestra «se la saltó» | Media | Baja | `Record` exhaustivos; `grep` de T5; test de `logText` |
| Macros guardados obsoletos si cambia el objetivo después | Baja | Baja | Mismo comportamiento que «Fuera»; documentado |
| Migración sin aplicar al fusionar: marcar da `invalid_confirmation` | Baja | Media | Despliegue: migración antes de fusionar |
| `add value` + CHECK en la misma transacción | Baja | Media | Comparar como texto (patrón `meal_other`); `db:reset` lo prueba |

## Cerrar la fase
En la misma PR, antes de fusionar:
- **PRD**: fila 29 a `complete` con el enlace al plan **movido** a `.claude/PRPs/plans/completed/fase29-comida-libre.plan.md` (`git mv`) y al informe si se escribe; en el apartado «Phase 29», nada más.
- **`.claude/rules/consumo-y-plan.md`**: viñeta «Cómo fue la comida libre (fase 29; migración `meal_free`)»: estado `free` (CHECK `away_size` con `away`/`free`), sin redefinir funciones; marcar = `confirm_meal`, cambiar = `replace_meal_confirmation`, «Normal» = `undo_meal_confirmation` (deja una fila inocua en `auto_confirm_skips`); `freeMealIntake(view, confirmations, …)` salta lo registrado; `freeMeal.ts` (`freeMarkOf`, `freeSizeChange`, `freeMealMacros`, `freeMealTitle`); `FreeMealSizes` en `MealCard` sin sello ni tic; `resolve_meals` y el cron no la tocan. Actualizar la viñeta «Barra de "Hoy"» (quitar «la fase 29 pondrá…»).
- **`DESIGN.md`**: en «Comidas plegables en "Hoy"», la libre: «Comida libre · copiosa» plegada, panel «¿Cómo fue?» con `Pills` por persona y sin sello.
- `MEMORY` no se toca desde la rama.

## Despliegue (lo hace la sesión principal)
1. `apply_migration` en producción (proyecto `uweuyuntaatindibplzs`) con el nombre **`meal_free`** (sin fecha) y el SQL del fichero; comprobar con `list_migrations` y `select enum_range(null::public.meal_status)` (debe incluir `free`). Nunca `npx supabase db push`.
2. Sin Edge Functions.
3. Fusionar la PR (Vercel publica el cliente, que manda `status: 'free'`). La migración es compatible con el cliente actual (solo amplía el enum y el CHECK), así que puede aplicarse antes sin prisa.

## Dudas de producto abiertas (no bloquean; por defecto se hace lo de este plan)
1. ¿«Ana también» al marcar la propia en «Mi día», como en confirmar (25B)? Por defecto, no: cada uno marca lo suyo; en «Casa» están los dos.
2. ¿La cabecera plegada debe decir el tamaño («Comida libre · copiosa»)? Por defecto, sí, solo si todos los que se ven coinciden.

## Notes
- Ola J: la 36 (batido según la proteína) también toca «Hoy» y lee lo comido (`eatenOn`): el PRD pide fusionar antes la 29 y rebasar la 36.
- La 38 podrá contar los días con libre copiosa por `meal_logs.status = 'free'` sin cruzar con la dieta.
- Confidence score: 8/10 para una pasada (lo más delicado: no contar dos veces y los sitios exhaustivos sobre `MealStatus`).
