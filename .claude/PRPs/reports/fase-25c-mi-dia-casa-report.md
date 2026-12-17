# Informe: fase 25c «Mi día · Casa» y lo anterior por persona

Plan: `.claude/PRPs/plans/fase-25-plan-por-persona.plan.md` (parte 25c, tareas C1–C4). El plan sigue en `plans/` y el estado de la fase en el PRD no cambia: los cierra 25d.

## Hecho
- **C1**: `pendingMeals` por persona (`userIds`) y `withAutoAway` (registro «fuera» derivado por persona) en lugar de `autoAwayConfirmations` / `isAllAway`.
- **C2**: selector «Mi día · Casa» (`?vista=casa`) en «Hoy» y «Pendientes» (`useDayScope`, `ScopeSwitch`); «Ahora», resumen, tarjetas y recuento por quienes se ven.
- **C3**: confirmar con `?para=` y casilla «{Nombre} también: comió lo del plan».
- **C4**: rango y «Resolver las comidas pendientes del día» por persona (`?quien=yo` desde «Mi día»).

## Desviaciones del plan
- `?para=` admite también el id de una persona (no solo `yo`): lo usan «Cambiar» de un registro derivado y «Confirmar lo de {Nombre}».
- `hasResolvableMeal` exige `userIds` (sin él volvía el fallo de la 25b).
- No se crea `isAwayFor` (sin uso fuera de `pendingMeals`).
- «Pendientes»: «Por confirmar» pasa delante de «Avisos de la dieta» y en «Mi día» dice cuándo no falta nada (P1 de la crítica).
- «¿Congelas lo fresco?» no se ofrece si quien no se está confirmando aún puede comerlo.
- La ficha de cocina conserva la vista al volver.

## Límites conocidos (no bloquean)
- Dos ollas distintas en la misma comida confirmadas por separado: la segunda no se propone (de la 25b).
- Los avisos de la dieta de «Mi día» nombran a las dos personas (son de la casa, como dice el plan).
- La barra inferior vuelve siempre a «Mi día».

## Validación
- Typecheck, lint (sin errores; los avisos son anteriores) y build en verde (precache 1343 KiB).
- Vitest: 200 ficheros, 3418 tests; cobertura 97 % de sentencias y 92 % de ramas.
- E2E `today` (ampliado: «Mi día», «también» y «Casa»), `pending`, `consumption`, `plan` y `shopping`: 20 de 20, con una pila aislada en 603xx.
- pgTAP: no se ejecuta (sin cambios de SQL).
- Preview a 390 px (móvil), claro y oscuro, con `dani@demo.test` y `ana@demo.test`: «Hoy», «Pendientes» y la confirmación.

## Revisión
- `/code-review high`: 4 hallazgos, los 4 arreglados; los 3 de comportamiento y el de lectura con su test.
- `/impeccable critique` del selector (28/40, sin subagentes): 0 P0 y 1 P1, arreglado. Quedan 3 P3.

## Producción
Nada: sin migración ni Edge Functions. Basta con fusionar (Vercel despliega).
