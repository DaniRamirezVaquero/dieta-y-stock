---
target: tarjetas de hoy ya confirmadas (src/pages/today/MealCard.tsx)
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 3
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\src\\pages\\today\\MealCard.tsx"
target_fingerprint: "sha256:12f2cc5a97999266e0f013da31f71fe2499d6783d312f7c7eedef5600f158d12"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\src\\pages\\today\\MealCard.tsx"
timestamp: 2026-12-20T17-48-09Z
slug: src-pages-today-mealcard-tsx
---
Method: dual-agent (A: a3b9b1e925b754559 · B: ae3d2caaf45476a22). Detector web sobre 8 ficheros de src/pages/today; paso de navegador omitido (la app requiere sesión de producción). Evidencia visual: 6 capturas de producción del 20-12-2026.

## Design Health Score
1 Estado 3 · 2 Lenguaje 3 · 3 Control 3 · 4 Consistencia 2 · 5 Prevención de errores 2 · 6 Reconocimiento 3 · 7 Flexibilidad 3 · 8 Minimalismo 1 · 9 Recuperación 3 · 10 Ayuda 2. Total 25/40 (Acceptable).

## Veredicto de especificidad
La cabecera terminada (sello, plato tachado, «Fuera», «no sale del stock») es propia de Táper. El cuerpo desplegado es una pila de bloques sin protagonista.

## Prioridades
- P1 Una «Fuera» registrada a mano, desplegada, enseña el plan (Arroz 60 g, Pechuga 210 g, «Por persona…», «Ver ficha»). MealCard.tsx:413 (resolvedAway solo cubre log.auto), :577, :598, :601.
- P1 Avisos de stock y «¿Se acabó?» sobre una comida que no se comió. MealCard.tsx:544, stockView.ts:186, StockNotices.tsx:19-54.
- P1 La nota de lo que comió realmente se corta con «…» incluso desplegada (ConfirmedMeal.tsx:105, line-clamp-2) y queda al final de la tarjeta.
- P2 Repetición: «Fuera» x3, «Dani» x3, «1.300 kcal» x2 (plan y estimadas).
- P2 Contenido bajo la barra de estado y el indicador de gestos (AppLayout.tsx:22).
- P3 Tachado a 60 % sobre 13,5-12,5 px.

## Detector
Salida 0, 2 avisos advisory design-system-font-size en EatOutEstimate.tsx:132 (24 y 18 px). Grep: sin hex sueltos; border-l-2 en OtherMealCard.tsx:178 (token, no de color).
