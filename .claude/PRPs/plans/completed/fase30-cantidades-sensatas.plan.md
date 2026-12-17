# Plan: Fase 30 · Cantidades sensatas

## Summary
Tres arreglos independientes del feedback de uso (01-12-2026): (A) tope a lo que una comida recibe de las demás en el motor de cantidades, para que un día con pocos hidratos no cargue 130 g de arroz en el almuerzo; (B) los periféricos con cantidad cuentan en kcal por defecto (importación, esquema, prompt, editor de platos y datos ya guardados); (C) el margen de compra pasa de constante (15 %) a ajuste de la casa (0–20 %, 5 % por defecto).

## Metadata
- **Nivel**: N2 (una migración con RPC y RLS acotadas; motor, importación y compra).
- **Complejidad**: Media. ~20 ficheros, 1 migración, 1 test pgTAP, 1 Edge Function a redesplegar.
- **PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`, fase 30. Paralela a la 31 (la 31 no toca `shoppingList.ts` salvo `computeNeeds`/`uses`: fusionar antes la 30).
- **Sin decisión de producto abierta**: valores fijados abajo (`MAX_RECEIVED_SHARE` = 0,25; margen 5 % por defecto; cualquier miembro cambia el margen).

## Reparto
| Tarea | Quién | Ficheros que puede escribir | Hecho cuando |
|---|---|---|---|
| A. Tope a la redistribución (`dayPortions.ts`) + tests de regresión del día del arroz | **Codex** (lógica pura con contrato claro) | `src/lib/dayPortions.ts`, `src/lib/dayPortions.test.ts` | Tests nuevos verdes y los existentes de `dayPortions`/`dayView` sin cambios salvo los que describa la tarea |
| A2. Texto del aviso `capped` | Sonnet | `src/pages/today/DayWarnings.tsx` (+ su test) | Aviso con el texto exacto de abajo |
| B. Periféricos en kcal (esquema, prompt, JSON Schema, editor, migración de datos, redespliegue) | Sonnet | `dietSchema.ts`, `dietPrompt.ts`, `dishes.ts`, `supabase/functions/_shared/*`, migración, tests | Tests verdes; plato nuevo en el editor con «Cuenta kcal» marcado |
| C. Margen ajustable (migración + RPC + pgTAP + cliente + UI de «Más › Casa») | Sonnet | `supabase/migrations/`, `supabase/tests/`, `household.ts`, `shoppingList.ts`, `ShoppingPage.tsx`, `ShoppingRow.tsx`, `MorePage.tsx` | `db:test` verde, el margen cambia la lista |
| Integración, revisión de lo de Codex (`git diff` + tests), cierre de la fase | Sonnet | PRD, `.claude/rules/*` | Validación completa en verde |

Codex se lanza por Bash (`codex exec --sandbox workspace-write --skip-git-repo-check "<tarea>"`); el MCP `Ask-Codex` falla con Codex ≥ 0.173. Si Codex falla o no hay cuota, lo hace Sonnet y lo anota. Nunca se delegan commits, push, migraciones ni producción.

## Mandatory Reading
| Prio | Fichero | Por qué |
|---|---|---|
| P0 | `src/lib/dayPortions.ts` (`spread` 237-257, `absorbFixedExcess` 260-272, `passOn` 275-289, `planDay` 291-315, `reasonFor` 354-359) | El motor: aquí vive A |
| P0 | `src/lib/dishSolver.ts` (`solveMains`, `saturated`, `unmet`) | Qué devuelve el solver por comida |
| P0 | `src/lib/shoppingList.ts` (línea 19 `SHOPPING_MARGIN`, 94 `target`, `buildShoppingList` 181) | C |
| P0 | `src/lib/dietSchema.ts:175`, `dietPrompt.ts:76,128`, `dietImport.ts:315`, `dishes.ts:223,293,309` | B |
| P1 | `src/pages/today/DayWarnings.tsx` (`reasonText`) | Texto del déficit |
| P1 | `src/pages/MorePage.tsx` (`CasaSection` 105-160, `RenameSection`) y `src/lib/household.ts` (`renameHousehold`) | UI y cliente del margen |
| P1 | `supabase/migrations/20261206120000_household_items.sql`, `supabase/tests/household_items.test.sql` | Patrón de RPC `security definer` por miembro y su pgTAP |
| P2 | `.claude/rules/stock-y-compra.md` (Compra con margen), `consumo-y-plan.md` | Notas a actualizar |

## A. Tope a la redistribución (`src/lib/dayPortions.ts`)
**Problema**: `passOn` pasa a las comidas no saturadas lo que las saturadas no pueden absorber (hasta `REDISTRIBUTION_ROUNDS` = 2 rondas) sin límite: si el único hidrato escalable del día es el arroz del almuerzo, recibe todos los hidratos de las demás y sale en su máximo (130 g).

**Diseño**:
1. Nueva constante exportada `MAX_RECEIVED_SHARE = 0.25` (lo que una comida puede recibir de las demás, como fracción de su propia parte base de ese macro).
2. `spread` recibe un tope por comida y macro: para cada receptora, `cap = MAX_RECEIVED_SHARE * Math.max(0, base[macro])`, y el `extra` acumulado de esa comida y macro no pasa de `cap` (solo cuando recibe: importe positivo; reducir objetivos por exceso fijo, importe negativo, no se topa). Lo que sobra **no se reparte a otra** y se descarta: queda sin cubrir y sale como `shortfall`.
3. `Plan` gana `capped: { protein: boolean; carbs: boolean }` (true si algún reparto se recortó por el tope). `reasonFor` devuelve el nuevo motivo `'capped'` cuando `capped[macro]` y hay déficit (prioridad: `no_main` > `capped` > `at_max` > `rounds`). `ShortfallReason = 'no_main' | 'at_max' | 'rounds' | 'capped'`.
4. `absorbFixedExcess` y `passOn` pasan `base` a `spread`; `planDay` ya lo tiene. Firma pública de `computeDayPortions` **no cambia**.
5. Efecto esperado: el día del arroz (almuerzo con basmati como único hidrato principal; el resto de comidas sin hidrato principal o saturadas) sale con ≈ 80–90 g crudos y un déficit de hidratos con motivo `capped`; el batido sigue activándose solo por proteína.

**Texto del aviso** (`DayWarnings.tsx`, `reasonText`): `capped` → «La dieta de hoy trae menos {macro} que tu objetivo y no se fuerza. Si es cosa de la nutricionista, no hace falta hacer nada.» usando `MACRO_TEXT[macro].name` (para hidratos: «hidratos»). Tono calmado, sin «error».

**Tests (Vitest, `dayPortions.test.ts`, regresión que antes fallaba)**:
- Día del arroz: ración del almuerzo ≤ base × 1,25 + redondeo, y ≠ máximo; `shortfall.carbs > 0` y `shortfallReason.carbs === 'capped'`.
- Sin déficit por redistribución (día normal): resultados idénticos a los actuales (los tests existentes siguen verdes).
- El tope no afecta a `absorbFixedExcess` (reducciones por exceso fijo).
- `MAX_RECEIVED_SHARE` respetado con 2 y 3 comidas receptoras; macro con `base ≤ 0` no recibe nada.
- `DayWarnings`: texto de `capped`.

## B. Los periféricos cuentan en kcal
1. `src/lib/dietSchema.ts:175`: `cuenta_kcal: z.boolean().default(true)`. Los básicos (`papel: 'basico'`) siguen como hoy: sal, especias y ajo no cuentan; el aceite sí. Resolución en `dietImport.ts:315` (`countsKcal: isMain ? false : ingredient.cuenta_kcal`): para `papel === 'basico'` sin `cuenta_kcal` explícito el valor sigue siendo `false`; solo `periferico` cae a `true`. Implementar con `.default()` por papel (`z.preprocess`/`transform` sobre el objeto) o, más simple, en `dietImport.ts`: `ingredient.cuenta_kcal ?? (role === 'peripheral')` si el campo pasa a `optional()` en el esquema (elige lo que dé menos fricción con los tipos existentes y cúbrelo con test: periférico sin campo → true; básico sin campo → false; explícito se respeta).
2. `src/lib/dietPrompt.ts` (líneas ~76 y 128): documentar que `cuenta_kcal` es `true` por defecto en periféricos y básicos con aporte (aceite) y `false` en sal, especias, ajo, hierbas; actualizar el ejemplo y el texto. Mantener `supabase/functions/_shared/dietJsonSchemas.ts:49` y `fakeAnswers.ts` coherentes.
3. `src/lib/dishes.ts:223` (`newIngredientDraft`): `countsKcal` por defecto `true` para un periférico nuevo (el editor ya fuerza `false` en principales en 293/309).
4. **Migración de datos idempotente** `supabase/migrations/20261208120000_peripherals_count_kcal.sql` (usar la fecha del día de implementación si es posterior a la última de `supabase/migrations/`): `update public.dish_ingredients set counts_kcal = true where role = 'peripheral' and amount is not null and not counts_kcal;` — **no** toca `staple` ni principales. Sin DDL; comentario con el motivo (el 70 % de los periféricos con cantidad no contaba).
5. **Redesplegar `diet-import-chunk`** (`npx supabase functions deploy diet-import-chunk`) antes de fusionar, porque comparte `_shared/dietJsonSchemas.ts`/prompt. Lo hace la sesión principal.
6. Tests: `dietImport.test.ts` (periférico y básico sin campo), `dishes.test.ts` / `DishFormPage.test.tsx` (casilla marcada en periférico nuevo), pgTAP en `supabase/tests/peripherals_count_kcal.test.sql` (periférico con cantidad pasa a true; staple y principal no; segunda ejecución no cambia nada).

## C. Margen de compra ajustable
1. **Migración** `20261208130000_shopping_margin.sql`:
   - `alter table public.households add column shopping_margin_pct smallint not null default 5 check (shopping_margin_pct between 0 and 20);`
   - RPC `public.set_shopping_margin(hid uuid, pct int) returns smallint`, `security definer`, `search_path = ''`, solo `to authenticated`: exige `(select private.is_household_member(hid))` (`not_member`), valida 0–20 (`invalid_margin`) y hace el `update`. Cualquier miembro, no solo admin (decisión de producto: es de la compra). Patrón de `add_household_item`.
   - La columna se lee con columnas explícitas (`invite_code` no es legible): `select('shopping_margin_pct')` por RLS de miembro.
   - pgTAP `supabase/tests/shopping_margin.test.sql`: valor por defecto 5; un miembro (no admin) puede cambiarlo; otro hogar → `not_member`; 21 y −1 → `invalid_margin`; `anon` no puede ejecutarla.
2. **Cliente** (`src/lib/household.ts`): `fetchShoppingMargin(householdId): Promise<Result<number>>` y `setShoppingMargin(householdId, pct): Promise<Result<number>>` (RPC, errores en español: «No se ha podido guardar el margen. Inténtalo de nuevo.»; validar 0–20 entero antes de llamar). `SHOPPING_MARGIN_DEFAULT = 5`, `SHOPPING_MARGIN_MAX = 20` exportados de `shoppingList.ts`; se **elimina** `SHOPPING_MARGIN` (15 %).
3. **`shoppingList.ts`**: `ShoppingListInput` gana `marginPct: number`; el `target` usa `marginPct / 100` en vez de la constante; histéresis y `marginOnly` no cambian. Con 0 no hay margen y `marginOnly` nunca es true.
4. **Pantallas**: `ShoppingPage.tsx` carga el margen (`fetchShoppingMargin`, 5 por defecto si falla) y lo pasa a `buildShoppingList`; el texto de la línea 545 y `MARGIN_NOTE` de `ShoppingRow.tsx` leen el margen real (con 0 %, no se muestra la nota). «Más › Casa» (`CasaSection` de `MorePage.tsx`): bloque «Margen de la compra» visible para **todos los miembros**, fuera del `isAdmin`: un campo numérico (0–20, `inputMode="numeric"`, zona táctil ≥ 44 px) con «% de más sobre lo que depende de vuestro objetivo», botón «Guardar», error y «hecho» en línea. Reutiliza `Field`/`Card` existentes. Textos en español; colores solo por tokens.
5. Tests: `shoppingList.test.ts` (sustituye el `expect(SHOPPING_MARGIN).toBe(0.15)` de la línea 159: margen 5 por defecto, 0 sin margen, 20 tope; histéresis intacta), `household.test.ts` (cliente), `MorePage.test.tsx` (un miembro no admin ve y guarda el margen; admin también), `ShoppingPage.test.tsx` (usa el margen de la casa).

## NOT Building
- Cambiar la histéresis, `marginOnly`, el redondeo de compra o qué entra en `scalableGrams`.
- Un % de tope distinto por persona o por comida; un `MAX_RECEIVED_SHARE` editable.
- Redistribuir lo recortado a otras comidas (queda como déficit visible, a propósito).
- Tocar básicos (`staple`) ni principales en la migración de kcal.
- Ajuste del margen por tienda o por alimento.

## Orden de tareas
1. A (Codex) en paralelo con B y C (Sonnet), ficheros disjuntos; A2 al terminar A.
2. Revisar el diff de Codex y sus tests antes de integrar.
3. Validación: `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:coverage`, `npm run db:test` (con la base local libre; si otra sesión la usa, pila aislada 573xx), `npm run build`, y solo los E2E de los specs que toquen Hoy y Compra. `db:types` si cambia el esquema (`npm run db:types`).
4. `/code-review high`, aplicar lo que se sostenga con un test por arreglo de lógica. `/impeccable critique` de la sección «Margen de la compra» y del aviso `capped` (P0 y P1 ahora; P2 al cierre de la ola H).
5. Cerrar la fase en el mismo cambio: fase 30 → `complete` con enlace al plan (movido a `plans/completed/`), notas en `.claude/rules/stock-y-compra.md` (el margen ya no es constante) y `consumo-y-plan.md` (tope de redistribución, `capped`, periféricos en kcal) y Decisions Log si cambia algo.

## Despliegue (lo hace la sesión principal, no la de implementación)
1. `apply_migration` de `peripherals_count_kcal` y `shopping_margin` (nombre sin fecha) + `list_migrations`.
2. `npx supabase functions deploy diet-import-chunk`.
3. Fusionar la PR. El cliente nuevo pide `shopping_margin_pct`: la migración tiene que estar antes.

## Risks
| Riesgo | Mitigación |
|---|---|
| El tope deja más déficit y activa el batido de proteína más a menudo | Es el comportamiento buscado; test del día de proteína normal sin cambios |
| `base` ≤ 0 en una comida: tope 0, no recibe nada | Test explícito |
| Migrar kcal cambia los macros de platos guardados (suben) | Es el objetivo; avisar en el informe de la PR |
| `SHOPPING_MARGIN` eliminado rompe imports | `grep -rn SHOPPING_MARGIN src` debe quedar vacío; typecheck lo garantiza |
