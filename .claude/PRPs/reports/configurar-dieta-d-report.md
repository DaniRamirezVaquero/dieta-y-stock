# Informe de implementación: Configurar la dieta, parte D (fase 21, última)

## Resumen
- **D1**: la confirmación dice «para los dos» (o «para N») en las cantidades sumadas.
- **D2**: columna `diets.breakfast_drink_chosen` (migración `20261130120000_diet_drink_chosen.sql`): «Sin café» y «Sin leche» ya no se confunden con «sin elegir», ni al volver a «Elige tus opciones» ni al importar la siguiente dieta.
- **D3**: en dietas de varias semanas, los almuerzos y cenas se pliegan por semana y el texto dice «una por comida».

La fase queda cerrada: PRD `complete`, plan en `plans/completed/` y notas en `.claude/rules/`.

## Validación

| Comprobación | Resultado |
|---|---|
| `db:reset` + `db:test` | 795 pruebas pgTAP en verde (6 nuevas) |
| `db:types` | Solo añade la columna |
| `typecheck`, `lint` | En verde (quedan avisos de lint que ya existían) |
| `test:coverage` | 2822 pruebas; líneas 98,7 %, ramas 91,8 %. Todas pasan con `--testTimeout=30000`. Con el límite normal de 5 s fallan algunas sueltas según la carga de la máquina: 10 de «crear sin salir» e importación caducaron en una pasada, y en la última falló solo una de `TodayPage.test.tsx` («solo una vez», fichero no tocado; pasa 3 de 3 a solas) |
| `build` | En verde (precache 1251 KiB) |
| E2E dietas, consumo, pendientes, compra, Hoy, plan y stock | 28 pasan; fallan las 2 de «un alimento sin datos se completa con Gemini» (el `edge_runtime` local está parado, exit 255; no se ha tocado) |
| `diets-upload.spec.ts` | **No ejecutado** (necesita la misma función local; la parte D no la toca) |
| Preview 390 px, claro y oscuro | Confirmar con «para los dos» y sin él con una persona fuera; opciones con semanas plegadas, abiertas, foco visible y guardado; sin errores en consola |
| `/impeccable critique` | 31/40, detector sin hallazgos; en un solo contexto, sin subagentes |

La base local se reseteó (había aviso previo; ninguna otra sesión estaba en marcha) y quedó una dieta «Plan semanal preview» en la casa demo. Se arrancó Docker Desktop.

## Desviaciones del plan
- **«Para los dos» cuenta quién entra en cada cantidad**, no siempre los comensales: el plan pedía `diners = eaters.length` en todas las líneas, pero así el batido de una persona (o sus principales, si la otra no tiene objetivo) salía «para los dos».
- **La bebida importada solo se da por elegida si viene de una dieta anterior o está completa** (café y leche por nombre). Con el catálogo inicial (hay «Café», no «Leche Puleva Omega 3») quedaba fijado un «Sin leche» que nadie eligió.
- `needsDrinkProposal` mantiene «sin café ni leche guardados» además de «sin elegir» (el plan quitaba toda la condición): evita proponer encima de la bebida de una dieta importada por el cliente anterior. La condición «todo marcado» sí se quitó.
- Plegable: se reutiliza `FoldSection` (movido de `pages/shopping` a `components`) en lugar de añadir `Collapsible`. Dentro de una semana, las comidas son filas separadas por líneas, no tarjetas dentro de tarjetas; el nombre accesible conserva «Semana N».
- «N sin elegir» sale de lo guardado (bloques con más de una opción marcada).
- El test «al guardar con un pendiente en la 2, se abre la 2» es de componente: en la interfaz un almuerzo o cena siempre tiene un radio marcado, así que ese error no se puede provocar.
- E2E nuevo en `diets.spec.ts` para «Sin café / Sin leche».

## Revisión (`/code-review high`)
5 hallazgos, 3 arreglados con su test («para los dos» en líneas de una persona, propuesta a medias fijada como elección y propuesta encima de una bebida guardada). Quedan dos menores:
- Si falla la relectura tras guardar, «N sin elegir» no baja hasta recargar.
- La apertura de una semana por error es una defensa sin camino desde la interfaz.

## Pendiente
- «14 sin elegir» convive con la primera opción ya marcada y no baja al elegir hasta guardar (lo que pide el plan).
- Una dieta guardada «Sin café» y «Sin leche» **antes** de la migración queda «sin elegir» y se le propone la bebida una vez más.
- No se ha medido el criterio «elegir opciones en < 3 min».

- `TodayPage.test.tsx` «con «comida» en la dirección…» es inestable con la batería completa (no es de esta parte).

## Despliegue
1. `apply_migration` con nombre **`diet_drink_chosen`** en producción, **antes** de fusionar (el cliente nuevo pide la columna: sin ella no carga ninguna dieta, ni «Hoy» ni «Plan»).
2. Comprobar con `list_migrations` y, en «casita», `select name, breakfast_drink_chosen, breakfast_coffee_food_id, breakfast_milk_food_id from diets`: las que tienen café o leche quedan elegidas. Si alguna tiene café y **no** leche sin que nadie lo quisiera, elegir la leche en «Elige tus opciones».
3. Fusionar. Sin Edge Functions.
