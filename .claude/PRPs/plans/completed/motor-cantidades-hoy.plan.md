# Plan: Motor de cantidades y «Hoy»

## Summary
Quinta fase del PRD: saber cuánto comer en cada comida. Un **motor puro** (sin Supabase, testeado al 100 %) reparte el objetivo diario de cada persona entre las comidas del día, resuelve **a la vez** los gramos de todas las principales de cada plato (proteínas e hidratos con su % y sus macros cruzados), los acota con el **rango por ración** (plato → máximo del alimento → categoría), pasa lo que no cabe a otras comidas del día, añade el **batido de whey** a quien lo tenga activado cuando falta proteína y **redondea** a pasos prácticos por alimento. La pestaña **«Hoy»** muestra, para el día elegido, cada comida con los gramos de los dos lado a lado, kcal y macros por persona, lo fijo, el batido y lo que falte; desde cada comida se abre la **ficha de cocina** (ingredientes sumados para los dos, reparto de la olla por porcentaje y pasos breves). Se añaden a la base el paso de ración por alimento y los ajustes por persona (reparto almuerzo/cena y batido).

## User Story
Como miembro de la casa (usuario 1 o su pareja), quiero abrir «Hoy» y ver qué toca en cada comida y cuántos gramos de lo principal le tocan a cada uno, con el batido cuando haga falta, para cocinar y servir sin calcular nada a ojo.

## Problem → Solution
La dieta importada (fase 4) dice qué platos tocan pero no cuánto, y «Hoy» es un marcador «Pronto» → `src/lib/` gana un motor de cantidades puro y «Hoy» lo pinta para los dos con la dieta vigente del día (la anterior cubre las comidas antes de `first_meal` del día de inicio), tomando **la primera opción** de cada bloque (la elección de opción es de la fase 6).

## Metadata
- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 5 — Motor de cantidades y «Hoy» (en paralelo con la 6)
- **Estimated Files**: ~34 (≈20 nuevos con tests, 14 modificados)

---

## UX Design

Lectura obligatoria **P0** antes de tocar UI: `DESIGN.md` (sobre todo «Comida (componente de firma)», «Aviso», «The One Ring Rule», «The Name-Beside-Color Rule», «The Tabular Quantity Rule», «The Calabaza Rule») y `PRODUCT.md` (voz: tuteo breve; principios 2 «saber qué toca y cuánto, en un vistazo» y 4 «dos personas, una casa»). Mockup de referencia: `.claude/PRPs/design/propuestas-estilo.html`, líneas 324–364 (pantalla «Hoy»).

Componentes del proyecto a usar: `PageHeader` (título + `subtitle` + `action`), `Card`/`CardTitle`/`CardDescription`, `Badge`, `Button` (`asChild` con `Link` para «Ver ficha»), `PersonDot`, `Loading`, `BackLink`, `Field`, `CheckboxRow`, `Segmented`, `SelectField`, `InviteCode`. Tokens: `rounded-card` (recipiente), `rounded-inner bg-secondary p-2.5` (panel por persona, como `TargetPanel`), `shadow-ahora` (solo la comida que toca ahora; **una por pantalla**), `text-title` (plato), `text-label` (hora/comida, nombres), `text-quantity tabular-nums` con unidad en `<small className="text-label font-normal text-muted-foreground">`, `bg-warning-soft text-warning-foreground` + `TriangleAlert`/`Snowflake` y `role="status"` para avisos («Faltan 15 g de hidratos»), `text-destructive` + `role="alert"` para errores de carga. Iconos Lucide, trazo 1,9: `ChevronLeft`, `ChevronRight`, `CookingPot`, `GlassWater` (batido), `TriangleAlert`. Zonas táctiles ≥ 44 px. Dos personas **siempre lado a lado** (`grid grid-cols-2 gap-2`).

### Before
```
Hoy                                   Más → Perfil            Más → Alimento
┌──────────────────────────────┐      ┌──────────────────┐    ┌──────────────────┐
│ Lunes 2 de noviembre         │      │ Sexo, edad, ...  │    │ Macros, tienda,  │
│ ┌──────────────────────────┐ │      │ Actividad        │    │ máx. por ración, │
│ │ Pronto                   │ │      │ Objetivo         │    │ unidades caseras │
│ │ Aquí verás qué toca…     │ │      │ g/kg proteína…   │    └──────────────────┘
│ └──────────────────────────┘ │      └──────────────────┘
└──────────────────────────────┘
```

