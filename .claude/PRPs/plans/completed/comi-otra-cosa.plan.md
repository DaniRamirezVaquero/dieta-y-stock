# Fase 20 · «Comí en casa, pero otra cosa» (N2)

## Context

Hoy, cuando en casa se come algo distinto del plan, no hay forma de apuntarlo: o se confirma la opción planificada (el stock y las kcal no cuadran) o se marca «Fuera», que no gasta stock. La fase 20 del PRD (`.claude/PRPs/prds/gestion-dieta-y-stock.prd.md:369`) añade una cuarta opción al confirmar, con el estado nuevo `other` en `meal_status`. Se elige un plato de la biblioteca (cocinado ahora), sobras (un plato preparado del stock, en raciones enteras) o alimentos del stock con su cantidad. Esto gasta el stock en el orden de siempre y guarda las kcal y los macros reales de cada persona. Nace sobre la confirmación de la casa; la fase 25 la pasará a confirmación por persona.

Decisiones del usuario (22-11-2026):
- **Una lista por persona**: cada persona que elige «Otra cosa» apunta lo suyo, con su cantidad.
- **Plato de la biblioteca = «lo cocinamos ahora»**: gasta sus ingredientes con la ración que esa persona tendría si fuera la opción de esa comida, y todas las cantidades son editables. Las sobras se eligen aparte, en raciones enteras.
- **Mixto permitido**: una persona come el plan y la otra «Otra cosa» en la misma confirmación.

Rama: `feat/comi-otra-cosa` (creada desde `master` al día).

## 1. Migración: `supabase/migrations/20261127120000_meal_other.sql`

```sql
-- Fase 20: «Comí en casa, pero otra cosa». Estado nuevo `other`: lo comido no es la opción del plan, sino platos,
-- sobras o alimentos de casa que el cliente manda como líneas (mismo orden de salida). Macros reales en el log.
alter type public.meal_status add value if not exists 'other';
create or replace function public.confirm_meal(...)  -- cuerpo idéntico al de 20261114130000_meal_confirmations.sql
```
- El único cambio en el cuerpo: `if st in ('eaten', 'adjusted') then someone_eats := true;` pasa a `if st::text in ('eaten', 'adjusted', 'other') then`. Se compara como texto, igual que `resolve_meals` en `20261124120000_meal_range.sql:50`: así no se usa el valor nuevo del enum en la misma transacción que lo añade.
- Hay que copiar la firma exacta, `security definer set search_path = ''`, y repetir el `revoke`/`grant` del final.
- `resolve_meals` no cambia: sigue sin admitir `other`, porque `other` gasta stock.
- El check `meal_logs_away_size` ya obliga a `away_size` null en `other`.
- Después, `npm run db:reset` y `npm run db:types`: `src/types/database.ts` gana `'other'`.

**pgTAP**, en `supabase/tests/meal_other.test.sql` (copiar los helpers `pg_temp.*` de `meal_confirmations.test.sql`):
- `other` con líneas de alimento baja el stock (mismo envase abierto primero) y guarda las kcal mandadas.
- `other` con un plato preparado (raciones enteras) baja raciones.
- `other` con `away_size` → `invalid_confirmation`.
- Mixto: `eaten` + `other` con líneas de las dos partes → vive.
- Solo `away`/`skipped` con líneas sigue fallando.
- `resolve_meals` con `other` → `invalid_range`.
- `undo_meal_confirmation` de un `other` devuelve el stock.

## 2. Lógica pura: `src/lib/mealOther.ts` (+ `mealOther.test.ts`)

```ts
export type OtherLine = { key: string; foodId: string; name: string; grams: number; counts: boolean }
export type OtherItem =
  | { key: string; kind: 'food'; foodId: string; grams: number }
  | { key: string; kind: 'leftover'; dishId: string; servings: number }
  | { key: string; kind: 'dish'; dishId: string; lines: OtherLine[] }

// La ración de un plato para una persona en esa comida, como si fuera la opción del plan.
export function dishServing(view: DayView, person: DayPerson, meal: MealType, dishId: string): { lines: OtherLine[]; macros: Macros } | null
export function newOtherItem(choice: OtherChoice, view: DayView, person: DayPerson, meal: MealType): OtherItem | null
export function otherIntake(items: OtherItem[], view: DayView, person: DayPerson, meal: MealType): Macros
export function otherConsumption(itemsByPerson: OtherItem[][]): ConsumptionLine[]
export function mergeConsumption(a: ConsumptionLine[], b: ConsumptionLine[]): ConsumptionLine[]
export function invalidOtherKeys(items: OtherItem[]): Set<string>   // gramos 0–100000; raciones enteras 1–100
export function otherChoices(view: DayView): OptionSection<string>[] // para SearchSelect
```

