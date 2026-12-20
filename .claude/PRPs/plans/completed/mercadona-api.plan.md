# Plan: API de Mercadona (fase 11)

## Summary
La app guarda una copia del surtido de comida de Mercadona. Una Edge Function la mantiene al día con pg_cron recorriendo las categorías de la API no oficial `tienda.mercadona.es/api`. Con esa copia, la app:
- busca productos, con su miniatura, en la revisión del ticket: al elegir un producto, los gramos por unidad salen solos de su formato;
- vincula cada alimento del catálogo a un producto, y así fija su formato de compra y trae sus macros de Open Food Facts por EAN;
- en la lista de la compra, sección Mercadona, enseña el producto vinculado con su foto y su formato.

## User Story
Como usuario 1, que compra en Mercadona cada lunes,
quiero que la app conozca los productos de Mercadona con su foto y su formato,
para no tener que teclear gramos ni macros, y para saber qué producto coger en la tienda.

## Problem → Solution
**Hoy:**
- Cada línea nueva del ticket pide «g por unidad» a mano. Para «PECHUGA 2 UND» hay que adivinar 450.
- El formato de compra y los macros de cada alimento se escriben a mano.
- La lista solo dice «Pechuga de pollo · 1 kg».

**Después:**
- La línea propone productos de Mercadona con su foto («Filetes pechuga de pollo · bandeja ≈520 g»). Al elegir uno se rellenan los gramos y, si ya hay un alimento vinculado, también el alimento.
- La ficha del alimento se vincula a un producto con un toque. Desde ahí se aplica su formato como formato de compra y se traen los macros de Open Food Facts.
- La lista enseña el producto que hay que coger.

## Metadata
- **Complexity**: Large (≈30 archivos, migración, 2 Edge Functions y UI en 3 pantallas)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 11 — API de Mercadona (post-MVP)
- **Estimated Files**: 16 nuevos y 14 modificados

## Decisiones de alcance (usuario, 13-11-2026)
1. Se usa en los cuatro sitios: **ticket** (gramos solos), **ficha del alimento** (formato de compra), **macros por EAN** (Open Food Facts) y **nombre en la lista**.
2. Búsqueda: **copia en base de datos** con cron. El usuario quiere ver **las imágenes** de los productos: se guarda la URL de la miniatura (`thumbnail`, CDN `prod-mercadona.imgix.net`) y se pinta con `<img>`.
3. Almacén: **variable de entorno** `MERCADONA_WAREHOUSE`. El código postal del usuario es **29580** (zona de Málaga) y su código de almacén se resuelve en la tarea 1.

---

## Research (hecho al planificar, 13-11-2026, contra la API real)

KEY_INSIGHT: `GET https://tienda.mercadona.es/api/categories/?lang=es[&wh=X]` devuelve 26 categorías raíz con sus subcategorías (`results[].categories[]`: `{id, name}`). `GET /api/categories/{subId}/?lang=es&wh=X` devuelve `categories[].products[]` con `id` (string), `display_name`, `packaging` (puede ser null), `thumbnail` (URL imgix `...jpg?fit=crop&h=300&w=300`), `published` y `price_instructions`.
APPLIES_TO: sync (tareas 4 y 5).
GOTCHA:
- Sin cabecera `Access-Control-Allow-Origin`: el navegador no puede llamar a la API, solo el servidor.
- Responde con cookies anti-bots de Akamai (`_abck`, `bm_sz`). Desde un PC funciona sin cookies; desde la Edge Function en la nube no está comprobado (ver Risks).
- Ante un `wh` desconocido devuelve el surtido por defecto, igual que sin `wh`. `wh=mlg1` devuelve `not_found` en la categoría 38.

KEY_INSIGHT: campos de `price_instructions` que importan (muestras reales):
- Pollo «Filetes pechuga de pollo», `packaging` «Bandeja»: `unit_size 0.52`, `size_format 'kg'`, `approx_size true`.
- Atún «Pack-3»: `is_pack true`, `total_units 3`, `unit_name 'latas'`, `pack_size 0.06`, `unit_size 0.24`, `drained_weight 0.18`.
- Yogur: `is_pack true`, `total_units 6`, `unit_name 'ud.'`, `pack_size 0.125`, `unit_size 0.75`, `packaging null`.
- Leche brik: `unit_size 1.0`, `size_format 'l'`.
- Huevos: `unit_size 24.0`, `size_format 'ud'`. Con 'ud' no se pueden dar gramos.
- Fruta suelta, «Pieza»: `unit_size 0.16`, `approx_size true`.
APPLIES_TO: formato y gramos (tarea 7).
GOTCHA:
- `unit_size` es el total del envase o pack, en kg o L.
- `drained_weight` (kg) es el escurrido del total.
- Hay que usar `size_format`, no `reference_format`.
- **No hay precios en el alcance** (PRODUCT.md: «precios» queda fuera). No se guarda ningún campo de precio.

KEY_INSIGHT: `GET /api/products/{id}/?lang=es&wh=X` (ficha) añade `ean`, `brand`, `details.legal_name` y `nutrition_information` (solo `allergens` e `ingredients` en HTML). **No hay macros.** El listado de categorías no trae `ean`.
APPLIES_TO: Edge Function `mercadona-product` (tarea 6) y macros (tarea 9).
GOTCHA: el EAN se pide bajo demanda, al vincular, y se guarda en la copia. No se pide en el sync, que serían ~4000 llamadas.

KEY_INSIGHT: Open Food Facts permite CORS (`Access-Control-Allow-Origin: *`). `GET https://world.openfoodfacts.org/api/v2/product/{ean}.json?fields=product_name,nutriments` devuelve `nutriments['energy-kcal_100g']`, `proteins_100g`, `carbohydrates_100g` y `fat_100g`. Si el producto no existe, responde 404 con `status: 0`.
APPLIES_TO: macros (tarea 9). Se llama desde el navegador, sin Edge Function.
GOTCHA: no todos los EAN de Hacendado están: el 8402001027482 (aceite) da 404. Hay que tratar «no encontrado» y los valores ausentes o con texto. Los macros se proponen y la persona los revisa: nunca se guardan solos.

KEY_INSIGHT: categorías raíz que no son comida (ids reales): 21 «Cuidado del cabello», 20 «Cuidado facial y corporal», 23 «Fitoterapia y parafarmacia», 26 «Limpieza y hogar», 22 «Maquillaje», 25 «Mascotas». También 24 «Bebé»: es casi todo no comida. Quedan ~110 subcategorías de comida y bebida, con unos 4000 productos.
APPLIES_TO: sync (tarea 4).
GOTCHA: se excluyen por id de raíz en una constante. Si Mercadona renumera, solo se copia de más.

KEY_INSIGHT: búsqueda en la web de Mercadona = Algolia con credenciales del frontal. **No se usa**: la copia en base de datos con `pg_trgm` hace lo mismo sin depender de claves de terceros.

---

## UX Design

Componentes y tokens de `DESIGN.md`:
- recipiente `rounded-card bg-card shadow-recipiente dark:ring-1 dark:ring-border`;
- miniatura `rounded-inner bg-muted`, de 12–14 px;
- `Badge` neutro;
- `Button` `variant="ghost"` para las acciones secundarias;
- `Field` para la búsqueda;
- iconos Lucide (`Search`, `Package`, `ScanBarcode`, `X`).

Las cifras llevan `tabular-nums`, las zonas táctiles ≥ 44 px y los textos van en español con tuteo. No hay Sheet ni Dialog en el proyecto (solo `badge`, `button`, `card`, `input`, `label`, `textarea`): el buscador va **en línea**, desplegado dentro del recipiente, sin modal.

