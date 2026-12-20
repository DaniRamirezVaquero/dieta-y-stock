# Plan: Fase 27 — Días que repiten otros

## Summary
Tres piezas: (A) el JSON de la dieta admite `repite: { semana, dia }` en un bloque y la importación lo expande en un bloque propio con las opciones copiadas; (B) la revisión de la importación avisa si una semana trae menos días que otra y ofrece «Copiar de la semana N»; (C) la ficha de la dieta muestra los días sin almuerzo/cena con «Copiar de…», que llama a la RPC nueva `copy_diet_days`; «Plan» enlaza ahí cuando el día no tiene esa comida.

## User Story
Como persona que importa la dieta del nutricionista, quiero que los días que «repiten» otros salgan con sus comidas (y poder rellenar un día vacío de una dieta ya guardada con un toque), para no quedarme sin almuerzo ni cena en «Hoy», «Plan» y «Compra».

## Problem → Solution
La «Dieta José Manuel Aranda» (2 semanas) se importó sin sábado ni domingo de la semana 2 porque el PDF decía «igual que la semana 1» y el prompt prohíbe añadir días; no había forma de arreglarlo en la app → Gemini marca el bloque con `repite`, el cliente lo copia, la revisión avisa de los huecos y la ficha los rellena con «Copiar de…».

## Metadata
- **Complexity**: Medium-Large (N2: una migración + RPC acotada, esquema/prompt, dos pantallas)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 27 — Días que repiten otros
- **Estimated Files**: ~22 (8 nuevos)

## Decisiones (usuario 1, 28-11-2026; ya en el Decisions Log del PRD)
1. **JSON**: `repite: { semana, dia }` dentro del bloque (misma `comida`), con `opciones: []` y `libre: false`. Nada de lista aparte.
2. **Copias independientes**: bloques propios con sus opciones copiadas, **incluido** `selected` de opciones, `alt_group`/`selected` de elementos e `is_own`. Editar uno no toca el otro. Plan, Hoy y Compra no cambian.
3. **«Copiar de…» copia el día entero**: todas las comidas que le faltan a ese día (almuerzo y cena), con casillas para quitar alguna. Origen propuesto: el mismo día de otra semana.
4. **Enlace en Plan, mínimo**: componente aparte + 1–3 líneas en `PlanPage.tsx`.
5. (Del plan) La RPC es `security invoker` como `add_own_option` (RLS de `diets.sql` + comprobación de miembro), no `definer` como decía el PRD: un miembro ya puede escribir esas tablas y así no se salta RLS.
6. (Del plan) Un `repite` que apunta a un bloque inexistente **no** es error de esquema (tumbaría toda la importación al unir los trozos): se descarta al expandir y el aviso B lo enseña como día que falta.

---

## UX Design

### Before
```
Ficha · Almuerzo · Semana 2          Revisión de la importación
┌─────────────────────────┐          Comidas
│ Lun  Lentejas…          │          Almuerzo · 12 días
│ …                       │          Cena · 12 días        (nada avisa)
│ Vie  Merluza…           │
└─────────────────────────┘ (sáb y dom no aparecen)
Plan, sábado: solo desayuno, media mañana y merienda; nada explica por qué.
```

### After
```
Ficha · Almuerzo · Semana 2
┌──────────────────────────────────────┐
│ Lun  Lentejas…                       │
│ …                                    │
│ Sáb  Sin almuerzo        [Copiar de…]│  ← texto muted, botón outline 44 px
│      ┌ Copiar de  [Sábado · semana 1 ▾]│  ← al pulsar se abre en el sitio (patrón CopyWeek)
│      │ ☑ Almuerzo   ☑ Cena            │  ← solo las que faltan y el origen tiene
│      │ [Copiar]  Cancelar             │
│      └────────────────────────────────│
│ Dom  Sin almuerzo        [Copiar de…]│
└──────────────────────────────────────┘
role=status: «Copiado al sábado de la semana 2: almuerzo y cena.»

Revisión (aviso calabaza, encima de «Comidas»):
⚠ La semana 2 no trae sábado ni domingo.      [Copiar de la semana 1]

Plan, sábado (tras las tarjetas de comida):
┌ La dieta no trae almuerzo ni cena este día.  Copiar de otro día → ┐
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Importar PDF con «repite…» | El día no se crea | El día sale con las opciones del original | Expansión en cliente, en `buildImportDraft` |
| Revisión | Sin aviso | Aviso por semana con huecos + botón que copia en el borrador | Solo si otra semana tiene ese día |
| Ficha de la dieta | Días sin la comida invisibles | Fila «Sin almuerzo» + «Copiar de…» en el sitio | `?copiar=<semana>-<dia>` lo abre al llegar |
| Plan | Nada | Tarjeta con enlace a la ficha | Solo si la dieta tiene esa comida por días y ese día no |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 252-320 | Botones, Aviso, chips, Do/Don't (sin bordes de color a la izquierda, 44 px, tabular-nums) |
| P0 | `PRODUCT.md` | 53-56 | Voz: tuteo breve, botones que nombran la acción |
| P0 | `.claude/rules/importacion-y-catalogo.md` | fase 21 | `alternativas`, `buildImportDraft`, redesplegar `diet-import-chunk` si cambia el esquema |
| P0 | `src/lib/dietSchema.ts` | 118-256 | `slot`, `buildDietFileSchema` y su `superRefine` |
| P0 | `src/lib/dietImport.ts` | 20-37, 206-392 | `ItemDraft`/`SlotDraft`, `buildImportDraft` (slots en 365-377) |
| P0 | `supabase/migrations/20261201120000_own_options.sql` | all | Plantilla de RPC (miembro, bloqueo de la dieta, todo o nada, grants) |
| P0 | `supabase/tests/own_options.test.sql` | 1-60 | Plantilla pgTAP (`pg_temp.login`, `pg_temp.id`, `pg_temp.payload` con `import_diet`) |
| P0 | `src/pages/diets/DietSchedule.tsx` | all | Dónde van las filas de día que falta |
| P0 | `src/pages/plan/CopyWeek.tsx` | all | Patrón «abrir en el sitio» con `NativeSelect` |
| P1 | `src/lib/dietPrompt.ts` | 115-145 | `RULES` (regla 140 a cambiar) y `TEMPLATE` |
| P1 | `src/lib/dietChunks.ts` | 240-260 | Prompt del índice (`semanas`) y del trozo `week` («No añadas días…») |
| P1 | `supabase/functions/_shared/dietJsonSchemas.ts` | 20-35 | `slot` del esquema de Gemini |
| P1 | `supabase/functions/_shared/fakeAnswers.ts` | 35-52 | Respuesta falsa del trozo `week` |
| P1 | `src/pages/diets/import/ReviewStep.tsx` | 115-284 | Dónde va el aviso B (antes de la sección «Comidas») |
| P1 | `src/pages/diets/import/GroupedReview.tsx` | all | Componente pequeño de revisión a imitar |
| P1 | `src/lib/ownOption.ts` | 78-100 | Llamada a RPC + `markPlanChanged` + `catalogErrorMessage` |
| P1 | `src/lib/diets.ts` | 45-64, 220-285 | `DietSlot`, `Diet`, `fetchDiet`, `setDietChoices` |
| P1 | `src/lib/planResolve.ts` | 36-56 | `dietFor`, `slotFor` |
| P1 | `src/pages/plan/PlanPage.tsx` | 425-462 | Dónde se pinta el día (añadir el enlace tras las tarjetas) |
| P2 | `src/lib/dietProblems.ts` | 115-170, 400-470 | `mapItems`, `replacement.itemKeys` (las copias del borrador deben heredarlo) |
| P2 | `src/lib/catalogErrors.ts` | 40-76 | `KNOWN_ERRORS` |

## External Documentation
No external research needed — feature uses established internal patterns.

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/dietLabels.ts:4-35
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7     // ISO: 1 = lunes … 7 = domingo
export type RotationWeek = 1 | 2 | 3 | 4
export const MEAL_ORDER: MealType[] = ['breakfast', 'mid_morning', 'lunch', 'snack', 'dinner']
// MEAL_LABEL, WEEKDAY_LABEL ('Sábado'), WEEKDAY_SHORT ('Sáb')
```
JSON en español (`comida`, `semana`, `dia`, `repite`), modelo interno en inglés (`meal`, `week`, `weekday`). Mapas `MEAL_FROM_JSON` y `WEEKDAY_FROM_JSON` ya existen en `dietImport.ts`.

