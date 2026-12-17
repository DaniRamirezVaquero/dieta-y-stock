# Plan: Push nativo (FCM)

## Summary
Los avisos de descongelar y de antes de cocinar llegan también al APK de Android (Capacitor) mediante Firebase Cloud Messaging. Reutilizamos todo lo de la fase 10: las mismas preferencias, el mismo reclamo idempotente (`claim_due_notifications` + `notification_log`) y el mismo pg_cron. Lo que cambia es que `push_subscriptions` pasa a guardar dos canales: `web` (Web Push/VAPID, como hasta ahora) y `fcm` (token de FCM). `send-notifications` envía cada suscripción por su canal. Si una persona tiene el APK registrado, el servidor solo le envía por FCM.

## User Story
Como persona de la casa que usa la app de Android, quiero que los avisos de descongelar y de antes de cocinar me lleguen en esa app y que al tocarlos se abra la pantalla del aviso, para no tener que instalar además la PWA desde Chrome.

## Problem → Solution
Hoy en el APK (WebView) no hay Web Push: `NotificationsPage` muestra `NATIVE_TEXT` («Los avisos llegan por la versión que instalas desde Chrome…»), y quien solo usa el APK no recibe avisos.
→ El APK pide permiso (`POST_NOTIFICATIONS`, Android 13+), obtiene un token de FCM y lo guarda con `save_push_subscription` (canal `fcm`). `send-notifications` firma un JWT RS256 con WebCrypto, consigue un access token OAuth2 y envía por FCM HTTP v1. Al tocar el aviso, la app navega a `url`. La PWA sigue recibiendo por Web Push salvo que esa persona tenga el APK.

## Metadata
- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: Phase 12b — Push nativo (FCM)
- **Estimated Files**: ~24 (8 nuevos, ~16 modificados)

## Decisiones del usuario (14-11-2026)
1. **Se mantienen los dos canales.** La PWA sigue con Web Push (VAPID) y el APK usa FCM, con las mismas preferencias y el mismo reclamo.
2. **El APK manda.** Si una persona tiene al menos una suscripción `fcm`, el servidor le envía solo por FCM y se salta sus suscripciones `web`, en cualquier dispositivo. Así no llegan avisos duplicados a un móvil con el APK y la PWA. En la PWA, la tarjeta «En este móvil» lo explica.

## Decisiones de diseño tomadas en el plan (justificadas)
- **`google-services.json` NO se commitea.** Firebase dice que no es un secreto: lleva el `project_id`, el `mobilesdk_app_id` y una API key restringida a Android. Aun así:
  - lleva una API key de Google que el *secret scanning* de GitHub detecta y que habría que restringir si el repo se hiciera público;
  - sigue la misma política que `keystore.properties`: lo que ata el APK a recursos de la cuenta se queda fuera del repo;
  - el APK lo compila una sola persona en una sola máquina, así que no hay CI que lo necesite.

  Se guarda en `android/app/google-services.json` (ignorado) con copia en `C:\Users\usuario\.secrets\google-services.json`. `scripts/build-apk.mjs` **falla con un mensaje claro** si falta. Sin él, Gradle compila (la plantilla de Capacitor aplica el plugin `google-services` solo si el fichero existe), pero `PushNotifications.register()` **cierra la app** porque Firebase no está inicializado.