### Before — línea nueva del ticket (editando)
```
┌───────────────────────────────────────┐
│ PECHUGA 2 UND                      ×2 │
│ Alimento   [ Dejar para luego    ▾ ]  │
│ g por unidad [ Ej. 450            ]   │
│ (No volver a preguntar)               │
└───────────────────────────────────────┘
```
### After — línea nueva del ticket (editando)
```
┌───────────────────────────────────────┐
│ PECHUGA 2 UND                      ×2 │
│ Producto de Mercadona                 │
│ ┌──┐ Filetes pechuga de pollo   (✓)   │  ← fila elegible ≥48 px, foto 40 px
│ └──┘ Bandeja · ≈520 g                 │
│ ┌──┐ Pechugas enteras de pollo        │
│ └──┘ Bandeja · ≈580 g                 │
│ [🔍 Buscar otro producto          ]   │
│ Alimento   [ Pechuga de pollo    ▾ ]  │  ← se elige solo si hay un alimento vinculado
│ g por unidad [ 520               ]    │  ← lo rellena el producto
│ = 1040 g · Nevera                     │
│ (No volver a preguntar)               │
└───────────────────────────────────────┘
```
Compacta (reconocida o sugerida con gramos): `┌──┐ Pechuga de pollo · 2 × 520 g  [Cambiar]`. Lleva la miniatura del producto vinculado al alimento, si lo tiene.

### Before / After — ficha del alimento (nueva sección encima de «Se compra por»)
```
Antes: (no existe)

Después, sin vincular:                 Después, vinculado:
 Producto de Mercadona                  Producto de Mercadona
 [🔍 Buscar en Mercadona]               ┌──┐ Filetes pechuga de pollo
                                        └──┘ Bandeja · ≈520 g
                                        [Usar como formato de compra]
                                        [Traer macros de Open Food Facts]
                                        (Cambiar)  (Quitar)
```
Al pulsar «Buscar en Mercadona» se despliega en línea un `Field` de búsqueda con resultados (foto, nombre y formato). Elegir uno lo vincula en el borrador y no se guarda hasta pulsar «Guardar».

### Before / After — fila de la lista, sección Mercadona
```
Antes:  [ ] Pechuga de pollo                 1 kg
Después:[ ] ┌──┐ Pechuga de pollo            1 kg
            └──┘ Filetes pechuga de pollo · bandeja ≈520 g
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Línea nueva del ticket | Gramos a mano | Hasta 3 productos propuestos y un buscador. Elegir uno pone los gramos y, si hay un alimento vinculado, el alimento | Las propuestas salen de una sola RPC para todas las líneas nuevas |
| Importar ticket | Aprende alias → alimento | Además vincula el alimento con el producto elegido si el alimento aún no tenía uno | No pisa un vínculo existente |
| Ficha del alimento | — | Vincular, cambiar o quitar el producto; «Usar como formato de compra»; «Traer macros» | Todo cambia el borrador; se guarda con «Guardar» |
| Lista de la compra | Nombre del alimento | Foto y producto vinculado en las filas de cualquier tienda que tengan vínculo | En la práctica, Mercadona |
| Sin red o sin foto | — | Icono `Package` sobre `bg-muted` en lugar de la foto | `onError` en la `<img>` |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 142-303 | Tokens, recipientes, miniaturas, botones y Do/Don't |
| P0 | `PRODUCT.md` | all | Voz, y «precios» fuera del alcance |
| P0 | `CLAUDE.md` | all | Plantilla RLS, notas de las fases 8 y 10 (cron, Vault, Edge Functions), shadcn, happy-dom |
| P0 | `supabase/migrations/20261113120000_receipts.sql` | all | `import_receipt`, que hay que ampliar con `product_id` |
| P0 | `supabase/migrations/20261111130000_stock.sql` | 317-420 | `save_food` v3, que hay que ampliar a v4 |
| P0 | `supabase/migrations/20261114120000_notifications.sql` | 488-515 | Patrón `private.invoke_*` + Vault + `cron.schedule` |
| P0 | `supabase/functions/send-notifications/index.ts` | all | Edge Function con `x-cron-secret`, cliente admin y `reply()` |
| P0 | `src/lib/receipt/receiptMatch.ts` | all | `LineDecision`, `ImportLine`, `matchReceipt` e `importPayload` |
| P0 | `src/lib/receipt/reviewDraft.ts` | 1-60 | `LineDraft`, `decisionOf` e `initialDraft` |
| P0 | `src/pages/stock/ReceiptLineRow.tsx` | all | Fila que se amplía |
| P1 | `src/pages/stock/ReceiptReview.tsx`, `ReceiptPage.tsx` | all | Cómo pasan los drafts y la carga inicial (aliases y foods) |
| P1 | `src/lib/foods.ts` | 1-200 | `Food`, `FoodDraft`, `FOOD_COLUMNS`, `toFood`, `foodToDraft` y validación |
| P1 | `src/pages/catalog/FoodFields.tsx` | 130-200 | Sección «Se compra por» (unidad de compra por nombre) |
| P1 | `src/pages/shopping/ShoppingRow.tsx` | all | Fila de la lista |
| P1 | `supabase/functions/_shared/gemini.ts` | 80-95 | `isLocalSupabaseUrl`, la red de seguridad del modo falso |
| P1 | `supabase/functions/_shared/notifications.ts` | 55-75 | `isValidCronSecret` (se reutiliza) |
| P1 | `src/lib/dietImportJob.ts` | 100-120 | `supabase.functions.invoke` desde el cliente |
| P1 | `supabase/tests/receipts_rls.test.sql` | all | Estilo pgTAP del proyecto |
| P2 | `e2e/receipt.spec.ts`, `e2e/helpers.ts` | all | Flujo E2E del ticket que se amplía |
| P2 | `src/lib/text.ts` | all | `normalizeSearch` (misma normalización en el servidor) |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| API no oficial de Mercadona | Prueba directa (ver Research) y proyectos comunitarios | Endpoints de categorías y de producto; puede cambiar sin aviso |
| Open Food Facts API v2 | `https://openfoodfacts.github.io/openfoodfacts-server/api/` | `/api/v2/product/{ean}.json?fields=…`, CORS abierto, `status: 0` si no existe |
| pg_trgm en Supabase | Supabase docs, extensiones | Se instala en el esquema `extensions`; las funciones y operadores van cualificados (`extensions.word_similarity`) |
| Límites de Edge Functions | Supabase docs «Limits» | 150 s de reloj en el plan gratuito: el sync trabaja por lotes |

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/receipt/receipts.ts:7-8
export async function fetchReceiptAliases(householdId: string): Promise<Result<ReceiptAlias[]>> {
// SOURCE: src/lib/receipt/receiptMatch.ts:28-33  (constantes con nombre, nada de números mágicos)
const GRAMS_PER_KG = 1000
const MIN_WORD_LENGTH = 3
```
- Archivos de lógica en camelCase (`mercadonaFormat.ts`) y componentes en PascalCase.
- RPC y tablas en snake_case.
- Comentarios cortos en español que explican el porqué.

### ERROR_HANDLING (cliente)
```ts
// SOURCE: src/lib/receipt/receipts.ts:11-13, 26-28
if (error) return failure(LOAD_FAILED)
...
return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data, error: null }
```
Todo acceso a datos devuelve `Result<T>` (`@/lib/result`). Las claves de error nuevas van en `src/lib/catalogErrors.ts`, con su mensaje en español.

### ERROR_HANDLING (SQL)
```sql
-- SOURCE: supabase/migrations/20261113120000_receipts.sql:57-59, 104-107
if not (select private.is_household_member(hid)) then
  raise exception 'not_member';
end if;
...
exception when others then
  raise exception 'invalid_receipt';
