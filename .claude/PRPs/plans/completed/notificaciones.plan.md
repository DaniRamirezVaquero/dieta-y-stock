# Plan: Notificaciones (fase 10)

## Summary
Avisos push (Web Push con VAPID) para la PWA: «descongela esta noche» la víspera y «antes de cocinar» (envases abiertos o platos preparados que usar) unos minutos antes de cada comida. La app sube cada vez que se abre (y tras cambiar el plan o la dieta) **qué alimentos y platos lleva cada comida de los próximos 8 días**; un `pg_cron` cada 5 min llama a una Edge Function que, con el **stock del momento** y las preferencias y horarios de cada persona, decide qué avisos tocan, compone el texto y los envía. Así un traslado del congelador a la nevera cancela el aviso sin lógica extra. Incluye la pantalla «Avisos» (activar en este móvil, tipos, horas) y el horario de comidas por perfil y tipo de día, que también usa «Hoy».

## User Story
As usuario 1 (y su pareja), I want que el móvil me avise la víspera de lo que hay que sacar del congelador y, antes de cocinar, de lo que ya está abierto o preparado, so that no se nos olvide descongelar ni abramos un envase nuevo teniendo uno empezado.

## Problem → Solution
Los avisos solo existen dentro de «Hoy» y de la ficha (fase 7a, `stockNotices`): si no abres la app, no te enteras → push en los dos móviles, derivado del plan y del stock actuales, con preferencias por persona.

## Metadata
- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 10 — Notificaciones (en paralelo con la 9)
- **Estimated Files**: ~30 (≈ 18 nuevos, ≈ 12 modificados)

---

## Decisiones de diseño (tomadas en el plan)

1. **Quién calcula qué.** La resolución del plan (dieta vigente, rotación, opción elegida, fuera, tandas) vive en TS del cliente (`src/lib/dayMenu.ts`, `planResolve.ts`…) con alias `@/` y dependencias del cliente de Supabase: no se puede importar desde Deno ni merece duplicarse en SQL. Por eso:
   - **Cliente** → calcula y guarda las **necesidades por comida** (`meal_needs`): fecha, comida, alimentos (principales + fijos no básicos, lo mismo que `foodsOfMeal` de `stockView.ts`), platos y comensales (miembros que no comen fuera). Horizonte: hoy … hoy + 7.
   - **SQL (función de servidor)** → a la hora de enviar cruza esas necesidades con el **stock actual**, las preferencias y el horario de cada persona. Devuelve qué toca enviar y lo reserva (idempotente).
   - **Edge Function** → compone el texto (lógica pura en `_shared/`) y envía con `jsr:@negrel/webpush`.
   Ventaja: cualquier cambio de stock (traslado, abrir, consumir de la fase 9, ticket) se refleja sin tocar ese código. Solo los cambios de plan/dieta necesitan resubir necesidades, y esos pasan siempre por la app.
2. **Regla de descongelar.** Para la comida de mañana: un alimento necesario con stock **solo** en el congelador (cantidad > 0 en `freezer` y ninguna fuera), o un plato preparado con raciones solo en el congelador. No se mira si la cantidad basta (KISS, se anota). Un aviso por persona y día (agrupa almuerzo y cena de mañana).
3. **Regla de antes de cocinar.** Para cada comida de hoy: envases **abiertos** con cantidad de sus alimentos y platos preparados con raciones (en cualquier sitio que no sea el congelador; lo congelado ya lo cubre el aviso de la víspera). Un aviso por persona y comida. Si no hay nada que decir, no se envía.
4. **Comidas en tanda.** Si la comida está en una tanda cuyo día de cocinar es anterior a la fecha de la comida, se come del plato preparado: se suben solo sus platos, no los alimentos de la receta.
5. **Horas.** Descongelar: `thaw_time` (por defecto 21:00) del día anterior. Antes de cocinar: hora de la comida de esa persona y tipo de día (laborable lun–vie / fin de semana sáb–dom) − `cooking_lead_min` (por defecto 30). Zona horaria por persona, por defecto `Europe/Madrid`. Ventana de envío: `send_at ≤ now() < send_at + 30 min` (cubre un cron perdido sin mandar avisos viejos).
6. **Por defecto todo activo** para quien tenga una suscripción (si alguien activa los avisos en su móvil, quiere avisos). Cada persona desactiva cada tipo por separado.
7. **Preferencias y suscripción son de cada persona** (`user_id = auth.uid()`); el admin no cambia los avisos de la pareja («la pareja decide las suyas»). El **horario de comidas** es dato personal del perfil → `private.can_edit_person` (como el perfil).
8. **Sin datos personales en el log**: `notification_log` guarda usuario, tipo, fecha, comida y recuento de envíos; ni el texto ni el endpoint.
9. **Disparo**: `pg_cron` (cada 5 min) → `private.invoke_send_notifications()` → `net.http_post` a la función con cabecera `x-cron-secret`. URL y secreto en **Vault** (`notifications_url`, `notifications_cron_secret`); si faltan, no hace nada (así la migración vale en local y en la nube). La función tiene `verify_jwt = false` y compara el secreto.

---

## UX Design

### Before
```
┌ Más ─────────────────────────┐   ┌ Perfil ───────────────────┐
│ Objetivo diario              │   │ Datos · Comidas y batido   │
│ Casa                         │   │ (sin horario)              │
│ Cocina: Dietas/Alim./Platos  │   └────────────────────────────┘
│ Sesión                       │   «Hoy»: horas fijas 8:00, 11:00,
└──────────────────────────────┘   14:30, 18:00, 21:30 para todos
Avisos solo dentro de la app («Hoy», ficha).
```

### After
```
┌ Más ─────────────────────────┐   ┌ Avisos ─────────────────────────┐
│ …                            │   │ [Recipiente] En este móvil       │
│ Cocina: …                    │   │  Estado: Activados ✓ / Bloquea-  │
│ Tú                           │   │  dos (cómo desbloquear) / No     │
│  🔔 Avisos            ›      │   │  disponibles (instala la app)    │
│ Sesión                       │   │  [Activar avisos] / [Desactivar  │
└──────────────────────────────┘   │   en este móvil]                 │
                                   │ [Recipiente] Descongelar          │
┌ Perfil ─────────────────────┐    │  ☑ Avisarme la víspera            │
│ … Comidas y batido          │    │  Hora: [21:00]                    │
│ Horario                      │   │ [Recipiente] Antes de cocinar     │
│ [Laborable|Fin de semana]    │   │  ☑ Avisarme de lo abierto/prep.   │
│ Desayuno   [08:00]           │   │  Minutos antes: [30]              │
│ Media mañana [11:00] …       │   │ [Guardar]                         │
└──────────────────────────────┘   └───────────────────────────────────┘
Notificación (21:00): «Descongela esta noche» —
  «Pasa a la nevera: pechuga de pollo (almuerzo) y lentejas, 2 rac. (cena).»
Notificación (14:00): «Antes de cocinar el almuerzo» —
  «Tienes tomate frito abierto en la nevera (abierto hace 2 días).»
Toque → abre Stock › Congelador / la ficha de esa comida.
«Hoy»: la hora de cada comida y «Ahora» siguen el horario de quien mira.
```
No hay botón «Enviar prueba» (fuera de alcance; ver NOT Building).

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Más | Sin avisos | Sección «Tú» con fila «Avisos» (`Bell`) → `/mas/avisos` | `LinkRow` |
| `/mas/avisos` | — | Activar/desactivar push en este móvil + preferencias por tipo | Pide permiso solo al tocar «Activar avisos» (nunca al cargar) |
| Perfil | Sin horario | Bloque «Horario» con `Segmented` Laborable/Fin de semana y 5 horas | `<input type="time">` vía `Field`; se guarda con el perfil |
| «Hoy» | Horas fijas | Horas y «Ahora» según el horario del usuario que mira | Cambio mínimo (ver Risks, fase 9) |
| Sistema | — | Notificación push; toque abre la ruta del aviso | `public/push-handler.js` |

