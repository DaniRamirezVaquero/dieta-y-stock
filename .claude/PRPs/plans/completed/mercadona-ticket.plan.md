# Plan: Ticket de Mercadona (fase 8 — lector del PDF, diccionario aprendido, ignorar y Web Share Target)

## Summary
Se sube (o se comparte desde Gmail) el PDF del ticket digital de Mercadona. El navegador saca el texto con pdf.js y un **parser puro** lo convierte en líneas de producto, que se cruzan con un **diccionario de equivalencias por hogar** (descripción del ticket → alimento + gramos por unidad, o «ignorar siempre»). La pantalla de revisión pide decidir solo las líneas nuevas. Al guardar, **una RPC atómica** registra el ticket (para que no se importe dos veces), aprende las equivalencias y mete cada línea en el stock como compra de la **lista de la compra de esa semana**, así que la sección Mercadona de Compra se marca sola. Los datos de pago no salen del parser.

## User Story
Como miembro de la casa, quiero subir o compartir el PDF del ticket de Mercadona y que la app reconozca lo comprado y lo meta en el stock, para no teclear la compra y que la lista de la semana se marque sola.

## Problem → Solution
Hoy lo de Mercadona se marca a mano en Compra o se añade uno a uno en Stock → leer el ticket, recordar cada descripción la primera vez y, desde la segunda, meter ≥ 90 % de las líneas sin tocar nada.

## Metadata
- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 8 — Ticket de Mercadona (en paralelo con 9 y 10; depende de 7a, ya fusionada)
- **Estimated Files**: ~22 (≈14 nuevos, ≈8 modificados)

---

## Decisiones de diseño (las dos primeras, confirmadas con el usuario el 12-11-2026)

1. **Ticket de referencia**: el PDF real del 24/10/2026 (`C:\Users\usuario\Downloads\20261024 Mercadona 127,72 €.pdf`, 1 página, 37 líneas, 127,72 €). **No se commitea**: lleva los últimos dígitos de la tarjeta y la autorización. En el repo va su texto anonimizado (ver «Fixture del ticket real»).
2. **Enlazado con la lista**: lo importado entra como `add_stock` con `kind 'purchase'` y `list_week` (lunes de la lista). Desmarcar en Compra lo deshace con `undo_purchase`, como una compra hecha a mano. La semana por defecto es la del ticket (`mondayOf(fecha)`), salvo si el ticket es de sábado o domingo, que pasa a la siguiente (compras de fin de semana para la semana que viene). En la revisión se puede elegir entre las dos semanas con un `Segmented`.
3. **Diccionario** (`receipt_aliases`): clave = descripción normalizada (`normalizeSearch` + espacios colapsados: `"pechuga 2 und"`). Cada entrada es **alimento + gramos por unidad del ticket** o **ignorar siempre**. Si el alimento se borra, su entrada se borra en cascada y la línea vuelve a salir como nueva.
4. **Cantidad**: `unidades × gramos por unidad`. Para líneas a peso (`0,856 kg`) los gramos salen del peso (`kg × 1000`) y la entrada solo guarda el alimento (`unit_grams` null). La propuesta de gramos por unidad sale del alimento: gramos de su unidad de compra (`purchase_unit_id`), si no su `purchase_step_g`, si no vacío (obligatorio rellenarlo).
5. **Tres decisiones por línea**: *meter en el stock* (recuerda la equivalencia), *ignorar siempre* (recuerda «ignorar»; droguería, limpieza…) y *saltar esta vez* (no se recuerda ni entra; es lo que queda si no se elige nada en una línea nueva).
6. **Sugerencia de alimento** para las líneas nuevas: coincidencia por palabras con el catálogo (pura, sin IA, sin API de Mercadona, que es la fase 11). Se propone preseleccionada con la etiqueta «Sugerido» y el usuario la confirma o cambia.
7. **Sitio**: el `default_location` del alimento. No se elige por línea (se puede mover luego desde Stock).
8. **Duplicados**: la tabla `receipts` guarda el código de la factura simplificada (`3212-016-412234`) con `unique (household_id, code)`. Un ticket repetido da «Este ticket ya está en el stock».
9. **Comprobación del total**: si la suma de importes no cuadra con `TOTAL (€)`, se avisa («Puede que falte alguna línea del ticket») sin bloquear. Es el detector de cambios de formato del PRD.
10. **Web Share Target**: el manifiesto declara `share_target` (POST multipart a `/stock/ticket/compartido`). Un script propio que importa el service worker generado (`workbox.importScripts`) guarda el PDF en Cache Storage y redirige con 303 a `/stock/ticket?compartido=1`. La pantalla lo recoge y lo borra. Se mantiene `generateSW`; ver «Alternatives».

---

## UX Design

Lectura obligatoria P0: `DESIGN.md` (tokens, Card, filas, Segmented, botones, avisos con calabaza) y `PRODUCT.md` (voz: tuteo breve, los botones nombran la acción).

### Before
```
┌ Stock ─────────────── [+] ┐      ┌ Compra ──────────────────┐
│ [Despensa|Nevera|Congel.] │      │ Mercadona                │
│ Cerrados                  │      │ ☐ Atún al natural  2 latas│
│  Pechuga de pollo  500 g  │      │ ☐ Canónigos       1 bolsa │  ← todo a mano
└───────────────────────────┘      └──────────────────────────┘
```

