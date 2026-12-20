# Plan: fase 47 «Avisos de la confirmación automática»

- **PRD**: fila 47 y «Phase 47» (A, comida apuntada sola) + «Phase 46», apartado **C** (aviso del batido), que se hace aquí tal cual. Ola N de la revisión del 11-12-2026, tras la 46 (mover el batido, «solo cuenta si se marca») y la 39b.
- **Nivel**: N2. Sin pantalla nueva: dos tarjetas más en Más › Avisos y un retoque en `ConfirmMealPage`.
- **Rama**: `feat/fase47-avisos-confirmacion` (desde `origin/master`, con este plan).
- **Reglas**: `.claude/rules/notificaciones.md` (todo) y `.claude/rules/consumo-y-plan.md` (apartados «La comida se apunta sola» y «El batido a su hora»).
- **Lectura P0 de UI**: `DESIGN.md` y `PRODUCT.md` (tarjetas de Avisos: `Card`, casilla, una línea de ayuda, zonas táctiles ≥ 44 px).

## Qué pide usuario 1

1. **Comida apuntada sola (A, nota 9)**: cuando el servidor apunta sola una comida de una persona (32A, `auto_confirm_meals`), esa persona recibe una notificación, cada una a su hora. Al tocarla se abre la confirmación en modo edición (`?editar=1`) y se vuelve a la vista «Casa» para ver la de los dos. Interruptor en Más › Avisos.
2. **Aviso del batido (46 C)**: el batido es por necesidad de proteína y no debe saltarse. Notificación a la hora de la comida en la que está el batido ese día (la de esa persona; si se movió con la 46 B, la del destino) y otra **1 h después solo si sigue sin marcar**. Vale para el batido del plan (comodín) y para el añadido a mano. Al tocarla se llega a marcarlo como tomado. Interruptor en Más › Avisos.

## Diseño

### Tipos y claves del log

Tres valores nuevos de `notification_kind`, todos con `meal` relleno → índice `notification_log_meal_key` (`user_id, kind, meal_date, meal`), así que cada aviso sale una vez por persona, día y comida:
- `auto_confirmed`: comida apuntada sola.
- `shake`: a la hora de la comida del batido.
- `shake_late`: 1 h después, si sigue sin marcar.

### A. Comida apuntada sola

**No se toca `auto_confirm_meals`** (cron de 15 min, SQL directo): el aviso sale del bucle de `claim_due_notifications` (cron de 5 min), como los demás, leyendo `meal_logs`:
- Por persona con `auto_confirm_enabled`: registros suyos con `auto_confirmed = true`, `plan_date` entre ayer y hoy (Madrid), sin `notification_log` de `auto_confirmed` para esa comida.
- **Ventana**: `private.meal_due_at(hid, uid, plan_date, meal)` (hora + 2 h) entre `at_time - interval '3 hours'` y `at_time`. Así un cron atrasado no pierde el aviso y, al desplegar, no llegan avisos de comidas de hace días (como mucho de las últimas 3 h; aceptado).
- Si la persona ya la editó (`replace_meal_confirmation` deja `auto_confirmed = false`) o la deshizo (no hay registro), no sale nada.
- **Item**: `{ meal, kcal }` (`meal_logs.kcal`, puede ser null).
- **Texto** (`_shared/notifications.ts`): título `«<Comida> apuntada sola»` (p. ej. «Almuerzo apuntado solo»: comprobar género con `MEAL_SHORT`; si se complica, «Se apuntó el almuerzo»), cuerpo «Lo del plan · 650 kcal. Tócalo si fue distinto.» (sin kcal: «Lo del plan. Tócalo si fue distinto.»). TTL 4 h (`THAW_TTL_S`). Tag `auto-<fecha>-<comida>`.
- **URL**: `confirmMealPath(fecha, comida, { person: <uid>, edit: true })` → `/comida/<fecha>/<comida>?para=<uid>&editar=1`. Con `?para=<id>` (no `yo`) y ≥ 2 personas, `ConfirmMealPage` ya vuelve a «Casa» (`scope`). `safeAppPath`/`safePath` conservan la query: no hay que tocarlos.

