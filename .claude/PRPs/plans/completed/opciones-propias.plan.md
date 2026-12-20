# Fase 23 · Opciones propias (N2)

## Context
Hoy solo `import_diet` crea opciones de dieta, así que lo que se come de verdad y no viene tal cual en la dieta
(«Tostada con tomate, AOVE y jamón») no se puede planificar: ni la compra ni los macros lo ven. La fase añade
«Añadir opción» en la tarjeta de una comida de «Plan». La opción se guarda en `diet_options`/`diet_option_items`
de la dieta de esa comida, marcada (`selected`) y con una señal de «propia». A partir de ahí la usan sola toda la
app (plan, Hoy, compra, avisos, confirmación), que resuelve las opciones al leer con `toDiet` → `dietOptions.ts`.

Decisiones del usuario 1 (28-11-2026, van al Decisions Log del PRD):
1. Al guardar, la opción **queda elegida ese día** (`plan_choices`); si ese día iba en una tanda, sale de ella con el aviso de siempre.
2. Alcance por defecto: desayuno, media mañana y merienda → «Todos los días»; almuerzo y cena → «Solo este día». Se cambia en el formulario. Si esa comida tiene un único bloque (`week` null), no se pregunta.
3. Insignia **«Propia»** junto al nombre de la opción en `PlanMealCard`.

Reglas de convivencia con la fase 24, que va en paralelo: no tocar `ConfirmMealForm`, `shoppingNeeds.ts`,
`shoppingList.ts` ni la importación. La migración lleva fecha `20261201120000`. La base local es compartida: nada
de `db:reset`; se aplica la migración con `npx supabase migration up`, y antes se avisa a la sesión de la 24
(`local_15d1bff2-…`), igual que antes del E2E.

## 1. Migración `supabase/migrations/20261201120000_own_options.sql`
```sql
alter table public.diet_options add column is_own boolean not null default false;

-- add_own_option(hid, slot, all_days, name, description, items) returns uuid (la opción creada en `slot`).
-- items: [{dish_id|food_id, amount?, unit_id?}], 1–12. Todo o nada; security invoker (RLS de diets.sql: miembro).
```
Cuerpo (plpgsql, `set search_path = ''`, mismo estilo que `set_diet_choices`):
- `not_member` si `not private.is_household_member(hid)`.
- Lee el bloque (`household_id = hid and id = slot`) y su `diet_id`, `meal`, `week`; `not_found` si no existe. Bloquea la dieta con `for update`, como `set_diet_choices`.
- `invalid_option` si: el bloque es libre; el nombre recortado no mide 1–120; la descripción pasa de 500; `items` no es un array de 1–12; algún elemento no tiene exactamente uno de `dish_id`/`food_id`; un plato lleva `amount` o `unit_id`; `amount` está fuera de 0 < x ≤ 9999.99; `unit_id` va sin `amount` o no es de ese alimento (`food_units`); el plato o el alimento no es de `hid`. Los casts erróneos se convierten también en `invalid_option` (bloque `exception when others`, como en `set_diet_choices`).
- Bloques destino: con `all_days and week is not null`, todos los bloques no libres de esa dieta y comida; si no, solo `slot`.
- Por cada bloque destino: insertar la opción con `position = coalesce(max(position), -1) + 1`, `selected = true`, `is_own = true`, el nombre y la descripción, y sus elementos (`alt_group` null, `selected` true, `position` = orden de entrada). Devuelve el id de la opción del bloque `slot`.
- `revoke … from public, anon; grant … to authenticated`.

pgTAP `supabase/tests/own_options.test.sql` (copiar la estructura de `diet_choices.test.sql`: usuarios, `pg_temp.login`, `pg_temp.id` e `import_diet` con una dieta de 1 semana que tiene desayuno por día L y M, un almuerzo L, una cena libre y un bloque general de merienda):
- `all_days` crea una opción por bloque no libre de la comida, con `selected` e `is_own`, al final (`position`), y con elementos copiados; el id devuelto es la del bloque pedido.
- `all_days = false` solo toca el bloque; en un bloque general (`week` null) crea una sola opción.
- Las opciones importadas tienen `is_own = false`.
- `invalid_option`: bloque libre, `items` vacíos o con 13, plato con cantidad, los dos ids, unidad de otro alimento, alimento de otra casa, nombre vacío o de 121 caracteres.
- `not_member` (intruso) y `not_found` (bloque de otra casa); el intruso no ve nada nuevo por RLS.

