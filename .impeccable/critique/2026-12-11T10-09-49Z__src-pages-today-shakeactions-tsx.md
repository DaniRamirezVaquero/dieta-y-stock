---
target: batido en Hoy (fase 46)
total_score: 26
max_score: 36
na_heuristics: 10
p0_count: 0
p1_count: 1
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\src\\pages\\today\\ShakeActions.tsx"
target_fingerprint: "sha256:66132fbd61d2f4d8e375ae3bae8308e8c97189e39bd7ed5a57da59dc54016221"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\src\\pages\\today\\ShakeActions.tsx"
timestamp: 2026-12-11T10-09-49Z
slug: src-pages-today-shakeactions-tsx
---
Method: dual-agent (A: revisión de diseño · B: detector y evidencia)

# Crítica de diseño: el batido a su hora (fase 46)

Evalúa la versión anterior a los arreglos del final. Modo Operate. Alcance: botón «Mover…», bloque «sin marcar» con «Lo he tomado» y aviso tras mover.

## Design Health Score

| # | Heurística | Nota | Observación |
|---|---|---|---|
| 1 | Visibilidad del estado | 3 | La edición no decía que el batido iba incluido |
| 2 | Lenguaje del mundo real | 3 | «sin marcar» frente a «apuntada sola» |
| 3 | Control y libertad | 3 | Mover se deshace; se puede salir de la edición |
| 4 | Consistencia | 2 | Dos botones vecinos con modelos de guardado distintos; persona gramatical |
| 5 | Prevención de errores | 3 | Solo ofrece destinos válidos |
| 6 | Reconocer mejor que recordar | 3 | Acción junto al batido, visible con la tarjeta plegada |
| 7 | Eficiencia | 3 | Mover, 1 toque; tomado, 2 |
| 8 | Minimalismo | 3 | Bloque compacto |
| 9 | Recuperación de errores | 3 | El error sale junto a quien lo intentó |
| 10 | Ayuda | n/a | Dos acciones autoexplicativas |
| **Total** | | **26/36** | **Bueno** |

## Veredicto de especificidad

Propio del producto: sale de la regla real del batido (uno al día, la comida automática no lo cuenta) y reutiliza panel por persona, tarjeta terminada y aviso con «Deshacer». Detector: 0 hallazgos. Contrastes de los tokens usados: AA en claro y oscuro (mínimo 5,23:1).

## Priority Issues (y qué se hizo)

- **[P1] «Lo he tomado» sonaba a hecho, pero abría la edición sin mencionar el batido.** Arreglado: «Batido incluido. Guarda para apuntarlo.» y botón «Guardar con el batido».
- **[P2] En «Casa», «Lo he tomado» hablaba por quien mira.** Arreglado: «Lo ha tomado».
- **[P2] El error de «Mover» se colaba entre los dos botones.** Arreglado: baja a su propia línea.
- **[P2] El foco se perdía al mover.** Arreglado: pasa al aviso.

## Sin aplicar (P3)

- El `aria-label` «Mover el batido de Dani a la merienda» no contiene seguido el texto visible (WCAG 2.5.3).
- `ArrowDownToLine`/`ArrowUpToLine` se leen como descargar/subir; `ArrowRightLeft` sería más claro.
- «sin marcar» frente a «sin apuntar».
- Ni el botón ni el aviso dicen que el cambio es solo de ese día.
- Separación de 6 px entre la fila del batido y «Mover» (DESIGN.md pide 8); iconos de botón a 16 px y trazo 2,2.

## Anterior a la fase

- «ya confirmado (comió esto (apuntada sola))»: paréntesis anidados en la edición.
- El aviso flotante tapa parte de la tarjeta durante sus 6 s.