Estados de «En este móvil» (texto exacto, tuteo breve):
- `unsupported`: «Este navegador no recibe avisos. Instala la app en Android desde Chrome (menú › Instalar app).»
- `denied`: «Has bloqueado los avisos. Actívalos en los ajustes del navegador para esta app y vuelve aquí.» (aviso calabaza, `role="status"`).
- `default` / sin suscripción: botón primario «Activar avisos».
- `subscribed`: «Este móvil recibe tus avisos.» + botón outline «Desactivar en este móvil».
- Error al suscribir: «No hemos podido activar los avisos. Inténtalo de nuevo.» (`role="alert"`).
- Sin `VITE_VAPID_PUBLIC_KEY`: tratar como `unsupported` y `console.error` una vez (configuración).

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md` | 142-303 | Tokens, «Aviso», Segmented, Inputs, voz |
| P0 | `PRODUCT.md` | all | Voz y producto |
| P0 | `CLAUDE.md` | all | Plantilla RLS, puertos 563xx, Edge Functions/_shared, secretos |
| P0 | `src/lib/stockView.ts` | 117-158 | `foodsOfMeal` (exportarla) y `stockNotices`: misma noción de «lo que lleva la comida» |
| P0 | `src/lib/dayMenu.ts` | 1-80 | `buildDayMenu`, `plannedOption`, `dietIdsForDay` |
| P0 | `src/lib/today.ts` | all | Cómo se cargan dietas/foods/dishes/plan para un día |
| P0 | `src/lib/dayView.ts` | 37-82 | `awayMealsOf`, construcción de `Catalog` |
| P0 | `supabase/migrations/20261111130000_stock.sql` | 1-110, 300-320 | `stock_items`, `stock_levels`, grants/revokes de RPC |
| P0 | `supabase/migrations/20261101120000_profiles.sql` | 47-105 | `can_edit_person`, RLS personal, grants por columna |
| P0 | `supabase/functions/diet-import-chunk/index.ts` | all | Patrón de Edge Function (cliente admin, `reply`, logs sin datos) |
| P0 | `supabase/functions/_shared/gemini.ts` | 80-95 | `isLocalSupabaseUrl` (reutilizar) |
| P1 | `src/lib/mealSchedule.ts` | all | Horas por defecto; `currentMeal` |
| P1 | `src/pages/TodayPage.tsx` | 112-130 · `src/pages/today/MealCard.tsx` 12-30 | Dónde se usan las horas |
| P1 | `src/pages/profile/MealSettingsFields.tsx`, `mealSettings.ts`, `src/pages/ProfilePage.tsx` | all | Formulario del perfil al que se añade el horario |
| P1 | `src/lib/profiles.ts` | all | Patrón de fetch/save personal |
| P1 | `src/pages/MorePage.tsx` | 230-260 | Dónde va la fila «Avisos» |
| P1 | `src/layouts/AppLayout.tsx`, `src/import/AutoImportProvider.tsx` | all | Proveedor montado en el layout |
| P1 | `public/share-target.js`, `vite.config.ts` | all | `workbox.importScripts` para el SW |
| P1 | `supabase/tests/receipts_rls.test.sql` | 1-60 | Patrón pgTAP (login, casas A y C) |
| P2 | `e2e/stock.spec.ts`, `e2e/helpers.ts`, `playwright.config.ts` | 1-60 | Patrón E2E y capturas `SHOTS_DIR` |
| P2 | `src/lib/plan.ts` | all | Mutaciones del plan (señal de resincronizar) |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| Web Push en Deno | [negrel/webpush](https://github.com/negrel/webpush), [JSR @negrel/webpush 0.5.0](https://jsr.io/@negrel/webpush/doc) | `importVapidKeys(jwks, {extractable:false})`, `ApplicationServer.new({contactInformation:'mailto:…', vapidKeys})`, `appServer.subscribe({endpoint, keys:{p256dh, auth}}).pushTextMessage(json, {ttl, urgency})`; errores `PushMessageError` con `isGone()` |
| Programar Edge Functions | [Supabase: Scheduling Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions), [pg_cron](https://supabase.com/docs/guides/database/extensions/pgcron) | `pg_cron` + `pg_net` (`net.http_post`), URL/claves en Vault (`vault.create_secret`, `vault.decrypted_secrets`); cron en UTC |
| Push API (navegador) | MDN `PushManager.subscribe`, `Notification.requestPermission` | `userVisibleOnly: true`, `applicationServerKey` = clave pública **base64url → Uint8Array**; `subscription.toJSON()` da `endpoint` y `keys` |

KEY_INSIGHT: el paquete npm `web-push` falla en runtimes edge (`crypto.createECDH is not a function`); usar `jsr:@negrel/webpush@0.5.0` (Web Crypto).
APPLIES_TO: Task 6. GOTCHA: la librería no documenta qué estados dan `isGone()`; tratar además 404 y 410 de `err.response.status` como suscripción caducada.

KEY_INSIGHT: el formato de claves de la librería es `{ publicKey: JWK, privateKey: JWK }` (ECDSA P-256). Se pueden generar con Web Crypto de Node (`crypto.subtle.generateKey({name:'ECDSA', namedCurve:'P-256'}, true, ['sign','verify'])` + `exportKey('jwk')`) y la clave del navegador es `exportKey('raw', publicKey)` en base64url (65 bytes).
APPLIES_TO: Task 7 (script). GOTCHA: el JWK privado lleva `key_ops: ['sign']`; si `importVapidKeys` se queja, quitar `key_ops`/`ext` antes de guardar.

KEY_INSIGHT: el SW solo existe en build (`vite preview`, E2E); en `npm run dev` `navigator.serviceWorker.ready` no resuelve nunca.
APPLIES_TO: Task 9. GOTCHA: no esperar a `ready` sin `getRegistration()` previo: si no hay registro → `unsupported`.

---

## Patterns to Mirror

### NAMING_CONVENTION / RESULT
```ts
// SOURCE: src/lib/stock.ts:104-113
export async function moveStock(householdId: string, itemId: string, to: StorageLocation): Promise<Result<null>> {
  const { error } = await supabase.rpc('move_stock', { hid: householdId, item: itemId, to_location: to })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : { data: null, error: null }
}
```

### LOAD_PATTERN (varias consultas, fallo → mensaje)
```ts
// SOURCE: src/lib/today.ts:29-45
const [members, profiles, measurements, diets, foods, dishes, plan, stock] = await Promise.all([ … ])
if (!members.data || … ) return failure(DAY_LOAD_FAILED)
const details = await Promise.all(dietIdsForDay(diets.data, date).map((id) => fetchDiet(id)))
```

### RLS_PERSONAL
```sql
-- SOURCE: supabase/migrations/20261101120000_profiles.sql:73-85,98-105
create policy "Miembros ven los perfiles de su hogar" on public.person_profiles
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Cada persona o el admin crea el perfil" on public.person_profiles
  for insert to authenticated with check ((select private.can_edit_person(household_id, user_id)));