### After
```
┌ Stock ───────────── [🧾][+] ┐   ← icono «Leer ticket de Mercadona»
└────────────────────────────┘

┌ ‹ Stock ───────────────────┐
│ Ticket de Mercadona        │  (display)
│ ┌ Card ──────────────────┐ │
│ │ Sube el ticket         │ │
│ │ El PDF del ticket      │ │
│ │ digital, del correo.   │ │
│ │ [⬆ Elegir PDF]         │ │  primario
│ │ Desde Gmail: Compartir │ │
│ │ → Dieta y Stock.       │ │  muted
│ └────────────────────────┘ │
└────────────────────────────┘

┌ ‹ Stock ───────────────────┐
│ Revisa el ticket           │
│ Vie 24 oct · 37 líneas     │
│ ⚠ Puede que falte alguna…  │  aviso calabaza, solo si no cuadra
│ Lista de la compra         │
│ [Sem. 20–26 oct|27 oct–2 nov]│
│ Nuevas (12)                │  section
│ ┌ PECHUGA 2 UND      ×1 ─┐ │  fila-recipiente
│ │ Alimento [Pechuga de ▾]│ │  badge «Sugerido»
│ │ g por unidad [450  ]   │ │
│ │ = 450 g · Nevera       │ │  muted, tabular-nums
│ │ [Ignorar siempre]      │ │  outline
│ └────────────────────────┘ │
│ Reconocidas (20)           │
│ ┌ ATUN CLARO NATURAL ×2 ─┐ │
│ │ Atún al natural · 104 g│ │  [Cambiar]
│ └────────────────────────┘ │
│ ▸ Ignoradas (5)            │  <details>, cada una con [Meter en el stock]
│ [Añadir 30 al stock]       │  primario, abajo
└────────────────────────────┘

┌ Card ──────────────────────┐
│ Ticket añadido             │
│ 30 productos al stock ·    │
│ 5 ignorados · 2 saltados   │
│ [Ver la lista] [Ver stock] │
└────────────────────────────┘
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Cabecera de Stock | Solo `+` | `ReceiptText` «Leer ticket de Mercadona» + `+` | Botones de icono 44×44 con `aria-label` |
| `/stock/ticket` | — | Subir → leer → revisar → guardar → resumen | Un único primario por recipiente |
| Línea nueva | — | Alimento (`SelectField`) + g por unidad (`Field`, `inputMode="decimal"`) + «Ignorar siempre» | Sin decisión = saltar esta vez |
| Línea reconocida | — | Compacta; «Cambiar» la abre como una nueva | Cambiar reescribe la equivalencia |
| Línea ignorada | — | Dentro de `<details>` «Ignoradas (n)»; «Meter en el stock» la reabre | Así se corrige un «ignorar» por error sin otra pantalla |
| Compartir desde Gmail | — | La PWA instalada aparece en «Compartir»; abre la revisión | Solo Android con la app instalada |
| Compra (Mercadona) | Marcar a mano | Las filas importadas salen marcadas | Por `list_week`; desmarcar deshace |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 142-303 | Tokens, Card, filas, Segmented, avisos, zonas táctiles |
| P0 | `PRODUCT.md` | all | Voz y textos |
| P0 | `supabase/migrations/20261111130000_stock.sql` | all | `add_stock` (validaciones, `list_week`), patrón RPC `security definer`, revokes/grants |
| P0 | `src/lib/documentText.ts` | all | pdf.js en el navegador y `linesFromTextItems` (se reutiliza) |
| P0 | `src/lib/stock.ts` | all | `addStock`, `StockEntry`, patrón `Result` y errores |
| P0 | `src/pages/stock/AddStockPage.tsx` | all | Formulario de stock, `SelectField`, `Field`, errores por campo, `focusInvalid` |
| P0 | `src/pages/diets/import/UploadCard.tsx` | all | Tarjeta de subida: `input[type=file]` oculto, estados, foco, aviso calabaza |
| P1 | `src/pages/stock/useStockData.ts` | all | Carga de stock + catálogo (se reutiliza `fetchFoods`) |
| P1 | `src/pages/stock/StockPage.tsx` | 1-110 | Cabecera con `action`, donde va el nuevo botón |
| P1 | `src/lib/catalogErrors.ts` | all | `KNOWN_ERRORS`: añadir claves nuevas |
| P1 | `src/lib/text.ts` | 1-13 | `normalizeSearch` (clave del diccionario y sugerencias) |
| P1 | `src/lib/dates.ts` | 1-80 | `mondayOf`, `addDays`, `isoWeekday`, `formatWeekRange`, `formatDayLong` |
| P1 | `src/lib/purchaseRounding.ts` | 1-60 | `purchaseFormat`: de aquí sale la propuesta de gramos por unidad |
| P1 | `src/lib/shoppingWeek.ts` | 70-80 | `loadShoppingStock` / `fetchWeekPurchases`: lo que hace que la lista marque |
| P1 | `supabase/tests/stock_rls.test.sql` | 1-60 | Montaje pgTAP (usuarios, `pg_temp.login`, casas A y C) |
| P1 | `e2e/stock.spec.ts`, `e2e/diets-upload.spec.ts`, `e2e/helpers.ts` | all | E2E, `setInputFiles`, `SHOTS_DIR` |
| P2 | `vite.config.ts` | all | Manifiesto PWA, `globIgnores` |
| P2 | `supabase/seed.sql` | final | Dónde ampliar el seed |
| P2 | `.claude/PRPs/plans/completed/importacion-gemini.plan.md` | 714 | Cómo se generó a mano `e2e/fixtures/dieta-corta.pdf` |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| Web Share Target | https://developer.chrome.com/docs/capabilities/web-apis/web-share-target | `share_target` con `method: "POST"`, `enctype: "multipart/form-data"`, `params.files: [{ name, accept }]`. El service worker atiende el POST (`event.request.formData()`) y responde `Response.redirect(url, 303)`. Solo funciona con la PWA **instalada** (Android Chrome). |
| vite-plugin-pwa generateSW | https://vite-pwa-org.netlify.app/guide/ | `workbox.importScripts: ['share-target.js']` mete el script al principio del SW generado. Los archivos de `public/` se copian tal cual a `dist/`. `manifest.share_target` está en el tipo `ManifestOptions`. |
| Workbox router | https://developer.chrome.com/docs/workbox/modules/workbox-routing | Las rutas de Workbox son GET por defecto: un POST no lo recoge el precache ni el `navigateFallback`, así que no choca con el `fetch` propio. |

KEY_INSIGHT: pdf.js entrega en este ticket un fragmento vacío con `hasEOL: true` al principio de cada línea y espacios como fragmentos sueltos; `linesFromTextItems` deja líneas limpias con una línea vacía entre cada una.
APPLIES_TO: Task 2 (parser).
GOTCHA: el parser parte por `\n`, recorta y descarta las vacías; no cuenta con columnas por coordenada X.

---

## Fixture del ticket real (texto anonimizado)

Texto que da `linesFromTextItems` + `normalize` sobre el PDF real, con las líneas vacías quitadas, el código de factura y la tarjeta cambiados y las líneas de autorización quitadas. Guardarlo tal cual en `src/lib/receipt/fixtures/mercadona-2026-10-24.txt` (UTF-8):

```
MERCADONA, S.A. A-46103834
CL FICTICIA
00000 PUEBLO
TELÉFONO: 900000000
24/10/2026 20:00 OP: 0000000
FACTURA SIMPLIFICADA: 0000-000-000001
Cnt. Descripción P. Unit Importe
1 PECHUGA 2 UND 5,15
1 PAN TOST INT ESPELTA 1,50
1 ESPARRAGO VERDE TROC 2,55
2 ATUN CLARO NATURAL 4,20 8,40
1 GAMBA PELADA CRUDA 4,90
1 CANÓNIGOS 1,20
1 DIVERTIDA CHOC LECHE 1,80
1 COPOS DE MAIZ 0% 1,50
2 QUESO RALLADO PIZZA 1,60 3,20
1 Q.BURGOS DESNATADO 6 1,70
1 TORTILLA AVENA 6 UN 1,85
1 REMOLACHA EN TIRAS 1,35
1 +PROTEÍNAS COCO 1,50
1 PORCIÓN SALMÓN 9,38
2 COLAS GAMBÓN PELADAS 6,15 12,30
1 ZANAHORIA 500 G 0,80
2 SEPIA LIMP TROCEADA 5,90 11,80
1 RELLENO KEBAB POLLO 3,15
1 PECHUGA PAVO 92% 2,85
1 M. PAVO ACEITUNAS 1,50
1 YOGUR GRIEGO LIGERO 1,45
1 + PROTEÍNAS FRESA 1,50
3 FONT NATURA 8L 0,95 2,85
1 PREP.LACTEO OMEGA 3 11,34
1 QUINOA BLANCA/ROJA 1,45
2 DEO ROLL.ON HOMBRE 2,30 4,60
1 ROLLO HOGAR DOBLE 2,30
1 HIGIENICO DOBLE ROLL 4,60
1 RESERVA LONCHAS 4,50
1 LA CIGALA SABOR 2,45
1 RESERVA LONCHAS 4,50
1 GARBANZA 1,35
1 POVIDONA YODADA 2,00
1 LENTEJA COCIDA 0,90
1 APOSITO CLASSIC 0,95
1 SALSA BARBACOA 1,15
1 MARGARINA LIGERA 1,45
TOTAL (€) 127,72
TARJETA BANCARIA 127,72
IVA BASE IMP. (€) CUOTA (€) TOTAL (€)
4% 18,94 0,76 19,70
10% 87,75 8,77 96,52
21% 9,50 2,00 11,50
TOTAL 116,19 11,53 127,72
TARJ. BANCARIA: **** **** **** 0000
Importe: 127,72 € DEBIT MASTERCARD
SE ADMITEN DEVOLUCIONES CON TICKET
```

Datos comprobados el 12-11-2026: 37 líneas de producto, 36 descripciones distintas (`RESERVA LONCHAS` sale dos veces), suma de importes = 12772 céntimos = `TOTAL (€)`. **El ticket real no tiene productos a peso**; el formato a peso de abajo es el conocido de tickets públicos y no está verificado:

```
1 PLATANO
0,856 kg 2,09 €/kg 1,79
```

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/lib/stock.ts:1-40 — módulos en src/lib con camelCase, tipos en PascalCase, payload snake_case para la RPC
export type StockEntry = | { kind: 'purchase' | 'entry'; foodId: string; quantity: number; location: StorageLocation; opened?: boolean; listWeek?: string } | ...
function entryPayload(entry: StockEntry) { /* camelCase → snake_case, solo los campos que aplican */ }
```

