# Informe de implementación: Fase 50 · Comer fuera, estimado con IA

## Resumen
En una comida «Fuera» o libre, la persona escribe lo que comió, pulsa «Calcular» y obtiene kcal y macros editables que
sustituyen a ligera/normal/copiosa. Solo Gemini en tramo gratuito (Flash Lite y reserva `gemini-3.6-flash`), con ruta manual
«Tengo foto» por la app de Gemini. Confirmar nunca depende de la IA.

## Tareas
| # | Tarea | Estado | Notas |
|---|---|---|---|
| 1 | `_shared/mealEstimate.ts` (contrato, prompt, parseo, cadena de modelos) | Hecha | Codex; revisada y corregida (sufijo del prompt, `finishReason` ≠ STOP) |
| 2 | Migración `meal_estimate` + pgTAP | Hecha | columnas, CHECK, `confirm_meal_core`, cuota `claim/finish` |
| 3 | Edge Function `meal-estimate` | Hecha | probada solo con `GEMINI_FAKE=1` |
| 4 | Cliente: `mealEstimate*`, `mealLogs`, `freeMeal`, `mealConfirmationText` | Hecha | |
| 5 | UI: `EatOutEstimate`, `EatOutPhotoSteps`, `ConfirmMealForm`, `FreeMealSizes`, `ConfirmedMeal` | Hecha | copia del boceto aprobado |
| 6 | E2E, reglas por área, PRD | Hecha | |

## Validación
| Nivel | Resultado |
|---|---|
| typecheck | limpio |
| lint | 0 errores (avisos previos ajenos) |
| `npm test` / cobertura | 285 ficheros, 4641 tests; sentencias 97,11 %, ramas 92,45 %, funciones 97,44 %, líneas 98,59 % |
| pgTAP (pila aislada) | 49 ficheros, 1355 tests OK |
| build | OK |
| E2E `consumption.spec.ts` | 12/12 en serie (con 2 workers un test ajeno falló una vez por contención y pasó solo) |
| Función con `GEMINI_FAKE=1` | 370 kcal con 7 palabras; 404 hogar ajeno; 400 texto vacío |

## Desviaciones
- «Quitar» deja el texto en el borrador guardado (el plan decía borrarlo): el texto se conserva a propósito al volver a tamaños.
- «Ya apuntada» en «Hoy» reutiliza `ConfirmedLines`/`ConfirmedRows` (kcal estimadas en negrita y nota debajo), no la tarjeta `.done` del boceto.
- No se ejercitó el camino sin `GEMINI_FAKE` (claim/finish + Gemini real): no se hicieron llamadas reales.

## Revisión
- `/code-review high`: 1 fallo real corregido con test (el borrador de quien dejaba «Fuera» seguía forzando «Fuera» al reabrir); 2 notas sin cambio.
- Revisión visual (390 px, claro y oscuro): sin solapes ni recortes; aplicados P1 (kcal estimadas en negrita, cabecera sin «≈») y P2 (token `rounded-control`, ocultar extras al calcular, prompt más alto).

## Producción
Migración `meal_estimate` con `apply_migration` (y `list_migrations`) → `npx supabase functions deploy meal-estimate` → fusionar.
`GEMINI_API_KEY` ya existe; no hay secretos nuevos.
