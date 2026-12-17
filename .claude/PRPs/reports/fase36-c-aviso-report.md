# Informe: Fase 36 C — aviso del día, «Añadir batido» y sugerencias

## Resumen
Tabla `meal_additions` (migración `20261213160000_meal_additions.sql` + pgTAP) y su capa de datos; lo añadido es plan de la persona y no entra en el motor (`DayPerson.additions`/`addedMacros`). Previsión de proteína (`proteinForecast.ts`), sugerencias (`proteinSuggestions.ts`, Codex) y UI en «Hoy», «Pendientes» y la confirmación.

## Validación
Typecheck, lint (sin errores), tests unitarios y cobertura ≥ 80 %, `db:test` (13 pruebas de la tabla), build, E2E today/consumption/pending en ambos proyectos (16/16).

## Desviaciones
- La fase 36 no se cierra en el PRD ni se archiva el plan: la parte D sigue pendiente; queda `in-progress` con A, B y C hechas.
- El aviso sin batido que subir solo sale si hay una sugerencia concreta que añadir (si no, no hay acción).
- Capturas: aviso con «Subir el batido» y comida con el batido; las escenas de sugerencias y de propuesta de batido nuevo no se capturaron (necesitan stock y un perfil sin comodín).

## Revisión (`/code-review high`)
Arreglado con test: un batido repetido en la misma comida sumaba la dosis (ahora «Ya hay un batido ese día»); el fallo de «Deshacer» se mostraba como nada (ahora avisa y deja reintentar). Pendiente (nit): doble batido si el comodín cambia de comida después de añadir uno.

## Producción
Aplicar la migración `meal_additions` (`apply_migration`) antes o al fusionar.
