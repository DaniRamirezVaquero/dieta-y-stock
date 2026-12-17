# Implementation Report: Notificaciones (fase 10 — Web Push, pg_cron + Edge Function, preferencias, descongelar y antes de cocinar)

## Summary
Fase 10 del PRD, desarrollada en paralelo con la 9.

Avisos push con VAPID para la PWA:
- **Descongelar** la víspera (21:00 por defecto): alimentos y platos preparados de las comidas de mañana que solo están en el congelador.
- **Antes de cocinar** (30 min antes de cada comida por defecto): envases abiertos y platos preparados que conviene usar.

Cómo funciona:
- La app sube cada vez que se abre, al volver a primer plano y tras cambiar el plan o la dieta las **necesidades por comida** de hoy … hoy+7 (`meal_needs`, RPC `sync_meal_needs`).
- `pg_cron` llama cada 5 min a `private.invoke_send_notifications()` (URL y secreto en Vault) → Edge Function `send-notifications`.
- La función reclama con `claim_due_notifications` (solo `service_role`) lo que toca. Esa función cruza las necesidades con el **stock actual**, las preferencias y el horario de cada persona, y es idempotente gracias a `notification_log`.
- El texto se compone en `_shared/notifications.ts` (lógica pura) y se envía con `jsr:@negrel/webpush`.

Un traslado del congelador a la nevera cancela el aviso sin tocar el código de Stock. Pantalla nueva «Más › Avisos» y sección «Horario» en el perfil (laborable / fin de semana), que también usa «Hoy».

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Large | Large |
| Files Changed | ~30 (≈18 nuevos, ≈12 modificados) | ≈47: 25 modificados (412+ / 29−) y ≈22 nuevos con tests, sin contar el PRD ni el plan |
| Confidence | 7/10 | Una pasada, con las desviaciones de abajo; la subsesión se cortó una vez por el límite de uso y siguió |

## Tasks Completed

| # | Tarea | Estado |
|---|---|---|
| 1 | Migración `20261114120000_notifications.sql`: `meal_times`, `notification_settings`, `push_subscriptions`, `meal_needs`, `notification_log`, RPC y cron | ✅ |
| 2 | pgTAP `notifications_rls.test.sql` (66 tests) | ✅ |
| 3 | Seed (Vault local y horario de ejemplo), `config.toml` (`verify_jwt = false`), los dos `.env.example`, `vite-env.d.ts` | ✅ |
| 4 | `scripts/generate-vapid-keys.mjs` | ✅ |
| 5 | `_shared/notifications.ts` + test | ✅ |
| 6 | Edge Function `send-notifications` | ✅ |
| 7 | `public/push-handler.js` + `workbox.importScripts` | ✅ |
| 8 | `src/platform/push.ts` (abstracción para Capacitor) + test | ✅ |
| 9 | `src/lib/notifications.ts` + test | ✅ |
| 10 | Horario por persona: `mealSchedule.ts`, `profiles.ts`, `MealTimesFields`/`MealTimesForm` en el perfil | ✅ |
| 11 | «Hoy» con el horario de quien mira (`useMealTimes`, prop `time` en `MealCard`) | ✅ |
| 12 | `mealNeeds.ts`, `mealNeedsSync.ts`, `scheduleSignal.ts`, `MealNeedsSync.tsx` en `AppLayout`; señal en `plan.ts` y `diets.ts` | ✅ |
| 13 | `NotificationsPage`, ruta `/mas/avisos`, fila «Avisos» en Más | ✅ |
| 14 | E2E `notifications.spec.ts` | ✅ |
| 15 | Nota de la fase 10 en `CLAUDE.md` | ✅ |

## Validation Results

