---
target: selector Mi dia - Casa en Hoy y Pendientes
total_score: 28
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 1
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\fase25c-mi-dia-casa-2e4eb7\\src\\pages\\TodayPage.tsx"
target_fingerprint: "sha256:ba54a9584aba9d8bbb670e737d60b874bfc838080828a93ab4f86b89476d4a26"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\fase25c-mi-dia-casa-2e4eb7\\src\\pages\\TodayPage.tsx"
timestamp: 2026-11-29T10-54-03Z
slug: src-pages-todaypage-tsx
---
⚠️ DEGRADED: single-context (no se lanzan subagentes sin que el usuario lo pida)

# Crítica del selector «Mi día · Casa» (Hoy y Pendientes), 375 px, claro y oscuro

| # | Heurística | Nota | Clave |
|---|---|---|---|
| 1 | Estado visible | 2 | En «Pendientes», cambiar de vista no cambiaba nada de la primera pantalla |
| 2 | Lenguaje real | 3 | «Mi día» describe peor una lista de pendientes |
| 3 | Control | 3 | La vista va en la dirección y se conserva al volver |
| 4 | Consistencia | 3 | Mismo Segmented y mismo sitio en las dos pantallas |
| 5 | Prevención de errores | 3 | |
| 6 | Reconocer antes que recordar | 3 | Un panel o dos delatan la vista |
| 7 | Eficiencia | 3 | Se abre en lo propio sin tocar nada |
| 8 | Minimalismo | 3 | Los avisos de la casa pesan mucho en «Mi día» |
| 9 | Recuperación | 3 | |
| 10 | Ayuda | 2 | Nada explica qué sigue siendo de la casa |
| **Total** | | **28/40** | Bueno |

Detector: 0 hallazgos. Segmentos de 168 × 44 px, contraste suficiente, foco visible, aria-pressed.

## Prioridades
- [P1, arreglado] «Por confirmar» (lo único que cambia con el selector) empezaba en y=721 de 812, tapado por la barra; en «Mi día» sin nada propio desaparecía sin decirlo. Ahora va antes que «Avisos de la dieta» y dice cuándo no falta nada.
- [P3] Los avisos de «Mi día» nombran también a la otra persona (decisión del plan: son de la casa).
- [P3] La fila flotante dice «N comidas por confirmar» sin aclarar si son tuyas o de la casa.
- [P3] En otros días se apilan «Volver a hoy» y el selector antes del contenido.
