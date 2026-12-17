# Hallazgos: Notificaciones (fase 10)

Fuentes: critique de diseño (subsesión Sonnet, `/impeccable critique`, 29/40) y revisión de código (subsesión Opus, `/code-review high`: 2 HIGH, 3 MEDIUM, 5 LOW). La sesión principal ha comprobado en el código los dos HIGH (`src/platform/push.ts:52-58` no mira la base; `AuthProvider.signOut` no quita la suscripción; `send-notifications/index.ts:81-95` envía sin timeout ni try/catch por aviso), el open redirect de `push-handler.js:9` y que `dishes.ts` no llama a `markPlanChanged`.

Este archivo es **solo de lectura** para la subsesión que aplica los arreglos.

## Aplicar

### Código

| # | Sev. | Archivo | Problema | Arreglo |
|---|---|---|---|---|
| C1 | HIGH | `src/platform/push.ts:52-58`, `src/auth/AuthProvider.tsx:47-49`, `NotificationsPage.tsx` | Tras cerrar sesión o cambiar de cuenta en el mismo móvil, el endpoint sigue guardado con el usuario anterior: ese móvil sigue recibiendo los avisos de la otra persona. La cuenta nueva ve «Este móvil recibe tus avisos» sin poder activarlos. | (a) La página da por suscrito el móvil solo si el endpoint del navegador está en `push_subscriptions` del usuario actual (RLS ya limita la lectura a los propios). Si el navegador tiene suscripción pero no es tuya, el estado es `prompt`, y «Activar avisos» la reutiliza y la guarda con `save_push_subscription`, que reasigna el endpoint. (b) `signOut`, antes de `supabase.auth.signOut()`, borra la fila del endpoint actual (con la sesión aún válida) y hace `unsubscribe()` del navegador. Si falla, cierra sesión igualmente. Tests de los dos casos. |
| C2 | HIGH | `supabase/functions/send-notifications/index.ts:81-95` | Los envíos push no tienen timeout y el aviso ya está reclamado antes de enviarse. Si un envío se cuelga o algo lanza a mitad del bucle, los avisos reclamados que quedan no salen nunca. | Timeout de 10 s por envío (`Promise.race` o `AbortSignal` si la librería lo admite) y try/catch por aviso (con log sin datos). Sacar el bucle a `_shared/notifications.ts` (p. ej. `deliverAll(due, send, record)`, con el envío y el registro inyectados) y testearlo con Vitest: timeout, envío que lanza, `gone` y fallo de `record` (cubre también el LOW de tests del handler). |
| C3 | MEDIUM | migración, `record_notification_result` | Si todos los envíos de un aviso fallan por 5xx, 429 o red, no se reintenta en la ventana de 30 min. | En `record_notification_result`: si `sent = 0`, `failed > 0` y no hay ningún `gone`, borrar la fila de `notification_log`, para que el siguiente cron la vuelva a reclamar dentro de la ventana. Test pgTAP. Como la migración no está commiteada, se edita la misma. |
| C4 | MEDIUM | `NotificationsPage.tsx:174`, `src/platform/push.ts` | Si `platform.state()` lanza, la pantalla se queda en «Cargando» para siempre. | try/catch en `webPush.state()` (en caso de error, `unsupported`) y `.catch` en la página hacia un estado de error con «Reintentar» (ver D3). Test. |
| C5 | MEDIUM | `NotificationsPage.tsx:212` | `disable()` no mira si falla `deletePushSubscription`, y `enable()` no mira el `unsubscribe` con el que deshace. | Mostrar el error en el recipiente del móvil (`role="alert"`) y dejar el estado coherente. Test. |
| C6 | LOW | `public/push-handler.js:9` | `safePath` deja pasar `/\evil.com` (open redirect). | Aceptar la URL solo si `new URL(url, self.location.origin).origin === self.location.origin`, y si no, `/`. |
| C7 | LOW | `src/notifications/MealNeedsSync.tsx:30` | `inFlight` y `dirty` se comparten entre ejecuciones del efecto: al cambiar `householdId` en mitad de una sincronización se pierde la primera de la casa nueva. Tampoco resincroniza al pasar la medianoche con la app abierta. | Llevar ese estado al ámbito del efecto (o reiniciarlo al limpiar) y resincronizar si al volver a visible o al disparar ha cambiado el día. Test. |
| C8 | LOW | `src/lib/dishes.ts` (`saveDish`, `deleteDish`) | No llaman a `markPlanChanged`, aunque cambiar ingredientes cambia los `food_ids` de `meal_needs`. | Llamar a `markPlanChanged()` cuando guardan o borran bien. Lo mismo en `foods.ts` si guardar un alimento puede cambiar si es básico de despensa (`is_pantry_staple`). |

