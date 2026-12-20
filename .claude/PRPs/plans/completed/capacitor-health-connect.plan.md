# Plan: Capacitor + Health Connect (fase 12a)

## Summary
Envolver la app en un APK de Android con Capacitor 8 que abre la web desplegada en Vercel (`server.url`) y, desde ese APK, leer de Health Connect el peso, el % de grasa y la actividad (kcal activas, kcal totales y pasos) de la persona del móvil. Las medidas entran en `body_measurements` con origen `health_connect` (sin pisar las de la Tanita o las apuntadas a mano) y la actividad diaria en una tabla nueva `daily_activity`; si el perfil lo activa, el objetivo diario usa `basal × 1,2 + media de kcal activas de 7 días` en vez del factor fijo. El push nativo (FCM) queda para la fase 12b: en el APK los avisos siguen llegando por la PWA instalada.

## User Story
Como usuario 1 (y su pareja), quiero que el peso y el % de grasa de la báscula y la actividad del reloj lleguen solos a la app, para que el objetivo de kcal y las cantidades sigan mi cuerpo y mi actividad reales sin apuntar nada a mano.

## Problem → Solution
Hoy las medidas se apuntan a mano y la actividad es un factor fijo por perfil (sedentario 1,2 … alto 1,725) → la app Android sincroniza Health Connect al abrirse y el objetivo se calcula con la actividad medida (con el factor fijo como respaldo).

## Metadata
- **Complexity**: Large
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 12a — Capacitor + Health Connect (la fase 12 se parte: 12b = push nativo con FCM)
- **Estimated Files**: ~35 (+ el proyecto `android/` generado)

## Decisiones del usuario (13-11-2026)
1. Fase 12 partida: **12a** = APK con Capacitor + Health Connect; **12b** = push nativo (FCM). Mientras tanto, los avisos siguen por Web Push en la PWA instalada.
2. Actividad: **kcal activas reales** → gasto = basal × 1,2 + media de kcal activas de los últimos 7 días completos; sin datos suficientes, el factor fijo del perfil. Se activa por perfil.
3. El APK **carga la URL de Vercel** (`server.url`): cada despliegue llega sin reinstalar; el APK solo se rehace si cambia lo nativo.
4. Distribución: **APK de release firmado a mano** con una clave local fuera del repo; sin Google Play.

---

## UX Design

Lectura obligatoria P0: `DESIGN.md` y `PRODUCT.md` (tokens, `rounded-card/inner/control`, `shadow-recipiente`, Figtree, `tabular-nums`, zonas táctiles ≥ 44 px, iconos Lucide, modo oscuro solo por `prefers-color-scheme`). Componentes a reutilizar: `PageHeader`, `BackLink`, `Card`/`CardTitle`/`CardDescription`, `Button`, `LinkRow`, `CheckboxRow`, `Badge`, `Loading`. Voz: frases cortas, en segunda persona, sin jerga técnica («Health Connect» sí se nombra porque es lo que el usuario ve en Android).

### Before
```
Más ─ Sesión: [Avisos]                     Perfil ─ Objetivo: basal × 1,375 de actividad −20 % = 2.050 kcal
Medidas: solo «+ Nueva medida» a mano       Actividad: [Ligero ▾]
```

