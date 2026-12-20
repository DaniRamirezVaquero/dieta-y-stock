# Fase 18 · Revisar la despensa (N2)

## Context

Hoy, para corregir el stock real hay que entrar en la ficha de cada envase (`StockItemPage`), y lo que se gasta fuera de una comida confirmada solo puede apuntarse como `adjust` o `discard` («tirado»). La fase 18 del PRD (`.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`, líneas 350‑354) pide una sola pantalla de lista en «Stock» con −/+ y «Se acabó» por envase, cuyas salidas se guarden como `consume` («consumido»). Señal de éxito: revisar toda la despensa sin abrir ninguna ficha, con las salidas apuntadas como consumido. Rama: `feat/revisar-despensa` (ya creada y vacía).

Decisiones del usuario 1 (22-11-2026):
- **Borrador + Guardar**: los −/+ y «Se acabó» cambian un borrador local. Una barra fija abajo, «Guardar N cambios», lo aplica todo, y antes de guardar se puede deshacer.
- **Paso de −/+**: una unidad si el alimento tiene unidad de ración o de compra (`displayUnit`). Si no la tiene, su `purchaseStepG` y, si tampoco, 50 g. En un plato preparado, 1 ración.

## Hallazgo importante (seguridad del libro)

`undo_meal_confirmation` (`supabase/migrations/20261114130000_meal_confirmations.sql:407-420`) se niega a deshacer (`confirmation_changed`) si después de la confirmación hubo un `adjust` o un `discard` en sus envases, porque al borrar los `consume` de la comida el envase «reviviría». Un `consume` **manual** (con `plan_date` null) causa el mismo problema y hoy no se comprueba. Hay que añadirlo en la misma migración, con un test de regresión.

## Parte única: implementación

### 1. Migración `supabase/migrations/20261125120000_stock_consume.sql`
- `create or replace function public.set_stock_quantity(...)`, con el mismo cuerpo que en `20261111130000_stock.sql:264-302` y estos cambios:
  - `reason not in ('adjust', 'discard', 'consume')`.
  - `if reason in ('discard', 'consume') and diff > 0 then raise exception 'invalid_stock'`: solo baja, como exige el CHECK `delta < 0`.
  - El comentario de cabecera dice que `consume` es el gasto manual de «Revisar la despensa».
- `create or replace function public.undo_meal_confirmation(...)`: copia íntegra de `20261114130000_meal_confirmations.sql:375-426`, cambiando la condición de la línea 409 por
  `and (m.kind in ('adjust', 'discard') or (m.kind = 'consume' and m.plan_date is null))`.
- Los `grant`/`revoke` se mantienen solos porque la firma no cambia. Hay que repetirlos igualmente por claridad, como hacen las migraciones previas que redefinen funciones.
- No cambian los tipos: el enum ya tiene `consume`, y `npm run db:types` no debería producir diff (comprobarlo).

### 2. Cliente `src/lib/stock.ts`
- `export type StockReason = 'adjust' | 'discard' | 'consume'`. `setStockQuantity` no cambia.

### 3. Lógica pura nueva `src/lib/stockReview.ts` (+ `stockReview.test.ts`)
```ts
export const REVIEW_FALLBACK_STEP_G = 50
export type ReviewFilter = StorageLocation | 'all'
// Paso de −/+: 1 ración (plato), unidad de displayUnit, purchaseStepG o 50 g.
// null = la fila no tiene −/+, solo «Se acabó» (alimento que ya no existe; en la fase 24, los «a ojo» sin envase).
export function reviewStep(item: StockItem, food: Food | undefined): number | null
// Siguiente múltiplo del paso por debajo o por encima (2,5 latas → 2 o 3), con tope en 0 y en 100000 g / 100 raciones.
export function stepQuantity(current: number, step: number, direction: -1 | 1, isDish: boolean): number
export type ReviewChange = { itemId: string; quantity: number; reason: 'consume' | 'adjust' }
// Borrador (itemId → cantidad nueva) → cambios: bajar = consume, subir = adjust; los iguales no se incluyen.
export function reviewChanges(items: StockItem[], draft: ReadonlyMap<string, number>): ReviewChange[]
// Orden «lo más probable de estar mal»: abiertos (los de más días abiertos primero), platos (los más antiguos
// primero) y cerrados (por nombre). Con 'all' entran los tres sitios.
export function reviewSections(items: StockItem[], filter: ReviewFilter, nameOf: (i: StockItem) => string): StockSections
```
- Reutiliza `displayUnit`, `StockSections` y el `COLLATOR` (o un collator propio) de `src/lib/stockView.ts`, y redondea a 2 decimales como `StockItemPage` (`GRAM_DECIMALS`).
- **Preparado para la 24**: la fila trabaja con `reviewStep` y puede ser `null`. Nada da por hecho que todo tiene gramos.

