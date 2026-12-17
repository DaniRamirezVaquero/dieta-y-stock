# Informe: Stock útil, parte B (fase 35)

## Resumen
Días de «abierto» por alimento (`foods.open_days`), «Usar X g» desde la ficha del alimento (`use_food_stock`), «Está cerrado» (`close_stock`) y propuesta de «Cómo se gasta» al crear alimentos. Los avisos de abiertos solo salen para lo perecedero (con fecha límite).

## Tareas
| # | Tarea | Estado | Notas |
|---|---|---|---|
| B1 | Migración `stock_open_days` + pgTAP | Hecha | `save_food` v8, `import_diet`, `claim_due_notifications`, `use_food_stock`, `close_stock` |
| B2 | `stockDefaults.ts` + test | Hecha (Codex) | Revisado, 12 tests, sin cambios |
| B3 | Modelo y formulario de alimento | Hecha | `withStockProposal`, campo «Abierto dura (días)» |
| B4 | Usar desde la ficha y «Está cerrado» | Hecha | `spendFoodStock` (no `useFoodStock`, por la regla de hooks) |
| B5 | Avisos en «Hoy» y notificaciones | Hecha | Edge Function `send-notifications` con fecha límite |
| B6 | E2E y cierre | Hecha | `stock.spec.ts` (6 pasan) |

## Validación
typecheck OK · lint 0 errores · 3682 tests · cobertura 97,31 % · build OK · pgTAP 33 ficheros / 1032 tests OK · E2E `stock.spec` OK. Los E2E de catálogo (Gemini) y notificaciones (VAPID) fallan por entorno, no por esta parte.

## Desviaciones
- `spendFoodStock` en vez de `useFoodStock`.
- Se quitó la prop `withStockMode` (siempre visible).

## Revisión (`/code-review high`)
Dos hallazgos corregidos con test: `deadlineText` fallaba si la función se despliega antes que la migración; `QuickFoodForm` no aplicaba la propuesta en el borrador inicial.

## Producción
`apply_migration` de `stock_open_days` antes de fusionar → deploy `send-notifications` → fusionar → clasificar `open_days` de los alimentos ya guardados.