### After
```
Más ─ Sesión: [Avisos] [Salud · Health Connect]

/mas/salud (en el navegador)                /mas/salud (en el APK, conectado)
┌───────────────────────────────┐          ┌────────────────────────────────────┐
│ Health Connect                │          │ Health Connect          ✓ Conectado │
│ Solo funciona en la app de    │          │ Última vez: hoy, 9:41               │
│ Android. Instálala para traer │          │ 2 medidas nuevas · 7 días de        │
│ el peso y la actividad solos. │          │ actividad                           │
└───────────────────────────────┘          │ [Sincronizar ahora]                 │
                                           │ Permisos de Health Connect ›        │
                                           │ Política de privacidad ›            │
                                           └────────────────────────────────────┘

Perfil ─ Actividad: [Ligero ▾]  ☑ Usar mi actividad real (Health Connect)
Objetivo: basal 1.850 kcal × 1,2 + 420 kcal de actividad (media de 6 días) −20 % = 2.112 kcal
Medidas: 13 nov 2026   82,40 kg · 18,2 %   [Health Connect]
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Más › Sesión | Solo «Avisos» | + fila «Salud» (icono `HeartPulse`) | Visible siempre; en web explica que es del APK |
| `/mas/salud` | — | Estado + «Conectar con Health Connect» / «Sincronizar ahora» | El permiso se pide solo al pulsar, nunca al cargar (como los avisos) |
| Abrir el APK | — | Sincroniza en segundo plano (como `MealNeedsSync`) | Sin interfaz; fallos silenciosos, reintento al volver ≥ 10 min |
| Perfil › Actividad | Solo el nivel | + casilla «Usar mi actividad real (Health Connect)» | El nivel sigue siendo el respaldo |
| Perfil › Objetivo | `× factor` | `× 1,2 + N kcal de actividad (media de D días)` cuando aplica | Si no hay ≥ 4 días, texto actual + «(sin datos de actividad suficientes)» |
| Medidas | Origen Tanita/RENPHO/A mano | + «Health Connect» | Editables/borrables igual que las demás |
| Avisos (en el APK) | — | Texto: aún no llegan en la app de Android; usar la versión web instalada | Hasta la 12b |
| Botón atrás de Android | — | Vuelve en el historial; en la raíz minimiza la app | `@capacitor/app` |

Estados de `/mas/salud`: `web` · `unavailable` (Health Connect no instalado o hay que actualizarlo → botón «Abrir Health Connect») · `prompt` (sin permisos → «Conectar con Health Connect») · `partial` (faltan permisos: lista de los que faltan + «Revisar permisos») · `connected`. Errores en `role="alert"` con `text-destructive`.

---

## Mandatory Reading

| Priority | File | Lines | Why |
|---|---|---|---|
| P0 | `DESIGN.md`, `PRODUCT.md` | all | Sistema visual y voz (obligatorio en toda tarea de UI) |
| P0 | `src/platform/push.ts` | all | Patrón de la capa de plataforma (`PushPlatform`, nunca lanza, mensajes exportados) |
| P0 | `src/notifications/MealNeedsSync.tsx` | all | Patrón del sincronizador sin interfaz montado en `AppLayout` |
| P0 | `src/lib/targets.ts` | all | Cálculo del objetivo que se amplía |
| P0 | `src/lib/profiles.ts` | all | Tipos `Profile`/`Measurement`, columnas, mensajes, guardado sin upsert |
| P0 | `supabase/migrations/20261101120000_profiles.sql` | all | Tablas `person_profiles`/`body_measurements`, RLS y grants por columna |
| P0 | `supabase/migrations/20261114120000_notifications.sql` | 30-82 | Tabla personal con PK sustituta (`meal_times`) + RPC `security invoker` (`save_meal_times`) |
| P1 | `src/pages/NotificationsPage.tsx` | 1-120 | Pantalla de estado del dispositivo (`DeviceCard`), textos exportados para tests |
| P1 | `src/pages/ProfilePage.tsx`, `src/pages/profile/ProfileForm.tsx`, `MeasurementList.tsx`, `sources.ts` | all | Dónde se enseña el objetivo y las medidas |
| P1 | `src/components/TargetSummary.tsx` | all | `explain()` del objetivo |
| P1 | `src/lib/dayView.ts` 40-80, `src/lib/today.ts` 20-70, `src/lib/shoppingWeek.ts` 25-60, `src/pages/MorePage.tsx` 160-250 | — | Quién llama a `targetFor` y carga las medidas |
| P1 | `src/layouts/AppLayout.tsx`, `src/routes/paths.ts`, `src/routes/router.tsx` | all | Montaje del sincronizador y ruta nueva |
| P2 | `supabase/tests/profiles_rls.test.sql`, `notifications_rls.test.sql` | head | Estructura pgTAP (`pg_temp.login`, `plan(n)`) |
| P2 | `src/platform/push.test.ts`, `src/notifications/MealNeedsSync.test.tsx`, `e2e/notifications.spec.ts`, `e2e/helpers.ts` | all | Patrones de test |
| P2 | `vite.config.ts`, `vitest.config.ts`, `index.html`, `.env.example`, `.gitignore` | all | Configuración que se toca |

## External Documentation

| Topic | Source | Key Takeaway |
|---|---|---|
| Capacitor 8 entorno | https://capacitorjs.com/docs/getting-started/environment-setup · https://capacitorjs.com/docs/updating/8-0 | Node ≥ 22 (hay 22.23); JDK 21 (lo trae Android Studio; aquí no hay, ver Task 0); `minSdkVersion 24`, `compileSdk/targetSdk 36`, AGP 8.13.0, Gradle 8.14.3, Kotlin 2.2.20 |
| Capacitor config | https://capacitorjs.com/docs/config | `server.url` carga una URL externa (la doc dice «no pensado para producción»: decisión aceptada por el usuario, app personal); `androidScheme` por defecto `https`; `cleartext` falso por defecto |
| `@capgo/capacitor-health` v8 | https://github.com/Cap-go/capacitor-health | Plugin v8 ↔ Capacitor 8. minSdk **26**. Métodos: `isAvailable()` → `{available, platform, reason}`; `requestAuthorization({read, write})` / `checkAuthorization(...)` → `{readAuthorized, readDenied, writeAuthorized, writeDenied}`; `readSamples({dataType, startDate, endDate, limit, ascending})` → `{samples: [{value, unit, startDate, endDate, sourceName, sourceId}]}`; `queryAggregated({dataType, startDate, endDate, bucket: 'day', aggregation: 'sum'})` → `{samples: [{startDate, endDate, value}]}`; `openHealthConnectSettings()`, `showPrivacyPolicy()`. Tipos: `weight` (kg), `bodyFat` (% 0-100), `steps`, `calories` (= kcal **activas**), `totalCalories`. No funciona en web. El manifest del plugin declara READ/WRITE de STEPS, ACTIVE_CALORIES_BURNED, WEIGHT… pero **no BODY_FAT** (ni quizá TOTAL_CALORIES): hay que añadirlos en el manifest de la app. Política de privacidad: `android/app/src/main/assets/public/privacypolicy.html` o string `health_connect_privacy_policy_url` |
| Health Connect | https://developer.android.com/health-and-fitness/guides/health-connect | Sin historial extra, solo se leen los últimos 30 días (`READ_HEALTH_DATA_HISTORY` no hace falta con ventana de 30 días). Android 14+: Health Connect viene en el sistema; Android 9-13: app de Play |
| RENPHO → Health Connect | https://medium.com/@mrgelberhut/renpho-es-cs20m-scales-and-samsung-health-a601f7a0220d | La app RENPHO Health escribe peso y % de grasa en Health Connect (Me › Apps); con la ES-CS20M algún test viejo solo pasaba el peso: **validar en el móvil** (Open Question del PRD) |

KEY_INSIGHT: con `server.url` el bridge de Capacitor se inyecta en las páginas de esa URL (es como funciona el live reload), así que los plugins funcionan sobre la web de Vercel.
APPLIES_TO: Task 2, 5. GOTCHA: si `Capacitor.isNativePlatform()` da `false` dentro del APK, revisar que `server.url` coincide exactamente con el origen (sin barra final ni ruta) y que no se navegó fuera de él (los enlaces externos se abren en el navegador).

KEY_INSIGHT: muchos relojes (Samsung, Fitbit…) escriben `TotalCaloriesBurned` y no `ActiveCaloriesBurned`.
APPLIES_TO: Task 6 y 7. Se guardan las dos y, si un día no tiene kcal activas, se derivan como `max(0, totales − basal)`.

---

## Patterns to Mirror

### PLATFORM_INTERFACE
```ts
// SOURCE: src/platform/push.ts:3-20
// Avisos push del dispositivo. Hoy es Web Push (service worker); la fase 12 (Capacitor) sustituirá `webPush`
// por una implementación nativa con la misma interfaz.
export type PushState = 'unsupported' | 'denied' | 'prompt' | 'subscribed'
export type PushPlatform = {
  // Nunca lanza: ante cualquier fallo del navegador, «unsupported».
  state(): Promise<PushState>
  ...
  subscribe(): Promise<Result<PushKeys>>
}
export const PUSH_DENIED = 'Has bloqueado los avisos. Actívalos en los ajustes del navegador para esta app y vuelve aquí.'
export const PUSH_FAILED = 'No hemos podido activar los avisos. Inténtalo de nuevo.'
```

### RESULT / ERRORES
```ts
// SOURCE: src/lib/result.ts:2-10
export type Result<T> = { data: T; error: null } | Failure
export const failure = (message: string, field?: string): Failure => ...
export const success = <T>(data: T): Result<T> => ({ data, error: null })
// SOURCE: src/lib/profiles.ts:75-79 — mensajes en constantes, códigos de Postgres con nombre
const PERMISSION_MESSAGE = 'Solo puedes cambiar tus propios datos.'
const SAVE_ERROR_MESSAGE = 'No se ha podido guardar. Inténtalo de nuevo.'
const RLS_VIOLATION = '42501'
```

### LOGGING
No hay logger. Solo `console.error` para errores de configuración (`src/platform/push.ts`, `configWarned`), y los tests lo silencian con `vi.spyOn(console, 'error').mockImplementation(() => {})`. Los fallos de sincronización no se muestran ni se registran: se reintenta en el siguiente disparo (`MealNeedsSync.tsx:46`).

### DATA ACCESS (supabase-js)
```ts
// SOURCE: src/lib/profiles.ts:184-190
export async function fetchMeasurements(householdId: string, userId?: string): Promise<Result<Measurement[]>> {
  let query = supabase.from('body_measurements').select(MEASUREMENT_COLUMNS).eq('household_id', householdId)
  if (userId) query = query.eq('user_id', userId)
  const { data, error } = await query.order('measured_on', { ascending: false })
  if (error) return failure(error.message)
  return success(data.map(toMeasurement))
}
// SOURCE: src/lib/profiles.ts:299-302 — escritura por RPC
const { error } = await supabase.rpc('save_meal_times', { hid: householdId, uid: userId, times: rows })
return error ? failure(MEAL_TIMES_SAVE_FAILED) : success(times)
```

### SQL: tabla personal + RPC invoker
```sql
-- SOURCE: supabase/migrations/20261114120000_notifications.sql:61-82
create function public.save_meal_times(hid uuid, uid uuid, times jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  max_rows constant int := 10;
  t jsonb;
begin
  if coalesce(jsonb_typeof(times), '') <> 'array' or jsonb_array_length(times) > max_rows then
    raise exception 'invalid_times';
  end if;
  for t in select * from jsonb_array_elements(times) loop
    begin
      insert into public.meal_times (...) values (...)
      on conflict (household_id, user_id, day_kind, meal) do update set at = excluded.at;
    exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format or not_null_violation then
      raise exception 'invalid_times';
    end;
  end loop;
end;
$$;
revoke execute on function public.save_meal_times(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_meal_times(uuid, uuid, jsonb) to authenticated;
```
RLS de datos personales (perfil, medidas): SELECT `(select private.is_household_member(household_id))`; INSERT/UPDATE/DELETE `(select private.can_edit_person(household_id, user_id))`; `revoke all … from anon, authenticated` + `grant select, insert, delete` + `grant update (<columnas>)` (ver `20261101120000_profiles.sql:76-118`).

### SINCRONIZADOR SIN INTERFAZ
```tsx
// SOURCE: src/notifications/MealNeedsSync.tsx:6-12, 60-80 (resumen)
export const SYNC_MIN_INTERVAL_MS = 10 * 60_000
type MealNeedsSyncProps = { sync?: (householdId: string, today: string) => Promise<Result<null>> }
export function MealNeedsSync({ sync = syncMealNeeds }: MealNeedsSyncProps) {
  // useEffect con estado local (stopped, inFlight, lastSyncAt), run() al montar,
  // 'visibilitychange' → run() si han pasado ≥ 10 min o cambió el día; cleanup quita oyentes.
  return null
}
```

### TEST (Vitest, plataforma)
```ts
// SOURCE: src/platform/push.test.ts:22-45, 47-53
function installBrowser(options: {...}) { vi.stubGlobal('navigator', {...}); ... }
beforeEach(() => { vi.stubEnv('VITE_VAPID_PUBLIC_KEY', KEY) })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
describe('webPush.state', () => {
  it('sin service worker registrado no está disponible', async () => { ... expect(await webPush.state()).toBe('unsupported') })
})
```
Nombres de `describe`/`it` en español, AAA, `happy-dom`. Componentes: la dependencia se inyecta por prop con valor por defecto (`sync = syncMealNeeds`, `platform = webPush` en `NotificationsPage`) para no mockear módulos.

### TEST (pgTAP)
```sql
-- SOURCE: supabase/tests/notifications_rls.test.sql:1-15
begin;
create extension if not exists pgtap with schema extensions;
select plan(69);
insert into auth.users (id, email) values ('1111…', 'admin@test.local'), ('2222…', 'pareja@test.local'), ('3333…', 'intruso@test.local');
create function pg_temp.login(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;
```

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `package.json` / `package-lock.json` | UPDATE | `@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `@capgo/capacitor-health` (deps, `^8`); `@capacitor/cli`, `@capacitor/assets` (dev); scripts `android:sync`, `android:apk` |
| `capacitor.config.ts` | CREATE | appId, nombre, `webDir: 'dist'`, `server.url` desde `CAP_SERVER_URL` |
| `android/` | CREATE | `npx cap add android` (se commitea; su `.gitignore` excluye builds) |
| `android/variables.gradle` | UPDATE | `minSdkVersion = 26` |
| `android/app/src/main/AndroidManifest.xml` | UPDATE | Permisos `READ_WEIGHT`, `READ_BODY_FAT`, `READ_STEPS`, `READ_ACTIVE_CALORIES_BURNED`, `READ_TOTAL_CALORIES_BURNED` |
| `android/app/build.gradle` | UPDATE | `signingConfigs.release` leyendo `android/keystore.properties` si existe |
| `scripts/build-apk.mjs` | CREATE | `cap sync android` + `gradlew(.bat) assembleRelease`, imprime la ruta del APK |
| `public/privacypolicy.html` | CREATE | Política de privacidad (Health Connect la exige; `cap sync` la copia a `assets/public`) |
| `assets/icon-only.png`, `assets/splash.png` | CREATE | Fuentes para `@capacitor/assets` (copias de los PNG de la PWA) |
| `index.html` | UPDATE | `viewport-fit=cover` |
| `src/layouts/AppLayout.tsx` | UPDATE | Montar `<HealthSync />`; padding superior con `env(safe-area-inset-top)` |
| `src/main.tsx` | UPDATE | `registerBackButton()` |
| `src/platform/native.ts` (+ test) | CREATE | `isNativeApp()` y `registerBackButton()` |
| `src/platform/health.ts` (+ test) | CREATE | `HealthPlatform` + `nativeHealth` (plugin) + `webHealth` (no disponible) |
| `src/lib/healthData.ts` (+ test) | CREATE | Puro: muestras → medidas por día; agregados → actividad por día |
| `src/lib/activity.ts` (+ test) | CREATE | Tipo `DailyActivity`, `fetchDailyActivity`, `activityWindow` (pura) |
| `src/lib/healthSync.ts` (+ test) | CREATE | Orquesta: leer Health Connect → RPCs; estado local (última sincronización) |
| `src/health/HealthSync.tsx` (+ test) | CREATE | Sincronizador sin interfaz en `AppLayout` |
| `src/pages/HealthPage.tsx` (+ test) | CREATE | `/mas/salud` |
| `src/lib/targets.ts` (+ test) | UPDATE | Actividad medida en `computeDailyTarget`/`targetFor` |
| `src/lib/profiles.ts` (+ test) | UPDATE | `useHealthActivity` en `Profile`, columnas, guardado |
| `src/lib/dayView.ts`, `src/lib/today.ts`, `src/lib/shoppingWeek.ts` (+ tests) | UPDATE | `DayData.activity` y pasarla a `targetFor` |
| `src/pages/MorePage.tsx`, `src/pages/ProfilePage.tsx` (+ tests) | UPDATE | Cargar actividad; fila «Salud» en Más |
| `src/pages/profile/ProfileForm.tsx`, `sources.ts` | UPDATE | Casilla de actividad real; etiqueta «Health Connect» |
| `src/components/TargetSummary.tsx` (+ test) | UPDATE | Explicación con actividad medida |
| `src/pages/NotificationsPage.tsx` (+ test) | UPDATE | Texto propio en el APK |
| `src/routes/paths.ts`, `src/routes/router.tsx` | UPDATE | `health: '/mas/salud'` |
| `supabase/migrations/20261119120000_health_connect.sql` | CREATE | Enum, columna de perfil, `daily_activity`, 2 RPC |
| `supabase/tests/health_connect.test.sql` | CREATE | pgTAP de RLS y RPC |
| `supabase/seed.sql` | UPDATE | Unos días de actividad para `dani@demo.test` |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `e2e/health.spec.ts` | CREATE | `/mas/salud` en web + casilla del perfil |
| `.env.example`, `.gitignore` | UPDATE | `CAP_SERVER_URL`; ignorar `android/keystore.properties`, `*.jks`, `*.keystore` |
| `CLAUDE.md`, `README.md` | UPDATE | Notas de la fase 12a (build del APK, prerequisitos, reglas) |

## NOT Building

- Push nativo (FCM, Firebase, cambios en `send-notifications`): fase **12b**. En el APK, `NotificationsPage` explica que los avisos llegan por la PWA.
- Escribir en Health Connect (la app solo lee).
- Otras métricas (frecuencia cardiaca, sueño, entrenamientos, distancia, masa muscular, agua) y lectura de más de 30 días (`READ_HEALTH_DATA_HISTORY`).
- Sincronización en segundo plano con la app cerrada (WorkManager): solo al abrir o volver a la app.
- Web Share Target del ticket dentro del APK (sigue en la PWA).
- Refresco automático de «Hoy» tras sincronizar: los datos nuevos se ven en la siguiente carga de pantalla.
- iOS / HealthKit, Google Play, modo sin conexión, web empaquetada en el APK.
- Cambiar el cálculo cuando el perfil no activa la actividad real (todo sigue igual).

---

## Step-by-Step Tasks

### Task 0: Prerrequisitos del equipo (con el usuario)
- **ACTION**: Dejar listo el entorno para compilar Android. Comprobado el 13-11-2026: hay SDK en `C:\Users\usuario\AppData\Local\Android\Sdk` (platforms `android-36`, build-tools 35/36, cmdline-tools, platform-tools), `adb` en el PATH, **JDK 11** (`JAVA_HOME=C:\Program Files\Microsoft\jdk-11.0.31.11-hotspot`), sin Android Studio y sin `ANDROID_HOME`.
- **IMPLEMENT**:
  1. Pedir permiso al usuario para instalar JDK 21: `winget install Microsoft.OpenJDK.21`. No cambiar el `JAVA_HOME` global del sistema: `scripts/build-apk.mjs` lee `CAP_JAVA_HOME` y la pasa como `JAVA_HOME` solo al proceso de Gradle (ver Task 4).
  2. `android/local.properties` (lo genera/ignora Capacitor) con `sdk.dir=C\:\\Users\\usuario\\AppData\\Local\\Android\\Sdk`.
  3. Clave de firma: el **usuario** ejecuta él mismo (la contraseña la escribe él, nunca el agente):
     `keytool -genkeypair -v -keystore C:\Users\usuario\.secrets\dieta-y-stock-release.jks -alias dietaystock -keyalg RSA -keysize 2048 -validity 10000`
     y crea `android/keystore.properties` (ignorado) con `storeFile=C:/Users/usuario/.secrets/dieta-y-stock-release.jks`, `storePassword=…`, `keyAlias=dietaystock`, `keyPassword=…`. Sin ese fichero, `assembleRelease` genera un APK sin firmar (el script lo avisa).
  4. URL de producción de Vercel en `.env.local` como `CAP_SERVER_URL=https://<proyecto>.vercel.app` (preguntarla al usuario o leerla del proyecto de Vercel; no inventarla).
- **GOTCHA**: no meter la clave, `keystore.properties` ni la contraseña en el repo ni en el chat.
- **VALIDATE**: `"<JDK21>\bin\java" -version` → 21; `adb version`.

### Task 1: Dependencias y configuración de Capacitor
- **ACTION**: Instalar Capacitor 8 y el plugin; crear `capacitor.config.ts`.
- **IMPLEMENT**:
  - `npm i @capacitor/core@^8 @capacitor/android@^8 @capacitor/app@^8 @capgo/capacitor-health@^8` y `npm i -D @capacitor/cli@^8 @capacitor/assets`. Si npm se queja por `allow-scripts` (como con shadcn), usar `--ignore-scripts` y comprobar que no hace falta ningún postinstall.
  - `capacitor.config.ts`:
    ```ts
    import type { CapacitorConfig } from '@capacitor/cli'
    import { loadEnv } from 'vite'

    // El APK abre la web desplegada (fase 12a): cada despliegue llega sin reinstalar. Solo hay que rehacer el APK
    // si cambia lo nativo (plugins, permisos, icono). CAP_SERVER_URL va en .env.local (ver .env.example).
    const env = loadEnv('production', process.cwd(), '')
    const serverUrl = env.CAP_SERVER_URL
    if (!serverUrl) throw new Error('Falta CAP_SERVER_URL en .env.local (URL de Vercel, sin barra final).')

    const config: CapacitorConfig = {
      appId: 'es.dietaystock.app',
      appName: 'Dieta y Stock',
      webDir: 'dist',
      server: { url: serverUrl, androidScheme: 'https' },
    }
    export default config
    ```
  - `.env.example`: añadir bloque comentado `CAP_SERVER_URL=https://your-project.vercel.app` («URL que abre el APK de Android (fase 12a); sin barra final»).
  - `tsconfig.node.json`: incluir `capacitor.config.ts` si el `tsc -b` lo necesita (comprobar que `npm run typecheck` lo cubre sin errores).
- **MIRROR**: comentarios en español explicando el porqué, como `vite.config.ts`.
- **GOTCHA**: el appId no se puede cambiar después sin reinstalar (y se pierden permisos de Health Connect): dejarlo fijo. `loadEnv` con prefijo `''` lee todas las variables, no solo `VITE_`.
- **VALIDATE**: `npx cap doctor` sin errores de config.

### Task 2: Proyecto Android
- **ACTION**: Generar `android/` y ajustarlo para Health Connect.
- **IMPLEMENT**:
  1. `npm run build && npx cap add android`.
  2. `android/variables.gradle`: `minSdkVersion = 26` (el plugin lo exige; Capacitor trae 24).
  3. `AndroidManifest.xml` (dentro de `<manifest>`), aunque el plugin declare algunos (el merge los une):
     ```xml
     <!-- Health Connect (fase 12a): solo lectura. BODY_FAT y TOTAL_CALORIES no los declara el plugin. -->
     <uses-permission android:name="android.permission.health.READ_WEIGHT" />
     <uses-permission android:name="android.permission.health.READ_BODY_FAT" />
     <uses-permission android:name="android.permission.health.READ_STEPS" />
     <uses-permission android:name="android.permission.health.READ_ACTIVE_CALORIES_BURNED" />
     <uses-permission android:name="android.permission.health.READ_TOTAL_CALORIES_BURNED" />
     ```
     Si el manifest del plugin declara permisos de **escritura** (`WRITE_*`), quitarlos en el de la app con `tools:node="remove"` (`xmlns:tools="http://schemas.android.com/tools"`): la app no escribe y así la pantalla de permisos de Health Connect no los pide.
  4. Comprobar en `android/app/build/intermediates/merged_manifests/release/AndroidManifest.xml` (tras el primer build) que existen la actividad/alias de la justificación de permisos (`androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE` y, en Android 14+, `android.intent.action.VIEW_PERMISSION_USAGE` con categoría `android.intent.category.HEALTH_PERMISSIONS`) y el `<queries>` del paquete `com.google.android.apps.healthdata`. Si el plugin no los aporta, añadirlos en el manifest de la app apuntando a la actividad del plugin que muestra la política (ver su README, sección privacy policy). **Sin eso, Health Connect no enseña el diálogo de permisos.**
  5. `android/app/build.gradle`: firma de release opcional:
     ```gradle
     def keystorePropertiesFile = rootProject.file("keystore.properties")
     def keystoreProperties = new Properties()
     if (keystorePropertiesFile.exists()) keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
     android {
       signingConfigs {
         release {
           if (keystorePropertiesFile.exists()) {
             storeFile file(keystoreProperties['storeFile'])
             storePassword keystoreProperties['storePassword']
             keyAlias keystoreProperties['keyAlias']
             keyPassword keystoreProperties['keyPassword']
           }
         }
       }
       buildTypes { release { if (keystorePropertiesFile.exists()) signingConfig signingConfigs.release } }
     }
     ```
  6. `.gitignore` raíz: `android/keystore.properties`, `*.jks`, `*.keystore`. Confirmar que `android/.gitignore` (generado) ignora `build/`, `local.properties`, `app/src/main/assets/public` y `capacitor.config.json` copiados.
  7. Icono y splash: copiar `public/maskable-icon-512x512.png` (o el PNG más grande que genere `npm run generate-pwa-assets`; mirar `public/`) a `assets/icon-only.png` y `assets/splash.png`, y `npx capacitor-assets generate --android --iconBackgroundColor "#F3F5EF" --splashBackgroundColor "#F3F5EF" --splashBackgroundColorDark "#<fondo oscuro de DESIGN.md>"`. Colores sacados de `vite.config.ts`/`DESIGN.md`, no inventados.
- **GOTCHA**: `npx cap add android` necesita `dist/` (por `webDir`), aunque luego se cargue la URL remota. `privacypolicy.html` está en `public/` → acaba en `dist/` → `cap sync` la copia a `assets/public/` (Task 3).
- **VALIDATE**: `node scripts/build-apk.mjs` (Task 4) termina con `BUILD SUCCESSFUL`.

### Task 3: Política de privacidad
- **ACTION**: Crear `public/privacypolicy.html` (HTML estático, español, sin dependencias, con `<meta name="viewport">` y colores del sistema en CSS inline simple con `prefers-color-scheme`).
- **IMPLEMENT**: qué lee (peso, % de grasa, pasos, kcal activas y totales de los últimos 30 días), para qué (calcular el objetivo de kcal y guardar el histórico de medidas), dónde se guarda (la base de datos de la casa en Supabase, visible solo para los miembros del hogar), que no se comparte con terceros ni se usa para publicidad, que no escribe en Health Connect, cómo revocar (ajustes de Health Connect) y cómo borrar (borrar medidas en el perfil). Uso personal de un hogar.
- **GOTCHA**: se sirve también en Vercel (`/privacypolicy.html`); `vercel.json` reescribe todo a `index.html` — comprobar que los ficheros estáticos existentes ganan a la reescritura (en Vercel sí, los estáticos tienen prioridad) abriendo `/privacypolicy.html` en el `vite preview`.
- **VALIDATE**: se abre en `npm run build && npm run preview` → `http://localhost:4173/privacypolicy.html`.

### Task 4: Scripts de build
- **ACTION**: `scripts/build-apk.mjs` y scripts npm.
- **IMPLEMENT**:
  - `package.json`: `"android:sync": "cap sync android"`, `"android:apk": "node scripts/build-apk.mjs"`.
  - `scripts/build-apk.mjs` (Node, sin dependencias): `npm run build` → `npx cap sync android` → en `android/`, `gradlew.bat assembleRelease` (Windows) o `./gradlew` (resto) con `spawnSync(..., { stdio: 'inherit', shell: process.platform === 'win32' })`; si existe `process.env.CAP_JAVA_HOME`, pasarla como `JAVA_HOME` solo al proceso de Gradle; al final imprime la ruta `android/app/build/outputs/apk/release/app-release.apk` o, sin `keystore.properties`, `app-release-unsigned.apk` con el aviso «APK sin firmar: crea android/keystore.properties (ver README)». Sale con el código del paso que falle.
- **MIRROR**: `scripts/generate-vapid-keys.mjs` (estilo y comentarios).
- **VALIDATE**: `CAP_JAVA_HOME=<jdk21> npm run android:apk` genera el APK.

### Task 5: Capa de plataforma nativa (`src/platform/native.ts`)
- **ACTION**: Detección del APK y botón atrás.
- **IMPLEMENT**:
  ```ts
  import { App } from '@capacitor/app'
  import { Capacitor } from '@capacitor/core'

  // true dentro del APK de Android (Capacitor); false en el navegador y en la PWA.
  export const isNativeApp = (): boolean => Capacitor.isNativePlatform()

  // Botón atrás de Android: vuelve en el historial; en la primera pantalla, minimiza (no cierra) la app.
  export function registerBackButton(): void {
    if (!isNativeApp()) return
    void App.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) window.history.back()
      else void App.minimizeApp()
    })
  }
  ```
  `src/main.tsx`: llamar a `registerBackButton()` antes de `createRoot`.
- **TEST**: `vi.mock('@capacitor/core')` y `vi.mock('@capacitor/app')`: en web no registra nada; en nativo registra y el callback llama a `history.back` o `minimizeApp`.
- **VALIDATE**: `npx vitest run src/platform/native.test.ts`.

### Task 6: Lógica pura de Health Connect (`src/lib/healthData.ts`)
- **ACTION**: Convertir lo que devuelve el plugin en filas listas para las RPC.
- **IMPLEMENT**:
  ```ts
  export type HealthSample = { value: number; startDate: string }          // ISO con hora
  export type DayTotal = { day: string; value: number }                     // YYYY-MM-DD local
  export type HealthMeasurement = { measuredOn: string; weightKg: number; bodyFatPct: number | null }
  export type HealthActivityDay = { day: string; activeKcal: number | null; totalKcal: number | null; steps: number | null }

  export const HEALTH_LOOKBACK_DAYS = 30
  // Día local del móvil (la casa vive en Europe/Madrid y los móviles también).
  export const localDay = (iso: string): string => todayISO(new Date(iso))

  // Una medida por día (la tabla tiene unique por persona y día): el último peso del día y, si hay, el último % de
  // grasa de ese mismo día. Se descartan valores fuera de los rangos de la tabla (WEIGHT_KG y bodyFatPct de profiles.ts)
  // y días futuros.
  export function measurementsFromSamples(weights: HealthSample[], fats: HealthSample[], today: string): HealthMeasurement[]
  // Redondeo: peso a 2 decimales (numeric(5,2)), grasa a 1 (numeric(4,1)).

  // Une kcal activas, totales y pasos por día. Solo días completos (< today) y dentro de la ventana.
  // Redondea a entero; descarta valores < 0 o por encima de los CHECK (activas ≤ 10000, totales ≤ 20000, pasos ≤ 200000).
  // Un día sin ninguno de los tres no se envía.
  export function activityFromTotals(active: DayTotal[], total: DayTotal[], steps: DayTotal[], today: string): HealthActivityDay[]
  ```
  Exportar los límites como constantes (`ACTIVE_KCAL_MAX = 10000`, etc.) y reutilizarlos en el SQL (mismo número, comentario «mismos límites que healthData.ts»).
- **MIRROR**: `src/lib/mealNeeds.ts` (puro, sin supabase), rangos de `profiles.ts` (`WEIGHT_KG`; exportar el rango de `bodyFatPct` de `OPTIONAL_RANGES` como `BODY_FAT_PCT` para reutilizarlo).
- **GOTCHA**: el plugin da `bodyFat` en 0-100 (no 0-1); si llegara ≤ 1, es una fracción → descartarla (no adivinar). Las fechas del plugin son ISO con zona: usar `new Date(iso)` + `todayISO` (hora local), nunca `slice(0, 10)` (sería UTC).
- **VALIDATE**: tests con varios pesos el mismo día, grasa de otro día (→ null), valores fuera de rango, día de hoy (actividad excluida, medida incluida), muestras desordenadas, cambio de hora (27-10).

### Task 7: Actividad en el objetivo (`src/lib/activity.ts` + `src/lib/targets.ts`)
- **ACTION**: Media de kcal activas y nuevo cálculo.
- **IMPLEMENT** (`activity.ts`):
  ```ts
  export type DailyActivity = { userId: string; day: string; activeKcal: number | null; totalKcal: number | null; steps: number | null }
  export const ACTIVITY_WINDOW_DAYS = 7
  export const ACTIVITY_MIN_DAYS = 4
  // Si los datos más recientes tienen más de esto respecto al día calculado, no se usan (móvil sin sincronizar).
  export const ACTIVITY_MAX_STALE_DAYS = 14
  export const ACTIVITY_LOAD_DAYS = 30

  // Días de la ventana para calcular `date`: los 7 días que acaban en min(date − 1, último día con datos).
  // Así un día futuro usa lo último que hay, y todas las pantallas y los dos móviles calculan lo mismo.
  export function activityWindow(rows: DailyActivity[], date: string): DailyActivity[]
  export async function fetchDailyActivity(householdId: string, since: string): Promise<Result<DailyActivity[]>>
  // select 'user_id, day, active_kcal, total_kcal, steps' .eq('household_id') .gte('day', since)
  ```
  `targets.ts`:
  - `TargetInput` gana `activityDays: { activeKcal: number | null; totalKcal: number | null }[] | null` (null = usar el nivel).
  - En `computeDailyTarget`: por día, `active = activeKcal ?? (totalKcal !== null ? max(0, totalKcal − bmr) : null)`; días con `active !== null`; si hay ≥ `ACTIVITY_MIN_DAYS`, `tdee = bmr × ACTIVITY_FACTOR.sedentary + media`; si no, `bmr × ACTIVITY_FACTOR[level]`.
  - `DailyTarget` gana `activity: { source: 'level' } | { source: 'measured'; activeKcal: number; days: number } | { source: 'insufficient' }` (`insufficient` = el perfil lo pide pero no hay datos: se usó el nivel). `activeKcal` redondeado.
  - `targetFor(profile, measurements, on, activity: DailyActivity[] = [])`: si `profile.useHealthActivity`, pasa `activityWindow(activity filtrada por profile.userId, isoDe(on))`; si no, `null`. `isoDe(on)` = `todayISO(on)`.
  - Comentario de la API estable («la fase 5 la importa») se mantiene: el parámetro nuevo es opcional.
- **MIRROR**: constantes con nombre y comentario (`targets.ts:7-23`).
- **GOTCHA**: no cambiar el resultado cuando `useHealthActivity` es falso (tests existentes de `targets.test.ts` deben pasar intactos). La ventana no incluye el propio `date`.
- **VALIDATE**: tests de `activityWindow` (futuro, pasado, datos viejos > 14 días → vacío, huecos) y de `computeDailyTarget` (medida, insuficiente, solo totales, mezcla, totales < basal → 0).

### Task 8: Migración `20261119120000_health_connect.sql`
- **ACTION**: Esquema de la fase.
- **IMPLEMENT**:
  ```sql
  -- Fase 12a: Health Connect. Las medidas que llegan del móvil se guardan en body_measurements con su origen;
  -- la actividad diaria, en daily_activity. Solo escriben las RPC (security invoker, con la RLS de siempre).
  alter type public.measurement_source add value if not exists 'health_connect';

  alter table public.person_profiles add column use_health_activity boolean not null default false;
  grant update (use_health_activity) on public.person_profiles to authenticated;

  -- PK sustituta: con la PK sobre household_id + user_id PostgREST la vería como tabla puente (como meal_times).
  create table public.daily_activity (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references public.households (id) on delete cascade,
    user_id uuid not null,
    day date not null,
    active_kcal integer check (active_kcal between 0 and 10000),
    total_kcal integer check (total_kcal between 0 and 20000),
    steps integer check (steps between 0 and 200000),
    updated_at timestamptz not null default now(),
    unique (household_id, user_id, day),
    foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
  );
  create index daily_activity_household_id_idx on public.daily_activity (household_id);
  create trigger daily_activity_touch before update on public.daily_activity
    for each row execute function private.touch_updated_at();
  -- RLS: SELECT is_household_member; INSERT/UPDATE/DELETE can_edit_person (dato personal, plantilla de CLAUDE.md).
  -- revoke all from anon, authenticated; grant select, insert, delete; grant update (active_kcal, total_kcal, steps).
  ```
  RPC 1 — `public.import_health_measurements(hid uuid, rows jsonb) returns integer` (`security invoker`, `search_path = ''`): uid = `(select auth.uid())` (sin parámetro `uid`: cada móvil solo trae los datos de su dueño); valida array ≤ 31 elementos (`invalid_rows`); por fila `insert into public.body_measurements (household_id, user_id, measured_on, source, weight_kg, body_fat_pct) values (hid, uid, (r->>'measured_on')::date, 'health_connect', …) on conflict (household_id, user_id, measured_on) do update set weight_kg = excluded.weight_kg, body_fat_pct = excluded.body_fat_pct where public.body_measurements.source = 'health_connect' and (public.body_measurements.weight_kg, public.body_measurements.body_fat_pct) is distinct from (excluded.weight_kg, excluded.body_fat_pct)`; rechaza `measured_on > current_date + 1` (`invalid_rows`); cuenta filas escritas con `get diagnostics n = row_count` y las devuelve. Mapea `invalid_text_representation`, `datetime_field_overflow`, `invalid_datetime_format`, `not_null_violation`, `check_violation`, `numeric_value_out_of_range` → `invalid_rows`.
  RPC 2 — `public.sync_daily_activity(hid uuid, days jsonb) returns integer`: igual, ≤ 31 días, upsert por `(household_id, user_id, day)` actualizando las tres columnas cuando son distintas; al final borra las filas de ese usuario y casa con `day < current_date - 90`.
  `revoke execute … from public, anon; grant execute … to authenticated` en las dos.
- **MIRROR**: `save_meal_times` y la plantilla RLS de `CLAUDE.md`.
- **GOTCHA**: `alter type … add value` no se puede **usar** en la misma transacción: no pongas `'health_connect'` en un default, CHECK ni consulta ejecutada en la migración; dentro del cuerpo plpgsql sí (se resuelve al ejecutar). Si `supabase db reset` falla por esto, mover el `alter type` a una migración propia anterior (`20261115115900_measurement_source_health.sql`). El `on conflict … do update` con `security invoker` necesita el grant de UPDATE de `weight_kg`/`body_fat_pct` (ya existe) y no toca `household_id`/`user_id`. La medida manual/Tanita del mismo día **gana** (el `where` del `do update`).
- **VALIDATE**: `npm run db:reset` sin errores; `npm run db:types`; `npm run typecheck`.

### Task 9: pgTAP `supabase/tests/health_connect.test.sql`
- **IMPLEMENT** (mismo esqueleto que `notifications_rls.test.sql`; dos casas A y C, admin y pareja en A, intruso en C):
  - la pareja importa medidas suyas → filas con `source = 'health_connect'`; reimportar con otro peso actualiza; reimportar igual devuelve 0;
  - una medida `manual` del mismo día no se pisa;
  - el intruso no puede importar en la casa A (RLS → error 42501) ni ver `daily_activity` de A;
  - el admin ve la actividad de la pareja pero la RPC solo escribe la del que llama (`user_id = auth.uid()`);
  - límites: 32 filas → `invalid_rows`; peso fuera de rango → `invalid_rows`; fecha futura → `invalid_rows`;
  - `sync_daily_activity` upsert y purga de > 90 días;
  - `anon` no puede ejecutar ninguna de las dos;
  - un miembro puede actualizar `use_health_activity` de su perfil; no puede cambiar `household_id` de `daily_activity` (sin grant).
- **VALIDATE**: `npm run db:test` en verde.

### Task 10: Seed
- **ACTION**: `supabase/seed.sql`: 7 días de `daily_activity` para `dani@demo.test` (kcal activas 300-600, pasos 6000-12000) relativos a `current_date` (`current_date - n`), y dejar `use_health_activity = false` (el E2E la activa).
- **VALIDATE**: `npm run db:reset` y `select count(*) from daily_activity` = 7.

### Task 11: Perfil y datos (`profiles.ts`, `today.ts`, `shoppingWeek.ts`, `dayView.ts`)
- **IMPLEMENT**:
  - `Profile.useHealthActivity: boolean`; `PROFILE_COLUMNS` + `use_health_activity`; `toProfile`; `saveProfile` (columna en `columns`). `validateProfile` no cambia.
  - Exportar `BODY_FAT_PCT: Range` (y usarlo en `OPTIONAL_RANGES.bodyFatPct`).
  - `DayData` (en `today.ts`) gana `activity: DailyActivity[]`; `fetchDayData` y `loadShoppingStatic` añaden `fetchDailyActivity(householdId, addDays(date|monday, -ACTIVITY_LOAD_DAYS))` al `Promise.all`; **si falla, `[]`** (como el stock: el objetivo cae al nivel), comentario explicándolo.
  - `buildDayView`: `targetFor(profile, measurements, localNoon(date), data.activity)`.
  - Revisar los `DayData` de prueba (`src/lib/planTestKit.ts`, `dietTestKit.ts`, tests de `dayView`, `today`, `shoppingWeek`, `mealNeeds`…) y añadir `activity: []`.
- **VALIDATE**: `npm run typecheck`; tests de esos módulos.

### Task 12: `src/platform/health.ts`
- **ACTION**: Interfaz del dispositivo y dos implementaciones.
- **IMPLEMENT**:
  ```ts
  export type HealthAvailability = 'web' | 'unavailable' | 'available'
  export type HealthMetric = 'weight' | 'bodyFat' | 'steps' | 'calories' | 'totalCalories'
  export const HEALTH_METRICS: HealthMetric[] = ['weight', 'bodyFat', 'steps', 'calories', 'totalCalories']
  export type HealthRange = { start: string; end: string } // ISO
  export type HealthPlatform = {
    // Nunca lanza: ante cualquier fallo, 'unavailable'.
    availability(): Promise<HealthAvailability>
    // Métricas concedidas (lectura). Nunca lanza: ante un fallo, [].
    granted(): Promise<HealthMetric[]>
    requestAccess(): Promise<Result<HealthMetric[]>>
    readSamples(metric: 'weight' | 'bodyFat', range: HealthRange): Promise<Result<HealthSample[]>>
    readDailyTotals(metric: 'steps' | 'calories' | 'totalCalories', range: HealthRange): Promise<Result<DayTotal[]>>
    openSettings(): Promise<void>
    showPrivacyPolicy(): Promise<void>
  }
  export const HEALTH_REQUEST_FAILED = 'No hemos podido pedir los permisos de Health Connect. Inténtalo de nuevo.'
  export const HEALTH_READ_FAILED = 'No hemos podido leer Health Connect.'
  export const webHealth: HealthPlatform   // availability → 'web', granted → [], el resto failure/no-op
  export const nativeHealth: HealthPlatform // usa `await import('@capgo/capacitor-health')` → { Health }
  export const healthPlatform = (): HealthPlatform => (isNativeApp() ? nativeHealth : webHealth)
  ```
  `nativeHealth`: `availability` = `Health.isAvailable()` → `available ? 'available' : 'unavailable'`; `granted` = `checkAuthorization({ read: HEALTH_METRICS, write: [] })` → `readAuthorized`; `requestAccess` = `requestAuthorization({ read: HEALTH_METRICS, write: [] })`; `readSamples` = `readSamples({ dataType, startDate, endDate, limit: 500, ascending: true })` → `{ value, startDate }`; `readDailyTotals` = `queryAggregated({ dataType, startDate, endDate, bucket: 'day', aggregation: 'sum' })` → `{ day: localDay(sample.startDate), value }`. Cada llamada en `try/catch` → `failure(HEALTH_READ_FAILED)`.
- **GOTCHA**: import **dinámico** del plugin para no cargarlo en la web. Si `Health.readSamples` rechaza `limit: 500`, bajar a 100 y paginar con `startDate` del último (30 días de pesos son < 100 normalmente). Confirmar en el `.d.ts` del paquete instalado los nombres exactos (`readAuthorized`, `bucket`, `aggregation`) antes de escribir: la README se leyó el 13-11-2026.
- **TEST**: `vi.mock('@capgo/capacitor-health', () => ({ Health: { isAvailable: vi.fn(), … } }))`; casos: disponible/no, permisos parciales, lectura que lanza → failure, agregado → días locales.
- **VALIDATE**: `npx vitest run src/platform/health.test.ts`.

### Task 13: Orquestación `src/lib/healthSync.ts`
- **IMPLEMENT**:
  ```ts
  export type HealthSyncSummary = { measurements: number; activityDays: number; at: string }
  export const HEALTH_SYNC_FAILED = 'No hemos podido sincronizar con Health Connect.'
  export const HEALTH_SAVE_FAILED = 'Hemos leído Health Connect, pero no hemos podido guardarlo. Inténtalo de nuevo.'
  // Lee los últimos 30 días de las métricas concedidas y los sube. Sin permisos de una métrica, la salta.
  export async function syncHealth(platform: HealthPlatform, householdId: string, today: string): Promise<Result<HealthSyncSummary>>
  // Estado local del móvil (no de la cuenta): conectado y última sincronización. try/catch en localStorage.
  export const HEALTH_STORAGE_KEY = 'health-connect'
  export function readHealthLocal(): { connected: boolean; last: HealthSyncSummary | null }
  export function writeHealthLocal(value: { connected: boolean; last: HealthSyncSummary | null }): void
  ```
  Pasos: `granted()` → si vacío, `failure`; rango `{ start: localMidnight(addDays(today, -HEALTH_LOOKBACK_DAYS)), end: now }`; lecturas en paralelo de lo concedido; `measurementsFromSamples` / `activityFromTotals`; `supabase.rpc('import_health_measurements', { hid, rows })` y `supabase.rpc('sync_daily_activity', { hid, days })` solo si hay filas (columnas snake_case: `measured_on`, `weight_kg`, `body_fat_pct`, `day`, `active_kcal`, `total_kcal`, `steps`); devuelve los contadores.
- **GOTCHA**: la clave de `localStorage` es por móvil y no por usuario: guardar también `userId` y tratar como desconectado si no coincide con la sesión (dos personas no comparten móvil, pero un cierre de sesión no debe heredar el estado).
- **VALIDATE**: tests con plataforma falsa y `vi.mock('@/lib/supabase')` (mirar cómo lo hacen `src/lib/mealNeedsSync.test.ts` o `profiles.test.ts` y copiarlo).

### Task 14: `src/health/HealthSync.tsx`
- **IMPLEMENT**: copia de la estructura de `MealNeedsSync` (sin la señal del plan): props `{ platform?: HealthPlatform; sync?: typeof syncHealth }`; solo actúa si `platform.availability()` es `'available'` y `readHealthLocal().connected` para este usuario; al montar y en `visibilitychange` si han pasado ≥ `SYNC_MIN_INTERVAL_MS` (importar la constante de `MealNeedsSync`, no duplicarla); guarda el resumen con `writeHealthLocal`; fallos silenciosos. Montar en `AppLayout` junto a `<MealNeedsSync />`.
- **VALIDATE**: tests: en web no llama a `sync`; conectado llama al montar y al volver tras 10 min; no solapa ejecuciones.

### Task 15: `src/pages/HealthPage.tsx` + ruta + Más
- **IMPLEMENT**:
  - `ROUTES.health = '/mas/salud'`; ruta `{ path: 'mas/salud', element: <HealthPage /> }` junto a `mas/avisos`.
  - `MorePage` › Sesión: `<LinkRow icon={HeartPulse} label="Salud" to={ROUTES.health} />` debajo de «Avisos» con el mismo separador.
  - `HealthPage({ platform = healthPlatform() })`: `PageHeader` «Salud» con `BackLink` a Más (como `NotificationsPage`); una `Card` «Health Connect» con los estados de la sección UX; textos exportados (`WEB_TEXT`, `UNAVAILABLE_TEXT`, `CONNECTED_TEXT`, `PARTIAL_TEXT`…) para los tests. «Conectar» → `requestAccess` → si concede algo: `writeHealthLocal({ connected: true })` y `syncHealth` inmediatamente, enseñando «Sincronizando…» y luego el resumen («2 medidas nuevas · 7 días de actividad», con plurales bien hechos y «Todo al día» si 0/0). «Sincronizar ahora» igual. Última vez con `formatDayRecent` + hora `HH:MM`. Enlaces «Permisos de Health Connect» (`openSettings`) y «Política de privacidad» (`showPrivacyPolicy` en nativo; en web, `<a href="/privacypolicy.html">`). Debajo, nota: «Cada móvil trae los datos de quien lo usa. Para que cuenten en el objetivo, activa “Usar mi actividad real” en tu perfil» con enlace a `profilePath(userId)`.
  - Etiqueta de origen: `SOURCE_LABEL.health_connect = 'Health Connect'`.
- **MIRROR**: `NotificationsPage.tsx` (`DeviceCard`, estados, botones con `busy`, `role="alert"`).
- **GOTCHA**: el permiso solo se pide al pulsar. Al volver de los ajustes de Health Connect, recomprobar `granted()` en `visibilitychange`.
- **VALIDATE**: tests de cada estado con plataforma falsa.

### Task 16: Perfil, objetivo y avisos
- **IMPLEMENT**:
  - `ProfileForm`: debajo del `SelectField` «Actividad», `CheckboxRow` «Usar mi actividad real (Health Connect)» + hint «Con datos de al menos 4 de los últimos 7 días; si no, se usa el nivel de actividad.»; `ProfileReadOnly` añade la fila «Actividad real: Sí/No».
  - `ProfilePage` y `MorePage`: cargar `fetchDailyActivity(householdId, addDays(today, -ACTIVITY_LOAD_DAYS))` en su `Promise.all` (fallo → `[]`) y pasarla a `targetFor`.
  - `TargetBreakdown`/`explain`: si `target.activity.source === 'measured'`: «Masa magra X kg → basal B kcal × 1,2 + A kcal de actividad (media de D días)±ajuste = T kcal»; `insufficient`: el texto actual + « (sin datos de actividad suficientes: se usa el nivel)». Mismo para la rama Mifflin.
  - `NotificationsPage`: si `isNativeApp()` (inyectable por prop `native?: boolean` para el test), en vez de `UNSUPPORTED_TEXT` mostrar `NATIVE_TEXT = 'En la app de Android aún no llegan avisos. Para recibirlos, instala también la versión web desde Chrome (menú › Instalar app).'`.
  - `AppLayout`: `pt-[calc(24px+env(safe-area-inset-top))]` en `main` (24 px = `pt-6` actual); `index.html`: `viewport-fit=cover`.
- **GOTCHA**: en el navegador `env(safe-area-inset-top)` es 0 → nada cambia. En el APK con `targetSdk 36` Android dibuja de borde a borde: comprobar en el móvil que la cabecera no queda bajo la barra de estado ni la barra inferior bajo la de gestos. Si el WebView no da bien `env()`, Capacitor 8 inyecta `--safe-area-inset-*`: usar `max(env(safe-area-inset-top), var(--safe-area-inset-top, 0px))` (y lo mismo abajo en `AppLayout`/`BottomNav`).
- **VALIDATE**: tests de `ProfileForm`, `TargetSummary`, `NotificationsPage`, `ProfilePage`, `MorePage`.

### Task 17: E2E `e2e/health.spec.ts`
- **IMPLEMENT** (helpers de `e2e/helpers.ts`, viewport móvil): entrar como `dani@demo.test`; Más › Salud muestra `WEB_TEXT` y el enlace a la política; en el perfil, marcar «Usar mi actividad real», guardar, recargar y ver en «Objetivo diario» el texto «de actividad (media de 7 días)» (seed de Task 10); desmarcarlo al final (la base es compartida entre specs).
- **VALIDATE**: `npm run test:e2e -- e2e/health.spec.ts` y la suite entera.

### Task 18: Documentación
- **IMPLEMENT**:
  - `CLAUDE.md` › Notas, viñeta «Capacitor + Health Connect (fase 12a)»: el APK carga `CAP_SERVER_URL` (`.env.local`); `npm run android:apk` (JDK 21 vía `CAP_JAVA_HOME`, `android/local.properties`, `android/keystore.properties` y la clave en `C:\Users\usuario\.secrets\`, nunca en el repo); el APK solo se rehace si cambia lo nativo; `src/platform/health.ts` es la única puerta al plugin (import dinámico) y `src/lib/healthData.ts` la lógica pura; solo escriben las RPC `import_health_measurements` y `sync_daily_activity` (`security invoker`, siempre el usuario que llama); la medida manual/Tanita del día gana a la de Health Connect; actividad = basal × 1,2 + media de kcal activas de 7 días (≥ 4 días; si no, el nivel); `measurement_source` tiene `health_connect`; antes de probar el APK contra producción hay que aplicar la migración en Supabase y desplegar en Vercel; push nativo = fase 12b.
  - `README.md`: sección «App de Android» con los pasos de Task 0 y cómo instalar el APK (copiarlo al móvil o `adb install -r android/app/build/outputs/apk/release/app-release.apk`; permitir «instalar apps desconocidas»; en Android 13 o anterior instalar Health Connect de Play; en RENPHO Health › Yo › Apps › Health Connect activar peso y grasa).
- **VALIDATE**: lectura.

---

## Testing Strategy

### Unit Tests

| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| `measurementsFromSamples` | 2 pesos el mismo día (8:00 y 21:00) | el de las 21:00 | sí |
| `measurementsFromSamples` | peso del día 10 y grasa del 11 | día 10 con grasa null | sí |
| `measurementsFromSamples` | peso 400 kg / grasa 0,18 | descartados (fuera de rango / fracción) | sí |
| `activityFromTotals` | activas + pasos, hoy incluido | sin hoy; totales null | sí |
| `activityWindow` | datos hasta ayer, `date` = dentro de 5 días | 7 días que acaban ayer | sí |
| `activityWindow` | último dato hace 20 días | `[]` | sí |
| `computeDailyTarget` | 6 días medidos media 420, basal 1850 | tdee 2640 | no |
| `computeDailyTarget` | 3 días medidos | nivel, `insufficient` | sí |
| `computeDailyTarget` | solo totales 2300, basal 1850 | activa 450 | sí |
| `targetFor` sin `useHealthActivity` | actividad presente | idéntico a hoy, `source: 'level'` | regresión |
| `nativeHealth.readDailyTotals` | plugin lanza | `failure(HEALTH_READ_FAILED)` | sí |
| `syncHealth` | solo peso concedido | solo `import_health_measurements` | sí |
| `syncHealth` | RPC falla | `failure(HEALTH_SAVE_FAILED)` | sí |
| `HealthSync` | web | no sincroniza | sí |
| `HealthPage` | cada estado | texto y botones correctos | sí |
| `registerBackButton` | sin historial | `minimizeApp` | sí |

### Edge Cases Checklist
- [x] Sin datos en Health Connect (resumen «Todo al día», objetivo con el nivel)
- [x] Permisos parciales / revocados después
- [x] Valores fuera de rango o en fracción
- [x] Medida manual el mismo día (gana la manual)
- [x] Dos móviles: cada uno solo escribe lo suyo (RPC con `auth.uid()`)
- [x] Fallo de red al subir (resultado de error, reintento al volver)
- [x] Cambio de hora (días locales)
- [x] Intruso de otra casa (pgTAP)

---

## Validation Commands

### Static Analysis
```bash
npm run typecheck
```
```bash
npm run lint
```
EXPECT: cero errores.

### Unit Tests
```bash
npx vitest run src/lib/healthData.test.ts src/lib/activity.test.ts src/lib/targets.test.ts src/lib/healthSync.test.ts src/platform src/health src/pages/HealthPage.test.tsx
```

### Full Test Suite
```bash
npm run test:coverage
```
EXPECT: todo verde y ≥ 80 % (las líneas nuevas de `src/` cuentan; `android/` y `capacitor.config.ts` quedan fuera del `include`).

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
EXPECT: migración aplicada, pgTAP en verde, tipos regenerados sin diff tras el commit.

### Build
```bash
npm run build
```
EXPECT: build correcto; revisar el tamaño del precache (el plugin va en un chunk aparte por el import dinámico).

### E2E
```bash
npm run test:e2e
```
EXPECT: verde (parar el `vite preview` del 4173 si cambió `.env.local`).

### APK
```bash
npm run android:apk
```
EXPECT: `BUILD SUCCESSFUL` y la ruta del APK firmado.

### Manual Validation (en un móvil real, con la migración aplicada en producción y la web desplegada)
- [ ] `adb install -r …/app-release.apk`; la app abre la web de Vercel y se puede iniciar sesión.
- [ ] El botón atrás vuelve en el historial y en «Hoy» minimiza.
- [ ] La cabecera y la barra inferior respetan las barras del sistema (claro y oscuro).
- [ ] Más › Salud › «Conectar con Health Connect» abre el diálogo de permisos con las 5 métricas; tras conceder, sincroniza y muestra el resumen.
- [ ] La medida de la RENPHO aparece en el perfil con origen «Health Connect» (peso y % de grasa) — **cierra la Open Question del PRD**; anotar si la ES-CS20M solo manda el peso y si el reloj escribe kcal activas o solo totales.
- [ ] Con «Usar mi actividad real» marcado, el objetivo muestra la media de actividad.
- [ ] En el navegador/PWA nada cambia salvo la fila «Salud» y la casilla del perfil.
- [ ] Capturas a 390 px en claro y oscuro de `/mas/salud` (web), perfil con la casilla y el objetivo con actividad medida; `/impeccable critique` sobre ellas.

---

## Acceptance Criteria
- [ ] Todas las tareas hechas y la validación completa en verde (typecheck, lint, cobertura ≥ 80 %, `db:test`, build, E2E, APK)
- [ ] El APK firmado se instala y lee peso, % de grasa y actividad de Health Connect en al menos un móvil
- [ ] El objetivo usa la actividad medida solo cuando el perfil lo pide y hay ≥ 4 días
- [ ] Ninguna medida manual o de la Tanita se sobrescribe
- [ ] Sin claves ni contraseñas en el repo
- [ ] `CLAUDE.md` y `README.md` actualizados

## Completion Checklist
- [ ] Capa de plataforma (`src/platform/*`) como única puerta a Capacitor; lógica pura en `src/lib/`
- [ ] Errores con `Result` y mensajes en español exportados
- [ ] RPC `security invoker`, `search_path = ''`, grants y pgTAP
- [ ] Tests AAA en español, dependencias inyectadas por prop
- [ ] Tokens de `DESIGN.md`, `tabular-nums`, ≥ 44 px, Lucide
- [ ] Sin alcance extra (FCM, escritura en Health Connect, background sync)

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| JDK 21 / Gradle no disponibles en la máquina (hay JDK 11, sin Android Studio) | A | Bloquea el APK | Task 0 con el usuario; `CAP_JAVA_HOME` solo para el build |
| Health Connect no muestra el diálogo de permisos (falta la actividad de justificación) | M | A | Task 2.4: revisar el manifest fusionado; política en `assets/public` |
| La RENPHO ES-CS20M solo escribe el peso, o el reloj solo kcal totales | M | M | Grasa opcional; kcal activas derivadas de las totales; validación manual cierra la Open Question |
| `server.url` en producción (desaconsejado por Capacitor): si Vercel cae, el APK no abre | B | M | Aceptado (app personal, siempre online); se puede pasar a web empaquetada sin tocar el código de la app |
| Edge-to-edge en Android 15+ tapa la cabecera | M | M | `viewport-fit=cover` + `env()`/`--safe-area-inset-*`; comprobar en el móvil |
| Nombres de la API del plugin distintos a los de la README | M | B | Confirmar con el `.d.ts` instalado (Task 12) |
| `alter type … add value` en la misma transacción | M | B | Mover a migración propia si falla |
| El objetivo cambia cada día con la actividad medida y mueve cantidades del plan | M | M | Media de 7 días + ventana fija hasta el último dato; opción por perfil y apagada por defecto |
| Migración no aplicada en producción al probar el APK | M | A | Paso explícito en la validación manual y en `CLAUDE.md` |
| Archivos compartidos con otras fases: `router.tsx`, `paths.ts`, `src/types/database.ts`, timestamps de migraciones, `AppLayout.tsx`, `MorePage.tsx`, `seed.sql` | B | B | Fase secuencial (post-MVP); si hay otra rama abierta, regenerar tipos y renombrar la migración al fusionar |

## Notes
- La fase 12b (push nativo) partirá de `src/platform/push.ts` (`PushPlatform`) con una implementación FCM (`@capacitor/push-notifications`, proyecto de Firebase, `google-services.json`, cuenta de servicio como secreto de la Edge Function y envío por FCM HTTP v1 en `send-notifications`).
- La fase 13 dependía de la 12: ahora depende de la 12a.
- Datos de salud en la nube: ya aceptado en el PRD (riesgo «Datos de salud en la nube»).