```

### LOGGING_PATTERN (Edge Function)
```ts
// SOURCE: supabase/functions/send-notifications/index.ts:53, 68
console.error('send-notifications', { step: 'push', status })
console.error('send-notifications', { step: 'config', reason: 'vapid' })
```
Solo `console.error` con `{ step, reason|status }`, sin datos sensibles. En el cliente no hay `console.log`.

### REPOSITORY_PATTERN
```ts
// SOURCE: src/lib/foods.ts:66-67, 120-128
const FOOD_COLUMNS = 'id, name, ..., food_units!food_units_food_fkey(id, name, grams)'
export async function fetchFoods(householdId: string): Promise<Result<Food[]>> {
  const { data, error } = await supabase.from('foods').select(FOOD_COLUMNS).eq('household_id', householdId).order('name')
  if (error) return failure(error.message)
  return { data: data.map(toFood), error: null }
}
```

### SERVICE_PATTERN (cron → Edge Function)
```sql
-- SOURCE: supabase/migrations/20261114120000_notifications.sql:492-514
create function private.invoke_send_notifications() returns void
language plpgsql security definer set search_path = '' as $$
declare fn_url text; fn_secret text;
begin
  select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'notifications_url';
  select decrypted_secret into fn_secret from vault.decrypted_secrets where name = 'notifications_cron_secret';
  if fn_url is null or fn_secret is null then return; end if;
  perform net.http_post(url := fn_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', fn_secret),
    body := '{}'::jsonb, timeout_milliseconds := 10000);
end; $$;
revoke execute on function private.invoke_send_notifications() from public, anon, authenticated;
select cron.unschedule('send-notifications') where exists (select 1 from cron.job where jobname = 'send-notifications');
select cron.schedule('send-notifications', '*/5 * * * *', 'select private.invoke_send_notifications()');
```
```ts
// SOURCE: supabase/functions/send-notifications/index.ts:15-16, 57-60, 70
const reply = (status: number, body: Record<string, unknown> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })
if (!isValidCronSecret(req.headers.get('x-cron-secret'), Deno.env.get('NOTIFICATIONS_CRON_SECRET') ?? '')) {
  return reply(401, { error: 'unauthorized' })
}
const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
```

### TEST_STRUCTURE
- Vitest con AAA, `describe`/`it`/`it.each`, nombres de test en español, fixtures en `src/lib/receipt/fixtures/` y entorno happy-dom (nunca jsdom).
- Los componentes se prueban con Testing Library y `vi.mock('@/lib/…')`, como hace `src/pages/stock/ReceiptPage.test.tsx`.
- pgTAP: `begin; select plan(n); ... select * from finish(); rollback;`, con usuarios de prueba de dos casas (ver `supabase/tests/receipts_rls.test.sql`).

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261115120000_mercadona.sql` | CREATE | `pg_trgm`, `mercadona_categories`, `mercadona_products`, `foods.mercadona_product_id`, RPC de búsqueda y propuestas, `save_food` v4, `import_receipt` v2, invocación y cron |
| `supabase/tests/mercadona.test.sql` | CREATE | pgTAP: lectura, sin escritura, búsqueda, vínculo en `save_food` e `import_receipt` |
| `supabase/seed.sql` | UPDATE | ~8 productos demo sin foto, vínculos de dos alimentos demo y Vault `mercadona_sync_url` |
| `supabase/config.toml` | UPDATE | `[functions.mercadona-sync] verify_jwt = false` |
| `supabase/functions/_shared/mercadona.ts` | CREATE | Lógica pura del sync: tipos de la API, filtro de raíces, `toProductRow`, `normalizeName`, `productIdIsValid` y almacén |
| `supabase/functions/_shared/mercadona.test.ts` | CREATE | Vitest de lo anterior |
| `supabase/functions/_shared/mercadonaFake.ts` | CREATE | Respuestas fijas (`MERCADONA_FAKE=1`, solo en local) |
| `supabase/functions/mercadona-sync/index.ts` | CREATE | Recorre las categorías por lotes y hace upsert con el cliente admin |
| `supabase/functions/mercadona-product/index.ts` | CREATE | Ficha de un producto (EAN) para un usuario autenticado; guarda el EAN |
| `supabase/functions/.env.example` | UPDATE | `MERCADONA_WAREHOUSE` y `MERCADONA_FAKE` |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/mercadonaFormat.ts` (+ `.test.ts`) | CREATE | Puro: gramos por unidad de compra, texto del formato, nombre de unidad y URL de la miniatura |
| `src/lib/mercadona.ts` (+ `.test.ts`) | CREATE | Acceso a datos: `searchMercadonaProducts`, `suggestMercadonaProducts` y `fetchProductEan` |
| `src/lib/openFoodFacts.ts` (+ `.test.ts`) | CREATE | `fetchOffMacros(ean)` + `parseOffMacros` con zod |
| `src/lib/catalogErrors.ts` | UPDATE | Claves nuevas (`mercadona_unavailable`, `product_not_found`) |
| `src/lib/foods.ts` (+ test) | UPDATE | `mercadonaProduct` en `Food`, `mercadonaProductId` en el borrador y en el payload de `save_food` |
| `src/lib/receipt/receiptMatch.ts` (+ test) | UPDATE | `productId` en la decisión y `product_id` en `ImportLine` |
| `src/lib/receipt/reviewDraft.ts` (+ test) | UPDATE | `productId` en `LineDraft` y `chooseProduct()` puro |
| `src/components/ProductThumb.tsx` (+ test) | CREATE | Miniatura de 40 px con alternativa `Package` |
| `src/components/MercadonaPicker.tsx` (+ test) | CREATE | Propuestas + buscador en línea, con debounce y resultados elegibles |
| `src/pages/stock/ReceiptLineRow.tsx` | UPDATE | Sección «Producto de Mercadona» y foto en la vista compacta |
| `src/pages/stock/ReceiptReview.tsx`, `ReceiptPage.tsx` (+ test) | UPDATE | Carga de las propuestas y paso de `onChooseProduct` |
| `src/pages/catalog/MercadonaSection.tsx` | CREATE | Sección de la ficha: vincular, formato y macros |
| `src/pages/catalog/FoodFields.tsx`, `FoodFormPage.test.tsx` | UPDATE | Montar la sección y probarla |
| `src/pages/shopping/ShoppingRow.tsx`, `ShoppingPage.test.tsx` | UPDATE | Foto y producto en la fila |
| `e2e/mercadona.spec.ts` | CREATE | Ticket con producto propuesto, vínculo en la ficha y foto alternativa en la lista |
| `CLAUDE.md` | UPDATE | Nota de la fase 11 |

## NOT Building

- **Precios**, ni guardados ni mostrados (PRODUCT.md). Las columnas de precio de la API se descartan en el sync.
- Búsqueda por Algolia o llamadas a Mercadona desde el navegador.
- Crear un alimento nuevo desde la revisión del ticket: sigue como en la fase 8. Si no hay alimento, se deja para luego.
- Elegir el almacén o el código postal en la app: es una variable de entorno.
- Copiar los macros sin revisión: «Traer macros» solo rellena el borrador.
- Descargar o alojar las imágenes: se enlaza la URL de imgix.
- Alérgenos, ingredientes o marcas en la interfaz.
- Escáner de código de barras con la cámara.
- Un vínculo alias → producto en `receipt_aliases`: el producto cuelga del alimento.

---

## Step-by-Step Tasks

### Task 1: Resolver el almacén de 29580
- **ACTION**: averiguar el código `wh` que usa tienda.mercadona.es con el código postal 29580.
- **IMPLEMENT**:
  1. Con el navegador integrado, abrir `https://tienda.mercadona.es/`, rechazar las cookies no esenciales e introducir el código postal 29580. El usuario lo dio para esto el 13-11-2026.
  2. Leer en `read_network_requests` el parámetro `wh=` de las llamadas a `/api/categories/`.
  3. Comprobar que `curl "https://tienda.mercadona.es/api/categories/38/?lang=es&wh=<wh>"` devuelve productos.
- **MIRROR**: —
- **GOTCHA**:
  - Un `wh` inventado devuelve el surtido por defecto sin error, así que la prueba de que vale es ver `wh=<código>` en las peticiones reales de la web.
  - Si no se consigue, dejar `MERCADONA_WAREHOUSE` vacío (surtido por defecto, sin `wh`) y anotarlo en el informe.
- **VALIDATE**: el código queda en el informe y en `supabase/functions/.env` (local); `.env.example` lo deja vacío y con un comentario.