### After
```
Hoy  (/  o  /?dia=2026-11-03)                       Ficha de cocina (/ficha/2026-11-03/lunch)
┌──────────────────────────────────────┐             ┌──────────────────────────────────────┐
│ Martes 3 de noviembre        [‹] [›] │             │ ‹ Hoy                                │
│ Semana 1 · Dieta 3 nov               │             │ Lentejas con verduras y pollo        │
│ ┌──────────────────────────────────┐ │             │ Almuerzo · martes 3 nov · para los 2 │
│ │ ● usuario 1     plan 2.180/2.210 kcal│ │             │ ┌ Ingredientes ────────────────────┐ │
│ │ ● Laura      plan 1.610/1.640 kcal│ │             │ │ Pechuga de pollo   275 g          │ │
│ │ ⚠ usuario 1: faltan 15 g de hidratos │ │             │ │   ● usuario 1 175 g · ● Laura 100 g  │ │
│ └──────────────────────────────────┘ │             │ │ Lentejas           130 g          │ │
│ ┌ Desayuno · 8:00 ─────────────────┐ │             │ │   ● usuario 1 70 g · ● Laura 60 g    │ │
│ │ Tostada con tomate y pavo        │ │             │ │ Zanahoria          2 ud           │ │
│ │ Pan integral 1 tostada · Pavo 40 g│ │             │ │ Patata             200 g          │ │
│ │ ● usuario 1 410 kcal  ● Laura 410 kcal│ │            │ │ Cebolla            1 ud (tanda)   │ │
│ └──────────────────────────────────┘ │             │ │ AOVE 2 cucharadas · Ajo · Sal …   │ │
│ ┏ Almuerzo · 14:30 ━━━━━━━━━━━━━━━━┓ │  ← «Ahora»  │ └──────────────────────────────────┘ │
│ ┃ Lentejas con verduras y pollo    ┃ │             │ ┌ Reparto de la olla ──────────────┐ │
│ ┃ ┌ ● usuario 1 ──┐ ┌ ● Laura ────┐   ┃ │             │ │ ● usuario 1 58 % · ● Laura 42 %     │ │
│ ┃ │ Pollo 175g │ │ Pollo  100g │   ┃ │             │ │ Peso de la olla [ 1.850 ] g      │ │
│ ┃ │ Lentej. 70g│ │ Lentej. 60g │   ┃ │             │ │ → usuario 1 1.073 g · Laura 777 g   │ │
│ ┃ │ 690 kcal   │ │ 480 kcal    │   ┃ │             │ └──────────────────────────────────┘ │
│ ┃ │ P52 H68 G16│ │ P34 H52 G12 │   ┃ │             │ ┌ Pasos ───────────────────────────┐ │
│ ┃ └────────────┘ └─────────────┘   ┃ │             │ │ 1. Sofríe la cebolla …            │ │
│ ┃ Fijo: zanahoria 1 ud · patata 100 g┃│             │ │ 2. …                              │ │
│ ┃ [🍲 Ver ficha]                    ┃ │             │ └──────────────────────────────────┘ │
│ ┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛ │             │ Es una orientación: manda la pauta   │
│ ┌ Merienda · 18:00 [🥤 Batido · usuario 1]│            │ de tu nutricionista.                 │
│ │ Yogur con nueces                 │ │             └──────────────────────────────────────┘
│ │ ● usuario 1: + Whey 1 cacito        │ │
│ └──────────────────────────────────┘ │
│ ┌ Cena · 21:30 … ──────────────────┐ │
└──────────────────────────────────────┘

Perfil (sección nueva «Comidas y batido»)        Alimento (2 campos nuevos)
┌──────────────────────────────────────┐         ┌──────────────────────────────────┐
│ Almuerzo [ 55 ] %                     │         │ Paso de ración [   ] g           │
│ La cena se lleva el resto (45 %).     │         │ Vacío: 25 g en proteínas, 10 g … │
│ ☐ Usar el batido de whey              │         │ Ración en unidades [Ninguna ▾]   │
│   Momento [Media mañana | Merienda]   │         │ (ud, lata, cacito… del alimento) │
│   Proteína [Proteína whey ▾]          │         └──────────────────────────────────┘
│   Dosis [ 30 ] g                      │
└──────────────────────────────────────┘
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| `/` (Hoy) | Tarjeta «Pronto» | Resumen del día por persona + una tarjeta por comida con los gramos de los dos | La invitación a la pareja se mantiene arriba si la casa está a medias |
| Navegar días | — | Botones `‹`/`›` (44 px, `aria-label` «Día anterior»/«Día siguiente») → `/?dia=YYYY-MM-DD`; si `dia` es hoy o inválido, sin parámetro | Título = `formatToday(fecha)` |
| «Ahora» | — | Anillo `shadow-ahora` en la primera comida no libre cuya hora (+90 min) aún no ha pasado; solo si el día mostrado es hoy | Horas por defecto (constantes) |
| Ficha de cocina | — | Botón «Ver ficha» en cada comida con plato → `/ficha/:date/:meal` | Ingredientes de los dos, reparto de la olla, pasos |
| Perfil | — | Sección «Comidas y batido» (reparto almuerzo, batido, momento, alimento, dosis) | La edita la propia persona o el admin (`can_edit_person`) |
| Alimento | — | «Paso de ración (g)» y «Ración en unidades enteras» | También en el editor de alimentos nuevos de la importación (vacío por defecto) |
| Sin dieta | — | Tarjeta «Aún no hay dieta para este día» + enlace «Importar dieta» | |
| Persona sin perfil/medida | — | Su panel dice «Falta el perfil»/«Añade una medida» y enlaza a su perfil | Reusar `MISSING_TEXT` de `TargetSummary` |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | all | Tokens, «Comida», «Aviso», reglas con nombre |
| P0 | `PRODUCT.md` | all | Voz y principios |
| P0 | `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md` | 61–85, 169–177, 243–246, 291, 305 | Reglas del cálculo ya decididas (Resolved Questions) |
| P0 | `src/lib/targets.ts` | 1–118 | `DailyTarget`, `targetFor` (entrada del motor) |
| P0 | `src/lib/dishes.ts` | 1–128 | `Dish`, `DishIngredient` (`share`, `minAmount`, `maxAmount`, `basis`, `countsKcal`) |
| P0 | `src/lib/diets.ts` | 1–190 | `Diet`, `DietSlot`, `DietOption`, `DietItem`, `rotationWeekOn`, `dietTimeline`, `formatItem` |
| P0 | `supabase/migrations/20261101140000_diets.sql` | 1–20, 140–170 | Vigencia y semántica de bloques; rango/`share_pct` |
| P0 | `supabase/migrations/20261101120000_profiles.sql` | all | Patrón de perfil, `can_edit_person`, grants por columna |
| P1 | `supabase/migrations/20261101130000_catalog.sql` | 13–31, 147–213 | `foods`, `save_food` (a reemplazar) |
| P1 | `src/lib/foods.ts` | all | `Food`, `FoodDraft`, `validateFoodDraft`, `FOOD_COLUMNS` |
| P1 | `src/lib/profiles.ts` | all | `Profile`, `validateProfile`, `saveProfile`, columnas |
| P1 | `src/lib/nutrition.ts`, `src/lib/dates.ts`, `src/lib/decimal.ts`, `src/lib/dietLabels.ts` | all | Helpers a reutilizar |
| P1 | `src/components/TargetSummary.tsx` | all | Panel por persona y `MISSING_TEXT` |
| P1 | `src/pages/TodayPage.tsx` + test | all | Página a reescribir (conservar invitación y `formatToday`) |
| P1 | `src/pages/ProfilePage.tsx`, `src/pages/profile/ProfileForm.tsx` | all | Dónde enganchar «Comidas y batido» |
| P1 | `src/pages/catalog/FoodFields.tsx`, `FoodFormPage.tsx` | all | Dónde van los campos de paso |
| P2 | `src/lib/diets.test.ts`, `src/lib/profiles.test.ts`, `src/lib/foods.test.ts` | 1–60 | Mock de Supabase (`queryChain`) |
| P2 | `supabase/tests/profiles_rls.test.sql`, `catalog_rls.test.sql` | all | Patrón pgTAP |
| P2 | `e2e/diets.spec.ts`, `e2e/helpers.ts`, `src/test/fixtures/dieta-ejemplo.json` | all | E2E: alta, catálogo inicial, importar |

## External Documentation

No external research needed — feature uses established internal patterns. Único detalle de Postgres: `ON DELETE SET NULL (columna)` con lista de columnas en FK compuestas existe desde PG 15; el proyecto usa PG 17 (`supabase/config.toml`, `major_version = 17`).

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/targets.ts:7-24
export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, high: 1.725 }
export const DEFAULT_PROTEIN_G_PER_KG = 2
const KCAL_PER_G = { protein: 4, fat: 9, carbs: 4 } as const
```
Archivos de lógica en `src/lib/` en camelCase (`dietImport.ts`, `dietProblems.ts`), constantes en `UPPER_SNAKE`, tipos en PascalCase, comentarios breves en español que explican el *porqué*.

### ERROR_HANDLING
```ts
// SOURCE: src/lib/result.ts:1-10 y src/lib/diets.ts:126-133
export type Result<T> = { data: T; error: null } | Failure
export async function fetchDiets(householdId: string): Promise<Result<DietSummary[]>> {
  const { data, error } = await supabase.from('diets').select(DIET_COLUMNS).eq('household_id', householdId)...
  if (error) return failure(error.message)
  return { data: (data as unknown as SummaryRow[]).map(toSummary), error: null }
}
```
La UI nunca muestra `error.message` de Postgres tal cual: en pantallas de carga usa un texto propio («No se ha podido cargar el día. Inténtalo de nuevo.») con `role="alert"`; al guardar usa `catalogErrorMessage`/mensajes de `profiles.ts`.

### LOGGING_PATTERN
No hay logging en el cliente (no se usa `console.*`; oxlint lo vigila). Los fallos se devuelven como `Result` y se pintan.

### REPOSITORY_PATTERN
```ts
// SOURCE: src/lib/profiles.ts:163-189 — update y, si no hay fila, insert; nunca upsert (no hay UPDATE sobre household_id/user_id)
const updated = await supabase.from('person_profiles').update(columns)
  .eq('household_id', householdId).eq('user_id', profile.userId).select(PROFILE_COLUMNS)
if (updated.error) return failure(SAVE_ERROR_MESSAGE)
if (updated.data.length > 0) return success(toProfile(updated.data[0]))
```

### SERVICE_PATTERN (lógica pura + página que orquesta)
```ts
// SOURCE: CLAUDE.md — «la importación de dietas es lógica pura en src/lib/diet*.ts y ImportDietPage solo orquesta»
// SOURCE: src/lib/targets.ts:95-118 — función pura que recibe datos ya cargados y una fecha
export function targetFor(profile: Profile | null, measurements: Measurement[], on: Date): TargetStatus
```
El motor sigue esto: funciones puras que reciben `Food`, `Dish`, `Diet`, `DailyTarget` y devuelven estructuras; nada de Supabase dentro.

### PAGE LOAD PATTERN
```ts
// SOURCE: src/pages/TodayPage.tsx:18-35 — efecto con bandera ignore
useEffect(() => {
  if (!householdId) return
  let ignore = false
  Promise.all([...]).then(([a, b]) => { if (ignore) return; setState(...) })
  return () => { ignore = true }
}, [householdId])
```

### TEST_STRUCTURE
```ts
// SOURCE: src/lib/diets.test.ts:1-22 — mock de supabase con cadena «thenable»
const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))
function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'order', 'delete', 'maybeSingle']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}
```
```ts
// SOURCE: src/pages/TodayPage.test.tsx:5-22 — página con módulos mockeados por vi.hoisted
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/household', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/household')>()), fetchMembers: mocks.fetchMembers }))
```
Tests de lógica pura con fábricas pequeñas (como `summary()`/`itemRow()` en `diets.test.ts`) y nombres descriptivos en español («reparte el resto 55/45 entre almuerzo y cena»).