### ERROR_HANDLING
```ts
// SOURCE: src/lib/stock.ts:106-109 y src/lib/catalogErrors.ts:7-14
export async function addStock(householdId: string, entry: StockEntry): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('add_stock', { hid: householdId, entry: entryPayload(entry) })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data, error: null }
}
// Las RPC lanzan claves cortas ('not_member', 'invalid_stock') que KNOWN_ERRORS traduce a español.
```
Lectura de archivos: `src/lib/documentText.ts:79-102`: `try { … } catch { return failure(READ_FAILED) }`, mensajes en constantes al principio del módulo, `Result<T>` en vez de excepciones.

### LOGGING_PATTERN
No hay logging en el cliente (ni `console.*`, lo prohíbe el lint y la regla del proyecto). Los errores llegan al usuario como `Result.error.message`.

### REPOSITORY_PATTERN (tabla + RLS + RPC)
```sql
-- SOURCE: supabase/migrations/20261111130000_stock.sql:20-38, 85-96, 112-127, 290-303
create table public.stock_items ( id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade, …,
  constraint stock_items_household_id_key unique (household_id, id),
  constraint stock_items_food_fkey foreign key (household_id, food_id) references public.foods (household_id, id) on delete cascade, …);
alter table public.stock_items enable row level security;
create policy "Miembros ven el stock" on public.stock_items for select to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.stock_items … from anon, authenticated;
grant select on public.stock_items … to authenticated;
create function public.add_stock(hid uuid, entry jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$ … if not (select private.is_household_member(hid)) then raise exception 'not_member'; end if; …
revoke execute on function public.add_stock(uuid, jsonb) from public, anon;
grant execute on function public.add_stock(uuid, jsonb) to authenticated;
```

### SERVICE_PATTERN (lógica pura + orquestación en la pantalla)
`CLAUDE.md`: «la importación de dietas es lógica pura en `src/lib/diet*.ts` y `ImportDietPage` solo orquesta». Igual aquí: `src/lib/receipt/*.ts` puro y testeado; la pantalla solo junta estado y llama.

### TEST_STRUCTURE
```ts
// SOURCE: src/lib/stock.test.ts:1-22 — mock de supabase con vi.hoisted
const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))
…
beforeEach(() => { from.mockReset(); rpc.mockReset() })
describe('fetchStock', () => { it('mapea las filas de la vista y convierte la cantidad a número', async () => { … }) })
```
pgTAP: `supabase/tests/stock_rls.test.sql:1-40` (`begin; select plan(N);` usuarios en `auth.users`, `pg_temp.login(uid)`, casa A con dos miembros y casa C intrusa, `set_config('test.x', …)`).

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261113120000_receipts.sql` | CREATE | `receipts`, `receipt_aliases`, RLS, RPC `import_receipt` |
| `supabase/tests/receipts_rls.test.sql` | CREATE | RLS, RPC, aislamiento entre casas, duplicados |
| `supabase/seed.sql` | UPDATE | Equivalencias demo en «Casa Demo» |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/documentText.ts` | UPDATE | Exportar `readPdfText(file, maxPages)` para reutilizarlo |
| `src/lib/receipt/parseReceipt.ts` (+ `.test.ts`) | CREATE | Parser puro del texto del ticket |
| `src/lib/receipt/fixtures/mercadona-2026-10-24.txt` | CREATE | Texto anonimizado del ticket real |
| `src/lib/receipt/receiptFile.ts` (+ `.test.ts`) | CREATE | PDF → texto → `ParsedReceipt`, errores propios |
| `src/lib/receipt/receiptMatch.ts` (+ `.test.ts`) | CREATE | Cruce con el diccionario, sugerencias, gramos, semana, payload |
| `src/lib/receipt/receipts.ts` (+ `.test.ts`) | CREATE | `fetchReceiptAliases`, `importReceipt` (Supabase) |
| `src/lib/receipt/sharedTicket.ts` (+ `.test.ts`) | CREATE | Leer y borrar el PDF compartido de Cache Storage |
| `public/share-target.js` | CREATE | Manejador del POST del Web Share Target en el SW |
| `src/lib/receipt/shareTarget.test.ts` | CREATE | Test del script anterior con un `self` falso |
| `vite.config.ts` | UPDATE | `share_target` en el manifiesto + `workbox.importScripts` |
| `src/lib/catalogErrors.ts` | UPDATE | `receipt_already_imported`, `invalid_receipt` |
| `src/routes/paths.ts`, `src/routes/router.tsx` | UPDATE | `/stock/ticket` |
| `src/pages/stock/ReceiptPage.tsx` (+ `.test.tsx`) | CREATE | Orquesta subir → revisar → guardar → resumen |
| `src/pages/stock/ReceiptUploadCard.tsx` | CREATE | Tarjeta de subida |
| `src/pages/stock/ReceiptLineRow.tsx` | CREATE | Fila de una línea (nueva / reconocida / ignorada) |
| `src/pages/stock/StockPage.tsx` (+ test) | UPDATE | Botón «Leer ticket de Mercadona» |
| `e2e/fixtures/ticket-mercadona.pdf`, `e2e/fixtures/ticket-mercadona-2.pdf` | CREATE | PDF sintéticos pequeños para el E2E |
| `e2e/receipt.spec.ts` | CREATE | Flujo completo + 2.º ticket reconocido solo + lista marcada |
| `CLAUDE.md` | UPDATE | Nota de la fase 8 |

## NOT Building

- Leer Gmail o el correo automáticamente (fuera del MVP según el PRD).
- La API no oficial de Mercadona (fase 11) ni IA para mapear líneas.
- Pantalla de gestión del diccionario: se corrige desde la propia revisión (Cambiar / Meter en el stock).
- Crear alimentos desde la revisión: si no existe, se salta o se ignora; la próxima vez sale como nueva.
- Historial de tickets, deshacer un ticket entero o guardar las líneas del ticket.
- Precios, gasto o IVA. Nunca se guarda nada de la sección de pago (tarjeta, AUT, AID).
- Sitio distinto por línea (se usa el del alimento).
- Tickets de otras tiendas, tickets en papel o escaneados (sin texto) ni OCR.
- Modo offline: el PDF compartido se guarda en caché solo para pasarlo a la pantalla.

---

## Step-by-Step Tasks

