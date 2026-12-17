---
target: Elige tus opciones, semanas plegables
total_score: 31
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 0
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\configurar-dieta-d-79e347\\src\\pages\\diets\\choices\\MainMealChoices.tsx"
target_fingerprint: "sha256:188e700f8ba1d58c0294e3309ffa2cdeb90d153736ec733ea8d4250a4badcae5"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\configurar-dieta-d-79e347\\src\\pages\\diets\\choices\\MainMealChoices.tsx"
timestamp: 2026-11-27T17-26-59Z
slug: src-pages-diets-choices-mainmealchoices-tsx
---
⚠️ DEGRADED: single-context (esta sesión no lanza subagentes sin que se pidan expresamente)

# Critique: «Elige tus opciones», semanas plegables (fase 21, parte D)

| # | Heurística | Nota | Observación |
|---|---|---|---|
| 1 | Estado del sistema | 3 | «N sin elegir» por semana; no baja hasta guardar |
| 2 | Lenguaje real | 4 | «Una por comida», «Semana 1», día y comida |
| 3 | Control y libertad | 3 | Plegar y desplegar libre; aviso al salir con cambios |
| 4 | Consistencia | 3 | Mismo plegable que en «Compra»; el título de semana competía con el de la sección (corregido) |
| 5 | Prevención de errores | 4 | Radios: nunca queda una comida vacía |
| 6 | Reconocer antes que recordar | 3 | La cabecera dice lo pendiente sin abrir |
| 7 | Eficiencia | 2 | 14 decisiones por semana, sin «igual que la semana 1» |
| 8 | Minimalismo | 3 | Plegado, 4 semanas caben en una pantalla |
| 9 | Recuperación de errores | 3 | Un error abre su semana y lleva el foco |
| 10 | Ayuda | 3 | Una línea explica la consecuencia |
| **Total** | | **31/40** | Bueno |

Especificidad: usa los recipientes, radios y el plegable propios del producto. Detector: 0 hallazgos.
Navegador a 390 px en claro y oscuro: cabeceras de 44 px, sin desbordes, foco visible sin recortes.

## Prioridades
- [P2] «Semana 1» pesaba igual que «Almuerzos y cenas con alternativa»: pasa a Body 650. Corregido.
- [P2] «14 sin elegir» convive con radios ya marcados (la primera, por defecto) y no baja al elegir hasta guardar. Es lo que pide el plan; queda abierto.

## Menores
- Una semana abierta es larga (14 comidas); para plegarla hay que volver a su cabecera.
