# Fase 50 · Calibración de la estimación (11-12-2026)

15 comidas típicas en texto coloquial, comparadas con una referencia propia por ingredientes y gramos (valores por 100 g aproximados de BEDCA/USDA). **La referencia también es una estimación** (±20–30 %), así que las cifras sirven para comparar modelos, no como error exacto.

| | Flash Lite, prompt v1 | 3.6 Flash, prompt v1 | Flash Lite, prompt v2 |
|---|---|---|---|
| Llamadas válidas | 45 de 45 (3 por comida) | 14 de 15 (un 503) | 15 de 15 |
| Error medio en kcal | 17,1 % | 15,4 % | 16,9 % |
| Error medio en proteína | 21,6 % | 20,3 % | 17,8 % |
| Sesgo en kcal, sin la comida ambigua | +3,4 % | +9,1 % | +4,5 % |
| Latencia media / p90 | 1,1 s / 1,9 s | 10,5 s / 25 s | 1,3 s / – |

- Flash Lite repite casi la misma cifra entre llamadas (variación media del 5,8 %). Ninguna respuesta incoherente entre kcal y macros.
- Peores casos: «picoteo en casa de mis suegros» (−42 %; texto ambiguo, 3.6 Flash −48 %) y cocido (+37 %; 3.6 Flash +44 %, así que es probable que la referencia de 680 kcal sea baja).
- El prompt v2 (desglose mental y gramos de ejemplo) no mejora las kcal. Mejora algo la proteína, pero sus gramos de ejemplo se parecen a los de la referencia, así que esa ventaja no es fiable.

**Decisión:** Flash Lite con el prompt v1 de principal; 3.6 Flash solo de reserva, con 25 s de espera y 5 llamadas al día. Cuotas aún sin confirmar en AI Studio (500/día vistas para Flash Lite el 02-11-2026; las de 3.6 Flash, sin datos).