### Task 2: Migración `20261115120000_mercadona.sql`
- **ACTION**: crear el esquema.
- **IMPLEMENT**:
  ```sql
  create extension if not exists pg_trgm with schema extensions;

  -- Copia del surtido público de Mercadona: dato de referencia GLOBAL (no de una casa, sin household_id).
  -- Lo leen los usuarios autenticados y solo lo escribe el sync (service_role). Sin precios.
  create table public.mercadona_categories (
    id integer primary key,                       -- id de subcategoría de la API
    name text not null check (length(name) between 1 and 120),
    root_id integer not null,
    synced_at timestamptz,                         -- null = nunca copiada
    seen_at timestamptz not null default now()     -- última vez en el árbol
  );
  create table public.mercadona_products (
    id text primary key check (id ~ '^[0-9]{1,10}$'),
    display_name text not null check (length(display_name) between 1 and 200),
    packaging text check (length(packaging) <= 60),
    thumbnail_url text check (thumbnail_url ~ '^https://prod-mercadona\.imgix\.net/'),
    category_id integer,
    size_format text check (size_format in ('kg','l','ud')),
    unit_size numeric(9,3) check (unit_size > 0),
    total_units integer check (total_units > 0),
    unit_name text check (length(unit_name) <= 30),
    pack_size numeric(9,3) check (pack_size > 0),
    drained_weight numeric(9,3) check (drained_weight > 0),
    approx_size boolean not null default false,
    is_pack boolean not null default false,
    ean text check (ean ~ '^[0-9]{8,14}$'),
    search_name text not null,                     -- normalizeName(display_name + ' ' + packaging)
    published boolean not null default true,
    seen_at timestamptz not null default now()
  );
  create index mercadona_products_search_idx on public.mercadona_products using gin (search_name extensions.gin_trgm_ops);
  alter table public.foods add column mercadona_product_id text
    references public.mercadona_products (id) on delete set null;
  create index foods_mercadona_product_idx on public.foods (mercadona_product_id) where mercadona_product_id is not null;
  ```
  - RLS: `enable row level security` en las dos tablas. Políticas `for select to authenticated using (true)`. `revoke all ... from anon, authenticated; grant select ... to authenticated;`. Sin permisos de escritura: el sync usa `service_role`, que salta la RLS.
  - `public.search_mercadona_products(q text, lim int default 12) returns setof public.mercadona_products`:
    - `language sql stable security invoker set search_path = ''`;
    - si `length(trim(q)) < 2` o `lim` no está entre 1 y 20, no devuelve nada (con un `where` que lo compruebe);
    - normaliza con `lower(extensions.unaccent(q))` o, para no depender de `unaccent`, el cliente manda `q` ya normalizada con `normalizeSearch`. **Se elige esto último** y la RPC hace `lower(q)`;
    - filtro `published and (search_name ilike '%'||q||'%' or extensions.word_similarity(q, search_name) > 0.3)`;
    - orden `extensions.word_similarity(q, search_name) desc, length(display_name)`, `limit lim`.
  - `public.suggest_mercadona_products(queries text[]) returns table(query text, product_id text, rank int)`:
    - hasta 3 por consulta, solo publicados, con `extensions.word_similarity(query, search_name) >= 0.3`;
    - como mucho 200 consultas (si hay más, `raise exception 'invalid_query'`);
    - `security invoker`, `stable`, `search_path = ''`. Se implementa con `cross join lateral (select ... limit 3)` y `row_number()`.
  - `save_food` v4: copia literal de la v3 (`20261111130000_stock.sql:320-410`) y añade `mercadona_product_id` en el insert y en el update, con `nullif(food->>'mercadona_product_id', '')`. Si el id no existe, la FK salta: hay que traducirlo capturando `foreign_key_violation` → `raise exception 'product_not_found'`, solo alrededor del insert y del update de `foods`.
  - `import_receipt` v2: `create or replace` copiando la v1 entera, más:
    - en la validación, si `line ? 'product_id'`, comprobar `line->>'product_id' ~ '^[0-9]{1,10}$'` (si no, `invalid_receipt`);
    - en la escritura, tras el upsert del alias: `update public.foods f set mercadona_product_id = line->>'product_id' where f.id = food and f.household_id = hid and f.mercadona_product_id is null and exists (select 1 from public.mercadona_products p where p.id = line->>'product_id');`. Un producto inexistente no rompe la importación: simplemente no vincula.
  - Grants: `revoke execute ... from public, anon; grant execute ... to authenticated` para las 2 RPC nuevas y las 2 actualizadas.
  - `private.invoke_mercadona_sync()`:
    - copia de `invoke_send_notifications`, con la URL en el secreto de Vault `mercadona_sync_url` y el secreto `notifications_cron_secret` (se reutiliza, documentado en un comentario);
    - **antes del `net.http_post`** sale sin hacer nada si no queda nada pendiente: `if exists (select 1 from public.mercadona_categories) and not exists (select 1 from public.mercadona_categories where synced_at is null or synced_at < now() - interval '7 days') and (select max(seen_at) from public.mercadona_categories) > now() - interval '7 days' then return; end if;`;
    - `timeout_milliseconds := 5000`;
    - `revoke` de `public, anon, authenticated`.
  - Cron: `select cron.schedule('mercadona-sync', '7 * * * *', 'select private.invoke_mercadona_sync()');`, con su `unschedule` previo como en el patrón.
- **MIRROR**: SERVICE_PATTERN y ERROR_HANDLING (SQL); plantilla de RLS de `CLAUDE.md`, adaptada a un dato global.
- **GOTCHA**:
  - Esta tabla **rompe a propósito** la plantilla `household_id`: es un dato público compartido. Hay que decirlo en el comentario y en `CLAUDE.md`.
  - `pg_trgm` va en `extensions`: hay que cualificar `extensions.word_similarity` y `extensions.gin_trgm_ops`, porque con `search_path = ''` no se encuentran.
  - La FK `foods → mercadona_products` es `on delete set null`, pero el sync **nunca borra** productos (los marca `published = false`), así que un vínculo no se pierde.
  - Embed en PostgREST: `foods` → `mercadona_products` es una FK simple, así que el embed `mercadona_products(...)` funciona. Comprobar que no aparece la ambigüedad de las tablas puente, como pasó con `meal_times`.
- **VALIDATE**: `npm run db:reset` sin errores; `select * from cron.job where jobname = 'mercadona-sync'` devuelve 1 fila.

### Task 3: pgTAP `supabase/tests/mercadona.test.sql`
- **ACTION**: crear unas 25 pruebas.
- **IMPLEMENT**:
  - authenticated lee los productos; anon no (`throws_ok` o 0 filas según los grants);
  - authenticated no puede `insert`, `update` ni `delete` en las dos tablas (`throws_ok ... '42501'`);
  - `search_mercadona_products('pechuga pollo')` devuelve el producto demo; con `'p'` o `lim 50` no devuelve nada; los no publicados no salen;
  - `suggest_mercadona_products(array['pechuga 2 und','zzzz'])`: como mucho 3 filas por consulta y 0 para `'zzzz'`;
  - `save_food` guarda y quita `mercadona_product_id`; un id inexistente da `product_not_found`;
  - `import_receipt` con `product_id` vincula un alimento sin vínculo, **no pisa** uno vinculado, ignora un producto inexistente, rechaza `product_id` no numérico con `invalid_receipt` y no vincula un alimento de otra casa (`not_found`, como antes);
  - `private.invoke_mercadona_sync` no es ejecutable por authenticated;
  - existe el job de cron.
- **MIRROR**: TEST_STRUCTURE (`supabase/tests/receipts_rls.test.sql`).
- **VALIDATE**: `npm run db:test`, con todo en verde (también los tests anteriores de `import_receipt` y `save_food`).