Tipos: `npx supabase migration up` (solo aplica la pendiente) → `npm run db:types`. Comprobar que el diff de `src/types/database.ts` solo trae `is_own` y `add_own_option`; si trae algo de la 24, quitarlo. Se avisa en la PR.

## 2. Cliente
- `src/lib/dietOptions.ts`: `RawOption.own: boolean`; `resolveOption` lo pasa. `src/lib/diets.ts`: `DietOption.own: boolean`, `is_own` en `DIET_DETAIL_COLUMNS` y en el mapeo de `toDiet`. Actualizar fábricas y fixtures de tests (`dietTestKit.ts` y los que construyan `DietOption`) con `own: false`.
- Nuevo `src/lib/ownOption.ts` (puro, más una llamada):
  - `type OwnItemDraft = { key: string; target: '' | \`dish:${id}\` | \`food:${id}\`; amount: string; unitId: string }`
  - `type OwnOptionDraft = { name: string; allDays: boolean; items: OwnItemDraft[] }`
  - `defaultAllDays(meal: MealType): boolean` → `LIGHT_MEALS.includes(meal)` (de `dietOptions.ts`).
  - `hasDayChoice(diet: Diet, slot: DietSlot): boolean` → `slot.week !== null` y hay más de un bloque no libre de esa comida.
  - `targetCount(diet, slot, allDays)`: cuántos bloques recibirá la opción (para el texto «En los 14 almuerzos…»).
  - `validateOwnOption(draft, foods): Result<OwnOptionInput>` con errores por campo (`name`, `items`, `item:<key>`): nombre de 1 a 120 caracteres, de 1 a 12 elementos todos elegidos, cantidad con `parseDecimal` (vacía = sin cantidad, solo en alimentos), unidad solo con cantidad. Textos en español.
  - `addOwnOption(householdId, slotId, input): Promise<Result<string>>` → `supabase.rpc('add_own_option', …)`, errores con `catalogErrorMessage(error, SAVE_FAILED)` (mapear `invalid_option` a un texto legible) y `markPlanChanged()` al guardar.
  - Tests `src/lib/ownOption.test.ts`: validación (cada error), `defaultAllDays`, `hasDayChoice`/`targetCount` con dietas de 1 y 2 semanas y de bloque general, y la llamada RPC con el `supabase` mockeado (payload, `markPlanChanged`, error).

## 3. UI (lectura P0: `DESIGN.md`, `PRODUCT.md`)
- **`PlanMealCard.tsx`**:
  - Insignia `<Badge>Propia</Badge>` junto al nombre en `OptionChoice`, tanto en la opción única como en cada radio.
  - Botón ghost «Añadir opción» (icono `Plus` de Lucide, estilo de `WholeWeekButton`, ≥ 44 px, `aria-label` «Añadir opción a {comida} del {día}») en comidas no libres; prop nueva `onAddOption(meal)`.
- **Sub-vista `src/pages/plan/OwnOptionForm.tsx`** (patrón de `BatchEditor`: ruta por parámetro `?opcion=<fecha>.<comida>`, con `planPath` ampliado o un `ownOptionPath(monday, date, meal)` en `routes/paths.ts`; el atrás del móvil vuelve al plan; foco al título al entrar y, al volver, al botón «Añadir opción» de esa tarjeta, con `data-add-option`):
  - `BackButton` «Volver al plan», `h1` «Nueva opción» (`text-display`) y el subtítulo «{Comida} · {día largo}».
  - `Card` con el campo «Nombre» (`Field` + `Input`).
  - `Card` «Qué lleva»: filas con `SearchSelect` (secciones «Platos» y «Alimentos», a partir de `fetchDishes` + `fetchFoods` cargados al montar, con `Loading` mientras llegan) y, si es un alimento, la cantidad (`inputMode="decimal"`, `tabular-nums`, pista «Vacío = sin cantidad») y la unidad (`NativeSelect`: g + `food.units`); «Quitar» por fila y «Añadir plato o alimento». Nota corta: «Los platos se ajustan a cada persona; los alimentos sueltos son la cantidad de cada uno.»
  - Alcance (solo si `hasDayChoice`): `Segmented` «Todos los días» / «Solo este día», con un texto que cuenta los bloques («En los 14 almuerzos de la dieta»).
  - Errores por campo con `role="alert"` y foco en el primero; botón principal «Añadir opción» (deshabilitado mientras guarda).
  - Componentes y tokens solo de `DESIGN.md` (`rounded-card`/`rounded-inner`, `text-section`/`text-body`/`text-label`, colores semánticos), comprobado a 390 px en claro y oscuro.
