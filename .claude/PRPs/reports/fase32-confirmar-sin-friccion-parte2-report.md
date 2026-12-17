# Informe: fase 32, parte 2 (unidades caseras y «Se acabó»)

## Resumen
Sin migración. 32E: `mealUnits.ts` (ración con ¼, nunca fracciones de la unidad de compra), textos del formulario en unidad con `= N g`.
32F: `mealByEye.ts`, `DayView.presence`, `ByEyeList` («Se acabó» → `finished`) y campo de cantidad para lo «a ojo» que aporta ≥ 40 kcal.

## Validación
| Nivel | Resultado |
|---|---|
| typecheck / lint | OK |
| Vitest | 3762 tests OK; cobertura 97,2 % líneas |
| pgTAP (`db:test`) | PASS |
| Build | OK |
| E2E `consumption`, `today`, `pending` (mobile-chrome) | OK; test nuevo de «Se acabó», editar y deshacer |
| Preview 390 px claro/oscuro | `¼ aguacate = 37,5 g`, `1 ud = 125 g`, «A ojo» con «Se acabó» |

## Delegado a Codex
`mealUnits.ts` + `mealMains.ts` y `mealByEye.ts` (+ tests): revisados con `git diff`. Cambios míos: holgura de 0,05 g en `fieldUnit` (la de ¼ en unidades daba gramos distintos de lo propuesto), `lineAmount`, `amountLimits.ts`.

## Revisión
- Al editar, `detail.lines` (gramos) se leía como unidades: yogur 250 g salía «250». Arreglado (`savedLines`) con test de regresión.
- No arreglado (nit): `finishableFoods` no excluye platos cubiertos por raciones preparadas.
- Crítica de diseño a ojo sobre capturas: sin P0/P1.

## Desviaciones
Clave `byeye:` se mantiene; `originOf` parte la clave con `slice` por los dos puntos extra. El fixture `dieta-hoy.json` lleva ahora «Espinacas frescas» (fruterería, a ojo) en el almuerzo.