### Task 4: Lógica pura `supabase/functions/_shared/mercadona.ts` (+ test)
- **ACTION**: escribir funciones puras **sin APIs de Deno** (como `gemini.ts`), testeadas con Vitest.
- **IMPLEMENT**:
  - `NON_FOOD_ROOT_IDS = new Set([20, 21, 22, 23, 24, 25, 26])`.
  - `type ApiCategoryTree = { results: Array<{ id: number; name: string; categories: Array<{ id: number; name: string }> }> }`.
  - `foodSubcategories(tree)`: `[{ id, name, rootId }]`, sin las raíces excluidas. Valida la forma con zod (`zod` ya está en el proyecto; en Deno se importa como `npm:zod@4`. **Ojo:** `_shared` no puede usar `npm:`). Por eso **no se usa zod aquí**: hay que escribir guardas de tipo a mano (`isRecord`, `Array.isArray`) que descarten las entradas malformadas sin lanzar error.
  - `productsOfCategory(json)`: aplana `categories[].products[]`.
  - `toProductRow(apiProduct, categoryId, nowIso)`:
    - de `price_instructions` solo toma `size_format` (en minúsculas y solo si es `kg`, `l` o `ud`; si no, null), `unit_size`, `total_units`, `unit_name`, `pack_size`, `drained_weight`, `approx_size` e `is_pack`;
    - `display_name` (recortado a 200), `packaging` (60), `thumbnail_url` (solo si empieza por `https://prod-mercadona.imgix.net/`; si no, null), `published` y `search_name = normalizeName(display_name + ' ' + (packaging ?? ''))`;
    - si falta `id` o `display_name`, devuelve null. **Nunca copia campos de precio.**
  - `normalizeName(text)`: la misma normalización que `src/lib/text.ts#normalizeSearch` (NFD, sin diacríticos, minúsculas, espacios colapsados).
  - `apiUrl(path, warehouse)`: `https://tienda.mercadona.es/api/${path}?lang=es` + `&wh=${warehouse}` si `warehouse` cumple `/^[a-z]{3}\d{1,2}$/`; si no, sin `wh`.
  - `isValidProductId(id)`: `/^\d{1,10}$/`.
  - `pickStaleCategories(rows, now, limit)`: primero las que tienen `synced_at` null y después las más antiguas, con más de 7 días, hasta `limit`.
  - Constantes con nombre: `SYNC_BATCH = 25`, `STALE_DAYS = 7`, `TIME_BUDGET_MS = 100_000`, `FETCH_TIMEOUT_MS = 15_000`, `UNPUBLISH_AFTER_DAYS = 30`.
- **MIRROR**: `supabase/functions/_shared/notifications.ts` (puro y exportado) y `gemini.test.ts` (Vitest sobre `_shared`).
- **GOTCHA**: el `display_name` lleva acentos («Plátano»). `search_name` y la consulta del cliente deben normalizarse igual, así que hay que testear `normalizeName('Plátano de Canarias')` === `normalizeSearch(...)`.
- **VALIDATE**: `npx vitest run supabase/functions/_shared/mercadona.test.ts`, que cubra raíces excluidas, entradas malformadas, URL ajena descartada, precio ausente en la fila, almacén válido e inválido y orden de las categorías antiguas.

### Task 5: Edge Function `mercadona-sync`
- **ACTION**: crear `supabase/functions/mercadona-sync/index.ts` y añadir `[functions.mercadona-sync] verify_jwt = false` en `config.toml`.
- **IMPLEMENT**: es un POST con `x-cron-secret` (`NOTIFICATIONS_CRON_SECRET`) y cliente admin, como `send-notifications`. Flujo:
  1. Si no hay categorías o `max(seen_at)` tiene más de 7 días, pide el árbol, hace `upsert` de `foodSubcategories` (`seen_at = now`) y borra las categorías que ya no están (las de `seen_at` antiguo; los productos no se tocan).
  2. Lee las categorías y elige con `pickStaleCategories(…, SYNC_BATCH)`.
  3. Las recorre **en serie** con un control de tiempo (`Date.now() - start < TIME_BUDGET_MS`). Para cada una: `fetch` con `AbortSignal.timeout(FETCH_TIMEOUT_MS)` y cabecera `Accept: application/json`; si responde bien, `upsert` de las filas por `id` (`onConflict: 'id'`) con `seen_at = now` y marca `synced_at = now`. Si falla, `console.error('mercadona-sync', { step: 'category', status })` y sigue.
  4. Al final, `update mercadona_products set published = false where seen_at < now - 30 días`.
  5. Responde `200 { categories: n, products: m, failed: k }`. Si el árbol falla, responde `502 { error: 'upstream' }`.
  - Modo falso: si `MERCADONA_FAKE === '1'` **y** `isLocalSupabaseUrl(SUPABASE_URL)` (se importa de `_shared/gemini.ts`), no hace `fetch` y usa `mercadonaFake.ts`, que trae un árbol de 1 raíz con 2 subcategorías y ~6 productos de muestra copiados de la Research, sin precios.
- **MIRROR**: SERVICE_PATTERN y LOGGING_PATTERN.
- **GOTCHA**:
  - Nada de `Deno.env` en `_shared`.
  - Si se cambian los secretos locales, hay que parar y arrancar Supabase.
  - Hay que respetar los 150 s: el control de tiempo es de 100 s.
  - Si la API responde 403 (Akamai) desde la nube, se ve en los logs (ver Risks).
- **VALIDATE**:
  - En local: `curl -X POST http://127.0.0.1:563xx/functions/v1/mercadona-sync -H "x-cron-secret: local-cron-secret"` con `MERCADONA_FAKE=1` responde 200 y crea productos.
  - Con `MERCADONA_FAKE=0` y el almacén real, una ejecución copia unas 25 categorías.
  - Sin secreto, responde 401.
  - Con GET, responde 405.

### Task 6: Edge Function `mercadona-product`
- **ACTION**: crear `supabase/functions/mercadona-product/index.ts` con `verify_jwt` por defecto (true).
- **IMPLEMENT**:
  - Recibe POST `{ productId }`. Si `isValidProductId` falla, responde 400. Comprueba el usuario con `createClient(url, anonKey, { global: { headers: { Authorization } } }).auth.getUser()` (401 si no hay usuario).
  - Si el producto ya tiene `ean` en la copia (lectura con el cliente del usuario), lo devuelve sin llamar a Mercadona.
  - Si no, pide `products/{id}/` con `apiUrl` y `AbortSignal.timeout`. Si el `ean` es válido (`/^\d{8,14}$/`), lo guarda con el cliente admin (`update mercadona_products set ean`) y responde `200 { ean }`.
  - Si Mercadona responde 404, contesta `404 { error: 'product_not_found' }`; ante otros fallos, `502 { error: 'upstream' }`.
  - Modo falso: EAN fijo de `mercadonaFake.ts`.
- **MIRROR**: SERVICE_PATTERN; la comprobación del usuario sigue `supabase/functions/diet-import-chunk/index.ts` (cómo obtiene el usuario autenticado).
- **GOTCHA**: solo actualiza `ean`, nunca otros campos. No se fía del cuerpo de la petición más allá del id validado.
- **VALIDATE**: test manual con `supabase.functions.invoke('mercadona-product', { body: { productId: '2787' } })` desde la app local; el E2E lo cubre con el modo falso.

### Task 7: Lógica pura del cliente `src/lib/mercadonaFormat.ts` (+ test)
- **ACTION**: crear los tipos y el formato.
- **IMPLEMENT**:
  ```ts
  export type MercadonaProduct = {
    id: string; name: string; packaging: string | null; thumbnailUrl: string | null
    sizeFormat: 'kg' | 'l' | 'ud' | null; unitSize: number | null; totalUnits: number | null
    unitName: string | null; packSize: number | null; drainedWeight: number | null
    approx: boolean; isPack: boolean; ean: string | null
  }
  export const PRODUCT_COLUMNS = 'id, display_name, packaging, thumbnail_url, size_format, unit_size, total_units, unit_name, pack_size, drained_weight, approx_size, is_pack, ean'
  export function toMercadonaProduct(row): MercadonaProduct
  // Gramos de UNA unidad de compra (lo que el ticket cuenta como ×1): escurrido si lo hay; si no, el total en kg o L × 1000.
  // 'ud' o sin tamaño → null (los huevos no tienen gramos en la API).
  export function productGrams(p: MercadonaProduct): number | null
  // «Bandeja · ≈520 g», «Pack 3 × 60 g · 180 g escurrido», «Brik · 1 L», «Paquete · 24 ud»
  export function productFormatText(p: MercadonaProduct): string
  // Nombre de la unidad casera al usarlo como formato de compra: packaging en minúsculas o «pack»/«envase», como mucho 30 caracteres.
  export function purchaseUnitName(p: MercadonaProduct): string
  // Miniatura más ligera: cambia w/h de imgix a 96 (DPR 2 de 48 px). Solo URLs de prod-mercadona.imgix.net; si no, null.
  export function thumbnailUrl(url: string | null, size = 96): string | null
  ```
  - Los gramos se redondean a 1 decimal, como pide `import_receipt`.
  - `≈` solo cuando `approx`.
  - Los litros se muestran como «L» o «ml»; los gramos con `formatNumber` de `@/lib/nutrition`.
