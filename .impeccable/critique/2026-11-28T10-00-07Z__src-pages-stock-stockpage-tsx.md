---
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\fase24a-a-ojo-98a770\\src\\pages\\stock\\StockPage.tsx"
target_fingerprint: "sha256:8109f8e48f1a7dacbe1fd1b80ac99d30df6f748f9b810fffc96fc9e549c849db"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\fase24a-a-ojo-98a770\\src\\pages\\stock\\StockPage.tsx"
timestamp: 2026-11-28T10-00-07Z
slug: src-pages-stock-stockpage-tsx
---
⚠️ DEGRADED: single-context (sesión sin autorización para lanzar subagentes)

# Crítica: Stock, sección «A ojo» y «Se acabó» (fase 24, parte A)

## Puntuación (Nielsen)

| # | Heurística | Nota | Observación |
|---|-----------|------|-------------|
| 1 | Estado visible | 3 | El aviso dice qué ha pasado y cuánto queda; no se cierra solo |
| 2 | Lenguaje del mundo real | 3 | «A ojo», «Hay», «Se acabó»; «brikes» es un plural mal formado que ya existía |
| 3 | Control y libertad | 2 | «Se acabó» es de un toque y sin deshacer (el servidor no revive envases) |
| 4 | Consistencia | 3 | Mismo recipiente, mismas etiquetas e icono que «Repasar el stock» |
| 5 | Prevención de errores | 3 | Corregido: en un lote el botón dice «Se acabó uno» |
| 6 | Reconocer antes que recordar | 4 | Estado y acción van en la propia fila |
| 7 | Eficiencia | 4 | Un toque |
| 8 | Estética y minimalismo | 3 | El botón en su propia línea alarga la fila |
| 9 | Recuperación de errores | 3 | El fallo se avisa y la fila sigue; hay que volver a tocar |
| 10 | Ayuda | 3 | «A ojo (hay o no hay)» se explica solo |
| **Total** | | **31/40** | Bueno |

## Veredicto de especificidad
Propia del producto: reutiliza el recipiente «Táper», sin patrones nuevos ni color decorativo. Detector: 0 hallazgos en los cuatro ficheros. Sin superposición visual (no se inyectó el detector en la página).

## Prioridades
- **P1 (arreglado)**: en un lote cerrado «3 brikes · Se acabó» no decía que solo sale uno. Ahora «Se acabó uno».
- **P2 (arreglado)**: dos filas del mismo alimento daban dos botones con el mismo nombre accesible; cada uno se describe con su fila.
- **P2**: sin «Deshacer»; un toque erróneo obliga a volver a añadir. Decidido así en el plan.
- **P2**: el aviso queda fijo hasta cambiar de sitio o hacer otra acción.
- **P2 (previo)**: plural «brikes» (`src/lib/text.ts`).

## Comprobado en la preview
390 px, claro y oscuro; botones de 44 px de alto; sin desbordamiento horizontal; consola sin errores.

Questions skipped: sesión autónoma; el encargo pide aplicar P0 y P1, y ya están aplicados.
