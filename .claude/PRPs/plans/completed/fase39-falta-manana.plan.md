# Plan: fase 39 «Falta para mañana»

- **PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`, «Phase 39» (línea ~648) y Decisions Log «Aviso de lo que falta para mañana (39, 03-12-2026)».
- **Nivel**: N2 (migración + nueva versión de `claim_due_notifications`, sin pantalla nueva: una tarjeta más en el formulario de preferencias, siguiendo el patrón de las dos que hay).
- **Rama**: `feat/fase39-falta-manana` (desde `origin/master` 5ca1f11).
- **Reglas a leer antes**: `.claude/rules/notificaciones.md`, `.claude/rules/stock-y-compra.md`.

## Objetivo

A las 19:00 (ajustable por persona) de la víspera llega un push si para las comidas de mañana que esa persona come en casa falta algo: «Para mañana: no hay huevos · falta pechuga (hay 300 g de 500 g)». Si no falta nada, no llega nada.

## Decisiones de diseño (tomadas por la principal)

1. **Presence entra en `meal_needs.food_ids`**: se quita el filtro `stockMode !== 'presence'` de `mealFoodIds`. Es inocuo para los avisos existentes: el bloque `thaw` exige `s.frz > 0` y el `cooking` solo mira envases abiertos de `stock_levels`, y un `presence` no tiene ninguno. Actualizar la nota de la fase 24 en `stock-y-compra.md` que decía lo contrario.
2. **Sin fila en `food_presence` = no falta** (no consta). Solo `in_stock = false` cuenta como «no hay».
3. **Qué se suma**: por alimento, gramos de todas las comidas de **mañana** donde la persona está en `diner_ids` + gramos de las comidas de **hoy** que todavía no se han comido (existe al menos un comensal de `diner_ids` sin fila en `meal_logs (household_id, plan_date, meal, user_id)`), sin filtrar por persona en las de hoy (gastan el mismo stock de la casa). **Solo se avisa de alimentos que aparecen en alguna comida de mañana de esa persona**; lo de hoy solo suma a la necesidad.
4. **Cuándo falta**, según `foods.stock_mode`:
   - `weighed`: `stock_total < 0.9 * necesidad` (stock total = `sum(quantity)` de `stock_levels` en cualquier ubicación). Si el alimento no tiene clave en `food_grams` (sin gramos), solo falta si el stock total es 0.
   - `by_pack`: falta si no hay ninguna fila en `stock_levels` para ese alimento.
   - `presence`: falta si `food_presence.in_stock = false`.
   - Básicos (`is_pantry_staple`) nunca (ya no llegan a `food_ids`, pero filtrar también en SQL por seguridad).
5. **Limitación aceptada**: `food_ids` es la unión de los alimentos de todos los comensales de la comida (no por persona). Se avisa a cada comensal con lo de la comida entera. Se anota en la regla.
6. **Un aviso al día por persona**: `notification_log` con `(user_id, 'missing', meal_date = mañana, meal null)` → índice `notification_log_thaw_key` existente.
7. **Lo que se compró y no se metió en el stock** sale como que falta (fuera de alcance, sirve de recordatorio).

## Tareas

### T1. Migración `supabase/migrations/20261214120000_missing_tomorrow.sql`

Cabecera con comentario de procedencia (copia de la versión de `claim_due_notifications` de `20261212120000_thaw_stock_part.sql`, líneas 300-446).

```sql
alter type public.notification_kind add value if not exists 'missing';

alter table public.notification_settings
  add column missing_enabled boolean not null default true,
  add column missing_time time not null default '19:00';

