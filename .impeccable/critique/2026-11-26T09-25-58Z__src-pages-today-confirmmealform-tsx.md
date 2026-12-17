---
target: pantalla de confirmar comida, Otra cosa
total_score: 26
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 2
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\src\\pages\\today\\ConfirmMealForm.tsx"
target_fingerprint: "sha256:f77aa7a7403ea87428c597d882bb3aee68b864ca6be1cab7833c3bdadaa87dc8"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\src\\pages\\today\\ConfirmMealForm.tsx"
timestamp: 2026-11-26T09-25-58Z
slug: src-pages-today-confirmmealform-tsx
---
Method: DEGRADED single-context (no subagents without the user asking)

# Critique: confirmar comida, «Otra cosa» — 26/40

Heuristics 1-10: 3,3,2,3,3,3,2,3,2,2. Detector: 0 findings (4 files) and 0 in the page overlay.

## Priority issues
- [P1] Kcal only in the top panel: out of sight while editing quantities. Fix: show them in the person's card header, not twice.
- [P1] Errors sit above the submit button, away from the cause, with no focus move; «Pon una cantidad de 0 o más.» does not name the line. Fix: message inside that person's card and focus the field.
- [P2] Two cards titled «¿Qué comió?», two identical add selectors. Fix: «Qué comió Dani» with the dot in the title row.
- [P2] «No hay en casa» is quiet grey; the plan card has a calabaza notice, «Otra cosa» has none.
- [P2] «Quitar» drops focus to body and removes an edited dish in one tap with no undo.

## Strengths
2×2 selector fits at 390 px; all targets >= 44 px; same row as «Sale del stock»; person colour always with name; light and dark hold.
