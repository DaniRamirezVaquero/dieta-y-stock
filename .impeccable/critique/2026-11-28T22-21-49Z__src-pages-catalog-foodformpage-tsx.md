---
target: ficha de alimento
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 2
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\food-creation-flow-improvements-098554\\src\\pages\\catalog\\FoodFormPage.tsx"
target_fingerprint: "sha256:631414f6a9f86a043468b913f21905676f04258b948fc330daa4e669ba1cbf0e"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\food-creation-flow-improvements-098554\\src\\pages\\catalog\\FoodFormPage.tsx"
timestamp: 2026-11-28T22-21-49Z
slug: src-pages-catalog-foodformpage-tsx
---
# Critique: ficha de alimento (FoodFormPage / FoodFields)
Method: dual-agent. Total 25/40 (Aceptable). Detector: 0 hallazgos (5 low-contrast falsos positivos por transición de tema).
Heurísticas: 1:3 2:3 3:1 4:2 5:2 6:3 7:3 8:2 9:3 10:3.
## Priority issues
- [P1] Se pierde el borrador sin avisar (BackLink, enlaces de SimilarFoodsNotice, barra inferior). Fix: useBlocker con confirmación en FoodFormPage.
- [P1] El buscador de Mercadona no se puede cerrar sin elegir (MercadonaSection, picking). Fix: botón «Cancelar» que hace setPicking(false) y devuelve el foco.
- [P2] Duplicado exacto solo avisa en texto suelto. Fix: bloque alert-warning con «Abrir «X»».
- [P2] Propuestas cambian Tipo/Dónde se guarda fuera de pantalla; tienda Mercadona y «Se congela» por defecto con sesgo. Fix: línea «Propuesto: …» bajo macros; proponer tienda y conservación.
- [P2] Bloque de Gemini pesa (3 textos, empuja macros). Fix: debajo de la rejilla, botón ghost + privacidad en una línea.
## Minor
Jerga en «Más ajustes»; dos formas de añadir unidad; título «Editar alimento» sin nombre; segmento elegido poco visible en oscuro; nombre accesible pegado en resultados de Mercadona; pista de Conservación fija; sin «Reintentar» en la búsqueda; mayúsculas mezcladas en el resumen.
