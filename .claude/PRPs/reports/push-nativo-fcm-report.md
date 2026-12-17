# Implementation Report: Push nativo (fase 12b — FCM en el APK de Android)

## Summary
Fase 12b del PRD, sobre la 12a (commit `a65ca81`, misma rama). Los avisos de descongelar y de antes de cocinar llegan también al APK por Firebase Cloud Messaging:
- **Base de datos**: `push_subscriptions` tiene ahora una columna `channel` (`web` / `fcm`). Para FCM, el token va en `endpoint`. `save_push_subscription` v2 acepta los dos canales.
- **Reparto**: `private.push_targets` aplica la regla «el APK manda»: quien tiene una suscripción `fcm` solo recibe por FCM. `claim_due_notifications` se copió literal de la fase 10 y solo cambia de dónde salen las suscripciones.
- **Envío**: `send-notifications` envía por canal (Web Push con VAPID o FCM HTTP v1). El JWT RS256 se firma con WebCrypto y la lógica pura está en `_shared/fcm.ts`. Solo devuelve 503 si no hay ningún canal configurado.
- **Cliente**:
  - `nativePush` en `src/platform/push.ts` con `@capacitor/push-notifications` 8.1.3, y la fábrica `pushPlatform()`.
  - `pushTap.ts` abre la ruta del aviso al tocarlo.
  - `NativePushSync`, montado en `AppLayout`, renueva el token.
  - La pantalla de Avisos tiene estados nuevos: PWA con el APK registrado, y APK de la 12a sin el plugin («Actualiza la app…»).
- **Android**:
  - Manifest con `POST_NOTIFICATIONS` y los metadatos de FCM.
  - Icono de campana `ic_stat_aviso`, canal `avisos` y color.
  - `google-services.json` en `.gitignore`; `build-apk.mjs` falla con un mensaje claro si falta.

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Large | Large |
| Files Changed | ~24 | 25 modificados y 10 nuevos (con tests) |
| Confidence | 8/10 | Una pasada; falta todo lo que depende de Firebase |

## Tasks Completed

| # | Tarea | Estado |
|---|---|---|
| 0 | Firebase (proyecto, `google-services.json`, cuenta de servicio) | ⏳ del usuario |
| 1–3 | Migración `20261120120000_push_fcm.sql`, pgTAP (16 nuevos, los 69 de la fase 10 intactos), tipos | ✅ |
| 4–6 | `_shared/fcm.ts` y tests; `notifications.ts` por canal | ✅ |
| 7 | `send-notifications` por canal, sin tokens en los logs | ✅ |
| 8–11 | `nativePush`, `pushTap`, `NativePushSync`, cliente y pantalla de Avisos | ✅ |
| 12 | Android: plugin, manifest, icono, canal, `presentationOptions` | ✅ |
| 13 | `CLAUDE.md` y `.env.example` (`FCM_SERVICE_ACCOUNT` vacío) | ✅ |

## Deviations from Plan
- La función no se probó en local. El runtime de Edge de Supabase local monta `supabase/functions` del repo principal, no de este worktree, así que la cubren solo los tests de Vitest. Falta la prueba real con credenciales y `validate_only: true`.
- En `NativePushSync`, la prop se llama `isNative` en vez de `platformAvailable`.

## Validation Results

| Comando | Resultado |
|---|---|
| `typecheck` | ✅ (comprobado en la sesión principal) |
| `lint` | ✅ 0 errores |
| `vitest` / `test:coverage` | ✅ 113 ficheros, 1647 tests (comprobado en la principal); 97,3 % sentencias, 91,6 % ramas |
| `db:reset` / `db:test` | ✅ 582 pruebas |
| `build` | ✅ El plugin va en un chunk dinámico |
| Gradle `assembleRelease` | ✅ sin `google-services.json`; APK borrado para que no se instale por error |
| `npm run android:apk` | ⏳ falla a propósito hasta tener `google-services.json` |
| E2E (`--workers=1`) | 37 OK, 1 omitido, 2 fallos en `diets-upload` |

Los 2 fallos de `diets-upload` vienen de que el runtime local sirve `diet-import-chunk` del repo principal, que está en otra rama. Es el mismo problema de entorno que en la 12a.