### SCHEMA (zod 4)
```ts
// SOURCE: src/lib/dietSchema.ts:124-130
const slot = z.object({
  comida: looseEnum(['desayuno', 'media_manana', 'almuerzo', 'merienda', 'cena']),
  semana: weekNumber.nullable().default(null),
  dia: looseEnum(['lunes', …, 'domingo']).nullable().default(null),
  libre: z.boolean().default(false),
  opciones: z.array(option).max(MAX_OPTIONS).default([]),
})
// superRefine: issue(['comidas', index, 'opciones'], 'Pon al menos una opción o márcala como libre.')
```

### ERROR_HANDLING (cliente → RPC)
```ts
// SOURCE: src/lib/ownOption.ts:79-100
const { data, error } = await supabase.rpc('add_own_option', { hid: householdId, slot: slotId, … })
if (error || !data) return failure(catalogErrorMessage(error, SAVE_FAILED))
markPlanChanged()
return success(data)
```
`KNOWN_ERRORS` en `src/lib/catalogErrors.ts`: añadir `['invalid_copy', 'No se ha podido copiar. Recarga la dieta e inténtalo de nuevo.']`.

### RPC (SQL)
```sql
-- SOURCE: supabase/migrations/20261201120000_own_options.sql
language plpgsql security invoker set search_path = '' as $$
begin
  if not (select private.is_household_member(hid)) then raise exception 'not_member'; end if;
  …
  perform 1 from public.diets d where d.household_id = hid and d.id = diet_ref for update;
  …
end; $$;
revoke execute on function public.add_own_option(...) from public, anon;
grant execute on function public.add_own_option(...) to authenticated;
```

### UI «abrir en el sitio»
```tsx
// SOURCE: src/pages/plan/CopyWeek.tsx:24-56
{!open && <Button type="button" variant="outline" onClick={() => setOpen(true)}><Copy aria-hidden />Copiar de otra semana</Button>}
{open && (<Card><NativeSelect label="Semana" value={current} onChange={setSource} options={…} hint="…" />
  <Button type="button" disabled={busy} onClick={() => onCopy(current)}>Copiar elecciones</Button>
  {error && <p role="alert" className="text-body text-destructive">{error}</p>}</Card>)}
{message && <p role="status" className="text-body text-muted-foreground tabular-nums">{message}</p>}
```
Casillas: `CheckboxRow` (`src/components/CheckboxRow.tsx`: `label`, `checked`, `onChange(checked)`).

### AVISO
```tsx
// SOURCE: src/pages/diets/choices/MainMealChoices.tsx:60
<p className="flex items-start gap-2.5 rounded-card bg-warning-soft px-3 py-[11px] text-[13.5px] text-warning-foreground">
```
Con icono `TriangleAlert` (Lucide, 20 px, `aria-hidden`), lo importante en negrita, `role="status"`.

