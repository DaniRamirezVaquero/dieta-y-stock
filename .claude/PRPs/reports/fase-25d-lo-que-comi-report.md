# Informe: fase 25d «Lo que comí de verdad» y cierre de la fase

Plan: `.claude/PRPs/plans/completed/fase-25-plan-por-persona.plan.md` (parte 25d, tareas D1–D3). Con esta parte la fase 25 queda `complete` en el PRD.

## Hecho
- **D1**: `actualMealMacros` (`mealIntake.ts`): lo planificado más la diferencia de cada principal corregida.
- **D2**: `MainsEditor` en el panel de cada persona que «Comió» (y bajo la casilla «también»), en unidad de ración cuando lo propuesto son unidades justas. Lo puro en `mealMains.ts` y el estado en `useMains.ts`. En «Sale del stock» las principales son de solo lectura y enseñan lo corregido.
- **D3**: PRD, plan movido a `completed/`, regla `consumo-y-plan.md` y párrafo en `DESIGN.md`.

## Desviaciones del plan
- El nombre y el campo van en la misma línea (la cantidad baja si no cabe), como en «Sale del stock».
- Los campos sin línea de stock (tanda, ración ya preparada, «a ojo») solo cuentan en las kcal y lo dicen; el plan solo preveía el caso de la tanda. Si todas coinciden, el aviso sale una vez.
- Una principal propuesta a 0 g conserva su línea (oculta hasta que se apunta algo), para que corregirla también reste del stock.
- La casilla «también» muestra su propio editor, porque sus líneas principales ya no se editan en «Sale del stock».
- Los macros se limitan a 0–20 000, el rango que admite `meal_logs`.
- La regla llama a esta parte «25D» (el plan decía «25C»). Las frases «La fase 25 lo pasa a por persona» ya no estaban.

## Validación
- Typecheck, lint (sin errores; los avisos son anteriores) y build en verde (precache 1349 KiB).
- Vitest: 201 ficheros, 3451 tests; cobertura 97 % de sentencias y 92 % de ramas.
- E2E `consumption` y `today`: 6 de 6, con una pila aislada en 613xx.
- pgTAP: no se ejecuta (sin cambios de SQL).
- Preview a 390 px, claro y oscuro, con la casa demo: una persona, dos, casilla «también», unidad de ración, error de cantidad y una confirmación real (la salida y las kcal corregidas, solo de esa persona).

## Revisión
- `/code-review high`: 4 hallazgos. Arreglados con test los 2 de esta parte (línea oculta a 0 g; tolerancia de las unidades justas). Quedan 2 sin arreglar (abajo).
- `/impeccable critique` de la confirmación (31/40, sin subagentes): 0 P0 y 0 P1.

## Producción
Nada: sin migración ni Edge Functions. Basta con fusionar (Vercel despliega).

## P2 de la fase, para el cierre de la ola E
De 25a:
- Con 4 o 5 opciones el desglose por persona de «Plan» crece mucho (un selector por persona lo evitaría).
- «Igual para los dos» no ofrece «Deshacer».

De 25b y 25c (límites conocidos):
- Dos ollas distintas en la misma comida confirmadas por separado: la segunda no se propone.
- Los avisos de la dieta de «Mi día» nombran a las dos personas.
- La barra inferior vuelve siempre a «Mi día».

De 25d:
- Tras corregir una principal no se ve la cifra propuesta ni se puede volver a ella.
- Al tocar el campo no se selecciona la cifra.
- La casilla sigue diciendo «comió lo del plan» aunque se corrijan sus cantidades.
- Ante una cantidad mal escrita salen dos avisos, y el máximo en unidades queda raro («De 0 a 571 Filetes»).

P3 y menores:
- 25a: los paneles por persona de «Plan» pesan más que la elección de la casa. 25c: tres del selector (ver `.impeccable/critique/`).
- 25d: «la tanda ya está hecha» sale junto a «Cocinas la tanda» (texto del plan); las kcal no se anuncian a lector de pantalla; dos principales del mismo alimento que sumen más de 100 kg avisan sin campo que corregir.
- Anteriores a la fase: `otherIntake` no limita los macros al tope de `meal_logs`; el E2E `today` con `SHOTS_DIR` falla al buscar el encabezado «Raciones» de un alimento (solo capturas).
