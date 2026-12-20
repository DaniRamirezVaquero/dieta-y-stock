# Plan: Fase 46 — El batido a su hora

PRD: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md` (Phase 46, Decisions Log 11-12-2026). Nivel **N2** (una migración de un `grant`). Regla del área: `.claude/rules/consumo-y-plan.md` (apartados 36 B/C/H y 32 parte 3).

## Objetivo

1. **A.** «Añadir batido» solo en media mañana y merienda (la excepción del aviso de proteína baja, que lo propone en la siguiente comida pendiente, ya existe y se conserva).
2. **B.** «Mover a la merienda» / «Mover a media mañana» de un toque, solo para el batido y solo ese día, **también el del plan (comodín)**. Caso real del usuario 1: batido en media mañana que pasa a la merienda cuando no le da tiempo.
3. **D.** La confirmación automática **no apunta el batido**: solo cuenta si se marca. Así «Mover» sigue disponible aunque la media mañana ya se haya apuntado sola (2 h después de su hora).

Decisiones (usuario 1, 11-12-2026): mover solo ese día (el perfil no cambia); con «El batido sustituye a la comida» la sustituida es la comida en la que queda el batido y la otra recupera su comida; solo se mueve mientras el batido no esté marcado como tomado y la comida de destino no esté confirmada para esa persona.

## Modelo

- **Comida efectiva del batido de un día** = la del batido añadido (`meal_additions`, `kind = 'shake'`, uno por persona y día) si existe; si no, `profile.shakeMeal`. El motor calcula el comodín en esa comida, así un añadido en la otra comida ya no cuenta doble (se cierra el «Pendiente» de la 36 C) y `replacesShake` sigue funcionando (mismo `meal`).
- **Mover el comodín** = insertar un `meal_additions` `shake` en la otra comida con los gramos actuales del comodín. **Mover un añadido** = `update meal`. Deshacer: el inverso (borrar el insertado / volver a la comida anterior).
- **Batido tomado** = `shakeLogged(person, confirmations)` (línea `shake:<food>:<user>` en `detail.lines` o `detail.added` con la whey). `hasShakeOn` sigue siendo «hay batido ese día» (plan, añadido o registrado): no lo uses para saber si está pendiente.

## Tareas

### 1. Migración `supabase/migrations/20261216120000_meal_additions_move.sql`
```sql
-- Fase 46 B: mover el batido de comida (solo ese día).
grant update (meal) on public.meal_additions to authenticated;
```
Las políticas de UPDATE ya existen (miembro de la casa). pgTAP: ampliar `supabase/tests/meal_additions.test.sql` (sube `plan(13)`) con: un miembro mueve su batido de `mid_morning` a `snack` (`lives_ok`), alguien de otra casa no lo cambia (0 filas), y `update ... set food_id` sigue denegado (`throws_ok` 42501).

### 2. Datos: `src/lib/mealAdditions.ts`
```ts
export async function moveMealAddition(householdId: string, id: string, meal: MealType): Promise<Result<MealAddition>>
```
`update({ meal }).eq('household_id', householdId).eq('id', id).select(...).single()`, mismo mapeo y `markPlanChanged()` que `setAdditionGrams`. Choque con `meal_additions_one_food` → `failure(SHAKE_TAKEN)` como en `addMealAddition`. Test en `mealAdditions.test.ts` con el mock de supabase que ya usa.

### 3. Motor: `src/lib/dayPortions.ts`
- Nueva pura `shakeMealOf(profile, shakeAddition): MealType` = `shakeAddition?.meal ?? profile.shakeMeal` (exportada, en este fichero).
- `shakeFor` (L355-361) recibe esa comida en vez de leer `profile.shakeMeal`; `mealWithAddedShake` (L364-368) compara con ella (`added.meal !== shakeMeal`).
- `computeDayPortions` (L426-463): `const shakeMeal = shakeMealOf(person.profile, person.shakeAddition)` y se pasa a los dos. Con `shakeReplacesMeal`, `replacedBy` usa así la comida efectiva → la comida de destino queda sustituida y la de origen vuelve a tener su opción (`withoutReplaced` en `dayView.ts` ya sigue `replacedByShake`, no hay que tocarlo).
- Tests en `dayPortions.test.ts`: (a) comodín en `mid_morning` + añadido `shake` en `snack` → `portions.shake.meal === 'snack'` y la proteína del día no cuenta dos batidos; (b) igual con `shakeReplacesMeal` → `meals.snack.replacedByShake` y `meals.mid_morning` con sus principales/fijos; (c) sin añadido no cambia nada (regresión).
- `src/lib/mealAdditionsView.ts`: `shakeGramsIn` ya da los gramos del añadido en su comida y el comodín estará en la misma: añadir un test de regresión en `mealAdditionsView.test.ts` (añadido en `snack`, comodín del perfil en `mid_morning` → `shakeGramsIn(p,'mid_morning') === null`), construyendo el `DayPerson` con `buildDayView` o con `portions.shake.meal = 'snack'`, como hagan los tests vecinos.
- `src/lib/proteinForecast.ts` L94-101: con batido en el plan, `currentMeal` ya sale de lo añadido o del comodín; sin batido, la propuesta sigue `profile.shakeMeal` → siguiente pendiente (excepción de la A): no cambia. Añadir: lo planificado del batido **pendiente** (no registrado) de una comida ya confirmada (D) cuenta como «por hacer» en la previsión; si no, `proteinLow` saltaría solo porque el batido se apuntó aparte. Test.

### 4. Lógica pura del movimiento: `src/lib/shakeMove.ts` (nuevo) + test
```ts
export type ShakeMove = { from: ShakeMeal; to: ShakeMeal; grams: number; foodId: string; addition: MealAddition | null } // addition null = comodín
export function shakeMove(person: DayPerson, confirmations: MealConfirmation[], date: string, today: string): ShakeMove | null
export const moveText = (to: ShakeMeal): string // 'Mover a la merienda' | 'Mover a media mañana'
```
Devuelve `null` si: batido desactivado; `date < today`; el batido del día no está en `mid_morning`/`snack` (p. ej. propuesto en la cena por la excepción); `shakeLogged` es true; la comida de destino no existe en `person.menu`, es libre, no tiene opción, la persona está fuera (`awayMeals`) o ya tiene registro (`hasLog`) en ella. El origen puede estar confirmado (apuntado solo, sin batido, por D). Tests de cada rama.

### 5. Hook: `src/pages/today/useAdditions.ts`
`move(who: Who, move: ShakeMove, date: string, userId: string)`: si `move.addition` → `moveMealAddition(id, to)` y deshacer = `moveMealAddition(id, from)`; si no → `addMealAddition({ date, meal: to, userId, foodId, grams, kind: 'shake' })` y deshacer = `removeMealAddition(id)`. Aviso: «Batido del usuario 1 pasado a la merienda» con «Deshacer» (`FloatingNotice`, como `add`/`remove`, usar `mealWithArticle`). Actualizar el helper `api()` de `AddedRows.test.tsx` con `move: vi.fn()` y testear en `useAdditions.test.tsx` las dos ramas y su deshacer.

### 6. UI de «Hoy»
- **A**: `shakeFood` en `src/pages/today/AddedRows.tsx` (L73) devuelve `null` si `meal` no es `mid_morning` ni `snack`. Test en `AddedRows.test.tsx`: en `lunch`/`dinner` no sale «Añadir batido»; en `snack` sí. La `ProteinLowCard` sigue proponiéndolo en otra comida (no tocar).
- **B**: botón de un toque en la fila del batido (comodín `ShakeRow` de `MealCard.tsx` L93-103 y la fila del añadido `shake` en `AddedRows`): `Button variant="ghost" size="sm"` con icono Lucide `ArrowDownToLine` (a la merienda) / `ArrowUpToLine` (a media mañana) y el texto de `moveText`, alto ≥ 44 px, en la misma línea que la cantidad si cabe a 390 px en «Casa» (media pantalla); si no cabe, debajo, alineado a la derecha. Solo si `shakeMove(...)` no es null. `aria-label` con la persona: «Mover el batido del usuario 1 a la merienda». Tokens y utilidades de `DESIGN.md` (sin hex; `text-body`, `rounded-control`). No es pantalla nueva: sin boceto.
- **D en la tarjeta**: hoy `rows` solo sale con la comida abierta (`open`, `MealCard.tsx` L136-145). Con la comida apuntada (sola o a mano) y el batido **sin marcar**, la fila del batido sigue visible como pendiente («Batido · 30 g · sin marcar»), con «Mover…» (si aplica) y **«Lo he tomado»**, que lleva a `confirmMealPath(date, meal)` con `?editar=1&para=<user>&batido=1`.
- `ConfirmMealPage`/`ConfirmMealForm`: con `batido=1` en edición, la línea del batido de esa persona entra ya añadida con sus gramos (`shakeGramsIn`) en el estado inicial de `editStart` (`mealEditState.ts:36`); al guardar va por `replaceMealConfirmation` como cualquier edición. En «+ Añadir» la opción fija «Batido» pasa a mirarse con `!shakeLogged(...)` en lugar de `!hasShakeOn(...)` (L462-474), para poder añadir el batido del plan a una comida ya apuntada sin él. Tests de `mealEditState` (estado inicial con batido) y del formulario si existe su test.

### 7. D: confirmación automática sin batido (`src/lib/mealDefaults.ts`)
- En `mealDefaults` (L20-68), quitar de `proposal.lines` las líneas `role === 'shake'` **antes** de `confirmationConsumption` (no se apunta ni gasta whey).
- Macros del log: los planificados menos los del batido de esa persona en esa comida (`shakeGramsIn` + `macrosOfGrams` del alimento del catálogo), sin bajar de 0.
- Con `profile.shakeEnabled && profile.shakeReplacesMeal` y el batido de esa persona en esa comida sin marcar → esa persona **no** entra en el default de esa comida (la comida queda pendiente de él).
- El servidor usa `meal_defaults.lines` tal cual (`private.auto_confirm_meals`), así que **no hay cambio SQL** para D.
- Tests en `mealDefaults.test.ts`: sin línea `shake` y macros sin el batido; con `shakeReplacesMeal` la persona no sale; sin batido ese día, igual que antes (regresión); otra persona de la misma comida no se ve afectada.

## Reparto

| Tarea | Quién | Ficheros que puede escribir | Hecho cuando |
|-------|-------|-----------------------------|--------------|
| 4 (lógica pura `shakeMove`) y 7 (`mealDefaults` sin batido) | Codex (`codex exec --sandbox workspace-write --skip-git-repo-check`) | `src/lib/shakeMove.ts`, `src/lib/shakeMove.test.ts`, `src/lib/mealDefaults.ts`, `src/lib/mealDefaults.test.ts` | Tests nuevos y los existentes de esos ficheros en verde; Sonnet revisa el diff antes de integrar |
| 1, 2, 3, 5, 6 e integración | Sonnet | El resto | Validación completa en verde |
| Migración, commit, push, PR | Sonnet (nunca Codex) | — | PR abierta |

Si Codex falla o no tiene cuota, lo hace Sonnet y se anota. Un solo escritor por fichero: mientras Codex trabaja, Sonnet no toca esos cuatro ficheros.

## Validación

`npm run typecheck`, `npm run lint`, `npm test`, `npm run test:coverage` (≥ 80 %), `npm run db:reset` + `npm run db:test` (base local compartida: no a la vez que otra sesión), `npm run build`, E2E solo de los specs que toquen «Hoy» si alguno cubre el batido. `/code-review high`. Revisión visual de la tarjeta de «Hoy» a 390 px en claro y oscuro (comodín en media mañana con «Mover a la merienda», batido movido en la merienda con «Mover a media mañana», media mañana apuntada sola con el batido sin marcar y «Lo he tomado», y la vista «Casa»).

## Despliegue

`apply_migration` de `meal_additions_move` antes de fusionar (el cliente nuevo hace `update meal`; sin el grant falla al mover). Sin Edge Functions. Sin cambios de datos.

## Cerrar la fase

PRD: fase 46 `complete` con este plan en `plans/completed/`. Regla `consumo-y-plan.md`: apuntar la comida efectiva del batido (`shakeMealOf`), el movimiento (`shakeMove`, `moveMealAddition`, `grant update (meal)`), que la automática no apunta el batido (y con `shakeReplacesMeal` deja la comida pendiente), «Lo he tomado» (`?batido=1`) y quitar el «Pendiente: cuenta doble» de la 36 C.