revoke all on public.person_profiles from anon, authenticated;
grant select, insert, delete on public.person_profiles to authenticated;
grant update (sex, …) on public.person_profiles to authenticated;
```

### RPC_SECURITY_DEFINER
```sql
-- SOURCE: supabase/migrations/20261111130000_stock.sql:198-216, 309-314
create function public.move_stock(hid uuid, item uuid, to_location public.storage_location) returns void
language plpgsql security definer set search_path = '' as $$ … $$;
revoke execute on function public.move_stock(uuid, uuid, public.storage_location) from public, anon;
grant execute on function public.move_stock(uuid, uuid, public.storage_location) to authenticated;
```
(Dentro: comprobar `private.is_household_member(hid)` y lanzar `raise exception … using errcode = '42501'` como las RPC existentes.)

### EDGE_FUNCTION
```ts
// SOURCE: supabase/functions/diet-import-chunk/index.ts:36-37, 171-180, 200
const reply = (status: number, body: Record<string, unknown> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
```

### LOGGING_PATTERN (sin datos personales)
```ts
// SOURCE: supabase/functions/diet-import-chunk/index.ts:69, 160
console.error('diet-import-chunk', { chunkId, step: 'save', reason: error.code })
```
En el cliente no hay `console.log`; los fallos se muestran con `role="alert"`.

### SHARED_PURE_LOGIC (Vitest, sin Deno)
```ts
// SOURCE: supabase/functions/_shared/limits.ts:1-3
// Límites que comparten la Edge Function y el cliente (sin Deno, jsr: ni npm:).
export const MAX_PROMPT_CHARS = 80_000
```

### SERVICE_WORKER_ADDON
```js
// SOURCE: public/share-target.js:1-3 + vite.config.ts workbox.importScripts
// Lo importa el service worker de Workbox (vite.config.ts → workbox.importScripts).
self.addEventListener('fetch', (event) => { … })
```

### PROVIDER_IN_LAYOUT
```tsx
// SOURCE: src/layouts/AppLayout.tsx
<AutoImportProvider>
  <div className="mx-auto flex min-h-dvh …"> … <Outlet /> … </div>
</AutoImportProvider>
```

### TEST_STRUCTURE (pgTAP)
```sql
-- SOURCE: supabase/tests/receipts_rls.test.sql:1-13
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);
insert into auth.users (id, email) values ('1111…', 'admin@test.local'), …;
create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
```

### TEST_STRUCTURE (E2E)
```ts
// SOURCE: e2e/stock.spec.ts:1-20
const SHOTS_DIR = process.env.SHOTS_DIR
async function takeShots(page: Page, name: string, scheme: string) {
  if (SHOTS_DIR) await page.screenshot({ path: `${SHOTS_DIR}/${name}-${scheme}.png`, fullPage: true })
}
test('…', async ({ page }, testInfo) => {
  const stamp = `${testInfo.project.name}-${Date.now()}`
  await signUp(page, `stock+${stamp}@test.local`)
  await createHousehold(page, 'Casa del usuario 1', 'usuario 1')
```

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261114120000_notifications.sql` | CREATE | Tablas, RLS, RPC, funciones de servidor, cron |
| `supabase/tests/notifications_rls.test.sql` | CREATE | RLS + lógica de `claim_due_notifications` |
| `supabase/seed.sql` | UPDATE | Secretos de Vault locales; horario de ejemplo para `dani` |
| `supabase/config.toml` | UPDATE | `[functions.send-notifications] verify_jwt = false` |
| `supabase/functions/_shared/notifications.ts` | CREATE | Texto, payload, URL, clasificación de errores (puro) |
| `supabase/functions/_shared/notifications.test.ts` | CREATE | Vitest de lo anterior |
| `supabase/functions/send-notifications/index.ts` | CREATE | Envío push |
| `supabase/functions/.env.example` | UPDATE | `VAPID_KEYS`, `VAPID_SUBJECT`, `NOTIFICATIONS_CRON_SECRET` |
| `scripts/generate-vapid-keys.mjs` | CREATE | Genera claves (Node, sin dependencias) |
| `.env.example` | UPDATE | `VITE_VAPID_PUBLIC_KEY` |
| `src/vite-env.d.ts` | UPDATE | Tipo de `VITE_VAPID_PUBLIC_KEY` |
| `public/push-handler.js` | CREATE | `push` y `notificationclick` en el SW |
| `vite.config.ts` | UPDATE | `importScripts: ['share-target.js', 'push-handler.js']` |
| `src/platform/push.ts` | CREATE | Abstracción de plataforma (web hoy, Capacitor mañana) |
| `src/platform/push.test.ts` | CREATE | Con `navigator`/`Notification` simulados |
| `src/lib/notifications.ts` | CREATE | Fetch/save de preferencias y suscripciones (Supabase) |
| `src/lib/notifications.test.ts` | CREATE | Mapeo filas ↔ tipos, validación |
| `src/lib/mealNeeds.ts` | CREATE | Puro: necesidades por comida para el horizonte |
| `src/lib/mealNeeds.test.ts` | CREATE | Vitest |
| `src/lib/mealNeedsSync.ts` | CREATE | Carga del horizonte + RPC `sync_meal_needs` |
| `src/lib/scheduleSignal.ts` | CREATE | Señal «el plan cambió» (evento de módulo) |
| `src/notifications/MealNeedsSync.tsx` | CREATE | Componente sin UI montado en `AppLayout` |
| `src/lib/mealSchedule.ts` | UPDATE | Horario por persona y tipo de día; `currentMeal(meals, now, times)` |
| `src/lib/mealSchedule.test.ts` | CREATE/UPDATE | Vitest |
| `src/lib/profiles.ts` | UPDATE | `fetchMealTimes`, `saveMealTimes` |
| `src/pages/profile/MealTimesFields.tsx` | CREATE | Bloque «Horario» del perfil |
| `src/pages/ProfilePage.tsx` | UPDATE | Monta el bloque y guarda |
| `src/pages/NotificationsPage.tsx` | CREATE | Pantalla «Avisos» |
| `src/pages/NotificationsPage.test.tsx` | CREATE | Testing Library con `push.ts` simulado |
| `src/routes/paths.ts`, `src/routes/router.tsx` | UPDATE | Ruta `/mas/avisos` |
| `src/pages/MorePage.tsx` | UPDATE | Sección «Tú» con fila «Avisos» |
| `src/pages/TodayPage.tsx`, `src/pages/today/MealCard.tsx`, `src/pages/today/useDayPortions.ts` | UPDATE | Horas según el horario del usuario |
| `src/lib/plan.ts`, `src/lib/diets.ts` (guardar/borrar dieta) | UPDATE | `markPlanChanged()` tras mutación con éxito |
| `src/lib/stockView.ts` | UPDATE | Exportar `foodsOfMeal` (o moverla a `mealNeeds.ts` y reimportarla) |
| `src/layouts/AppLayout.tsx` | UPDATE | Montar `<MealNeedsSync />` |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `e2e/notifications.spec.ts` | CREATE | Pantalla Avisos, horario, sync de necesidades |
| `CLAUDE.md` | UPDATE | Nota de la fase 10 (claves, Vault, cron, despliegue) |

## NOT Building

- Botón «Enviar prueba» y avisos de otros tipos (compra, comidas sin confirmar — la fase 9 decide si los quiere después).
- Comprobar si la cantidad congelada basta para la comida (solo «está solo en el congelador»).
- Notificaciones nativas / Capacitor (fase 12): solo la interfaz `src/platform/push.ts` que lo permitirá.
- Recalcular necesidades en el servidor sin abrir la app: si nadie abre la app en 8 días, no hay avisos (se anota).
- Editar las preferencias de avisos de otra persona (ni siquiera el admin).
- Soporte iOS (non-user en el PRD).
- Horario por día concreto o excepciones; solo laborable / fin de semana.
- Guardar el texto de los avisos enviados.

---

## Step-by-Step Tasks

### Task 1: Migración `20261114120000_notifications.sql`
- **ACTION**: crear la migración (comprobar antes que no hay otra con ese timestamp; la fase 9 trabaja en paralelo: si choca, usar el siguiente libre posterior a todas).
- **IMPLEMENT**:
  - `create extension if not exists pg_cron;` y `create extension if not exists pg_net with schema extensions;` (en local y en Supabase existen).
  - `create type public.day_kind as enum ('workday', 'weekend');` `create type public.notification_kind as enum ('thaw', 'cooking');`
  - **`public.meal_times`** — `household_id uuid not null references households on delete cascade`, `user_id uuid not null`, `day_kind`, `meal public.meal_type`, `at time not null`, PK `(household_id, user_id, day_kind, meal)`, FK `(household_id, user_id) → household_members on delete cascade`, índice `household_id`. RLS personal como `person_profiles` (SELECT miembro; INSERT/UPDATE/DELETE `can_edit_person`). Grants: `select, insert, delete` + `update (at)`. Solo se guardan las que difieren o todas: el cliente guarda las 10 (upsert), sin filas = horas por defecto.
  - **`private.default_meal_time(meal public.meal_type) returns time`** (`immutable`), mismos valores que `DEFAULT_MEAL_TIME` (`08:00, 11:00, 14:30, 18:00, 21:30`). Comentario: «Repetido en src/lib/mealSchedule.ts: tienen que coincidir».
  - **`public.notification_settings`** — `household_id`, `user_id`, PK `(household_id, user_id)`, FK a miembros, `thaw_enabled bool not null default true`, `thaw_time time not null default '21:00'`, `cooking_enabled bool not null default true`, `cooking_lead_min smallint not null default 30 check (cooking_lead_min between 0 and 180)`, `time_zone text not null default 'Europe/Madrid'`, validada con un trigger `before insert or update` que haga `perform now() at time zone new.time_zone` (lanza si la zona no existe; un CHECK no admite subconsultas). La UI no la expone: queda el defecto. `updated_at` + `private.touch_updated_at`. RLS: SELECT `is_household_member`; INSERT/UPDATE/DELETE `user_id = (select auth.uid()) and (select private.is_household_member(household_id))`. Grants: `select, insert, delete` + `update (thaw_enabled, thaw_time, cooking_enabled, cooking_lead_min, time_zone)`. Sin fila = valores por defecto.
  - **`public.push_subscriptions`** — `id uuid pk default gen_random_uuid()`, `household_id`, `user_id`, FK a miembros, `endpoint text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000)`, `p256dh text not null check (char_length(p256dh) between 20 and 200)`, `auth text not null check (char_length(auth) between 10 and 100)`, `created_at`, `last_sent_at timestamptz`. Índices `household_id`, `user_id`. RLS: SELECT y DELETE solo `user_id = (select auth.uid())`; **sin INSERT/UPDATE directos** (grants `select, delete`). Escribe solo la RPC.
  - **`public.save_push_subscription(hid uuid, sub jsonb) returns uuid`** `security definer`, `search_path = ''`: exige miembro; valida campos (mismos checks); `delete from push_subscriptions where endpoint = sub->>'endpoint'` (un móvil que cambia de cuenta deja de avisar a la anterior) e inserta para `auth.uid()`. Revoke public/anon, grant authenticated.
  - **`public.meal_needs`** — `household_id`, `need_date date`, `meal meal_type`, `food_ids uuid[] not null default '{}'`, `dish_ids uuid[] not null default '{}'`, `diner_ids uuid[] not null default '{}'`, `updated_at`, PK `(household_id, need_date, meal)`. RLS: SELECT miembro; **sin escritura directa**. (No hay FK por elemento de array: la consulta de envío hace join con `stock_items` filtrando por `household_id`, así que un id ajeno no casa con nada.)
  - **`public.sync_meal_needs(hid uuid, from_date date, to_date date, needs jsonb) returns void`** `security definer`: exige miembro; `to_date - from_date <= 14`; cada elemento `{date, meal, food_ids[], dish_ids[], diner_ids[]}` con `date` dentro del rango; `diner_ids` ⊆ miembros de `hid` (filtrar con `array(select … where exists member)`); tope 50 ids por array. En una transacción: `delete from meal_needs where household_id = hid and need_date between from_date and to_date` + insert; además borra filas con `need_date < current_date - 2`. Revoke/grant como arriba.
  - **`public.notification_log`** — `id bigint generated always as identity pk`, `household_id`, `user_id`, `kind notification_kind`, `meal_date date`, `meal meal_type` (null en `thaw`), `meal_key text generated always as (coalesce(meal::text, '')) stored`, `claimed_at timestamptz default now()`, `sent int default 0`, `failed int default 0`, `unique (user_id, kind, meal_date, meal_key)`. RLS activada, **sin políticas para authenticated** (solo servicio). Revoke all de anon/authenticated. Limpieza: la función de reclamo borra filas de > 30 días.
  - **`public.claim_due_notifications(at_time timestamptz default now()) returns jsonb`** `security definer`, `search_path = ''`, **revoke de public, anon, authenticated; grant a service_role**. Pasos:
    1. Por cada miembro con ≥ 1 suscripción: ajustes efectivos (`coalesce` con los defectos).
    2. **Descongelar**: para cada persona con `thaw_enabled`, `tomorrow := (at_time at time zone tz)::date + 1`, `send_at := ((tomorrow - 1) + thaw_time) at time zone tz`; si `send_at <= at_time < send_at + interval '30 min'`: necesidades de `tomorrow` donde la persona está en `diner_ids`; ítems = alimentos de `food_ids` con `sum(quantity) > 0` en `freezer` y `0` fuera (vía `stock_levels`… ojo, `stock_levels` es `security_invoker`: en `security definer` con owner `postgres` se ve todo; filtrar **siempre** `household_id = n.household_id`) + platos de `dish_ids` con raciones solo en el congelador. Por ítem: `{type:'food'|'dish', name, quantity, meal}` (nombre de `foods.name`/`dishes.name`; para platos, raciones). Si hay ítems → candidato `(user, 'thaw', tomorrow, null)`.
    3. **Antes de cocinar**: para cada persona con `cooking_enabled` y cada necesidad de **hoy** (en su zona) donde es comensal: `meal_time := coalesce(meal_times de su day_kind, default_meal_time(meal))`, `send_at := (today + meal_time - cooking_lead_min * interval '1 min') at time zone tz`; si está en ventana: ítems = envases abiertos (`opened_on is not null`, cantidad > 0, ubicación ≠ freezer) de `food_ids` `{type:'opened', name, location, opened_on}` + platos preparados con raciones fuera del congelador `{type:'prepared', name, servings, location}`. Si hay → candidato `(user, 'cooking', today, meal)`.
    4. `insert into notification_log … on conflict do nothing returning` → solo los recién reservados (idempotencia ante dos crons a la vez).
    5. Devuelve `jsonb` array: `{log_id, user_id, kind, meal_date, meal, today (fecha local), items: [...], subscriptions: [{id, endpoint, p256dh, auth}]}`.
    6. Borra `notification_log` con `claimed_at < at_time - interval '30 days'`.
  - **`public.record_notification_result(log_id bigint, sent int, failed int, gone uuid[]) returns void`** (`service_role` solo): actualiza recuentos, `last_sent_at` de las suscripciones ok… (opcional: basta con borrar `gone`). Borra suscripciones `id = any(gone)`.
  - **`private.invoke_send_notifications() returns void`** `security definer`: lee `vault.decrypted_secrets` `notifications_url` y `notifications_cron_secret`; si alguno es null → `return`; `perform net.http_post(url := …, headers := jsonb_build_object('Content-Type','application/json','x-cron-secret', secret), body := '{}'::jsonb, timeout_milliseconds := 10000)`.
  - `select cron.schedule('send-notifications', '*/5 * * * *', 'select private.invoke_send_notifications()');` — idempotente: antes `select cron.unschedule('send-notifications') where exists (select 1 from cron.job where jobname = 'send-notifications');`.
- **MIRROR**: RLS_PERSONAL, RPC_SECURITY_DEFINER; plantilla RLS de `CLAUDE.md`.
- **GOTCHA**:
  - `stock_levels` usa `security_invoker`: dentro de `claim_due_notifications` (owner postgres, sin `auth.uid()`) se lee todo; el filtro por `household_id` es lo que aísla casas. Testearlo.
  - `meal_type` es enum: comparar `meal::text`.
  - `time + interval` sobre `date`: `(d + t)` da `timestamp`; `at time zone tz` lo convierte a `timestamptz` en esa zona. Cuidado con el cambio de hora (último domingo de octubre/marzo): test con `Europe/Madrid`.
  - pg_cron corre en UTC; nada depende de eso porque todo se compara en `timestamptz`.
  - `notification_log.meal` nulo en `thaw` → por eso `meal_key` generada para el `unique`.
  - No usar `RESTRICT` en FKs (CLAUDE.md).
- **VALIDATE**: `npm run db:reset` sin errores; `select * from cron.job` muestra el job; `npm run db:types`.

### Task 2: Tests pgTAP `supabase/tests/notifications_rls.test.sql`
- **ACTION**: crear con el patrón de `receipts_rls.test.sql` (casas A con admin+pareja y C con intruso).
- **IMPLEMENT** (≈ 35-45 asserts):
  - RLS activada en las 5 tablas; `authenticated` no tiene `insert/update` en `push_subscriptions`, `meal_needs`, `notification_log`; no ejecuta `claim_due_notifications`, `record_notification_result` ni `private.invoke_send_notifications`.
  - `meal_times`: la persona edita las suyas; el admin las de la pareja (`can_edit_person`); la pareja no las del admin; el intruso no ve ni escribe las de A.
  - `notification_settings`: cada uno solo las suyas (el admin **no** las de la pareja); la casa ve las de sus miembros; el intruso nada.
  - `save_push_subscription`: crea; el mismo endpoint guardado por otro usuario pasa a ese usuario (y deja de existir para el primero); rechaza endpoint `http://`; el intruso no puede guardarla en la casa A; un usuario no ve la suscripción de otro.
  - `sync_meal_needs`: reemplaza el rango; rechaza fechas fuera del rango y rangos > 14 días; descarta `diner_ids` que no son de la casa; el intruso no puede.
  - `claim_due_notifications` (como `service_role`: `set local role service_role`), con stock creado vía `add_stock`/`move_stock`/`open_stock` y `at_time` fijo:
    - pollo solo en congelador + necesidad de mañana con comensal → candidato `thaw` a la hora (21:00 Madrid) y no a las 20:00 ni a las 21:31.
    - tras `move_stock` a nevera → ya no hay candidato.
    - segunda llamada en la misma ventana → array vacío (idempotente).
    - `thaw_enabled = false` → nada para esa persona; la otra sí recibe.
    - persona sin suscripción → nada.
    - persona fuera (no en `diner_ids`) → nada.
    - envase abierto en nevera de un alimento de la comida → candidato `cooking` a `hora − 30 min`, con `meal_times` personalizada respetada (laborable vs fin de semana).
    - stock de la casa C con el mismo nombre/alimento no aparece en ítems de A.
  - `record_notification_result` borra las suscripciones `gone`.
- **GOTCHA**: `now()` es fijo dentro de la transacción del test; pasar `at_time` explícito construido con `('2026-11-16 21:00'::timestamp at time zone 'Europe/Madrid')`. Las fechas de `meal_needs` deben cuadrar con ese `at_time`.
- **VALIDATE**: `npm run db:test` pasa entero (los tests de otras fases también).

### Task 3: Seed y configuración local
- **ACTION**: `supabase/seed.sql`, `supabase/config.toml`, `supabase/functions/.env.example`, `.env.example`, `src/vite-env.d.ts`.
- **IMPLEMENT**:
  - seed: `select vault.create_secret('http://kong:8000/functions/v1/send-notifications', 'notifications_url');` y `select vault.create_secret('local-cron-secret', 'notifications_cron_secret');` (comentario: solo local; en la nube se crean a mano, ver CLAUDE.md). Horario de ejemplo para `dani@demo.test` (p. ej. almuerzo laborable 14:00).
  - Comprobar desde el contenedor de la BD que `kong` resuelve: `select net.http_post(...)` y mirar `net._http_response`. Si no resuelve, usar `http://host.docker.internal:56321/functions/v1/send-notifications` y dejarlo anotado en CLAUDE.md.
  - config.toml: bloque `[functions.send-notifications]` con `verify_jwt = false`.
  - `supabase/functions/.env.example`: `VAPID_KEYS=` (JSON de una línea `{"publicKey":{…},"privateKey":{…}}`), `VAPID_SUBJECT=mailto:tu-correo@example.com`, `NOTIFICATIONS_CRON_SECRET=local-cron-secret` (en la nube, uno largo aleatorio, el mismo que en Vault).
  - `.env.example`: `VITE_VAPID_PUBLIC_KEY=` con comentario (sale de `node scripts/generate-vapid-keys.mjs`).
  - `src/vite-env.d.ts`: `readonly VITE_VAPID_PUBLIC_KEY?: string`.
- **GOTCHA**: tras cambiar `supabase/functions/.env` hay que parar y arrancar Supabase (CLAUDE.md). La base local es compartida con otros worktrees (fase 9): avisar antes de `db:reset`.
- **VALIDATE**: `npm run db:reset`; `select name from vault.decrypted_secrets` muestra los dos.

### Task 4: Script de claves VAPID `scripts/generate-vapid-keys.mjs`
- **IMPLEMENT**: Node ≥ 20, sin dependencias: `crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])`; `exportKey('jwk', …)` de las dos (quitar `key_ops` y `ext`); `exportKey('raw', publicKey)` → base64url. Imprime: la línea `VAPID_KEYS=<json de una línea>` para `supabase/functions/.env`(.production) y `VITE_VAPID_PUBLIC_KEY=<base64url>` para `.env.local`. Comentario arriba: no commitear la salida.
- **GOTCHA**: la clave privada no se imprime en ningún otro sitio ni se escribe a disco.
- **VALIDATE**: `node scripts/generate-vapid-keys.mjs` imprime las dos líneas; la pública decodifica a 65 bytes que empiezan por `0x04`.

### Task 5: Lógica pura compartida `supabase/functions/_shared/notifications.ts` (+ test)
- **ACTION**: sin `Deno`, `jsr:` ni `npm:`.
- **IMPLEMENT**:
  - Tipos `NotificationItem` (unión de `food`/`dish`/`opened`/`prepared` como devuelve la SQL) y `DueNotification`.
  - `buildPayload(due: DueNotification): { title: string; body: string; url: string; tag: string }`:
    - `thaw`: title «Descongela esta noche»; body «Pasa a la nevera: pechuga de pollo (almuerzo) y lentejas, 2 rac. (cena).» — lista con «, » y « y » final; comida en minúsculas con `MEAL_LABEL` local (copiar el mapa; no importar de `src`); url `/stock?sitio=freezer`; tag `thaw-<fecha>`.
    - `cooking`: title «Antes de cocinar el almuerzo» (artículo: «el desayuno / la media mañana / el almuerzo / la merienda / la cena»); body «Tienes tomate frito abierto en la nevera (abierto hace 2 días). Lentejas: 2 rac. preparadas en la nevera.»; url `/ficha/<fecha>/<meal>`; tag `cooking-<fecha>-<meal>`.
    - Texto de días abierto: hoy / ayer / hace N días (igual que `openedText` de `stockView.ts`), calculado con `due.today`.
    - Recortar el body a 180 caracteres con «…».
  - `isGoneStatus(status: number): boolean` → 404 o 410.
  - `isValidCronSecret(given: string | null, expected: string): boolean` con comparación de longitud constante (XOR de bytes) y `false` si `expected === ''`.
  - `PUSH_TTL_S` (p. ej. 4 h para descongelar, 30 min para cocinar: `ttlFor(kind)`).
- **MIRROR**: SHARED_PURE_LOGIC; test como `supabase/functions/_shared/gemini.test.ts`.
- **VALIDATE**: `npx vitest run supabase/functions/_shared/notifications.test.ts`; casos: 1, 2 y 3 ítems, plato vs alimento, cada comida con su artículo, abierto hoy/ayer/hace 4 días, body largo recortado, secreto vacío/erróneo/correcto, 404/410/500.

### Task 6: Edge Function `supabase/functions/send-notifications/index.ts`
- **IMPLEMENT**:
  ```ts
  import { createClient } from 'jsr:@supabase/supabase-js@2'
  import * as webpush from 'jsr:@negrel/webpush@0.5.0'
  import { buildPayload, isGoneStatus, isValidCronSecret, ttlFor, type DueNotification } from '../_shared/notifications.ts'
  ```
  - Solo `POST`; `isValidCronSecret(req.headers.get('x-cron-secret'), Deno.env.get('NOTIFICATIONS_CRON_SECRET') ?? '')` o 401.
  - `VAPID_KEYS` vacío o inválido → `console.error('send-notifications', { step: 'config', reason: 'vapid' })` y 503 **sin reclamar** (para no gastar avisos).
  - `ApplicationServer` creado una vez por arranque (lazy, en variable de módulo).
  - `admin.rpc('claim_due_notifications')` → por cada aviso y cada suscripción: `subscribe({endpoint, keys:{p256dh, auth}}).pushTextMessage(JSON.stringify(buildPayload(due)), { ttl: ttlFor(due.kind), urgency: webpush.Urgency.High })` (comprobar el nombre del miembro del enum en la doc de JSR; si no existe `High`, omitir `urgency`). `Promise.allSettled`.
  - Error `PushMessageError` con `isGone()` o `isGoneStatus(err.response.status)` → a `gone`; otros → `failed++` y `console.error('send-notifications', { step: 'push', status })` (sin endpoint).
  - `admin.rpc('record_notification_result', { log_id, sent, failed, gone })`.
  - Responde `200 { claimed, sent, failed }`.
- **MIRROR**: EDGE_FUNCTION, LOGGING_PATTERN.
- **GOTCHA**: nunca registrar endpoint, claves ni texto. Timeout total < 150 s (con 2 personas y pocos móviles sobra). Si la RPC falla → 500 y log `reason: error.code`.
- **VALIDATE**: `npx supabase functions serve` no es necesario (el edge runtime local la sirve); `curl -X POST http://127.0.0.1:56321/functions/v1/send-notifications -H "x-cron-secret: local-cron-secret"` → 200 `{claimed:0…}` sin VAPID→503; con claves → 200. Secreto erróneo → 401.

### Task 7: Service worker `public/push-handler.js` + `vite.config.ts`
- **IMPLEMENT**:
  - `push`: `const data = event.data?.json() ?? {}`; `event.waitUntil(self.registration.showNotification(data.title ?? 'Dieta y Stock', { body: data.body, tag: data.tag, data: { url: data.url ?? '/' }, icon: '/pwa-192x192.png', badge: '/pwa-64x64.png', lang: 'es' }))` (comprobar los nombres reales de los iconos en `public/`). `try/catch` para datos no JSON → aviso genérico.
  - `notificationclick`: `close()`; `waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }))` → si hay una ventana del mismo origen, `focus()` y `navigate(url)`; si no, `clients.openWindow(url)`. Solo URLs relativas (empiezan por `/` y no por `//`); si no, `/`.
  - `vite.config.ts`: `importScripts: ['share-target.js', 'push-handler.js']` y comentario.
- **MIRROR**: SERVICE_WORKER_ADDON.
- **VALIDATE**: `npm run build` y comprobar que `dist/sw.js` contiene `push-handler.js` en `importScripts`.

### Task 8: Plataforma `src/platform/push.ts` (+ test)
- **IMPLEMENT**: interfaz para que Capacitor la sustituya en la fase 12.
  ```ts
  export type PushState = 'unsupported' | 'denied' | 'prompt' | 'subscribed'
  export type PushKeys = { endpoint: string; p256dh: string; auth: string }
  export type PushPlatform = {
    state(): Promise<PushState>
    subscribe(): Promise<Result<PushKeys>>
    unsubscribe(): Promise<Result<string | null>>   // devuelve el endpoint que se quitó
  }
  export const webPush: PushPlatform
  ```
  - Soporte: `'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window` y `VITE_VAPID_PUBLIC_KEY` presente; registro con `navigator.serviceWorker.getRegistration()` (si `undefined` → `unsupported`).
  - `state`: `Notification.permission === 'denied'` → `denied`; `registration.pushManager.getSubscription()` → `subscribed` / `prompt`.
  - `subscribe`: `Notification.requestPermission()` (solo aquí); si no `granted` → failure con el texto de bloqueado; `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(key) })`; `toJSON()` → `PushKeys`.
  - `base64UrlToBytes` exportada y testeada.
- **GOTCHA**: en `npm run dev` no hay SW → `unsupported` (documentarlo en la página no hace falta; es lo esperado en dev).
- **VALIDATE**: Vitest con `navigator.serviceWorker`, `PushManager` y `Notification` simulados: cada estado, permiso denegado, error de `subscribe`, conversión base64url.

### Task 9: Datos de avisos `src/lib/notifications.ts` (+ test)
- **IMPLEMENT**:
  - `NotificationSettings = { thawEnabled, thawTime: 'HH:MM', cookingEnabled, cookingLeadMin }` y `DEFAULT_NOTIFICATION_SETTINGS`.
  - `fetchNotificationSettings(householdId, userId)` → fila o defectos (`maybeSingle`); `time` de Postgres viene `HH:MM:SS` → recortar.
  - `saveNotificationSettings(householdId, userId, settings)` → `upsert` (onConflict `household_id,user_id`); validar `cookingLeadMin` entero 0–180 y hora `^\d{2}:\d{2}$` antes de enviar (mensajes en español).
  - `savePushSubscription(householdId, keys)` → RPC; `deletePushSubscription(endpoint)` → `delete().eq('endpoint', endpoint)`.
  - Errores con `catalogErrorMessage(error, SAVE_FAILED)` / `failure(LOAD_FAILED)`.
- **MIRROR**: NAMING_CONVENTION / RESULT.
- **VALIDATE**: Vitest con el cliente de Supabase simulado como en `src/lib/stock.test.ts`.

### Task 10: Horario de comidas por persona
- **ACTION**: `src/lib/mealSchedule.ts` (+ test), `src/lib/profiles.ts`, `src/pages/profile/MealTimesFields.tsx`, `src/pages/ProfilePage.tsx`.
- **IMPLEMENT**:
  - `mealSchedule.ts`: `export type DayKind = 'workday' | 'weekend'`; `export type MealTimes = Record<DayKind, Record<MealType, string>>`; `DEFAULT_MEAL_TIMES` (las dos iguales a `DEFAULT_MEAL_TIME`, que se mantiene); `dayKindOf(date: string): DayKind` (sáb/dom = weekend, con `isoWeekday`); `mealTimeOf(times, meal, date)`; `currentMeal(meals, now, times = DEFAULT_MEAL_TIMES)` usando `todayISO(now)` para el tipo de día. Comentario de que los defectos se repiten en `private.default_meal_time`.
  - `profiles.ts`: `fetchMealTimes(householdId, userId): Promise<Result<MealTimes>>` (filas de `meal_times` sobre los defectos) y `saveMealTimes(householdId, userId, times)` (upsert de las 10 filas).
  - `MealTimesFields.tsx`: título `h3` «Horario», `Segmented` «Laborable / Fin de semana» (`showLabel` no; `aria-label="Tipo de día"`), 5 `Field type="time"` con `MEAL_LABEL`, `tabular-nums`, `step=300`. Ayuda: «Los avisos de antes de cocinar y la comida de "Ahora" siguen estas horas.»
  - `ProfilePage.tsx`: carga y guarda el horario junto con el perfil (mismo botón Guardar; si falla el horario, mensaje propio `role="alert"` sin perder lo demás). Visible para quien puede editar esa persona.
- **MIRROR**: `MealSettingsFields.tsx` (estructura de bloque con `border-t pt-5` y `h3 text-title`).
- **GOTCHA**: no romper el formulario existente ni sus tests; el horario también vale sin perfil creado (si `ProfilePage` exige perfil para guardar, guardar horario solo tras el perfil).
- **VALIDATE**: Vitest de `mealSchedule` (laborable vs finde, `currentMeal` con horario propio, borde de 90 min) y de `ProfilePage` si ya tiene tests.

### Task 11: «Hoy» usa el horario de quien mira
- **ACTION**: `useDayPortions.ts` (o `TodayPage.tsx`) carga `fetchMealTimes(householdId, auth.session.user.id)`; `currentMeal(..., now, times)`; `MealCard` recibe `time` como prop en vez de leer `DEFAULT_MEAL_TIME`.
- **GOTCHA**: cambio **mínimo** (la fase 9 toca «Hoy» y `MealCard` en paralelo). Si falla la carga del horario, defectos sin aviso.
- **VALIDATE**: tests existentes de «Hoy» pasan; uno nuevo: con almuerzo a las 13:00, a las 14:45 «Ahora» ya es la merienda… (o el que corresponda con la ventana de 90 min).

### Task 12: Necesidades por comida y sincronización
- **ACTION**: `src/lib/mealNeeds.ts` (+ test), `src/lib/mealNeedsSync.ts`, `src/lib/scheduleSignal.ts`, `src/notifications/MealNeedsSync.tsx`, `AppLayout.tsx`, `plan.ts`, `diets.ts`, `stockView.ts`.
- **IMPLEMENT**:
  - `stockView.ts`: exportar `foodsOfMeal` sin cambiar su comportamiento (o extraer la parte que no depende de `DayView` a `mealFoods(entry, catalog)` y que `foodsOfMeal` la use).
  - `mealNeeds.ts` (puro):
    ```ts
    export type MealNeed = { date: string; meal: MealType; foodIds: string[]; dishIds: string[]; dinerIds: string[] }
    export const NEEDS_HORIZON_DAYS = 7
    export function horizonDates(today: string): string[]          // hoy … hoy+7
    export function mealNeedsFor(input: {
      dates: string[]; dietsById: Map<string, Diet>; diets: DietSummary[]; plan: PlanRecords
      catalog: Catalog; memberIds: string[]
    }): MealNeed[]
    ```
    Por fecha: `buildDayMenu(dietsById, diets, date, plannedOption(plan.choices, date))`; descarta `isFree`; comensales = miembros sin `plan.away` para esa fecha y comida; si no hay comensales, se omite; alimentos con la lógica de `foodsOfMeal`; platos = `dishId` de la opción; si la comida está en una tanda (`plan.batches`) con `cookOn < date`, `foodIds = []`. Omitir comidas sin alimentos ni platos. Ids ordenados (salida estable para tests).
  - `mealNeedsSync.ts`: `syncMealNeeds(householdId, today)`: carga miembros, dietas (`fetchDiets`), detalle de las dietas de todas las fechas (`dietIdsForDay` sobre cada fecha, sin repetir), `fetchFoods`, `fetchDishes`, `fetchPlanRecords` de los lunes que cubre el horizonte (`mondayOf(today)` y `mondayOf(today+7)`; unir), calcula y llama a `supabase.rpc('sync_meal_needs', { hid, from_date: today, to_date: today+7, needs })` (snake_case). `Result<null>`.
  - `scheduleSignal.ts`: `markPlanChanged()` y `onPlanChanged(listener): () => void` (un `EventTarget` de módulo).
  - `plan.ts`: llamar `markPlanChanged()` tras éxito en `savePlan`, `setAway`, `createBatch`, `deleteBatch`. `diets.ts`: tras guardar (importar) o borrar una dieta (buscar las funciones de escritura; la importación por RPC está en `dietImport.ts`/`dietPayload.ts` — llamarla donde se confirme el guardado).
  - `MealNeedsSync.tsx`: sin UI. Con `householdId` del `useAuth`: sincroniza al montar, al volver a visible (`visibilitychange`) si han pasado ≥ 10 min desde la última, y 2 s después de `onPlanChanged` (debounce). Un solo vuelo a la vez. Fallos: ignorar en silencio salvo `console.error` **no** (regla sin console): guardar el último error en un `ref` y reintentar en el siguiente disparo. Montarlo en `AppLayout` dentro de `AutoImportProvider`.
- **MIRROR**: LOAD_PATTERN, PROVIDER_IN_LAYOUT.
- **GOTCHA**: sincronizar aunque nadie tenga suscripción (es barato y la otra persona puede tenerla). No bloquear la UI. `fetchPlanRecords` puede devolver la misma semana dos veces si hoy+7 cae en la misma semana (no pasa con 8 días, pero proteger con `Set`).
- **VALIDATE**: Vitest de `mealNeedsFor`: comida libre omitida, persona fuera excluida de comensales, todos fuera → omitida, básico de despensa excluido, alimento suelto de la opción incluido, tanda cocinada antes → solo plato, opción elegida vs primera, cambio de dieta a mitad del lunes (almuerzo de la anterior). Test del componente con el sync simulado: monta → 1 llamada; `markPlanChanged` → otra tras el debounce.

### Task 13: Pantalla «Avisos» y enlaces
- **ACTION**: `src/pages/NotificationsPage.tsx` (+ test), `paths.ts` (`notifications: '/mas/avisos'`), `router.tsx` (`{ path: 'mas/avisos', element: <NotificationsPage /> }`), `MorePage.tsx` (sección `h2` «Tú» antes de «Sesión» con `<LinkRow icon={Bell} label="Avisos" to={ROUTES.notifications} />`).
- **IMPLEMENT**:
  - `PageHeader title="Avisos"` con `BackLink` a Más (como otras subpáginas de Más).
  - Recipiente «En este móvil» con los estados de la sección UX. Activar: `webPush.subscribe()` → `savePushSubscription` → estado `subscribed`. Desactivar: `webPush.unsubscribe()` → `deletePushSubscription(endpoint)`.
  - Recipiente «Descongelar»: `CheckboxRow` «Avisarme la víspera» + `Field type="time"` «Hora» (solo si activo).
  - Recipiente «Antes de cocinar»: `CheckboxRow` «Avisarme de lo abierto o ya preparado» + `Field` «Minutos antes» (`inputMode="numeric"`, `tabular-nums`).
  - Botón primario «Guardar» (uno por pantalla) con `Guardando…`; éxito: texto «Guardado.» `role="status"`; error `role="alert"`.
  - La página se inyecta la plataforma por prop opcional (`platform = webPush`) para testearla.
- **MIRROR**: formularios de `MorePage.tsx` (`RenameSection`), `Card`, `CheckboxRow`, `Field`; aviso calabaza como `StockNotices.tsx`.
- **GOTCHA**: nunca pedir permiso al cargar. Zonas táctiles ≥ 44 px. Textos con tuteo. Tokens, nada de hex.
- **VALIDATE**: Testing Library: estados `unsupported`/`denied`/`prompt`/`subscribed`, activar con éxito y con error, guardar preferencias (llama a `saveNotificationSettings` con lo editado), validación de minutos fuera de rango.

### Task 14: E2E `e2e/notifications.spec.ts`
- **IMPLEMENT**:
  - Cuenta nueva + casa; Más › Avisos visible; sin permiso concedido el estado es «Activar avisos» o «no recibe avisos» (en headless puede no haber push service: aceptar cualquiera de los dos estados pero no un error).
  - `context.grantPermissions(['notifications'])` y un `addInitScript` que simule `PushManager.prototype.subscribe` devolviendo un objeto con `toJSON()` → `{ endpoint: 'https://push.example.test/abc', keys: { p256dh: '<base64url 65B>', auth: '<16B>' } }` y `getSubscription` coherente → «Activar avisos» → «Este móvil recibe tus avisos.»; recargar mantiene el estado.
  - Desactivar «Descongelar», cambiar hora a 20:30 y guardar; recargar → persiste.
  - Perfil › Horario: cambiar almuerzo laborable a 14:00 y guardar; «Hoy» muestra 14:00 en el almuerzo si hoy es laborable (si es fin de semana, comprobar el valor del finde).
  - Con la dieta de ejemplo importada (`importDietStartingToday`) y pechuga de pollo añadida al congelador: comprobar vía `page.evaluate` + cliente REST (`/rest/v1/meal_needs?select=need_date,meal`) con el token de la sesión que existen necesidades para hoy…hoy+7 (o, si es más sencillo, exponer nada y consultar con `supabase` de `window`… **no**: usar `fetch` a la API REST con la anon key de `.env.local` y el `access_token` de `localStorage`).
  - Capturas con `SHOTS_DIR`: `avisos` (estado activado) y `perfil-horario`, claro y oscuro (los dos proyectos).
- **GOTCHA**: el E2E corre contra `vite preview` (SW registrado). Si `.env.local` cambia (nueva `VITE_VAPID_PUBLIC_KEY`), parar el `vite preview` del 4173. Sin `VITE_VAPID_PUBLIC_KEY` en `.env.local`, la página dirá «no recibe avisos»: el test debe fallar con un mensaje claro pidiendo la clave.
- **VALIDATE**: `npm run test:e2e -- notifications`.

### Task 15: Documentación
- **ACTION**: `CLAUDE.md` (bloque «Notificaciones (fase 10)»).
- **IMPLEMENT**: tablas y quién escribe (`meal_needs` solo `sync_meal_needs`; envío solo `claim_due_notifications` con `service_role`); claves (`node scripts/generate-vapid-keys.mjs`, `VAPID_KEYS`/`VAPID_SUBJECT`/`NOTIFICATIONS_CRON_SECRET` en `supabase/functions/.env` y `.env.production`, `VITE_VAPID_PUBLIC_KEY` en `.env.local` y en Vercel); producción: `npx supabase functions deploy send-notifications` y una vez en el SQL editor `select vault.create_secret('https://<ref>.supabase.co/functions/v1/send-notifications', 'notifications_url'); select vault.create_secret('<secreto>', 'notifications_cron_secret');`; los defectos de hora están en dos sitios; probar el push real en local con Chrome de escritorio sobre `vite preview` (localhost es contexto seguro).
- **VALIDATE**: lectura.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `buildPayload` thaw 2 ítems | pollo (almuerzo), lentejas 2 rac. (cena) | «Pasa a la nevera: pechuga de pollo (almuerzo) y lentejas, 2 rac. (cena).» | |
| `buildPayload` cooking | tomate frito abierto hace 2 días en nevera | title «Antes de cocinar la cena», body con «abierto hace 2 días» | |
| `buildPayload` body largo | 10 ítems | ≤ 180 car., termina en «…» | ✓ |
| `isValidCronSecret` | vacío / distinto / igual | false / false / true | ✓ |
| `mealNeedsFor` todos fuera | away de los 2 | comida omitida | ✓ |
| `mealNeedsFor` tanda | `cookOn` < fecha | `foodIds = []`, `dishIds` con el plato | ✓ |
| `mealNeedsFor` lunes con dieta nueva | dieta nueva `firstMeal = dinner` | almuerzo de la anterior | ✓ |
| `currentMeal` finde | sábado con horario de finde | usa horas de finde | |
| `base64UrlToBytes` | clave de 87 car. | 65 bytes, primero 0x04 | |
| `webPush.state` | permiso denegado | `denied` | ✓ |
| NotificationsPage | `subscribe` falla | alerta «No hemos podido activar…» | ✓ |

### pgTAP
Ver Task 2 (RLS de las 5 tablas, RPC, ventanas de hora, idempotencia, aislamiento entre casas, traslado congelador → nevera cancela).

### Edge Cases Checklist
- [x] Sin suscripciones → nada que enviar
- [x] Dos crons a la vez → `on conflict do nothing` (un solo envío)
- [x] Suscripción caducada (404/410) → se borra
- [x] Móvil que cambia de cuenta → endpoint pasa al nuevo usuario
- [x] Permiso denegado / navegador sin push / sin SW en dev
- [x] Cambio de hora (Madrid) en `send_at`
- [x] Comida libre / todos fuera / sin dieta vigente
- [x] Intruso de otra casa (RLS y filtro por `household_id` en funciones `security definer`)
- [ ] Cantidad congelada insuficiente (fuera de alcance, anotado)

---

## Validation Commands

### Static Analysis
```bash
npm run typecheck
npm run lint
```
EXPECT: cero errores

### Unit Tests
```bash
npx vitest run src/lib/mealNeeds.test.ts src/lib/mealSchedule.test.ts src/lib/notifications.test.ts src/platform supabase/functions/_shared/notifications.test.ts src/pages/NotificationsPage.test.tsx
```

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: todo verde y cobertura ≥ 80 %

### Database Validation
```bash
npm run db:reset
npm run db:test
npm run db:types
```
EXPECT: migraciones aplicadas, pgTAP verde, `src/types/database.ts` regenerado sin diferencias inesperadas

### Edge Function
```bash
curl -s -X POST http://127.0.0.1:56321/functions/v1/send-notifications -H "x-cron-secret: local-cron-secret"
```
EXPECT: 200 con `{claimed, sent, failed}` (o 503 si faltan las VAPID); 401 con otro secreto

### Build y E2E
```bash
npm run build
npm run test:e2e
```
EXPECT: build sin errores (precache sin crecer de más); E2E verde en los dos proyectos

### Manual Validation
- [ ] `node scripts/generate-vapid-keys.mjs` → poner las claves en `supabase/functions/.env` y `.env.local`; parar y arrancar Supabase
- [ ] `npm run build && npm run preview` en Chrome de escritorio, entrar como `dani@demo.test`, Más › Avisos › Activar avisos
- [ ] Dejar pollo solo en el congelador, con una comida de mañana que lo use; poner la hora de descongelar 2–3 min en el futuro; esperar al cron (o lanzar el `curl`) → llega «Descongela esta noche»; tocarla abre Stock › Congelador
- [ ] Repetir moviéndolo antes a la nevera → no llega
- [ ] Envase abierto de un alimento de la próxima comida + «minutos antes» ajustado → llega «Antes de cocinar…»; tocarla abre la ficha
- [ ] Pantallas Avisos y Perfil › Horario a 390 px en claro y oscuro; `/impeccable critique`

---

## Acceptance Criteria
- [ ] Todas las tareas hechas
- [ ] Validación completa verde (typecheck, lint, cobertura ≥ 80 %, `db:test`, build, E2E)
- [ ] Un traslado congelador → nevera deja de generar el aviso sin código extra en Stock
- [ ] Cada persona activa/desactiva sus avisos; el admin no toca los de la pareja
- [ ] Sin texto, endpoint ni claves en logs
- [ ] UI conforme a `DESIGN.md` en claro y oscuro a 390 px

## Completion Checklist
- [ ] Código sigue los patrones (Result, RLS, RPC `security definer` con `search_path = ''`)
- [ ] Errores en español con `role="alert"`; sin `console.log`
- [ ] Lógica pura con tests (`mealNeeds`, `_shared/notifications`, `mealSchedule`)
- [ ] Sin valores mágicos (constantes nombradas: horizonte, ventana, TTL, debounce)
- [ ] `CLAUDE.md` actualizado
- [ ] Sin alcance extra

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Fase 9 en paralelo** toca `TodayPage.tsx`, `MealCard.tsx`, `useDayPortions.ts`, `stockView.ts`, `MorePage.tsx`?, `router.tsx`/`paths.ts`, `src/types/database.ts` y añade migración | A | M | Cambios mínimos en «Hoy» (solo horas); timestamp de migración posterior a todas las existentes y revisar al fusionar; regenerar `database.ts` tras fusionar; la fase 9 no necesita llamar a nada nuevo (el envío lee el stock actual) |
| Base local compartida entre worktrees | M | M | Solo la subsesión que implementa lanza `db:reset`; avisar al usuario para relanzarlo en el worktree de la fase 9 |
| `kong` no resuelve desde el contenedor de Postgres | M | B | Alternativa `host.docker.internal:56321`; anotarlo |
| `jsr:@negrel/webpush` sin revisión criptográfica / API distinta a la documentada | M | M | Fijar `@0.5.0`; prueba manual real en Chrome; alternativa `@pushforge/builder` (Web Crypto) si falla |
| Web Push poco fiable en Android con ahorro de batería | M | M | `urgency: high`, TTL corto; prueba en los dos móviles (PRD) |
| Necesidades desactualizadas si nadie abre la app en 8 días | B | B | Horizonte de 8 días; anotado en NOT Building |
| Doble definición de horas por defecto (TS y SQL) | M | B | Comentario en los dos y test pgTAP que compare con los valores esperados |
| Plan gratuito pausa el proyecto y los jobs de `pg_cron` no se reanudan | B | M | Uso diario; documentar «tras despausar, comprobar `cron.job`» |

## Notes
- La 7a dejó los avisos derivados del stock (`stockNotices`); este plan mantiene la idea moviendo el cruce con el stock a SQL en el momento del envío.
- Open Question que resuelve la fase al probarse: «Fiabilidad del Web Push en Android» (Technical Risks del PRD).
- Fuentes de investigación: [negrel/webpush](https://github.com/negrel/webpush), [JSR @negrel/webpush](https://jsr.io/@negrel/webpush/doc), [Supabase: Scheduling Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions), [Supabase: pg_cron](https://supabase.com/docs/guides/database/extensions/pgcron).