### 4. Pantalla `src/pages/stock/ReviewStockPage.tsx` (+ `ReviewRow.tsx`, `ReviewStockPage.test.tsx`)
- Ruta `/stock/revisar`: `ROUTES.reviewStock` en `src/routes/paths.ts` y la entrada `{ path: 'stock/revisar', element: <ReviewStockPage /> }` en `src/routes/router.tsx`, **antes** de `stock/:itemId` (React Router ya prioriza lo estático, pero así queda claro).
- Datos: `useStockData(householdId)` y `stockItemName`, sin consultas nuevas.
- Diseño (`DESIGN.md`):
  - Cabecera: `BackLink` a «Stock» y `PageHeader` con el título «Revisar la despensa» y el subtítulo «Corrige lo que queda; se apunta como consumido.».
  - Filtro: `Segmented` con Todo / Despensa / Nevera / Congelador en el parámetro `sitio` (por defecto `all`), solo con `aria-label`.
  - Secciones con `text-section`: «Envases abiertos», «Platos preparados» y «Cerrados».
- `ReviewRow` (recipiente `rounded-card bg-card shadow-recipiente`, `dark:ring-1 dark:ring-border`, relleno 11‑12 px, alto ≥ 48 px). Para el aviso de «abierto» y la ubicación usa `Badge` (la ubicación solo con el filtro «Todo»).
  - Izquierda: nombre (`text-body font-[650]`) y los badges, igual que `StockRow`.
  - Derecha: la cantidad en `text-quantity tabular-nums`, calculada con `stockQuantityText({ ...item, quantity: draft }, food)`. Si ha cambiado, debajo va «antes X» en `text-muted-foreground`.
  - Debajo: dos botones de icono de 44×44 (`Minus`/`Plus` de Lucide, trazo 1,9, `variant="outline"`, `aria-label="Quitar 1 lata de Atún"` / `"Añadir…"`, deshabilitado en el tope), separados 8 px, y el botón ghost «Se acabó» (`PackageX`).
  - Con el borrador a 0, el nombre va tachado y en `text-muted-foreground`, la cantidad pasa a «Se acabó» y el botón cambia a «Deshacer» (devuelve la cantidad original).
- Barra fija de guardado: `sticky` abajo, por encima de la barra de navegación (hay que respetar su margen y `env(safe-area-inset-bottom)`). Es `bg-card` con `shadow-flotante` y `rounded-card` y solo aparece si hay cambios. Lleva un botón primario «Guardar N cambios» (el único primario de la pantalla) y uno ghost «Descartar».
- Guardado: recorre `reviewChanges` en serie con `setStockQuantity(hid, id, q, reason)` y después hace `await reload()`.
  - Lo que se guarda sale del borrador; lo que falla se queda en él.
  - Mensajes: `role="status"` «Guardado.» si todo va bien; `role="alert"` «No se han podido guardar N cambios. Vuelve a intentarlo.» si algo falla.
  - Mientras guarda, los botones quedan deshabilitados («Guardando…»).
  - Un envase que ya no está tras recargar sale del borrador.
- Vacío: la misma tarjeta que `StockPage` («No hay nada…» con «Añadir»).
- Entrada desde `StockPage.tsx`: un tercer botón de icono en la cabecera (`ClipboardCheck`, `aria-label="Revisar la despensa"`) que enlaza a `ROUTES.reviewStock`, conservando `?sitio=` si lo hay.

### 5. Tests
- `src/lib/stockReview.test.ts`:
  - pasos: plato, unidad, `purchaseStepG`, 50 g y alimento inexistente → null;
  - `stepQuantity`: encaja en el múltiplo (2,5 → 2 / 3), tope en 0 y en el máximo, raciones enteras;
  - `reviewChanges`: consume, adjust e iguales excluidos;
  - `reviewSections`: orden y filtro `all`.