**`dishServing`**
- Construye una entrada sintética: la de esa comida en `view.menu`, con `isFree: false` y `option = { id: 'other:<dishId>', name, description: null, items: [{ id: 'other', dishId, foodId: null, name, amount: null, unitName: null, unitGrams: null }] }`.
- Si la persona tiene objetivo (`status.status === 'ready' && profile`), llama a `computeDayPortions(menuFor(menu', awayMeals sin esta comida), { userId, target: status.target, profile }, catalog, 1)` (`src/lib/dayPortions.ts:393`) y toma `meals[meal].mains`. El batido no se toma.
- Sin objetivo, cada principal usa `gramsOf(amount, unitGrams)` si tiene `amount`; si no, el punto medio de `minAmount`/`maxAmount`; si no, 0.
- Se añaden las `fixedLines(entry', catalog)` que no son básicos y tienen gramos: `basis: 'batch'` = gramos enteros, `'serving'` = × 1, y `counts` sale de `line.counts`.
- `macros` = suma de `macrosOfGrams(food, grams)` (`src/lib/nutrition.ts`) de las líneas que cuentan.
- `menuFor` está en `dayView.ts` sin exportar: exportarlo.

**`newOtherItem`**
- Alimento: gramos por defecto = la unidad de `displayUnit(food)` (`stockView.ts`); si no tiene, 100 g.
- Sobras: 1 ración.
- Plato: `dishServing(...)?.lines`.

**`otherIntake`**
- Alimento: `macrosOfGrams`.
- Plato: sus líneas con `counts`.
- Sobras: `dishServing(...).macros × raciones`.
- Siempre se sabe, también sin objetivo, porque sale de alimentos reales.

**`otherConsumption` / `mergeConsumption`**: suman por `foodId` (gramos) y por `dishId` (raciones de sobras) y quitan lo que sea ≤ 0. Así, el plan de quien come el plan y lo de «Otra cosa» de la otra persona salen en una sola lista de `lines` para `confirm_meal`.

**`otherChoices`**: tres secciones con valor prefijado:
- «Sobras en casa»: `leftover:<id>`, los platos con `preparedByDish(stock) > 0`, con el texto «Lentejas · 3 raciones».
- «Platos»: `dish:<id>`, toda la biblioteca.
- «Alimentos en casa»: `food:<id>`, `availableByFood(stock) > 0`.
- Las tres van ordenadas con `Intl.Collator('es')`.

Tests (Vitest, con el `buildDayView` de los tests existentes, p. ej. `mealConsumption.test.ts`):
- La ración de un plato con objetivo coincide con la del plan cuando ese plato es la opción.
- Sin objetivo, se usan los gramos de reserva.
- Macros de alimento, de sobras y de plato.
- Una línea con `counts: false` no suma.
- Merge de las líneas del plan con las de «Otra cosa».
- Validación de raciones no enteras, de gramos > 100000 y de una lista vacía.

## 3. Estados en el cliente (todos los usos de `MealStatus`)

- `src/lib/mealConfirmationText.ts`:
  - `statusText` gana `case 'other': return 'comió otra cosa'`. Hoy caería en el `default`, que dice «se la saltó».
  - `SAME_FOR_ALL.other = 'Otra cosa'`.
  - Test en `mealConfirmationText.test.ts`.
- `src/lib/mealIntake.ts`: `intakeFor` no se usa para `other`, porque el formulario usa `otherIntake`. Decirlo en su comentario. Test de que `dayIntake` suma los macros de un log `other`.
- Revisar con `grep -rn "status ===\|\.status\b" src/pages/today src/lib` lo que distingue estados: `MealCard`, `MealToggle` (solo `unrecorded`), `DaySummary`, `pendingMeals`. Ninguno debería necesitar cambios, salvo que `MealCard` enseñe la opción del plan en una comida «Otra cosa»: en ese caso, la etiqueta plegada dice «Otra cosa» (del resumen).

## 4. UI: `ConfirmMealForm` + `OtherMealCard`

- **`src/components/Segmented.tsx`**: prop opcional `columns?: 2` → `grid grid-cols-2 gap-1` en lugar de `flex`. Las 4 opciones no caben en una fila a 390 px. Test en `Segmented.test.tsx`.
- **`src/pages/today/ConfirmMealForm.tsx`**:
  - `Choice = 'eaten' | 'away' | 'skipped' | 'other'`.
  - `choiceOptions` gana `{ value: 'other', label: 'Otra cosa' }` y el selector se pinta con `columns={2}`.
  - `selectOptions` gana `{ value: 'other', label: 'Otra cosa' }`.
  - Estado nuevo: `others: Record<userId, OtherItem[]>`. Al cambiar de elección no se borra, para no perder lo apuntado.
  - `eaters` sigue siendo solo `'eaten'`; `consumers = eaters + others`.
  - La tarjeta «Sale del stock» y la tanda siguen saliendo solo del plan (`eaters`).
  - «¿Congelas lo fresco?» solo aparece si `consumers.length === 0`.
  - `kcalOf` usa `otherIntake` para `other`.
  - `logs()` manda `{ status: 'other', awaySize: null, macros: otherIntake(...) }`.
  - `lines()` = `mergeConsumption(líneas del plan, otherConsumption(...))`.
  - `cooked` solo si `eaters.length > 0`.
  - Validación: cada persona con `other` necesita ≥ 1 cosa con cantidad > 0. Si no, «Apunta qué comió {nombre}.» (o «Apunta qué comiste.» si es una sola persona). Las claves inválidas van con `invalidOtherKeys`.
  - El botón dice «Confirmar» si hay `consumers`.
  - Ningún fichero debe pasar de ~400 líneas: la tarjeta va aparte.
