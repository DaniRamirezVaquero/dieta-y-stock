# Plan: fase 39b «Falta: recordatorios»

- **PRD**: fila 39b y Decisions Log «Recordatorios de lo que falta (39b, 10-12-2026)». Se apoya en la 39 (PR 142, `20261214120000_missing_tomorrow.sql`, ya en producción).
- **Nivel**: N2. Sin pantalla nueva: un campo más en la tarjeta «Falta para mañana».
- **Rama**: `feat/fase39b-recordatorios` (desde `origin/master` bdee966, con este plan).
- **Reglas**: `.claude/rules/notificaciones.md` (apartado «Falta para mañana»).

## Qué pide usuario 1 (10-12-2026)

Si tras el aviso de la víspera sigue faltando algo **para el almuerzo o la cena**:
1. **Recordatorio de la mañana** del mismo día, a `missing_morning_time` (10:00 por defecto, ajustable): «Falta para hoy» — «Para hoy: falta pechuga (hay 300 g de 500 g)».
2. **1 h antes** (fija) de ese almuerzo o esa cena, a la hora de la comida de esa persona (`meal_times` o `private.default_meal_time`, como el bloque `cooking`): «Almuerzo en 1 h» — «Falta pechuga (hay 300 g de 500 g)».
- Los dos nuevos solo miran `lunch` y `dinner`. La víspera sigue como está (todas las comidas).
- Un solo interruptor: `missing_enabled` enciende o apaga los tres.
- Mismo criterio de «falta» que la 39 (90 % al gramo, sin envases en `by_pack`, «no hay» en `presence`, básicos nunca).

## Diseño

### Claves del log

El aviso de la víspera ya usa `(user_id, 'missing', meal_date = día de la comida, meal null)`, la misma fecha que tendría el de la mañana. Por eso van **dos valores nuevos** del enum:
- `missing_today`: mañana, `meal null`, `meal_date = hoy` → índice `notification_log_thaw_key`.
- `missing_meal`: 1 h antes, `meal` = `lunch`/`dinner`, `meal_date = hoy` → índice `notification_log_meal_key`.

### Necesidad (hoy)

- Comidas de hoy **aún sin apuntar por esa persona** (sin fila en `meal_logs` con `user_id = p.user_id`) donde la persona está en `diner_ids`. Para sumar gramos (stock compartido) se cuentan además las comidas de hoy de la casa con algún comensal sin apuntar, igual que la 39 (reutilizar la misma subconsulta).
- **Mañana (`missing_today`)**: necesidad = gramos de todas las comidas de hoy sin apuntar (casa); se avisa solo de alimentos que salen en el `lunch` o `dinner` de hoy que la persona aún no ha apuntado. `meal` del item = la primera de esas dos donde aparece.
- **1 h antes (`missing_meal`)**: por cada `lunch`/`dinner` de hoy donde la persona come y no la ha apuntado: `send_at = (local_today + meal_at - interval '60 minutes') at time zone p.tz` con la ventana de 30 min. Necesidad = gramos de esa comida + los de las comidas anteriores de hoy (orden del enum) aún sin apuntar (casa). Se avisa solo de los alimentos de esa comida.

Conviene sacar el cálculo de «qué falta» a una función privada para no triplicar SQL:

```sql
-- items de lo que falta: foods = alimentos de los que se avisa (con la comida a mostrar), need = gramos por alimento.
create or replace function private.missing_items(hid uuid, foods jsonb /*[{fid, meal}]*/, need jsonb /*{fid: grams}*/)
returns jsonb language sql stable security definer set search_path = '' as $$ ... $$;
```

(o bien un helper que reciba `hid`, la lista de comidas `(date, meal)` que se avisan y la lista de comidas que suman; la sesión elige la forma más simple mientras el bloque de la víspera devuelva exactamente lo mismo que hoy: los pgTAP de `missing_tomorrow.test.sql` siguen verdes sin tocarlos). La función es `security definer` y no se concede a nadie (`revoke all ... from public, anon, authenticated`).

### T1. Migración `supabase/migrations/20261214130000_missing_reminders.sql`

```sql
alter type public.notification_kind add value if not exists 'missing_today';
alter type public.notification_kind add value if not exists 'missing_meal';
alter table public.notification_settings add column missing_morning_time time not null default '10:00';
grant update (missing_morning_time) on public.notification_settings to authenticated;
```
- `save_notification_settings`: `create or replace` copiando la de `missing_tomorrow` + `missing_morning_time` con el mismo patrón (insert: `coalesce(..., time '10:00')`; update: `coalesce(..., ns.missing_morning_time)`).
- `claim_due_notifications`: `create or replace` íntegra desde `20261214120000_missing_tomorrow.sql` (comentario de procedencia en la cabecera), `coalesce(s.missing_morning_time, time '10:00')` en el bucle de personas y los dos bloques nuevos dentro de `if p.missing_enabled`. Los valores nuevos del enum solo dentro de cuerpos plpgsql.

### T2. Tipos

`src/types/database.ts`: `notification_kind` con los dos valores (dos sitios) y `missing_morning_time` en `notification_settings`.

### T3. Cliente