### TEST_STRUCTURE
- Lógica pura: `src/lib/*.test.ts` con Vitest (`describe/it/expect`), fixtures de `src/lib/dietTestKit.ts`.
- RPC cliente: `src/lib/diets.test.ts:1-10` mockea `supabase` (`from`, `rpc`) y `markPlanChanged` con `vi.hoisted`.
- Pantallas: `src/pages/diets/DietDetailPage.test.tsx` (Testing Library, happy-dom, mock de `@/lib/diets`).
- pgTAP: `supabase/tests/own_options.test.sql` (`begin; select plan(N); … select * from finish(); rollback;`).

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `src/lib/dietSchema.ts` | UPDATE | Campo `repite` en `slot` + reglas en `superRefine` + etiquetas de `formatIssue` |
| `src/lib/dietRepeats.ts` | CREATE | `expandRepeats` (JSON), `missingDays`, `dayGaps`, `copyDraftDays` (borrador), `copySources` — lógica pura |
| `src/lib/dietRepeats.test.ts` | CREATE | Tests de lo anterior |
| `src/lib/dietImport.ts` | UPDATE | `buildImportDraft` llama a `expandRepeats(file.comidas)` |
| `src/lib/dietImport.test.ts` | UPDATE | Caso con `repite` (independencia de claves) |
| `src/lib/dietSchema.test.ts` | UPDATE | Validación de `repite` |
| `src/lib/dietPrompt.ts` | UPDATE | Regla nueva de `repite`, regla 140 reescrita, ejemplo en `TEMPLATE` |
| `src/lib/dietPrompt.test.ts` | UPDATE | El prompt menciona `repite` y ya no prohíbe copiar |
| `src/lib/dietChunks.ts` | UPDATE | Prompt del índice (`semanas` cuenta las repetidas) y del trozo `week` |
| `src/lib/dietChunks.test.ts` | UPDATE | Textos nuevos |
| `supabase/functions/_shared/dietJsonSchemas.ts` | UPDATE | `repite` en `slot` (esquema de Gemini) |
| `supabase/functions/_shared/fakeAnswers.ts` (+ `.test.ts`) | UPDATE | El trozo `week` trae una cena que repite |
| `src/pages/diets/import/RepeatGapsReview.tsx` (+ `.test.tsx`) | CREATE | Aviso B |
| `src/pages/diets/import/ReviewStep.tsx` | UPDATE | Monta el aviso B |
| `supabase/migrations/20261204120000_copy_diet_days.sql` | CREATE | RPC `copy_diet_days` |
| `supabase/tests/copy_diet_days.test.sql` | CREATE | pgTAP |
| `src/types/database.ts` | UPDATE | Entrada de `copy_diet_days` (regenerar con `db:types`) |
| `src/lib/diets.ts` (+ `diets.test.ts`) | UPDATE | `copyDietDays` |
| `src/lib/catalogErrors.ts` | UPDATE | `invalid_copy` |
| `src/pages/diets/CopyDayPanel.tsx` (+ `.test.tsx`) | CREATE | Panel «Copiar de…» |
| `src/pages/diets/DietSchedule.tsx` | UPDATE | Filas de día que falta |
| `src/pages/diets/DietDetailPage.tsx` (+ `.test.tsx`) | UPDATE | Estado del panel, copia, recarga, `?copiar=` |
| `src/pages/plan/MissingDietMeals.tsx` (+ `.test.tsx`) | CREATE | Enlace en Plan |
| `src/pages/plan/PlanPage.tsx` | UPDATE | Monta `MissingDietMeals` (1–3 líneas) |
| `supabase/seed.sql` | UPDATE (si aplica) | Que la dieta demo tenga un día sin cena en alguna semana para probar a mano (solo si la dieta demo es por días; si no, no tocar) |
| `e2e/diets.spec.ts` | UPDATE | Solo si cuenta días de la respuesta falsa (la cena del martes suma un día) |
| `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md` | UPDATE | Fase 27 `complete` + enlace al plan en `plans/completed/` |
| `.claude/rules/importacion-y-catalogo.md` | UPDATE | Nota técnica de la fase 27 |

## NOT Building
- Copias enlazadas o «este día sigue a aquel».
- Copiar comidas diarias (`semana`/`dia` null) o desayunos/meriendas por día: solo se copian bloques de un día concreto, sea la comida que sea, pero la UI solo ofrece las comidas que la dieta tiene por días.
- Cambiar `import_diet`, `dietPayload.ts` o cómo leen la dieta Plan/Hoy/Compra.
- Borrar o sobrescribir un bloque que ya existe (la RPC lo rechaza).
- Copiar a otra dieta.
- Arreglar datos de producción (la dieta de José Manuel Aranda ya se arregló a mano).

---

## Step-by-Step Tasks

### Task 1: Esquema JSON con `repite`
- **ACTION**: `src/lib/dietSchema.ts`.
- **IMPLEMENT**:
  - `const DAYS = ['lunes','martes','miercoles','jueves','viernes','sabado','domingo'] as const` (reutilizar para `dia` y `repite.dia`).
  - En `slot`: `repite: z.object({ semana: weekNumber, dia: looseEnum([...DAYS]) }).nullable().default(null)`.
  - En `superRefine`, por bloque con `item.repite`:
    - `semana`/`dia` del propio bloque null → `issue(['comidas', index, 'repite'], 'Un bloque que repite otro va en un día concreto: pon su semana y su día.')`
    - `item.opciones.length > 0 || item.libre` → `issue(['comidas', index, 'opciones'], 'Un bloque que repite otro no lleva opciones ni es libre: se copian del original.')`
    - Se repite a sí mismo (misma semana y día) → `issue(['comidas', index, 'repite'], 'Un bloque no puede repetirse a sí mismo.')`
    - `item.repite.semana > file.semanas` (si `file.semanas >= 1`) → mismo mensaje que la semana fuera de rango.
    - Y la regla «Pon al menos una opción o márcala como libre» **no** aplica si `item.repite`.
  - NO comprobar que el destino existe (decisión 6).
  - `formatIssue`: añadir `repite: 'el día que repite'` en el mapa de nombres de campo (junto a `semana: 'la semana'`, línea ~285) para que los mensajes de zod digan algo legible.
- **MIRROR**: SCHEMA.
- **GOTCHA**: `dietChunkSchema` (minSlots 0) y `dietFileSchema` comparten fábrica: las reglas valen en los dos. `DietFile['comidas'][number]` ganará `repite` y TypeScript obligará a tocar los fixtures que construyen bloques a mano (`dietTestKit.ts`, tests): añadir `repite: null` donde haga falta.
- **VALIDATE**: `dietSchema.test.ts`: válido con `repite`; error sin semana/día; error con opciones; error autorreferencia; válido sin opciones si repite; JSON antiguo sin `repite` sigue válido.

