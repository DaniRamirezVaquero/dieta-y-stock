# Informe: fase 24, parte C (culillos)

Plan: [fase24-genericos-a-ojo-culillos.plan.md](../plans/completed/fase24-genericos-a-ojo-culillos.plan.md). Sin migración ni Edge Functions.

## Hecho
- «Usar todo» / «Deshacer» en «Sale del stock» (C1, C2).
- «¿Se acabó?» en el aviso del envase abierto de «Hoy» (C3).
- Nota en `consumo-y-plan.md`, fila 24 del PRD a `complete` y plan archivado (C4).

## Desviaciones del plan
- De un lote cerrado cuenta el envase que abre el servidor, no la fila entera: es «el último envase usado» de la decisión.
- El culillo cuenta también lo que otra persona apunta del mismo alimento en «Otra cosa».
- Se guarda qué líneas usan el culillo, no los gramos: la base se recalcula.
- Con una cantidad escrita distinta de la propuesta no se ofrece «Usar todo».
- El botón es `outline` (con `ghost` parecía texto).

## Arreglos encontrados por el camino (con test de regresión)
- Una línea de 1.000 g o más se confirmaba como 1,x g (el campo se rellenaba con punto de millar). También en «Otra cosa».
- Las salidas mixtas se redondeaban a un decimal.

## Pendiente (P2 de la crítica)
- «¿Se acabó?» no se puede deshacer.
- El mensaje de «Hoy» se queda a la vista hasta cambiar de día.