### B. Aviso del batido

**Qué comida lleva el batido** solo lo sabe el cliente (el comodín sale del motor, `person.portions.shake.meal`; el añadido, de `meal_additions`). Lo sube la app con lo demás de `meal_needs`:
- Columna nueva `meal_needs.shake_user_ids uuid[] not null default '{}'`: quién tiene el batido en esa comida ese día.
- `syncMealNeeds` (`mealNeedsSync.ts`) ya construye `DayData` con perfiles, medidas y `meal_additions`: función pura nueva `shakeMealsFor(data, dates, today)` en `src/lib/mealNeeds.ts` (o `mealNeedsShake.ts` si `mealNeeds.ts` se alarga) que, por fecha y persona con batido activado, da `shakeAdditionOf(person)?.meal ?? person.portions?.shake?.meal` (mismo criterio que `unmarkedShake`). Sin perfiles o si algo lanza → `{}` (como `gramsOrEmpty`). Mover el batido (`useAdditions.move`) llama a `markPlanChanged()` → resincroniza en 2 s, así que el aviso sigue al batido.
- **Ojo**: con `shakeReplacesMeal`, la comida sustituida lleva la opción vacía `replaced-by-shake`. Comprobar que `mealNeedsFor` sigue dando fila para esa comida; si no, crearla con `food_ids` vacío solo para llevar `shake_user_ids` (el resto de avisos ignora filas sin alimentos).
- `sync_meal_needs`: `create or replace` copiando la vigente, leyendo `shake_user_ids` del JSON con `coalesce(…, '{}')` → un cliente viejo sigue funcionando (sube sin la clave).

**Tomado** = mismo criterio que `shakeLogged` (`mealAdditionsView.ts`), en SQL, función nueva `private.shake_taken(hid, uid, d) returns boolean` (`stable`, `security definer`, `search_path = ''`, sin grants): algún `meal_logs` de esa persona y fecha con
- una clave de `detail->'lines'` que empiece por `shake:` y acabe en `:<uid>` con valor > 0, **o**
- un elemento de `detail->'added'` con `userId = uid`, `foodId = person_profiles.shake_food_id` y `grams > 0` (comprobar los nombres de campo en `addedItemSchema`, `src/lib/mealDetail.ts`).

Si alguna vez cambia `shakeLogged`, cambiar los dos (anotarlo en la regla).

**Cuándo** (por persona con `shake_enabled` y fila de hoy en `meal_needs` con su `user_id` en `shake_user_ids`):
- `shake`: `send_at = (hoy + private.person_meal_time(hid, uid, hoy, comida)) at time zone p.tz`, ventana de 30 min, solo si `not private.shake_taken(...)`.
- `shake_late`: `send_at + 60 min`, ventana de 30 min, solo si sigue sin tomar.
- No sale si la persona tiene esa comida apuntada como `away`, `skipped`, `unrecorded` o `free` (no está en casa o no se registró: el batido ya no va ahí). Sí sale si está `eaten`/`adjusted` o apuntada sola (es justo el caso «sin marcar»).
- TTL 60 min los dos (`MISSING_MEAL_TTL_S` o constante nueva `SHAKE_TTL_S`).

**Textos**: `shake` → título «Toca el batido», cuerpo «Es el de la <comida en minúscula>. Márcalo al tomarlo.»; `shake_late` → título «¿Te tomaste el batido?», cuerpo «El de la <comida> sigue sin marcar.» Tags `shake-<fecha>` y `shake-late-<fecha>` (el segundo sustituye visualmente al primero si se quiere: valorar mismo tag `shake-<fecha>`, así la bandeja no acumula dos; recomendado).

**URL**: `confirmMealPath(fecha, comida, { person: <uid>, shake: true })` → `?para=<uid>&batido=1`, y el servidor añade `&editar=1` si la persona ya tiene registro de esa comida al reclamar. Como entre el envío y el toque la comida puede apuntarse sola, **el cliente también lo cubre**: en `ConfirmMealPage`, con `?batido=1` y registro real de esa persona, se edita aunque falte `?editar=1` (`editing = (EDIT || SHAKE) && …`). Sin registro, `?batido=1` abre la confirmación normal, que ya propone el batido (comprobar que `takeShake` no estorba ahí; si hace falta, que solo aplique al editar).