### Task 2: `src/lib/dietRepeats.ts` (lógica pura)
- **ACTION**: CREATE.
- **IMPLEMENT**:
```ts
type JsonSlot = DietFile['comidas'][number]
// Sustituye cada bloque con `repite` por una copia (structuredClone) de `libre` y `opciones` del bloque de la misma
// `comida` en {semana, dia}; sigue cadenas (A repite B que repite C) hasta MAX_REPEAT_DEPTH = 4 y descarta lo que no
// resuelve (destino inexistente o ciclo). Devuelve también los descartados para tests/depuración.
export function expandRepeats(slots: JsonSlot[]): { slots: JsonSlot[]; dropped: number }
// Cada bloque resultante lleva repite: null.

type DaySlot = { meal: MealType; week: RotationWeek | null; weekday: Weekday | null }
export type MissingDay = { week: RotationWeek; weekday: Weekday; meals: MealType[] }
// Comidas «por días» de la dieta: las que no tienen bloque de «todos los días» y sí alguno con día.
export function dailyMeals(slots: DaySlot[]): MealType[]
// Para cada semana 1..rotationWeeks y día 1..7, las comidas por días que ese día no tiene. Ordenado por semana y día.
// mode 'any' (ficha y Plan): cualquier día sin la comida. mode 'otherWeek' (revisión): solo si otra semana sí tiene
// esa comida ese día de la semana.
export function missingDays(slots: DaySlot[], rotationWeeks: number, mode: 'any' | 'otherWeek'): MissingDay[]
// Aviso B: por semana, los días que faltan ('otherWeek') y la semana de la que copiar (la anterior más cercana que
// tenga TODAS las comidas que faltan ese día; si no, la siguiente). Una entrada por semana con huecos.
export type WeekGap = { week: RotationWeek; days: Array<{ weekday: Weekday; meals: MealType[]; fromWeek: RotationWeek }> }
export function weekGaps(slots: DaySlot[], rotationWeeks: number): WeekGap[]
// Orígenes para «Copiar de…» del día (week, weekday) que no tiene `meals`: los (semana, día) que tienen al menos
// una de esas comidas, primero el mismo día de otras semanas (la anterior más cercana primero), luego los demás
// días por orden. Cada uno con las comidas que puede dar.
export type CopySource = { week: RotationWeek; weekday: Weekday; meals: MealType[] }
export function copySources(slots: DaySlot[], target: MissingDay): CopySource[]
// Copia en el borrador de importación los bloques `meals` de (fromWeek, weekday) a (toWeek, weekday): claves
// nuevas para bloque, opciones y elementos (newId), mismo altGroup/selected. Si una clave de elemento copiada está
// en newFoods[].replacement.itemKeys (o .units) o newDishes[].replacement.itemKeys, se añade también la clave nueva
// (así «Deshacer» de «Usar otro» deshace las copias). No pisa un bloque que ya exista.
export function copyDraftDays(
  draft: ImportDraft,
  copies: Array<{ meal: MealType; fromWeek: RotationWeek; toWeek: RotationWeek; weekday: Weekday }>,
  newId?: () => string,
): ImportDraft
```
- **MIRROR**: estilo de `src/lib/dietAlternatives.ts` (funciones pequeñas, comentario de una línea en español por función exportada).
- **IMPORTS**: `MealType`, `RotationWeek`, `Weekday` de `@/lib/dietLabels`; `DietFile` de `@/lib/dietSchema`; `ImportDraft` de `@/lib/dietImport` (solo `import type` para evitar ciclos).
- **GOTCHA**: `expandRepeats` debe copiar del bloque ORIGINAL ya expandido (cadenas) y no mutar la entrada. El `replacement` de `NewDish` es `{ dishId, itemKeys }` y el de `NewFood` `{ foodId, itemKeys, ingredientKeys, units }` (`units` es `Record<itemKey, unitName|null>`).
- **VALIDATE**: `dietRepeats.test.ts` — expande copia simple, cadena, ciclo descartado, destino inexistente descartado, opciones copiadas son objetos distintos; `missingDays` en dieta de 2 semanas con la 2 de lun–vie (otherWeek → sáb y dom de la 2; any en dieta lun–vie en todas → sáb y dom de cada semana; otherWeek → nada); comida con bloque diario no cuenta; `weekGaps` elige semana anterior y si no la siguiente; `copySources` orden; `copyDraftDays` claves nuevas, `replacement.itemKeys` extendido, no pisa existentes.

### Task 3: Expansión en `buildImportDraft`
- **ACTION**: `src/lib/dietImport.ts`, línea ~365: `const { slots: comidas } = expandRepeats(file.comidas)` y mapear `comidas` en vez de `file.comidas`.
- **GOTCHA**: `itemsOf` usa `newId()` por elemento: al mapear las copias ya expandidas las claves salen distintas solas. `applyGenerics` corre antes (en `draftFor` de `ImportDietPage`) y no ve opciones en los bloques `repite`: correcto, la copia hereda lo ya juntado. Si `applyGenerics` recorre `file.comidas` y crea bloques nuevos, comprobar que conserva `repite` (spread del bloque).
- **VALIDATE**: `dietImport.test.ts`: archivo con cena del martes `repite` lunes → dos `SlotDraft` con mismas opciones/targets y claves distintas.