### Task 1: Migración `20261113120000_receipts.sql`
- **ACTION**: crear las tablas, la RLS y la RPC.
- **IMPLEMENT**:
  ```sql
  -- Fase 8: ticket de Mercadona. receipts evita importar dos veces el mismo ticket; receipt_aliases es el
  -- diccionario aprendido (descripción del ticket → alimento + gramos por unidad, o ignorar siempre).
  -- Dato compartido de la casa: lo leen los miembros y solo se escribe con import_receipt.
  create table public.receipts (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households (id) on delete cascade,
    -- Código de la factura simplificada; nada de la sección de pago.
    code text not null check (length(code) between 1 and 40),
    purchased_on date not null,
    user_id uuid,  -- sin FK a auth.users, como stock_movements
    created_at timestamptz not null default now(),
    constraint receipts_household_code_key unique (household_id, code)
  );
  create table public.receipt_aliases (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households (id) on delete cascade,
    alias text not null check (length(alias) between 1 and 60),
    food_id uuid,
    unit_grams numeric(7,1) check (unit_grams > 0 and unit_grams <= 50000),
    ignored boolean not null default false,
    updated_at timestamptz not null default now(),
    constraint receipt_aliases_household_alias_key unique (household_id, alias),
    -- En cascada: borrar el alimento borra la equivalencia y la línea vuelve a salir como nueva.
    constraint receipt_aliases_food_fkey foreign key (household_id, food_id)
      references public.foods (household_id, id) on delete cascade,
    constraint receipt_aliases_target check (ignored = (food_id is null)),
    constraint receipt_aliases_ignored_no_grams check (not ignored or unit_grams is null)
  );
  ```
  Índices: la `unique (household_id, …)` ya sirve de índice para filtrar por casa en las dos tablas; añadir `create index receipt_aliases_food_idx on public.receipt_aliases (household_id, food_id) where food_id is not null;` (para la cascada).
  RLS activada en las dos, política SELECT `to authenticated using ((select private.is_household_member(household_id)))`, `revoke all … from anon, authenticated; grant select … to authenticated;` (nadie escribe directamente).
  RPC `public.import_receipt(hid uuid, receipt jsonb) returns uuid`, `language plpgsql security definer set search_path = ''`. `receipt` = `{ code, purchased_on, list_week, lines: [{ alias, action: 'stock'|'ignore'|'skip', food_id?, unit_grams?, quantity? }] }`:
  1. `not_member` si no es miembro.
  2. Parsear con un bloque `begin … exception when others then raise exception 'invalid_receipt'; end;` (como `add_stock`). `invalid_receipt` si: código vacío, `purchased_on` null, `list_week` null o que no sea lunes, `lines` que no sea array o tenga más de 200 elementos, alias vacío o > 60, acción desconocida, `stock` sin `food_id` o sin `quantity`, o alias repetidos en el mismo ticket.
  3. `insert into public.receipts … on conflict (household_id, code) do nothing returning id`; si no devuelve id → `raise exception 'receipt_already_imported'`.
  4. Por cada línea `ignore`: upsert del alias con `food_id null, unit_grams null, ignored true, updated_at now()` (`on conflict (household_id, alias) do update`).
  5. Por cada línea `stock`: comprobar `exists (select 1 from public.foods f where f.id = food and f.household_id = hid)` → si no, `not_found`. Upsert del alias con `food_id`, `unit_grams` (puede ser null en las líneas a peso) e `ignored false`. Después `perform public.add_stock(hid, jsonb_build_object('food_id', food, 'quantity', quantity, 'location', (select default_location from public.foods …), 'kind', 'purchase', 'list_week', week))`, que ya valida cantidad (> 0, ≤ 100000) y semana.
  6. `skip`: no hace nada (solo cuenta en la validación).
  7. Devolver el id del ticket. Todo en la misma transacción: si una línea falla, no queda nada.
  `revoke execute … from public, anon; grant execute … to authenticated;`
- **MIRROR**: REPOSITORY_PATTERN.
- **GOTCHA**: `add_stock` es `security definer` y comprueba `is_household_member(hid)` con `auth.uid()`: dentro de otra función `security definer`, `auth.uid()` sigue siendo el del JWT, así que funciona. No usar `on delete restrict` (rompe la cascada del hogar, ver `CLAUDE.md`). El alias es texto ya normalizado por el cliente; la RPC no normaliza, solo valida la longitud.
- **VALIDATE**: `npm run db:reset` sin errores.

### Task 2: Tests pgTAP `supabase/tests/receipts_rls.test.sql`
- **ACTION**: crear el test mirando `stock_rls.test.sql` (casa A con dos miembros, casa C intrusa, `pg_temp.food`).
- **IMPLEMENT** (al menos): RLS activada en las dos tablas; `authenticated` no tiene insert/update/delete; un miembro de A importa un ticket con una línea `stock`, una `ignore` y una `skip` → 1 receipt, 2 aliases, 1 `stock_items` con `list_week` y `kind 'purchase'`; la pareja (otro miembro) ve el ticket y los alias; el intruso no ve nada (`count = 0`); el intruso no puede importar en la casa A (`throws_ok … 'not_member'`); repetir el código → `receipt_already_imported`; `food_id` de la casa C desde A → `not_found` y no queda receipt (atomicidad); `list_week` en martes → `invalid_receipt`; alias repetido → `invalid_receipt`; reimportar con otro código cambiando una línea de ignorar a alimento actualiza el alias (`ignored false`); borrar el alimento borra su alias; `undo_purchase` deshace un envase importado.
- **VALIDATE**: `npm run db:test` en verde.

### Task 3: Seed y tipos
- **ACTION**: al final de la función del seed (antes del `set_config('request.jwt.claims', '', false)`), insertar en `receipt_aliases` de «Casa Demo» unas equivalencias demo: `'pechuga 2 und'` → «Pechuga de pollo» 450 g; `'atun claro natural'` → «Atún al natural» 52 g (su unidad «lata» del catálogo inicial); `'canonigos'` → «Canónigos» 100; `'higienico doble roll'` y `'deo roll.on hombre'` → ignoradas. Inserción directa (el seed corre como postgres), resolviendo `food_id` por `lower(name)` como el resto del seed. Después `npm run db:types`.
- **GOTCHA**: confirmar los nombres exactos del catálogo inicial en `20261101130100_starter_catalog.sql` («Pechuga de pollo», «Atún al natural», «Canónigos» existen). Las claves van normalizadas: minúsculas, sin tildes, espacios colapsados, igual que `receiptAlias()` (Task 5).
- **VALIDATE**: `npm run db:reset` y `git diff src/types/database.ts` muestra `receipts`, `receipt_aliases` e `import_receipt`.

### Task 4: Parser `src/lib/receipt/parseReceipt.ts`
- **ACTION**: función pura `parseReceipt(text: string): Result<ParsedReceipt>`.
- **IMPLEMENT**:
  ```ts
  export type ReceiptLine = {
    description: string      // tal cual en el ticket, sin espacios dobles: «PECHUGA 2 UND»
    count: number            // unidades (Cnt.); 1 en las líneas a peso
    weightKg: number | null  // solo en las líneas a peso
    amountCents: number      // importe de la línea
  }
  export type ParsedReceipt = {
    code: string             // «3212-016-412234»
    purchasedOn: string      // ISO «2026-10-24»
    totalCents: number
    lines: ReceiptLine[]     // ya agrupadas por descripción (se suman count, weightKg e importe)
    totalMatches: boolean    // suma de importes === totalCents
    unreadable: string[]     // líneas de la zona de productos que no se han entendido
  }
  ```
  - Partir por `\n`, `trim`, colapsar espacios (`/\s+/g → ' '`), descartar vacías.
  - No es Mercadona (`!/MERCADONA/i` en las 5 primeras líneas) → `failure(NOT_MERCADONA)`.
  - Fecha: `/(\d{2})\/(\d{2})\/(\d{4})\s+\d{2}:\d{2}/` → ISO; validar con `isValidISODate`. Sin fecha → `failure(NO_DATE)`.
  - Código: `/FACTURA SIMPLIFICADA:\s*([0-9-]+)/i`. Sin código → `failure(NO_CODE)`.
  - Zona de productos: desde la línea siguiente a la cabecera `^Cnt\.` hasta la primera línea `^TOTAL\b` (sin incluirla). El total sale de esa línea: `/^TOTAL \(€\) (\d+,\d{2})$/`.
  - Línea de producto: `/^(\d{1,3}) (.+?) (\d{1,4},\d{2})(?: (\d{1,4},\d{2}))?$/` → si hay 4.º grupo, el 3.º es el precio unitario y el 4.º el importe; si no, el 3.º es el importe.
  - Línea a peso: si una línea cumple `/^(\d{1,3}) (.+)$/` sin precio y la siguiente cumple `/^(\d+,\d{3}) kg (\d+,\d{2}) €\/kg (\d+,\d{2})$/`, es un producto a peso (`count 1`, `weightKg`, importe del 3.er grupo) y se consumen las dos.
  - Lo demás de la zona → `unreadable`.
  - Cero productos → `failure(NO_LINES)`.
  - Agrupar por `description` (mismo texto exacto) manteniendo el orden de aparición.
  - Importes con enteros en céntimos (`'12,30' → 1230`), nunca `float`.
  - **Nada después de `TOTAL`**: ni tarjeta ni AUT ni el desglose de IVA llegan al resultado.
  - Mensajes (constantes al principio, como `documentText.ts`): `NOT_MERCADONA = 'Esto no parece un ticket de Mercadona. Sube el PDF del ticket digital.'`, `NO_LINES = 'No hemos encontrado productos en el ticket. Puede que Mercadona haya cambiado el formato: añade la compra a mano desde Stock.'`, `NO_DATE`/`NO_CODE` = `'No hemos podido leer la fecha o el número del ticket. Añade la compra a mano desde Stock.'`.
