---
target: avisos internos de Hoy (código y boceto)
p3_count: 7
url: 
pr: 
p2_count: 13
total_score: 23
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 7
heuristics: [{"n":1,"score":2},{"n":2,"score":3},{"n":3,"score":2},{"n":4,"score":2},{"n":5,"score":3},{"n":6,"score":2},{"n":7,"score":2},{"n":8,"score":2},{"n":9,"score":2},{"n":10,"score":3}]
target_identity: "file:/home/user/dieta-y-stock/src/pages/TodayPage.tsx"
target_fingerprint: "sha256:1e666c8b0be5ca6e8bf2c56e847da52ed0fa4b5dda95843ce2b794fb0d867581"
target_path: /home/user/dieta-y-stock/src/pages/TodayPage.tsx
timestamp: 2026-12-25T23-43-05Z
slug: src-pages-todaypage-tsx
---
Method: dual-agent (A: acdc8261553dc3d20 · B: a4578b2a75d3e7509)

# Crítica de los avisos internos de «Hoy»: 23/40 (aceptable, con trabajo claro)

Hecha el 25-12-2026 sobre el código de `76009b2` (antes de la PR 215) y sobre las láminas del boceto. La app no se abrió (regla del repo): alturas y solapes salen del código y del boceto.

## Design Health Score
| # | Heurística | Nota | Motivo |
|---|---|---|---|
| 1 | Visibilidad del estado | 2 | Fallos de carga callados; avisos fuera de vista al abrir |
| 2 | Mundo real | 3 | Buena voz; «falta 1 cosa» no dice cuál |
| 3 | Control y libertad | 2 | «Hoy no» solo se deshace en 6 s; descongelar no se deshace |
| 4 | Consistencia | 2 | Un mismo naranja para cinco urgencias y varias anatomías de aviso |
| 5 | Prevención de errores | 3 | Dos consejos podían contradecirse |
| 6 | Reconocer | 2 | La comida plegada no dice que tiene un aviso |
| 7 | Eficiencia | 2 | Un destino único para todos los asuntos |
| 8 | Minimalismo | 2 | Fila de varias líneas; la proteína se cuenta en cuatro sitios |
| 9 | Recuperación | 2 | Compra y descongelar no ofrecen reintentar |
| 10 | Ayuda | 3 | Algún aviso acaba en «no hagas nada» |

## Veredicto de especificidad
El contenido es propio de Táper; la forma no: caja naranja, triángulo y frase valdrían para cualquier panel. La fila es una cadena unida con « · », lo contrario de «cada cosa en su táper».

## Lo que funciona
- La propuesta de aligerar: causa, gramos de antes y después, resultado del día y rechazo amable.
- La voz: de tú a quien mira, por su nombre a los demás.
- El foco pasa al mensaje cuando desaparece el botón que se tocó.