### Interruptores

`notification_settings` gana `auto_confirm_enabled boolean not null default true` y `shake_enabled boolean not null default true` (`grant update` de las dos). `save_notification_settings` sin las claves (cliente viejo) no pisa lo guardado (mismo patrón `coalesce` de la 39b).

## Tareas

### T1. Migración `supabase/migrations/20261217120000_auto_confirm_notices.sql`

```sql
alter type public.notification_kind add value if not exists 'auto_confirmed';
alter type public.notification_kind add value if not exists 'shake';
alter type public.notification_kind add value if not exists 'shake_late';
alter table public.notification_settings
  add column auto_confirm_enabled boolean not null default true,
  add column shake_enabled boolean not null default true;
grant update (auto_confirm_enabled, shake_enabled) on public.notification_settings to authenticated;
alter table public.meal_needs add column shake_user_ids uuid[] not null default '{}';
```
- `private.shake_taken` (revoke de `public, anon, authenticated`).
- `sync_meal_needs`: `create or replace` íntegra desde la última migración que la define (comentario de procedencia), + `shake_user_ids`.
- `save_notification_settings`: `create or replace` desde `missing_reminders` + las dos claves.
- `claim_due_notifications`: `create or replace` íntegra desde `20261214130000_missing_reminders.sql` (comentario de procedencia), dos columnas más en el bucle de personas y los bloques `if p.auto_confirm_enabled` y `if p.shake_enabled`. Los valores nuevos del enum **solo dentro de cuerpos plpgsql** (`add value` y su uso no pueden ir en la misma transacción fuera de ellos).
- Añadir el nombre de la migración a los `paths` de `.claude/rules/notificaciones.md`.

### T2. Tipos

`src/types/database.ts` (`npm run db:types` o a mano): enum con los tres valores (dos sitios), `notification_settings` con las dos columnas, `meal_needs.shake_user_ids`.

### T3. Cliente

- `src/lib/notifications.ts`: `autoConfirmEnabled`, `shakeEnabled` (defecto `true`), fetch y save.
- `PreferencesForm.tsx`: dos tarjetas nuevas tras «Antes de cocinar» (o donde mejor lea el orden por momento del día; decidir con `DESIGN.md`):
  - «Comida apuntada sola» — casilla «Avisarme» · ayuda «Si una comida tuya se apunta sola, te aviso para que la revises.»
  - «Batido» — casilla «Avisarme» · ayuda «A la hora de la comida del batido y 1 h después si sigue sin marcar.»
  - Una sola línea de ayuda por casilla (el test «una sola línea de ayuda bajo cada casilla» sigue verde). Ampliar `sameSettings` y `build`.
- `mealNeeds`/`mealNeedsSync.ts`: `shakeMealsFor` + subir `shake_user_ids`.
- `ConfirmMealPage.tsx`: `?batido=1` edita si hay registro real.
- Tests: `notifications.test.ts`, `NotificationsPage.test.tsx` (las dos casillas guardan y se leen), test puro de `shakeMealsFor` (comodín, añadido, movido, `shakeReplacesMeal`, persona sin batido, sin perfiles → vacío), `mealNeedsSync` sube la clave, `ConfirmMealPage` con `?batido=1` y registro → edición con el batido contado.

### T4. `supabase/functions/_shared/notifications.ts` (delegable a Codex)

- `DueNotification['kind']` añade los tres; `ttlFor`; ramas de `buildPayload` con los textos, tags y URL de arriba (la URL llega del item o se arma aquí con `meal_date`, `meal`, `user_id` y `logged`; elegir una y testearla).
- Tests: textos exactos (con y sin kcal), tags, URL, `ttlFor`.

### T5. pgTAP `supabase/tests/auto_confirm_notices.test.sql`