- **MIRROR**: ERROR_HANDLING (`Result`, constantes de mensaje).
- **IMPORTS**: `failure`, `success`, `type Result` de `@/lib/result`; `isValidISODate` de `@/lib/dates`.
- **GOTCHA**: hay descripciones que acaban en cifra (`Q.BURGOS DESNATADO 6`, `PREP.LACTEO OMEGA 3`, `ZANAHORIA 500 G`) y otras que empiezan por `+` o con `%`: por eso el precio exige `,\d{2}` y la descripción es perezosa. `PECHUGA 2 UND` debe salir con `count 1` y descripción entera.
- **VALIDATE**: tests de la Task 4b.

### Task 4b: Tests del parser `parseReceipt.test.ts`
- Leer el fixture con `readFileSync(new URL('./fixtures/mercadona-2026-10-24.txt', import.meta.url), 'utf8')` (en Vitest con happy-dom funciona `node:fs`; si no, `?raw` de Vite: `import ticket from './fixtures/mercadona-2026-10-24.txt?raw'`, que es lo preferido).
- Casos: fixture real → `code '0000-000-000001'`, `purchasedOn '2026-10-24'`, `totalCents 12772`, 36 líneas, `totalMatches true`, `unreadable []`; `ATUN CLARO NATURAL` → `count 2, amountCents 840`; `PECHUGA 2 UND` → `count 1`; `RESERVA LONCHAS` → `count 2, amountCents 900`; `FONT NATURA 8L` → `count 3`; ninguna línea contiene `TARJ`, `****` ni `MASTERCARD`; el resultado serializado (`JSON.stringify`) no contiene `0000` de la tarjeta (solo el del código) ni `Importe:`.
- Texto con el formato `\n\n` entre líneas (como sale de pdf.js) → mismo resultado.
- Línea a peso sintética → `weightKg 0.856`, `amountCents 179`.
- Ticket con una línea quitada → `totalMatches false`.
- Línea rara en la zona → va a `unreadable`.
- Sin «MERCADONA», sin fecha, sin código, sin productos → cada error.

### Task 5: Cruce y sugerencias `src/lib/receipt/receiptMatch.ts`
- **ACTION**: funciones puras.
- **IMPLEMENT**:
  ```ts
  export type ReceiptAlias = { alias: string; foodId: string | null; unitGrams: number | null; ignored: boolean }
  export type LineDecision =
    | { action: 'stock'; foodId: string; unitGrams: number | null }  // unitGrams null solo en líneas a peso
    | { action: 'ignore' }
    | { action: 'skip' }
  export type MatchedLine = {
    key: string                       // = alias
    line: ReceiptLine
    status: 'new' | 'known' | 'ignored'
    suggestedFoodId: string | null    // solo en las nuevas
    decision: LineDecision            // decisión inicial
  }
  export function receiptAlias(description: string): string  // normalizeSearch + colapsar espacios
  export function matchReceipt(lines: ReceiptLine[], aliases: ReceiptAlias[], foods: Food[]): MatchedLine[]
  export function suggestFood(description: string, foods: Food[]): Food | null
  export function defaultUnitGrams(food: Food): number | null  // unidad de compra → purchaseStepG → null
  export function lineGrams(line: ReceiptLine, decision: LineDecision): number | null  // weightKg*1000 o count*unitGrams, redondeo a 2 decimales
  export function defaultListWeek(purchasedOn: string): string // sáb/dom → lunes siguiente; si no, mondayOf
  export function recognizedShare(matched: MatchedLine[]): number // (known + ignored) / total, para el criterio ≥ 90 %
  export function importPayload(receipt: ParsedReceipt, matched: MatchedLine[], decisions: Map<string, LineDecision>, listWeek: string)
  ```
  - `known`: el alias existe con `foodId` y el alimento sigue en `foods` → decisión `stock` con sus gramos. `ignored`: alias con `ignored` → `ignore`. `new`: el resto (incluido un alias cuyo alimento ya no está) → `stock` con la sugerencia y `defaultUnitGrams` si hay sugerencia; si no, `skip`.
  - `suggestFood`: palabras de la descripción normalizadas, quitando números, `und`, `un`, `g`, `kg`, `l` y palabras de < 3 letras; cada palabra puntúa si algún token del nombre del alimento empieza por sus 4 primeras letras (o la palabra entera si es más corta). Gana el alimento con más palabras coincidentes; empate → el de nombre más corto; mínimo 1 coincidencia; los `isStaple` y los que no sean de Mercadona **no se excluyen** (puede comprarse cualquier cosa en Mercadona), pero en empate gana el de `store === 'mercadona'`.
  - `importPayload`: snake_case para la RPC: `{ code, purchased_on, list_week, lines: [{ alias, action, food_id?, unit_grams?, quantity? }] }`, con `quantity = lineGrams(...)`. Una decisión `stock` sin gramos válidos no llega aquí: la pantalla lo impide antes.
- **IMPORTS**: `normalizeSearch` de `@/lib/text`; `mondayOf`, `addDays`, `isoWeekday` de `@/lib/dates`; `type Food` de `@/lib/foods`.
- **GOTCHA**: `defaultUnitGrams` busca la unidad con `food.units.find((u) => u.id === food.purchaseUnitId)?.grams`. No reutilizar `roundPurchase`: aquí no se redondea, se multiplica.
- **VALIDATE**: tests: con los alias del seed el fixture da `known` en «PECHUGA 2 UND» (450 g × 1), `ATUN CLARO NATURAL` (2 × unidad), `ignored` en droguería; sin alias, «GAMBA PELADA CRUDA» sugiere «Gambas peladas», «CANÓNIGOS» sugiere «Canónigos», «ATUN CLARO NATURAL» sugiere «Atún al natural», «POVIDONA YODADA» no sugiere nada; alias de un alimento borrado → `new`; `defaultListWeek('2026-10-24')` (sábado, comprobado) → `'2026-10-26'`, un miércoles → su lunes; `recognizedShare` = 1 tras aplicar las decisiones de la primera importación; `importPayload` omite `food_id` en `ignore`/`skip`.

### Task 6: Lectura del archivo `src/lib/receipt/receiptFile.ts` y `documentText.ts`
- **ACTION**: en `documentText.ts`, convertir `pdfText` en `export async function readPdfText(file: File, maxPages: number): Promise<Result<string>>` (el mensaje de demasiadas páginas pasa a ser responsabilidad del que llama: devolver un `failure` con una clave interna o un parámetro `tooManyPagesMessage`; elegir lo más simple, p. ej. `readPdfText(file, { maxPages, tooManyPages })`). `extractDocumentText` sigue igual por fuera (sus tests no deben cambiar).
- **IMPLEMENT** `readReceiptFile(file: File): Promise<Result<ParsedReceipt>>`: solo PDF (`.pdf` o `application/pdf`; si no, «Sube el PDF del ticket.»), ≤ 2 MB («El archivo es demasiado grande para ser un ticket.»), ≤ 3 páginas; `readPdfText` → `normalize` → `parseReceipt`. Texto vacío → «Este PDF no tiene texto. Sube el ticket digital que llega por correo, no una foto.». Excepción de pdf.js → «No hemos podido leer el archivo. Vuelve a descargar el ticket del correo.».
- **GOTCHA**: pdf.js se importa dinámicamente (ya lo hace `pdfText`); no lo importes de forma estática o entra en el precache (ver `globIgnores`). Comprobar el tamaño del precache en `npm run build`.
- **VALIDATE**: test con `vi.mock('pdfjs-dist', …)` como el de `documentText.test.ts` (copiar su forma de simular `getDocument`), con los fragmentos del ticket real (cada línea con un fragmento vacío `hasEOL: true` delante) → `parseReceipt` da 36 líneas. Los tests existentes de `documentText.test.ts` siguen en verde.

