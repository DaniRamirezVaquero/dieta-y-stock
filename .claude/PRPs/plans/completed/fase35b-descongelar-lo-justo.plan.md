# Plan: Fase 35b — Descongelar lo justo

## Summary
Que el aviso de descongelar salga solo cuando hace falta, diga cuánto sacar y mueva solo eso; y que lo que va «por envase» se cuente en envases y por sitio. **N2 en dos partes en serie, fusionables por separado** (B usa lo que crea A: columnas, `private.food_pack`, `move_stock_part`):
- **Parte A** (PRD 35b A–D) — migración `20261212120000_thaw_stock_part.sql`: `foods.thaw_needed` y `foods.opened_location`, `meal_needs.food_grams` + `sync_meal_needs` v2, `move_stock_part`, `claim_due_notifications` con cantidades y sin `thaw_needed = false`; aviso con cantidad y «Pasar a la nevera» que mueve solo eso; «Mover una parte» en la ficha del envase; interruptor «Se usa sin descongelar». Despliega `send-notifications`.
- **Parte C** (PRD 35b G, 04-12-2026) — migración `20261212140000_meal_by_eye.sql`: al confirmar, la tarjeta «A ojo» enseña **todos** los ingredientes que no salen del stock (también los «por envase»), con la cantidad de cada persona editable (cambia sus macros, no el stock) y «Se acabó» también para lo que va por envase. Va tras A; independiente de B (otros ficheros), así que puede ir en paralelo con B.
- **Parte B** (PRD 35b E–F) — migración `20261212130000_stock_packs.sql`: `add_stock` v2 (un envase por paquete en el congelador), `import_receipt` v3, `open_stock` que mueve a `opened_location`; alta por paquetes, «Añadir al stock» siempre, «Abierto, va a» con propuesta, textos en envases.

## User Story
Como persona de la casa, quiero que la víspera la app me diga «Gambas peladas · 1 paquete (360 g)» y que «Pasar a la nevera» saque solo ese paquete (y que no me avise del pan que tuesto congelado), para no descongelar de más ni tener que ir a «Hoy» de mañana a mirar las raciones.

## Problem → Solution
Todo alimento o plato con stock solo en el congelador avisa, sin cantidad, y «Pasar a la nevera» (`move_stock`) mueve el envase entero (1.080 g de gambas para 300 g; 1.400 g de pechuga para 340 g). La compra y el ticket meten un solo envase con los gramos totales, así que no hay paquetes que mover. La leche (7 briks) es un solo envase de 7.000 g en la despensa y el brik abierto no se puede separar a la nevera. → `thaw_needed` por alimento; gramos por alimento en `meal_needs`; aviso con cantidad en paquetes; `move_stock_part` que parte el envase; un envase por paquete al entrar al congelador; `opened_location` para que abrir lleve el envase a la nevera; «Añadir al stock» siempre y alta por paquetes.

## Metadata
- **Complexity**: Large (dos partes)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 35b — Descongelar lo justo (A–F; decisiones del 03-12 y 04-12-2026 en el Decisions Log)
- **Estimated Files**: A ~22, B ~16
- **Rama**: `feat/fase35b-descongelar` (este plan). Cada parte, su PR desde una rama propia cortada de `master` actualizado: A `feat/fase35b-a-descongelar`, B `feat/fase35b-b-envases` (B se corta **después** de fusionar A).

## Decisiones ya tomadas (no preguntar)
- **Lo ya guardado en el congelador** (partirlo en un envase por paquete) lo hace la sesión principal en producción con un script aparte. Este plan no lo implementa.
- **`foods.opened_location` de los alimentos ya guardados** lo rellena la principal en producción. Este plan solo implementa la **propuesta automática al crear** (como `proposeOpenDays` en `src/lib/stockDefaults.ts`).
- **Pan integral `thaw_needed = false`** en producción: lo hace la principal tras fusionar A.
- Por alimento y no por comida; sin propuesta automática de `thaw_needed` (es un solo caso).

## Decisiones de arquitectura (tomadas en este plan)
1. **Las dos columnas de `foods` van en la migración A** (también `opened_location`, que solo usa B): así `save_food` se redefine una sola vez (v9). En A el cliente no manda `opened_location` (clave ausente = no tocar).
2. **Peso del paquete en un solo sitio por lado**: en SQL `private.food_pack(hid, fid) → jsonb {grams, name}` (unidad de compra propia; si no hay paso de compra, el envase del producto de Mercadona con `size_format` kg/l: `coalesce(drained_weight, unit_size) × 1000`). En cliente `foodPack(food)` (`src/lib/foodPack.ts`) con la misma regla, que sustituye al `packUnit` privado de `stockView.ts`. Deben coincidir (comentario en los dos).
3. **Partir un envase usa el tipo de movimiento `move`** con delta −q en el envase de origen y +q en el nuevo (se relaja el `check` `stock_movements_delta_by_kind`: `move` deja de exigir delta 0). Así `undo_purchase` (que admite `purchase` y `move`) sigue pudiendo deshacer las dos mitades de una compra partida, `WeekPurchase.touched` no cambia y en el historial cuenta como traslado. Sin valor nuevo en el enum (`alter type … add value` no se puede usar en la misma transacción).
4. **El envase nuevo conserva** `opened_on`, `list_week` y `created_at` del de origen («cada uno con su semana y su fecha»).
5. **Gramos por comida (`food_grams`)**: los calcula `syncMealNeeds` con `computeNeeds` (el mismo motor de la compra, que ya da `FoodNeed.uses` por fecha y comida sumando comensales) sobre `buildDayView` de cada fecha. Lo de una tanda que se come de lo cocinado se suma a la comida en que se cocina (la de la tanda con `date === cookOn`), que es la que lleva los ingredientes en `meal_needs`. Si faltan perfiles o medidas, se sube igual con `food_grams` vacío (el aviso sale sin cantidad, como hoy).
6. **Cantidad del aviso de «Hoy»** = suma de `food_grams` del alimento en las comidas de **ese día** (la víspera se descongela para el día). La notificación sigue con un item por comida (como hoy) y su cantidad.
7. **Varios envases en el congelador**: `pickFreezerItems` elige el que cubre con menos sobrante; si ninguno cubre, junta de mayor a menor y parte el último. «Elegir en el congelador» queda solo para cuando no se conoce la cantidad (`meal_needs` sin gramos) y hay más de un envase.
8. **Un envase por paquete se hace en el servidor** (`add_stock` v2), para compra a mano, lista y ticket a la vez: solo si entra **cerrado al congelador**, es un alimento, el paquete tiene peso conocido y caben **≥ 2 paquetes**; lo que sobra va en un envase más. El ticket manda el peso de su línea (`pack_grams` = `unit_grams`; nulo en lo pesado = no partir). `buy`/`unbuy` de la lista no cambian: `unbuy` ya deshace cada envase de la fila.
9. **`open_stock` mueve a `opened_location`** dentro de `private.open_stock_item` (lo usan `open_stock` y `consume_food`): abrir siempre lleva el envase a su sitio. Además separa **un paquete** también cuando el paquete viene del producto de Mercadona (hoy solo con unidad de compra propia): es lo que hace falta para «1 brik» de la leche.
10. **Texto en envases sin adjetivo**: la fila del envase dice «6 briks» / «1 brik» y el estado abierto lo sigue diciendo la insignia de `StockRow` («Abierto hoy»), para no concordar género («1 lata abierta», «1 brik abierto»).

---

## UX Design (lectura P0: `DESIGN.md` §Components «Buttons», «Cards», «Inputs», «Segmentado», «Confirmar y avisos»; `PRODUCT.md` §«Voz»)

### Antes
```
Pendientes › Descongela
 ❄ Para mañana: sácalo esta noche
   Gambas peladas · almuerzo de mañana      [Elegir en el congelador]
   Pan integral · desayuno de mañana        [Pasar a la nevera]
Notificación: «Pasa a la nevera: gambas peladas (almuerzo) y pan integral (desayuno).»
Stock › Leche Puleva Omega 3 · 7 briks · despensa
 Envases: Despensa  7 briks                 (abrir uno abre los 7)
Ficha del alimento sin stock → «Añadir al stock»; con stock, nada
```
### Después
```
Pendientes › Descongela
 ❄ Para mañana: sácalo esta noche
   Gambas peladas · almuerzo de mañana
   1 paquete (360 g) · hacen falta 300 g    [Pasar a la nevera]
   Cambiar cantidad  →  [−] 1 paquete [+]
   (el pan marcado «Se usa sin descongelar» no sale)
Notificación: «Pasa a la nevera: gambas peladas (1 paquete + 90 g, almuerzo).»
Ficha del envase
 Mover a [Despensa|Nevera|Congelador]       (envase entero, como hoy)
 Mover una parte  →  [−] 1 brik [+]  A [Nevera|Congelador]  [Mover]
Stock › Leche Puleva Omega 3 · 7 briks · nevera y despensa · 1 abierto
 Envases: Nevera [Abierto hoy] 1 brik · Despensa 6 briks
 [Añadir al stock]                          (siempre; sitio a elegir)
Añadir al stock: Cantidad [3] Unidad [Paquete ▾]  «3 paquetes = 1080 g»
Ficha del alimento › Más ajustes › En casa
 [ ] Se usa sin descongelar  ·  Abierto, va a [Se queda donde está ▾]
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Aviso de descongelar (Pendientes) | Nombre y comida; con varios envases «Elegir en el congelador» | Cantidad (en paquetes si se conoce) y «Pasar a la nevera» mueve solo eso; «Cambiar cantidad» | Parte A |
| Notificación | Sin cantidad | «(1 paquete + 90 g, almuerzo)» o «(300 g, almuerzo)» | Parte A, redeploy de `send-notifications` |
| Alimento que se usa congelado | Avisa | Interruptor «Se usa sin descongelar» quita el aviso y la notificación | Parte A |
| Ficha del envase | Solo mover entero | «Mover una parte» con cantidad y destino | Parte A (en envases enteros si se conoce el paquete) |
| Compra / ticket al congelador | Un envase con todo | Un envase por paquete | Parte B, solo congelador |
| Abrir un envase | Se queda donde estaba; la leche abre los 7 briks | Separa un brik y lo lleva a `opened_location` | Parte B |
| Ficha del alimento | «Añadir al stock» solo si no queda | Siempre (prefijado con el alimento; sitio a elegir) | Parte B |
| Alta a mano | Gramos o unidades propias | Unidad «paquete» del producto y «3 paquetes = 1080 g» | Parte B |
| Filas de envase por envase | «7.000 g»/«~7 briks» | «6 briks», «1 brik» (abierto en la insignia) | Parte B |

---

## Mandatory Reading
| Priority | File | Why |
|---|---|---|
| P0 | `DESIGN.md`, `PRODUCT.md` | Tokens (`bg-warning-soft`, `text-warning-foreground`), 44 px, `tabular-nums`, voz |
| P0 | `.claude/rules/stock-y-compra.md`, `.claude/rules/notificaciones.md` | Libro de movimientos, RPC, `by_pack`, cruce en el servidor |
| P0 | `supabase/migrations/20261111130000_stock.sql` | `add_stock` v1, `move_stock`, `locked_stock_item`, `stock_quantity`, check de movimientos |
| P0 | `supabase/migrations/20261210120000_stock_open_days.sql` | `save_food` v8 y `claim_due_notifications` vigentes (se copian) |
| P0 | `supabase/migrations/20261114120000_notifications.sql:213-285` | `meal_needs` y `sync_meal_needs` v1 (se copia) |
| P0 (B) | `supabase/migrations/20261114130000_meal_confirmations.sql:77-125` | `private.open_stock_item` vigente (se copia) |
| P0 (B) | `supabase/migrations/20261115120000_mercadona.sql:203-324` | `import_receipt` v2 vigente (se copia) |
| P0 | `src/lib/thawReminders.ts`, `src/pages/today/ThawNotice.tsx`, `src/pages/today/useThawReminders.ts`, `src/pages/PendingPage.tsx:140-210` | Aviso de «Hoy»/Pendientes |
| P0 | `src/lib/mealNeeds.ts`, `src/lib/mealNeedsSync.ts`, `src/lib/shoppingNeeds.ts` (`computeNeeds`, `NeedUse`), `src/lib/mealRangeLoad.ts` (cómo se arma `DayData`) | Gramos por comida |
| P0 | `supabase/functions/_shared/notifications.ts` (+ `.test.ts`) | Texto del aviso |
| P1 | `src/lib/stockView.ts` (`packUnit`, `afterFinishing`, `groupQuantityText`), `src/lib/purchaseRounding.ts` (`purchaseFormat`), `src/lib/mercadonaFormat.ts` (`productGrams`, `purchaseUnitName`), `src/lib/text.ts` (`pluralizeUnit`) | Peso y nombre del paquete |
| P1 | `src/lib/stock.ts`, `src/pages/stock/StockItemPage.tsx`, `StockFoodPage.tsx`, `AddStockPage.tsx`, `UseFoodForm.tsx` (−/+ y campo) | UI de stock |
| P1 | `src/lib/foods.ts` (`Food`, `FoodDraft`, `FOOD_COLUMNS`, `toFood`, `foodToDraft`, `withStockProposal`, payload de `save_food`), `src/lib/stockDefaults.ts`, `src/pages/catalog/FoodMoreSettings.tsx`, `src/lib/foodSettingsSummary.ts` | Ficha del alimento |
| P1 | `supabase/tests/stock_open_days.test.sql`, `notifications_rls.test.sql:20-80`, `stock_rls.test.sql` | Ayudantes pgTAP |
| P2 | `src/lib/shoppingStore.ts` (`storeLines`), `src/pages/shopping/ShoppingPage.tsx:415-450` (`buy`/`unbuy`) | Comprobar que nada cambia |

## External Documentation
No external research needed — feature uses established internal patterns.

---

## Patterns to Mirror

### SQL_RPC (miembro, bloqueo, errores con nombre, grants)
```sql
-- SOURCE: supabase/migrations/20261111130000_stock.sql:196-217 (move_stock)
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  r := private.locked_stock_item(hid, item);
  if private.stock_quantity(hid, item) <= 0 then
    raise exception 'invalid_stock';
  end if;
  ...