- **`src/pages/today/OtherMealCard.tsx`** (nuevo): una `Card` por persona con `other`.
  - Título: «Qué comió {nombre}», o «¿Qué comiste?» si es una sola persona, con `PersonDot`.
  - Una fila por cosa: alimento o sobras con un `Input` decimal y su unidad; un plato con su nombre y sus líneas sangradas, cada una con su `Input` en g.
  - Bajo el nombre va `allocationText` (de dónde sale o «No hay en casa»), reutilizando el patrón de `LineRow`. Sacar `LineRow` a `src/pages/today/ConsumptionLineRow.tsx` para compartirlo.
  - Botón «Quitar» con `X` de Lucide y `aria-label="Quitar {nombre}"`, ≥ 44 px.
  - Al final, `SearchSelect` con «Añadir plato, sobras o alimento» (secciones de `otherChoices`) y valor `''`: al elegir, añade y vuelve a `''`.
  - Pie con `≈ N kcal` en `tabular-nums`.
- Diseño: tokens y utilidades de `DESIGN.md` (`rounded-card/inner/control`, `bg-secondary` en los paneles, texto `text-label`/`text-body`). Textos en español. Sin colores sueltos.

Tests en `src/pages/today/ConfirmMealPage.test.tsx` (mismo patrón de mocks de `confirmMeal`):
1. «Otra cosa» para todos → añadir un alimento del stock → Confirmar. `confirmMeal` recibe los logs `other` con kcal reales y `lines` con ese alimento.
2. Mixto: la persona 1 come el plan y la persona 2 «Otra cosa» con sobras. `lines` = la parte del plan solo de la persona 1 + 1 ración del plato.
3. «Otra cosa» sin nada apuntado → error y no llama a `confirmMeal`.
4. Plato de la biblioteca: aparecen sus líneas editables y, al cambiar un gramo, cambian las kcal.

## 5. E2E

En `e2e/consumption.spec.ts`, un test nuevo: confirmar la comida como «Otra cosa» con un alimento del stock. El stock de ese alimento baja; en «Hoy», la comida dice «Otra cosa» y el resumen del día suma sus kcal. Al deshacer, el stock vuelve. Lanzar solo este spec.

## 6. Cerrar la fase (en el mismo commit)

- PRD: la fila 20 pasa a `complete`, con el enlace al plan movido a `plans/completed/comi-otra-cosa.plan.md`.
- `.claude/PRPs/refinamiento.md:24`: marcar `[x]`.
- `.claude/rules/consumo-y-plan.md`: viñeta «Otra cosa (fase 20)». Debe recoger:
  - el estado `other` y que `confirm_meal` lo cuenta como «come»;
  - `resolve_meals` no lo admite;
  - las macros reales salen del cliente (`mealOther.ts`) y la ración de un plato con `computeDayPortions` sintético;
  - no se guarda qué se comió, más allá de los movimientos y los macros;
  - el despliegue.
- Despliegue: `apply_migration` con el nombre `meal_other` en producción **antes** de fusionar (el cliente nuevo manda `other`) y comprobarlo con `list_migrations`. No hay Edge Functions.

## Verificación

1. `npm run db:reset`, `npm run db:types` y `npm run db:test`, con el pgTAP nuevo en verde.
2. `npm run typecheck`, `npm run lint`, `npm test` y `npm run test:coverage` (≥ 80 %).
3. `npm run build`.
4. `npx playwright test e2e/consumption.spec.ts`.
5. Preview a 390 px en claro y oscuro con `dani@demo.test`:
   - confirmar la comida actual como «Otra cosa» con sobras y con un alimento;
   - probar un caso mixto;
   - mirar que el selector de 4 opciones se ve en 2×2 y que «Hoy» muestra las kcal.
6. `/code-review high` en la sesión; `/impeccable critique` sobre la pantalla de confirmar, que cambia de verdad.

## Riesgos

- `computeDayPortions` sintético: si la ración de un plato con objetivo sale rara (redistribución del día), se ve y se corrige porque todo es editable. El test compara con el plan.
- Ficheros compartidos con fases futuras: `ConfirmMealForm.tsx` (24 y 25), `confirm_meal` (25 lo reescribe por persona) y `database.ts`. El timestamp `20261127120000` es posterior a todos los de `master`.