### MIGRATION / RLS PATTERN
```sql
-- SOURCE: supabase/migrations/20261101120000_profiles.sql:98-105 — permisos por columna
revoke all on public.person_profiles from anon, authenticated;
grant select, insert, delete on public.person_profiles to authenticated;
grant update (sex, birth_date, ...) on public.person_profiles to authenticated;
```
```sql
-- SOURCE: supabase/migrations/20261101130000_catalog.sql:149-156 — RPC security invoker con search_path vacío
create function public.save_food(hid uuid, food jsonb, units jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$ ... if not (select private.is_household_member(hid)) then raise exception 'not_member'; end if;
```

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261102120000_portions.sql` | CREATE | Columnas de paso en `foods`, ajustes de comidas/batido en `person_profiles`, nuevo `save_food` |
| `supabase/tests/portions.test.sql` | CREATE | pgTAP: checks, FK de la whey a otra casa, `set null`, permisos por columna, `save_food` con unidad de ración |
| `src/types/database.ts` | UPDATE (generado) | `npm run db:types` |
| `src/lib/nutrition.ts` (+ test) | UPDATE | `ZERO_MACROS`, `addMacros`, `scaleMacros`, `macrosOfGrams` |
| `src/lib/text.ts` (+ test) | UPDATE | `pluralizeUnit` («2 latas», «3 ud») |
| `src/lib/foods.ts` (+ test) | UPDATE | `portionStepG`, `portionUnitId` en `Food`; `portionStepG`/`portionUnit` en `FoodDraft`; validación y payload |
| `src/lib/profiles.ts` (+ test) | UPDATE | `lunchSharePct`, `shakeEnabled`, `shakeMeal`, `shakeFoodId`, `shakeDoseG` en `Profile`; validación y guardado |
| `src/lib/dietImport.ts`, `src/lib/dietPayload.ts` | UPDATE | Construyen `FoodDraft`: añadir los dos campos vacíos (solo para tipar) |
| `src/lib/mealSchedule.ts` (+ test) | CREATE | Horas por defecto y `currentMeal` («Ahora») |
| `src/lib/dayMenu.ts` (+ test) | CREATE | Dieta vigente por comida (solape del lunes), bloque del día, opción elegida |
| `src/lib/portionRounding.ts` (+ test) | CREATE | Pasos prácticos ±10 % y unidades enteras |
| `src/lib/dishSolver.ts` (+ test) | CREATE | Resolución conjunta de las principales de una comida con rangos |
| `src/lib/dayPortions.ts` (+ test) | CREATE | Reparto entre comidas, traspaso de lo que no cabe, batido, redondeo; orquestador puro por persona y día |
| `src/lib/cookingCard.ts` (+ test) | CREATE | Ingredientes sumados para los comensales y reparto de la olla |
| `src/lib/today.ts` (+ test) | CREATE | `fetchDayData` (Promise.all de lo existente + detalle de las dietas del día) |
| `src/pages/today/useDayPortions.ts` | CREATE | Hook de carga + cálculo compartido por «Hoy» y la ficha |
| `src/pages/today/MealCard.tsx` | CREATE | Componente de firma «Comida» |
| `src/pages/today/DaySummary.tsx` | CREATE | Resumen del día por persona + aviso de lo que falta |
| `src/pages/today/CookingCardPage.tsx` (+ test) | CREATE | Ficha de cocina |
| `src/pages/TodayPage.tsx` (+ test) | UPDATE | Reescritura con día navegable; conserva invitación |
| `src/pages/profile/MealSettingsFields.tsx` | CREATE | Sección «Comidas y batido» |
| `src/pages/profile/ProfileForm.tsx`, `src/pages/ProfilePage.tsx` (+ test) | UPDATE | Enganchar la sección; cargar alimentos proteicos para elegir la whey |
| `src/pages/catalog/FoodFields.tsx`, `FoodFormPage.test.tsx` | UPDATE | Campos de paso y unidad de ración |
| `src/routes/paths.ts`, `src/routes/router.tsx` | UPDATE | `cookingCard: '/ficha/:date/:meal'` |
| `e2e/today.spec.ts` | CREATE | Flujo: dos personas, dieta, «Hoy» con gramos distintos, batido solo para usuario 1, ficha |
| `src/test/fixtures/dieta-hoy.json` | CREATE | Dieta mínima de 1 semana para el E2E (todos los días: desayuno fijo, almuerzo lentejas, merienda yogur, cena salmón) |

## NOT Building

- Elegir opción/alternativa, marcar «fuera», copiar semanas, tandas (qué día se cocina, cuántas raciones): **fase 6**. «Hoy» usa siempre la primera opción del bloque y la ficha calcula «para los dos» (sin tandas).
- Confirmar el consumo («Hemos comido esto»), resumen de lo comido, «fuera de casa»/«me la salté»: **fase 9**. La barra del día muestra **kcal planificadas** vs. objetivo, no consumidas.
- Stock, envases abiertos, «usa el abierto de la nevera», descontar el batido del stock y meterlo en la lista: **fase 7** (el motor ya devuelve el batido como elemento del día para que la 7 lo cuente).
- Horario editable por perfil y tipo de día, avisos de descongelar/«antes de cocinar»: **fase 10**. Aquí las horas son constantes por defecto.
- Editar el % de grasa por comida, compensar comidas fuera de casa, gráficas.
- Cambios al JSON de importación ni al prompt (los campos nuevos de alimento quedan vacíos al importar y usan el paso por categoría).

---

## Algoritmo (contrato del motor)

Todas las cantidades de alimentos están en **gramos del catálogo** (legumbres/arroz en crudo). Macros por 100 g de `Food`. `grams(item) = gramsOf(amount, unitGrams)` (`src/lib/nutrition.ts`).

### A. Menú del día (`dayMenu.ts`)
1. `dietForMeal(diets, date, meal)`: diets ordenadas por `startsOn`; vale la **última** con `startsOn < date`, o con `startsOn === date` y `MEAL_ORDER.indexOf(meal) >= MEAL_ORDER.indexOf(firstMeal)`. Así el almuerzo del lunes sale de la dieta anterior si la nueva empieza en la cena. `null` si ninguna.
2. `slotFor(diet, date, meal)`: `week = rotationWeekOn(diet, date)`, `weekday = isoWeekday(date)`; el bloque `(meal, week, weekday)` y, si no existe, el de «todos los días» (`week === null`); `null` si no hay ninguno (esa comida no aparece).
3. `buildDayMenu(dietsById, summaries, date, pickOption = firstOption)` → `MenuEntry[]` en `MEAL_ORDER`: `{ meal, diet: DietSummary, slot, option: DietOption | null, isFree }`. `pickOption` es el gancho para la fase 6 (por defecto `slot.options[0] ?? null`).
4. `dietIdsForDay(summaries, date)`: ids distintos que hay que cargar en detalle (1 o 2).

### B. Composición de una comida (`dayPortions.ts`, privado)
Para la opción de cada comida se separa:
- **Principales**: ingredientes `main_protein`/`main_carb` de todos los platos de la opción. Si la opción tiene `n` platos con principales del mismo papel, `shareEfectivo = share / nPlatosConEsePapel` (cada plato suma 100).
- **Fijo por ración** (cuenta en macros): alimentos de la opción con cantidad (`DietItem.foodId` y `amount !== null`); periféricos `basis = 'serving'` con `countsKcal`; básicos con `amount !== null` y `countsKcal`; periféricos `basis = 'batch'` con `countsKcal` → `cantidad / comensales` (comensales = personas con objetivo que comen esa comida; mínimo 1).
- **Fijo que no cuenta** y «a gusto»: solo se listan (línea «Fijo: …» y la ficha).
- Una comida es **escalable** si tiene ≥ 1 principal.

### C. Reparto del objetivo entre comidas
```
fijas = Σ macros de las comidas NO escalables (y no libres)
resto = objetivoDiario − fijas − macros del batido (si lo hay)       (cada macro con mínimo 0)
peso(m) = MEAL_WEIGHT[m], con lunch = lunchSharePct y dinner = 100 − lunchSharePct;
          breakfast 20, mid_morning 10, snack 10 (solo cuentan si la comida es escalable)