### Task 4: Prompt y esquema de Gemini
- **ACTION**:
  - `src/lib/dietPrompt.ts` `RULES`: sustituir la regla «No añadas días que no estén en la dieta…» por: `'Si la dieta dice que un día repite otro («el sábado, igual que el de la semana 1», «el fin de semana como la semana anterior», «el martes igual que el lunes», «la semana 3 es la 1»), pon un bloque por cada comida de ese día con su \`semana\` y \`dia\`, \`opciones: []\` y \`repite: { "semana": N, "dia": "…" }\` apuntando al día original de la misma comida; la app copia sus opciones. No inventes días que la dieta no tenga ni repita: si la semana 2 trae solo de lunes a viernes y no dice nada del fin de semana, no pongas sábado ni domingo.'` En `TEMPLATE.comidas` añadir un ejemplo: `{ comida: 'almuerzo', semana: 2, dia: 'lunes', repite: { semana: 1, dia: 'lunes' }, opciones: [] }` (con `semanas: 2` ya en la plantilla).
  - `src/lib/dietChunks.ts`: prompt del índice (línea ~242): `semanas` = «número de semanas del ciclo de almuerzos y cenas, de 1 a 4, **contando las que repiten otra** («la semana 3 es igual que la 1» son 3); si la semana 2 solo trae de lunes a viernes, siguen siendo 2». Trozo `week` (línea ~256): cambiar «No añadas días que no estén en el texto.» por «Si el texto dice que un día o la semana entera repite otro, pon esos bloques con \`opciones: []\` y \`repite\` (semana y día del original, misma comida). No añadas días de los que el texto no diga nada.»
  - `supabase/functions/_shared/dietJsonSchemas.ts` `slot.properties`: `repite: { type: 'object', properties: { semana: { type: 'integer', minimum: 1, maximum: 4 }, dia: en([...días]) }, required: ['semana', 'dia'] }` (no en `required` del bloque).
  - `fakeAnswers.ts`, trozo `week`: añadir `{ comida: 'cena', semana: 1, dia: 'martes', libre: false, opciones: [], repite: { semana: 1, dia: 'lunes' } }`. Ajustar `fakeAnswers.test.ts` si valida contra `dietChunkSchema`.
- **GOTCHA**: `_shared/` sin APIs de Deno (se testea con Vitest). Cambiar el esquema de Gemini obliga a **redesplegar `diet-import-chunk`** antes de fusionar (lo hace la sesión principal). Revisar si algún test/E2E cuenta los días de la respuesta falsa («Cena · 1 día» → «2 días»).
- **VALIDATE**: `dietPrompt.test.ts` y `dietChunks.test.ts` contienen `repite`; el prompt ya no contiene «No añadas días que no estén en la dieta».

### Task 5: Aviso B en la revisión
- **ACTION**: CREATE `src/pages/diets/import/RepeatGapsReview.tsx` y montarlo en `ReviewStep.tsx` justo antes de `<section>` «Comidas».
- **IMPLEMENT**: props `{ draft: ImportDraft; onChange: (draft: ImportDraft) => void }`. `weekGaps(draft.slots, draft.rotationWeeks)`; nada si vacío. Por cada `WeekGap`, un Aviso (patrón AVISO) con `TriangleAlert`: «**La semana 2 no trae sábado ni domingo.**» (días con `WEEKDAY_LABEL` en minúscula unidos con «, » y « ni » el último; si faltan solo comidas sueltas: «La semana 2 no trae cena el sábado.» — usar `MEAL_LABEL` en minúscula, «almuerzo ni cena» si son las dos) y un `Button variant="outline"` «Copiar de la semana 1» (si los días tienen distinto `fromWeek`, un botón por semana origen). Al pulsar: `onChange(copyDraftDays(draft, copies))` y anunciar en el `role="status"` de `ReviewStep` («Copiados sábado y domingo de la semana 1.») — `ReviewStep` ya tiene `announcement`; si no se puede reutilizar desde fuera, el componente lleva su propio `<p role="status" aria-live="polite" className="sr-only">` siempre montado.
- **GOTCHA**: botón ≥ 44 px (`min-h-11`); sin bordes de color a la izquierda; con `rotationWeeks === 1` nunca hay aviso (`otherWeek`). El usuario puede cambiar «Semanas» en la revisión: el aviso se recalcula solo.
- **VALIDATE**: `RepeatGapsReview.test.tsx`: sale el texto, el botón llama a `onChange` con los bloques copiados, sin huecos no pinta nada.

### Task 6: Migración `copy_diet_days`
- **ACTION**: CREATE `supabase/migrations/20261204120000_copy_diet_days.sql`.
- **IMPLEMENT**:
```sql
-- Fase 27: «Copiar de…» en la ficha de la dieta. Copia bloques de un día a otro día de la misma dieta como bloques
-- propios (independientes): opciones con su selected/is_own y elementos con alt_group/selected. Dato compartido de
-- la casa → cualquier miembro (RLS de diets.sql, sin cambios). Todo o nada. Devuelve cuántos bloques ha creado.
-- copies: [{meal, from_week, from_weekday, to_week, to_weekday}], de 1 a 56.
create function public.copy_diet_days(hid uuid, diet uuid, copies jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  weeks_ref smallint;
  c record;
  source_slot record;
  new_slot uuid;
  opt record;
  new_option uuid;
  created integer := 0;
begin
  if not (select private.is_household_member(hid)) then raise exception 'not_member'; end if;
  select d.rotation_weeks into weeks_ref from public.diets d where d.household_id = hid and d.id = diet for update;
  if not found then raise exception 'not_found'; end if;
  if jsonb_typeof(copies) is distinct from 'array' or jsonb_array_length(copies) not between 1 and 56 then
    raise exception 'invalid_copy';
  end if;
  for c in
    select (x->>'meal')::public.meal_type as meal, (x->>'from_week')::smallint as fw, (x->>'from_weekday')::smallint as fd,
           (x->>'to_week')::smallint as tw, (x->>'to_weekday')::smallint as td
    from jsonb_array_elements(copies) x
  loop
    if c.tw is null or c.td is null or c.tw not between 1 and weeks_ref or c.td not between 1 and 7
       or (c.fw = c.tw and c.fd = c.td) then
      raise exception 'invalid_copy';
    end if;
    select s.id, s.is_free into source_slot from public.diet_slots s
    where s.household_id = hid and s.diet_id = diet and s.meal = c.meal and s.week = c.fw and s.weekday = c.fd;
    if not found then raise exception 'invalid_copy'; end if;
    -- El destino no puede existir (tampoco creado por otra copia de esta misma llamada): lo dice el índice único,
    -- pero se comprueba para dar 'invalid_copy' y no un 23505.
    if exists (select 1 from public.diet_slots s where s.household_id = hid and s.diet_id = diet and s.meal = c.meal
               and s.week = c.tw and s.weekday = c.td) then
      raise exception 'invalid_copy';
    end if;
    insert into public.diet_slots (household_id, diet_id, meal, week, weekday, is_free)
    values (hid, diet, c.meal, c.tw, c.td, source_slot.is_free) returning id into new_slot;
    for opt in select o.* from public.diet_options o where o.household_id = hid and o.slot_id = source_slot.id
               order by o.position loop
      insert into public.diet_options (household_id, slot_id, position, name, description, selected, is_own)
      values (hid, new_slot, opt.position, opt.name, opt.description, opt.selected, opt.is_own)
      returning id into new_option;
      insert into public.diet_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, position, alt_group, selected)
      select hid, new_option, i.dish_id, i.food_id, i.amount, i.unit_id, i.position, i.alt_group, i.selected
      from public.diet_option_items i where i.household_id = hid and i.option_id = opt.id;
    end loop;
    created := created + 1;
  end loop;
  return created;