### Task 7: Acceso a datos `src/lib/receipt/receipts.ts` y errores
- **IMPLEMENT**:
  ```ts
  export async function fetchReceiptAliases(householdId: string): Promise<Result<ReceiptAlias[]>>
  // from('receipt_aliases').select('alias, food_id, unit_grams, ignored').eq('household_id', householdId) → LOAD_FAILED si falla; unit_grams a Number
  export async function importReceipt(householdId: string, payload: ImportPayload): Promise<Result<string>>
  // rpc('import_receipt', { hid, receipt: payload }) → catalogErrorMessage(error, SAVE_FAILED)
  ```
  En `catalogErrors.ts` añadir a `KNOWN_ERRORS`: `['receipt_already_imported', 'Este ticket ya está en el stock.']`, `['invalid_receipt', 'Hay líneas del ticket que no encajan. Revísalas e inténtalo de nuevo.']`.
- **MIRROR**: `src/lib/stock.ts` y su test.
- **VALIDATE**: tests con el mock de `supabase` (mapeo, error de carga, payload enviado tal cual, error conocido traducido).

### Task 8: Web Share Target
- **ACTION**: `public/share-target.js` (JS plano, sin módulos) + `vite.config.ts` + `src/lib/receipt/sharedTicket.ts`.
- **IMPLEMENT**:
  ```js
  // public/share-target.js — lo importa el service worker de Workbox (vite.config.ts → workbox.importScripts).
  // Recibe el PDF que se comparte desde otra app (Web Share Target), lo deja en Cache Storage y abre la revisión.
  const SHARE_PATH = '/stock/ticket/compartido'
  const SHARE_CACHE = 'ticket-compartido'
  const SHARED_KEY = '/ticket-compartido.pdf'
  self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url)
    if (event.request.method !== 'POST' || url.pathname !== SHARE_PATH) return
    event.respondWith((async () => {
      try {
        const form = await event.request.formData()
        const file = form.get('ticket')
        if (file && typeof file !== 'string') {
          const cache = await caches.open(SHARE_CACHE)
          await cache.put(SHARED_KEY, new Response(file, { headers: { 'content-type': file.type || 'application/pdf', 'x-file-name': encodeURIComponent(file.name || 'ticket.pdf') } }))
          return Response.redirect('/stock/ticket?compartido=1', 303)
        }
      } catch { /* cae abajo */ }
      return Response.redirect('/stock/ticket?compartido=error', 303)
    })())
  })
  ```
  `vite.config.ts`: dentro de `workbox` añadir `importScripts: ['share-target.js']`; en `manifest` añadir
  ```ts
  share_target: {
    action: '/stock/ticket/compartido',
    method: 'POST',
    enctype: 'multipart/form-data',
    params: { files: [{ name: 'ticket', accept: ['application/pdf', '.pdf'] }] },
  },
  ```
  `sharedTicket.ts`: constantes `SHARE_CACHE`, `SHARED_KEY` (mismas cadenas que el script, con un comentario que lo diga) y `async function takeSharedTicket(): Promise<File | null>` → `caches.open` → `match` → `blob()` → `new File([blob], decodeURIComponent(name), { type })` → `cache.delete(SHARED_KEY)` → devuelve el `File`; `null` si no hay `caches` (navegador sin SW), no hay nada o falla (sin lanzar).
- **GOTCHA**: el service worker solo existe en el build (`vite preview` / Vercel), no en `npm run dev`. `share_target` solo aparece con la PWA instalada en Android. La ruta `/stock/ticket/compartido` no es una ruta de React: si alguien llega por GET, el `*` del router lo manda a «Hoy» (aceptable). Comprobar tras `npm run build` que `dist/sw.js` contiene `importScripts("share-target.js")` (o con `./`), que `dist/share-target.js` existe y que `dist/manifest.webmanifest` lleva `share_target`.
- **VALIDATE**: `src/lib/receipt/shareTarget.test.ts`: leer `public/share-target.js` con `readFileSync`, ejecutarlo con `new Function('self', 'caches', code)(fakeSelf, fakeCaches)` capturando el listener de `fetch`; simular un `FetchEvent` con `request: new Request('http://x/stock/ticket/compartido', { method: 'POST', body: formData })` y `respondWith` que guarda la promesa → la respuesta es 303 a `/stock/ticket?compartido=1` y `fakeCaches` tiene el archivo; un GET o otra ruta no llama a `respondWith`; un POST sin archivo redirige a `?compartido=error`. `sharedTicket.test.ts`: con un `caches` falso en `globalThis` → devuelve el `File` y lo borra; sin `caches` → `null`.

### Task 9: Rutas
- `paths.ts`: `receipt: '/stock/ticket'` en `ROUTES`.
- `router.tsx`: `{ path: 'stock/ticket', element: <ReceiptPage /> }` **antes** de `stock/:itemId` (si no, `ticket` se toma por un id).
- **VALIDATE**: test de rutas existente (si lo hay) y el de `ReceiptPage` montado en la ruta.

### Task 10: Pantalla `ReceiptPage` + `ReceiptUploadCard` + `ReceiptLineRow`
- **ACTION**: orquestar los estados `idle → reading → review → saving → done` (y `failed` con mensaje).
- **IMPLEMENT**:
  - Carga: `householdId` como en `AddStockPage`; `fetchFoods` + `fetchReceiptAliases` en paralelo al entrar (error → `PlanLoadError` con reintento, como Stock).
  - Al montar, si `?compartido=1`: `takeSharedTicket()` → si hay archivo, se procesa como si se hubiera elegido; si `?compartido=error` o no hay archivo, aviso «No ha llegado el PDF. Elígelo a mano.». Quitar el parámetro con `setParams({}, { replace: true })` tras leerlo para que recargar no lo repita. Esperar a tener foods y alias antes de cruzar.
  - `ReceiptUploadCard` (mirror de `UploadCard`): `CardTitle` «Sube el ticket», `CardDescription` «El PDF del ticket digital que te llega por correo.», botón primario `FileUp` «Elegir PDF del ticket» (`input[type=file]` oculto, `accept=".pdf,application/pdf"`, `aria-label="PDF del ticket"`), nota muted «Desde Gmail también puedes usar Compartir → Dieta y Stock.»; leyendo: `role="status"` «Leyendo el ticket…»; fallo: aviso calabaza con `TriangleAlert` + «Elegir otro PDF» y enlace «Añadir a mano» → `ROUTES.newStock`. Foco como en `UploadCard`.
  - Revisión: `PageHeader` «Revisa el ticket», subtítulo `formatDayLong(purchasedOn) · N líneas`, `focusOnMount`. Si `!totalMatches` o hay `unreadable`: aviso calabaza «Puede que falte alguna línea del ticket. Revisa el stock después.». `Segmented` «Lista de la compra» `showLabel` con dos opciones (`formatWeekRange(default)` y la otra semana: si el defecto es el lunes siguiente al ticket, la otra es `mondayOf(ticket)`; si no, la siguiente). Secciones `text-section` «Nuevas (n)», «Reconocidas (n)» y `<details>` «Ignoradas (n)» (resumen con zona táctil ≥ 44 px).
  - `ReceiptLineRow`: recipiente `rounded-card bg-card shadow-recipiente p-3`. Cabecera: descripción del ticket en `text-body font-semibold` (en mayúsculas tal cual) + `×N` o `0,856 kg` en `tabular-nums`. Modo edición (nuevas, o tras «Cambiar»): `SelectField` «Alimento» con «Saltar esta vez» como primera opción (valor `''`) y los alimentos por nombre (`Intl.Collator('es')`); badge neutro «Sugerido» si el elegido es la sugerencia; `Field` «g por unidad» (`inputMode="decimal"`, `parseDecimal`, oculto en líneas a peso); texto muted `= 900 g · Nevera` con `pluralizeUnit`/`formatNumber`; botón outline «Ignorar siempre». Al cambiar de alimento se rellena `defaultUnitGrams` si el campo está vacío o venía del anterior. Modo compacto (reconocidas): `Alimento · 2 × 52 g` + botón ghost «Cambiar». Ignoradas: descripción + botón «Meter en el stock» (pasa a modo edición, decisión `skip` hasta elegir alimento).
  - Validación al guardar: toda línea con alimento elegido necesita gramos > 0 y `lineGrams ≤ 100000`; si no, error bajo su campo (`role="alert"`, `aria-describedby`) y `focusInvalid`. Botón primario al final: «Añadir N al stock» (N = líneas `stock`); si N = 0 y hay ignoradas nuevas: «Guardar el ticket». Deshabilitado mientras guarda («Añadiendo…»).
  - Guardar: `importReceipt(householdId, importPayload(...))`. Error → aviso general (`role="alert"`, `text-destructive`). `receipt_already_imported` → mensaje traducido y botón «Ver la lista».
  - Hecho: `Card` «Ticket añadido» + `CardDescription` «N productos al stock · M ignorados · K saltados» (omitir los ceros) + botón primario «Ver la lista» → `ROUTES.shopping` con `?semana=<list_week>` (parámetro que lee `ShoppingPage.tsx:48`, solo vale si es lunes) y outline «Ver stock» → `ROUTES.stock`.