objetivoComida(m) = resto × peso(m) / Σ peso(escalables ∪ libres)   ← una comida libre «se come» su parte
objetivoPrincipales(m) = objetivoComida(m) − macros del fijo de m   (mínimo 0)
```

### D. Resolución conjunta de una comida (`dishSolver.ts`)
Incógnitas: `x` = proteína aportada por las principales proteicas, `y` = hidrato aportado por las principales de hidrato. Con `p_i, c_i` = g de proteína/hidrato por gramo del alimento:
- principal proteica `j`: `g_j = s_j·x / p_j`; principal de hidrato `k`: `g_k = s_k·y / c_k` (`s` en tanto por uno)
- `a = Σ_k s_k·p_k/c_k` (proteína que traen los hidratos por g de hidrato), `b = Σ_j s_j·c_j/p_j`
- `x + a·y = P`, `b·x + y = C` → `x = (P − a·C)/(1 − a·b)`, `y = (C − b·P)/(1 − a·b)`; ambos con mínimo 0.
- Si `1 − a·b < DEGENERATE_EPS (0.05)`: `x = P`, `y = max(0, C − b·P)`.
- Sin principales de un papel: su incógnita es 0 y su macro queda como «no cubierto».
- Alimento con `p_j = 0` (o `c_k = 0`): no se escala; queda en su mínimo.
- **Rangos** de cada principal: `min = minAmount ?? CATEGORY_RANGE[papel].min`, `max = maxAmount ?? food.maxServingG ?? CATEGORY_RANGE[papel].max` con `CATEGORY_RANGE = { main_protein: {min: 60, max: 250}, main_carb: {min: 30, max: 150} }` (si `min > max` por datos raros, `min = max`). Se recorta al rango; si alguna quedó recortada, se fija (sus macros pasan a «fijo») y se resuelve de nuevo el resto con los `s` renormalizados; como mucho tantas vueltas como principales.
- Devuelve `{ grams: Map<ingredientKey, number>, achieved: Macros, unmet: { protein, carbs } }` con `unmet = objetivo − conseguido` (positivo = falta, negativo = sobra por el mínimo) y `saturated: { protein: boolean, carbs: boolean }` (todas las principales de ese papel en su máximo).

### E. Traspaso de lo que no cabe (por persona y día)
1. Se resuelven todas las comidas escalables.
2. Para cada macro (proteína, hidrato): `falta = Σ max(0, unmet)` de las comidas saturadas para ese macro. Receptoras = comidas escalables **no** saturadas en ese macro. Se suma `falta × peso/Σpesos(receptoras)` a su objetivo de ese macro y se vuelven a resolver. Hasta `REDISTRIBUTION_ROUNDS = 2`.
3. `shortfall` del día = `max(0, Σ unmet)` por macro tras el traspaso (redondeado). Lo que sobra por mínimos no se compensa (se ve en las kcal del plan).

### F. Batido de whey
- Solo si `profile.shakeEnabled`, `shakeFoodId` existe en el catálogo y la comida `shakeMeal` está en el menú del día y no es libre (si no, no hay batido ese día).
- Paso 1: cálculo completo **sin** batido. Si `shortfall.protein ≥ SHAKE_TRIGGER_G (5)` → Paso 2: se repite el cálculo con el batido (`shakeDoseG` del alimento whey) como **fijo** en `shakeMeal`; sus macros se restan del `resto` en C, así que bajan los gramos de proteína de almuerzo y cena. Máximo 1 al día (no hay paso 3). La pareja sin batido activado nunca lo recibe.
- El resultado incluye `shake: { meal, foodId, grams, units } | null`.

### G. Redondeo (`portionRounding.ts`) — al final, sin volver a repartir
`roundPortion(raw, { stepG, unitGrams, min, max })`:
- Con `unitGrams` (alimento con `portionUnitId`): unidades enteras `round(raw / unitGrams)`, mínimo 1 si `raw > 0`; devuelve `{ grams: n·unitGrams, units: n }`.
- Si no: `step = portionStepG ?? DEFAULT_STEP_G[categoría]` (`protein 25`, `carb 10`, `other 10`). `r = round(raw/step)·step`; si `|r − raw| > 10 % · raw` → se usa `FINE_STEP_G = 5`. Si `r` se sale de `[min, max]`, se usa el múltiplo del paso más cercano dentro del rango (o el borde redondeado a 5 g si no hay ninguno). Nunca 0 si `raw > 0`.
- Las macros finales de cada comida se recalculan con los gramos redondeados + el fijo.

### H. Ficha de cocina (`cookingCard.ts`)
`buildCookingCard(entry, portionsByPerson, foods)`: para la comida y los comensales (personas con resultado):
- Principales: total = suma de lo de cada persona, con desglose por persona.
- Periféricos/básicos por ración: `cantidad × comensales` (en su unidad: `pluralizeUnit`); por tanda: una vez, con «(tanda)»; básicos sin cantidad: «a gusto».
- Alimentos fijos de la opción: `cantidad × comensales`.
- Reparto de la olla: `peso(persona) = Σ gramos de sus principales + Σ gramos de periféricos y fijos por ración + parte proporcional de los de tanda`; `pct = peso/Σpesos` redondeado a entero y ajustado para que sumen 100. `potGrams(pesoOlla, pct)` → gramos por persona.
- Pasos: los del plato (`dish.steps`); si la opción tiene varios platos, una sección por plato.

---

## Step-by-Step Tasks

### Task 1: Migración `20261102120000_portions.sql`
- **ACTION**: Crear la migración. Un timestamp que no choque con la fase 6 (que use `2026110213xxxx` o posterior; ver Risks).
- **IMPLEMENT**:
  ```sql
  -- Fase 5: paso práctico de ración por alimento y ajustes de reparto y batido por persona.
  alter table public.foods
    add column portion_step_g numeric(5,1) check (portion_step_g > 0 and portion_step_g <= 500),
    add column portion_unit_id uuid,
    -- Borrar la unidad deja el alimento sin ración por unidades (save_food borra las unidades que quitas).
    add constraint foods_portion_unit_fkey foreign key (id, portion_unit_id)
      references public.food_units (food_id, id) on delete set null (portion_unit_id),
    add constraint foods_portion_step_or_unit check (portion_step_g is null or portion_unit_id is null);
  -- Sin índice propio para esta FK: la PK de foods (id) ya cubre la búsqueda al borrar una unidad.

  alter table public.person_profiles
    add column lunch_share_pct numeric(4,1) not null default 55 check (lunch_share_pct between 20 and 80),
    add column shake_enabled boolean not null default false,
    add column shake_meal public.meal_type not null default 'snack' check (shake_meal in ('mid_morning', 'snack')),
    add column shake_food_id uuid,
    add column shake_dose_g numeric(4,1) not null default 30 check (shake_dose_g between 5 and 100),
    add constraint person_profiles_shake_food_fkey foreign key (household_id, shake_food_id)
      references public.foods (household_id, id) on delete set null (shake_food_id);
  -- Sin check «batido activo ⇒ alimento»: el set null al borrar la whey lo violaría. Lo valida el cliente
  -- y el motor trata shake_food_id null como «sin batido».
  create index person_profiles_shake_food_idx on public.person_profiles (household_id, shake_food_id)
    where shake_food_id is not null;

  grant update (lunch_share_pct, shake_enabled, shake_meal, shake_food_id, shake_dose_g)
    on public.person_profiles to authenticated;
  ```
  Reemplazar `save_food` (`create or replace`, misma firma) copiando la versión de `20261101130000_catalog.sql:149-213` y añadiendo: `portion_step_g = nullif(food->>'portion_step_g','')::numeric` en insert/update, y **después** del upsert de unidades:
  ```sql
  -- La unidad de ración llega por nombre: las unidades nuevas aún no tienen id en el cliente.
  update public.foods f set portion_unit_id = (
    select fu.id from public.food_units fu
    where fu.food_id = fid and lower(fu.name) = lower(trim(food->>'portion_unit'))
  ) where f.id = fid;
  if nullif(trim(food->>'portion_unit'), '') is not null
     and (select portion_unit_id from public.foods where id = fid) is null then
    raise exception 'not_found';
  end if;
  ```
  En el insert/update de `foods`, `portion_step_g = case when nullif(trim(food->>'portion_unit'), '') is null then nullif(food->>'portion_step_g', '')::numeric end` y `portion_unit_id = null` (se rellena con el `update` de arriba tras las unidades; así el check `foods_portion_step_or_unit` nunca ve los dos a la vez). Mantener `revoke/grant execute` igual que el original.
- **MIRROR**: MIGRATION / RLS PATTERN.
- **GOTCHA**: las políticas de `person_profiles`/`foods` ya existen y valen; solo cambian columnas. El grant de UPDATE es por columna: sin el `grant update (...)` nuevo, guardar el perfil da 42501. `import_diet` inserta en `foods` sin las columnas nuevas → quedan null (correcto).
- **VALIDATE**: `npm run db:reset` sin errores; `npm run db:types` regenera `src/types/database.ts` con las columnas.

### Task 2: pgTAP `supabase/tests/portions.test.sql`
- **ACTION**: Test con el mismo arranque que `profiles_rls.test.sql` (usuarios y casas de prueba, `set local role authenticated`, `request.jwt.claims`).
- **IMPLEMENT** (≈12 `plan`): miembro A actualiza `lunch_share_pct`, `shake_*` de su perfil (ok); la pareja no admin no puede cambiar los de A (0 filas); `shake_food_id` apuntando a un alimento de **otra casa** → `throws_ok` 23503; `lunch_share_pct = 90` → 23514; `shake_meal = 'lunch'` → 23514; borrar el alimento whey deja `shake_food_id` null; `save_food` con `portion_unit: 'ud'` guarda `portion_unit_id` de esa unidad y `portion_step_g` null; `save_food` con `portion_unit: 'inexistente'` → `not_found`; quitar la unidad en otro `save_food` deja `portion_unit_id` null; `portion_step_g = 0` → 23514.
- **MIRROR**: `supabase/tests/profiles_rls.test.sql`, `catalog_rls.test.sql`.
- **VALIDATE**: `npm run db:test` verde.

### Task 3: Helpers de macros y unidades
- **ACTION**: Ampliar `src/lib/nutrition.ts` y `src/lib/text.ts`.
- **IMPLEMENT**:
  ```ts
  export const ZERO_MACROS: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 }
  export const addMacros = (a: Macros, b: Macros): Macros => ({ kcal: a.kcal + b.kcal, protein: ..., carbs: ..., fat: ... })
  export const subtractMacros = (a: Macros, b: Macros): Macros  // cada campo con mínimo 0
  // Macros de `grams` gramos de un alimento (valores por 100 g).
  export function macrosOfGrams(food: Pick<Food, 'kcal' | 'protein' | 'carbs' | 'fat'>, grams: number): Macros
  ```
  `text.ts`: `pluralizeUnit(count: number, unit: string)` → `1 lata`, `2 latas`, `2 ud` (abreviaturas que acaban en consonante o con punto se dejan igual: `ud`, `g`, `ml`), `3 unidades`, `2 filetes`? (`filete` acaba en vocal → `filetes`). Regla: si `count === 1` o la unidad tiene ≤ 2 letras → igual; acaba en vocal → `+s`; si no → `+es`.
- **MIRROR**: estilo de `kcalFromMacros` (sin mutar; objetos nuevos).
- **GOTCHA**: `Macros` usa `kcal/protein/carbs/fat` (no `proteinG`); `DailyTarget` usa `kcal/proteinG/fatG/carbsG` → convertir una vez con `targetMacros(target): Macros` en `dayPortions.ts`. Los `numeric` de Supabase pueden llegar como string en algún select: `toFood` ya los trata como number; si un test de integración muestra strings, envolver con `Number()` como hace `profiles.ts`.
- **VALIDATE**: tests unitarios de cada helper.

### Task 4: `Food` con paso de ración (`foods.ts`, `FoodFields.tsx`)
- **ACTION**: Extender tipos, columnas, borrador, validación y formulario.
- **IMPLEMENT**:
  - `Food`: `portionStepG: number | null`, `portionUnitId: string | null`. `FOOD_COLUMNS` + `portion_step_g, portion_unit_id`. `FoodRow` igual.
  - `FoodDraft`: `portionStepG: string`, `portionUnit: string` (nombre de la unidad; `''` = ninguna). `emptyFoodDraft` → `''`; `foodToDraft` → `formatNumber(step)` y el `name` de la unidad cuyo `id === portionUnitId`.
  - `validateFoodDraft`: si `portionUnit !== ''` debe coincidir (sin mayúsculas, recortado) con una unidad válida del borrador → si no, `failure('Elige una unidad de la lista para la ración.', 'portionUnit')`; paso: vacío → null; si no, número > 0 y ≤ 500 → `failure('El paso de ración va de más de 0 a 500 g.', 'portionStepG')`; si hay unidad, el paso se envía null. Payload: `portion_step_g`, `portion_unit`. Añadir `'portionStepG' | 'portionUnit'` a `FoodField`.
  - `dietImport.ts`/`dietPayload.ts`: donde se construye un `FoodDraft`, añadir `portionStepG: ''`, `portionUnit: ''` (buscar con `grep -n "maxServingG" src/lib/diet*.ts`).
  - `FoodFields.tsx`: tras «Máximo por ración», un `Field` «Paso de ración (g)» con hint `Vacío: ${DEFAULT_STEP_G[category]} g` (importar `DEFAULT_STEP_G` de `portionRounding.ts`) y un `NativeSelect` «Ración en unidades enteras» con opciones `Ninguna` + nombres de `draft.units` no vacíos; el campo de paso se deshabilita (`disabled`) si hay unidad elegida. Si se renombra o quita la unidad elegida, `FoodFormPage` pone `portionUnit: ''` (comprobar en `onChange` de unidades).
- **MIRROR**: campo `maxServingG` en `FoodFields.tsx:122-131` y `validateFoodDraft`.
- **GOTCHA**: `FoodFields` lo usa también `NewFoodEditor` de la importación: los campos aparecen allí también (correcto). `import_diet` ignora estos campos (no tocar la RPC).
- **VALIDATE**: `foods.test.ts` (validación: unidad inexistente, paso fuera de rango, unidad anula el paso, payload); `FoodFormPage.test.tsx` (elegir unidad deshabilita el paso).

### Task 5: `Profile` con reparto y batido
- **ACTION**: Extender `profiles.ts`, crear `MealSettingsFields.tsx`, enganchar en `ProfileForm`/`ProfileReadOnly`/`ProfilePage`.
- **IMPLEMENT**:
  - `Profile` + `lunchSharePct: number`, `shakeEnabled: boolean`, `shakeMeal: 'mid_morning' | 'snack'`, `shakeFoodId: string | null`, `shakeDoseG: number`. Constantes `LUNCH_SHARE_PCT: Range = { min: 20, max: 80 }`, `SHAKE_DOSE_G: Range = { min: 5, max: 100 }`, `DEFAULT_LUNCH_SHARE_PCT = 55`, `DEFAULT_SHAKE_DOSE_G = 30`, `DEFAULT_SHAKE_MEAL = 'snack'` (exportadas). `PROFILE_COLUMNS`, `toProfile`, `columns` de `saveProfile` con los 5 campos.
  - `validateProfile`: `Almuerzo va de 20 a 80 %.`; con batido activo y sin alimento → `Elige la proteína del batido.`; dosis fuera → `La dosis va de 5 a 100 g.`.
  - `MealSettingsFields.tsx` (props: valores + `onChange` parcial + `proteinFoods: Array<{ id, name }>`): `Field` «Almuerzo (%)» con hint `La cena se lleva el resto (${100 − x} %).`; `CheckboxRow` «Usar el batido de whey» con descripción «Si falta proteína, se añade 1 batido al día y bajan los gramos de las comidas.»; si activo: `Segmented` «Momento» (Media mañana/Merienda, `showLabel`), `SelectField` «Proteína del batido» (alimentos `category === 'protein'`, preseleccionar uno cuyo nombre normalizado contenga «whey» si `shakeFoodId` es null), `Field` «Dosis (g)».
  - `ProfileForm`: estado para los 5 campos con valores del perfil o defaults; renderizar `MealSettingsFields` en el mismo `<form>` bajo un `<h2 className="text-section">Comidas y batido</h2>`; incluirlos en el `onSubmit`. `ProfileReadOnly`: línea «Almuerzo 55 % · cena 45 % · batido en la merienda (30 g)» o «sin batido».
  - `ProfilePage`: cargar `fetchFoods(householdId)` en el `Promise.all` existente y pasar las proteínas a `ProfileForm`. Si falla la carga de alimentos, el formulario sigue (lista vacía y el `SelectField` dice «Añade la whey en Alimentos»).
- **MIRROR**: `ProfileForm.tsx` (estado local + `Field`/`Segmented`), REPOSITORY_PATTERN.
- **GOTCHA**: todos los `Profile` de tests existentes (`profiles.test.ts`, `targets.test.ts`, `ProfilePage.test.tsx`, `TargetSummary.test.tsx`) se rompen al tipar: añadir los campos en sus fábricas. `ProfileForm.tsx` pasa de 186 líneas: por eso la sección va en archivo aparte.
- **VALIDATE**: `profiles.test.ts` (validaciones nuevas, columnas enviadas), `ProfilePage.test.tsx` (activar batido muestra momento/proteína/dosis; guardar envía los campos).

### Task 6: `mealSchedule.ts`
- **IMPLEMENT**:
  ```ts
  // Horas por defecto (PRD). Editables por perfil en la fase 10.
  export const DEFAULT_MEAL_TIME: Record<MealType, string> = { breakfast: '08:00', mid_morning: '11:00', lunch: '14:30', snack: '18:00', dinner: '21:30' }
  // Una comida sigue siendo «Ahora» hasta 90 min después de su hora.
  export const NOW_WINDOW_MIN = 90
  export function currentMeal(meals: MealType[], now: Date): MealType | null  // primera cuya hora + 90 min > ahora; null si ya pasaron todas
  ```
- **VALIDATE**: tests con `new Date(2026, 10, 3, 13, 0)` → lunch; 15:59 → lunch; 16:01 → snack; 23:30 → null.

### Task 7: `dayMenu.ts`
- **IMPLEMENT**: según «Algoritmo A». Tipos exportados `MenuEntry`, `PickOption = (slot: DietSlot) => DietOption | null`, `firstOption`.
- **MIRROR**: `dietTimeline`, `rotationWeekOn` en `diets.ts`; fechas con `isoWeekday`, comparaciones de cadenas ISO.
- **GOTCHA**: `diet_slots` puede tener a la vez bloque del día y de «todos los días» para la misma comida: manda el del día. Un bloque `isFree` no tiene opciones (`option: null`, `isFree: true`).
- **VALIDATE**: tests — dieta nueva que empieza el lunes en la cena: desayuno/almuerzo del lunes de la anterior, cena de la nueva; rotación de 2 semanas elige el bloque de la semana 2; bloque de día gana a «todos los días»; sin dieta → `[]`; `pickOption` personalizado se respeta; `dietIdsForDay` devuelve 2 ids en el día de solape y 1 el resto.

### Task 8: `portionRounding.ts`
- **IMPLEMENT**: `DEFAULT_STEP_G: Record<FoodCategory, number> = { protein: 25, carb: 10, other: 10 }`, `FINE_STEP_G = 5`, `PORTION_TOLERANCE = 0.1`, `roundPortion` según «Algoritmo G» → `{ grams: number; units: number | null }`.
- **VALIDATE**: 557 g de pollo paso 25 → 550; 62 g paso 25 → 60 (dentro de ±10 %); 36 g paso 25 → 35 (25 y 50 se salen del ±10 %, paso fino); unidad de 60 g y 170 g → 3 ud / 180 g; rango [60, 90] y raw 93 → 90; raw 0 → 0; raw 4 → 5 (nunca 0).

### Task 9: `dishSolver.ts`
- **IMPLEMENT**: según «Algoritmo D».
  ```ts
  export type MainInput = { key: string; role: 'main_protein' | 'main_carb'; food: NutrientFood; share: number; min: number; max: number }
  export type SolveResult = { grams: Record<string, number>; achieved: Macros; unmet: { protein: number; carbs: number }; saturated: { protein: boolean; carbs: boolean } }
  export const CATEGORY_RANGE = { main_protein: { min: 60, max: 250 }, main_carb: { min: 30, max: 150 } } as const
  export function portionRange(ingredient: DishIngredient, food: Food): { min: number; max: number }
  export function solveMains(mains: MainInput[], target: { protein: number; carbs: number }): SolveResult
  ```
  `NutrientFood = Pick<Food, 'id' | 'name' | 'category' | 'kcal' | 'protein' | 'carbs' | 'fat' | 'maxServingG' | 'portionStepG' | 'portionUnitId' | 'units'>`.
- **GOTCHA**: `share` llega en % (0–100) desde `DishIngredient`; convertir a tanto por uno y renormalizar los no fijados en cada vuelta. Sin bucles infinitos: como mucho `mains.length + 1` vueltas.
- **VALIDATE** (tests, con alimentos tipo BEDCA: pollo 23 P/0 C/1,5 G; lentejas crudas 24 P/49 C/1,8 G; arroz 7 P/78 C/0,6 G; patata 2 P/17 C/0,1 G; huevo 12,5 P/0,7 C/10 G; gambas 20 P/0 C/1 G):
  - Pollo + arroz: `achieved.protein ≈ P` y `achieved.carbs ≈ C` (±0,5 g) sin topes.
  - Lentejas + pollo: la proteína de las lentejas reduce los g de pollo frente a pollo + arroz con el mismo objetivo.
  - Huevo 40 % + gambas 60 %: `g_huevo·p_huevo ≈ 0,4·x`.
  - Lentejas con rango 60–90 y objetivo de hidratos alto → 90 g, `saturated.carbs`, `unmet.carbs > 0`.
  - Mínimo: objetivo muy bajo → principales en su mínimo y `unmet < 0`.
  - Degenerado (`1 − ab` pequeño) no da negativos ni `NaN`.
  - Solo proteína (sin hidrato principal): `unmet.carbs === C`.
  - Propiedad (bucle con 200 objetivos pseudoaleatorios deterministas): todos los gramos dentro de `[min, max]`, finitos, ≥ 0.

### Task 10: `dayPortions.ts` (orquestador puro)
- **IMPLEMENT**:
  ```ts
  export type PersonInput = { userId: string; target: DailyTarget; profile: Profile }
  export type MainPortion = { ingredientId: string; foodId: string; foodName: string; role: 'main_protein' | 'main_carb'; grams: number; units: number | null; unitName: string | null }
  export type FixedLine = { foodId: string; foodName: string; amount: number | null; unitName: string | null; grams: number | null; basis: 'serving' | 'batch' | null; counts: boolean }
  export type MealPortion = { meal: MealType; mains: MainPortion[]; macros: Macros }
  export type DayPortions = {
    userId: string
    meals: Partial<Record<MealType, MealPortion>>
    shake: { meal: MealType; foodId: string; grams: number; units: number | null; unitName: string | null } | null
    planned: Macros
    target: Macros
    shortfall: { protein: number; carbs: number }
  }
  export const SHAKE_TRIGGER_G = 5
  export const REDISTRIBUTION_ROUNDS = 2
  export const MEAL_WEIGHT: Record<MealType, number> = { breakfast: 20, mid_morning: 10, lunch: 55, snack: 10, dinner: 45 }
  export type Catalog = { foods: Map<string, Food>; dishes: Map<string, Dish> }
  export function computeDayPortions(menu: MenuEntry[], person: PersonInput, catalog: Catalog, diners: number): DayPortions
  export function fixedLines(entry: MenuEntry, catalog: Catalog): FixedLine[]   // lo fijo de la comida, igual para todos
  ```
  Implementar «Algoritmo B, C, E, F, G» en funciones privadas pequeñas (< 50 líneas cada una): `composeMeal`, `mealTargets`, `solveDay`, `redistribute`, `withShake`, `roundMeal`. Alimentos o platos que no estén en el catálogo (borrados) se ignoran en el cálculo.
- **MIRROR**: SERVICE_PATTERN; inmutabilidad (nunca mutar `Map`/objetos de entrada; crear nuevos).
- **GOTCHA**: el batido se calcula con el alimento `shakeFoodId` y su unidad de ración (si la whey tiene `portionUnitId` = cacito de 30 g, `units = round(dose/30)`; si no, `units: null`). `diners` (comensales de la comida) afecta solo a periféricos por tanda que cuentan kcal: usar el número de personas con objetivo.
- **VALIDATE** (tests con un menú de fábrica: desayuno fijo, almuerzo «lentejas con pollo», merienda yogur fijo, cena «salmón con patata»):
  - Las kcal fijas del desayuno/merienda no se escalan y el resto va 55/45 a almuerzo/cena (con `lunchSharePct = 60` cambia a 60/40).
  - Usuario 1 (objetivo alto) recibe más gramos que Laura (objetivo bajo) en el mismo plato; **criterio de éxito del PRD**.
  - Con objetivo de proteína muy alto y topes, usuario 1 con batido activado: aparece `shake` en `snack`, y los gramos de pollo/salmón bajan frente al cálculo sin batido; Laura con `shakeEnabled: false` y el mismo objetivo → `shake === null` y `shortfall.protein > 0`.
  - Batido activado pero la merienda es libre o no está en el menú → `shake === null`.
  - Nunca más de un batido.
  - Traspaso: almuerzo con lentejas topadas a 90 g → la cena recibe más hidrato; si la cena también está topada, `shortfall.carbs > 0`.
  - Comida libre: se queda su peso y no aparece en `meals`.
  - Todo fijo (sin escalables): `planned` = suma de lo fijo.
  - Gramos finales: múltiplos del paso o unidades enteras, dentro del rango.
  - Cobertura 100 % del archivo (`npm run test:coverage` muestra la línea).

### Task 11: `cookingCard.ts`
- **IMPLEMENT**: según «Algoritmo H».
  ```ts
  export type CardLine = { foodId: string; name: string; total: string; perPerson: Array<{ userId: string; text: string }> | null; note: 'batch' | 'to_taste' | null }
  export type CookingCard = { title: string; lines: CardLine[]; potShare: Array<{ userId: string; pct: number }>; steps: Array<{ dish: string; steps: string[] }> }
  export function buildCookingCard(entry: MenuEntry, portions: DayPortions[], catalog: Catalog): CookingCard
  export function potGrams(potWeightG: number, share: Array<{ userId: string; pct: number }>): Array<{ userId: string; grams: number }>
  ```
  Textos con `formatNumber` y `pluralizeUnit` («275 g», «2 ud», «2 cucharadas», «a gusto»). Si solo come una persona, `potShare` = `[{ pct: 100 }]` y la UI no muestra el bloque de olla.
- **VALIDATE**: total de pollo = suma de las dos personas; periférico por ración ×2; por tanda ×1 con `note: 'batch'`; básico sin cantidad → `to_taste`; `pct` suma 100 con redondeos (p. ej. 57,5/42,5 → 58/42); `potGrams(1850, …)` reparte y suma 1850.

### Task 12: `today.ts` (carga)
- **IMPLEMENT**:
  ```ts
  export type DayData = { members: Member[]; profiles: Profile[]; measurements: Measurement[]; diets: DietSummary[]; dietsById: Map<string, Diet>; foods: Food[]; dishes: Dish[] }
  export async function fetchDayData(householdId: string, date: string): Promise<Result<DayData>>
  ```
  `Promise.all([fetchMembers, fetchProfiles, fetchMeasurements, fetchDiets, fetchFoods, fetchDishes])`; si alguno falla → `failure(DAY_LOAD_FAILED)` con `DAY_LOAD_FAILED = 'No se ha podido cargar el día. Inténtalo de nuevo.'`; luego `fetchDiet` de cada id de `dietIdsForDay` (un `null` = la dieta se borró entre medias → se omite).
- **MIRROR**: ERROR_HANDLING; mocks de `diets.test.ts` (mockear los módulos `@/lib/household`, `@/lib/profiles`, `@/lib/diets`, `@/lib/foods`, `@/lib/dishes` con `vi.mock` en vez de la cadena de supabase).
- **VALIDATE**: test de éxito, de fallo de una carga y de dieta borrada.

### Task 13: Hook `useDayPortions` + componentes de «Hoy»
- **IMPLEMENT**:
  - `src/pages/today/useDayPortions.ts`: `useDayPortions(householdId: string | null, date: string)` → `{ status: 'loading' } | { status: 'failed' } | { status: 'ready'; menu: MenuEntry[]; people: Array<{ member: Member; person: 1 | 2; status: TargetStatus; portions: DayPortions | null }>; catalog: Catalog; dietLabel: string | null }`. Usa el patrón con `ignore`; `targetFor(profile, measurementsDeLaPersona, new Date(`${date}T12:00:00`))`; `diners` = personas con objetivo listo. `person` = `member.color === 'p2' ? 2 : 1`. `dietLabel` = «Semana N · {nombre}» de la dieta de la primera comida (sin «Semana N» si `rotationWeeks === 1`).
  - `MealCard.tsx` (props: `entry`, `people`, `catalog`, `isNow`, `date`): `<article>` con `rounded-card bg-card p-3.5 shadow-recipiente` (`shadow-ahora` si `isNow`, y `aria-current="time"`). Cabecera: `text-label` «Almuerzo · 14:30» + badges (`Batido · {nombre}` con `GlassWater` 13 px si alguien tiene batido en esa comida). `<h3 className="text-title">` nombre de la opción. Si es libre: «Comida libre» y nada más. Si la comida es escalable: `grid grid-cols-2 gap-2` con un panel por persona (`rounded-inner bg-secondary p-2.5`): `PersonDot`, una fila por principal (`text-body` nombre corto + `text-quantity tabular-nums` «175<small>g</small>» o «2<small> ud</small>»), el batido si toca («+ Whey 1 cacito»), y `text-label tabular-nums text-muted-foreground` «690 kcal · P 52 · H 68 · G 16». Si no es escalable: lista de lo fijo una vez («Pan integral 1 tostada · Pavo 40 g») y una línea de kcal por persona. Línea «Fijo: …» (`text-label text-muted-foreground`) con los periféricos/básicos con cantidad. Persona sin objetivo: su panel con `MISSING_TEXT` y `Link` a `profilePath(userId)`. Botón «Ver ficha» (`Button variant="outline"` a todo el ancho, `asChild` + `Link` a `cookingCardPath(date, meal)`, icono `CookingPot`) solo si la opción tiene algún plato.
  - `DaySummary.tsx`: `Card` con una fila por persona: `PersonDot` + «plan {planned} / {target} kcal» (`tabular-nums`, `formatDecimal(v, 0)`); por cada persona con `shortfall ≥ 5 g` un bloque aviso `role="status"` `bg-warning-soft text-warning-foreground rounded-card` con `TriangleAlert`: «**{Nombre}: faltan 15 g de hidratos** hoy; los platos ya están en su máximo.» Exportar `MISSING_TEXT` desde `TargetSummary.tsx` para reutilizarlo.
- **MIRROR**: `TargetPanel` (panel por persona), DESIGN «Comida» y «Aviso».
- **GOTCHA**: The One Ring Rule (solo una `shadow-ahora`). Name-Beside-Color (siempre `PersonDot` con nombre). `MealCard` no debe pasar de ~150 líneas: extraer `PersonPanel` dentro del mismo archivo o en `PersonPortions.tsx` si crece.
- **VALIDATE**: cubierto por los tests de `TodayPage`.

### Task 14: Reescribir `TodayPage.tsx`
- **IMPLEMENT**: Conservar `formatToday` y `usePendingInviteCode` (y la tarjeta de invitación). Fecha: `useSearchParams()`; `dia` válido (`isValidISODate`) o `todayISO()`. `PageHeader title={formatToday(fechaLocal)} subtitle={dietLabel ?? undefined} action={<DayNav … />}` con dos botones icono 44×44 (`variant="outline" size="icon"`, `aria-label` «Día anterior»/«Día siguiente») que navegan con `addDays` (si el destino es hoy, quitar el parámetro). Estados: cargando → `<Loading />`; fallo → `Card` + `role="alert"` + botón «Reintentar»; sin menú → `Card` «Aún no hay dieta para este día» + `Link` «Importar dieta» (`ROUTES.importDiet`); listo → `DaySummary` + `MealCard` por entrada; `isNow` = `date === todayISO() && meal === currentMeal(meals no libres, new Date())`.
  - `formatToday` recibe un `Date` local: construir con `new Date(`${date}T12:00:00`)` para no cambiar de día por zona horaria.
- **VALIDATE**: `TodayPage.test.tsx` (mockear `useDayPortions` o los `fetch*`): invitación sigue funcionando; pinta las comidas con los gramos de las dos personas; sin dieta muestra el enlace a importar; `?dia=` inválido cae a hoy; botones cambian `?dia`; persona sin medida → «Añade una medida»; solo una tarjeta con `aria-current="time"`.

### Task 15: Ficha de cocina (`CookingCardPage.tsx`) y rutas
- **IMPLEMENT**:
  - `paths.ts`: `cookingCard: '/ficha/:date/:meal'` y `cookingCardPath = (date: string, meal: MealType) => `/ficha/${date}/${meal}``. `router.tsx`: `{ path: 'ficha/:date/:meal', element: <CookingCardPage /> }` dentro de `AppLayout`.
  - Página: valida `date` (`isValidISODate`) y `meal` (`MEAL_ORDER.includes`); si no → `<Navigate to={ROUTES.today} replace />`. Usa `useDayPortions`; busca la entrada de esa comida; si no hay plato → mensaje «Esta comida no tiene receta.» `BackLink` a `/?dia=date` (o `/`). `PageHeader title={option.name} subtitle="Almuerzo · martes 3 nov · para los 2"`. `Card` «Ingredientes»: filas con nombre y `total` en `tabular-nums`, debajo `perPerson` con `PersonDot` pequeños; `note` → «(tanda)»/«a gusto». `Card` «Reparto de la olla» si hay 2 comensales: «● usuario 1 58 % · ● Laura 42 %» y `Field` «Peso de la olla (g)» (`inputMode="decimal"`, `parseDecimal`) → gramos por persona con `potGrams`. `Card` «Pasos» con `<ol>` (si no hay pasos: «Este plato no tiene pasos. Añádelos en la biblioteca.» + `Link` a `dishPath`). Pie `text-label text-muted-foreground`: «Es una orientación: manda la pauta de tu nutricionista.»
- **MIRROR**: `DietDetailPage.tsx` (página de detalle con `BackLink` y validación de parámetro).
- **VALIDATE**: `CookingCardPage.test.tsx`: suma de las dos personas, reparto que suma 100 y gramos al escribir el peso, parámetros inválidos redirigen, comida sin plato.

### Task 16: Fixture y E2E `e2e/today.spec.ts`
- **IMPLEMENT**:
  - `src/test/fixtures/dieta-hoy.json`: dieta válida según `dietSchema.ts` (copiar la estructura de `dieta-ejemplo.json`), `rotation_weeks: 1`, solo bloques «todos los días»: desayuno «Tostada con pavo» (alimentos fijos del catálogo inicial), almuerzo «Lentejas con verduras y pollo» (plato del catálogo inicial), merienda «Yogur natural» fijo, cena «Salmón a la plancha con patatas cocidas». Sin platos ni alimentos nuevos. Fecha de inicio: la que proponga el importador o la de hoy (ajustarla en la revisión a hoy con `todayISO`).
  - Test (dos contextos de navegador como en `e2e/profiles.spec.ts` si ya invita a la pareja; si no, reproducir: usuario 1 crea casa, copia el código de «Invita a tu pareja», la pareja se une):
    1. Usuario 1: perfil (hombre, 80 kg, 20 % grasa, objetivo perder grasa) con batido activado en la merienda con «Proteína whey»; pareja: perfil (mujer, 60 kg, 28 %) sin batido.
    2. Catálogo inicial + importar `dieta-hoy.json` con inicio hoy.
    3. «Hoy»: la tarjeta «Almuerzo» muestra «Pechuga de pollo» con gramos distintos en el panel del usuario 1 y en el de la pareja (leer los dos números y comprobar usuario 1 > pareja).
    4. Si el cálculo del usuario 1 activa el batido (objetivo alto), la merienda muestra «Batido · usuario 1» y no hay badge con el nombre de la pareja. (Si con estos datos no se dispara, subir `protein_g_per_kg` del usuario 1 a 2,6 en el perfil para forzarlo.)
    5. «Ver ficha» del almuerzo: ve «Reparto de la olla» y los pasos o el aviso de que no hay.
  - Capturas 390 px claro y oscuro de «Hoy» y de la ficha en `.claude/PRPs/reports/shots/` (las hace la sesión principal; la subsesión las devuelve en su mensaje o las deja en `test-results`).
- **MIRROR**: `e2e/diets.spec.ts` (`importFixture`, `signUp`, `createHousehold`).
- **GOTCHA**: el E2E incrusta `.env.local` en el build: si cambia, parar el `vite preview` del puerto 4173. Supabase local en puertos 563xx. Fechas: usar la fecha del día de la prueba.
- **VALIDATE**: `npm run test:e2e` verde (los specs anteriores también).

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `dayMenu` solape | dieta A (3 oct) + B empieza hoy en la cena | desayuno/almuerzo de A, cena de B | Sí |
| `dayMenu` bloque de día | «todos los días» + lunes semana 1 | gana el del lunes | Sí |
| `roundPortion` | 557 g, paso 25 | 550 g | No |
| `roundPortion` | 36 g, paso 25 | 35 g (paso fino) | Sí |
| `roundPortion` unidades | 170 g, ud 60 g | 3 ud, 180 g | No |
| `solveMains` cruzados | lentejas + pollo | proteína y hidrato ≈ objetivo | No |
| `solveMains` topes | lentejas 60–90 | 90 g, `saturated.carbs` | Sí |
| `solveMains` propiedad | 200 objetivos | todo finito, dentro del rango | Sí |
| `computeDayPortions` reparto | 55/45 | almuerzo recibe 55 % del resto | No |
| `computeDayPortions` batido | proteína alta, batido on | `shake` en merienda, bajan gramos | Sí |
| `computeDayPortions` pareja | mismo objetivo, batido off | `shake === null` | Sí |
| `computeDayPortions` libre | cena libre | no escala la cena, almuerzo no se lleva todo | Sí |
| `buildCookingCard` | 2 personas | totales y % que suman 100 | Sí |
| `validateProfile` | batido sin alimento | error «Elige la proteína del batido.» | Sí |
| `validateFoodDraft` | unidad de ración inexistente | error en `portionUnit` | Sí |
| `currentMeal` | 16:01 | `snack` | Sí |

### Edge Cases Checklist
- [x] Sin dieta para el día, sin perfil o sin medida de una persona
- [x] Casa con un solo miembro (un panel; ficha sin reparto de olla)
- [x] Alimento/plato borrado después de importar (se ignora en el cálculo)
- [x] Comida libre; comida sin principales; opción con dos platos
- [x] Objetivo de hidratos 0 (`carbsClamped`) → principales de hidrato en su mínimo
- [x] Batido activado sin whey en el catálogo / merienda libre
- [x] Permisos: la pareja no cambia los ajustes de batido del usuario 1 (pgTAP); FK de whey de otra casa
- [ ] Concurrencia: no aplica (solo lectura en «Hoy»)
- [x] Red: fallo de carga con «Reintentar»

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
npx vitest run src/lib/dishSolver.test.ts src/lib/dayPortions.test.ts src/lib/portionRounding.test.ts src/lib/dayMenu.test.ts src/lib/cookingCard.test.ts
```
EXPECT: verde.

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: global ≥ 80 %; `dishSolver.ts`, `dayPortions.ts`, `portionRounding.ts`, `dayMenu.ts`, `cookingCard.ts` al 100 % de líneas y ramas (PRD: «lógica pura y testeada al 100 %»).

