---
target: Hoy + Pendientes
total_score: 27
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 3
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\src\\pages\\PendingPage.tsx"
target_fingerprint: "sha256:66af930e824dd6d57ca49f7a951675095f273cc54d0253605beda82dec98191d"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\src\\pages\\PendingPage.tsx"
timestamp: 2026-11-20T17-03-13Z
slug: src-pages-pendingpage-tsx
---
# Critique «Hoy» + «Pendientes» (2026-11-20)
Method: dual-agent (A: revisión de diseño · B: detector + navegador)

Heurísticas: 1:3 2:3 3:3 4:3 5:3 6:2 7:2 8:3 9:3 10:2 = 27/40 (sólido, con problemas de flujo)

Especificidad: hecho para el producto (calabaza solo para descongelar, copo, resumen por persona en la contraída). Lo más genérico: la lista «Por confirmar» (enlaces subrayados sin agrupar).

Detector: 2 advisory design-system-font-size (13.5px en PendingSummary.tsx:31 y ThawNotice.tsx:85; documentado en DESIGN.md para el Aviso → falta el paso en la escala). Overlay en «/»: unbalanced-heading (h3 del plato sin text-balance, MealCard.tsx:247), skipped-heading (h1 → h3, sin h2). «/pendientes» limpio; low-contrast en oscuro = falso positivo por transición.

Problemas prioritarios:
- [P1] El scroll a «Ahora» deja fuera de vista la fila de descongelar por la tarde/noche (TodayPage.tsx: useScrollToMeal). → layout
- [P1] Aviso de descongelar caducado: sale «almuerzo de hoy» pasada la hora (thawReminders.ts thawWindowDates incluye hoy sin mirar la hora). → harden
- [P1] Al contraer/desplegar se pierde el foco (dos botones distintos en MealCard/MealToggle; aria-controls a un id inexistente estando contraída). → harden
- [P2] «Por confirmar» lleva al día, no a la comida; lista sin agrupar por día y con enlaces subrayados (PendingPage.tsx). → distill/layout
- [P2] Muro de calabaza arriba de «Hoy»: descongelar + 3 avisos de macros de DaySummary (fuera del diff). → quieter

Menores: «Faltaba algo» vago; «Confirmada · … se la saltó» contradictorio; error crudo de moveStock en ThawNotice.tsx:25; hover pegado en Android en «Pasar a la nevera»; CircleCheck en la fila neutra significa «hecho»; títulos redundantes «Descongelar»/«Saca del congelador»; anuncio de éxito ausente al pasar a la nevera.