- **MIRROR**: NAMING_CONVENTION y constantes con nombre.
- **GOTCHA**:
  - Atún Pack-3 (`unit_size 0.24`, `drained 0.18`) → `productGrams` = 180.
  - Yogur pack 6 (`unit_size 0.75`) → 750: una línea del ticket «×1» es un pack.
  - Leche 1 L → 1000 (se asume 1 g/ml y el texto lo dice en L).
- **VALIDATE**: tests con los 6 ejemplos de la Research, más `'ud'` → null, la URL ajena → null y el nombre de unidad de 30 caracteres como mucho.

### Task 8: Acceso a datos `src/lib/mercadona.ts` (+ test)
- **ACTION**: escribir los envoltorios de las RPC y de la función.
- **IMPLEMENT**:
  - `searchMercadonaProducts(query): Promise<Result<MercadonaProduct[]>>`: `supabase.rpc('search_mercadona_products', { q: normalizeSearch(query), lim: 12 })`. Con menos de 2 caracteres, devuelve `[]` sin llamar.
  - `suggestMercadonaProducts(descriptions: string[]): Promise<Result<Map<string, MercadonaProduct[]>>>`: llama a la RPC con las descripciones normalizadas (clave = `receiptAlias(description)`), y después hace **una** consulta `from('mercadona_products').select(PRODUCT_COLUMNS).in('id', ids)` para tener las fichas, ordenadas por `rank`.
  - `fetchProductEan(productId): Promise<Result<string>>`: `supabase.functions.invoke('mercadona-product', { body: { productId } })`. Traduce 404 → `product_not_found` y el resto → `mercadona_unavailable` con `catalogErrorMessage`.
- **MIRROR**: REPOSITORY_PATTERN y ERROR_HANDLING (cliente); invoke de `src/lib/dietImportJob.ts:111`.
- **GOTCHA**:
  - Las propuestas cuestan una RPC y una consulta por ticket, nunca N.
  - Si falla, la revisión del ticket sigue funcionando sin propuestas (resultado vacío y un aviso suave, no un bloqueo).
- **VALIDATE**: tests con `vi.mock('@/lib/supabase')`, como `src/lib/receipt/receipts.test.ts`.

### Task 9: Open Food Facts `src/lib/openFoodFacts.ts` (+ test)
- **ACTION**: pedir los macros por EAN desde el navegador.
- **IMPLEMENT**:
  - `parseOffMacros(json): { kcal, protein, carbs, fat } | null`, con zod (`z.coerce.number()`, `>= 0`; kcal ≤ 900; macros ≤ 100). Si falta alguno o la suma de proteína, hidratos y grasa pasa de 100, devuelve null.
  - `fetchOffMacros(ean): Promise<Result<OffMacros>>`:
    - `fetch('https://world.openfoodfacts.org/api/v2/product/' + ean + '.json?fields=nutriments', { signal: AbortSignal.timeout(10000) })`;
    - si responde 404 o `status: 0`, devuelve `failure('Este producto no está en Open Food Facts.')`;
    - si no hay datos completos, `failure('Open Food Facts no tiene sus macros completos.')`;
    - si falla la red, `failure('No hemos podido consultar Open Food Facts. Vuelve a intentarlo.')`.
  - El EAN se valida con `/^\d{8,14}$/` antes de montar la URL.
- **MIRROR**: Result y mensajes en español; zod con `z.config(z.locales.es())` como `src/lib/dietSchema.ts`.
- **GOTCHA**: OFF pide un User-Agent propio, pero el navegador no deja cambiarlo; es aceptable para uso personal. No se manda ningún dato del usuario, solo el EAN.
- **VALIDATE**: tests con `vi.stubGlobal('fetch', …)` para 200 completo, 200 incompleto, 404, red caída y EAN inválido.

### Task 10: `foods.ts` con el vínculo
- **ACTION**: ampliar `Food`, `FoodDraft` y el payload.
- **IMPLEMENT**:
  - `FOOD_COLUMNS` += `, mercadona_product_id, mercadona_products(${PRODUCT_COLUMNS})`;
  - `Food.mercadonaProduct: MercadonaProduct | null`;
  - `FoodDraft.mercadonaProduct: MercadonaProduct | null` (el objeto entero, para pintarlo sin recargar);
  - `emptyFoodDraft` → null y `foodToDraft` lo copia;
  - el payload de `save_food` añade `mercadona_product_id: draft.mercadonaProduct?.id ?? ''`.
- **MIRROR**: REPOSITORY_PATTERN (`toFood`).
- **GOTCHA**: hay muchos tests y helpers que construyen un `Food` a mano (`planTestKit.ts`, `dietTestKit.ts` y otros). Hay que añadir `mercadonaProduct: null` en todos (`npm run typecheck` los señala).
- **VALIDATE**: `npm run typecheck` y `npx vitest run src/lib/foods.test.ts`.

### Task 11: Ticket, lógica (`receiptMatch.ts` y `reviewDraft.ts`)
- **ACTION**: llevar el producto elegido hasta la importación.
- **IMPLEMENT**:
  - `LineDecision` de tipo stock: `productId: string | null`.
  - `ImportLine.product_id?: string`, que `importPayload` incluye solo si existe.
  - `matchReceipt`:
    - una línea **conocida** usa `productId = food.mercadonaProduct?.id ?? null`;
    - una **nueva** sugerida por palabras igual;
    - recibe además `suggestions: ReadonlyMap<string, MercadonaProduct[]>` (opcional, por defecto vacío). En una línea nueva **sin** alimento sugerido, si el primer producto propuesto está vinculado a un alimento del catálogo (`foods.find(f => f.mercadonaProduct?.id === p.id)`), propone ese alimento con `unitGrams = productGrams(p)` y `productId = p.id`.
  - `LineDraft.productId: string | null`.
  - `chooseProduct(entry, draft, product, foods): LineDraft` (puro):
    - pone `productId`;
    - en líneas no pesadas, `gramsText = String(productGrams(product))` si no es null;
    - si hay un alimento vinculado a ese producto, pone `foodId` y `action 'stock'`;
    - si no, mantiene el alimento elegido (y si no había, `action` sigue igual).
  - `decisionOf` y `initialDraft` llevan `productId`.
- **MIRROR**: el estilo puro de `receiptMatch.ts`.
- **GOTCHA**:
  - Las líneas a peso (`weightKg`) no cambian los gramos: el peso manda.
  - `productGrams` null (huevos) deja los gramos como estaban.
  - La sugerencia por palabras de la fase 8 no se toca (C2: con empate no se propone nada).
- **VALIDATE**: tests de `chooseProduct` (con y sin vínculo, a peso, huevos) y de `importPayload` con y sin `product_id`.