### Database Validation
```bash
npm run db:reset
npm run db:test
npm run db:types
```
EXPECT: migraciones aplicadas, pgTAP verde, `src/types/database.ts` sin diff tras regenerar dos veces.

### Build
```bash
npm run build
```
EXPECT: sin errores.

### Browser Validation
```bash
npm run test:e2e
```
Más preview `dev` (`.claude/launch.json`) a 390 px, claro y oscuro: «Hoy» con datos reales del catálogo inicial y la ficha.
EXPECT: dos paneles lado a lado sin desbordar a 390 px; un solo anillo «Ahora»; textos en español.

### Manual Validation
- [ ] «Lentejas con verduras y pollo» da gramos de pollo y lentejas distintos para usuario 1 y su pareja.
- [ ] Con el batido activado y proteína alta, aparece «Batido · usuario 1» y bajan los gramos de pollo/salmón; desactivarlo lo quita.
- [ ] A la pareja nunca le aparece el batido.
- [ ] Cambiar «Paso de ración» del pollo a 50 g cambia los gramos de «Hoy» a múltiplos de 50.
- [ ] Huevo con «Ración en unidades enteras: ud» sale en «ud».
- [ ] El lunes de cambio de dieta, el almuerzo sale de la dieta anterior.
- [ ] Ficha: totales para los dos, reparto de la olla y gramos al escribir el peso.