grant update (missing_enabled, missing_time) on public.notification_settings to authenticated;
```

- `save_notification_settings(hid uuid, settings jsonb)`: `create or replace` copiando íntegra la vigente y añadiendo las dos columnas con `coalesce((settings->>'missing_enabled')::boolean, true)` y `coalesce((settings->>'missing_time')::time, time '19:00')` (clientes viejos sin las claves siguen funcionando). Mismas excepciones capturadas → `invalid_settings`.
- `claim_due_notifications(at_time timestamptz default now())`: `create or replace` íntegra + en el bucle de personas `coalesce(s.missing_enabled, true) as missing_enabled, coalesce(s.missing_time, time '19:00') as missing_time`, y un tercer bloque tras `thaw` (mismo patrón de ventana):

```sql
if p.missing_enabled then
  foreach target in array array[local_today + 1, local_today] loop
    send_at := ((target - 1) + p.missing_time) at time zone p.tz;
    continue when not (send_at <= at_time and at_time < send_at + send_window);
    -- target = mañana respecto a la víspera; "hoy" de la víspera = target - 1
    with need as (
      select fid, sum(coalesce((n.food_grams->>fid::text)::numeric, 0)) as grams
      from public.meal_needs n cross join lateral unnest(n.food_ids) as fid
      where n.household_id = p.household_id
        and (
          (n.need_date = target and p.user_id = any (n.diner_ids))
          or (n.need_date = target - 1 and exists (
                select 1 from unnest(n.diner_ids) d
                where not exists (select 1 from public.meal_logs ml
                  where ml.household_id = n.household_id and ml.plan_date = n.need_date
                    and ml.meal = n.meal and ml.user_id = d)))
        )
      group by fid
    ), tomorrow as (
      select fid, min(n.meal) as first_meal   -- comida de mañana donde aparece primero (meal_type ordenado)
      from public.meal_needs n cross join lateral unnest(n.food_ids) as fid
      where n.household_id = p.household_id and n.need_date = target and p.user_id = any (n.diner_ids)
      group by fid
    )
    select coalesce(jsonb_agg(x.item order by x.meal_order, x.name), '[]') into items from (
      select f.name, t.first_meal as meal_order,
        jsonb_build_object('type', 'missing', 'name', f.name, 'meal', t.first_meal::text,
          'mode', f.stock_mode::text, 'have_grams', s.total,
          'need_grams', nullif(need.grams, 0)) as item,
        f.stock_mode, s.total, s.rows, need.grams, pr.in_stock
      from tomorrow t join need using (fid)
      join public.foods f on f.household_id = p.household_id and f.id = t.fid
      cross join lateral (select coalesce(sum(l.quantity), 0) as total, count(*) as rows
        from public.stock_levels l where l.household_id = p.household_id and l.food_id = t.fid) s
      left join public.food_presence pr on pr.household_id = p.household_id and pr.food_id = t.fid
      where not f.is_pantry_staple
    ) x
    where case x.stock_mode
      when 'presence' then x.in_stock is false
      when 'by_pack' then x.rows = 0
      else (case when x.grams > 0 then x.total < 0.9 * x.grams else x.total = 0 end)
    end;
    continue when jsonb_array_length(items) = 0;
    insert into public.notification_log (household_id, user_id, kind, meal_date, meal)
      values (p.household_id, p.user_id, 'missing', target, null)
      on conflict (user_id, kind, meal_date) where meal is null do nothing returning id into new_log;
    continue when new_log is null;
    result := result || jsonb_build_object('log_id', new_log, 'user_id', p.user_id, 'kind', 'missing',
      'meal_date', target, 'meal', null, 'today', local_today, 'items', items,
      'subscriptions', private.push_targets(p.household_id, p.user_id));
    new_log := null;
  end loop;
end if;
```

(El SQL es orientativo: comprobar que `min()` sobre `meal_type` funciona —si no, usar el orden del enum con `array_position(enum_range(null::public.meal_type), meal)`—, que `food_presence` no tenga RLS que lo oculte en `security definer`, y redondear `have_grams`/`need_grams` a entero.) El valor `'missing'` solo se usa dentro de cuerpos plpgsql, así que la migración vale en una transacción; **no** insertar filas con `'missing'` en la propia migración.

### T2. Tipos

`src/types/database.ts`: `notification_kind` añade `"missing"` (los dos sitios, ~1250 y ~1370) y `notification_settings` gana `missing_enabled`/`missing_time` (Row/Insert/Update). Mejor `npm run db:types` tras `db:reset`; si no, a mano.

### T3. `src/lib/mealNeeds.ts`

Quitar el filtro de `presence` en `mealFoodIds` (`return ids`). Test en `mealNeeds.test.ts`: un alimento `presence` de la opción aparece en `foodIds`; un básico sigue fuera; `withFoodGrams` le pone gramos si `computeNeeds` los da. Ajustar el test que comprobaba la exclusión.

### T4. `src/lib/notifications.ts` + `PreferencesForm.tsx`

- `NotificationSettings` gana `missingEnabled: boolean; missingTime: string`; defectos `true`, `'19:00'`. `validateNotificationSettings` valida `missingTime` con `TIME_PATTERN` (error de campo `'missingTime'`). `fetchNotificationSettings` selecciona las columnas nuevas (`shortTime`). `saveNotificationSettings` manda `missing_enabled`, `missing_time`.
- `PreferencesForm.tsx`: tercera `<Card>` **antes** de «Descongelar» (es la que se ajusta pronto en la tarde):
  - `CardTitle`: «Falta para mañana»
  - `CheckboxRow` «Avisarme si falta algo»
  - ayuda: «Lo que no hay o no llega para las comidas de mañana.»
  - `Field` hora con etiqueta «Hora del aviso» (no «Hora», para no romper `getByLabelText('Hora')`), `tabular-nums`, `disabled={!missingEnabled}`, guarda en `onBlur`, error propio.
  - Ampliar `sameSettings` y `build`.
- Tests: `notifications.test.ts` (mapeo, defectos, validación, cuerpo de la RPC) y `NotificationsPage.test.tsx` (la casilla nueva guarda `{ ...DEFAULT_NOTIFICATION_SETTINGS, missingEnabled: false }`, la hora inválida no guarda, una línea de ayuda por casilla).

### T5. `supabase/functions/_shared/notifications.ts` (delegable a Codex)

- `NotificationItem` gana `{ type: 'missing'; name: string; meal: MealKey; mode: 'weighed' | 'by_pack' | 'presence'; have_grams: number; need_grams: number | null }`; `DueNotification['kind']` añade `'missing'`; `ttlFor('missing')` = `THAW_TTL_S`.
- `buildPayload`: rama `missing` **antes** de la de cooking:
  - `title: 'Falta para mañana'`, `url: '/compra'`, `tag: \`missing-${meal_date}\``.
  - `body: truncate(\`Para mañana: ${parts.join(' · ')}\`)` con partes en el orden recibido: sin stock (presence «no hay», by_pack sin envases, weighed con `have_grams = 0`) → `no hay ${lowerFirst(name)}`; weighed con algo → `falta ${lowerFirst(name)} (hay ${have} g de ${need} g)` (enteros, `tabular` no aplica).
