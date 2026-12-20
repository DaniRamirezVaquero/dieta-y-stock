# Plan fase 48: comida puntual desde «Hoy» (N3)

Boceto aprobado por usuario 1 (18-12-2026): `.claude/PRPs/bocetos/fase48/comida-puntual.html` (claro y oscuro, 390 px). Léelo entero antes de tocar UI.

## Decisiones del usuario 1 (cerradas)

- Hueco **nuevo** que se coloca por su hora entre los fijos; **no sustituye** a ninguna comida. Cuenta en macros y stock.
- Punto de entrada: botón «+ Añadir comida» al final de la lista de «Hoy».
- Formulario «Nueva comida»: nombre opcional, fecha (por defecto el día que se ve), hora, interruptor «Fuera de casa», selector «Para quién» (Solo yo / usuario 1 y usuario 2, como el que ya existe), y por persona «Qué se come» con segmentado **Alimentos de casa / Escribir qué comí (IA)**. No se mezclan alimentos y texto en la misma persona (si hace falta, dos puntuales). «Fuera de casa» solo permite escribir y no gasta stock.
- Escribir qué comí = bloque `EatOutEstimate` de la fase 50 (texto, Calcular, vía manual con foto/app de Gemini, kcal y macros editables). **«A ojo» sin plan**: ligera 8 %, normal 15 %, copiosa 30 % de las kcal del objetivo diario de la persona; macros con el reparto de su objetivo; sin objetivo, sin tamaños.
- Confirmación **solo a mano** (nunca automática, no la toca el cron). Fecha pasada: se guarda ya como hecha con aviso («sale del stock ahora» con alimentos; «no sale nada del stock» con estimación). Fecha futura: queda pendiente y **solo lo de alimentos de casa entra en la lista de la compra**.
- La tarjeta de la puntual **no** ofrece «Comí otra cosa» ni «Comí fuera»: solo confirmar («He comido esto»), editar, deshacer, borrar. Borrar una confirmada devuelve al stock lo que salió.
- Vista «Casa»: cada persona con su origen (cantidades o «Estimado» + texto); línea de resumen «Sale del stock lo del usuario 1 · lo de usuario 2 es estimado».

## Restricción de coordinación

La mejora 85 toca `src/pages/today/MealToggle.tsx` y `src/lib/mealConfirmationText.ts` en otro hilo. **No tocar esos dos ficheros.** La puntual lleva su propia tarjeta (`ExtraMealCard`) que reutiliza piezas pequeñas sin modificarlas. Si hace falta cambiar una pieza compartida, añadir una prop opcional o un componente nuevo, nunca reescribirla.

## Modelo de datos (migración `extra_meals`, compatible hacia atrás)

`meal_type` es un enum fijo de 5 y `meal_confirmations` se identifica por (hogar, fecha, comida): no sirve para varias puntuales. Se crea un registro propio.

- `extra_meals`: `id`, `household_id`, `plan_date`, `meal_time` (time, hora local), `name` (≤ 80, nullable), `away` bool, `created_by`, `created_at`. `unique (household_id, id)`. RLS: select/insert/update/delete `is_household_member`. Índice `(household_id, plan_date)`.
- `extra_meal_people`: una fila por persona (`household_id`, `extra_meal_id`, `user_id`) con FK compuesta a `extra_meals`; `source` ('foods' | 'estimate'), `kcal`, `protein_g`, `carbs_g`, `fat_g` (macros guardados, null si no calculables), `estimate_text` (≤ 500), `estimate_source` ('google','gemini_app','manual','sizes'), `confirmed_at` (null = pendiente). CHECK: `away` implica `source = 'estimate'` (se valida en la RPC, que lee `extra_meals.away`); `estimate_*` solo con `source = 'estimate'`.
- `extra_meal_items`: líneas de alimentos de casa por persona (`household_id`, `extra_meal_id`, `user_id`, `food_id` con FK compuesta a `foods`, `grams` > 0).
- `stock_movements`: columna nueva `extra_meal_id uuid` (nullable, FK compuesta `(household_id, extra_meal_id)` a `extra_meals` **ON DELETE NO ACTION**; las salidas de una puntual llevan `plan_date` = su fecha y `meal` = null).
- `private.consume_food`: reemplazar (drop de la firma de 7 argumentos + create con un 8.º `extra uuid default null`) para que escriba `extra_meal_id` en sus `stock_movements`. Las llamadas existentes de 7 argumentos siguen valiendo. **Sin tocar nada más de las RPC de consumo existentes.**
- RPC (`security definer`, `search_path = ''`, cualquier miembro, `revoke … from public, anon`, `grant … to authenticated`; errores nombrados como las demás: `not_member`, `not_found`, `invalid_extra`, `already_confirmed`, `confirmation_changed`):
  - `save_extra_meal(hid, extra_id|null, on_date, at_time, name, away, people jsonb)`: crea o edita una puntual **pendiente** (no se edita una ya confirmada: primero se deshace). `people` = `[{user_id, source, items:[{food_id, grams}], estimate:{text, source, kcal, protein_g, carbs_g, fat_g}}]`. Valida que `away` solo lleve `estimate`, que no se mezclen fuentes y límites (gramos 0–20 000, kcal 0–20 000 como `meal_logs`).
  - `confirm_extra_meal(hid, extra_id, person|null)`: confirma a una persona (o a todas las pendientes si null) con `consume_food(…, extra => id)` por cada línea de alimentos, en orden de consumo estándar, apuntando `missing` si falta stock como hace `confirm_meal` (reutilizar el mismo mecanismo); fija `confirmed_at` y los macros guardados (los de alimentos los calcula el cliente y los manda en `people[]` de `save_extra_meal`; la RPC los valida en rango). Fecha futura: error `future`. Fecha pasada: permitido sin límite de días (usuario 1 lo pidió).
  - Al guardar con fecha **pasada o hoy pasada su hora no se confirma sola**: el cliente llama a `confirm_extra_meal` justo después de guardar si la fecha es pasada (una sola acción visible para la persona).
  - `undo_extra_meal(hid, extra_id, person)`: borra las salidas de esa persona y devuelve `confirmed_at` a null; `confirmation_changed` si lo que habría que devolver ya se ajustó o gastó después (misma regla que `undo_meal_confirmation`).
  - `delete_extra_meal(hid, extra_id)`: solo si nadie está confirmado, o deshace antes lo confirmado con la misma regla; borra sus filas.