### Task 12: Componentes `ProductThumb` y `MercadonaPicker`
- **ACTION**: crear dos componentes reutilizables.
- **IMPLEMENT**:
  - `ProductThumb({ url, size = 40 })`:
    - `<img src={thumbnailUrl(url)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" width={size} height={size} className="rounded-inner bg-muted object-cover" onError={…}>`;
    - si no hay URL o falla, un `<span aria-hidden>` del mismo tamaño con `Package` (Lucide, 20 px, `text-muted-foreground`) sobre `bg-muted rounded-inner`;
    - `alt=""` porque el nombre del producto siempre va al lado.
  - `MercadonaPicker({ suggestions, selectedId, onChoose, initialQuery? })`:
    - lista `<ul>` de botones-fila (≥ 48 px, `ProductThumb` + nombre en `text-body font-semibold` + `productFormatText` en `text-muted-foreground tabular-nums`), con el elegido marcado con `aria-pressed` y un icono `Check`;
    - debajo, un `Field` «Buscar en Mercadona» (`inputMode="search"`) con debounce de 300 ms (constante) que llama a `searchMercadonaProducts`;
    - estados «Buscando…» (`aria-live="polite"`), «Sin resultados» y error «No hemos podido buscar. Vuelve a intentarlo.»;
    - al elegir, llama a `onChoose(product)`.
- **MIRROR**: `CheckboxRow.tsx` y `Field.tsx`; fila de `ReceiptLineRow` (`CARD`).
- **GOTCHA**:
  - Sin hex sueltos, solo tokens.
  - Al desmontar, cancelar el debounce y descartar las respuestas viejas (`ignore`, como en `FoodFormPage`).
  - Nada de `console.log`.
- **VALIDATE**: tests de Testing Library: foto alternativa al fallar `onError`, debounce con `vi.useFakeTimers`, elección, estados vacío y error.

### Task 13: Revisión del ticket con productos
- **ACTION**: integrar el selector en el ticket.
- **IMPLEMENT**:
  - `ReceiptPage`: al leer el ticket, junto a aliases y foods, llama a `suggestMercadonaProducts` con las descripciones de las líneas **nuevas** (las que no tienen alias). Si falla, sigue con un `Map` vacío y un aviso suave: «No hemos podido cargar los productos de Mercadona.». Pasa el `Map` a `matchReceipt` y a `ReceiptReview`.
  - `ReceiptReview`: el handler `onChooseProduct(key, product)` usa `chooseProduct`.
  - `ReceiptLineRow`:
    - en modo edición y línea no ignorada, añade una sección `Producto de Mercadona` (título en `text-section`) con `MercadonaPicker`, colocada **encima** del select de alimento (el producto decide el alimento);
    - la vista compacta muestra `ProductThumb` del producto elegido o del vinculado al alimento.
- **MIRROR**: los props y el `CARD` existentes; foco y anuncios de D3 de la fase 8.
- **GOTCHA**:
  - En el test, `ReceiptPage` tiene que mockear `@/lib/mercadona`.
  - No hay que volver a pedir las propuestas al cambiar una decisión.
- **VALIDATE**: `ReceiptPage.test.tsx`:
  - una línea nueva enseña 2 propuestas;
  - elegir una rellena «g por unidad» con 520 y el resultado «= 1040 g · Nevera»;
  - si el producto está vinculado, el alimento se elige solo;
  - el payload de importación lleva `product_id`;
  - si fallan las propuestas, la revisión funciona igual.

### Task 14: Ficha del alimento, `MercadonaSection`
- **ACTION**: crear `src/pages/catalog/MercadonaSection.tsx` y montarlo en `FoodFields`, justo antes de «Se compra por».
- **IMPLEMENT**: props `{ draft, onChange }`. Sin vínculo, muestra el botón ghost «Buscar en Mercadona», que despliega `MercadonaPicker` sin propuestas y con `initialQuery = draft.name`. Con vínculo:
  - `ProductThumb` + nombre + formato;
  - «Usar como formato de compra» (deshabilitado si `productGrams` es null, con la pista «Este producto no indica su peso»): añade o actualiza en `draft.units` la unidad `purchaseUnitName(p)` con esos gramos (actualiza la que ya tenga ese nombre, sin distinguir mayúsculas) y pone `purchaseUnit` a ese nombre y `purchaseStepG: ''`;
  - «Traer macros de Open Food Facts» (icono `ScanBarcode`): `fetchProductEan` → `fetchOffMacros` → `onChange({ kcal, protein, carbs, fat })` con `formatNumber`. Muestra un `role="status"` «Macros de Open Food Facts: revísalos antes de guardar.» o el error (`role="alert"`). El botón queda deshabilitado mientras carga;
  - «Cambiar» vuelve a abrir el selector; «Quitar» pone `mercadonaProduct: null`.
- **MIRROR**: `FoodFields.tsx` (secciones con `h2.text-section`) y `UnitsEditor.tsx` (claves estables de las unidades).
- **GOTCHA**:
  - Las unidades nuevas llevan `key` estable (`crypto.randomUUID()` u otro patrón existente en `UnitsEditor`) y no llevan `id`.
  - Si `UNIT_GRAMS_MAX` es 5000, un pack de leche de 6 L (6000 g) no cabe: en ese caso el botón se deshabilita con «El envase pesa más de 5 kg» (comprobar el límite en `foods.ts`).
- **VALIDATE**: `FoodFormPage.test.tsx`:
  - vincular → guardar manda `mercadona_product_id`;
  - quitar → manda `''`;
  - formato de compra → unidad «bandeja» de 520 g elegida;
  - macros: con éxito rellena los campos; con 404 muestra el mensaje.

### Task 15: Lista de la compra
- **ACTION**: en `ShoppingRow`, si `food.mercadonaProduct` existe, añadir `ProductThumb` a la izquierda del nombre y una línea secundaria `«{name} · {productFormatText}»` en `text-muted-foreground`.
- **MIRROR**: `noteLines` y el layout actual de la fila.
- **GOTCHA**:
  - La fila sigue siendo de ≥ 48 px y el check sigue siendo la zona táctil.
  - El texto marcado (tachado) incluye la línea del producto.
  - Hay que comprobar a 390 px que un nombre largo hace salto de línea y no rompe el ancho.
- **VALIDATE**: test en `ShoppingPage.test.tsx` (foto y texto del producto en una fila vinculada, nada en una sin vínculo).

### Task 16: Seed, tipos y entorno
- **ACTION**: preparar los datos y las variables.
- **IMPLEMENT**:
  - `seed.sql`:
    - unas 8 filas en `mercadona_products` con ids reales de la Research (2787 «Filetes pechuga de pollo», 3724 «Pechugas enteras de pollo», 18092 atún Pack-3, 20221 yogur pack 6, 10382 leche brik, 30167 huevos, 3819 plátano, 4241 aceite). Van con `thumbnail_url = null`, para que el E2E no dependa de internet, y `search_name` normalizado a mano;
    - una categoría demo;
    - vincular «Pechuga de pollo» → 2787 y «Atún» (o el alimento de atún del seed) → 18092;
    - `vault.create_secret('http://kong:8000/functions/v1/mercadona-sync', 'mercadona_sync_url')`.
  - `.env.example`: `MERCADONA_WAREHOUSE=` (comentario: «código de almacén de tienda.mercadona.es; vacío = surtido por defecto») y `MERCADONA_FAKE=1` (local; nunca en `.env.production`).
  - `npm run db:types`.
- **GOTCHA**:
  - Con el cron en local y `MERCADONA_FAKE=1`, el seed y el modo falso conviven: el sync falso hace upsert de los mismos ids y no rompe los vínculos.
  - En producción hay que crear el secreto de Vault `mercadona_sync_url` (va en `CLAUDE.md`).
- **VALIDATE**: `npm run db:reset` + `npm run db:test`; los tipos compilan.

### Task 17: E2E `e2e/mercadona.spec.ts`
- **ACTION**: un spec nuevo en los proyectos `mobile-chrome` y `mobile-390-dark`.
- **IMPLEMENT**:
  1. Ticket con el PDF sintético de `e2e/fixtures`: la línea de pechuga enseña las propuestas; al elegir «Filetes pechuga de pollo» salen 520 g y el alimento vinculado; al importar, el stock lo tiene.
  2. Ficha de un alimento sin vínculo: buscar «yogur», elegir el pack 6, «Usar como formato de compra» crea la unidad y «Traer macros» con `page.route('**/world.openfoodfacts.org/**', …)` devuelve un JSON fijo, con la función en modo falso para el EAN; guardar y recargar mantiene el vínculo.
  3. Lista: la fila vinculada enseña el texto del producto y la foto alternativa (`Package`).
  4. Capturas a 390 px en claro y oscuro de las tres pantallas, en `test-results/shots-mercadona/`.