| Comando | Resultado |
|---|---|
| `npm run typecheck` | ✅ limpio (comprobado de nuevo por la sesión principal) |
| `npm run lint` | ✅ 0 errores; 8 avisos, todos de antes |
| `npx vitest run` | ✅ 94 archivos, 1338 tests (comprobado de nuevo por la sesión principal) |
| `npm run test:coverage` | ✅ 97,3 % líneas · 92 % ramas |
| `npm run db:reset` + `db:types` | ✅ |
| `npm run db:test` | ✅ 484 tests (`notifications_rls` 66/66) |
| `npm run build` | ✅ precache 967,77 KiB; `sw.js` importa `push-handler.js` |
| `npm run test:e2e` | ✅ 29 pasan y 1 se salta (el de tema oscuro en el proyecto claro, ya era así) en los dos proyectos |
| `curl` a `send-notifications` | ✅ 200 con el secreto correcto, 401 con uno erróneo, 503 sin `VAPID_KEYS`, 405 con GET |
| Recorrido cron → reclamar → enviar | ✅ con una suscripción de prueba hacia un endpoint inalcanzable: se reclama, el envío cuenta como fallo, la suscripción se conserva y la segunda llamada no repite; los logs no llevan endpoint, claves ni texto |
| Push real en Chrome | ⏳ sin probar: ni Playwright ni el Chrome automatizado pueden suscribirse a push. Pendiente de una prueba manual (pasos en «Manual Validation» del plan) |

Capturas en `.claude/PRPs/reports/shots/notificaciones/`: `avisos-{light,dark}.png` y `perfil-horario-{light,dark}.png`. El claro es Pixel 7 (412 px) y el oscuro 390 px.

## Deviations from Plan

1. **Horario en el perfil con su propio botón «Guardar horario»**, en vez de dentro de «Guardar perfil». Así funciona también sin perfil creado y no se toca `ProfileForm`.
2. **Escritura de preferencias y horario por RPC `security invoker`** (`save_notification_settings`, `save_meal_times`), no por `upsert`. El upsert de supabase-js intenta actualizar `household_id` y `user_id`, que no tienen permiso de UPDATE; lo detectó el E2E.
3. **`meal_times` con PK sustituta.** Con la PK sobre `household_id` y `user_id`, PostgREST la trataba como tabla puente y rompía el embed `households(name)` de `fetchMyMembership` (y con él el registro). Anotado en `CLAUDE.md`.
4. **`notification_log` sin la columna generada `meal_key`** (`meal::text` no es inmutable): usa dos índices únicos parciales.
5. **Descongelar también prueba el mismo día**, por si la ventana de 30 min cruza la medianoche.
6. **Texto de «antes de cocinar» neutro**: «Abierto: tomate frito (en la nevera, hace 2 días). Preparado: lentejas, 2 rac. (en la nevera).»
7. **«Hoy»**: el horario se carga con un hook nuevo, `useMealTimes`, para no tocar `useDayPortions` (la fase 9 lo toca en paralelo).
8. **`foodsOfMeal`** usa ahora `mealFoodIds`, en `mealNeeds.ts`.
9. **E2E**: simula `Notification.permission` y `PushManager`, porque en headless el permiso sale `denied`.
10. **Preparación**: el worktree no tenía `node_modules` ni `.env.local` (se hizo `npm ci` y se copió el `.env.local` de la raíz). `supabase/functions/.env` y `.env.local` llevan claves VAPID locales y no se commitean.

## Pending

- Prueba de un push real en Chrome y en los dos Android (Open risk del PRD: fiabilidad del Web Push).
- Base local compartida: la fase 9 reinició la base dos veces mientras se trabajaba aquí. Hay que relanzar `npm run db:reset` en el worktree de la fase 9, y Supabase solo sirve las Edge Functions del worktree desde el que se arrancó.
- Al fusionar con la fase 9: regenerar `database.ts` y revisar el orden de las migraciones (la de esta fase es posterior a `20261113140000`).
- Fuera de alcance y anotado: no se comprueba si lo congelado basta, y sin abrir la app en 8 días las necesidades no se actualizan.
- ~~Critique de diseño y revisión de código~~: hechas (ver abajo).