revoke execute on function public.move_stock(uuid, uuid, public.storage_location) from public, anon;
grant execute on function public.move_stock(uuid, uuid, public.storage_location) to authenticated;
-- privadas: revoke execute on function private.x(...) from public, anon, authenticated;
```

### REDEFINIR (copiar la última íntegra)
```sql
-- SOURCE: supabase/migrations/20261210120000_stock_open_days.sql:6
-- save_food v8: la v7 íntegra (20261202120000_food_stock_mode.sql), más open_days.
create or replace function public.save_food(hid uuid, food jsonb, units jsonb) returns uuid
```

### CLIENT_RPC
```ts
// SOURCE: src/lib/stock.ts:129-133
export async function moveStock(householdId: string, itemId: string, to: StorageLocation): Promise<Result<null>> {
  const { error } = await supabase.rpc('move_stock', { hid: householdId, item: itemId, to_location: to })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}
```

### UI_AVISO (fila del aviso de descongelar)
```tsx
// SOURCE: src/pages/today/ThawNotice.tsx:40-52
<Button type="button" variant="outline"
  className="min-h-11 shrink-0 text-warning-foreground hover:bg-warning/15 hover:text-warning-foreground"
  disabled={busy} aria-label={`Pasar a la nevera: ${reminder.name}`} onClick={move}>
  {busy ? 'Pasando…' : 'Pasar a la nevera'}
</Button>
```

### UI_STEPPER (−/+ con campo)
`src/pages/stock/UseFoodForm.tsx` (`Minus`/`Plus` de Lucide, botones `size="icon"` de 44 px, `Field` con `inputMode="decimal"` y `tabular-nums`, error en `role="alert"`). Reutilizar el mismo marcado.

### TEST_PGTAP
```sql
-- SOURCE: supabase/tests/stock_open_days.test.sql:1-30
begin;
create extension if not exists pgtap with schema extensions;
select plan(N);
-- ayudantes pg_temp.login / as_service / food / t / qty / add (copiarlos, no importarlos)
```
La función del cron se prueba pasándole la hora: `public.claim_due_notifications(('2026-11-16 20:00'::timestamp) at time zone 'Europe/Madrid')` como servicio (`pg_temp.as_service()`), con `meal_needs` y `push_subscriptions` insertados con `reset role` (ver `stock_open_days.test.sql:86-96`).

### TEST_LOGICA
`src/lib/thawReminders.test.ts:1-40` (fábricas `item()` y `need()`, `FOOD_MAP`/`DISHES` de `@/test/dayFixtures`).

---

## Reparto
| Parte | Tarea | Quién | Ficheros que puede escribir | Hecho cuando |
|---|---|---|---|---|
| A | A1 Migración `thaw_stock_part` + pgTAP | Sonnet | `supabase/migrations/20261212120000_thaw_stock_part.sql`, `supabase/tests/thaw_stock_part.test.sql`, `src/types/database.ts` (`db:types`) | `npm run db:reset && npm run db:test` verde |
| A | A2 `foodPack.ts` + `thawAmount.ts` + `stockPart.ts` (puros, con tests) | Codex | `src/lib/foodPack.ts`, `src/lib/thawAmount.ts`, `src/lib/stockPart.ts` y sus `.test.ts` | Tablas de A2 en verde; nada más tocado |
| A | A3 `withFoodGrams` en `mealNeeds.ts` (+ tipo `MealNeed.foodGrams`) | Codex | `src/lib/mealNeeds.ts`, `src/lib/mealNeeds.test.ts` | Tabla de A3 en verde |
| A | A4–A9 Cliente, Edge Function, revisión de lo de Codex | Sonnet | El resto de A | Validación de A |
| B | B1 Migración `stock_packs` + pgTAP | Sonnet | `supabase/migrations/20261212130000_stock_packs.sql`, `supabase/tests/stock_packs.test.sql`, `src/types/database.ts` | `db:test` verde |
| B | B2 `proposeOpenedLocation` + `stockPacks.ts` (puros, con tests) | Codex | `src/lib/stockDefaults.ts` (+test), `src/lib/stockPacks.ts` (+test) | Tablas de B2 en verde |
| B | B3–B6 Cliente y revisión | Sonnet | El resto de B | Validación de B |
| C | C1 Migración `meal_by_eye` + pgTAP | Sonnet | `supabase/migrations/20261212140000_meal_by_eye.sql`, `supabase/tests/meal_by_eye.test.sql`, `src/types/database.ts` | `db:test` verde |
| C | C2 `byEyeRows` + ajuste de macros (puros, con tests) | Codex | `src/lib/mealByEye.ts` (+test), `src/lib/mealDetail.ts` (+test) | Tablas de C2 en verde |
| C | C3–C5 Cliente y revisión | Sonnet | `src/pages/today/ByEyeList.tsx`, `ConfirmMealForm.tsx` y sus tests | Validación de C |
| — | Datos de producción (congelador ya guardado, `opened_location` de lo guardado, pan integral) | Principal (Opus) | Solo datos de producción | Repasado con usuario 1 |

Codex: `codex exec --sandbox workspace-write --skip-git-repo-check "<tarea>"`, con la firma y la tabla de casos de este plan como contrato; después `git diff` y `npm test` antes de seguir. Si falla o no tiene cuota, lo hace Sonnet y se anota. **Migraciones, SQL, pgTAP, commits, push y producción: nunca Codex.** Un solo escritor por fichero.

---

# PARTE A — Descongelar lo justo (migración `thaw_stock_part`)
**PR**: `feat(stock): thaw only what is needed, with amounts (phase 35b, part A)`

## Files to Change (Parte A)
| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261212120000_thaw_stock_part.sql` | CREATE | Columnas, `save_food` v9, `sync_meal_needs` v2, check de `move`, `private.food_pack`, `move_stock_part`, `claim_due_notifications` |
| `supabase/tests/thaw_stock_part.test.sql` | CREATE | pgTAP |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/foodPack.ts` (+test) | CREATE | Peso y nombre del paquete (cliente) |
| `src/lib/thawAmount.ts` (+test) | CREATE | Cuánto sacar y de qué envases |
| `src/lib/stockPart.ts` (+test) | CREATE | Cantidades de «Mover una parte» |
| `src/lib/stockView.ts` (+test) | UPDATE | `packUnit`/`afterFinishing` usan `foodPack` |
| `src/lib/mealNeeds.ts` (+test) | UPDATE | `foodGrams`, `withFoodGrams` |
| `src/lib/mealNeedsSync.ts` (+test) | UPDATE | Calcula y sube `food_grams`; `fetchMealNeeds` lo lee |
| `src/lib/thawReminders.ts` (+test) | UPDATE | Salta `thawNeeded === false`; `neededGrams`, `pack`, `freezerItems` |
| `src/pages/today/ThawNotice.tsx` (+ `ThawNotice.test.tsx` nuevo) | UPDATE | Cantidad, mover solo eso, «Cambiar cantidad» |
| `src/pages/PendingPage.tsx`, `PendingPage.test.tsx`, `src/pages/today/PendingSummary.test.tsx` | UPDATE | Nuevos campos del recordatorio |
| `src/lib/stock.ts` (+test) | UPDATE | `moveStockPart` |
| `src/pages/stock/StockItemPage.tsx` (+test) | UPDATE | «Mover una parte» |
| `src/lib/foods.ts` (+test), fixtures (`src/test/dayFixtures.ts`, `src/lib/dietTestKit.ts` y los que marque `typecheck`) | UPDATE | `thawNeeded` |
| `src/pages/catalog/FoodMoreSettings.tsx`, `src/lib/foodSettingsSummary.ts` (+tests) | UPDATE | «Se usa sin descongelar» |
| `supabase/functions/_shared/notifications.ts` (+test) | UPDATE | Texto con cantidad |
| `.claude/rules/stock-y-compra.md`, `.claude/rules/notificaciones.md` | UPDATE | Notas de cierre |

### Task A1: Migración `supabase/migrations/20261212120000_thaw_stock_part.sql` (Sonnet)
- **ACTION**: crear el fichero con el SQL de abajo **tal cual** (comprobar con `diff` que `save_food`, `sync_meal_needs` y `claim_due_notifications` solo difieren de su última versión en lo marcado con `-- 35b`).
- **GOTCHA**: la base local es compartida: antes de `npm run db:reset` comprueba que no haya otra sesión con `db:reset`/E2E en marcha (si está ocupada, pila aparte en 573xx: memoria «Supabase aislado»). Tras aplicarla: `npm run db:test` y `npm run db:types`.

```sql
-- Fase 35b (A): descongelar lo justo.
-- foods.thaw_needed: false = se usa sin descongelar (el pan del desayuno que se tuesta congelado): no avisa.
-- foods.opened_location: a dónde va un envase al abrirse (null = se queda donde está). Lo usa open_stock desde la parte B.
-- meal_needs.food_grams: gramos por alimento de cada comida (todos los que comen), para decir cuánto sacar.
-- move_stock_part: mueve una parte de un envase a otro sitio, partiéndolo.
alter table public.foods
  add column thaw_needed boolean not null default true,
  add column opened_location public.storage_location;

alter table public.meal_needs
  add column food_grams jsonb not null default '{}'::jsonb
    constraint meal_needs_food_grams_object check (jsonb_typeof(food_grams) = 'object');

-- Partir un envase: el de origen pierde q con un 'move' de −q y el nuevo nace con un 'move' de +q (mismo origen y
-- destino). Mover el envase entero sigue siendo un 'move' de 0. undo_purchase ya admite 'move': las dos mitades de
-- una compra partida se pueden deshacer.
alter table public.stock_movements drop constraint stock_movements_delta_by_kind;
alter table public.stock_movements add constraint stock_movements_delta_by_kind check (
  (kind in ('purchase', 'entry', 'cooked') and delta > 0)
  or (kind in ('consume', 'discard') and delta < 0)
  or (kind = 'adjust' and delta <> 0)
  or (kind = 'move' and from_location is not null and to_location is not null and from_location <> to_location)
  -- open admite los tres signos: 0 (se abre el lote entero), -pack (envase original al separar) y +pack
  -- (el envase abierto nuevo). No se acota más: lo escribe solo open_stock.
  or kind = 'open'
);