### Diseño

| # | Sev. | Pantalla | Problema | Arreglo |
|---|---|---|---|---|
| D1 | P1 | Avisos | Dos maneras de guardar en una pantalla: «Activar» guarda al instante y las preferencias esperan a «Guardar». Si sales sin pulsarlo, pierdes el cambio. | **Guardado automático** de las preferencias: la casilla guarda al cambiar, y la hora y los minutos al salir del campo (`onBlur`) si son válidos. Debajo, «Guardado.» (`role="status"`) o el error. Se quita el botón «Guardar». Así toda la pantalla funciona igual. |
| D2 | P1 | Avisos | El error de «Minutos antes» sale suelto encima del botón, sin enlazarse con el campo ni decir el rango. | Pasar `errorId` a `Field`, mostrar el error bajo el campo y poner el rango en la pista («De 0 a 180 minutos», el `check` de la BD). |
| D3 | P2 | Avisos | Si falla la carga solo hay un párrafo rojo y hay que recargar a mano. | Recipiente con el error y un botón «Reintentar» que repite la carga. |
| D4 | P2 | Avisos | En «bloqueados» la pantalla no se refresca sola al volver de los ajustes del navegador. | Volver a leer el estado en `visibilitychange` o `focus`, y añadir el botón outline «Ya los he activado». |
| D5 | P2 | Perfil › Horario | Cinco horas a ancho completo, una debajo de otra (~540 px). | Filas compactas de 48 px: comida a la izquierda y `input type="time"` estrecho a la derecha (`tabular-nums`), con la etiqueta asociada. |
| D6 | P2 | Perfil › Horario | Dos guardados en la misma pantalla («Guardar perfil» y «Guardar horario»), y un botón que guarda dos pestañas aunque solo se vea una. | **Guardado automático** del horario como en D1: cada hora se guarda al salir del campo, con «Guardado.» bajo el bloque. Se quita «Guardar horario». |
| D7 | P2 | Más | La fila «Avisos» está sola en la sección «Tú», y el nombre no dice qué contiene. | Quitar la sección «Tú» y poner la fila «Avisos» dentro de la tarjeta «Sesión», encima del correo. |
| D8 | P3 | Avisos | La descripción repite la etiqueta de la casilla; cada recipiente gasta tres líneas antes del control. | Una sola línea de ayuda bajo la casilla (p. ej. «Avisarme la víspera» + «De lo que solo está en el congelador»). |
| D9 | P3 | Avisos | Con un tipo desactivado se esconde su hora o sus minutos y el diseño salta. | Dejar el campo visible y deshabilitado. |

## Anotar (no se aplica)

- **LOW, `save_push_subscription`:** quien conozca el endpoint de otra casa puede reasignarlo y dejar sin avisos a su dueño. Se acepta: el endpoint no se expone (RLS solo lo enseña a su dueño) y la app es de un único hogar. Si se cambia, permitir el traspaso solo cuando coincidan `p256dh` y `auth`.
- **P3, Avisos:** botón «Enviar un aviso de prueba». Estaba en «NOT Building» del plan.
- **P3, Avisos:** títulos de recipiente dentro de la tarjeta (`CardTitle`) frente a los títulos de sección `h2` fuera. Es coherente con otros recipientes de la app, así que se deja.
- **P3, Hoy:** la hora de la comida es la de quien mira, sin indicarlo. Se deja así por diseño (cada uno ve su horario); se puede revisar si Ana tiene horas distintas.
- **Plan:** no se comprueba si la cantidad congelada basta, y sin abrir la app en 8 días no se actualizan las necesidades.
- **Critique:** se hizo en una sola sesión y sin `impeccable detect`. Los estados que dependen del service worker se evaluaron leyendo el código y las capturas.