## Critique y revisión

- **Critique de diseño** (Sonnet, `/impeccable critique`, unos 29/40, nivel «bueno»): se hizo en una sola sesión y sin `impeccable detect`. Los estados que dependen del service worker se evaluaron leyendo el código y las capturas.
- **Revisión de código** (Opus, `/code-review high`): 2 HIGH, 3 MEDIUM y 5 LOW.
- **Consolidado** en [notificaciones-findings.md](notificaciones-findings.md): 8 arreglos de código y 9 de diseño para aplicar, y 6 puntos solo anotados.

### Corregido (subsesión de fixes, Sonnet)

| # | Qué se hizo | Test |
|---|---|---|
| C1 (HIGH) | El móvil solo cuenta como suscrito si su endpoint está en `push_subscriptions` de la cuenta actual (`isEndpointRegistered`); si no, «Activar avisos» reasigna el endpoint. `signOut` llama antes a `releaseThisDevice` (borra la fila y da de baja la suscripción del navegador) y cierra sesión aunque falle. | `NotificationsPage`, `lib/notifications`, `AuthProvider`, `push` |
| C2 (HIGH) | `deliverAll` en `_shared/notifications.ts`: timeout de 10 s por envío y try/catch por aviso y por registro; `index.ts` solo lo llama. | Vitest: timeout, envío que lanza, `gone`, fallo de `record` |
| C3 | `record_notification_result` libera la fila del log si todos los envíos fallan sin ningún `gone`, para que el siguiente cron lo reintente dentro de la ventana. | pgTAP (+3) |
| C4 | `webPush.state()` con try/catch; la página pasa a un estado de error con «Reintentar». | `push`, `NotificationsPage` |
| C5 | `enable()` y `disable()` comprueban sus deshaceres y borrados y muestran el error con `role="alert"`. | `NotificationsPage` |
| C6 | `safePath` del SW solo acepta URLs del mismo origen (cierra el open redirect). | `pushHandler.test.ts` |
| C7 | El estado de `MealNeedsSync` vive dentro del efecto; resincroniza si el día cambió. | `MealNeedsSync` (+2) |
| C8 | `markPlanChanged()` en `saveDish`, `deleteDish`, `saveFood` y `deleteFood`. | `dishes`, `foods` |
| D1–D9 | Guardado automático en Avisos y Horario (sin botones «Guardar»), error de «Minutos antes» bajo el campo y con rango, «Reintentar», «Ya los he activado» y refresco al volver, filas compactas del horario, fila «Avisos» dentro de «Sesión», una línea de ayuda por casilla, y campos deshabilitados en vez de ocultos. | `NotificationsPage`, `ProfilePage`, `MorePage` y E2E |

Validación tras los fixes:
- **Subsesión de fixes:** typecheck limpio; lint con 0 errores; 1385 tests (95 archivos), cobertura de líneas 98,95 % y de ramas 92 %; `db:reset` y 487 tests pgTAP; build; E2E con 29 que pasan y 1 que se salta; `curl` 200/401/503/405.
- **Sesión principal:** ha repetido el typecheck y los 1385 tests, y ha revisado la captura de Avisos en oscuro.

Capturas rehechas en `shots/notificaciones/`.

### Queda anotado

- Quien conozca el endpoint de otra casa podría reasignarlo con `save_push_subscription`. Se acepta: el endpoint no se expone y la app es de un solo hogar.
- Botón «Enviar un aviso de prueba» (fuera de alcance del plan).
- Títulos de recipiente dentro de la tarjeta, como en otros recipientes de la app.
- La hora de la comida en «Hoy» es la de quien mira, sin indicarlo.
- C1(a) da por hecho que `pushManager.subscribe` con la misma clave devuelve la suscripción que ya existe: el E2E lo simula, pero no se ha probado con un push real.
- Sigue pendiente la prueba manual de un push real en Chrome y en los dos Android, y relanzar `db:reset` en el worktree de la fase 9.