## All Findings
| ID | P | H | Where | What | Fix |
|---|---|---|---|---|---|
| F1 | P1 | 1 | `useMissingShopping`, `useThawReminders`, `PendingPage` | Si falla la carga, «Todo al día» puede ser falso | Decirlo con «Reintentar» (#217) |
| F2 | P1 | 1 | `TodayPage` | La propuesta de aligerar queda por encima de la pantalla al abrir y no sale en la fila | En la lista, y después de la tarjeta de «Ahora» |
| F3 | P1 | 1 | `ImportStatusBar`, `PendingSummary` | Dos franjas pegajosas en el mismo sitio | Apilarlas |
| F4 | P1 | 8 | `PendingSummary` | Hasta seis asuntos en un párrafo | Un asunto por fila |
| F5 | P1 | 7 | `PendingSummary` | Todo lleva a «Pendientes» | Cada aviso a su arreglo |
| F6 | P1 | 4 | Siete `bg-warning-soft` | El mismo naranja para urgente y prescindible | Dos niveles: atención y nota |
| F7 | P1 | 6 | `MealCard`, `MealToggle` | Proteína y envases solo se ven con la tarjeta abierta | Etiqueta en la cabecera plegada |
| F8 | P2 | 5 | `CompensationNotice`, `ProteinLowCard` | Aligerar y añadir batido a la vez | Resuelto en la PR 215 |
| F9 | P2 | 8 | Varios | La falta de proteína en cuatro sitios | Una fuente y una señal que lleve a ella |
| F10 | P2 | 3 | `CompensationNotice` | «Hoy no» no se recupera pasados 6 s | Ofrecer aligerar en el resumen |
| F11 | P2 | 3 | `ThawRow` | «Pasar a la nevera» sin «Deshacer» | Aviso flotante con «Deshacer» |
| F12 | P2 | 6 | `missingShopping` | «Falta 1 cosa» sin decir cuál | Nombrarla en el detalle |
| F13 | P2 | 7 | `PendingPage` | Las filas de «Falta comprar» no llevan a nada | Enlazar al producto |
| F14 | P2 | 8 | `MealCard` | El margen de 76 px no cubre la fila alta | Línea fija de una altura |
| F15 | P2 | 4 | Varios | Seis anatomías de aviso | Un componente común |
| F16 | P2 | 3 | `ReviewNotice`, invitación | No se pueden aplazar | «Mañana» o X |
| F17 | P2 | 1 | `ReviewNotice` | Fuera de vista al abrir | Dentro del mismo sistema |
| F18 | P2 | 10 | `DayWarnings` | Naranja con «no hace falta hacer nada» | Nivel nota |
| F19 | P3 | 2 | `PendingPage` | «no hay…» repetido y en minúscula | Nombre y cantidad |
| F20 | P3 | 4 | `DayWarnings`, `ThawRow` | Enlaces subrayados como acción | Botón de 44 px |
| F21 | P3 | 9 | `Lightened` | El error sale lejos de su botón | En su tarjeta |
| F22 | P2 | 1 | Cinco avisos | `role="status"` en contenido estático | Región viva solo para lo que cambia |
| F23 | P2 | 2 | `TodayPage` | Avisos ajenos en «Mi día» | Resuelto en la PR 215 |
| F24 | P3 | 4 | Varios | 13,5 y 15 px mezclados | Una sola escala |
| F25 | P3 | 3 | `FloatingNotice` | 6 s sin forma de alargarlos con el dedo | 10 s con «Deshacer» |
| F26 | P3 | 8 | `ThawNotice`, `ThawRow` | «hoy» repetido en grupo y fila | Solo la comida |
| F27 | P3 | 4 | `useThawReminders` | Quitar la notificación quita también el aviso interno | Separarlos o explicarlo |

## Sobre el boceto
Resuelve F4, F5, F12, F14, F15 y, en la opción A, F3. Observaciones nuevas principales:
- **S1 (P1):** «Hoy» se desplaza sola hasta «Ahora», así que al abrir casi siempre se verá la línea compacta y no la lista.
- **S2 (P1):** en A, tocar la línea sube a la lista y se pierde el sitio; en B se despliega ahí mismo, pero B no dibuja ese caso sobre la comida (S3).
- **S4 (P1):** los avisos de envases van antes del panel y bajan los gramos.
- **S5-S14 (P2):** dos recuentos seguidos («y 2 más», «+4»); «Pendientes» no incluye el exceso de kcal; títulos largos sin límite en la línea fija; línea fija con poca presencia; se pierde la frase de la proteína al aligerar, las propuestas de sobras y «faltan N g»; el mismo aviso con dos nombres; avisos sin dibujar; margen con la importación en marcha.
- **S15-S19 (P3):** poco ahorro de «Ver los N»; flecha ambigua; círculo parecido al sello de comida sin comer; foco en B; los avisos llegan por separado.

## Detector y medidas
- `detect --json` sobre 18 ficheros: 0 hallazgos (en TSX busca patrones; no juzga maquetación).
- Boceto a 390 y 360 px: sin desbordes, cortes ni zonas táctiles de menos de 44 px. Oclusiones y rayado: falsos positivos.
- Fila fija actual con todo: 98 px a 390 y 118 a 360. Línea compacta: 48. Lista de A: 216. B desplegada: 336.

## Decisión
Usuario 1 eligió la opción A antes de ver esta crítica, que prefiere la B con cambios. Se implementa la A (#216).