-- Peso y nombre de un paquete del alimento: la unidad de compra propia; si no hay paso de compra, el envase del
-- producto de Mercadona vinculado (escurrido o tamaño, en kg o L × 1000). null si no se conoce.
-- La misma regla que foodPack (src/lib/foodPack.ts): si cambias una, cambia la otra.
create function private.food_pack(hid uuid, fid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select case
    when fu.grams is not null then jsonb_build_object('grams', fu.grams, 'name', fu.name)
    when f.purchase_step_g is null and p.size_format in ('kg', 'l')
      and coalesce(p.drained_weight, p.unit_size) is not null
      then jsonb_build_object(
        'grams', round(coalesce(p.drained_weight, p.unit_size) * 1000, 1),
        'name', coalesce(nullif(lower(trim(p.packaging)), ''), case when p.is_pack then 'pack' else 'envase' end))
  end
  from public.foods f
  left join public.food_units fu on fu.id = f.purchase_unit_id and fu.food_id = f.id
  left join public.mercadona_products p on p.id = f.mercadona_product_id
  where f.id = fid and f.household_id = hid;
$$;
revoke execute on function private.food_pack(uuid, uuid) from public, anon, authenticated;

-- save_food v9: la v8 íntegra (20261210120000_stock_open_days.sql), más thaw_needed y opened_location.
create or replace function public.save_food(hid uuid, food jsonb, units jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  fid uuid;
  unit_name text := nullif(trim(food->>'portion_unit'), '');
  buy_unit_name text := nullif(trim(food->>'purchase_unit'), '');
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  begin
    if food->>'id' is null then
      insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g,
        fat_100g, default_store, default_location, is_pantry_staple, max_serving_g, portion_step_g,
        purchase_step_g, mercadona_product_id, keeping, stock_mode, open_days,
        thaw_needed, opened_location) -- 35b
      values (hid, trim(food->>'name'), (food->>'category')::public.food_category,
        (food->>'kcal_100g')::numeric, (food->>'protein_100g')::numeric,
        (food->>'carbs_100g')::numeric, (food->>'fat_100g')::numeric,
        (food->>'default_store')::public.store_kind,
        (food->>'default_location')::public.storage_location,
        coalesce((food->>'is_pantry_staple')::boolean, false),
        nullif(food->>'max_serving_g', '')::numeric,
        case when unit_name is null then nullif(food->>'portion_step_g', '')::numeric end,
        case when buy_unit_name is null then nullif(food->>'purchase_step_g', '')::numeric end,
        nullif(food->>'mercadona_product_id', ''),
        coalesce(nullif(food->>'keeping', '')::public.food_keeping, 'freezes'),
        coalesce(nullif(food->>'stock_mode', '')::public.food_stock_mode, 'weighed'),
        nullif(food->>'open_days', '')::smallint,
        coalesce(nullif(food->>'thaw_needed', '')::boolean, true), -- 35b
        nullif(food->>'opened_location', '')::public.storage_location) -- 35b
      returning id into fid;
    else
      update public.foods f set
        name = trim(food->>'name'),
        category = (food->>'category')::public.food_category,
        kcal_100g = (food->>'kcal_100g')::numeric,
        protein_100g = (food->>'protein_100g')::numeric,
        carbs_100g = (food->>'carbs_100g')::numeric,
        fat_100g = (food->>'fat_100g')::numeric,
        default_store = (food->>'default_store')::public.store_kind,
        default_location = (food->>'default_location')::public.storage_location,
        is_pantry_staple = coalesce((food->>'is_pantry_staple')::boolean, false),
        max_serving_g = nullif(food->>'max_serving_g', '')::numeric,
        portion_step_g = case when unit_name is null then nullif(food->>'portion_step_g', '')::numeric end,
        portion_unit_id = null,
        purchase_step_g = case when buy_unit_name is null then nullif(food->>'purchase_step_g', '')::numeric end,
        purchase_unit_id = null,
        -- Clave ausente = no tocar; presente y vacía = quitar el vínculo.
        mercadona_product_id = case
          when food ? 'mercadona_product_id' then nullif(food->>'mercadona_product_id', '')
          else f.mercadona_product_id
        end,
        keeping = case
          when food ? 'keeping' then coalesce(nullif(food->>'keeping', '')::public.food_keeping, 'freezes')
          else f.keeping
        end,
        stock_mode = case
          when food ? 'stock_mode' then coalesce(nullif(food->>'stock_mode', '')::public.food_stock_mode, 'weighed')
          else f.stock_mode
        end,
        -- Clave ausente = no tocar; presente y vacía = no caduca al abrirse.
        open_days = case
          when food ? 'open_days' then nullif(food->>'open_days', '')::smallint
          else f.open_days
        end,
        -- 35b: clave ausente = no tocar; vacía = se descongela (true) / se queda donde está (null).
        thaw_needed = case
          when food ? 'thaw_needed' then coalesce(nullif(food->>'thaw_needed', '')::boolean, true)
          else f.thaw_needed
        end,
        opened_location = case
          when food ? 'opened_location' then nullif(food->>'opened_location', '')::public.storage_location
          else f.opened_location
        end
      where f.id = (food->>'id')::uuid and f.household_id = hid
      returning f.id into fid;
      if fid is null then
        raise exception 'not_found';
      end if;
    end if;
  exception when foreign_key_violation then
    raise exception 'product_not_found';
  end;

  delete from public.food_units fu
  where fu.food_id = fid
    and not exists (
      select 1 from jsonb_array_elements(units) u where (u->>'id')::uuid = fu.id
    );

  -- Un id de unidad que no es de este alimento no se acepta: el upsert de abajo
  -- pisaría la unidad de otro alimento de la casa.
  if exists (
    select 1 from jsonb_array_elements(units) u
    where u->>'id' is not null
      and not exists (
        select 1 from public.food_units fu where fu.id = (u->>'id')::uuid and fu.food_id = fid
      )
  ) then
    raise exception 'not_found';
  end if;

  insert into public.food_units (id, household_id, food_id, name, grams)
  select coalesce((u->>'id')::uuid, gen_random_uuid()), hid, fid, trim(u->>'name'), (u->>'grams')::numeric
  from jsonb_array_elements(units) u
  on conflict (id) do update set name = excluded.name, grams = excluded.grams;

  if unit_name is not null then
    update public.foods f set portion_unit_id = (
      select fu.id from public.food_units fu
      where fu.food_id = fid and lower(fu.name) = lower(unit_name)
    ) where f.id = fid;
    if (select f.portion_unit_id from public.foods f where f.id = fid) is null then
      raise exception 'portion_unit_missing';
    end if;
  end if;

  if buy_unit_name is not null then
    update public.foods f set purchase_unit_id = (
      select fu.id from public.food_units fu
      where fu.food_id = fid and lower(fu.name) = lower(buy_unit_name)
    ) where f.id = fid;
    if (select f.purchase_unit_id from public.foods f where f.id = fid) is null then
      raise exception 'purchase_unit_missing';
    end if;
  end if;

  return fid;
end;
$$;
revoke execute on function public.save_food(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_food(uuid, jsonb, jsonb) to authenticated;

-- sync_meal_needs v2: la v1 íntegra (20261114120000_notifications.sql), más food_grams por comida:
-- {food_id: gramos}. Clave ausente o null = {}. Solo se guardan los alimentos de food_ids con 0 < g ≤ 100000.
create or replace function public.sync_meal_needs(hid uuid, from_date date, to_date date, needs jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  max_range_days constant int := 14;
  max_ids constant int := 50;
  e jsonb;
  d date;
  m public.meal_type;
  foods uuid[];
  dishes uuid[];
  diners uuid[];
  grams jsonb; -- 35b
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if from_date is null or to_date is null or to_date < from_date or to_date - from_date > max_range_days
    or coalesce(jsonb_typeof(needs), '') <> 'array' then
    raise exception 'invalid_needs';
  end if;

  delete from public.meal_needs where household_id = hid and need_date between from_date and to_date;
  delete from public.meal_needs where household_id = hid and need_date < current_date - 2;

  for e in select * from jsonb_array_elements(needs) loop
    begin
      d := (e->>'date')::date;
      m := (e->>'meal')::public.meal_type;
      if d is null or d < from_date or d > to_date
        or jsonb_array_length(e->'food_ids') > max_ids
        or jsonb_array_length(e->'dish_ids') > max_ids
        or jsonb_array_length(e->'diner_ids') > max_ids then
        raise exception 'invalid_needs';
      end if;
      foods := array(select jsonb_array_elements_text(e->'food_ids')::uuid);
      dishes := array(select jsonb_array_elements_text(e->'dish_ids')::uuid);
      -- Solo comensales que son de la casa.
      diners := array(
        select x::uuid from jsonb_array_elements_text(e->'diner_ids') x
        where exists (select 1 from public.household_members hm where hm.household_id = hid and hm.user_id = x::uuid)
      );
      -- 35b: gramos por alimento, solo de los de esta comida.
      grams := coalesce(e->'food_grams', '{}'::jsonb);
      if grams = 'null'::jsonb then
        grams := '{}'::jsonb;
      end if;
      if jsonb_typeof(grams) <> 'object' or (select count(*) from jsonb_object_keys(grams)) > max_ids then
        raise exception 'invalid_needs';
      end if;
      grams := coalesce((
        select jsonb_object_agg((g.key::uuid)::text, round(g.value::numeric, 1))
        from jsonb_each_text(grams) g
        where g.key::uuid = any (foods) and g.value::numeric > 0 and g.value::numeric <= 100000
      ), '{}'::jsonb);
    exception when others then
      raise exception 'invalid_needs';
    end;
    insert into public.meal_needs (household_id, need_date, meal, food_ids, dish_ids, diner_ids, food_grams)
    values (hid, d, m, foods, dishes, diners, grams)
    on conflict (household_id, need_date, meal) do update
      set food_ids = excluded.food_ids, dish_ids = excluded.dish_ids, diner_ids = excluded.diner_ids,
        food_grams = excluded.food_grams, updated_at = now();
  end loop;
end;
$$;
revoke execute on function public.sync_meal_needs(uuid, date, date, jsonb) from public, anon;
grant execute on function public.sync_meal_needs(uuid, date, date, jsonb) to authenticated;

-- Mueve `quantity` gramos de un envase de alimento a otro sitio. Si cubre el envase (holgura de 0,5 g, la de
-- private.open_stock_item) lo mueve entero, como move_stock; si no, lo parte: un envase nuevo en el destino con esa
-- cantidad (mismo alimento, abierto o no, semana de compra y fecha) y el resto se queda donde estaba.
-- Devuelve el envase que queda en el destino.
create function public.move_stock_part(hid uuid, item uuid, quantity numeric, to_location public.storage_location)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  pack_tolerance constant numeric := 0.5;
  r public.stock_items;
  qty numeric;
  new_item uuid;
  uid uuid := (select auth.uid());
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;
  quantity := round(quantity, 2);
  if quantity is null or quantity <= 0 or quantity > 100000 or to_location is null then
    raise exception 'invalid_stock';
  end if;
  r := private.locked_stock_item(hid, item);
  qty := private.stock_quantity(hid, item);
  if r.food_id is null or qty <= 0 or r.location = to_location then
    raise exception 'invalid_stock';
  end if;

  if quantity >= qty - pack_tolerance then
    update public.stock_items s set location = to_location where s.household_id = hid and s.id = item;
    insert into public.stock_movements (household_id, item_id, kind, delta, from_location, to_location, user_id)
    values (hid, item, 'move', 0, r.location, to_location, uid);
    return item;
  end if;

  insert into public.stock_items (household_id, food_id, location, opened_on, list_week, created_at)
  values (hid, r.food_id, to_location, r.opened_on, r.list_week, r.created_at)
  returning id into new_item;
  insert into public.stock_movements (household_id, item_id, kind, delta, from_location, to_location, user_id)
  values (hid, item, 'move', -quantity, r.location, to_location, uid),
    (hid, new_item, 'move', quantity, r.location, to_location, uid);
  return new_item;
end;
$$;
revoke execute on function public.move_stock_part(uuid, uuid, numeric, public.storage_location) from public, anon;
grant execute on function public.move_stock_part(uuid, uuid, numeric, public.storage_location) to authenticated;

-- claim_due_notifications: la de 20261210120000_stock_open_days.sql íntegra; solo cambia el bloque de alimentos de
-- descongelar: salta los que tienen thaw_needed = false y el item lleva grams (de meal_needs.food_grams; null si no
-- se subieron), pack_grams y pack_name (private.food_pack; null si no se conoce).
create or replace function public.claim_due_notifications(at_time timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  send_window constant interval := interval '30 minutes';
  log_retention constant interval := interval '30 days';
  result jsonb := '[]'::jsonb;
  p record;
  n record;
  local_today date;
  target date;
  send_at timestamptz;
  meal_at time;
  items jsonb;
  new_log bigint;
begin
  delete from public.notification_log where claimed_at < at_time - log_retention;

  for p in
    select m.household_id, m.user_id,
      coalesce(s.thaw_enabled, true) as thaw_enabled,
      coalesce(s.thaw_time, time '21:00') as thaw_time,
      coalesce(s.cooking_enabled, true) as cooking_enabled,
      coalesce(s.cooking_lead_min, 30) as cooking_lead_min,
      coalesce(s.time_zone, 'Europe/Madrid') as tz
    from public.household_members m
    left join public.notification_settings s on s.household_id = m.household_id and s.user_id = m.user_id
    where exists (
      select 1 from public.push_subscriptions ps where ps.household_id = m.household_id and ps.user_id = m.user_id
    )
  loop
    local_today := (at_time at time zone p.tz)::date;

    -- Descongelar: la víspera a thaw_time. Se prueba también la víspera «de ayer» por si la ventana cruza la medianoche.
    if p.thaw_enabled then
      foreach target in array array[local_today + 1, local_today] loop
        send_at := ((target - 1) + p.thaw_time) at time zone p.tz;
        continue when not (send_at <= at_time and at_time < send_at + send_window);

        select coalesce(jsonb_agg(t.item order by t.meal_order, t.name), '[]'::jsonb) into items
        from (
          select f.name, n2.meal::text as meal, n2.meal as meal_order,
            jsonb_build_object('type', 'food', 'name', f.name, 'quantity', s.frz, 'meal', n2.meal::text,
              'grams', (n2.food_grams->>fid::text)::numeric, -- 35b
              'pack_grams', (pk.pack->>'grams')::numeric, -- 35b
              'pack_name', pk.pack->>'name') as item -- 35b
          from public.meal_needs n2
          cross join lateral unnest(n2.food_ids) as fid
          join public.foods f on f.household_id = n2.household_id and f.id = fid
          cross join lateral (
            select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
              coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
            from public.stock_levels l where l.household_id = n2.household_id and l.food_id = fid
          ) s
          cross join lateral (select private.food_pack(n2.household_id, fid) as pack) pk -- 35b
          where n2.household_id = p.household_id and n2.need_date = target and p.user_id = any (n2.diner_ids)
            and s.frz > 0 and s.oth = 0
            and f.thaw_needed -- 35b
          union all
          select d.name, n2.meal::text, n2.meal,
            jsonb_build_object('type', 'dish', 'name', d.name, 'quantity', s.frz, 'meal', n2.meal::text)
          from public.meal_needs n2
          cross join lateral unnest(n2.dish_ids) as did
          join public.dishes d on d.household_id = n2.household_id and d.id = did
          cross join lateral (
            select coalesce(sum(l.quantity) filter (where l.location = 'freezer'), 0) as frz,
              coalesce(sum(l.quantity) filter (where l.location <> 'freezer'), 0) as oth
            from public.stock_levels l where l.household_id = n2.household_id and l.dish_id = did
          ) s
          where n2.household_id = p.household_id and n2.need_date = target and p.user_id = any (n2.diner_ids)
            and s.frz > 0 and s.oth = 0
        ) t;
        continue when jsonb_array_length(items) = 0;

        insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
        values (p.household_id, p.user_id, 'thaw', target, null)
        on conflict (user_id, kind, meal_date) where meal is null do nothing
        returning id into new_log;
        continue when new_log is null;

        result := result || jsonb_build_object(
          'log_id', new_log, 'user_id', p.user_id, 'kind', 'thaw', 'meal_date', target, 'meal', null,
          'today', local_today, 'items', items,
          'subscriptions', private.push_targets(p.household_id, p.user_id)
        );
        new_log := null;
      end loop;
    end if;

    -- Antes de cocinar: cada comida de hoy a su hora − cooking_lead_min.
    if p.cooking_enabled then
      for n in
        select mn.meal, mn.food_ids, mn.dish_ids
        from public.meal_needs mn
        where mn.household_id = p.household_id and mn.need_date = local_today and p.user_id = any (mn.diner_ids)
      loop
        meal_at := coalesce(
          (select mt.at from public.meal_times mt
           where mt.household_id = p.household_id and mt.user_id = p.user_id and mt.meal = n.meal
             and mt.day_kind = (case when extract(isodow from local_today) >= 6 then 'weekend' else 'workday' end)::public.day_kind),
          private.default_meal_time(n.meal)
        );
        send_at := (local_today + meal_at - p.cooking_lead_min * interval '1 minute') at time zone p.tz;
        continue when not (send_at <= at_time and at_time < send_at + send_window);

        select coalesce(jsonb_agg(t.item order by t.name), '[]'::jsonb) into items
        from (
          select f.name,
            jsonb_build_object('type', 'opened', 'name', f.name, 'location', l.location::text, 'opened_on', l.opened_on,
              'open_days', f.open_days) as item
          from public.stock_levels l
          join public.foods f on f.household_id = l.household_id and f.id = l.food_id
          where l.household_id = p.household_id and l.food_id = any (n.food_ids)
            and l.opened_on is not null and l.location <> 'freezer' and f.open_days is not null
          union all
          select d.name,
            jsonb_build_object('type', 'prepared', 'name', d.name, 'servings', sum(l.quantity), 'location', l.location::text)
          from public.stock_levels l
          join public.dishes d on d.household_id = l.household_id and d.id = l.dish_id
          where l.household_id = p.household_id and l.dish_id = any (n.dish_ids) and l.location <> 'freezer'
          group by d.name, l.location
        ) t;
        continue when jsonb_array_length(items) = 0;

        insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
        values (p.household_id, p.user_id, 'cooking', local_today, n.meal)
        on conflict (user_id, kind, meal_date, meal) where meal is not null do nothing
        returning id into new_log;
        continue when new_log is null;

        result := result || jsonb_build_object(
          'log_id', new_log, 'user_id', p.user_id, 'kind', 'cooking', 'meal_date', local_today, 'meal', n.meal::text,
          'today', local_today, 'items', items,
          'subscriptions', private.push_targets(p.household_id, p.user_id)
        );
        new_log := null;
      end loop;
    end if;
  end loop;

  return result;
end;
$$;
revoke execute on function public.claim_due_notifications(timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_notifications(timestamptz) to service_role;
```

pgTAP `supabase/tests/thaw_stock_part.test.sql` (copiar ayudantes de `stock_open_days.test.sql`; `pg_temp.add` con `kind` `purchase` y `list_week` para el caso de deshacer):
| # | Test | Esperado |
|---|---|---|
| 1 | Alimento nuevo sin `thaw_needed` | `thaw_needed = true`, `opened_location` null |
| 2 | `save_food` con `"thaw_needed": false`, `"opened_location": "fridge"` | Guardados |
| 3 | `save_food` de edición sin esas claves | No se tocan |
| 4 | `"opened_location": ""` | null |
| 5 | `sync_meal_needs` con `food_grams {pollo: 300}` | `meal_needs.food_grams = {"<pollo>": 300.0}` |
| 6 | `food_grams` con un id que no está en `food_ids` y otro con 0 | Ambos descartados |
| 7 | Sin clave `food_grams` (cliente viejo) | `'{}'` |
| 8 | `food_grams` = array | `invalid_needs` |
| 9 | `move_stock_part` 360 de un envase de 1080 (comprado con `list_week`) al `fridge` | Devuelve id nuevo ≠ origen; nuevo 360 en nevera con la misma `list_week` y `created_at`; origen 720 en congelador; dos `move` (−360, +360) |
| 10 | `move_stock_part` 719,6 de un envase de 720 | Devuelve el mismo id; envase en la nevera; un `move` de 0 |
| 11 | `undo_purchase` de las dos mitades del caso 9 | Las dos se borran (`lives_ok`) |
| 12 | Mismo sitio / cantidad 0 / cantidad null | `invalid_stock` |
| 13 | Envase de un plato preparado | `invalid_stock` |
| 14 | `hid` de otra casa | `not_member` |
| 15 | Envase de otra casa con el `hid` propio | `not_found` |
| 16 | `private.food_pack` (como `postgres`, `reset role`): unidad de compra «Paquete» 360 g | `{"grams": 360, "name": "Paquete"}` |
| 17 | `food_pack` con producto de Mercadona (insertar fila en `mercadona_products` con `size_format 'kg'`, `unit_size 0.4`, `drained_weight 0.36`, `packaging 'Paquete'`, `search_name`) y sin unidad | `{"grams": 360.0, "name": "paquete"}` |
| 18 | `food_pack` con `purchase_step_g` y producto | null |
| 19 | `claim_due_notifications` la víspera a las 21:00 con pan (`thaw_needed false`) y gambas (paquete 360, `food_grams` 300) solo en el congelador | Solo «Gambas»; item con `grams` 300, `pack_grams` 360, `pack_name` |
| 20 | Gambas sin `food_grams` | Item con `grams` null |
| 21 | Plato del congelador | Item `dish` igual que antes |
| 22 | Permisos | `move_stock_part`: `authenticated` sí, `anon` no; `private.food_pack`: `authenticated` no |

- **VALIDATE**: `npm run db:reset && npm run db:test` (todas las suites, también `stock_rls`, `notifications_rls`, `receipts_rls`, `stock_open_days`), `npm run db:types`.

### Task A2: Helpers puros (Codex)
`src/lib/foodPack.ts`:
```ts
import type { Food } from '@/lib/foods'
import { productGrams, purchaseUnitName } from '@/lib/mercadonaFormat'
export type Pack = { grams: number; name: string }
// La misma regla que private.food_pack (migración thaw_stock_part): unidad de compra propia; si no hay paso de
// compra, el envase del producto de Mercadona con peso. Si cambias una, cambia la otra.
export function foodPack(food: Food | undefined): Pack | null
```
| Test | Input | Expected |
|---|---|---|
| unidad propia | `purchaseUnitId` → unidad «Paquete» 360 | `{grams: 360, name: 'Paquete'}` |
| producto | sin unidad, `purchaseStepG null`, producto con `productGrams` 1000, `packaging 'Brik'` | `{grams: 1000, name: 'Brik'}` |
| paso de compra | `purchaseStepG 100` + producto | null |
| producto `ud` | `sizeFormat 'ud'` | null |
| sin alimento | undefined | null |

`src/lib/thawAmount.ts`:
```ts
import type { Pack } from '@/lib/foodPack'
import type { StockItem } from '@/lib/stock'
export const PACK_TOLERANCE_G = 0.5   // la de private.open_stock_item y move_stock_part
export type ThawAmount = {
  needed: number          // gramos que pide el plan
  grams: number           // lo justo: min(necesario, disponible), sin redondear (decisión 04-12-2026)
  packs: number | null    // nº de paquetes si se conoce el paquete
  pack: Pack | null
  short: boolean          // en el congelador hay menos de lo que hace falta
}
// packs = ceil(needed / pack.grams − 1e-6); grams = packs × pack.grams; sin paquete, grams = needed.
// Siempre ≤ available (si no cabe, grams = available, packs = floor((available + tol) / pack.grams) o null, short = true).
export function thawAmount(needed: number, pack: Pack | null, available: number): ThawAmount
// «1 paquete (360 g) · hacen falta 300 g»; si grams === needed: «1 paquete (360 g)»; sin paquete «300 g»;
// con short: «… · solo hay 360 g». Gramos con formatNumber(Math.round(g)) + ' g'; nombre con pluralizeUnit.
export function thawAmountMain(amount: ThawAmount): string // «1 paquete + 90 g · 450 g»
export function thawAmountHint(amount: ThawAmount): string | null // «de un paquete de 360 g», «hacen falta X g» solo si difiere o falta
export type PartMove = { itemId: string; grams: number }
// Qué envases mover para sacar `grams`: si uno lo cubre (quantity ≥ grams − tol), el de menor cantidad (empate: el
// más antiguo por createdAt) con grams; si no, de mayor a menor hasta cubrir, el último solo con lo que falta.
// Ignora envases con quantity ≤ 0. [] si no hay ninguno.
export function pickFreezerItems(items: StockItem[], grams: number): PartMove[]
// Paso de «Cambiar cantidad»: un paquete o 50 g; nunca < un paquete / 50 g ni > available.
export function stepThawGrams(current: number, dir: 1 | -1, pack: Pack | null, available: number): number
```
| Test | Input | Expected |
|---|---|---|
| paquete | needed 300, pack 360 «Paquete», available 1080 | grams 360, packs 1, text «1 paquete (360 g) · hacen falta 300 g» |
| exacto | needed 720, pack 360 | packs 2, text «2 paquetes (720 g)» |
| sin paquete | needed 340, null, 1400 | grams 340, packs null, «340 g» |
| corto | needed 500, pack 360, available 360 | grams 360, packs 1, short, «1 paquete (360 g) · hacen falta 500 g · solo hay 360 g» |
| brik | needed 200, pack 1000 «Brik» | «1 brik (1000 g) · hacen falta 200 g» |
| pick uno | items 360, 360, 360; 300 | [{s1, 300}] (el más antiguo) |
| pick menos sobrante | items 1000, 400; 350 | [{400-item, 350}] |
| pick varios | items 360, 360, 360; 720 | dos envases, 360 cada uno |
| pick ninguno cubre | items 300, 200; 400 | [{300-item, 300}, {200-item, 100}] |
| step | (360, +1, pack 360, 1080) / (360, −1, pack 360, 1080) / (100, +1, null, 120) | 720 / 360 / 120 |

`src/lib/stockPart.ts` («Mover una parte»):
```ts
import { foodPack, type Pack } from '@/lib/foodPack'
import type { Food } from '@/lib/foods'
import type { StockItem } from '@/lib/stock'
export type PartSetup = { pack: Pack | null; initial: number; max: number } // en paquetes si pack, si no en gramos
// Con paquete y ≥ 2 paquetes en el envase: en paquetes enteros (initial 1, max = floor((q + 0,5) / pack)).
// Si no: en gramos (initial = round(q / 2), max = q). null si el envase no se puede partir (plato o q ≤ 1 g).
export function partSetup(item: StockItem, food: Food | undefined): PartSetup | null
// Gramos a mandar: en paquetes, count × pack.grams (si count = max, la cantidad entera del envase); en gramos, tal cual.
export function partGrams(count: number, setup: PartSetup, item: StockItem): number
```
| Test | Input | Expected |
|---|---|---|
| leche | envase 7000, brik 1000 | pack, initial 1, max 7; partGrams(1) = 1000; partGrams(7) = 7000 |
| un paquete | envase 360, paquete 360 | en gramos: initial 180, max 360 |
| sin paquete | pechuga 1400 | gramos: initial 700, max 1400 |
| plato | `dishId` | null |

### Task A3: `withFoodGrams` (Codex)
En `src/lib/mealNeeds.ts`:
- `MealNeed` gana `foodGrams: Record<string, number>` (gramos por alimento de esa comida, todos los que comen; `{}` si no se saben). `mealNeedsFor` devuelve `foodGrams: {}`.
- Nueva:
```ts
import type { FoodNeed } from '@/lib/shoppingNeeds'
import type { CookingBatch } from '@/lib/planResolve'
// Reparte los usos de computeNeeds (fecha, comida, gramos) en las comidas de `needs`: cada uso va a la comida de su
// fecha y comida si esa comida lleva el alimento en foodIds; si no y la comida es de una tanda (batch.meals) que se
// come de lo cocinado, va a la comida de la tanda en que se cocina (la de date === cookOn), si existe y lleva el
// alimento. Lo demás se descarta. Gramos redondeados hacia arriba a entero.
export function withFoodGrams(needs: MealNeed[], foodNeeds: ReadonlyMap<string, Pick<FoodNeed, 'uses'>>, batches: CookingBatch[]): MealNeed[]
```
| Test | Input | Expected |
|---|---|---|
| directo | need lunch con pollo; uses pollo lunch 150 + 140 (dos personas ya sumadas: 290) | `foodGrams {pollo: 290}` |
| alimento que no está en la comida | uso de arroz en lunch sin arroz en foodIds | no aparece |
| tanda | batch cookOn D, meals [D lunch, D+1 lunch]; need D lunch con lentejas; usos 80 (D) y 80 (D+1) | D lunch: `{lentejas: 160}` |
| tanda sin comida de cocinado | batch cookOn D−1, meals [D lunch] | se descarta |
| redondeo | 100,2 | 101 |
| `mealNeedsFor` | — | todos con `foodGrams: {}` (actualizar los `toEqual` de `mealNeeds.test.ts`) |

### Task A4: Subir y leer los gramos (Sonnet)
- `src/lib/mealNeedsSync.ts`:
  - `fetchMealNeeds` pide también `food_grams` y lo pasa por `toFoodGrams(json: unknown): Record<string, number>` (exportada, en el mismo fichero: objeto → solo valores `number` finitos > 0; cualquier otra cosa → `{}`).
  - `syncMealNeeds`: además de lo que ya carga, `fetchProfiles`, `fetchMeasurements` y `fetchDailyActivity(householdId, addDays(today, -ACTIVITY_LOAD_DAYS))` (como `mealRangeLoad.ts:30-36`). Con todo cargado arma `DayData` (miembros, perfiles, medidas, actividad, `diets`, `dietsById` = las ya cargadas, `foods`, `dishes`, `plan` = `mergePlans(...)`, `confirmations: []`, `stock: []`, `presence: new Map()`), `views = dates.map((date) => ({ date, view: buildDayView(data, date) }))` y `computeNeeds({ days: views, batches: plan.batches, prepared: new Map(), today })`; luego `withFoodGrams(needs, result.needs, plan.batches)`. El payload lleva `food_grams: need.foodGrams`.
  - **Si fallan perfiles o medidas, o `buildDayView`/`computeNeeds` lanzan** (try/catch), se sube igual con `foodGrams: {}` (no se rompe el aviso). Lo demás falla como hoy.
- Tests (`mealNeedsSync.test.ts`): el payload lleva `food_grams`; con perfiles que fallan, `food_grams: {}` y sigue subiendo; `toFoodGrams` con `null`, array, `{a: 'x', b: 300}` → `{b: 300}`.

### Task A5: Recordatorio con cantidad (Sonnet)
- `src/lib/thawReminders.ts`:
  - `ThawReminder`: quita `freezerItemIds` y añade `freezerItems: StockItem[]`, `neededGrams: number | null` (solo `food`: suma de `need.foodGrams[id]` de las comidas de **ese día** dentro de `needs` que llevan el alimento; null si ninguna tiene el dato; `dish` siempre null) y `pack: Pack | null` (`foodPack(catalog.foods.get(id))`; null en platos).
  - `consider('food', …)` salta el alimento si `catalog.foods.get(id)?.thawNeeded === false` (comentario: misma regla que `claim_due_notifications`).
  - Tests: pan con `thawNeeded: false` solo en el congelador → sin recordatorio (regresión: antes salía); gramos de dos comidas del mismo día se suman; sin `foodGrams` → `neededGrams` null; `freezerItems` lleva los envases.
- `src/pages/today/ThawNotice.tsx` (`ThawRow`):
  - Alimento con `neededGrams`: segunda línea `text-label` con `thawAmountMain`/`thawAmountHint` de `thawAmount(neededGrams, pack, total del congelador)`, `tabular-nums`. El botón «Pasar a la nevera» hace, **en serie**, `moveStockPart(householdId, move.itemId, move.grams, 'fridge')` por cada `pickFreezerItems(freezerItems, amount.grams)`; si uno falla, para y enseña `MOVE_FAILED` (lo ya movido se queda; al recargar el aviso desaparece porque ya hay algo fuera).
  - «Cambiar cantidad» (`variant="link"`, 44 px): despliega −/+ con la cantidad (`stepThawGrams`; texto en paquetes «2 paquetes» con `pluralizeUnit` o «400 g»), mismo marcado que `UseFoodForm`. El botón mueve la cantidad elegida.
  - Sin `neededGrams` (o plato): como hoy (un envase → `moveStock` entero; varios → «Elegir en el congelador»).
  - Test nuevo `ThawNotice.test.tsx` (mock de `@/lib/stock`): gambas 3×360 con 300 g → texto «1 paquete (360 g) · hacen falta 300 g» y llama a `moveStockPart` una vez con 300; «Cambiar cantidad» + «+» → mueve 660 entre dos envases (dos llamadas); sin gramos y dos envases → enlace «Elegir en el congelador»; error → `role="alert"`.
- `PendingPage.test.tsx`, `PendingSummary.test.tsx` y los que use `freezerItemIds`: adaptar a `freezerItems`.

### Task A6: `moveStockPart` y «Mover una parte» (Sonnet)
- `src/lib/stock.ts`:
```ts
// Mueve `grams` de un envase a otro sitio (lo parte si no es todo). Devuelve el envase que queda en el destino.
export async function moveStockPart(householdId: string, itemId: string, grams: number, to: StorageLocation): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('move_stock_part', { hid: householdId, item: itemId, quantity: grams, to_location: to })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data, error: null }
}
```
  Test en `stock.test.ts` como los de `moveStock`.
- `src/pages/stock/StockItemPage.tsx` (`StockActions`): bajo «Mover a», si `partSetup(item, food)` no es null, botón `variant="outline"` «Mover una parte» que despliega (en el sitio, sin modal): −/+ y campo (en paquetes con `pluralizeUnit(n, pack.name)` como etiqueta, o gramos), `Segmented` «A» con los **otros dos** sitios (por defecto la nevera, o la despensa si ya está en la nevera) y botón primario «Mover». Llama a `moveStockPart(householdId, item.id, partGrams(count, setup, item), destino)` con `run('part', …)` (nueva `Action` `'part'`); al terminar recarga y se queda en la ficha (el envase tiene menos); si se movió entero (id devuelto === `item.id`), recarga igual. Error con `errorOf('part')`.
- Tests (`StockItemPage.test.tsx`): leche 7000 con brik 1000 → «Mover una parte», 1 brik a la nevera → `moveStockPart(…, 1000, 'fridge')`; un plato no ofrece «Mover una parte».

### Task A7: «Se usa sin descongelar» (Sonnet)
- `src/lib/foods.ts`: `Food.thawNeeded: boolean` (comentario: false = se usa congelado, no avisa de descongelar); `FoodRow.thaw_needed`; `FOOD_COLUMNS` añade `thaw_needed`; `toFood`; `FoodDraft.thawNeeded: boolean` (`emptyFoodDraft` true; `foodToDraft`); payload de `save_food`: `thaw_needed: draft.thawNeeded`. **No** mandar `opened_location` en esta parte.
- Fixtures: `thawNeeded: true` donde se construye `Food` (`npm run typecheck` los señala: `src/test/dayFixtures.ts`, `src/lib/dietTestKit.ts`, `receiptMatch.test.ts`, `mealSwap.test.ts`, `mealUnits.test.ts`, `FoodFormPage.test.tsx`…).
- `FoodMoreSettings.tsx`, grupo «En casa», después de «Cómo se gasta» y antes de «Abierto dura»: `CheckboxRow` «Se usa sin descongelar» (`checked={!draft.thawNeeded}`, `onChange={(frozen) => onChange({ thawNeeded: !frozen })}`), con texto de ayuda debajo en `text-label font-normal text-muted-foreground`: «No avisa de sacarlo del congelador (pan que se tuesta congelado).». Oculto si `stockMode === 'presence'`. Si `CheckboxRow` no admite `hint`, el párrafo va justo debajo.
- `foodSettingsSummary.ts`: parte «se usa sin descongelar» si `!draft.thawNeeded` (tras `openDaysPart`). Tests.
- Test de `FoodFormPage`/`FoodFields`: marcar el interruptor manda `thaw_needed: false`.

### Task A8: Texto de la notificación (Sonnet)
`supabase/functions/_shared/notifications.ts`:
- `NotificationItem` `food`: `{ type: 'food'; name: string; quantity: number; meal: MealKey; grams?: number | null; pack_grams?: number | null; pack_name?: string | null }` (opcionales: la función puede desplegarse antes que la migración).
- `foodAmount(item): string | null` — `grams` > 0: con `pack_grams` > 0 y `pack_name`: `n = floor((grams + 0,5) / pack_grams)`; con resto > 0,5 g «1 paquete + 90 g», sin resto «2 paquetes de 360 g», n = 0 → gramos (plural con la regla de `pluralizeName` de `src/lib/text.ts` copiada en pequeño: acaba en s/x o cifra → igual; -ión → -iones; vocal, c o k → +s; si no, +es; nombre en minúscula); sin paquete «300 g». Gramos `Math.round`, sin separador de miles.
- `thawBody`: alimento → `gambas peladas (1 paquete + 90 g, almuerzo)`; sin cantidad, como hoy `gambas peladas (almuerzo)`. Platos sin cambio.
- Tests en `notifications.test.ts`: con paquete, sin paquete, sin `grams`, plural «2 briks de 1000 g», y que el cuerpo sigue ≤ `MAX_BODY_CHARS`.
- **Hay que desplegar `send-notifications`** (lo hace la principal; ver «Despliegue»).

### Task A9: `stockView.ts` con `foodPack` (Sonnet)
- Sustituye el `packUnit` privado por `foodPack` (mismo resultado salvo con paso de compra) en `groupQuantityText` y `afterFinishing`; `PACK_TOLERANCE_G` se importa de `thawAmount.ts` en lugar de duplicarse. Tests de `stockView.test.ts` en verde.

### Validación de la parte A
`npm run typecheck && npm run lint && npm test && npm run test:coverage && npm run build`, `npm run db:test`. E2E: `npx playwright test e2e/stock.spec.ts e2e/pending.spec.ts e2e/notifications.spec.ts`. Preview a 390 px en claro y oscuro de `/pendientes` con un aviso de descongelar (sembrar a mano: alimento con paquete en el congelador y comida de mañana tras las 21:00, o cambiar la hora del aviso en «Notificaciones»), de la ficha de un envase con «Mover una parte» y de «Más ajustes» del alimento. `/impeccable critique` del aviso y de la ficha del envase: aplicar P0 y P1.

### Cierre de la parte A
- `.claude/rules/notificaciones.md`: en la regla de descongelar, «alimento con `thaw_needed` y solo en el congelador; el item lleva `grams` (de `meal_needs.food_grams`), `pack_grams` y `pack_name` (`private.food_pack`)»; `food_grams` lo calcula `syncMealNeeds` con `computeNeeds` (decisión 5).
- `.claude/rules/stock-y-compra.md`: viñeta «Descongelar lo justo, parte A (fase 35b, migración `thaw_stock_part`)»: `move_stock_part` (partir = `move` ±q; conserva `opened_on`/`list_week`/`created_at`; `undo_purchase` deshace las dos mitades), `private.food_pack` = `foodPack`, `thawAmount`/`pickFreezerItems`, «Mover una parte», `thaw_needed`; despliegue.
- PRD: la fase sigue `in-progress`. PR con el título de arriba.

---

# PARTE B — Envases por sitio (migración `stock_packs`)
**PR**: `feat(stock): one pack per freezer item, opened goes to its place and add by packs (phase 35b, part B)`
**Requisito**: A fusionada y su migración aplicada (usa `private.food_pack`, `move_stock_part` y `foods.opened_location`).

## Files to Change (Parte B)
| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261212130000_stock_packs.sql` | CREATE | `add_stock` v2, `private.open_stock_item` v2, `import_receipt` v3 |
| `supabase/tests/stock_packs.test.sql` | CREATE | pgTAP |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/stockDefaults.ts` (+test) | UPDATE | `proposeOpenedLocation` |
| `src/lib/stockPacks.ts` (+test) | CREATE | Textos en envases y alta por paquetes |
| `src/lib/foods.ts` (+test), fixtures | UPDATE | `openedLocation`, propuesta |
| `src/pages/catalog/FoodMoreSettings.tsx`, `src/lib/foodSettingsSummary.ts` (+tests) | UPDATE | «Abierto, va a» |
| `src/routes/paths.ts` (+test) | UPDATE | `newStockPath(foodId)` |
| `src/pages/stock/AddStockPage.tsx` (+test) | UPDATE | `?alimento=`, unidad paquete, «3 paquetes = 1080 g» |
| `src/pages/stock/StockFoodPage.tsx` (+test) | UPDATE | «Añadir al stock» siempre; filas en envases |
| `.claude/rules/stock-y-compra.md` | UPDATE | Nota de cierre |

### Task B1: Migración `supabase/migrations/20261212130000_stock_packs.sql` (Sonnet)
```sql
-- Fase 35b (B): envases por sitio.
-- add_stock v2: lo que entra cerrado al congelador con peso de paquete conocido entra como un envase por paquete.
-- private.open_stock_item v2: abrir lleva el envase a foods.opened_location y separa un paquete también si el paquete
-- es el envase del producto de Mercadona.
-- import_receipt v3: manda el peso de la línea del ticket como paquete.

-- add_stock v2: la v1 íntegra (20261111130000_stock.sql), más el reparto en paquetes. entry.pack_grams (opcional):
-- ausente = el paquete del alimento (private.food_pack); null = no partir; número = ese peso.
-- Devuelve el primer envase creado.
create or replace function public.add_stock(hid uuid, entry jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  pack_tolerance constant numeric := 0.5; -- 35b
  max_packs constant int := 50; -- 35b
  fid uuid;
  did uuid;
  qty numeric;
  loc public.storage_location;
  k public.stock_movement_kind;
  is_open boolean;
  week date;
  pack numeric; -- 35b
  packs int; -- 35b
  rest numeric; -- 35b
  amount numeric; -- 35b
  item uuid;
  first_item uuid; -- 35b
  uid uuid := (select auth.uid()); -- 35b
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  begin
    fid := nullif(entry->>'food_id', '')::uuid;
    did := nullif(entry->>'dish_id', '')::uuid;
    qty := round((entry->>'quantity')::numeric, 2);
    loc := (entry->>'location')::public.storage_location;
    k := (entry->>'kind')::public.stock_movement_kind;
    is_open := coalesce((entry->>'opened')::boolean, false);
    week := nullif(entry->>'list_week', '')::date;
    pack := round(nullif(entry->>'pack_grams', '')::numeric, 2); -- 35b
  exception when others then
    raise exception 'invalid_stock';
  end;

  if (fid is null) = (did is null) or qty is null or loc is null or k is null then
    raise exception 'invalid_stock';
  end if;
  if week is not null and (k <> 'purchase' or extract(isodow from week) <> 1) then
    raise exception 'invalid_stock';
  end if;
  -- Lo que viene de la lista llega cerrado: abrirlo es un paso posterior (y bloquea deshacer la compra).
  if week is not null and is_open then
    raise exception 'invalid_stock';
  end if;
  if pack is not null and (pack <= 0 or pack > 50000) then -- 35b
    raise exception 'invalid_stock';
  end if;

  if fid is not null then
    if k not in ('purchase', 'entry') or qty <= 0 or qty > 100000 then
      raise exception 'invalid_stock';
    end if;
    if not exists (select 1 from public.foods f where f.id = fid and f.household_id = hid) then
      raise exception 'not_found';
    end if;
  else
    if k <> 'cooked' or qty <> trunc(qty) or qty < 1 or qty > 100 or is_open or week is not null then
      raise exception 'invalid_stock';
    end if;
    if not exists (select 1 from public.dishes d where d.id = did and d.household_id = hid) then
      raise exception 'not_found';
    end if;
  end if;

  -- 35b: cerrado al congelador y con paquete conocido → un envase por paquete (el último con lo que sobre si se
  -- queda a menos de la holgura; si sobra más, un envase más con el resto).
  if fid is not null and loc = 'freezer' and not is_open then
    if not (entry ? 'pack_grams') then
      pack := (private.food_pack(hid, fid)->>'grams')::numeric;
    end if;
    if pack is not null and pack > 0 then
      packs := floor((qty + pack_tolerance) / pack);
      if packs >= 2 and packs <= max_packs then
        rest := round(qty - packs * pack, 2);
        for i in 1..packs loop
          amount := case when i = packs and rest <= pack_tolerance then round(qty - (packs - 1) * pack, 2) else pack end;
          insert into public.stock_items (household_id, food_id, location, list_week)
          values (hid, fid, loc, week)
          returning id into item;
          insert into public.stock_movements (household_id, item_id, kind, delta, to_location, user_id)
          values (hid, item, k, amount, loc, uid);
          first_item := coalesce(first_item, item);
        end loop;
        if rest > pack_tolerance then
          insert into public.stock_items (household_id, food_id, location, list_week)
          values (hid, fid, loc, week)
          returning id into item;
          insert into public.stock_movements (household_id, item_id, kind, delta, to_location, user_id)
          values (hid, item, k, rest, loc, uid);
        end if;
        return first_item;
      end if;
    end if;
  end if;

  insert into public.stock_items (household_id, food_id, dish_id, location, opened_on, list_week)
  values (hid, fid, did, loc, case when is_open then current_date end, week)
  returning id into item;

  insert into public.stock_movements (household_id, item_id, kind, delta, to_location, user_id)
  values (hid, item, k, qty, loc, uid);

  return item;
end;
$$;
revoke execute on function public.add_stock(uuid, jsonb) from public, anon;
grant execute on function public.add_stock(uuid, jsonb) to authenticated;

-- private.open_stock_item v2: la de 20261114130000_meal_confirmations.sql, con dos cambios: el paquete sale de
-- private.food_pack (también el envase del producto de Mercadona) y lo abierto va a foods.opened_location
-- (null = se queda donde está). Lo usan open_stock y consume_food.
create or replace function private.open_stock_item(hid uuid, r public.stock_items) returns uuid
language plpgsql set search_path = '' as $$
declare
  pack numeric;
  qty numeric;
  new_item uuid;
  dest public.storage_location; -- 35b
  uid uuid := (select auth.uid());
begin
  pack := (private.food_pack(hid, r.food_id)->>'grams')::numeric; -- 35b
  select coalesce(f.opened_location, r.location) into dest -- 35b
  from public.foods f where f.id = r.food_id and f.household_id = hid;
  dest := coalesce(dest, r.location);
  qty := private.stock_quantity(hid, r.id);
  if qty <= 0 then
    raise exception 'invalid_stock';
  end if;

  if pack is not null and qty > pack + 0.5 then
    insert into public.stock_items (household_id, food_id, location, opened_on, list_week)
    values (hid, r.food_id, dest, current_date, r.list_week) -- 35b: dest
    returning id into new_item;
    insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
    values (hid, r.id, 'open', -pack, uid), (hid, new_item, 'open', pack, uid);
    return new_item;
  end if;

  update public.stock_items s set opened_on = current_date, location = dest -- 35b: location
  where s.household_id = hid and s.id = r.id;
  insert into public.stock_movements (household_id, item_id, kind, delta, user_id)
  values (hid, r.id, 'open', 0, uid);
  if dest <> r.location then -- 35b
    insert into public.stock_movements (household_id, item_id, kind, delta, from_location, to_location, user_id)
    values (hid, r.id, 'move', 0, r.location, dest, uid);
  end if;
  return r.id;
end;
$$;
revoke execute on function private.open_stock_item(uuid, public.stock_items) from public, anon, authenticated;
```
Después, **`import_receipt` v3**: copiar íntegra la v2 de `20261115120000_mercadona.sql:203-317` (cabecera: «import_receipt v3: la v2 íntegra, más pack_grams = unit_grams de la línea: lo que entra al congelador se guarda por paquetes; una línea al peso (unit_grams null) no se parte») y cambiar **solo** el `jsonb_build_object` de `perform public.add_stock(...)`:
```sql
      perform public.add_stock(hid, jsonb_build_object(
        'food_id', food,
        'quantity', qty,
        'location', (select f.default_location from public.foods f where f.id = food and f.household_id = hid),
        'kind', 'purchase',
        'list_week', week,
        'pack_grams', grams -- 35b: null (al peso) = no partir
      ));
```
y al final `revoke execute on function public.import_receipt(uuid, jsonb) from public, anon; grant execute on function public.import_receipt(uuid, jsonb) to authenticated;`.

- **GOTCHA**: `for i in 1..packs` declara `i` solo. El total de los envases es siempre `qty` (lo comprueba un test). `consume_food` también abre con `open_stock_item`: un alimento pesado con `opened_location` que se gasta al confirmar acaba abierto en ese sitio (esperado). `open_stock` (público) no cambia.

pgTAP `supabase/tests/stock_packs.test.sql`:
| # | Test | Esperado |
|---|---|---|
| 1 | `add_stock` compra 1080 g al congelador, alimento con unidad de compra 360 g, `list_week` | 3 envases de 360 con esa `list_week`; devuelve el primero |
| 2 | 1000 g, paquete 360 | 2 × 360 + 280 (suma 1000) |
| 3 | 1079,8 g, paquete 360 | 3 envases (360, 360, 359,8) |
| 4 | Mismo alimento a la nevera | 1 envase |
| 5 | Abierto al congelador | 1 envase |
| 6 | `pack_grams: null` | 1 envase; `pack_grams: 500` con 1000 g → 2 |
| 7 | Solo 1 paquete (360 g) | 1 envase |
| 8 | `undo_purchase` de cada envase de 1 | Se borran los 3 |
| 9 | `import_receipt` con línea `unit_grams 360`, 1080 g, alimento de congelador | 3 envases |
| 10 | Línea con `unit_grams` null | 1 envase |
| 11 | `open_stock` de leche 7000 g en la despensa, producto brik 1 L (fila en `mercadona_products`), `opened_location 'fridge'` | Envase nuevo abierto de 1000 en la nevera; quedan 6000 cerrados en la despensa |
| 12 | `open_stock` de un brik suelto (1000 g) con `opened_location 'fridge'` | El mismo envase abierto en la nevera, con un `move` 0 |
| 13 | `opened_location` null | Se queda donde estaba |
| 14 | `add_stock` `pack_grams` 0 | `invalid_stock` |

- **VALIDATE**: `npm run db:reset && npm run db:test` (todas: `receipts_rls`, `stock_rls`, `meal_confirmations` incluidas) y `npm run db:types`.

### Task B2: Helpers puros (Codex)
`src/lib/stockDefaults.ts`:
```ts
// A dónde va un envase al abrirse, para un alimento nuevo: la nevera si es leche o bebida vegetal, nata, tomate frito
// o una salsa en brik o bote y no se guarda ya en la nevera; si no, null (se queda donde está).
export function proposeOpenedLocation(input: StockDefaultsInput): StorageLocation | null
```
Regla: `household` → null; `location === 'fridge'` → null; nombre normalizado (`normalizeSearch`) que **empieza** por `leche`, `bebida`, `nata`, `tomate frito`, `salsa`, `mayonesa`, `ketchup`, `mostaza`, `alioli`, `pesto`, `gazpacho`, `salmorejo` (palabra entera: seguido de fin o espacio) → `'fridge'`; si no, null. Empezar por la palabra evita «Pan de leche», «Yogur natural» y «Chocolate con leche».
| Test | Input | Expected |
|---|---|---|
| leche | «Leche Puleva Omega 3», pantry | fridge |
| bebida | «Bebida de avena», pantry | fridge |
| nata | «Nata para cocinar», pantry | fridge |
| tomate | «Tomate frito», pantry | fridge |
| salsa | «Salsa de soja», pantry | fridge |
| ya en nevera | «Leche fresca», fridge | null |
| pan de leche | «Pan de leche», pantry | null |
| natural | «Yogur natural», pantry | null |
| casa | household | null |

`src/lib/stockPacks.ts`:
```ts
import type { Pack } from '@/lib/foodPack'
// Fila de un envase de un alimento por envase: «6 briks», «1 brik», «¼ brik» si no es entero (pluralizeUnit con
// redondeo a ¼ y «~» si no es exacto, como groupQuantityText). null si el alimento no es by_pack o no hay paquete.
export function packCountText(item: StockItem, food: Food | undefined): string | null
// «3 paquetes = 1080 g» al dar de alta (count > 0; si no, null).
export function packEntryText(count: number, pack: Pack): string | null
```
| Test | Input | Expected |
|---|---|---|
| leche cerrada | 6000, brik 1000, by_pack | «6 briks» |
| un brik | 1000 | «1 brik» |
| medio | 500 | «½ brik» |
| pesado | weighed | null |
| alta | 3, paquete 360 | «3 paquetes = 1080 g» |
| alta 0 | 0 | null |

### Task B3: «Abierto, va a» en la ficha (Sonnet)
- `src/lib/foods.ts`: `Food.openedLocation: StorageLocation | null`; `FoodRow.opened_location`; `FOOD_COLUMNS` añade `opened_location`; `FoodDraft.openedLocation: StorageLocation | ''` (`''` = se queda donde está) y `openedLocationTouched?: boolean`; payload `opened_location: draft.openedLocation` (`''` → null en SQL); `withStockProposal` añade `proposeOpenedLocation` mientras no se toque (igual que `openDaysTouched`). Fixtures: `openedLocation: null`.
- `FoodMoreSettings.tsx` («En casa», después de «Abierto dura»; oculto con `presence`): `SelectField` «Abierto, va a» con opciones `''` «Se queda donde está», `fridge` «Nevera», `pantry` «Despensa», `freezer` «Congelador»; hint «Al marcar un envase abierto, pasa a ese sitio.»; `onChange` → `{ openedLocation, openedLocationTouched: true }`. Si `SelectField` no admite `''` como valor, mira su tipo y usa la constante `NO_PORTION_UNIT` como modelo.
- `foodSettingsSummary.ts`: «abierto va a la nevera» (con `LOCATION_LABEL` en minúscula) si hay valor.
- Tests: propuesta al crear «Leche» en despensa → «Nevera»; tocarlo para que no cambie al renombrar; guardar manda `opened_location`.

### Task B4: Alta por paquetes y «Añadir al stock» siempre (Sonnet)
- `src/routes/paths.ts`: `export const newStockPath = (foodId?: string) => \`${ROUTES.newStock}${foodId ? \`?alimento=${foodId}\` : ''}\`` (+ test).
- `AddStockPage.tsx`:
  - Lee `?alimento=` (`useSearchParams`) y, cuando `data` carga y el alimento existe (y no es de la casa ni básico), lo elige como `chooseFood` (una vez; ref para no repetir).
  - Unidad: si `foodPack(food)` existe y no es ya una unidad del alimento (mismo nombre sin distinguir mayúsculas), añade la opción `PACK = '__pack__'` con la etiqueta del paquete; la unidad por defecto es el paquete si existe (`stockMode !== 'presence'`), si no `defaultUnitOf`. `gramsOf` usa `pack.grams` con `PACK`.
  - Debajo del campo, con unidad paquete (propia o del producto) y cantidad válida: `packEntryText(typed, pack)` en `text-label text-muted-foreground tabular-nums` («3 paquetes = 1080 g»).
  - El sitio sigue a elegir (`Segmented`), por defecto el del alimento.
- `StockFoodPage.tsx`: el enlace «Añadir al stock» sale **siempre** que el alimento no sea `presence` (también con stock), a `newStockPath(food.id)`, debajo de «Envases» (con stock) o donde está hoy (sin stock). Filas de envase: `quantity={packCountText(item, food) ?? stockQuantityText(item, food)}`.
- Tests: `AddStockPage` con `?alimento=` preselecciona y pone «Paquete»; 3 paquetes → `addStock` con 1080 g y el texto «3 paquetes = 1080 g»; `StockFoodPage` con stock ofrece «Añadir al stock» y la fila dice «6 briks».

### Task B5: Comprobar compra y ticket (Sonnet, sin código salvo que falle)
- Marcar comprada una fila de gambas (congelador, paquete 360) crea 3 envases y desmarcar los deshace (`unbuy` ya recorre `purchases`): test de `ShoppingPage.test.tsx` solo si hay mock de `addStock` que cuente llamadas (el reparto es del servidor; basta el pgTAP). E2E `shopping.spec.ts` y `receipt.spec.ts` en verde.

### Task B6: Revisión de lo de Codex e integración (Sonnet)
`git diff` de B2, `npm test`, y que `stockPacks`/`foodPack` no dupliquen lógica de `stockView`.

### Validación de la parte B
`npm run typecheck && npm run lint && npm test && npm run test:coverage && npm run build`, `npm run db:test`. E2E: `npx playwright test e2e/stock.spec.ts e2e/shopping.spec.ts e2e/receipt.spec.ts`. Preview a 390 px claro y oscuro de la ficha de un alimento por envase (leche con briks en dos sitios), de «Añadir al stock» con paquetes y de «Más ajustes». `/impeccable critique` de la ficha del alimento: P0 y P1.

### Cierre de la parte B (cierra la fase): ver «Cerrar la fase».

---

# PARTE C — Todo lo «a ojo» al confirmar (migración `meal_by_eye`)

Rama `feat/fase35b-c-a-ojo`, cortada de `master` **después de fusionar A** (no depende de B; no comparte ficheros con B salvo `src/types/database.ts`, que se regenera: quien fusione segundo rebasa y vuelve a pasar `db:types`). Migración con fecha `20261212140000` (posterior a la de B aunque se fusione antes: las dos son independientes).

**Origen** (04-12-2026): el desayuno «Tostada integral con aguacate y jamón serrano» (pan integral 2 y jamón 20 g «A ojo, por envase»; aguacate ¼ «hay / no hay») al confirmar solo enseña el aguacate. `finishableFoods` (`src/lib/mealByEye.ts`) solo recoge `stockMode === 'presence'` y `ConfirmMealForm` filtra además por `isPresent`; lo que va por envase no resta al confirmar (no está en «Sale del stock») y no sale en ningún sitio. Usuario 1 quiere verlos todos y poder cambiar sus cantidades.

## Files to Change (Parte C)
| File | Action | Why |
|---|---|---|
| `supabase/migrations/20261212140000_meal_by_eye.sql` | CREATE | `private.confirm_meal_core` y `private.restore_finished` que entienden «Se acabó» de un alimento por envase |
| `supabase/tests/meal_by_eye.test.sql` | CREATE | pgTAP |
| `src/lib/mealByEye.ts` (+test) | UPDATE | `byEyeRows`: presencia y por envase, con cantidad planificada por persona |
| `src/lib/mealDetail.ts` (+test) | UPDATE | `detail.byEye` (cantidades cambiadas) con valor por defecto para detalles viejos |
| `src/pages/today/ByEyeList.tsx` (+test) | UPDATE | Filas con cantidad por persona y «Se acabó» |
| `src/pages/today/ConfirmMealForm.tsx` (+tests) | UPDATE | Usa las filas nuevas, ajusta macros de cada persona y guarda el detalle |

### Task C1: Migración `meal_by_eye` (Sonnet)
- Copiar **íntegras** las últimas versiones de `private.confirm_meal_core` y `private.restore_finished` (están en `supabase/migrations/20261210130000_meal_edit.sql`; comprobar con `grep -l` que ninguna migración posterior las redefine, incluida la de la parte A) y cambiar solo lo marcado `-- 35b C`.
- `finished` sigue siendo `[food_id]`. Por cada alimento:
  - `stock_mode = 'presence'`: como hoy (pasa a «no hay» y guarda el estado anterior).
  - `stock_mode = 'by_pack'`: vacía **un** envase de ese alimento en la casa: el abierto más antiguo (`opened_on` no nulo, por `opened_on, created_at`); si no hay abierto, el más antiguo con cantidad > 0. Lo pone a 0 con el mismo tipo de movimiento que usa «Se acabó» en Stock (`set_stock_quantity` → mirar qué `kind` escribe y reutilizarlo). En `meal_logs.finished` guarda `{food_id, item_id, quantity}` (la cantidad que tenía) para deshacer. Sin envase con cantidad: no hace nada (no es error).
  - `weighed`: se ignora (eso sale por «Sale del stock»).
- `restore_finished`: para las entradas con `item_id` devuelve la `quantity` al envase con un movimiento inverso; las de presencia, como hoy. Así `undo_meal_confirmation` y `replace_meal_confirmation` (que la llaman) deshacen también el envase.
- pgTAP (`meal_by_eye.test.sql`): confirmar con un por envase en `finished` deja su envase abierto a 0 y otro cerrado intacto; sin abierto vacía el más antiguo; deshacer lo devuelve; `replace` con y sin él; presencia sigue igual; envase de otra casa no se toca.

### Task C2: Lógica pura (Codex)
- `byEyeRows(view, meal, eaters): ByEyeRow[]` en `mealByEye.ts`, sustituye a `finishableFoods` (actualizar sus usos): alimentos de las líneas fijas y de los principales de esa comida con `stockMode` `presence` **o** `by_pack`, sin básicos (`isStaple`) ni los que ya están en «Sale del stock». Cada fila: `{ foodId, name, stockMode, canFinish, people: [{ userId, grams, unit }] }`, con los gramos planificados de cada persona (misma regla que `byEyeOfMeal`: `basis === 'batch'` se reparte entre comensales) y su unidad de ración si la tiene (para enseñar «2 rebanadas», «¼ aguacate»). `canFinish`: presencia → `isPresent`; por envase → hay stock de ese alimento (`view.stock`).
- `adjustMacros(macros, food, plannedGrams, grams)`: suma `macrosOfGrams(food, grams − plannedGrams)` (puede restar); nunca por debajo de 0.
- `mealDetail.ts`: campo `byEye: { foodId: string; userId: string; grams: number }[]` (solo lo cambiado); `parseMealDetail` de un detalle viejo da `[]`; round trip.
- Tests con tablas: desayuno pan (por envase) + aguacate (presencia) + jamón (por envase) para dos → 3 filas con 2 personas; aguacate «no hay» → fila con `canFinish = false`; básico fuera; mismo alimento en «Sale del stock» fuera; tanda repartida; `adjustMacros` con más, menos y 0.

### Task C3: `ByEyeList` (Sonnet)
- Título «A ojo»; la línea de ayuda dice que **no resta del stock** y que se puede cambiar cuánto se comió.
- Una fila por alimento: nombre y, a la derecha, «Se acabó» / «Deshacer» solo si `canFinish` (o ya marcado). Debajo, la cantidad de cada persona con el mismo campo −/+ que «Sale del stock» (pasos de ¼ en unidades caseras con `stepQuarter`/`parseAmount`/`formatQuarter` de `src/lib/fractions.ts`; en gramos, el paso que use ese campo). Con una sola persona, sin su nombre; con dos, el nombre corto delante. `tabular-nums`, zonas táctiles ≥ 44 px, tokens de `DESIGN.md`.
- Tests: filas, «Se acabó» oculto si no se puede, cambiar cantidad llama al callback con gramos, accesibilidad (`aria-label` con nombre del alimento y persona).

### Task C4: `ConfirmMealForm` (Sonnet)
- Estado `byEyeGrams: Record<foodId:userId, grams>` (inicial: el plan; al editar una confirmada, lo de `detail.byEye`).
- Las macros que se mandan de cada persona = las de ahora ajustadas con `adjustMacros` por cada cantidad cambiada. Se guardan en `detail.byEye` (solo lo cambiado). El stock no cambia.
- `finished` manda también los por envase marcados.
- La comida que se apunta sola (`meal_defaults`, fase 32) no cambia: lleva las cantidades del plan.
- Tests: cambiar el pan de 2 a 3 rebanadas sube las kcal de esa persona y queda en el detalle; editar la confirmada lo recupera; «Se acabó» del jamón va en `finished`.

### Task C6: Básicos con calorías en «+ Añadir» y «Otra cosa» (Sonnet; 04-12-2026)
- **Caso**: Ana echó aceite a la tostada del desayuno (opción sin aceite) y ni «+ Añadir» (32G) ni «Otra cosa» ofrecen «Aceite de oliva virgen extra». Causa: `swapOptions` (`src/lib/mealSwapOptions.ts`) reutiliza `otherOptions` (`src/lib/mealOther.ts`), que solo ofrece alimentos con stock, «hay / no hay» no básicos (`!food.isStaple`) y platos; el aceite es básico (`is_pantry_staple`) y no tiene stock.
- **Cambio**: `otherOptions` también ofrece los **básicos con calorías que importan**: `isStaple && kcal100g >= STAPLE_KCAL_MIN` con `STAPLE_KCAL_MIN = 400` (constante exportada, con comentario): en producción solo pasa el aceite (899); especias (250–375 kcal/100 g, se usan en gramos sueltos), ajo, vinagre, café y sal quedan fuera.
- **Cantidad por defecto**: 1 cucharada (10 g) si el alimento tiene una unidad de ración «cucharada» (buscar por nombre en sus unidades); si no, 5 g. Editable como cualquier línea añadida.
- **Nunca toca el stock**: la línea del básico no va en las salidas (`lines` de `confirm_meal`) aunque el alimento tuviera envases; sí suma a las kcal y macros de la persona y queda en `detail.added` (32G).
- **Comprobar sin migración**: test de `confirmationConsumption`/el armado de la confirmación que demuestre que un básico añadido no genera línea de stock y sí cambia los macros; si `confirm_meal` necesitara algo, añadirlo a la migración `meal_by_eye` (no otra migración).
- Tests: `otherOptions` con aceite (sale), sal y comino (no salen); cantidad por defecto con y sin «cucharada»; macros sin línea de stock.

### Task C5: Revisión de lo de Codex e integración (Sonnet)
`git diff` de C2, tests, y que no quede ningún uso de `finishableFoods`.

### Validación de la parte C
`npm run typecheck && npm run lint && npm test && npm run test:coverage && npm run build`, `npm run db:test`. E2E: `npx playwright test e2e/consumption.spec.ts`. Preview a 390 px claro y oscuro de confirmar un desayuno solo «a ojo» (pan por envase + aguacate + jamón) para dos. `/impeccable critique` de la tarjeta: P0 y P1. Notas técnicas en `.claude/rules/consumo-y-plan.md` («A ojo» al confirmar, `detail.byEye`, «Se acabó» por envase en `finished`).

### Despliegue de la parte C (principal)
`apply_migration` con el nombre **`meal_by_eye`**; `list_migrations`; sin Edge Functions; fusionar.

---

## NOT Building
- Partir lo **ya guardado** en el congelador y rellenar `opened_location` de los alimentos existentes (script de la principal en producción).
- `import_diet` no guarda `thaw_needed` ni `opened_location`: los importados quedan con `true` / null (se pueden cambiar en la ficha; la principal clasifica lo guardado).
- Partir al **mover** al congelador («Dónde guardar» o «Mover a» con `move_stock`): solo se parte al entrar (`add_stock`). Ver dudas.
- Agrupar en «Dónde guardar» los envases de una misma compra partida en paquetes (saldrán varias líneas iguales).
- Cantidades de descongelar para **platos preparados** (siguen en raciones y moviendo el envase entero).
- Los gramos de la fase 39 («Falta para mañana»: periféricos, «hay / no hay»): `food_grams` solo lleva los alimentos de `food_ids`.

## Testing Strategy (resumen; el detalle está en cada tarea)
### Edge Cases Checklist
- [ ] `meal_needs` sin `food_grams` (subida antigua): aviso sin cantidad y botón como hoy
- [ ] Menos en el congelador de lo que hace falta: «solo hay …» y se mueve todo
- [ ] Varios envases: el de menos sobrante; ninguno cubre: varios y parte el último
- [ ] Cantidad a 0,5 g del total del envase: se mueve entero (mismo id)
- [ ] Envase comprado partido: `undo_purchase` de las dos mitades
- [ ] Alimento de otra casa / `hid` ajeno: `not_found` / `not_member`
- [ ] `thaw_needed = false`: ni «Pendientes» ni notificación
- [ ] Paquete de Mercadona en `ud` o sin tamaño: sin paquetes (gramos)
- [ ] Compra al congelador de 1 solo paquete o al peso: un envase
- [ ] Abrir con `opened_location` igual a donde está: sin `move`

## Validation Commands
```bash
npm run typecheck && npm run lint && npm test && npm run test:coverage && npm run build
npm run db:reset && npm run db:test && npm run db:types
npx playwright test e2e/stock.spec.ts e2e/pending.spec.ts e2e/notifications.spec.ts   # A
npx playwright test e2e/stock.spec.ts e2e/shopping.spec.ts e2e/receipt.spec.ts        # B
```
EXPECT: todo en verde; cobertura ≥ 80 %.

## Acceptance Criteria
- [ ] Con el pan integral solo en el congelador y marcado «Se usa sin descongelar», la víspera de un desayuno con pan no hay aviso ni notificación.
- [ ] Con 3 paquetes de gambas de 360 g y 300 g para mañana, el aviso dice «1 paquete (360 g) · hacen falta 300 g» y «Pasar a la nevera» deja 360 g en la nevera y 720 g en el congelador.
- [ ] La notificación dice «gambas peladas (1 paquete + 90 g, almuerzo)» con 450 g necesarios.
- [ ] «Mover una parte» en la ficha del envase mueve solo lo elegido, entre cualquier sitio.
- [ ] Comprar 3 paquetes al congelador crea 3 envases; desmarcar los quita.
- [ ] Con 7 briks en la despensa, abrir uno lo deja en la nevera: «Despensa 6 briks», «Nevera [Abierto hoy] 1 brik».
- [ ] La ficha del alimento ofrece siempre «Añadir al stock», y el alta en paquetes dice «3 paquetes = 1080 g».
- [ ] «+ Añadir» y «Otra cosa» ofrecen el aceite (1 cucharada, 10 g), que suma kcal y no toca el stock; la sal y las especias no salen.
- [ ] Al confirmar la tostada con aguacate y jamón se ven los tres ingredientes; pasar el pan de 2 a 3 rebanadas sube las kcal de esa persona sin tocar el stock; «Se acabó» del jamón vacía su envase abierto y deshacer lo devuelve.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Copiar mal `save_food`/`sync_meal_needs`/`claim_due_notifications`/`import_receipt`/`open_stock_item` | M | H | Copiar la última íntegra, `diff` contra ella (solo cambian las líneas `-- 35b`), pgTAP de todas las suites |
| `syncMealNeeds` más pesado (perfiles, medidas, actividad y `buildDayView` de 8 días cada sincronización) | M | L | Si falla, sube sin gramos; medirlo en la preview (red) |
| Desplegar el cliente A sin la migración | M | H | Orden de despliegue: migración → `send-notifications` → fusionar |
| `private.food_pack` y `foodPack` se desalinean | L | M | Comentario cruzado en los dos y tests con los mismos casos |
| Abrir separa ahora un paquete también con producto de Mercadona: cambia `consume_food` para alimentos pesados con producto vinculado | M | M | pgTAP de `meal_confirmations` en verde; nota en la regla |
| «Dónde guardar» enseña varias líneas iguales tras una compra partida | M | L | Fuera de alcance; ver en la preview y decidir si merece una fase |
| Base local compartida | M | M | No lanzar `db:reset`/E2E a la vez; pila aparte en 573xx |

---

## Cerrar la fase
Al terminar la **última** de las partes B y C en fusionarse (en su PR):
- **PRD** (`.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`): fila 35b a `complete` con el enlace a este plan **movido** a `.claude/PRPs/plans/completed/fase35b-descongelar-lo-justo.plan.md` (`git mv`), y el informe si se escribe.
- **`.claude/rules/stock-y-compra.md`**: viñeta «Envases por sitio, parte B (fase 35b, migración `stock_packs`)»: `add_stock` v2 (un envase por paquete al congelador, `pack_grams` ausente/null/número, ≥ 2 paquetes, resto en uno más), `import_receipt` v3 (`pack_grams` = `unit_grams`), `open_stock_item` v2 (paquete de `food_pack`, va a `opened_location`, `move` 0 si cambia de sitio), `proposeOpenedLocation`, `packCountText`, `newStockPath`; despliegue.
- **`.claude/rules/notificaciones.md`**: si la parte A no la dejó completa, la regla de descongelar con `thaw_needed` y cantidades.

## Despliegue (lo hace la sesión principal)
**Parte A**, en este orden:
1. `apply_migration` en producción (proyecto `uweuyuntaatindibplzs`) con el nombre **`thaw_stock_part`** (sin fecha) y el SQL del fichero; comprobar con `list_migrations`.
2. `npx supabase functions deploy send-notifications` (lee el nuevo `_shared/notifications.ts`; tolera items sin `grams`).
3. Fusionar la PR (Vercel publica el cliente, que pide `thaw_needed` y `food_grams`).
4. Tras fusionar: marcar el pan integral `thaw_needed = false`; partir lo ya guardado en el congelador (script de la principal).

**Parte B**:
1. `apply_migration` con el nombre **`stock_packs`**; `list_migrations`.
2. Sin Edge Functions.
3. Fusionar la PR (el cliente pide `opened_location`, que ya existe desde A, y usa `add_stock`/`open_stock` nuevos).
4. Tras fusionar: `opened_location` de los alimentos ya guardados (script de la principal).

## Notes
- Unidad de envase: el nombre sale de la unidad de compra propia (siempre con mayúscula por el trigger `capitalize_unit_name`: «Paquete», «Brik») o de `purchaseUnitName(producto)` («Brik», «Paquete», «Bandeja»; sin `packaging`, «envase» o «pack»). `pluralizeUnit` lo pone en minúscula y en plural («2 paquetes», «7 briks»). En SQL `food_pack` devuelve el de Mercadona en minúscula.
- La fase 39 reutiliza `meal_needs.food_grams` y `private.food_pack`, y vuelve a redefinir `claim_due_notifications` partiendo de la de este plan.