---

## Acceptance Criteria
- [ ] Todas las tareas hechas
- [ ] Todos los comandos de validación pasan
- [ ] Tests escritos y verdes; lógica del motor al 100 %
- [ ] Sin errores de tipos ni de lint
- [ ] «Hoy» y la ficha siguen `DESIGN.md` (comprobado a 390 px en claro y oscuro)
- [ ] Criterio de éxito del PRD (fase 5) comprobado en el E2E

## Completion Checklist
- [ ] Código con los patrones descritos (Result, lógica pura, RLS por columnas)
- [ ] Errores de carga con texto propio y `role="alert"`
- [ ] Sin `console.*`
- [ ] Tests con fábricas y nombres en español
- [ ] Sin números mágicos (constantes con nombre: `SHAKE_TRIGGER_G`, `CATEGORY_RANGE`, `DEFAULT_STEP_G`, `MEAL_WEIGHT`, `NOW_WINDOW_MIN`…)
- [ ] Archivos < 400 líneas (si `dayPortions.ts` crece, separar `mealComposition.ts`)
- [ ] Sin alcance extra (ver NOT Building)
- [ ] Autocontenido

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Conflictos con la fase 6 en paralelo**: `src/routes/router.tsx`, `src/routes/paths.ts`, `src/types/database.ts`, timestamps de migración, `src/lib/diets.ts`/`dates.ts`, `src/pages/TodayPage.tsx` (si la 6 enlaza al plan desde «Hoy»), y la lógica «qué bloque toca hoy» | Alta | Media | Migración `20261102120000` (la 6 debe usar ≥ `20261102130000`); no tocar `diets.ts` ni `dates.ts` (todo lo nuevo va en `dayMenu.ts`); `buildDayMenu` acepta `pickOption` para que la 6 enchufe la opción elegida sin reescribir; `database.ts` se regenera tras fusionar ambas ramas |
| Cantidades raras en platos reales (lentejas, cremas) | Media | Alta | Rangos por plato + por categoría; tests de propiedad; validación manual con la dieta real y ajuste de `CATEGORY_RANGE`/`MEAL_WEIGHT` antes de cerrar |
| El batido no se dispara con datos reales o se dispara siempre | Media | Media | `SHAKE_TRIGGER_G` como constante; test con objetivo alto/bajo; revisar con las medidas del 24-10-26 |
| `on delete set null (col)` en FK compuesta | Baja | Media | PG 17 lo soporta; pgTAP lo cubre |
| Rendimiento de «Hoy» (6 consultas + 1–2 detalles) | Baja | Baja | Datos de una casa; `Promise.all`; todo el cálculo en memoria |
| `ProfileForm`/`FoodFields` crecen demasiado | Media | Baja | Sección del batido en `MealSettingsFields.tsx` |

## Notes
- Decisiones tomadas en el plan (no estaban cerradas en el PRD; el usuario puede cambiarlas en la revisión): pesos de comidas escalables distintas de almuerzo/cena (desayuno 20, media mañana 10, merienda 10); rangos por categoría (proteína 60–250 g, hidrato 30–150 g); umbral del batido 5 g de proteína que falta; paso fino de 5 g cuando el paso del alimento se sale del ±10 %; «Ahora» dura 90 min desde la hora de la comida; el aviso de lo que falta se muestra por persona y día (no por comida).
- Las horas de comida son constantes hasta la fase 10; `mealSchedule.ts` es el único sitio que habrá que cambiar.
- El batido se pinta en «Hoy» y en el resultado del motor; descontarlo del stock y meterlo en la lista es de la fase 7.
- Flujo de sesiones (skill `flujo-prp`): siguiente paso = subsesión A (Sonnet) con `/ecc:prp-implement` de este plan, `use_worktree: false`. Solo A y D lanzan `db:reset`; si la fase 6 corre a la vez en otro worktree, avisar al usuario para que la relance allí tras el reset.