## Capturas
Carpeta `C:\Users\usuario\AppData\Local\Temp\claude\540c7632178564ab\848e79d6-d82b-46d8-946d-927d63544103\scratchpad\shots\`, a 390 px en claro y en oscuro:
- `avisos-pwa-con-apk-*`
- `avisos-apk-sin-plugin-*`

El estado «permiso denegado» en el APK lo cubre solo un test unitario.

## Critique y revisión

Revisión de código (`/code-review high`, Opus) y critique de diseño (`/impeccable critique`, Sonnet, sin `detect`) del 14-11-2026. Están consolidadas en [push-nativo-fcm-findings.md](push-nativo-fcm-findings.md): 7 de lógica (A1–A7) y 6 de interfaz (D1–D6), sin CRITICAL. Todas aplicadas en una subsesión de fixes.

- **A1, respaldo de «el APK manda»:** `private.push_targets` devuelve todas las suscripciones con su canal y `deliverToPerson` (`_shared/notifications.ts`) envía primero por FCM; si ningún envío sale bien, usa Web Push. Se corrigió en la misma migración `20261120120000_push_fcm.sql`, que aún no estaba en producción. `claim_due_notifications` no cambia.
- **A2 y A3, cuándo se borra un token:**
  - Un 404 sin `UNREGISTERED` ya no lo borra; se registra como fallo de configuración.
  - `SENDER_ID_MISMATCH` sí lo borra.
  - `INVALID_ARGUMENT` lo borra solo si el error señala el token.
- **A4–A7, cliente y pruebas:**
  - Los listeners que llegan tarde se quitan.
  - `hasNativeDevice` filtra por casa.
  - `state()` ya no da «Actualiza la app» por cualquier error.
  - Reparto por canal y 503 extraídos a `_shared` con tests.
  - El fallo de OAuth se cachea 60 s.
- **D1–D6, pantalla de Avisos y aviso nativo:**
  - La nota «Tus avisos llegan a la app de Android» sale en todos los estados.
  - Con el APK registrado, el botón pasa a «Activar también aquí» y, si ya está activado, se muestra como «Activados aquí como respaldo».
  - Color nocturno del aviso: `#7CC79C`.
  - Alerta visible cuando hay que actualizar el APK.
  - Texto de «bloqueado» que menciona Chrome.

**Validación tras los fixes:**

| Comprobación | Resultado |
|---|---|
| `typecheck` | ✅ comprobado en la sesión principal |
| `lint` | ✅ 0 errores |
| Vitest | ✅ 113 ficheros y 1676 tests; 97,3 % de sentencias (comprobado en la principal) |
| `db:test` | ✅ 582 pruebas |
| `build` | ✅ |
| E2E | 37 OK y 2 fallos en `diets-upload` |

- **pgTAP:** una pasada de la sesión principal falló en `meal_plan_rls` (test 63) por datos sobrantes de los E2E en la base local compartida; tras `db:reset`, pasa.
- **E2E:** los 2 fallos de `diets-upload` vienen del runtime de Edge compartido con la carpeta principal.
- **APK:** no se ha construido, porque falta `google-services.json`.

**Anotado (no se aplica):** el icono del aviso sigue siendo la campana de Material; uno con la marca queda para más adelante.

## Pending
1. ~~Tarea 0 (Firebase)~~: hecha el 15-11-2026 (proyecto `gestor-dieta-stock`, app `es.dietaystock.app`, `google-services.json` y cuenta de servicio en `.secrets`; el APK firmado compila con Firebase). Después, `npm run android:apk` y una prueba de envío con `validate_only: true`.
2. **Producción** (15-11-2026: hechos 1–3 —migración `push_fcm`, secreto `FCM_SERVICE_ACCOUNT` y `send-notifications` v4—; faltan 4 y 5), en este orden:
   1. `apply_migration` de `20261120120000_push_fcm.sql`.
   2. `FCM_SERVICE_ACCOUNT` en `.env.production` y `npx supabase secrets set --env-file supabase/functions/.env.production`.
   3. `npx supabase functions deploy send-notifications`.
   4. Fusionar (Vercel publica la web).
   5. Rehacer e instalar el APK.

   Sin `FCM_SERVICE_ACCOUNT`, quien tenga el APK no recibe nada.
3. **Prueba en el móvil** (Android 13+):
   - Activar los avisos y ver la fila `channel='fcm'`.
   - Recibir un aviso.
   - Tocarlo con la app cerrada, en segundo plano y abierta.
   - Comprobar que la PWA no duplica el aviso.
   - Desactivar los avisos y cerrar sesión.
4. ~~Critique y revisión~~: hechas (ver arriba).