- `meal_estimate` (Edge Function ya existente): se reutiliza tal cual con el texto; no se toca.
- Seed: una puntual demo de hoy (`supabase/seed.sql`) con datos demo.
- Tests pgTAP `supabase/tests/extra_meals_test.sql` (RLS por hogar, FKs compuestas, flujo guardar → confirmar → stock → deshacer, fuera de casa sin stock, errores).
- Tipos: `npm run db:types` si hay Docker; si no, editar a mano `src/types/database.ts` siguiendo el formato del fichero y decirlo.

## Capa de cliente (sin UI)

- `src/lib/extraMeals.ts` (puro + tipos `ExtraMeal`, `ExtraMealPerson`): colocar por hora entre los fijos (`DEFAULT_MEAL_TIME` y el horario del perfil), `extraMealIntake` (macros de una persona confirmada), estado (`pending`/`confirmed`/`partial`), tamaños a ojo (`sizeMacros(profile target, 'light'|'normal'|'large')` 8/15/30 %), validación del formulario, etiqueta «Puntual» y «Fuera».
- `src/lib/extraMealsApi.ts`: `fetchExtraMeals(hid, from, to)` (embed de personas e ítems), `saveExtraMeal`, `confirmExtraMeal`, `undoExtraMeal`, `deleteExtraMeal`.
- Integración en el día: las confirmadas suman a `eatenOn`/`dayIntake` (barra y macros de «Hoy»); las pendientes de hoy entran en la previsión del día (`dayProjection`) con su macro estimado (alimentos: calculado; estimación: lo escrito). Las futuras con alimentos entran en `computeNeeds` (compra) con sus gramos por persona.
- Sin tocar `MealToggle` ni `mealConfirmationText`.

## UI (según el boceto)

- `ExtraMealButton` («+ Añadir comida») al final de la lista de «Hoy» y ruta `/comida-puntual` (`?fecha=`, `?editar=<id>`, `?vista=` conservado como el resto de rutas; añadir a `routes/paths.ts`).
- `ExtraMealPage` + `ExtraMealForm` (formulario, con las 8 pantallas del boceto: vacío, buscador, con alimentos, escrito antes de calcular, resultado de la IA, para los dos, fuera de casa, calculando/sin cuota).
- `ExtraMealCard` en «Hoy» (Mi día y Casa): hora y etiqueta «Puntual»/«Fuera», pendiente (con «He comido esto»), confirmada (fila por persona con su origen), menú «⋯» (Editar / Deshacer / Borrar con confirmación en el sitio, sin modal), fecha futura «se apunta ese día» sin botón de confirmar.
- Todo en español, tokens semánticos, ≥ 44 px, `tabular-nums`, textos largos recortados a 2 líneas, etiquetas que no se parten. Comprobar a 390 px claro y oscuro por código (no se abre la app).

## Cierre

PRD: fase 48 `complete` con enlace a este plan (moverlo a `plans/completed/`); notas técnicas en `.claude/rules/consumo-y-plan.md` (y `stock-y-compra.md` si toca la compra). Comprobaciones locales rápidas: `npm run typecheck`, `npm run lint`, `npx vitest run <ficheros>`.