- `src/lib/notifications.ts`: `missingMorningTime: string` (defecto `'10:00'`), validación con `TIME_PATTERN` (campo `'missingMorningTime'`), fetch (`shortTime`) y save (`missing_morning_time`).
- `PreferencesForm.tsx`, tarjeta «Falta para mañana»: segundo campo de hora **«Hora del recordatorio»** bajo «Hora del aviso», `tabular-nums`, `disabled={!missingEnabled}`, guarda en `onBlur`, error propio. Ayuda bajo la casilla: «Lo que no hay o no llega para mañana. Si sigue faltando, te lo recuerdo por la mañana y 1 h antes del almuerzo y la cena.» (una sola línea de ayuda por casilla; el test «una sola línea de ayuda bajo cada casilla» debe seguir verde). Ampliar `sameSettings` y `build`.
- Tests: `notifications.test.ts`, `NotificationsPage.test.tsx` (el campo nuevo guarda en blur, hora inválida no guarda, desactivado con la casilla apagada).

### T4. `supabase/functions/_shared/notifications.ts` (delegable a Codex)

- `DueNotification['kind']` añade `'missing_today' | 'missing_meal'`; `ttlFor`: `missing_today` = `THAW_TTL_S` (4 h), `missing_meal` = 60 min (constante nueva `MISSING_MEAL_TTL_S = 60 * 60`).
- `buildPayload`, ramas antes de la de cooking (reutilizando las partes de `missingBody`):
  - `missing_today`: `{ title: 'Falta para hoy', body: truncate('Para hoy: ' + partes.join(' · ')), url: '/compra', tag: 'missing-today-<meal_date>' }`.
  - `missing_meal`: `{ title: upperFirst('<MEAL_SHORT[meal]> en 1 h'), body: truncate(upperFirst(partes.join(' · '))), url: '/compra', tag: 'missing-meal-<meal_date>-<meal>' }` → «Almuerzo en 1 h» / «Falta pechuga (hay 300 g de 500 g)». Comprobar cómo dice `MEAL_SHORT` almuerzo y cena.
- Tests: los dos textos exactos, truncado, tags, `ttlFor`.

### T5. pgTAP `supabase/tests/missing_reminders.test.sql`

Patrón de `missing_tomorrow.test.sql` (día 2026-11-17, Europe/Madrid):
1. Pechuga al gramo 300 g, 500 g en el almuerzo de hoy → a las 10:00 un `missing_today`; a las 09:55 nada; segunda llamada a las 10:10 nada.
2. Solo falta algo del desayuno o la merienda de hoy → ni `missing_today` ni `missing_meal`.
3. Almuerzo a las 14:30 (por defecto) → `missing_meal` a las 13:30 con `meal = 'lunch'`; con `meal_times` a las 14:00 → a las 13:00; nada a las 13:25.
4. Si la persona ya apuntó el almuerzo (`meal_logs`) → ni mañana (si es lo único) ni 1 h antes.
5. Ya hay bastante (≥ 90 %) → nada.
6. `missing_enabled = false` → ninguno de los tres; `missing_morning_time = '08:30'` → a las 08:30 y no a las 10:00.
7. Persona que no come en esa comida (`diner_ids`) → nada para ella.
8. La víspera de la 39 sigue igual (los tests de `missing_tomorrow.test.sql` pasan sin cambios).
9. `save_notification_settings` guarda y lee `missing_morning_time`; sin la clave conserva lo guardado.

Revisar que los demás pgTAP de notificaciones siguen verdes: si alguno cuenta el total de avisos a una hora que ahora coincide con un recordatorio (10:00, 1 h antes de una comida), filtrar por `kind`.

### T6. Cierre de la fase

PRD: fila 39b `complete` con el plan movido a `plans/completed/`. `.claude/rules/notificaciones.md`: ampliar el apartado de la 39 (tipos `missing_today`/`missing_meal`, horas, solo almuerzo y cena, un interruptor, despliegue).

## Reparto

| Tarea | Quién | Ficheros | Hecho |
|---|---|---|---|
| T4 textos | Codex (`codex exec --sandbox workspace-write --skip-git-repo-check`) | `supabase/functions/_shared/notifications.ts` y su `.test.ts` | tests de T4 verdes |
| T1, T2, T5 | Sonnet | migración nueva, `src/types/database.ts`, `supabase/tests/*` | `db:test` verde |
| T3, T6, revisión de lo de Codex | Sonnet | `src/lib/notifications*`, `src/pages/notifications/*`, `src/pages/NotificationsPage.test.tsx`, PRD, regla, plan | tests verdes |

## Validación

`typecheck`, `lint`, `test`, `test:coverage`, `db:reset` + `db:test`, `build`, E2E `e2e/notifications.spec.ts --workers=1`. Comprobar la tarjeta en la preview a 390 px, en claro y en oscuro, con `read_page`.

## Producción (la principal)

`npx supabase functions deploy send-notifications` → `apply_migration` `missing_reminders` → `list_migrations` → fusionar.

## Hecho

Con 300 g de pechuga y 500 g para el almuerzo de hoy, sin apuntar: 19:00 de ayer «Falta para mañana» (sin cambios), 10:00 «Para hoy: falta pechuga (hay 300 g de 500 g)», 13:30 «Almuerzo en 1 h · Falta pechuga (hay 300 g de 500 g)». Si a las 13:30 ya hay 500 g o el almuerzo está apuntado, no llega nada. Lo que falta solo para el desayuno o la merienda no se recuerda el mismo día.
