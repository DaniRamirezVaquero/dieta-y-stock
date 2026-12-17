# Informe: fase 25b «Confirmación por persona»

Plan: `.claude/PRPs/plans/fase-25-plan-por-persona.plan.md` (parte 25b, tareas B1–B5). El plan sigue en `plans/` y el estado de la fase en el PRD no cambia: los cierra 25d.

## Hecho
- Migración `20261205130000_meal_person_confirm.sql`: `stock_movements.for_user`, `meal_logs.from_pot`, `confirm_meal` por persona, `undo_meal_confirmation` de 4 argumentos (y la de 3 como compatibilidad), `resolve_meals` por persona.
- pgTAP `meal_person_confirm.test.sql` (61 casos: los 12 escenarios del plan y los de `from_pot`) y tipos regenerados.
- Propuesta por persona (`mealConsumption.ts`), partida en `mealBatch.ts` (tanda), `mealAllocation.ts` (de qué envase sale) y `mealConfirm.ts` (lo que se manda).
- Formulario: solo quien falta, «Sale del stock» por persona y «De la olla», recarga si otro móvil fue primero. «Hoy»: «Deshacer» por persona y «Confirmar lo de {Nombre}».

## Desviaciones del plan
- **`meal_logs.from_pot` en lugar de «alguien comió» para `started`** (servidor y cliente). Con el criterio del plan (`eaten`/`adjusted`/`other`), si la primera persona confirmaba «Otra cosa» o una opción propia sin la tanda, la siguiente no podía sacar la olla ni cocinar la tanda: el stock se descuadraba. La marca la manda el cliente (`from_pot`); si no viene (cliente anterior) es `true` en quien come, y la migración la pone a `true` en lo ya guardado, así que la decisión 5 (lo antiguo vuelve con la última persona) se mantiene.
- Las raciones de la tanda de quien come ahora no salen en «Sale del stock» (aún no están en el stock y avisaban de una falta): van en `BatchCook.eaters` y se añaden al enviar.
- «Sale del stock» calcula cada línea contra lo que dejan las anteriores (`stockPerLine`); «Usar todo» se ofrece en la última línea de cada alimento.
- «Ajustada» es por persona: cambiar lo suyo, o la olla si come de ella.
- Cada falta (`missing`) guarda su persona, para retirarla al deshacerla; el cliente las suma por alimento.
- Con una sola persona por confirmar en una casa de dos, las opciones dicen «La comió» / «Se la saltó».
- Una comida a medio confirmar no sale plegada como confirmada. En casas de una persona la tarjeta queda como antes.

## Límites conocidos (no bloquean)
- «Pendientes», «Marcar el día entero», el rango y «Ahora» dan por hecha una comida con cualquier registro: es la 25c. En la 25b solo se llega a ese estado deshaciendo a una persona.
- Dos ollas distintas en la misma comida (dos opciones con fijos «para varios días») confirmadas por separado: la segunda no se propone.

## Validación
- Typecheck, lint (sin errores) y build en verde.
- Vitest: 198 ficheros, 3369 tests; cobertura 97 % de sentencias y 92 % de ramas.
- pgTAP: 952 tests (pila aislada en 593xx, `db reset` incluido).
- E2E `consumption`, `today`, `pending` y `plan`: 14 de 14.
- Preview a 390 px, claro y oscuro, con la casa demo: tanda con una persona saltada, deshacerla, confirmarla después (6 raciones cocinadas, 1 por persona, la olla una sola vez) y «Sale del stock» por persona.

## Revisión
- `/code-review high`: 7 hallazgos. 6 arreglados (los de lógica con test de regresión); 1 es de la 25c (pendientes a medias).

## Producción
`apply_migration` de `meal_person_confirm` **antes** de fusionar. Sin Edge Functions. Entre la migración y el despliegue, el cliente anterior sigue funcionando (`confirm_meal` con la misma firma y `undo_meal_confirmation` de 3 argumentos).