- Tests en `notifications.test.ts` del mismo directorio: «no hay huevos · falta pechuga (hay 300 g de 500 g)» exacto, truncado a 180, `ttlFor('missing')`, tag y url.

### T6. pgTAP `supabase/tests/missing_tomorrow.test.sql`

Patrón de `thaw_stock_part.test.sql` (`pg_temp.login`, `as_service`, `claim(local_ts)`, `entry`, `names`; borrar `meal_needs` y `notification_log` al empezar; suscripción push de prueba). Casos (fecha víspera 2026-11-16, comidas del 17):
1. Pechuga `weighed` 300 g en stock, 500 g en `food_grams` de mañana; huevos `by_pack` sin envases → a las 19:00 un aviso `missing` con items huevos y pechuga, `have_grams 300`, `need_grams 500`; a las 18:55 nada; segunda llamada a las 19:10 → nada (idempotencia).
2. 460 g de 500 → no falta (≥ 90 %).
3. Comida de hoy sin `meal_logs` que pide 200 g + mañana 300 g con 400 g en stock → falta; con la de hoy registrada en `meal_logs` → no falta.
4. `presence` con `in_stock = false` → falta; sin fila → no falta.
5. Persona que no está en `diner_ids` de mañana → no recibe aviso; `missing_enabled = false` → nada; `missing_time = '20:30'` → llega a las 20:30 y no a las 19:00.
6. Básico (`is_pantry_staple`) sin stock → no aparece.
7. Aislamiento: datos de otra casa no se mezclan.
8. `save_notification_settings` guarda y lee `missing_enabled`/`missing_time`; sin las claves usa los defectos; hora inválida → `invalid_settings`.

Revisar que `notifications_rls.test.sql`, `thaw_stock_part.test.sql` y `stock_open_days.test.sql` siguen verdes (las personas de esos tests tienen el aviso nuevo activo por defecto: si alguno cuenta `jsonb_array_length` del resultado y ahora aparece un `missing`, desactivarlo en su preparación con `missing_enabled = false` o filtrar por `kind`).

### T7. Cierre de la fase (mismo cambio)

- PRD: fila 39 → `complete` con enlace a `plans/completed/fase39-falta-manana.plan.md` (mover este fichero); Decisions Log: fila con las decisiones 2–5 de arriba (10-12-2026).
- `.claude/rules/notificaciones.md`: tipo `missing` (horario, qué suma, criterios por `stock_mode`, limitación de la unión por comida). `.claude/rules/stock-y-compra.md`: la nota de la fase 24 sobre `mealFoodIds` pasa a «desde la 39 los `presence` sí entran; los avisos de descongelar y cocinar los ignoran porque no tienen envases».

## Reparto

| Tarea | Quién | Ficheros que puede escribir | Hecho |
|---|---|---|---|
| T5 rama `missing` del texto | Codex (`codex exec --sandbox workspace-write --skip-git-repo-check`) | `supabase/functions/_shared/notifications.ts`, `supabase/functions/_shared/notifications.test.ts` | Tests de T5 verdes, el resto del fichero de tests sigue verde |
| T1, T2, T6 (SQL, tipos, pgTAP) | Sonnet | migración nueva, `src/types/database.ts`, `supabase/tests/*` | `npm run db:test` verde |
| T3, T4 (cliente y formulario) | Sonnet | `src/lib/mealNeeds*`, `src/lib/notifications*`, `src/pages/notifications/*`, `src/pages/NotificationsPage.test.tsx` | tests verdes |
| T7, integración, revisión de lo de Codex | Sonnet | PRD, reglas, plan | diff revisado |

Si Codex falla o no tiene cuota, T5 la hace Sonnet y se anota.

## Validación

`npm run typecheck`, `npm run lint`, `npm test`, `npm run test:coverage` (≥ 80 %), `npm run db:reset` + `npm run db:test`, `npm run build`, E2E solo `e2e/notifications.spec.ts`. Comprobar la tarjeta nueva en la preview (390 px, claro y oscuro) con `read_page`.

## Producción (lo hace la principal)

`apply_migration` con nombre `missing_tomorrow` → `list_migrations` → `npx supabase functions deploy send-notifications` → fusionar.

## Criterio de hecho

Con 300 g de pechuga y 500 g planificados para mañana y los huevos a cero, a las 19:00 `claim_due_notifications` devuelve un `missing` y el payload es «Para mañana: no hay huevos · falta pechuga (hay 300 g de 500 g)»; con todo en casa no devuelve nada; la tarjeta «Falta para mañana» guarda y recupera activar y hora.
