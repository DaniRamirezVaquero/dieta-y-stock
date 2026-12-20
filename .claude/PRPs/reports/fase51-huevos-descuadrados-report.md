# Fase 51 · Huevos descuadrados — diagnóstico

Fecha: 11-12-2026. Sin cambios de código: la causa fue de uso, no un fallo.

## Qué decía la app y qué había

El 08-12-2026 el stock decía 6 huevos y en la nevera había 2.

## Movimientos (producción, alimento «Huevo», 1 ud = 60 g)

| Fecha | Movimiento | Envase A (cerrado) | Envase B (abierto) | Total |
|-------|------------|-------------------:|-------------------:|------:|
| 30-11 17:51 | Entrada de 16 | 16 | – | 16 |
| 30-11 21:45 | Abrir una docena (se separa en otro envase) | 4 | 12 | 16 |
| 30-11 22:00 | Cena (3 + 3) | 4 | 6 | 10 |
| 01-12 08:04 | **Ajuste +7 en el envase abierto** | 4 | 13 | 17 |
| 01-12 21:14 | Ajuste −1 en el envase abierto | 4 | 12 | 16 |
| 01-12 → 07-12 | Cenas y meriendas confirmadas (10 huevos) | 4 | 2 | 6 |
| 08-12 21:19 | Desechar los 6 | 0 | 0 | 0 |

## Causa

El 01-12 se corrigió el envase abierto poniendo el **total contado** (12) en lugar de lo que quedaba en ese envase. El envase cerrado de 4 siguió contando aparte: 4 huevos que no existían. Todas las confirmaciones descontaron bien (las automáticas no tocaron huevos) y no hubo compras duplicadas.

El mismo patrón (ajuste al alza de un envase con otro envase del mismo alimento con stock) aparece con el yogur griego (02-12) y la patata (09-12).

## Decisión

Usuario 1 lo da por error de uso: la cantidad de la ficha de un envase es la de ese envase. Lo corrigió el 11-12-2026 juntando los huevos en un solo envase (25). Se descarta, por ahora, el aviso «Quedan en este envase · N en total» en la ficha del envase.

Nota: los 7 huevos quitados al juntar quedaron como `discard` (desechados), aunque no se tiraron.