- `src/lib/stock.test.ts`: `setStockQuantity(..., 'consume')` pasa `reason: 'consume'`.
- `src/pages/stock/ReviewStockPage.test.tsx` (mock de `@/lib/stock` como en `StockItemPage.test.tsx`):
  - −/+ cambian el texto y muestran «antes»; aparece la barra;
  - «Se acabó» + «Deshacer»;
  - «Guardar» llama a `consume`/`adjust` con la cantidad correcta;
  - un fallo deja el cambio en el borrador y muestra la alerta;
  - «Descartar»; el filtro; el envase sin alimento solo tiene «Se acabó».
- `src/pages/stock/StockPage.test.tsx`: existe el enlace «Revisar la despensa».
- pgTAP `supabase/tests/stock_rls.test.sql` (subir `plan(n)`):
  - `consume` baja y el movimiento queda `kind = 'consume'` con `plan_date` null;
  - `consume` a más cantidad → `invalid_stock`;
  - `consume` sobre un envase vacío → no hace nada o `invalid_stock`, como `discard`;
  - otra casa → `not_member`.
- pgTAP `supabase/tests/meal_confirmations.test.sql` (**regresión**, falla antes de la migración): confirmar una comida, `set_stock_quantity(..., 'consume')` sobre uno de sus envases, y `undo_meal_confirmation` → `confirmation_changed`.
- E2E `e2e/stock.spec.ts`, test nuevo «revisar la despensa»: desde Stock, abrir Revisar, − en un envase, «Se acabó» en otro, Guardar y comprobar las cantidades en «Stock». Usar los helpers existentes. Viewport móvil.

### 6. Cerrar la fase (en el mismo cambio)
- Copiar este plan a `.claude/PRPs/plans/completed/revisar-despensa.plan.md`. En el PRD, marcar la fase 18 como `complete` (fila de la tabla, línea 237, y apartado de la línea 350) con un enlace al plan. Revisar si resuelve alguna Open Question.
- `.claude/rules/stock-y-compra.md`, viñeta «Revisar la despensa (18)»:
  - `consume` manual en `set_stock_quantity` (`plan_date` null), que `undo_meal_confirmation` también bloquea;
  - borrador + guardado en serie;
  - `reviewStep` puede ser `null` para la 24;
  - ruta `/stock/revisar`.
- Despliegue: `apply_migration` de `stock_consume` en producción **antes** de fusionar (el cliente nuevo manda `reason: 'consume'`, y la RPC vieja devolvería `invalid_stock`); comprobarlo con `list_migrations`. No hay Edge Functions.

## Ficheros que se tocan
Nuevos: `supabase/migrations/20261125120000_stock_consume.sql`, `src/lib/stockReview.ts`(+test), `src/pages/stock/ReviewStockPage.tsx`(+test), `src/pages/stock/ReviewRow.tsx`.
Cambian: `src/lib/stock.ts`(+test), `src/pages/stock/StockPage.tsx`(+test), `src/routes/paths.ts`, `src/routes/router.tsx`, `supabase/tests/stock_rls.test.sql`, `supabase/tests/meal_confirmations.test.sql`, `e2e/stock.spec.ts`, PRD, `.claude/rules/stock-y-compra.md`.
Compartidos con la fase 19 (en paralelo): `router.tsx`, `paths.ts` y el timestamp de la migración. Si la 19 también usa `20261125…`, la 19 sube al siguiente.

## Verificación
1. `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:coverage` (≥ 80 %) y `npm run build`.
2. `npm run db:reset` y `npm run db:test`. El test de regresión de `undo_meal_confirmation` tiene que fallar antes de aplicar la migración.
3. `npm run db:types`, que no debe dar diff.
4. `npx playwright test e2e/stock.spec.ts`.
5. Preview a 390 px en claro y oscuro con `dani@demo.test`: revisar la nevera, guardar, ver las cantidades nuevas en «Stock» y comprobar en la base que los movimientos son `consume`.
6. `/code-review high` y `/impeccable critique` de `/stock/revisar`.
