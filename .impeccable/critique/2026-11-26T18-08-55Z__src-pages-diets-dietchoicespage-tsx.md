---
target: src/pages/diets/DietChoicesPage.tsx
total_score: 30
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 0
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\configurar-dieta-b-paso-e05cf5\\src\\pages\\diets\\DietChoicesPage.tsx"
target_fingerprint: "sha256:cbc84e132d68ad1df46ec6c668f0816b2bda0f544601004c53ae86550e8d3153"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\configurar-dieta-b-paso-e05cf5\\src\\pages\\diets\\DietChoicesPage.tsx"
timestamp: 2026-11-26T18-08-55Z
slug: src-pages-diets-dietchoicespage-tsx
---
⚠️ DEGRADED: single-context (esta sesión no lanza subagentes sin que se pidan expresamente)

# Critique: «Elige tus opciones» (`DietChoicesPage`)

Vista a 390 px en claro y oscuro con la dieta de ejemplo (2 semanas), más la ficha de la dieta.

## Puntuación (Nielsen)
| # | Heurística | Nota | Observación |
|---|---|---|---|
| 1 | Visibilidad del estado | 3 | Guardando, guardado y propuesta se dicen |
| 2 | Lenguaje del mundo real | 4 | Nombra comidas, días y «o» como la dieta |
| 3 | Control y libertad | 3 | Aviso al salir; sin «descartar» en la pantalla |
| 4 | Consistencia | 3 | Mismas casillas, radios, tarjetas y pie que «Repasar el stock» |
| 5 | Prevención de errores | 3 | Radios en comida y cena; las casillas avisan al guardar |
| 6 | Reconocer antes que recordar | 3 | Cada «o» dice en qué opción y comida está |
| 7 | Eficiencia | 2 | Con varias semanas, una tarjeta por almuerzo y cena alarga mucho |
| 8 | Minimalismo | 3 | Descripciones que repiten el nombre añaden ruido |
| 9 | Recuperación de errores | 3 | Error en el bloque, foco en él, borrador conservado |
| 10 | Ayuda | 3 | Entradilla y notas breves |
| **Total** | | **30/40** | Bueno |

## Especificidad y detector
Es propia del producto (desayunos marcables, comida y cena de una en una, café con leche por persona). `impeccable detect`: 0 hallazgos. Sin superposición en el navegador.

## Qué funciona
- Los valores por defecto dejan el guardado a un toque; solo se cambia lo que no encaja.
- El pie fijo mantiene a la vista «Guardar opciones» y la confirmación de salida.

## Problemas
- **[P2] Tras guardar, el aviso parecía un campo** (anillo de foco programático) y los botones quedaban bajo la navegación. Arreglado: sin anillo y, al llegar las tandas, se desplaza para dejar a la vista los botones.
- **[P2] Pantalla larga con 2–4 semanas**: una tarjeta por almuerzo y cena. Agrupar por semana acortaría; el plan pide una tarjeta por bloque, así que no se cambia.
- **[P3] Descripciones que repiten el nombre** («o pollo al curry con arroz») vienen del texto importado.
- **[P3] «Elige una por día»** sería más exacto como «una por comida»; es el texto del plan.

## Personas
- Quien configura la dieta con prisa: el recorrido es largo, pero no obliga a tocar nada.
- Lector de pantalla: cada grupo tiene nombre y los errores van enlazados.

## Menor
- La ficha muestra «Café · a gusto» en cada desayuno (viene de la parte A).