end;
$$;
revoke execute on function public.copy_diet_days(uuid, uuid, jsonb) from public, anon;
grant execute on function public.copy_diet_days(uuid, uuid, jsonb) to authenticated;
```
- **MIRROR**: RPC (SQL).
- **GOTCHA**: un `cast` inválido (`'abc'::meal_type`) lanza otro error: envolver la lectura de `copies` en un bloque `begin … exception when others then raise exception 'invalid_copy'; end;` como hace `add_own_option` con `perform count(...)`. Antes de escribirla, **comprobar en la rama** si la fase 25 (u otra) ha añadido columnas a `diet_options`/`diet_option_items` (`grep -n "alter table public.diet_option" supabase/migrations`): si las hay, copiarlas también. `rotation_weeks` es la columna de `diets` (comprobar nombre en `20261101140000_diets.sql`).
- **VALIDATE**: pgTAP (Task 7).

### Task 7: pgTAP `supabase/tests/copy_diet_days.test.sql`
- **IMPLEMENT** (plantilla de `own_options.test.sql`: usuarios admin/pareja/intruso, `pg_temp.login`, `pg_temp.id`, dieta vía `import_diet` con `rotation_weeks` 2, almuerzo y cena del sábado (6) en la semana 1 con 2 opciones, una `selected=false`, y un elemento con `alt_group`):
  1. la pareja (miembro no admin) copia almuerzo+cena sáb s1 → sáb s2: devuelve 2;
  2. existen los bloques nuevos con `is_free` igual;
  3. mismas opciones (nombre, posición, `selected`, `is_own`) y elementos (`alt_group`, `selected`, `amount`, `unit_id`) con ids distintos;
  4. cambiar una opción copiada no cambia la original (independencia);
  5. destino que ya existe → `throws_ok(..., 'invalid_copy')` y nada creado (todo o nada: una lista con una copia buena y una mala no deja la buena);
  6. origen inexistente → `invalid_copy`;
  7. `to_week` > `rotation_weeks` → `invalid_copy`;
  8. lista vacía o no array → `invalid_copy`;
  9. intruso → `not_member`;
  10. anon sin `execute` (`throws_ok` con 42501 o `has_function_privilege`).
- **VALIDATE**: `npm run db:test` en verde.

### Task 8: Cliente `copyDietDays` y tipos
- **ACTION**: `src/lib/diets.ts`:
```ts
export type DayCopy = { meal: MealType; fromWeek: RotationWeek; fromWeekday: Weekday; toWeek: RotationWeek; toWeekday: Weekday }
// Copia bloques de un día a otro de la misma dieta (bloques propios). Devuelve cuántos ha creado.
export async function copyDietDays(householdId: string, dietId: string, copies: DayCopy[]): Promise<Result<number>> {
  const { data, error } = await supabase.rpc('copy_diet_days', {
    hid: householdId, diet: dietId,
    copies: copies.map((c) => ({ meal: c.meal, from_week: c.fromWeek, from_weekday: c.fromWeekday, to_week: c.toWeek, to_weekday: c.toWeekday })),
  })
  if (error || data === null) return failure(catalogErrorMessage(error, SAVE_FAILED))
  markPlanChanged()
  return { data, error: null }
}
```
  `src/lib/catalogErrors.ts`: `['invalid_copy', 'No se ha podido copiar. Recarga la dieta e inténtalo de nuevo.']`. `src/types/database.ts`: `npm run db:types` (con la pila que uses; ver Validación) — si la regeneración trae cambios ajenos, añadir **solo** la entrada `copy_diet_days` a mano en `Functions` (orden alfabético, entre `confirm_meal`… y la siguiente).
- **VALIDATE**: `diets.test.ts`: llama a `rpc('copy_diet_days', {...})` con el payload en snake_case, marca el plan, error → mensaje.

### Task 9: Ficha — filas de día que falta y panel «Copiar de…»
- **ACTION**: CREATE `src/pages/diets/CopyDayPanel.tsx`; UPDATE `DietSchedule.tsx` y `DietDetailPage.tsx`.
- **IMPLEMENT**:
  - `DietSchedule` recibe además `missing: MissingDay[]` (de `missingDays(diet.slots, diet.rotationWeeks, 'any')`), `copying: { week, weekday } | null`, `onOpenCopy(day: MissingDay)`, y un `renderPanel` o los props del panel. En `WeekCard`, mezclar por `weekday` los bloques existentes y los días que faltan de esa comida y semana; una fila que falta: `<DayName>` + `<p className="text-body text-muted-foreground">Sin {MEAL_LABEL[meal].toLowerCase()}</p>` + `Button variant="outline" size` con `min-h-11` «Copiar de…» (`aria-label` «Copiar de otro día al sábado de la semana 2» —sin «de la semana N» si `rotationWeeks === 1`—). Si `copying` es ese día, debajo de la fila (solo en la primera comida que falta de ese día, para no duplicar el panel) va `<CopyDayPanel>`.
  - `CopyDayPanel` props: `{ target: MissingDay; sources: CopySource[]; showWeek: boolean; busy: boolean; error: string | null; onCopy(source: CopySource, meals: MealType[]): void; onCancel(): void }`. `NativeSelect` «Copiar de» con `sources` (label «Sábado · semana 1», o «Sábado» si `!showWeek`), primero elegido; `CheckboxRow` por cada comida de `target.meals` que el origen elegido tenga (marcadas; al cambiar de origen se recalculan), primario «Copiar» deshabilitado sin ninguna marcada o con `busy`, `Button variant="ghost"` «Cancelar». Error en `role="alert"`. Al abrir, foco en el select; Escape o «Cancelar» cierran y devuelven el foco al botón «Copiar de…» de esa fila. Sin orígenes (`sources.length === 0`): «Esta dieta no tiene otro día con esas comidas.» y solo «Cancelar».
  - `DietDetailPage`: estado `copying`, `copyBusy`, `copyError`, `copyMessage`. `onCopy` → `copyDietDays(householdId, diet.id, meals.map(...))`; éxito → `fetchDiet` de nuevo y `setDiet`, cerrar, mensaje `role="status"` (siempre montado, `sr-only` no: visible como en CopyWeek, debajo de «Elegir opciones») «Copiado al sábado de la semana 2: almuerzo y cena.». Leer `useSearchParams()` → `copiar=2-6`: si corresponde a un `MissingDay`, abrir ese panel al cargar y `scrollIntoView` su fila (`data-copy-day="2-6"`); quitar el parámetro tras usarlo (`setParams` con `replace: true`).
- **MIRROR**: UI «abrir en el sitio», `CheckboxRow`, `NativeSelect`.
- **GOTCHA**: DESIGN: un solo primario por recipiente (el panel es un `Card`/bloque `rounded-inner bg-muted` dentro del `WeekCard`: usar el bloque inner, no otro Card con sombra). Textos: «Sin almuerzo», «Copiar de…», «Copiar», «Cancelar». Comprobar en 390 px, claro y oscuro. Los tests de `DietDetailPage` mockean `@/lib/diets` (añadir `copyDietDays`).
- **VALIDATE**: `CopyDayPanel.test.tsx` (orígenes, casillas según origen, llama `onCopy` con lo marcado, Escape cancela); `DietDetailPage.test.tsx` (fila «Sin almuerzo» en la semana 2 de una dieta con huecos, copiar llama a `copyDietDays` y recarga, error visible, `?copiar=2-6` abre el panel).

### Task 10: Enlace en Plan
- **ACTION**: CREATE `src/pages/plan/MissingDietMeals.tsx`; UPDATE `PlanPage.tsx`.
- **IMPLEMENT**: `MissingDietMeals({ date, diets }: { date: string; diets: Diet[] })`: para cada `meal` de `MEAL_ORDER`, `diet = dietFor(diets, date, meal)`; si `diet && !slotFor(diet, date, meal) && dailyMeals(diet.slots).includes(meal)` → falta. Agrupar por dieta (normalmente una). Nada si no falta nada. Si falta: `Card` con `CardDescription` «La dieta no trae {almuerzo ni cena | cena} este día.» y `Link` (clase de enlace de `DietSchedule`: `inline-flex min-h-11 items-center underline underline-offset-2`) «Copiar de otro día» a `` `${dietPath(diet.id)}?copiar=${rotationWeekOn(diet, date)}-${isoWeekday(date)}` ``. En `PlanPage.tsx`, justo después del bloque `{day && day.meals.length > 0 ? (...) : (...)}` (línea ~462): `<MissingDietMeals date={activeDate} diets={current.diets} />`. Comprobar que `current.diets` es `Diet[]` (con `slots`); si es `DietSummary[]`, usar lo que `resolveWeek` recibe.
- **IMPORTS**: `dietFor`, `slotFor` de `@/lib/planResolve`; `rotationWeekOn` de `@/lib/diets`; `isoWeekday` de `@/lib/dates`; `dietPath` de `@/routes/paths`; `dailyMeals` de `@/lib/dietRepeats`.
- **GOTCHA**: `PlanPage.tsx` lo toca también la fase 25 (en paralelo): mínimo cambio, solo import + una línea. No tocar `PlanMealCard`.
- **VALIDATE**: `MissingDietMeals.test.tsx` (dieta sin cena el sábado → texto y `href` `/dietas/<id>?copiar=2-6`; día completo → nada; comida con bloque diario → nada).

### Task 11: Cerrar la fase
- PRD: fila 27 → `complete` con `[fase27-dias-repetidos.plan.md](../plans/completed/fase27-dias-repetidos.plan.md)`; mover este plan a `.claude/PRPs/plans/completed/`.
- `.claude/rules/importacion-y-catalogo.md`: viñeta «Días que repiten otros (fase 27; migración `copy_diet_days`)»: `repite` en el bloque y `expandRepeats` en `buildImportDraft` (destino inexistente se descarta, no es error); `missingDays`/`weekGaps`/`copySources`/`copyDraftDays` en `src/lib/dietRepeats.ts`; aviso `RepeatGapsReview`; «Copiar de…» en la ficha con `?copiar=<semana>-<dia>` desde Plan (`MissingDietMeals`); la RPC copia `selected`, `is_own`, `alt_group` — si se añade una columna a `diet_options`/`diet_option_items`, añadirla a `copy_diet_days`; despliegue: `apply_migration copy_diet_days` → `npx supabase functions deploy diet-import-chunk` → fusionar.
- Añadir `src/pages/plan/MissingDietMeals*` a los `paths` de esa regla.

---

## Testing Strategy

### Unit Tests
| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| schema repite válido | bloque sáb s2 con `repite {1, sabado}`, sin opciones | ok | |
| schema repite con opciones | `repite` + 1 opción | error en `opciones` | sí |
| schema autorreferencia | sáb s1 repite sáb s1 | error en `repite` | sí |
| expandRepeats cadena | mar→lun, mié→mar | mié con opciones del lunes | sí |
| expandRepeats ciclo | a→b, b→a | ambos descartados, `dropped` 2 | sí |
| missingDays otherWeek | s1 lun–dom, s2 lun–vie | s2 sáb y dom, almuerzo y cena | |
| missingDays any | todas lun–vie | sáb/dom de cada semana | |
| weekGaps origen | s1 y s3 completas, s2 sin sáb | `fromWeek` 1 | |
| copyDraftDays | copia sáb s1→s2 | claves nuevas, mismo target, replacement extendido | sí |
| copyDietDays | 2 copias | rpc snake_case, `markPlanChanged` | |
| RPC (pgTAP) | ver Task 7 | 10 casos | sí |

### Edge Cases Checklist
- [ ] Dieta de 1 semana: sin aviso B; en la ficha, «Copiar de…» propone otros días de la misma semana.
- [ ] Día libre como origen: la copia es libre.
- [ ] Doble pulsación de «Copiar»: `busy` deshabilita; la RPC rechaza el destino ya creado.
- [ ] Otro miembro copió antes: `invalid_copy` → mensaje y recargar.
- [ ] Permiso: miembro no admin puede (dato compartido de la casa).

---

## Validation Commands

**Base local**: la comparte la fase 25 (`fase25-por-persona`). No lances `db:reset` ni E2E sobre 563xx sin avisarla por `SendMessage`; mejor una **pila aislada**: copiar `supabase/` a una carpeta del scratchpad, cambiar `project_id` y los puertos a 573xx (e `inspector_port`) en su `config.toml`, y `npx supabase start --workdir <carpeta> -x studio,vector,logflare,realtime,storage-api,imgproxy,postgres-meta`, luego `db reset`, `test db` y `gen types --local` con `--workdir`. Para E2E/preview pasar `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` de esa pila; `supabase/functions/.env` con `GEMINI_FAKE=1` y `USDA_FAKE=1`. Al terminar: `npx supabase stop --no-backup --workdir <carpeta>`. Si queda un `vite preview` en 4173, pararlo antes del E2E.

```bash
npm run typecheck && npm run lint && npm test && npm run test:coverage
npm run db:test        # (o su equivalente en la pila aislada)
npm run build
npx playwright test e2e/diets.spec.ts e2e/plan.spec.ts
```
EXPECT: todo en verde, cobertura ≥ 80 %.

### Manual / Browser Validation
- [ ] Ficha de la dieta demo (o una importada con la respuesta falsa) a 390 px, claro y oscuro: fila «Sin …», panel, copiar, mensaje.
- [ ] Revisión de la importación con un JSON pegado de 2 semanas sin fin de semana en la 2: aviso y copia.
- [ ] Plan en un día sin cena: tarjeta y enlace que abre el panel en la ficha.
- [ ] `/impeccable critique` de la ficha y del aviso (P0 y P1 ahora).

---

## Acceptance Criteria
- [ ] Un JSON con `repite` da bloques propios con las opciones del original (independientes).
- [ ] La revisión avisa de los días que faltan respecto a otra semana y los copia con un toque.
- [ ] En una dieta guardada, rellenar un día sin almuerzo ni cena cuesta «Copiar de…» + «Copiar».
- [ ] Plan enlaza a la ficha cuando el día no tiene esa comida.
- [ ] typecheck, lint, tests, cobertura, pgTAP, build y E2E tocados en verde.

## Completion Checklist
- [ ] Patrones de `own_options.sql`, `CopyWeek.tsx`, `GroupedReview.tsx` seguidos
- [ ] Errores con `catalogErrorMessage` y `role="alert"`
- [ ] Sin `console.log` ni hex sueltos; textos en español
- [ ] PRD y regla actualizados en el mismo cambio

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Fase 25 en paralelo** toca `src/types/database.ts` | Alta | Conflicto de fusión | Añadir solo la entrada `copy_diet_days`; quien fusione segundo rebasa y regenera con `db:types` |
| **Fase 25** usa timestamps de migración cercanos | Media | Orden de migraciones | Esta usa `20261204120000_copy_diet_days`; si la 25 usa la misma fecha, renombrar a `…130000` al rebasar |
| **Fase 25** toca `PlanPage.tsx` | Alta | Conflicto pequeño | Solo import + 1 línea en un punto estable (tras el bloque de tarjetas) |
| **Fase 25** añade columnas por persona a `diet_options`/`diet_option_items` | Baja | Copias incompletas | Comprobar antes de escribir la RPC; anotado en la regla |
| Gemini no emite `repite` o lo emite mal | Media | Días que faltan otra vez | El aviso B y «Copiar de…» lo cubren; `repite` roto se descarta sin tumbar la importación |
| `semanas` del índice cambia de sentido («contando las repetidas») | Baja | Rotación mal | Texto explícito con ejemplo; la revisión deja cambiar «Semanas» |
| Respuesta falsa con una cena más rompe un E2E que cuenta días | Media | E2E rojo | Revisar `e2e/diets*.spec.ts` y ajustar la cuenta |
| Base local compartida con la 25 | Alta | Tests que pisan datos ajenos | Pila aislada en 573xx (ver Validación) |

## Notes
- Despliegue (lo hace la sesión principal tras verificar): `apply_migration` con nombre `copy_diet_days` en `uweuyuntaatindibplzs` → `list_migrations` → `npx supabase functions deploy diet-import-chunk` → fusionar.
- La dieta de José Manuel Aranda ya se arregló a mano: no tocar datos de producción.
