# Informe de implementación: fase 22, parte A (reglas y anulación)

Plan: `.claude/PRPs/plans/completed/fuera-recurrente.plan.md`, tareas A1–A9. La fase se cierra en la PR de esta parte,
que se fusiona después de la de la parte B.

## Validación
| Nivel | Resultado |
|---|---|
| typecheck, lint, build | en verde (avisos de lint previos, ninguno nuevo) |
| unitarios y cobertura | 2650/2650, líneas 98,65 %; con la máquina cargada, tests de «crear alimento» ajenos han agotado a veces los 5 s |
| base de datos | `db:reset`, `db:test` (pgTAP) y `db:types` correctos |
| E2E | `plan.spec.ts` y `pending.spec.ts`, 6/6 |
| preview 390 px | claro y oscuro: crear, anular un día, quitar; sin errores de consola |

## Desviaciones
- El formulario va aparte, en `AwayRuleForm.tsx` (ficheros pequeños).
- El contenido de `AwayRules` se pinta al abrirla por primera vez: lo pidió `pending.spec.ts`.
- La lista tiene «Reintentar» si falla la carga.
- El texto de ayuda explica cómo comer en casa un día suelto (crítica de diseño).

## Revisión
`/code-review high`: arreglados el foco al quitar y la fila pulsable tras quitar. Sin aplicar, por decisión del plan:
«Quitar ausencias» no anula reglas y una anulación sobrevive a su regla. Crítica: `.impeccable/critique/`.

## Despliegue
`apply_migration` de `plan_away_rules` en producción **antes** de fusionar; comprobar con `list_migrations`.
