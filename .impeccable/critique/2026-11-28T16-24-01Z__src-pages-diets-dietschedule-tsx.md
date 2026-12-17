---
target: ficha Copiar de y aviso de la revision (fase 27)
total_score: 26
max_score: 36
na_heuristics: 10
p0_count: 0
p1_count: 1
target_identity: "file:D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\fase27-impl-564d0f\\src\\pages\\diets\\DietSchedule.tsx"
target_fingerprint: "sha256:3ccc2959373a8cfe3906bf5cbf8dc4ab5901f4a03dd90d2c4c5d7da52a0ac8ce"
target_path: "D:\\DANIEL\\Apps\\Gestión Dieta y Stock\\.claude\\worktrees\\fase27-impl-564d0f\\src\\pages\\diets\\DietSchedule.tsx"
timestamp: 2026-11-28T16-24-01Z
slug: src-pages-diets-dietschedule-tsx
---
⚠️ DEGRADED: single-context (la sesión no permite lanzar subagentes sin que Dani lo pida)

# Crítica: días que repiten otros (fase 27)

Superficies: ficha de la dieta con «Copiar de…», aviso de días que faltan en la revisión de la importación y enlace de «Plan». Vistas a 390 px en claro y oscuro. Modo Operate.

## Design Health Score

| # | Heurística | Nota | Lo principal |
|---|---|---|---|
| 1 | Estado del sistema | 4 | «Copiando…», aviso de «hecho» y filas que cambian en el sitio |
| 2 | Lenguaje del mundo real | 4 | «Sin almuerzo», «Copiar de la semana 1» |
| 3 | Control y libertad | 2 | Una copia guardada no se puede quitar; en la revisión solo se deshace volviendo atrás |
| 4 | Consistencia | 3 | Sigue «abrir en el sitio» y el patrón Aviso |
| 5 | Prevención de errores | 2 | El panel no decía qué se iba a copiar (corregido) |
| 6 | Reconocer, no recordar | 2 | Había que recordar qué llevaba el día de origen (corregido) |
| 7 | Flexibilidad y eficiencia | 3 | Dos toques por día; una semana entera pide varias pasadas en la ficha |
| 8 | Estética y minimalismo | 3 | Muchos «Copiar de…» seguidos cuando faltan muchos días |
| 9 | Recuperación de errores | 3 | Error en el sitio y la ficha se relee |
| 10 | Ayuda | n/a | Tarea de dos toques; no necesita ayuda |
| **Total** | | **26/36** | Bueno (antes de corregir el P1) |

## Especificidad

Propio del producto: habla de comidas, días y semanas de rotación, y reutiliza los recipientes «Táper». El detector da un único aviso (`text-[13.5px]` en `RepeatGapsReview.tsx:59`), heredado del patrón Aviso existente (`MainMealChoices.tsx`).

## Lo que funciona

- El hueco se ve donde duele: en su día, con la acción al lado.
- El panel se abre en la fila, con el origen más probable ya elegido y las dos comidas marcadas.
- El aviso de la revisión dice qué falta y su botón dice de dónde lo copia.

## Prioridades

- **[P1] El panel copiaba a ciegas** (corregido). La copia no se puede quitar después y el panel solo decía «Sábado · semana 1». Ahora cada casilla enseña debajo lo que se come ese día.
- **[P2] Semana entera vacía**: «no trae lunes, martes, … ni domingo» es una frase larga. Decir «La semana 3 viene vacía».
- **[P2] La revisión no deja deshacer la copia** sin volver a pegar (y perder lo editado). Añadir «Deshacer» como en «Usar otro».
- **[P2] El aviso de «copiado» no nombra la semana de destino**: con dos semanas incompletas, los mensajes salen iguales.
- **[P3]** «Qué copiar» como encabezado de las casillas; la tarjeta de «Plan» deja más aire abajo que arriba.

## Personas

- **Dani (importa cada quincena)**: con muchos platos y alimentos nuevos, el aviso queda abajo, junto a «Comidas»; se ve antes de «Guardar», pero tras bastante scroll.
- **La pareja (corrige desde «Plan»)**: el enlace la deja en la ficha con el panel abierto; para volver a «Plan» usa la barra inferior.

## Observaciones menores

- En «Plan» salían a la vez «Sin dieta este día» y «La dieta no trae almuerzo ni cena» (corregido).
- El botón del aviso heredaba el color calabaza; ahora usa el texto normal.

Questions skipped: el encargo ya fija el alcance (P0 y P1 ahora, P2 al cierre de ola).