- **La cuenta de servicio va como secreto de la Edge Function**: `FCM_SERVICE_ACCOUNT` es el JSON de la clave en una sola línea, igual que `VAPID_KEYS`. Va en `supabase/functions/.env` (local, opcional) y en `.env.production`, nunca en el repo ni en `.env.example` (allí solo el nombre vacío). El `project_id` sale del propio JSON.
- **Sin SDK de Firebase Admin**: con `fetch` y `crypto.subtle` de Deno basta (RS256 = `RSASSA-PKCS1-v1_5` + `SHA-256`, clave PKCS#8 del PEM).
- **Una sola tabla con una columna `channel`**, no una tabla nueva. En las filas `fcm`, el token va en `endpoint` («dirección de entrega»). Así siguen valiendo sin cambios `deletePushSubscription(endpoint)`, `isEndpointRegistered(endpoint)`, `releaseThisDevice`, el `unique(endpoint)`, la reasignación al cambiar de cuenta (`delete … where endpoint = ep`) y `record_notification_result` (por `id`).
- **El APK de la 12a sigue funcionando.** Vercel despliega la web antes de que se reinstale el APK, y el APK viejo no tiene el plugin. `nativePush` comprueba `Capacitor.isPluginAvailable('PushNotifications')`; si no está, devuelve `'unsupported'` y la pantalla dice que hay que actualizar la app de Android.

---

## UX Design

Lectura obligatoria P0: `DESIGN.md` y `PRODUCT.md`. Reutilizamos la tarjeta `DeviceCard` de `NotificationsPage` (`Card`, `CardTitle`, `CardDescription`, `Button` y `Button variant="outline"`). Mensajes con `role="status"` y `bg-warning-soft text-warning-foreground rounded-card` (avisos) o `text-primary` (estado correcto), iconos Lucide (`Check`, `BellOff`, `TriangleAlert`, `Smartphone`), `text-body`, zonas táctiles ≥ 44 px y solo tokens.

### Before
```
APK › Más › Avisos
┌───────────────────────────────────────────┐
│ En este móvil                             │
│ Los avisos llegan por la versión que      │
│ instalas desde Chrome. Ábrela y actívalos │
│ en Más › Avisos.                          │
└───────────────────────────────────────────┘
│ Preferencias (descongelar 21:00, …)       │
```

### After
```
APK (con plugin) › Más › Avisos
┌───────────────────────────────────────────┐
│ En este móvil                             │
│ [ Activar avisos ]  → diálogo de Android  │
│                       «Permitir notif.»   │
│ ✓ Este móvil recibe tus avisos.           │
│ [ Desactivar en este móvil ]              │
└───────────────────────────────────────────┘
APK viejo (12a, sin plugin):
│ Actualiza la app de Android para recibir  │
│ los avisos aquí. Mientras, llegan por la  │
│ versión que instalas desde Chrome.        │

PWA (Chrome) con APK registrado para esa persona:
│ ✓ Este móvil recibe tus avisos.           │
│ 📱 Mientras tengas la app de Android con   │
│   avisos, te llegan allí y no aquí.       │

Aviso en la bandeja de Android (canal «Avisos», importancia alta):
  [icono] Descongela esta noche
          Pasa a la nevera: pollo (almuerzo).
  tocar → abre la app en /stock?sitio=freezer
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Más › Avisos en el APK | Texto fijo `NATIVE_TEXT` | Mismos estados que en web: `prompt`, `denied`, `subscribed`, `unsupported` | El permiso se pide solo al pulsar «Activar avisos» |
| Permiso denegado en el APK | — | Mensaje `PUSH_DENIED_NATIVE` («…en Ajustes › Apps › Dieta y Stock › Notificaciones…») + «Ya los he activado» | El texto web menciona el navegador; en el APK no tiene sentido |
| Tocar el aviso (APK) | — | Abre la app (fría o en segundo plano) en `url` | Solo rutas propias (`safeAppPath`) |
| Aviso con la app abierta (APK) | — | Se muestra igualmente en la bandeja | `presentationOptions: ['alert','sound']` |
| PWA de alguien con APK | Recibe | Recibe solo el APK; la PWA lo explica | Decisión «El APK manda» |
| Cerrar sesión en el APK | — | Borra la fila `fcm` y `unregister()` (borra el token) | Igual que en web |

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md`, `PRODUCT.md` | all | Obligatorio en todo plan que toca UI |
| P0 | `src/platform/push.ts` | 1-111 | Interfaz `PushPlatform` y `webPush`; la nueva implementación la imita |
| P0 | `src/pages/NotificationsPage.tsx` | 1-251 | `DeviceCard`, `readPush`, `enable` y `disable`; aquí se enchufa la plataforma nativa |
| P0 | `supabase/migrations/20261114120000_notifications.sql` | 154-211, 313-457, 458-488 | Tabla `push_subscriptions`, `save_push_subscription`, `claim_due_notifications` (se redefine) y `record_notification_result` |
| P0 | `supabase/functions/send-notifications/index.ts` | 1-92 | Bucle de envío; se añade el canal FCM |
| P0 | `supabase/functions/_shared/notifications.ts` | 1-213 | `buildPayload`, `deliverAll`, `isGoneStatus` y tipos |
| P1 | `src/lib/notifications.ts` | 79-107 | `savePushSubscription`, `deletePushSubscription`, `isEndpointRegistered`, `releaseThisDevice` |
| P1 | `src/platform/health.ts` | 1-30, 194 | Patrón de import dinámico del plugin, «nunca lanza» y fábrica `healthPlatform()` |
| P1 | `src/platform/native.ts` | 1-14 | `isNativeApp`, `registerBackButton` (patrón de listener nativo en `main.tsx`) |
| P1 | `src/health/HealthSync.tsx` | 1-58 | Patrón de componente sin interfaz en `AppLayout` (al abrir y al volver ≥ 10 min) |
| P1 | `public/push-handler.js` | 8-19 | `safePath`: la validación de la ruta del aviso que hay que repetir en nativo |
| P1 | `scripts/build-apk.mjs` | 1-47 | Se añade la comprobación de `google-services.json` |
| P1 | `android/app/build.gradle` | 60-70 | Aplica `google-services` solo si existe el JSON |
| P1 | `android/app/src/main/AndroidManifest.xml` | all | Permisos con `tools:node="remove"`; aquí van el icono y el canal por defecto |
| P2 | `supabase/tests/notifications_rls.test.sql` | 1-40 (+ bloques de claim) | Helpers `login`, `as_service`, `sub()`, `plan(69)` |
| P2 | `src/platform/push.test.ts` | 1-40 | Cómo se finge el navegador con `vi.stubGlobal` |
| P2 | `supabase/functions/_shared/notifications.test.ts` | 1-30 | Helper `due()` y estilo de los tests de la lógica pura |
| P2 | `.claude/PRPs/plans/completed/capacitor-health-connect.plan.md` | Notes (726-729) | Lo que la 12a dejó para la 12b |
| P2 | `CLAUDE.md` | notas fase 10 y 12a | Despliegue de funciones, secretos, Vault y APK |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| `@capacitor/push-notifications` | capacitorjs.com/docs/apis/push-notifications; npm `latest` = **8.1.3** | API: `checkPermissions`, `requestPermissions`, `register`, `unregister`, `createChannel`, `listChannels`, `removeAllDeliveredNotifications`. Listeners: `registration` (`{value}`), `registrationError` (`{error}`), `pushNotificationReceived`, `pushNotificationActionPerformed` (`{actionId, notification: {id, data}}`). `firebaseMessagingVersion` por defecto 25.0.1; minSdk 24 |
| Permiso Android 13+ | Fuente del plugin (`PushNotificationsPlugin.java`) | El plugin declara `POST_NOTIFICATIONS` por anotación `@Permission` (alias `receive`). `requestPermissions()` lanza el diálogo en SDK ≥ 33 y da `granted` en ≤ 32. No hay que tocar el manifest |
| Token | Fuente del plugin | `register()` llama a `getToken()` y emite `registration` **en cada llamada**. `onNewToken` también lo emite. `unregister()` = `setAutoInitEnabled(false)` + `deleteToken()` |
| Tocar el aviso | Fuente del plugin | `handleOnNewIntent` → `notifyListeners('pushNotificationActionPerformed', …, true)` (**retenido** hasta que haya listener, vale con la app cerrada). Solo si el intent trae `google.message_id`. Las claves de `data` del mensaje llegan en `notification.data` |
| Primer plano | Docs + fuente | Con `presentationOptions` que incluya `alert`, el plugin crea la notificación local en el canal `channel_id` del mensaje (o el canal por defecto) |
| Canales | Docs del plugin | El canal de `channel_id` o el `default_notification_channel_id` del manifest **hay que crearlo** con `createChannel`; si no, FCM usa su canal de reserva |
| FCM HTTP v1 | firebase.google.com/docs/cloud-messaging/send/v1-api, reference `projects.messages` | `POST https://fcm.googleapis.com/v1/projects/{project_id}/messages:send`, cuerpo `{message:{token, notification:{title,body}, data:{…solo strings}, android:{priority, ttl:"14400s", collapse_key, notification:{channel_id, tag}}}}`. Límite de 4096 bytes. `validate_only: true` sirve para probar sin enviar |
| OAuth2 cuenta de servicio | developers.google.com/identity/protocols/oauth2/service-account#httprest | JWT `{alg:RS256,typ:JWT,kid}` con `iss`=client_email, `scope=https://www.googleapis.com/auth/firebase.messaging`, `aud=https://oauth2.googleapis.com/token`, `iat`, `exp ≤ iat+3600`. `POST https://oauth2.googleapis.com/token` (form) `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=…` → `{access_token, expires_in:3600}` |
| Errores FCM | reference `ErrorCode` | `UNREGISTERED` 404 → borrar el token. `INVALID_ARGUMENT` 400 → borrar solo si el payload es válido (aquí: **no** se borra). `SENDER_ID_MISMATCH` 403 = configuración. `QUOTA_EXCEEDED` 429, `UNAVAILABLE` 503 e `INTERNAL` 500 = reintento |
| Tokens | firebase.google.com/docs/cloud-messaging/manage-tokens | Cambian al reinstalar, borrar datos o restaurar en otro móvil, y cuando Google los rota. Caducan tras 270 días de inactividad. Recomendación: volver a subir el token al arrancar |
| Coste | Plan Spark de Firebase | FCM no tiene coste por mensaje. Cupo de 600k mensajes/min por proyecto; por dispositivo, 240/min |

---

## Patterns to Mirror

### NAMING_CONVENTION
```ts
// SOURCE: src/platform/health.ts:194 y src/platform/push.ts:55
export const healthPlatform = (): HealthPlatform => (isNativeApp() ? nativeHealth : webHealth)
export const webPush: PushPlatform = { async state() { … } }
```
→ Nuevos: `nativePush: PushPlatform`, `pushPlatform = (): PushPlatform => (isNativeApp() ? nativePush : webPush)`, `registerPushTap()`, `NativePushSync`. Mensajes en constantes `PUSH_*` en español.

### ERROR_HANDLING (plataforma: nunca lanza, `Result`)
```ts
// SOURCE: src/platform/push.ts:56-66, 77-96
async state() {
  try { … return subscription ? 'subscribed' : 'prompt' } catch { return 'unsupported' }
},
async subscribe() {
  …
  try {
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') return failure(PUSH_DENIED)
    …
    return success({ endpoint: json.endpoint, p256dh, auth })
  } catch { return failure(PUSH_FAILED) }
},
```

### PLUGIN_LOADING (import dinámico, solo en el APK)
```ts
// SOURCE: src/platform/health.ts:29-30
const loadPlugin = async () => (await import('@capgo/capacitor-health')).Health
type Plugin = Awaited<ReturnType<typeof loadPlugin>>
```

### LOGGING_PATTERN (Edge Function: solo pasos y códigos)
```ts
// SOURCE: supabase/functions/send-notifications/index.ts:55, 69, 76
if (!gone) console.error('send-notifications', { step: 'push', status })
console.error('send-notifications', { step: 'config', reason: 'vapid' })
console.error('send-notifications', { step: 'claim', reason: error.code })
```
Nunca tokens, endpoints, claves, el JWT ni textos del aviso.

### REPOSITORY_PATTERN (cliente → RPC / tabla con RLS)
```ts
// SOURCE: src/lib/notifications.ts:79-94
export async function savePushSubscription(householdId: string, keys: PushKeys): Promise<Result<null>> {
  const { error } = await supabase.rpc('save_push_subscription', { hid: householdId, sub: keys })
  return error ? failure(catalogErrorMessage(error, SAVE_FAILED)) : success(null)
}
export async function isEndpointRegistered(endpoint: string): Promise<Result<boolean>> {
  const { data, error } = await supabase.from('push_subscriptions').select('id').eq('endpoint', endpoint).maybeSingle()
  return error ? failure(LOAD_FAILED) : success(data !== null)
}
```

### SERVICE_PATTERN (lógica pura inyectable en `_shared`)
```ts
// SOURCE: supabase/functions/_shared/notifications.ts:146-150, 186-191
export type Sender = (due: DueNotification, subscription: PushSubscriptionRow) => Promise<SendOutcome>
export async function deliverAll(due, send: Sender, record: Recorder, options = {}) { … }
```
`_shared/*.ts` sin `Deno`, `jsr:` ni `npm:`; se prueba con Vitest. `crypto.subtle` y `fetch` son globales en Deno y en Node 20+, así que se pueden usar en `_shared` (inyectando `fetch`).

### SQL_PATTERN (RPC security definer, validación y errores)
```sql
-- SOURCE: supabase/migrations/20261114120000_notifications.sql:179-211
create function public.save_push_subscription(hid uuid, sub jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
…
  if uid is null or not (select private.is_household_member(hid)) then
    raise exception 'not_member' using errcode = '42501';
  end if;
…
  delete from public.push_subscriptions where endpoint = ep;
  insert into public.push_subscriptions (household_id, user_id, endpoint, p256dh, auth) values (…) returning id into sid;
…
revoke execute on function public.save_push_subscription(uuid, jsonb) from public, anon;
grant execute on function public.save_push_subscription(uuid, jsonb) to authenticated;
```

### SYNC_COMPONENT (sin interfaz, en `AppLayout`)
```tsx
// SOURCE: src/health/HealthSync.tsx:15-57
export function HealthSync({ platform, sync = syncHealth }: HealthSyncProps) {
  const auth = useAuth()
  … useEffect(() => { let stopped = false; let inFlight = false; let lastSyncAt = 0
    async function run() { if (inFlight || stopped) return … }
    function onVisible() { if (document.visibilityState === 'visible' && Date.now() - lastSyncAt >= SYNC_MIN_INTERVAL_MS) void run() }
    document.addEventListener('visibilitychange', onVisible); void run()
    return () => { stopped = true; document.removeEventListener('visibilitychange', onVisible) }
  }, [householdId, userId, platform, sync])
  return null
}
```

### TEST_STRUCTURE
```ts
// SOURCE: src/platform/push.test.ts:1-40  → vi.stubGlobal para fingir el navegador
// SOURCE: supabase/functions/_shared/notifications.test.ts:16-26 → helper due(overrides)
const due = (overrides: Partial<DueNotification>): DueNotification => ({ log_id: 1, user_id: 'u1', kind: 'thaw', … , subscriptions: [], ...overrides })
```
```sql
-- SOURCE: supabase/tests/notifications_rls.test.sql:1-30 → plan(N), pg_temp.login(uid), pg_temp.as_service(), pg_temp.sub(endpoint)
```

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `supabase/migrations/20261120120000_push_fcm.sql` | CREATE | Columna `channel`, checks por canal, `save_push_subscription` v2, `private.push_targets`, `claim_due_notifications` redefinida («El APK manda»). Va después de `20261119130000` y no choca con `20261117120000` (PR #18) |
| `supabase/tests/notifications_rls.test.sql` | UPDATE | Tests del canal `fcm`, validación, reasignación, regla «El APK manda»; sube `plan(69)` |
| `src/types/database.ts` | UPDATE | `npm run db:types` (columna `channel`; `p256dh` y `auth` pasan a `string \| null`) |
| `supabase/functions/_shared/fcm.ts` | CREATE | Lógica pura: parseo de la cuenta de servicio, PEM → PKCS#8, JWT RS256, caché del access token, mensaje FCM, clasificación de respuestas |
| `supabase/functions/_shared/fcm.test.ts` | CREATE | Tests con una clave RSA generada en el test |
| `supabase/functions/_shared/notifications.ts` | UPDATE | `PushSubscriptionRow` con `channel` (unión discriminada) |
| `supabase/functions/_shared/notifications.test.ts` | UPDATE | Ajustar los fixtures de `subscriptions` |
| `supabase/functions/send-notifications/index.ts` | UPDATE | Envío por canal; 503 solo si no hay ningún canal configurado |
| `supabase/functions/.env.example` | UPDATE | `FCM_SERVICE_ACCOUNT=` vacío con comentario |
| `src/platform/push.ts` | UPDATE | `PushRegistration` (unión por canal), `nativePush`, `pushPlatform()`, `PUSH_DENIED_NATIVE`, `PUSH_CHANNEL_ID` |
| `src/platform/push.test.ts` | UPDATE | Tests de `nativePush` con el plugin mockeado |
| `src/platform/pushTap.ts` | CREATE | `safeAppPath(url)` (puro) + `registerPushTap(navigate)` |
| `src/platform/pushTap.test.ts` | CREATE | Tests de `safeAppPath` y del listener |
| `src/main.tsx` | UPDATE | `registerPushTap((path) => void router.navigate(path))` |
| `src/lib/notifications.ts` | UPDATE | Tipo `PushRegistration`; `releaseThisDevice` por defecto `pushPlatform()`; `hasNativeDevice()` |
| `src/lib/notifications.test.ts` | UPDATE | `hasNativeDevice`, `releaseThisDevice` nativo |
| `src/notifications/NativePushSync.tsx` | CREATE | Vuelve a subir el token si FCM lo rota (al abrir y al volver ≥ 10 min) |
| `src/notifications/NativePushSync.test.tsx` | CREATE | Tests del componente |
| `src/layouts/AppLayout.tsx` | UPDATE | Montar `<NativePushSync />` |
| `src/pages/NotificationsPage.tsx` | UPDATE | Plataforma por defecto `pushPlatform()`, textos nativos, aviso en la PWA si hay APK |
| `src/pages/NotificationsPage.test.tsx` | UPDATE | Estados nativos y aviso «te llegan en la app de Android» |
| `src/auth/AuthProvider.tsx` | (sin cambio) | `releaseThisDevice()` ya usa la plataforma por defecto, que cambia en `notifications.ts` |
| `package.json` / `package-lock.json` | UPDATE | `@capacitor/push-notifications@^8.1.3` |
| `capacitor.config.ts` | UPDATE | `plugins.PushNotifications.presentationOptions: ['alert', 'sound']` |
| `android/` (`cap sync`) | UPDATE | `capacitor.build.gradle`, `capacitor.settings.gradle` con el plugin |
| `android/app/src/main/AndroidManifest.xml` | UPDATE | `default_notification_icon`, `default_notification_color`, `default_notification_channel_id` |
| `android/app/src/main/res/drawable/ic_stat_aviso.xml` | CREATE | Icono pequeño monocromo (vector blanco) |
| `android/app/src/main/res/values/strings.xml` | UPDATE | `default_notification_channel_id` = `avisos` |
| `android/app/src/main/res/values/colors.xml` | CREATE/UPDATE | `aviso_color` = `#2F6B4F` (el `--primary` claro; en recursos Android el hex es obligado) |
| `.gitignore` | UPDATE | `android/app/google-services.json` |
| `scripts/build-apk.mjs` | UPDATE | Fallar si falta `android/app/google-services.json` |
| `CLAUDE.md` | UPDATE | Nota «Push nativo (fase 12b)» |

## NOT Building

- Quitar Web Push o VAPID (decisión: se mantienen los dos canales).
- iOS / APNs.
- Mensajes *data-only* ni un `FirebaseMessagingService` propio. Usamos mensajes con `notification`, que Android pinta solo con la app cerrada.
- Acciones en la notificación (botones «Hecho», «Posponer»), agrupación o insignias.
- Avisos nuevos o cambios en las reglas de `claim_due_notifications`. Solo cambia el reparto de suscripciones.
- `fid` (Firebase Installation ID) en vez de `token`. El plugin devuelve el token de registro; ver Riesgos.
- `android_v2` (AndroidConfigV2) en vez de `android`.
- Purga programada de tokens inactivos: basta con `UNREGISTERED`/404 → `gone` y con volver a subir el token al abrir.
- Publicar en Google Play o firmar en CI.
- Notificaciones de prueba desde la interfaz («Enviar aviso de prueba»).

---

## Step-by-Step Tasks

### Task 0: Firebase (manual, la persona usuaria)
- **ACTION**: Crear el proyecto y las credenciales (coste 0, plan Spark).
- **IMPLEMENT** (guía para el usuario; quien implemente no lo hace por él):
  1. console.firebase.google.com → «Añadir proyecto» (sin Analytics) → «Añadir app» Android con el paquete **`es.dietaystock.app`** (no se puede cambiar).
  2. Descargar `google-services.json` → `android/app/google-services.json` y una copia en `C:\Users\usuario\.secrets\google-services.json`.
  3. Configuración del proyecto → Cuentas de servicio → «Generar nueva clave privada» → `C:\Users\usuario\.secrets\firebase-sa.json`. Debe quedar habilitada la «Firebase Cloud Messaging API (V1)» (viene activa en los proyectos nuevos).
  4. Opcional: en Google Cloud → Credenciales, restringir la API key del JSON a apps Android con el paquete y el SHA-1 de la firma.
- **GOTCHA**: la clave de la cuenta de servicio da acceso a todo el proyecto: nunca al repo ni a `supabase/functions/.env` si este se compartiera. La variable lleva el JSON en **una línea** (con `\n` escapados dentro de `private_key`, que es como viene).
- **VALIDATE**: los dos ficheros existen fuera del repo; `git status` no muestra `google-services.json` tras la Task 11.

### Task 1: Migración `20261120120000_push_fcm.sql`
- **ACTION**: Crear la migración.
- **IMPLEMENT**:
  ```sql
  -- Push nativo (fase 12b): cada suscripción tiene canal. 'web' = Web Push (endpoint https + p256dh + auth);
  -- 'fcm' = token de Firebase Cloud Messaging en `endpoint` (sin claves). Si una persona tiene alguna 'fcm', solo se
  -- le envía por FCM («el APK manda»): así un móvil con la PWA y el APK no recibe el aviso dos veces.
  alter table public.push_subscriptions
    add column channel text not null default 'web' check (channel in ('web', 'fcm'));
  alter table public.push_subscriptions alter column p256dh drop not null, alter column auth drop not null;
  alter table public.push_subscriptions
    drop constraint push_subscriptions_endpoint_check,
    drop constraint push_subscriptions_p256dh_check,
    drop constraint push_subscriptions_auth_check;
  alter table public.push_subscriptions add constraint push_subscriptions_channel_shape check (
    (channel = 'web' and endpoint like 'https://%' and char_length(endpoint) <= 1000
      and char_length(p256dh) between 20 and 200 and char_length(auth) between 10 and 100)
    or (channel = 'fcm' and endpoint !~ '\s' and char_length(endpoint) between 20 and 4096
      and p256dh is null and auth is null)
  );
  create index push_subscriptions_fcm_idx on public.push_subscriptions (household_id, user_id) where channel = 'fcm';
  ```
  - **Comprobar antes los nombres reales de los checks** (`select conname from pg_constraint where conrelid = 'public.push_subscriptions'::regclass;` en local). Postgres los llama `<tabla>_<columna>_check`; si difieren, usar los reales. No usar `if exists`: un nombre equivocado dejaría el check viejo y las filas `fcm` fallarían, y el error es mejor que el silencio.
  - `create or replace function public.save_push_subscription(hid uuid, sub jsonb)` (misma firma: los grants se conservan, pero se repiten `revoke`/`grant` igual que en la original):
    - `ch := coalesce(sub->>'channel', 'web')`; si no está en `('web','fcm')` → `invalid_subscription`.
    - `web`: la validación de hoy.
    - `fcm`: `ep := sub->>'endpoint'`, no nulo, sin espacios, 20–4096 caracteres; `p256dh` y `auth` deben venir ausentes o nulos.
    - `delete … where endpoint = ep;` + `insert (household_id, user_id, channel, endpoint, p256dh, auth)` con `null` en las claves si es `fcm`.
  - Helper:
    ```sql
    create function private.push_targets(hid uuid, uid uuid) returns jsonb
    language sql stable security definer set search_path = '' as $$
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', ps.id, 'channel', ps.channel, 'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth)), '[]'::jsonb)
      from public.push_subscriptions ps
      where ps.household_id = hid and ps.user_id = uid
        and (ps.channel = 'fcm' or not exists (
          select 1 from public.push_subscriptions f
          where f.household_id = hid and f.user_id = uid and f.channel = 'fcm'));
    $$;
    revoke execute on function private.push_targets(uuid, uuid) from public, anon, authenticated;
    ```
  - `create or replace function public.claim_due_notifications(at_time timestamptz default now())`: **copia literal** de `20261114120000_notifications.sql:313-454` cambiando solo los dos subselect `'subscriptions', (select coalesce(jsonb_agg(...)) … )` (líneas ~390-393 y ~442-445) por `'subscriptions', private.push_targets(p.household_id, p.user_id)`. Repetir `revoke … from public, anon, authenticated; grant … to service_role;`.
- **MIRROR**: SQL_PATTERN; comentarios en español al principio.
- **GOTCHA**:
  - Antes de copiar, comprobar que ninguna migración posterior a `20261114120000` redefine `claim_due_notifications` (hoy solo está ahí; el PR #18 `20261117120000` es de Mercadona). Si al integrar con master apareciera otra redefinición, la copia tiene que partir de la última.
  - `record_notification_result` no cambia: borra por `id` y no mira el canal.
  - No hace falta `notify pgrst, 'reload schema'`.
- **VALIDATE**: `npm run db:reset` sin errores; `npm run db:test` en verde tras la Task 2.

### Task 2: Tests pgTAP
- **ACTION**: Ampliar `supabase/tests/notifications_rls.test.sql` y subir `plan(69)` al nuevo total.
- **IMPLEMENT** (helper `pg_temp.fcm(token text)` → `jsonb_build_object('channel','fcm','endpoint', token)`):
  1. `save_push_subscription` con `fcm` válido guarda `channel='fcm'` y `p256dh`/`auth` nulos.
  2. `fcm` con `p256dh` → `throws_ok … 'invalid_subscription'`.
  3. `fcm` con espacios o con < 20 caracteres → `invalid_subscription`.
  4. `channel` desconocido → `invalid_subscription`.
  5. Web sin `channel` (formato de la fase 10) sigue valiendo y queda `channel='web'`.
  6. El mismo token guardado por la otra persona de la casa pasa a ella (una sola fila).
  7. Insert directo de `authenticated` sigue prohibido.
  8. `claim_due_notifications` con una persona que solo tiene `web` → `subscriptions` con su fila web y `channel='web'`.
  9. La misma persona con `web` + `fcm` → `subscriptions` solo con la `fcm`.
  10. La otra persona (solo `web`) no se ve afectada por la `fcm` de la primera.
  11. `record_notification_result` con `gone` = id de la fila `fcm` la borra, y en el siguiente reclamo vuelve a salir la `web`.
  12. `private.push_targets` no es ejecutable por `authenticated`.
- **MIRROR**: helpers `pg_temp.login`, `pg_temp.as_service`, `pg_temp.sub`; los bloques de claim existentes del mismo fichero (fijan `meal_needs`, horario y `at_time`).
- **VALIDATE**: `npm run db:test`.

### Task 3: Tipos
- **ACTION**: `npm run db:types`.
- **GOTCHA**: `p256dh` y `auth` pasan a `string | null`. Revisar con `npm run typecheck` los usos (solo `src/lib/notifications.ts`, que no lee esas columnas).
- **VALIDATE**: `npm run typecheck`.

### Task 4: `_shared/fcm.ts` (lógica pura)
- **ACTION**: Crear el módulo sin `Deno`, `jsr:` ni `npm:`.
- **IMPLEMENT**:
  ```ts
  export type ServiceAccount = { project_id: string; client_email: string; private_key: string; private_key_id?: string }
  export const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'
  export const TOKEN_URL = 'https://oauth2.googleapis.com/token'
  export const ANDROID_CHANNEL_ID = 'avisos'   // = PUSH_CHANNEL_ID en src/platform/push.ts: si cambias uno, cambia el otro
  export const TOKEN_LIFETIME_S = 3600
  export const TOKEN_REFRESH_MARGIN_S = 300

  export function parseServiceAccount(raw: string): ServiceAccount | null      // JSON.parse + comprobar campos y PEM; null si no vale
  export function pemToPkcs8(pem: string): ArrayBuffer                         // quita BEGIN/END PRIVATE KEY y saltos, atob
  export const base64UrlEncode = (bytes: Uint8Array | string): string => …
  export async function signJwt(account: ServiceAccount, nowS: number, subtle = crypto.subtle): Promise<string>
    // header {alg:'RS256', typ:'JWT', kid: private_key_id}; claims {iss: client_email, scope: FCM_SCOPE, aud: TOKEN_URL,
    // iat: nowS, exp: nowS + TOKEN_LIFETIME_S}; importKey('pkcs8', der, {name:'RSASSA-PKCS1-v1_5', hash:'SHA-256'}, false, ['sign'])
  export type AccessToken = { value: string; expiresAtS: number }
  export function createTokenSource(account: ServiceAccount, fetchFn: typeof fetch, now = () => Date.now() / 1000)
    : { get(): Promise<string | null>; invalidate(): void }
    // caché en memoria; renueva si faltan < TOKEN_REFRESH_MARGIN_S; POST form grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer
    // &assertion=…; null si la respuesta no es 200 o no trae access_token. Un solo fetch en vuelo (promesa compartida).
  export function buildFcmMessage(token: string, payload: PushPayload, ttlS: number, collapseKey: string)
    // { message: { token, notification: { title, body },
    //   data: { url: payload.url, tag: payload.tag },              // SOLO strings
    //   android: { priority: 'high', ttl: `${ttlS}s`, collapse_key: collapseKey,
    //              notification: { channel_id: ANDROID_CHANNEL_ID, tag: payload.tag } } } }
  export function fcmOutcome(status: number, body: unknown): SendOutcome & { code: string }
    // 200 → {ok:true, gone:false, code:'ok'}; errorCode de body.error.details[] (@type …FcmError) o body.error.status;
    // gone = status 404 || errorCode === 'UNREGISTERED'; el resto {ok:false, gone:false, code}
  ```
  - `PushPayload` y `SendOutcome` se importan de `./notifications.ts`.
  - `collapseKey` = `payload.tag` (`thaw-<fecha>` / `cooking-<fecha>-<comida>`).
- **MIRROR**: SERVICE_PATTERN; comentarios en español; las dependencias (`fetch`, `subtle`, `now`) se inyectan para el test.
- **GOTCHA**:
  - `data` solo admite strings (un número da 400 INVALID_ARGUMENT).
  - El PEM de la cuenta de servicio es PKCS#8 (`BEGIN PRIVATE KEY`), no PKCS#1.
  - `private_key` viene con `\n` literales que `JSON.parse` ya convierte en saltos de línea.
  - El reloj de la Edge Function va bien, pero conviene usar `iat = now - 30` para tolerar desfases (si no, `invalid_grant`).
  - Tamaño máximo de 4096 bytes: `buildPayload` ya trunca el cuerpo a 180 caracteres.
  - `priority` en minúscula, como en los ejemplos de Firebase. Si FCM lo rechazara, `validate_only` lo dirá (Manual Validation).
- **VALIDATE**: Task 5.

### Task 5: `_shared/fcm.test.ts`
- **ACTION**: Tests Vitest. La clave se genera en el test: `crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5', modulusLength:2048, publicExponent:new Uint8Array([1,0,1]), hash:'SHA-256'}, true, ['sign','verify'])` + `exportKey('pkcs8')` → PEM.
- **IMPLEMENT**: ver la tabla de Unit Tests (JWT verificable con la pública; claims; caché; renovación; `fcmOutcome`; `buildFcmMessage`; `parseServiceAccount` con JSON roto o sin campos).
- **VALIDATE**: `npx vitest run supabase/functions/_shared`.

### Task 6: `_shared/notifications.ts`
- **ACTION**: Tipar las suscripciones por canal.
- **IMPLEMENT**:
  ```ts
  export type PushSubscriptionRow =
    | { id: string; channel: 'web'; endpoint: string; p256dh: string; auth: string }
    | { id: string; channel: 'fcm'; endpoint: string; p256dh: null; auth: null }
  ```
  `deliverAll` no cambia. Ajustar los fixtures de `notifications.test.ts` (`channel: 'web'`).
- **VALIDATE**: `npx vitest run supabase/functions/_shared/notifications.test.ts`.

### Task 7: `send-notifications/index.ts`
- **ACTION**: Envío por canal.
- **IMPLEMENT**:
  - `getAppServer()` sin cambios (VAPID, opcional).
  - `getFcm()`: una vez por arranque, `parseServiceAccount(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '')` → `{ account, tokens: createTokenSource(account, fetch) }` o `null`.
  - Tras comprobar el secreto del cron: si `!vapid && !fcm` → `console.error('send-notifications', { step: 'config', reason: 'no_channels' })` y `503 { error: 'push_not_configured' }`, **sin reclamar**. Si falta solo uno, `console.error(… { step: 'config', reason: 'vapid' | 'fcm' })` una vez por petición y se sigue.
  - `sendOne(due, sub)`:
    - `sub.channel === 'web'` → el `sendOne` de hoy, o `{ok:false, gone:false}` si no hay VAPID.
    - `fcm` → si no hay FCM `{ok:false, gone:false}`; si no, `token = await fcm.tokens.get()`; sin token `console.error({step:'oauth'})` y fallo. `fetch(\`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send\`, { method:'POST', headers:{ Authorization:\`Bearer ${token}\`, 'Content-Type':'application/json' }, body: JSON.stringify(buildFcmMessage(sub.endpoint, buildPayload(due), ttlFor(due.kind), buildPayload(due).tag)) })`; `outcome = fcmOutcome(res.status, await res.json().catch(() => null))`; si `res.status === 401` → `fcm.tokens.invalidate()`; si `!ok && !gone` → `console.error('send-notifications', { step: 'push', channel: 'fcm', status: res.status, code: outcome.code })`.
  - Cambiar el log web a `{ step: 'push', channel: 'web', status }`.
  - Respuesta 200 `{claimed, sent, failed}` igual.
- **MIRROR**: LOGGING_PATTERN; ERROR_HANDLING (`try/catch` → `{ok:false, gone:false}`); `deliverAll` ya aplica el timeout de 10 s.
- **GOTCHA**:
  - Con solo VAPID configurado (local de hoy), las filas `fcm` cuentan como fallidas: el aviso se vuelve a reclamar durante la ventana de 30 min y se pierde para esa persona. Por eso **`FCM_SERVICE_ACCOUNT` es obligatorio en producción**; lo dice la nota de `CLAUDE.md`.
  - No loguear `sub.endpoint` (el token).
- **VALIDATE**: `npx supabase functions serve send-notifications` + `curl -X POST -H "x-cron-secret: local-cron-secret" http://127.0.0.1:56321/functions/v1/send-notifications` → 200 `{claimed:0,…}`; sin ninguna clave → 503.

### Task 8: Plataforma nativa (`src/platform/push.ts`)
- **ACTION**: Generalizar la interfaz y añadir `nativePush`.
- **IMPLEMENT**:
  ```ts
  // Lo que se guarda en el servidor: Web Push (endpoint + claves) o token de FCM (en `endpoint`).
  export type PushRegistration =
    | { channel: 'web'; endpoint: string; p256dh: string; auth: string }
    | { channel: 'fcm'; endpoint: string }
  export type PushPlatform = { state(); endpoint(); subscribe(): Promise<Result<PushRegistration>>; unsubscribe() }
  export const PUSH_CHANNEL_ID = 'avisos' // = ANDROID_CHANNEL_ID en supabase/functions/_shared/fcm.ts
  export const PUSH_DENIED_NATIVE = 'Has bloqueado los avisos. Actívalos en Ajustes › Apps › Dieta y Stock › Notificaciones y vuelve aquí.'
  export const TOKEN_TIMEOUT_MS = 10_000
  const TOKEN_KEY = 'push.fcmToken'   // token de ESTE móvil (localStorage, try/catch)
  ```
  - `webPush.subscribe` devuelve `{ channel: 'web', endpoint, p256dh, auth }`.
  - `const loadPlugin = async () => (await import('@capacitor/push-notifications')).PushNotifications`.
  - `available = () => isNativeApp() && Capacitor.isPluginAvailable('PushNotifications')` (APK de la 12a → `false`).
  - `export async function ensureChannel(plugin)` → `plugin.createChannel({ id: PUSH_CHANNEL_ID, name: 'Avisos', description: 'Descongelar y antes de cocinar', importance: 4, visibility: 1, vibration: true })`. Es idempotente; se llama en `subscribe` y en `NativePushSync`.
  - `export async function fetchToken(plugin): Promise<string | null>`: añade los listeners `registration` y `registrationError`, llama a `register()`, resuelve con el primer evento o `null` a los `TOKEN_TIMEOUT_MS`, y en `finally` quita los dos handles (`handle.remove()`).
  - `nativePush`:
    - `state()`: `!available()` → `'unsupported'`; `checkPermissions().receive`: `'denied'` → `'denied'`; `'granted'` y hay `TOKEN_KEY` → `'subscribed'`; si no, `'prompt'`. Con `catch` → `'unsupported'`.
    - `endpoint()`: lee `TOKEN_KEY` (null si no hay).
    - `subscribe()`: `requestPermissions()` → si no es `'granted'`, `failure(PUSH_DENIED_NATIVE)`; `ensureChannel`; `fetchToken` → `null` ⇒ `failure(PUSH_FAILED)`; guardar en `TOKEN_KEY`; `success({ channel: 'fcm', endpoint: token })`.
    - `unsubscribe()`: `token = TOKEN_KEY`; `await plugin.unregister()`; borrar la clave; `removeAllDeliveredNotifications()` opcional; `success(token)`; con `catch` → `failure(PUSH_UNSUBSCRIBE_FAILED)`.
  - `export const pushPlatform = (): PushPlatform => (isNativeApp() ? nativePush : webPush)`.
  - Actualizar el comentario de la cabecera (ya no «la fase 12 sustituirá»).
- **MIRROR**: ERROR_HANDLING, PLUGIN_LOADING, NAMING_CONVENTION.
- **IMPORTS**: `import { Capacitor } from '@capacitor/core'`, `import { isNativeApp } from '@/platform/native'`.
- **GOTCHA**:
  - `register()` emite `registration` de forma asíncrona: hay que añadir el listener **antes** de llamar a `register()`.
  - Si `google-services.json` faltaba al compilar, `register()` cierra la app (lo evita la Task 11).
  - `checkPermissions().receive` puede ser `'prompt-with-rationale'` → tratarlo como `'prompt'`.
  - En Android ≤ 12 `requestPermissions()` da `granted` sin diálogo.
- **VALIDATE**: `src/platform/push.test.ts` con `vi.mock('@capacitor/push-notifications')` y `vi.mock('@capacitor/core')` (ver Testing Strategy).

### Task 9: Tocar el aviso (`src/platform/pushTap.ts`)
- **ACTION**: Abrir la ruta del aviso.
- **IMPLEMENT**:
  ```ts
  // Solo rutas de la propia app (misma regla que safePath de public/push-handler.js: si cambias una, cambia la otra).
  export function safeAppPath(url: unknown, origin = window.location.origin): string {
    if (typeof url !== 'string') return '/'
    try { const parsed = new URL(url, origin); return parsed.origin === origin ? parsed.pathname + parsed.search + parsed.hash : '/' }
    catch { return '/' }
  }
  // En el APK: al tocar un aviso (con la app abierta, en segundo plano o cerrada: el plugin retiene el evento) navega a su ruta.
  export function registerPushTap(navigate: (path: string) => void): void {
    if (!isNativeApp() || !Capacitor.isPluginAvailable('PushNotifications')) return
    void import('@capacitor/push-notifications').then(({ PushNotifications }) =>
      PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) =>
        navigate(safeAppPath((notification.data as Record<string, unknown> | undefined)?.url))))
      .catch(() => {})
  }
  ```
  En `src/main.tsx`: `import { router } from '@/routes/router'` y `registerPushTap((path) => void router.navigate(path))` junto a `registerBackButton()`.
- **GOTCHA**:
  - En el WebView el origen es el de `CAP_SERVER_URL` (Vercel), así que `safeAppPath` compara con `window.location.origin`, que es ese.
  - Rutas como `/ficha/:fecha/:comida` necesitan sesión: el router ya redirige a login si no la hay.
  - Si el usuario no está en el WebView aún (arranque en frío), el evento queda retenido hasta el `addListener`.
- **VALIDATE**: `src/platform/pushTap.test.ts`.

### Task 10: Cliente de notificaciones y pantalla
- **ACTION**: Enchufar la plataforma nativa.
- **IMPLEMENT**:
  - `src/lib/notifications.ts`:
    - `savePushSubscription(householdId, registration: PushRegistration)` (envía tal cual).
    - `releaseThisDevice(platform: PushPlatform = pushPlatform())`.
    - Nueva función:
      ```ts
      // ¿Tiene esta persona la app de Android con avisos? Entonces el servidor solo le envía por FCM («el APK manda»).
      export async function hasNativeDevice(): Promise<Result<boolean>> {
        const { data, error } = await supabase.from('push_subscriptions').select('id').eq('channel', 'fcm').limit(1)
        return error ? failure(LOAD_FAILED) : success((data ?? []).length > 0)
      }
      ```
      La RLS limita a las filas propias.
  - `src/pages/NotificationsPage.tsx`:
    - Parámetro por defecto `platform = pushPlatform()`.
    - Sustituir `NATIVE_TEXT` por `NATIVE_UPDATE_TEXT = 'Actualiza la app de Android para recibir los avisos aquí. Mientras, llegan por la versión que instalas desde Chrome.'` (solo `unsupported` + `native`).
    - En `denied` mostrar `native ? PUSH_DENIED_NATIVE : PUSH_DENIED`.
    - En web (`!native`), cuando `push === 'subscribed'`, cargar `hasNativeDevice()` junto a lo demás (en el `Promise.all`; un fallo de esta consulta no rompe la pantalla: `false`). Si es `true`, añadir bajo `SUBSCRIBED_TEXT` un `<p role="status">` con `Smartphone` y `NATIVE_ELSEWHERE_TEXT = 'Mientras tengas avisos en la app de Android, te llegan allí y no aquí.'` (`text-body text-muted-foreground`, `size-5`, `strokeWidth={1.9}`).
    - Quitar el comentario «aún van por la PWA (fase 12b)».
- **MIRROR**: REPOSITORY_PATTERN; `DeviceCard` existente; DESIGN.md (tokens, Lucide, ≥ 44 px).
- **GOTCHA**: `readPush` sigue igual: compara el token con `isEndpointRegistered`, así que otra cuenta que usó el móvil cuenta como `prompt` y «Activar avisos» lo reasigna. `subscribe()` en nativo vuelve a llamar a `register()` y puede devolver el mismo token, cosa que la RPC ya admite.
- **VALIDATE**: `npx vitest run src/pages/NotificationsPage.test.tsx src/lib/notifications.test.ts`.

### Task 11: `NativePushSync` (rotación del token)
- **ACTION**: Crear `src/notifications/NativePushSync.tsx` y montarlo en `AppLayout` junto a `HealthSync`.
- **IMPLEMENT**:
  - Props inyectables: `{ platformAvailable?: () => boolean; refresh?: typeof refreshNativeToken }`.
  - Lógica en `src/lib/notifications.ts` (testeable):
    ```ts
    // Si FCM rota el token (reinstalar no: eso borra el localStorage; sí al restaurar o cuando Google lo renueva),
    // sube el nuevo y borra el viejo. Solo si el token guardado es de ESTA persona. Nunca lanza.
    export async function refreshNativeToken(householdId: string, deps = defaultNativeDeps): Promise<void>
    ```
    1. `stored = nativePush.endpoint()`; sin token → nada.
    2. `checkPermissions` ≠ `granted` → nada (la pantalla dirá `denied`).
    3. `isEndpointRegistered(stored)` falso → nada (otra cuenta o borrado).
    4. `ensureChannel`; `fresh = fetchToken()`; `null` o igual → nada.
    5. `savePushSubscription(householdId, { channel: 'fcm', endpoint: fresh })` → si va bien, `deletePushSubscription(stored)` y guardar `fresh` en `TOKEN_KEY`.
  - El componente sigue el patrón `HealthSync`: al montar y en `visibilitychange` con `SYNC_MIN_INTERVAL_MS`; sale si `!isNativeApp()` o el plugin no está.
- **MIRROR**: SYNC_COMPONENT.
- **GOTCHA**:
  - Reinstalar borra el `localStorage` del WebView: tras reinstalar, el móvil sale como `prompt` y hay que pulsar «Activar avisos» (aceptado, se explica en la nota). El token viejo da `UNREGISTERED` en el siguiente envío y `record_notification_result` lo borra.
  - Con «Borrar datos» pasa lo mismo.
- **VALIDATE**: `src/notifications/NativePushSync.test.tsx` y tests de `refreshNativeToken`.

### Task 12: Nativo (Capacitor y Android)
- **ACTION**: Plugin y recursos.
- **IMPLEMENT**:
  - `npm install @capacitor/push-notifications@^8.1.3` (comprobar que su `peerDependencies` pide `@capacitor/core ^8`).
  - `capacitor.config.ts`: `plugins: { PushNotifications: { presentationOptions: ['alert', 'sound'] } }`, con un comentario: «con la app abierta, el aviso también sale en la bandeja».
  - `.gitignore`, bajo el bloque «Android (fase 12a)»: `android/app/google-services.json` con el comentario «config de Firebase: fuera del repo (ver CLAUDE.md)».
  - `scripts/build-apk.mjs`, antes de `npm run build`:
    ```js
    if (!existsSync(join(androidDir, 'app', 'google-services.json'))) {
      console.error('Falta android/app/google-services.json (Firebase, fase 12b). Cópialo de C:\\Users\\usuario\\.secrets\\. Sin él, activar los avisos cerraría la app.')
      process.exit(1)
    }
    ```
    Actualizar el comentario de la cabecera.
  - `npx cap sync android`.
  - `AndroidManifest.xml` dentro de `<application>`:
    ```xml
    <!-- Avisos push (fase 12b): icono pequeño, color y canal por defecto (el canal lo crea la app: PUSH_CHANNEL_ID). -->
    <meta-data android:name="com.google.firebase.messaging.default_notification_icon" android:resource="@drawable/ic_stat_aviso" />
    <meta-data android:name="com.google.firebase.messaging.default_notification_color" android:resource="@color/aviso_color" />
    <meta-data android:name="com.google.firebase.messaging.default_notification_channel_id" android:value="@string/default_notification_channel_id" />
    ```
  - `res/values/strings.xml`: `<string name="default_notification_channel_id">avisos</string>`.
  - `res/values/colors.xml`: `<color name="aviso_color">#2F6B4F</color>` (comentario: «= --primary de src/index.css»).
  - `res/drawable/ic_stat_aviso.xml`: vector 24 dp, `android:fillColor="#FFFFFFFF"`, silueta sencilla (la campana de Lucide `bell` convertida a path de relleno, o el glifo del favicon si es monocromo).
- **GOTCHA**:
  - Un icono de color sale como un cuadrado blanco: tiene que ser blanco sobre transparente.
  - `POST_NOTIFICATIONS` lo añade el plugin al manifest fusionado: **no** quitarlo con `tools:node="remove"`.
  - No hay que tocar `android/build.gradle`: ya tiene `com.google.gms:google-services:4.4.4`, y `app/build.gradle` lo aplica si existe el JSON.
  - Tras `cap sync` comprobar que `capacitor.build.gradle` incluye `implementation project(':capacitor-push-notifications')`.
- **VALIDATE**: `npm run android:apk` termina; `aapt dump permissions` o «Analyze APK» muestra `POST_NOTIFICATIONS`; el APK instalado no se cierra al activar.

### Task 13: Documentación y secretos
- **ACTION**: Actualizar `.env.example`, `CLAUDE.md` y la plantilla de `.env.production`.
- **IMPLEMENT**:
  - `supabase/functions/.env.example`:
    ```
    # Push nativo (fase 12b): JSON de la cuenta de servicio de Firebase EN UNA LÍNEA (no lo commitees). Vacío = sin FCM.
    FCM_SERVICE_ACCOUNT=
    ```
  - `CLAUDE.md`: nueva viñeta «Push nativo (fase 12b)» con:
    - canal en `push_subscriptions` (`web`/`fcm`, token en `endpoint`) y la regla «el APK manda» (`private.push_targets`);
    - `src/platform/push.ts` (`nativePush`, `pushPlatform()`), `pushTap.ts` y `NativePushSync`;
    - `PUSH_CHANNEL_ID` = `ANDROID_CHANNEL_ID` y `safeAppPath` = `safePath` (si cambias uno, cambia el otro);
    - `google-services.json` fuera del repo (`android/app/`, copia en `.secrets`) y `build-apk` falla sin él;
    - `FCM_SERVICE_ACCOUNT` en `supabase/functions/.env.production`, obligatorio en producción (sin él, quien tenga el APK no recibe nada);
    - despliegue: `apply_migration` de `20261120120000_push_fcm.sql`, `npx supabase functions deploy send-notifications`, `npx supabase secrets set --env-file supabase/functions/.env.production`, desplegar en Vercel y rehacer el APK (lo nativo cambia);
    - tras reinstalar el APK hay que volver a activar los avisos.
  - Quitar de la viñeta de la 12a la frase «Los avisos push siguen yendo por la PWA instalada hasta la fase 12b».
- **VALIDATE**: lectura.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `signJwt` verificable | clave RSA generada, `nowS=1000` | `subtle.verify` con la pública = true; claims `iss`, `scope`, `aud`, `iat=…`, `exp=iat+3600`; header `kid` | No |
| `parseServiceAccount` | JSON sin `private_key` / texto roto / vacío | `null` | Sí |
| `createTokenSource.get` caché | dos `get()` seguidos | un solo `fetch` | No |
| `createTokenSource` renovación | `now` avanza a `exp−200 s` | nuevo `fetch` | Sí |
| `createTokenSource` concurrente | dos `get()` en paralelo | un `fetch` | Sí |
| `createTokenSource` fallo | token 400 | `null`, y el siguiente `get()` reintenta | Sí |
| `invalidate()` | tras `get()` | el siguiente `get()` hace `fetch` | No |
| `buildFcmMessage` | payload de descongelar, `ttl 14400` | `ttl:'14400s'`, `channel_id:'avisos'`, `tag`, `collapse_key`, `data` todo strings | No |
| `fcmOutcome` | 200 | `{ok:true, gone:false}` | No |
| `fcmOutcome` | 404 `UNREGISTERED` (en `details[]`) | `gone:true` | No |
| `fcmOutcome` | 400 `INVALID_ARGUMENT` | `gone:false`, `code:'INVALID_ARGUMENT'` | Sí |
| `fcmOutcome` | 503 sin cuerpo / cuerpo no JSON | `{ok:false, gone:false}` | Sí |
| `deliverAll` mixto | una web + una fcm | `sent` cuenta las dos; `gone` solo la fcm con 404 | No |
| `nativePush.state` | plugin no disponible (APK 12a) | `'unsupported'` | Sí |
| `nativePush.state` | `receive:'denied'` | `'denied'` | No |
| `nativePush.state` | granted sin token local / con token | `'prompt'` / `'subscribed'` | No |
| `nativePush.subscribe` | permiso denegado | `failure(PUSH_DENIED_NATIVE)` | No |
| `nativePush.subscribe` | `registration {value:'tok'}` | `success({channel:'fcm', endpoint:'tok'})`, canal creado, token en local, listeners quitados | No |
| `nativePush.subscribe` | `registrationError` / sin evento en 10 s (fake timers) | `failure(PUSH_FAILED)` | Sí |
| `nativePush.unsubscribe` | con token | `unregister()` llamado, `success('tok')`, local vacío | No |
| `nativePush.unsubscribe` | `unregister` lanza | `failure(PUSH_UNSUBSCRIBE_FAILED)` | Sí |
| `pushPlatform()` | `isNativeApp` true/false | `nativePush` / `webPush` | No |
| `webPush.subscribe` | igual que hoy | incluye `channel:'web'` | No |
| `safeAppPath` | `'/stock?sitio=freezer'`, `'//evil.test'`, `'https://otro.test/x'`, `'javascript:alert(1)'`, `undefined`, `'/\\evil'` | la ruta / `'/'` ×5 | Sí |
| `registerPushTap` | evento con `data.url='/ficha/2026-11-17/lunch'` | `navigate('/ficha/2026-11-17/lunch')` | No |
| `registerPushTap` | web | no añade listener | Sí |
| `refreshNativeToken` | token igual | sin escrituras | No |
| `refreshNativeToken` | token nuevo | `save(new)` → `delete(old)` → local = new | No |
| `refreshNativeToken` | `save` falla | no borra el viejo ni toca local | Sí |
| `refreshNativeToken` | token guardado de otra cuenta | nada | Sí |
| `hasNativeDevice` | filas `fcm` / ninguna / error | true / false / failure | No |
| `releaseThisDevice` nativo | token local | borra la fila y `unregister` | No |
| `NotificationsPage` nativo `unsupported` | `native` + plataforma `unsupported` | `NATIVE_UPDATE_TEXT` | No |
| `NotificationsPage` nativo `denied` | — | `PUSH_DENIED_NATIVE` | No |
| `NotificationsPage` web + `hasNativeDevice` | `subscribed` + true | `NATIVE_ELSEWHERE_TEXT` | No |
| `NativePushSync` | web / sin sesión | no llama a `refresh` | Sí |

pgTAP: los 12 casos de la Task 2.

### Edge Cases Checklist
- [x] APK viejo (12a) con la web nueva → `unsupported` + texto de actualizar.
- [x] Permiso denegado / revocado después en Ajustes → `denied`; «Ya los he activado» vuelve a comprobar (el listener `visibilitychange` ya existe).
- [x] Reinstalar o borrar datos → token nuevo, el móvil sale como `prompt`; el viejo se borra con el primer 404.
- [x] Cambio de usuario en el móvil → cerrar sesión borra fila y token; si no se cerró sesión, «Activar» reasigna (`delete where endpoint`).
- [x] Persona con PWA + APK → solo FCM; al desactivar el APK vuelve a recibir por la PWA (sin hacer nada).
- [x] Falta `FCM_SERVICE_ACCOUNT` y sí hay VAPID → la web sigue; las filas `fcm` fallan con log `config`.
- [x] Ningún canal configurado → 503 sin reclamar.
- [x] OAuth caído o 401 → fallo, se invalida la caché y se reintenta en el siguiente cron dentro de la ventana.
- [x] URL de aviso maliciosa → `/`.
- [x] Tocar el aviso con la app cerrada → evento retenido y navegación.
- [x] App en primer plano → `presentationOptions` muestra el aviso.
- [ ] Concurrencia: dos crones solapados ya los evita `notification_log` (sin cambios).

---

## Validation Commands

### Static Analysis
```bash
npm run typecheck
```
EXPECT: cero errores

```bash
npm run lint
```
EXPECT: sin errores de oxlint

### Unit Tests
```bash
npx vitest run supabase/functions/_shared src/platform src/lib/notifications.test.ts src/pages/NotificationsPage.test.tsx src/notifications
```
EXPECT: todo en verde

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: sin regresiones y cobertura ≥ 80 %

### Database Validation
```bash
npm run db:reset
```
```bash
npm run db:test
```
```bash
npm run db:types
```
EXPECT: migración aplicada, pgTAP en verde, `src/types/database.ts` sin diferencias tras regenerar

### Build
```bash
npm run build
```
EXPECT: compila; `@capacitor/push-notifications` va en un chunk dinámico (comprobar el tamaño del precache)

```bash
npm run android:apk
```
EXPECT: APK firmado; sin `google-services.json` falla con el mensaje claro

### E2E
```bash
npx playwright test --workers=1
```
EXPECT: sin regresiones (la PWA de Avisos sigue igual en Chromium)

### Manual Validation
- [ ] Prueba de FCM sin enviar: con la cuenta de servicio real y un token real, un `fetch` a `messages:send` con `"validate_only": true` da 200 (comprueba el formato de `android.priority`, `ttl` y `data`).
- [ ] APK nuevo en Android 13+: Más › Avisos → «Activar avisos» → diálogo del sistema → «Este móvil recibe tus avisos»; en Supabase hay una fila `channel='fcm'`.
- [ ] Forzar un aviso en local (o en producción con `thaw_time` a la hora actual + `meal_needs` con un alimento en el congelador): llega con el icono y el color correctos, en el canal «Avisos».
- [ ] Tocar el aviso con la app cerrada → abre `/stock?sitio=freezer`; con la app en segundo plano → igual; con la app abierta → el aviso sale en la bandeja y al tocarlo navega.
- [ ] La misma persona tiene la PWA activada → la PWA no recibe y muestra «te llegan en la app de Android».
- [ ] La otra persona, solo con la PWA → sigue recibiendo por Web Push.
- [ ] Desactivar en el APK → la fila desaparece y vuelve a llegar por la PWA.
- [ ] Cerrar sesión en el APK → la fila desaparece.
- [ ] Desinstalar y reinstalar el APK → el siguiente envío da 404 `UNREGISTERED` y la fila vieja se borra (logs de la función: `step:'push'` sin errores de `gone`).
- [ ] APK de la 12a (sin reinstalar) con la web nueva → texto «Actualiza la app de Android…», sin cierres.
- [ ] Pantalla de Avisos a 390 px en claro y oscuro (PWA y APK) + `/impeccable critique` sobre ella.

---

## Acceptance Criteria
- [ ] Todas las tareas hechas (la 0 la hace la persona usuaria).
- [ ] Todos los comandos de validación pasan.
- [ ] Tests escritos y en verde (unitarios, pgTAP) con cobertura ≥ 80 %.
- [ ] Sin errores de tipos ni de lint.
- [ ] Los avisos llegan al APK, se abren en su ruta y no se duplican con la PWA.
- [ ] La PWA de quien no tiene APK funciona igual que en la fase 10.
- [ ] Ningún secreto en el repo (`google-services.json`, cuenta de servicio).

## Completion Checklist
- [ ] El código sigue los patrones descritos (plataforma que nunca lanza, `Result`, import dinámico, lógica pura en `_shared`).
- [ ] Errores como en el resto del código (constantes `PUSH_*` en español).
- [ ] Logs solo con paso, canal y código; nunca tokens.
- [ ] Tests con el estilo existente (`vi.stubGlobal`/`vi.mock`, helper `due()`, pgTAP con `pg_temp`).
- [ ] Sin valores sueltos (canal, timeouts y márgenes en constantes; el hex solo en `colors.xml`).
- [ ] `CLAUDE.md` y `.env.example` actualizados.
- [ ] Nada fuera del alcance.
- [ ] El plan se implementa sin preguntas.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Copiar mal `claim_due_notifications` al redefinirla (regresión en las reglas de la fase 10) | Media | Alto | Copia literal de 313-454 cambiando solo los dos subselect; los pgTAP de la fase 10 siguen en el mismo fichero y deben pasar sin tocarlos |
| Nombres de los checks distintos a los supuestos | Media | Medio | Consultar `pg_constraint` antes y no usar `if exists` |
| FCM marca `token` como obsoleto en favor de `fid` | Baja (a corto plazo) | Alto | El plugin solo da el token de registro y la API lo acepta; anotarlo en Notes; si FCM lo retira, migrar a `fid` (fase aparte) |
| `android.priority: 'high'` u otro campo con formato erróneo | Media | Medio | Probar con `validate_only` antes del primer envío real; `fcmOutcome` loguea `code` |
| Producción sin `FCM_SERVICE_ACCOUNT` → quien tenga el APK no recibe nada («el APK manda») | Media | Alto | Paso explícito en `CLAUDE.md`; log `config: fcm` en cada ejecución |
| APK compilado sin `google-services.json` → cierre al activar | Baja | Alto | `build-apk.mjs` falla antes de compilar |
| Tras reinstalar, el móvil deja de recibir hasta pulsar «Activar» | Alta | Bajo | Se dice en `CLAUDE.md`; reinstalar es raro (solo cuando cambia lo nativo) |
| Doze / ahorro de batería retrasa los avisos | Media | Medio | Prioridad alta y canal de importancia 4; TTL de descongelar 4 h |
| El icono pequeño sale como un cuadrado | Media | Bajo | Vector blanco sobre transparente; comprobarlo en el móvil |

## Notes
- Fase 12b del PRD. La PR final llevará la 12a (`a65ca81`) y la 12b juntas, en la rama `claude/capacitor-health-connect-0d4867`.
- Decisiones del usuario del 14-11-2026: mantener Web Push en la PWA y «el APK manda» frente a duplicados.
- Orden de despliegue en producción: 1) `apply_migration` de `20261120120000_push_fcm.sql` (no `db push`); 2) `npx supabase secrets set --env-file supabase/functions/.env.production` con `FCM_SERVICE_ACCOUNT`; 3) `npx supabase functions deploy send-notifications`; 4) fusionar → Vercel; 5) rehacer e instalar el APK. Entre 4 y 5, el APK viejo muestra «Actualiza la app…» y la PWA sigue avisando.
- La migración es compatible con la web de la fase 10: el cliente viejo manda `{endpoint,p256dh,auth}` sin `channel` → `web`.
- Constantes que deben coincidir: `PUSH_CHANNEL_ID` (`src/platform/push.ts`) = `ANDROID_CHANNEL_ID` (`_shared/fcm.ts`) = `default_notification_channel_id` (`strings.xml`); `safeAppPath` (`pushTap.ts`) = `safePath` (`public/push-handler.js`).
- Sin `FirebaseMessagingService` propio: los mensajes llevan bloque `notification`, que Android pinta solo en segundo plano o con la app cerrada, y en primer plano lo pinta el plugin por `presentationOptions`.