- **MIRROR**: `AddStockPage` (formulario, errores por campo), `UploadCard` (subida), `StockPage` (carga y `PlanLoadError`).
- **IMPORTS**: `PageHeader`, `BackLink` (a Stock), `Card`/`CardTitle`/`CardDescription`, `Button`, `Segmented`, `SelectField`, `Field`, `Loading`, `PlanLoadError` (`../plan/PlanLoadError`), iconos `FileUp`, `TriangleAlert`, `ReceiptText` de `lucide-react`.
- **GOTCHA**: estado inmutable: las decisiones en un `Map` nuevo en cada cambio (o un objeto `Record<string, LineDecision>`). Archivos < 400 líneas: si `ReceiptPage` crece, sacar la revisión a `ReceiptReview.tsx`. Colores solo por tokens (`bg-warning-soft text-warning-foreground` para avisos, como `UploadCard`). Nada de `console.*`.
- **VALIDATE**: `ReceiptPage.test.tsx` con `vi.mock` de `@/lib/receipt/receiptFile`, `@/lib/receipt/receipts`, `@/lib/foods` y `@/lib/receipt/sharedTicket`: subir → ver «Nuevas»/«Reconocidas»; «Ignorar siempre» mueve la línea a Ignoradas; línea con alimento y sin gramos → error en el campo; guardar envía el payload esperado; error `receipt_already_imported` muestra su texto; `?compartido=1` con archivo → revisión directa; aviso de total que no cuadra.

### Task 11: Botón en Stock
- `StockPage.tsx`: `action` pasa a un `div className="flex gap-2"` con dos `Button asChild size="icon" variant="outline"`: `Link to={ROUTES.receipt} aria-label="Leer ticket de Mercadona"` con `ReceiptText` y el `+` actual. Actualizar `StockPage.test.tsx` (el enlace existe y apunta a `/stock/ticket`).

### Task 12: E2E `e2e/receipt.spec.ts` y PDF sintéticos
- **ACTION**: crear dos PDF de 1 página a mano con un script de un solo uso en la carpeta de notas (como `dieta-corta.pdf`: Node, PDF escrito a mano con `/Length` y `xref` correctos, Helvetica; las tildes con `WinAnsiEncoding` o evitarlas en el sintético). Cada línea del ticket en su propia coordenada Y. Comprobarlos con `pdfjs-dist/legacy/build/pdf.mjs` en Node y con `parseReceipt`. Contenido:
  - `ticket-mercadona.pdf`: cabecera Mercadona, fecha `24/10/2026 20:00`, `FACTURA SIMPLIFICADA: 0000-000-000010`, 6 líneas (`1 PECHUGA 2 UND 5,15`, `2 ATUN CLARO NATURAL 4,20 8,40`, `1 GAMBA PELADA CRUDA 4,90`, `1 CANONIGOS 1,20`, `1 HIGIENICO DOBLE ROLL 4,60`, `1 POVIDONA YODADA 2,00`), `TOTAL (€) 26,25` y una línea `TARJ. BANCARIA: **** **** **** 0000`.
  - `ticket-mercadona-2.pdf`: igual con código `0000-000-000011` y fecha de la semana en curso (el test la necesita en la semana de la lista que mira; generar la fecha al crear el PDF no es posible en un fixture fijo → **usar la elección de semana** del `Segmented` en el test, o importar el 2.º ticket eligiendo la semana en curso). Alternativa: que el test elija siempre la opción de semana que coincide con `currentMonday()` si está; si no, comprobar la lista de esa semana con `?semana=`.
- **IMPLEMENT** (un test por proyecto, como `stock.spec.ts`): `signUp` + `createHousehold` + cargar catálogo inicial + `importDietStartingToday(page, currentMonday())`; Stock → «Leer ticket de Mercadona» → `setInputFiles` del 1.º PDF → «Revisa el ticket» → Nuevas (6) → la pechuga sugiere «Pechuga de pollo»: poner 450 en «g por unidad»; atún: sugerido, gramos propuestos o 52; gambas y canónigos aceptar la sugerencia (poner gramos si hace falta); higiénico y povidona «Ignorar siempre» → «Añadir 4 al stock» → «Ticket añadido» → «Ver stock» → la pechuga sale en la nevera con 450 g. Repetir con el mismo PDF → «Este ticket ya está en el stock.». Subir el 2.º PDF → «Nuevas» no aparece (0) y «Reconocidas (4)», «Ignoradas (2)» → guardar → «Ver la lista» → en Mercadona/Carnicería la fila de lo importado sale marcada (si la dieta del E2E la incluye) o, como mínimo, el stock tiene el doble. Capturas con `SHOTS_DIR` (subida, revisión, hecho) en claro y oscuro.
- **GOTCHA**: el E2E incrusta `.env.local` en el build; si cambia, parar el `vite preview` del puerto 4173. El Web Share Target no se prueba en el E2E (necesita la PWA instalada); lo cubre el test unitario de la Task 8.
- **VALIDATE**: `npm run test:e2e -- receipt` en los dos proyectos.

### Task 13: Documentación
- `CLAUDE.md` → Notas: «Ticket de Mercadona (fase 8): `src/lib/receipt/` puro (`parseReceipt` sobre el texto de pdf.js, `receiptMatch`), diccionario `receipt_aliases` (clave = descripción normalizada) y `receipts` (código de factura, evita duplicados); solo escribe la RPC `import_receipt` (atómica, usa `add_stock` con `list_week`). Nada de la sección de pago sale del parser. Web Share Target: `public/share-target.js` importado por el SW de Workbox (`workbox.importScripts`), guarda el PDF en Cache Storage y redirige a `/stock/ticket?compartido=1`; solo en build y con la PWA instalada. El fixture del ticket real está anonimizado; el PDF real no se commitea.»
- PRD: lo actualiza la sesión principal al cerrar la fase.

---

## Testing Strategy

