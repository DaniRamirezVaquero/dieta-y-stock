# Informe: fase 32, parte 1 (editar lo confirmado, «otra cosa» directo, ✕, Cambiar/Añadir)

## Resumen
Migración `meal_edit` (`confirm_meal_core`, `undo_person`, `replace_meal_confirmation`, `meal_logs.detail` y `finished`, deshacer restaura «hay»),
y en el cliente: edición de una comida confirmada (`?editar=1`), «Comí otra cosa» desde la tarjeta (`?como=otra`), ✕ por elemento,
«Cambiar» y «+ Añadir» al confirmar. Partes 2 y 3 de la fase siguen pendientes (la fase queda `in-progress`, el plan no se archiva).

## Validación
| Nivel | Resultado |
|---|---|
| typecheck / lint | OK |
| Vitest | 3735 tests OK; cobertura 97,2 % líneas 98,7 % |
| pgTAP (`db:test`) | PASS (nuevo `meal_edit.test.sql`, 35 pruebas) |
| Build | OK |
| E2E `consumption.spec.ts` (mobile-chrome) | 3/3, con un test nuevo de edición y «otra cosa» |
| Preview 390 px claro/oscuro | editar, ✕, Cambiar, Añadir y «otra cosa» comprobados |

## Delegado a Codex
`mealDetail.ts` y `mealSwap.ts` (+ tests): revisados con `git diff`; sin cambios de fondo.

## Revisión
- `MainsEditor` leía `fields[0]` con la lista vacía (merienda): lo destapó el E2E; arreglado con test de regresión.
- «Cambiar» ofrecía el mismo alimento: `swapOptions(day, kind, except)`, con test.
- Crítica de diseño: el nombre de la fila «Cambiado por…» se partía a 390 px; la nota pasa a su propia línea.

## Despliegue
`apply_migration` de `meal_edit` (nombre sin fecha) **antes** de fusionar. Sin Edge Functions.
