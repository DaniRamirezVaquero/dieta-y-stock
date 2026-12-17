---
target: culillos en confirmar y Hoy
total_score: 30
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 0
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\fase24c-culillos-537cd6\\src\\pages\\today\\ConfirmMealForm.tsx"
target_fingerprint: "sha256:6ff1fd4c7f367ddf8f63e405fb8fef222950c7a5ee38b294f913d5a99ceb1145"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\fase24c-culillos-537cd6\\src\\pages\\today\\ConfirmMealForm.tsx"
timestamp: 2026-11-28T10-45-33Z
slug: src-pages-today-confirmmealform-tsx
---
⚠️ DEGRADED: single-context (la sesión no permite lanzar subagentes sin petición expresa)

# Crítica: culillos («Usar todo» al confirmar y «¿Se acabó?» en Hoy)

| # | Heurística | Nota | Punto principal |
|---|---|---|---|
| 1 | Visibilidad del estado | 3 | El aviso «envase dado por acabado» se queda flotando |
| 2 | Lenguaje real | 4 | «quedarían 60 g», «se acaba el envase» |
| 3 | Control y libertad | 2 | «¿Se acabó?» no se puede deshacer (decidido en el plan) |
| 4 | Consistencia | 3 | Mismo botón y aviso que en Stock; 13,5 px fuera de la escala (ya estaba) |
| 5 | Prevención de errores | 2 | Un toque gasta el resto; la cifra va delante |
| 6 | Reconocer antes que recordar | 3 | El culillo se ve en su línea |
| 7 | Eficiencia | 4 | Un toque en ambos casos |
| 8 | Minimalismo | 3 | Con muchas líneas, varios botones grandes |
| 9 | Recuperación de errores | 3 | El fallo sale en el propio aviso |
| 10 | Ayuda | 3 | La información de cada línea basta |
| **Total** | | **30/40** | Bueno |

## Especificidad
Propia del producto. Detector: 2 avisos informativos (`design-system-font-size`, 13,5 px en `StockNotices.tsx`, anterior a este cambio). Sin superposición en navegador: pantallas revisadas con capturas Playwright a 390 px, claro y oscuro.

## Funciona
- «Usar todo» pegado a su línea; «Confirmar» sigue siendo lo principal.
- El botón del aviso baja a su fila a 390 px y mide 44 px.

## Prioridades
- P0/P1: ninguno.
- [P2] «¿Se acabó?» sin deshacer; bloquea el «Deshacer» de la comida confirmada.
- [P2] El mensaje en «Hoy» tapa contenido hasta cambiar de día (igual que Stock).
- [P3] «Deshacer» a secas se confunde con el de la comida confirmada.

## Personas
- Casey: puede tocar «¿Se acabó?» creyendo que abre una pregunta.
- Sam: el cambio del campo tras «Usar todo» no se anuncia.