- **`PlanPage.tsx`**: lee `?opcion=` y busca la comida en `current.days` (si no existe, `Navigate` a la semana, como con la tanda). `handleAddOption(meal, input)`: `addOwnOption(householdId, meal.slot.id, input)` → con el id, `savePlan(householdId, [{date, meal, optionId}], dropped)`, con `dropped = batchMealsBrokenBy(...)`, el mismo cálculo que `handleChoose` → cerrar la sub-vista y `reloadAndWait()` → `setNotice`: «Opción «X» añadida y elegida para el {día}.» más `leftBatchesText`. Si `savePlan` falla después de crear la opción, la opción queda guardada y el aviso lo dice («Añadida, pero no se pudo elegir para ese día: elígela en la tarjeta»).
- Tests: `OwnOptionForm.test.tsx` (validación visible, alcance por defecto según la comida, alcance oculto con bloque general, envío con el input correcto, foco); `PlanPage.test.tsx` (abrir desde la tarjeta, guardar → `addOwnOption` + `savePlan` y aviso, fallo de la RPC con el error visible, `?opcion=` inválido vuelve a la semana); `PlanMealCard` (insignia «Propia», botón ausente en comida libre).
- E2E: un caso en `e2e/plan.spec.ts`: crear «Tostada propia» en un desayuno con un alimento del seed → aparece elegida ese día con «Propia» y para elegir otro día. Avisar a la 24 antes de lanzarlo.

## 4. Cierre de la fase (en el mismo commit)
- Copiar este plan a `.claude/PRPs/plans/completed/opciones-propias.plan.md`.
- PRD: la fase 23 pasa a `complete` en la tabla y en su apartado, con el enlace al plan, un «Cómo quedó» y las 3 decisiones en el Decisions Log.
- `.claude/rules/consumo-y-plan.md`: nota de la fase 23 (`is_own`, `add_own_option`, alcance, elegida ese día, sub-vista `?opcion=`, despliegue: `apply_migration own_options` **antes** de fusionar, porque el cliente pide `is_own` en `fetchDiet` y sin la columna no carga ninguna dieta).
- Commit `feat(plan): add own diet options from the plan`, push y PR contra `master`. En la PR se avisa del cambio de `database.ts` y del orden de despliegue. No fusionar ni aplicar en producción.

## Verificación
`npm run typecheck`, `npm run lint`, `npm test`, `npm run test:coverage` (≥ 80 %), `npm run db:test`, `npm run build`, `npx playwright test e2e/plan.spec.ts` (con aviso a la 24 y la `vite preview` del 4173 parada si cambió `.env.local`). Preview: crear la opción en un desayuno y en un almuerzo a 390 px en claro y oscuro, y comprobar que la compra la nota. `/code-review high`, con un test por cada arreglo de lógica, y `/impeccable critique` de la sub-vista nueva (aplicar P0 y P1).

## Cambios respecto al plan (revisión y crítica)
- «Todos los días» ya no se limita a bloques con semana: desde un bloque general llega también a los días con bloque propio (`appliesToAllDays`; `targetCount` ya no recibe `allDays`).
- El «guardando» y el error van por comida; si el formulario ya está cerrado, el fallo se dice en la tarjeta.
- «Solo este día» explica que se repite ese día de la semana; en el desayuno se avisa del café con leche.
- Al entrar directo en la sub-vista, el plan queda en el día de esa comida. El resultado sale en la tarjeta de la comida, no en el aviso superior.
