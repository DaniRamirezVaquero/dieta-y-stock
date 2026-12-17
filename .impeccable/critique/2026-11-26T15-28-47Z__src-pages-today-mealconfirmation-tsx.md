---
target: comida auto-resuelta de Hoy
total_score: 23
max_score: 32
na_heuristics: 9,10
p0_count: 0
p1_count: 1
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\fuera-recurrente-b-39db39\\src\\pages\\today\\MealConfirmation.tsx"
target_fingerprint: "sha256:77f5667da9aaf823f315315e8a00c092bb053822d40de6b55c7a8ba4cc2081bb"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\fuera-recurrente-b-39db39\\src\\pages\\today\\MealConfirmation.tsx"
timestamp: 2026-11-26T15-28-47Z
slug: src-pages-today-mealconfirmation-tsx
---
⚠️ DEGRADED: single-context (subagentes no pedidos por el usuario; las dos evaluaciones se hicieron en la misma sesión)

# Crítica: comida auto-resuelta de «Hoy»

## Design Health Score
| # | Heurística | Nota | Observación |
|---|---|---|---|
| 1 | Estado del sistema | 3 | Plegada se ve igual que una confirmada a mano |
| 2 | Lenguaje real | 4 | «estaba planificado» se entiende sin explicación |
| 3 | Control y libertad | 3 | «Cambiar» hasta 7 días; después, solo desde «Plan» |
| 4 | Consistencia | 3 | Mismo bloque que la confirmada |
| 5 | Prevención de errores | 2 | «La comimos» tras «Cambiar» no gasta los principales (anterior a la fase) |
| 6 | Reconocer frente a recordar | 3 | Corregir una de hace más de 7 días hay que saberlo |
| 7 | Eficiencia | 3 | Se resuelve sin tocar nada |
| 8 | Minimalismo | 2 | La tarjeta sigue con ingredientes, raciones preparadas y ficha |
| 9 | Recuperación de errores | n/a | Sin errores propios en este estado |
| 10 | Ayuda | n/a | No procede |
| **Total** | | **23/32** | Bueno |

Detector: 0 hallazgos en `MealConfirmation.tsx`.

## Problemas
- [P1, anterior a la fase] «La comimos» sobre una comida «Fuera» no saca los principales del stock.
- [P3, corregido] El bloque dejaba un hueco grande alrededor de «Cambiar» (94 px → 76 px, enlace de 44 px).
- [P3, corregido] «Cambiar» sin contexto para lector de pantalla: ahora «Cambiar cómo fue: almuerzo».
- [P3] «Come fuera» dos veces y además «Fuera de casa · estaba planificado»; ingredientes y «Ver ficha» sobran si nadie come en casa (la tarjeta ya era así).