Patrón de `missing_reminders.test.sql` (día 2026-11-17, Europe/Madrid):
1. Almuerzo apuntado solo (`auto_confirmed = true`, hora por defecto 14:30 → due 16:30): a las 16:35 un `auto_confirmed` para esa persona con `meal = 'lunch'`; segunda llamada a las 16:40, nada; para la otra persona sin registro automático, nada.
2. Due hace más de 3 h (19:45) → nada. Registro manual (`auto_confirmed = false`) → nada. `auto_confirm_enabled = false` → nada.
3. Dos personas con horarios distintos → cada una recibe el suyo a su hora.
4. Batido en la media mañana (`shake_user_ids`), hora 11:00: `shake` a las 11:00, nada a las 10:55; `shake_late` a las 12:00 si no hay línea `shake:` > 0; con la línea > 0 en un registro de ese día (en cualquier comida) → ni el segundo; con un `added` de la whey → tampoco.
5. Batido movido (fila de la merienda con el `user_id`, la de media mañana sin él) → el aviso sale a la hora de la merienda.
6. Comida del batido apuntada `away` / `skipped` → nada. Apuntada sola sin la línea → sí (los dos).
7. `shake_enabled = false` → nada.
8. `sync_meal_needs` sin `shake_user_ids` (cliente viejo) → `'{}'`; con él, se guarda.
9. `save_notification_settings` guarda y lee las dos claves; sin ellas conserva lo guardado.
10. Los pgTAP de notificaciones previos siguen verdes sin tocarlos; si alguno cuenta el total de avisos a una hora que ahora coincide, filtrar por `kind`.

### T6. Cierre de la fase

PRD: fila 47 `complete` con el plan movido a `plans/completed/`. `.claude/rules/notificaciones.md`: apartado nuevo «Avisos de la confirmación automática y del batido (fase 47)» (tipos, ventana de 3 h, `shake_user_ids`, `shake_taken` = `shakeLogged`, URL, despliegue). En `consumo-y-plan.md`, una línea en «El batido a su hora» remitiendo a ella.

## Reparto

| Tarea | Quién | Ficheros | Hecho |
|---|---|---|---|
| T4 textos | Codex (`codex exec --sandbox workspace-write --skip-git-repo-check`) | `supabase/functions/_shared/notifications.ts` y su `.test.ts` | tests de T4 verdes |
| T1, T2, T5 | Sonnet | migración nueva, `src/types/database.ts`, `supabase/tests/*` | `db:test` verde |
| T3, T6, revisión de lo de Codex | Sonnet | `src/lib/notifications*`, `src/lib/mealNeeds*`, `src/pages/notifications/*`, `src/pages/today/ConfirmMealPage*`, PRD, reglas, plan | tests verdes |

## Validación

`typecheck`, `lint`, `test`, `test:coverage`, `db:reset` + `db:test`, `build`, E2E `e2e/notifications.spec.ts --workers=1`. Más › Avisos en móvil (390 px) en claro y oscuro, y `/impeccable critique` sobre la pantalla.

## Producción (la principal)

1. `npx supabase functions deploy send-notifications` (la función nueva funciona con la base vieja; la vieja pintaría los tipos nuevos como «Antes de cocinar» sin texto).
2. `apply_migration` `auto_confirm_notices` (nombre sin fecha) → `list_migrations`.
3. Fusionar (el cliente pide las columnas nuevas de `notification_settings`).

## Hecho

- Almuerzo apuntado solo a las 16:30 → a las ~16:35 «Almuerzo apuntado solo · Lo del plan · 650 kcal. Tócalo si fue distinto.»; al tocarlo se abre «Editar» de esa persona y al guardar se vuelve a «Casa». Si ya lo había cambiado, no llega nada.
- Batido en la media mañana a las 11:00 → «Toca el batido»; si a las 12:00 sigue sin marcar, «¿Te tomaste el batido?». Al tocar se llega a la confirmación (o a su edición) con el batido contado. Movido a la merienda, los avisos van a la hora de la merienda. Marcado, el segundo no llega.
