# Informe: cierre de diseño de la ola E (fases 25 y 27)

Rama `claude/cierre-ola-e-ebde16`, PR `fix(ui): close wave E design pass`. Sin migraciones ni Edge Functions: basta con fusionar.

## Qué se revisó
- Fase 25: elegir opción por persona en «Plan», confirmación por persona, «Mi día · Casa», pendientes y «Lo que comí».
- Fase 27: días que repiten otros en la revisión de la importación y «Copiar de…» en la ficha de la dieta.
- Fuentes: los P2 apuntados en los informes 25d y 27, y las críticas anteriores de `.impeccable/critique/`. La comprobación visual se hizo en la preview a 390 px (oscuro, que es el tema del navegador de la preview) sobre «Plan» y «Lo que comí». El modo claro y la revisión de la importación se comprobaron solo por tests (no hay un JSON de dieta con huecos a mano en la casa demo).
- Las críticas y auditorías se han hecho en un solo contexto, sin subagentes: sin puntuación nueva; los P2 salen de la lista de los informes.

## Aplicado (con test)
| Origen | Cambio |
|---|---|
| 25d | Al enfocar el campo de una principal se selecciona la cifra. |
| 25d | Tras corregir, «Volver a N g» devuelve la cifra propuesta. |
| 25d | La casilla «también» deja de decir «comió lo del plan» si se corrige algo suyo («comió lo corregido»). |
| 25d | Una cantidad mal escrita da un único aviso a la vista (el del campo queda para lectores de pantalla); unidad en minúscula («De 0 a 571 filetes»). |
| 25a | «Igual para los dos/todos» ofrece «Deshacer» (restaura lo que cada uno comía). |
| 27 | La copia de la revisión nombra la semana de destino. |
| 27 | «La semana N viene vacía» cuando faltan los siete días. |
| 27 | «Deshacer» de la copia en la revisión (solo mientras el borrador no cambie por otro lado). |
| 27 | El panel «Copiar de…» titula sus casillas («Qué copiar»). |

## No aplicado (necesita diseño o decisión de producto)
- 25a: con 4–5 opciones el desglose por persona crece mucho; un selector por persona cambia el patrón de «Plan» (decisión de producto: radios o selector).
- 25b/c: dos ollas distintas en la misma comida confirmadas por separado (la segunda no se propone); es límite de lógica de la tanda, no de diseño.
- 25c: avisos de la dieta de «Mi día» nombran a las dos personas, y la barra inferior vuelve siempre a «Mi día» (decisión de navegación).
- 27: aire de la tarjeta de «Plan» al enlazar «Copiar de…» (P3).
- P3 de 25d (kcal sin anunciar a lector de pantalla, «la tanda ya está hecha» junto a «Cocinas la tanda», más de 100 kg sin campo que corregir) y los anteriores a la fase (`otherIntake`, E2E con `SHOTS_DIR`): sin tocar.

## Validación
- Typecheck, lint (0 errores; avisos anteriores) y build (precache 12 entradas, 1361 KiB) en verde.
- Vitest: 202 ficheros, 3492 tests; cobertura 97,3 % de sentencias y 92,6 % de ramas.
- E2E `plan`, `today`, `consumption`, `pending` y `diets` (workers=2, Supabase local sin Edge Functions): 20 de 22. Los 2 fallos son «un alimento sin datos se completa con Gemini» (`diets.spec.ts:139`, móvil y móvil oscuro): llama a la Edge Function `diet-import-chunk`, que esta pila no sirve; no toca nada de esta rama.
- pgTAP: no se ejecuta (sin cambios de SQL).
- `/code-review high`: 2 hallazgos, ambos aplicados con test o cubiertos por los existentes: aviso del campo oculto en todas las cantidades malas (ahora solo en la primera, con test) y «Deshacer» de «Igual para los dos» obsoleto tras cambiar la opción de la casa (ahora atado a ella).

## Delegación
Nada delegado a Codex ni a Gemini: los cambios eran pequeños y de UI, y leer los informes salía más barato directamente.
