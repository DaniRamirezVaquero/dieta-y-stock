# Hallazgos: Resolver varios días (fase 2)

Fuentes, las dos en modo solo lectura:
- **B**: critique de las pantallas (Sonnet, 390 px).
- **C**: `/code-review high` (Sonnet). Sin CRITICAL ni HIGH. El SQL de `resolve_meals` está bien (seguridad, atomicidad, grants), y el `add value` se puede aplicar dentro de `begin/commit`.

## Aplicar (D)

### Lógica y robustez (C)
| # | Grav. | Qué | Dónde | Arreglo |
|---|---|---|---|---|
| 1 | Media | `rangeDates('', hasta)` da `[]` y no `null`. Al borrar «Desde», la pantalla se queda en «Calculando las comidas…» y `loadRange(h, [])` lanza | `mealRange.ts:19` | Validar que las dos fechas sean ISO válidas; si no, `null`. Test |
| 2 | Baja | `loadRange(...).then` sin `.catch`: un rechazo deja la carga infinita | `ResolveRangePage.tsx:61` | `.catch` → estado `failed` con «Reintentar». Test |
| 3 | Baja | El aviso de `location.state.notice` reaparece al recargar o volver atrás | `PendingPage.tsx:112` | Leerlo una vez y `navigate(location.pathname, { replace: true, state: null })`. Test |
| 4 | Baja | «Hoy» del cliente sale de la hora del dispositivo y el de la RPC, de Madrid. Con el móvil en otra zona (viajando), el lote entero da `invalid_range` | `ResolveRangePage.tsx:49` | Helper `todayInMadrid()` (`Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' })`) para `max` y `rangeDates`. Test |
| 5 | Baja | `setAwayRange` no valida (fechas pasadas, más de 31 días) | `plan.ts:104` | Validar dentro: fechas ≥ hoy y 1–31 días; si no, `failure`. Test |
| 6 | Baja | Faltan tests de fecha vacía y de `loadRange` que rechaza | `ResolveRangePage.test.tsx` | Añadirlos (cubren 1 y 2) |

### Pantalla (B)
| # | Grav. | Qué | Dónde | Arreglo |
|---|---|---|---|---|
| 7 | Alta | El aviso «N comidas marcadas…» al volver a Pendientes solo lo oye el lector de pantalla (`sr-only`) | `PendingPage.tsx:125` | Mostrarlo también en pantalla, con la banda de aviso de `DESIGN.md` (tokens de éxito o neutros). El `role=status` sigue siempre montado |
| 8 | Alta | Una comida «Sin registrar» parece confirmada (mismo `CircleCheck`), y el resumen «Comido 450 kcal» no avisa de que hay comidas que no cuentan | `MealToggle.tsx:38`, `MealConfirmation.tsx:88`, `DaySummary.tsx` | Icono `CircleDashed` y etiqueta «Sin registrar» en la tarjeta plegada (`text-muted-foreground`). En `DaySummary`, si alguna confirmación del día tiene un log `unrecorded` de esa persona, añadir la nota «N comidas sin registrar no cuentan». Tests |
| 9 | Media | Los textos de ayuda son circulares y no dicen que el stock no se toca | `ResolveRangePage.tsx:22-26` | Una pista por estado: «Fuera: cuenta lo planificado.» / «Saltadas: no comisteis; cuenta 0 kcal.» / «Sin registrar: no sabéis qué comisteis; no cuenta.». Una vez, bajo el selector: «No cambia el stock.» |
| 10 | Media | El botón «Marcar 19 comidas» no dice qué se marca ni qué días | `ResolveRangePage.tsx:145` | Resumen con fechas: «19 comidas del 14 al 20 nov (7 días) · 2 ya estaban confirmadas». Botón con el estado: «Marcar 19 comidas como fuera / saltadas / sin registrar». Se mantiene «Fuera» como estado inicial: es el caso del viaje |
| 11 | Media | Un solo mensaje para tres errores distintos, sin estilo de error, y «Hasta» sin `min` | `ResolveRangePage.tsx:33,87,117` | Mensajes por causa: «"Desde" va después de "Hasta".», «Como mucho 31 días.», «No puede incluir días futuros.», «Elige las dos fechas.». En `text-destructive`, con `role=alert`, y `min={desde}` en «Hasta». `rangeDates` puede devolver la causa (`{ dates } \| { error }`) |
| 12 | Media | «Fuera varios días» queda al final de Plan y su panel se abre fuera de la vista. «Marcar fuera» y «Quitar ausencias» tienen el mismo peso | `AwayRange.tsx:66,91-97` | Al abrir, `scrollIntoView({ block: 'nearest' })`. «Quitar ausencias» pasa a botón `ghost` aparte, bajo una línea divisoria |
| 13 | Media | En `AwayRange`, «Hasta» empieza vacío y el error solo sale al pulsar | `AwayRange.tsx:30,50` | «Hasta» empieza igual que «Desde» (y lo sigue mientras nadie lo toque). Si hay error, llevar el foco al campo |
| 14 | Baja | «Marcar el día entero…» es un `ghost` poco visible y promete un diálogo que no hay | `TodayPage.tsx:192-197` | Texto «Resolver las comidas pendientes del día», sin «…», en `outline`. Con `desde === hasta`, el título de `ResolveRangePage` pasa a «Resolver el {día}» |

### E2E (C)
| # | Grav. | Qué | Dónde | Arreglo |
|---|---|---|---|---|
| 15 | Media | `today.spec` y `plan.spec` fallan desde `108614d` (20-11) según la hora o el día: solo se abre la tarjeta de «Ahora» | `e2e/today.spec.ts:138-141`, `e2e/plan.spec.ts` (6b) | `today`: `page.clock.setFixedTime(new Date(\`${today}T20:00:00\`))`, como `consumption.spec.ts:48`. `plan` 6b: abrir la comida con `?comida=` o desplegar la tarjeta antes de comprobar. Los dos tienen que pasar a cualquier hora |
| 16 | Baja | `meal_plan_rls.test.sql` (63–64) cuenta toda la tabla y falla con datos de los E2E | `supabase/tests/meal_plan_rls.test.sql` | Filtrar los recuentos por la casa del test, como se hizo en `diet_week_shifts` |

## Anotar (no se hace ahora)
- Una comida ya cerrada y pasada sigue enseñando los avisos de stock de hoy y los gramos planificados. Pasa con todas las confirmadas, no solo con las de esta fase. Queda para el refinamiento de «Hoy» («Contraer las comidas ya resueltas»).
- El foco se queda en `BODY` al cambiar de ruta: es de toda la app.
- Contraste del botón deshabilitado en oscuro: es un token global.
- Subir la tarjeta «¿Varios días sin apuntar?» en Pendientes: está bien tras «Por confirmar».
