---
target: /stock/revisar
total_score: 21
max_score: 36
na_heuristics: 10
p0_count: 0
p1_count: 2
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\src\\pages\\stock\\ReviewStockPage.tsx"
target_fingerprint: "sha256:8e1d68c3f7bde440566dfeae4d0b87164a0b28376686f06bd4c3fe94bc60d585"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\src\\pages\\stock\\ReviewStockPage.tsx"
timestamp: 2026-11-22T10-08-32Z
slug: src-pages-stock-reviewstockpage-tsx
---
# Critique: /stock/revisar (ReviewStockPage + ReviewRow), 390 px claro y oscuro
Method: dual-agent (A: design review, B: detector + browser). Score 21/36 (n/a: heuristic 10). Detector: 0 findings.
## Priority issues
- [P1] Deshacer solo con cantidad 0; Descartar sin confirmar; salir pierde el borrador (harden)
- [P1] Fila cambiada no se distingue; conteo de la barra incluye cambios ocultos por el filtro (clarify)
- [P2] Fila de ~150 px, controles lejos de la cantidad; pasar a stepper en línea (layout)
- [P2] «Se acabó»/«Deshacer» sin nombre propio; cambios sin región viva (harden)
- [P3] Unidades mezcladas, filas sin ficha sin explicación, «Guardado.» al pie, título «despensa» (clarify)
