---
target: Plan › Fuera cada semana
total_score: 28
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 0
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\fuera-recurrente-a-81ff77\\src\\pages\\plan\\AwayRules.tsx"
target_fingerprint: "sha256:017c552a44d74dd11f2fc9c13d71bf921bec1288dbbc10e472af55d87e32157a"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\fuera-recurrente-a-81ff77\\src\\pages\\plan\\AwayRules.tsx"
timestamp: 2026-11-26T15-28-42Z
slug: src-pages-plan-awayrules-tsx
---
Method: ⚠️ DEGRADED: single-context (sin subagentes: solo se lanzan si el usuario los pide)

# Crítica · «Plan › Fuera cada semana» (390 px, claro y oscuro)

| # | Heurística | Nota | Observación |
|---|---|---|---|
| 1 | Estado del sistema | 3 | Carga, guardado y borrado se anuncian |
| 2 | Lenguaje del mundo real | 4 | «Quién», «Comida», «Días», resumen en frase |
| 3 | Control y libertad | 2 | «Quitar» actúa al momento, sin deshacer |
| 4 | Consistencia | 3 | Calca «Fuera varios días» |
| 5 | Prevención de errores | 3 | Fechas con mínimo y valores por defecto |
| 6 | Reconocer, no recordar | 3 | Reglas visibles junto al formulario |
| 7 | Eficiencia | 2 | Sin atajo «de lunes a viernes» |
| 8 | Minimalismo | 3 | Tarjeta larga, sin ruido |
| 9 | Recuperación de errores | 3 | Mensaje claro y foco en el campo |
| 10 | Ayuda | 2 | No explicaba cómo saltarse un día |
| **Total** | | **28/40** | **Bien** |

Especificidad: color y nombre por persona, voz de la casa y los mismos recipientes que el resto de «Plan». Detector: 0 hallazgos. Capa visual en el navegador no inyectada.

## Prioritarios (arreglados en la misma sesión)
- [P2] No se decía cómo comer en casa un día suelto → añadido al texto de ayuda.
- [P2] Al guardar, el foco se perdía → pasa al aviso.

## Menores (sin tocar)
- «Quitar» sin deshacer; su aviso no dice cuál de varias reglas.
- El resumen ocupa dos líneas; «desde…» sobra en reglas ya en marcha.
- Domingo queda solo en la rejilla de dos columnas.
- La casilla de la comida no indica que viene de una regla (descartado en el plan).