### Unit Tests
| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| parseReceipt real | fixture | 36 líneas, total 12772, cuadra | |
| parseReceipt pago | fixture | sin tarjeta, AUT ni «Importe:» en la salida | Sí (privacidad) |
| parseReceipt cifras en la descripción | `1 PECHUGA 2 UND 5,15` | count 1, desc entera | Sí |
| parseReceipt agrupado | 2 × `RESERVA LONCHAS` | una línea, count 2, 900 | Sí |
| parseReceipt a peso | línea + `0,856 kg …` | weightKg 0.856 | Sí (no verificado) |
| parseReceipt no cuadra | sin una línea | totalMatches false | Sí |
| parseReceipt errores | sin Mercadona / fecha / código / productos | cada mensaje | Sí |
| receiptAlias | `Q.BURGOS  DESNATADO 6` | `q.burgos desnatado 6` | |
| suggestFood | `GAMBA PELADA CRUDA` | Gambas peladas | |
| suggestFood sin match | `POVIDONA YODADA` | null | Sí |
| matchReceipt | alias del seed | known / ignored / new | |
| matchReceipt alimento borrado | alias con foodId inexistente | new | Sí |
| lineGrams | 2 × 52 / 0,856 kg | 104 / 856 | |
| defaultListWeek | sábado 24/10/2026 / miércoles | 26/10 / su lunes | Sí |
| importPayload | decisiones mixtas | snake_case, sin food_id en ignore/skip | |
| share-target.js | POST con archivo / GET / sin archivo | 303 + caché / nada / `?compartido=error` | Sí |
| takeSharedTicket | con y sin `caches` | File y borrado / null | Sí |
| receipts.ts | mock supabase | mapeo y errores traducidos | |
| ReceiptPage | flujo | ver Task 10 | |
| pgTAP | ver Task 2 | | Sí (otra casa, atomicidad) |

### Edge Cases Checklist
- [ ] PDF que no es de Mercadona, Word, imagen o PDF sin texto
- [ ] Ticket de 0 líneas o con el formato cambiado (aviso y salida a «Añadir a mano»)
- [ ] Ticket repetido
- [ ] Línea repetida en el mismo ticket (agrupada)
- [ ] Alimento borrado después de aprender la equivalencia
- [ ] Dos personas importando el mismo ticket a la vez (la `unique` del código lo para)
- [ ] `food_id` de otra casa (RPC: `not_found`, nada guardado)
- [ ] Sin conexión al guardar (error general, se puede reintentar)
- [ ] Compartir sin estar dentro de la app (tras entrar, el PDF sigue en caché hasta que se lea)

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
npx vitest run src/lib/receipt src/pages/stock src/lib/documentText.test.ts
```
EXPECT: todo en verde.

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: sin regresiones y ≥ 80 %.

### Database Validation
```bash
npm run db:reset
npm run db:test
npm run db:types
```
EXPECT: migración aplicada, pgTAP en verde, tipos actualizados.

### Build
```bash
npm run build
```
EXPECT: build sin errores; `dist/share-target.js`, `share_target` en `dist/manifest.webmanifest`, `importScripts` en `dist/sw.js`; precache sin chunks de pdf.js.

### E2E
```bash
npm run test:e2e
```
EXPECT: todos los specs en verde en los dos proyectos.

### Manual Validation
- [ ] Subir el PDF real (`C:\Users\usuario\Downloads\20261024 Mercadona 127,72 €.pdf`) en `npm run dev` con `dani@demo.test`: 37 líneas → 36 filas, sin aviso de total, el seed reconoce la pechuga, el atún y la droguería.
- [ ] Decidir todas las líneas, guardar, y subir el mismo PDF otra vez: «Este ticket ya está en el stock.».
- [ ] Capturas a 390 px en claro y oscuro de subida, revisión y hecho; `/impeccable critique` de la pantalla.
- [ ] (Tras desplegar) Android con la PWA instalada: Gmail → PDF → Compartir → «Dieta y Stock» abre la revisión.

---

## Acceptance Criteria
- [ ] El ticket del 24/10/2026 se importa entero (36 filas, total cuadrado) y nada de la sección de pago sale del parser.
- [ ] La segunda importación de un ticket con las mismas descripciones reconoce ≥ 90 % de las líneas sin tocar nada (`recognizedShare`, test unitario y E2E).
- [ ] Lo importado entra al stock como compra de la lista elegida y la lista lo cuenta como comprado; desmarcar lo deshace.
- [ ] «Ignorar siempre» se recuerda y se puede deshacer desde la revisión.
- [ ] Un ticket repetido no duplica el stock.
- [ ] Web Share Target declarado y probado en unitario.
- [ ] Typecheck, lint, cobertura ≥ 80 %, pgTAP, build y E2E en verde.

## Completion Checklist
- [ ] Lógica pura en `src/lib/receipt/` con tests; la pantalla solo orquesta
- [ ] Errores con `Result` y claves de RPC traducidas en `KNOWN_ERRORS`
- [ ] RLS con la plantilla del proyecto y test pgTAP
- [ ] Tokens de `DESIGN.md`, zonas táctiles ≥ 44 px, `tabular-nums` en cantidades
- [ ] Sin `console.*`, sin hex sueltos, archivos < 400 líneas
- [ ] `CLAUDE.md` actualizado
- [ ] El PDF real no está en el repo

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Formato de líneas a peso sin verificar (el ticket real no tiene) | M | M | Parser tolerante: lo no entendido va a `unreadable` y avisa; aviso de total que no cuadra; corregir con el primer ticket con fruta |
| Mercadona cambia el formato | M | M | Parser aislado con tests del fixture real, aviso de total y salida a «Añadir a mano» |
| `workbox.importScripts` y el orden de los `fetch` del SW | B | M | Workbox solo enruta GET; comprobar en `dist/sw.js` y en un móvil tras desplegar |
| Web Share Target solo con la PWA instalada | A | B | La subida manual cubre el flujo; documentado |
| Sugerencias malas aprendidas como equivalencia | M | M | Badge «Sugerido», revisión obligatoria de las nuevas, «Cambiar» reescribe |
| **Fases 9 y 10 en paralelo**: archivos compartidos `src/routes/router.tsx`, `src/routes/paths.ts`, `src/types/database.ts` (regenerado), `src/lib/catalogErrors.ts`, `supabase/seed.sql`, `vite.config.ts` (la fase 10 de notificaciones también toca el SW/manifiesto), `CLAUDE.md` y el timestamp de la migración | A | M | Cambios pequeños y localizados; al fusionar, regenerar `database.ts` con `db:types` en vez de resolver a mano; si la 10 pasa a `injectManifest`, mover `share-target.js` a su SW propio; timestamp `20261113120000` (cambiarlo si otra fase usa el mismo); la BD local es compartida entre worktrees: tras un `db:reset` en otra fase, relanzarlo aquí |
| `stock/ticket` capturado por `stock/:itemId` | B | M | Declarar la ruta antes (Task 9) |

## Alternatives Considered
- **`injectManifest` con un `src/sw.ts` propio**: más control y TS, pero obliga a rehacer a mano el precache, el `navigateFallback` y el `autoUpdate`, y a un tsconfig aparte con `lib: WebWorker`. Para un manejador de 25 líneas no compensa; si la fase 10 (push) lo necesita, se migra entonces.
- **Parser por columnas (coordenada X de pdf.js)**: más robusto ante descripciones raras, pero acopla el parser a pdf.js y el texto por líneas basta con el ticket real (37/37 líneas).
- **Guardar el ticket entero o sus líneas**: no hace falta para el MVP y acerca datos de pago a la base de datos.

## Notes
- Confidence: 8/10. Lo menos seguro: el formato a peso y el comportamiento real del Share Target en el móvil.
- El fixture se ha sacado del PDF real con pdf.js 6.5 (`legacy/build/pdf.mjs`) y la misma lógica que `linesFromTextItems` el 12-11-2026.
