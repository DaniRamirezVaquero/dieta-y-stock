# Hallazgos — Fase 12b: Push nativo (FCM)

Fuentes, ambas del 14-11-2026:
- Revisión de código (`/code-review high`, Opus).
- Critique de diseño (`/impeccable critique`, Sonnet, en una sola sesión, sin `detect`).

La sesión principal comprobó en el código los dos HIGH de la revisión:
- `fcmOutcome` (`_shared/fcm.ts:~157`) da `gone` para **cualquier 404**.
- `private.push_targets` (`20261120120000_push_fcm.sql:~67`) descarta las filas `web` si existe una `fcm`, sin respaldo.

La migración `20261120120000_push_fcm.sql` **no está aplicada en producción** (ni en la base local de esta rama). Se puede corregir en el mismo fichero; no hace falta una migración nueva.

## Aplicar

### Lógica y servidor

| # | Sev. | Archivo | Problema | Arreglo |
|---|---|---|---|---|
| A1 | HIGH | `20261120120000_push_fcm.sql:~67` (`push_targets`), `send-notifications/index.ts` | «El APK manda» no tiene respaldo. Si FCM falla de forma permanente (token `UNREGISTERED` tras reinstalar, falta `FCM_SERVICE_ACCOUNT`, OAuth roto, `SENDER_ID_MISMATCH`), la PWA suscrita tampoco recibe y el aviso se pierde | `push_targets` devuelve **todas** las suscripciones de la persona con su `channel`. En la función: primero las `fcm`; si **ninguna** sale bien (todas fallan o caducan, o FCM no está configurado), se envía a las `web`. Si alguna `fcm` va bien, las `web` no se usan (no hay duplicados). La regla y el respaldo van en lógica pura dentro de `_shared/notifications.ts` (p. ej. `deliveryPlan` / `sendToPerson` con el envío inyectado), con tests de Vitest. pgTAP: `claim_due_notifications` devuelve todas las filas con canal |
| A2 | HIGH | `_shared/fcm.ts:~157` | Cualquier 404 cuenta como «gone»: con un `project_id` erróneo, el primer cron borraría todos los tokens FCM | `gone` solo si el código es `UNREGISTERED` (o `SENDER_ID_MISMATCH`, ver A3). Un 404 sin código es un fallo de configuración: registrarlo con `step: 'config', reason: 'fcm'` y sin borrar. Tests |
| A3 | MEDIUM | `_shared/fcm.ts:~157` | `SENDER_ID_MISMATCH` (403) y los 400 por token mal formado cuentan como transitorios: el token no se limpia nunca | `SENDER_ID_MISMATCH` → `gone`. `INVALID_ARGUMENT` → `gone` solo si el detalle señala el campo `message.token`; si no, fallo sin borrar. Tests |
| A4 | MEDIUM | `src/platform/push.ts:~169` (`fetchToken`) | Si salta el timeout antes de que lleguen los `addListener`, los handles que llegan después no se quitan y se acumulan | Bandera `done`: si ya se resolvió, quitar enseguida cada handle que llegue después. Test |
| A5 | LOW | `src/lib/notifications.ts:~106` (`hasNativeDevice`) | No filtra por `household_id` | Recibir `householdId` y añadir `.eq('household_id', hid)` |
| A6 | LOW | `src/platform/push.ts:~211` (`nativePush.state`) | Cualquier excepción da `unsupported` y muestra «Actualiza la app» aunque el plugin esté | `unsupported` solo si falta el plugin (`!Capacitor.isPluginAvailable('PushNotifications')`). Si lanza con el plugin presente, `prompt` (que se pueda reintentar). Test |
| A7 | LOW | `send-notifications/index.ts:~56-61` | Faltan tests del reparto por canal, del 503 sin canales y del `invalidate()` tras un 401; un OAuth fallido se reintenta en cada envío del mismo cron | Sacar `sendOne` y la decisión del 503 a `_shared` y probarlos con Vitest. Cachear el fallo de OAuth durante la ejecución (60 s). Añadir a `NativePushSync` los tests de cambio de casa y desmontaje |

### Interfaz (critique)

| # | Sev. | Estado | Problema | Arreglo |
|---|---|---|---|---|
| D1 | HIGH | PWA con APK registrado y sin activar (prompt/denied) | Ofrece «Activar avisos» sin decir que no llegarán aquí; la nota solo sale con el estado `subscribed` (`NotificationsPage.tsx:67-83`) | Nota «elsewhere» en todos los estados. Con `elsewhere` y sin suscripción: texto «Ya recibes los avisos en la app de Android. Aquí solo llegarán si la app de Android deja de recibirlos.» y botón secundario (`outline`) «Activar también aquí». Encaja con el respaldo de A1 |
| D2 | MEDIUM | PWA suscrita con APK | El «Este móvil recibe tus avisos» en verde contradice la nota de debajo | Con `elsewhere`, sin check verde. Mostrar «Activados aquí como respaldo» en un aviso informativo (`bg-warning-soft` o `secondary`) con la nota |
| D3 | MEDIUM | Aviso nativo en modo oscuro | `aviso_color` #2F6B4F sobre la bandeja oscura da un contraste de ~2,3:1 | `android/app/src/main/res/values-night/colors.xml` con `aviso_color` = albahaca oscuro de `DESIGN.md` (#7CC79C) |
| D4 | LOW | APK sin plugin | `NATIVE_UPDATE_TEXT` es el único estado que pide una acción y es el más tenue | El mismo tratamiento de alerta que «denied» (icono + `bg-warning-soft`) |
| D5 | LOW | «denied» en la PWA | «ajustes del navegador para esta app» es ambiguo | «Actívalos en los ajustes de Chrome para esta app y vuelve aquí.» (cambia `PUSH_DENIED` y su test) |
| D6 | LOW | Cabecera de la tarjeta | No dice qué móvil recibe | `CardDescription` bajo «En este móvil» que diga dónde llegan los avisos cuando `elsewhere` |

## Anotar (no se aplica)
- El icono `ic_stat_aviso` es la campana genérica de Material. Es correcto como icono pequeño; uno con la marca («Táper») se puede hacer más adelante.
- La critique simuló el estado con APK interceptando la consulta, porque la migración no está en local. Tras `db:reset` en la sesión de fixes conviene repetir las capturas de verdad.
- La base local de Supabase y su runtime de Edge son compartidos con la carpeta principal: la función no se puede probar en local desde este worktree.
