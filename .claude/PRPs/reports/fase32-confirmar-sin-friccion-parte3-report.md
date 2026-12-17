# Informe: fase 32, parte 3 (la comida se apunta sola)

## Resumen
Migración `meal_auto_confirm`: `meal_logs.auto_confirmed`, `private.auto_confirm_config.since`, `meal_defaults` + `sync_meal_defaults`, `private.meal_due_at`, `private.auto_confirm_meals(at_time)` y el cron `auto-confirm-meals` (cada 15 min). Cliente: `mealDefaults.ts`, `mealDefaultsSync.ts` (segundo `MealNeedsSync`), `autoConfirmed` y «Apuntada sola · Cambiar».

## Validación
| Nivel | Resultado |
|---|---|
| typecheck / lint | OK (solo avisos previos) |
| Vitest | 3774 tests OK; cobertura 97,2 % líneas |
| pgTAP (`db:test`) | PASS (nuevo: `meal_auto_confirm.test.sql`, 36 pruebas) |
| `db:types` / build | OK |
| E2E | No se tocó ningún spec |
| Preview 390 px claro/oscuro | `db:reset`, foto subida al abrir, `auto_confirm_meals()` apuntó 6 registros; «Apuntada sola · Cambiar» y «Pendientes» sin lo de hoy; olla solo en una persona |

## Delegado a Codex
`mealDefaults.ts` + test (6 casos): revisado con `git diff`; sin cambios míos. Todo lo demás (migración, pgTAP, sync, UI) lo hice yo.

## Revisión (`/code-review high`)
Sin bugs bloqueantes. Un bug propio cazado antes por test: el resumen decía «Confirmada» si solo una de dos era apuntada sola; arreglado con test. El «límite conocido» (deshacer una comida vencida se volvía a apuntar sola) se arregló después con `private.auto_confirm_skips` (marca escrita por `undo_meal_confirmation`, respetada por el cron; pgTAP de regresión). Nits: foto obsoleta tras editar una apuntada sola hasta resincronizar; dos cargas de día por sincronización.

## Desviaciones
`since` lo fija la propia migración (`now()` en Madrid): en producción hay que aplicarla el mismo día de fusionar. El texto por persona es «comió esto (apuntada sola)».