- **MIRROR**: `e2e/receipt.spec.ts` y `e2e/helpers.ts`.
- **GOTCHA**:
  - El E2E incrusta `.env.local` en el build: si queda un `vite preview` en el 4173, hay que pararlo.
  - Las funciones locales necesitan `supabase/functions/.env` con `MERCADONA_FAKE=1`; tras cambiarlo, parar y arrancar Supabase.
- **VALIDATE**: `npm run test:e2e` en verde en los dos proyectos.

### Task 18: Documentación
- **ACTION**: añadir a `CLAUDE.md` una viñeta «Mercadona (fase 11)» con:
  - la copia global `mercadona_products` (sin `household_id`, solo lectura, la escribe el sync) y que no hay precios;
  - el cron horario → `private.invoke_mercadona_sync` (sale pronto si todo está al día) → `mercadona-sync` (lotes de 25 categorías, 100 s, Vault `mercadona_sync_url` + `notifications_cron_secret`);
  - el EAN bajo demanda con `mercadona-product`, y OFF desde el navegador;
  - `MERCADONA_WAREHOUSE` (29580 → `<wh>`) y `MERCADONA_FAKE` con la red de seguridad `isLocalSupabaseUrl`;
  - el despliegue: `npx supabase functions deploy mercadona-sync mercadona-product`, los secretos y `select vault.create_secret('https://<ref>.supabase.co/functions/v1/mercadona-sync', 'mercadona_sync_url');`;
  - que `pg_trgm` va en `extensions`, con las llamadas cualificadas.
- **VALIDATE**: lectura.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `productGrams` bandeja | `kg, 0.52` | 520 | |
| `productGrams` atún Pack-3 | `0.24, drained 0.18` | 180 | ✓ |
| `productGrams` huevos | `ud, 24` | null | ✓ |
| `productFormatText` yogur | pack 6 × 0.125 | «Pack 6 × 125 g · 750 g» | |
| `productFormatText` aprox. | `approx true` | contiene «≈» | |
| `thumbnailUrl` ajena | `https://evil/x.jpg` | null | ✓ |
| `toProductRow` | producto con precios | sin claves de precio | ✓ |
| `toProductRow` | sin `display_name` | null | ✓ |
| `foodSubcategories` | árbol con raíz 26 | sin sus hijas | |
| `apiUrl` | `wh = 'x;drop'` | sin `&wh=` | ✓ |
| `parseOffMacros` | falta `fat_100g` | null | ✓ |
| `parseOffMacros` | macros con suma > 100 | null | ✓ |
| `chooseProduct` | línea a peso | gramos sin cambiar | ✓ |
| `chooseProduct` | producto vinculado | `foodId` del vinculado | |
| `importPayload` | con producto | `product_id` en la línea | |
| `matchReceipt` | línea nueva con propuesta vinculada | sugiere ese alimento | |

### Edge Cases Checklist
- [x] Búsqueda vacía o de 1 carácter → sin llamada
- [x] 200+ líneas → la RPC rechaza (el ticket ya limita a 200)
- [x] Producto sin peso (huevos) → no rellena gramos y el formato de compra queda deshabilitado
- [x] Concurrencia: el doble envío ya lo bloquea el candado C3 de la fase 8; el sync es idempotente (upsert)
- [x] Red caída en Mercadona, OFF o propuestas → mensajes y la app sigue
- [x] Permisos: authenticated no escribe en la copia; `import_receipt` no vincula alimentos de otra casa
- [x] Imagen rota u offline → icono alternativo

---

## Validation Commands

### Static Analysis
```bash
npm run typecheck
npm run lint
```
EXPECT: 0 errores de tipos; 0 errores de lint (los avisos antiguos se mantienen).

### Unit Tests
```bash
npx vitest run src/lib/mercadonaFormat.test.ts src/lib/mercadona.test.ts src/lib/openFoodFacts.test.ts supabase/functions/_shared/mercadona.test.ts src/lib/receipt
```

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: todo en verde y cobertura ≥ 80 % (hoy ≈ 97 %).

### Database Validation
```bash
npm run db:reset
npm run db:test
```
EXPECT: todas las pruebas pgTAP pasan, incluida `mercadona.test.sql`.

### Build
```bash
npm run build
```
EXPECT: el build pasa y el precache no crece de forma notable (no se precachean imágenes externas).

### E2E
```bash
npm run test:e2e
```

### Manual Validation
- [ ] Sync real en local (`MERCADONA_FAKE=0`, almacén de 29580): una llamada con curl copia unas 25 categorías y la búsqueda de «pechuga» devuelve productos con foto.
- [ ] En el móvil a 390 px, en claro y oscuro: ticket, ficha y lista con fotos reales.
- [ ] «Traer macros» con un producto que esté en OFF (p. ej. un yogur de Hacendado).

---

## Acceptance Criteria
- [ ] Las 18 tareas completadas
- [ ] Todos los comandos de validación pasan
- [ ] Tests nuevos escritos y en verde, cobertura ≥ 80 %
- [ ] Sin errores de tipos ni de lint
- [ ] Coincide con la UX (miniaturas, buscador en línea, foto alternativa) en claro y oscuro a 390 px
- [ ] Ningún precio guardado ni mostrado

## Completion Checklist
- [ ] RLS: la copia es de solo lectura para authenticated y no la ve anon
- [ ] RPC con `search_path = ''` y `pg_trgm` cualificado
- [ ] `import_receipt` v2 y `save_food` v4 copian íntegra la versión anterior
- [ ] Errores en `Result` y con mensajes en español
- [ ] Logs de las Edge Functions solo con `{ step, status|reason }`
- [ ] Sin hex sueltos; tokens de `DESIGN.md`
- [ ] `CLAUDE.md` actualizado

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Akamai bloquea las peticiones desde las Edge Functions en la nube (403), aunque desde un PC funcionan | M | A | Probarlo nada más desplegar (`get_logs` y la respuesta del sync). Si se bloquea: (a) añadir `User-Agent` y `Accept-Language` de navegador; (b) si sigue, un script local `scripts/sync-mercadona.mjs` que reutilice `_shared/mercadona.ts` y escriba con la clave de servicio desde el PC del usuario 1 una vez por semana. La app funciona igual con la copia que haya |
| La API cambia de forma o de rutas | M | M | Guardas de tipo que descartan lo malformado; el sync falla sin borrar nada; la app funciona sin propuestas (PRD: «Could», frágil) |
| `wh` de 29580 imposible de averiguar | B | B | Surtido por defecto sin `wh`; el formato y la foto casi no cambian entre almacenes |
| Términos de uso de Mercadona (API no oficial) | B | M | Uso personal de un hogar, 25 peticiones/h como mucho y solo cuando hay algo pendiente; sin precios ni redistribución |
| OFF sin el EAN o sin macros | A | B | Mensaje claro; los macros se escriben a mano como hoy |
| Hotlink de imgix: Mercadona ve la IP del móvil al cargar fotos | B | B | `referrerPolicy="no-referrer"`; aceptable para uso personal |
| Muchos `Food` construidos a mano en tests | A | B | `typecheck` los lista; añadir `mercadonaProduct: null` |
| Migración nueva (timestamp `20261115120000`) en conflicto con otra rama | B | B | No hay fases en paralelo (la 12 depende de la 10 y es posterior) |

## Notes
- La fase 11 era «Could» y frágil (PRD, Risks): todo es opcional en la UX y la app sigue funcionando sin la copia.
- La búsqueda trigram con descripciones del ticket («Q.BURGOS DESNATADO 6») acertará a medias. Por eso las propuestas son sugerencias y el buscador está siempre a mano.
- Rendimiento: ~4000 filas con índice GIN trigram, búsqueda en milisegundos.
- **Confidence**: 7/10. Lo incierto es Akamai en la nube, no el código.
