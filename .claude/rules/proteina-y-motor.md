---
paths:
  - "src/lib/compensation*"
  - "src/lib/{lightDinner,thawedItems}*"
  - "src/pages/today/{substitutedDinner,useSubstitutedDinner}*"
  - "src/pages/today/{LightDinner,lightDinner,useLightChoice}*"
  - "supabase/migrations/*light_dinner.sql"
  - "src/pages/today/{useCompensation,compensationView,CompensationNotice,Lightened}*"
  - "src/lib/{dayPortions,dayView,dayMenu,dayWarnings,dayProjection,targetTolerance,freeMealIntake,optionSearch}*"
  - "src/lib/{protein,shake,mealAdditions}*"
  - "src/lib/{surplus,fitNow,horizonData}*"
  - "src/pages/today/{useFitNow,fitNow,FitNow}*"
  - "src/lib/{dishSolver,dishProportion,mainKinds,portionRounding,portionUnitFit}*"
  - "src/pages/today/{DaySummary,EatenBar,MacroBars,ProteinLowCard,ProteinSuggestions,AddedRows,ShakeActions,useAdditions,useDayPortions,DayWarnings}*"
  - "src/pages/profile/**"
  - "supabase/migrations/*{day_compensations,portions,peripherals,protein_min,meal_additions,shake_replaces,food_main_kind,dish_fixed}*.sql"
---

# Motor de cantidades, proteína, barras y batido

## Motor

- Redistribución: una comida recibe de las demás como mucho `MAX_RECEIVED_SHARE` (0,25) de su parte base por macro; lo recortado queda como `shortfall` (`capped`). Los fixtures «sin avisos» necesitan una comida fuerte.
- Periféricos con cantidad cuentan kcal (`countsKcal`); básicos no.
- Topes por tipo de alimento en `mainKinds.ts` (solo cliente). `portionRange`: `max` = el menor entre plato y alimento (`max_serving_g` sustituye al tope del tipo); `min` = el menor entre plato y tipo. Con unidad mayor que el tope se sirve una entera.
- Proporción fija (`dishes.fixed_proportion`, exactamente una principal): `proportionPlan` hace del plato una unidad. Límite conocido: en la confirmación, editar el líder no reescala seguidores.
- `dayWarnings` no avisa de hidratos que faltan (son margen): `shortfall` es solo de proteína.

- **Alimento suelto con papel** (`main_role` en `own_option_items`/`diet_option_items`, `DietItem.mainRole`): es una principal de su propio «plato» (share 100, `portionRange` del alimento) y sale de `fixedLines`. `MainPortion.loose`: no pesa en la olla. Su clave es `loose:<alimento>` (no el id de la fila, que cambia al sincronizar la opción); quien traduzca claves de `detail.mains` debe reconocerla.

## Barras de «Hoy»

- Escala fija (125 % del objetivo) con `zone`, `plan` rayado y `eaten`. La zona va por encima (usuario 1 quiere ese aspecto). **Sin raya de objetivo ni marca de mínimo, y sin escala variable** (descartadas).
- Zona = objetivo ± `TARGET_TOLERANCE_PCT` (5 %). La de proteína empieza en −`PROTEIN_BELOW_TARGET_PCT` (8 %) y pasarse cuenta como dentro. El porcentaje se compara redondeado.
- El tramo rayado y «plan N kcal» son `projectedDay` (`dayProjection.ts`): el plan con lo registrado en su sitio, redondeado a un decimal (#303). **No recalcula las comidas que quedan.**
- Cambiar de opción sí reparte el día: las kcal de cada opción y la línea «Para cuadrar el día» son `switchKcal.ts` (puro); la opción de antes solo vive mientras se mira el día (`useSwitchOrigins`). `expectedProtein` y `proteinForecast.forecastG` son `projectedDay(...).protein`: no calcular la previsión aparte.
- El mínimo de proteína (`proteinMinG`) es solo de referencia: «Hoy» y «Progreso» juzgan contra el objetivo −8 % (`lowProtein` en `foodProgress.ts`). Los batidos de un periodo salen de `countShakeDays`.

## Proteína y batido

- Un solo disparador, `proteinLow` (previsión bajo el objetivo −8 %): propone batido y, si no sirve, alimentos de casa (`proteinSuggestions`).
- En la tarjeta sale como una fila («Te faltan ~N g de proteína», con «Batido» a la derecha si hay dosis); al tocarla:
- En el aviso, la fila dice si con el batido «llegas al mínimo» (o «te acercas más») y lo de casa va bajo «Si no te apetece…», cada uno con lo que aporta y lo que seguiría faltando hasta el objetivo: no son equivalentes.
- Dosis (`shakeDose.ts`): de 5 en 5 g de polvo. El comodín del motor, y subirlo, entre 20 y 40 g de proteína (`shakeDoses`); el batido de rescate que acompaña a la comida, lo más cercano a lo que falta desde 10 g de polvo (`addShakeDose`). Con < 10 g por cubrir no se propone. Siempre en gramos. No hay dosis en el perfil (`shake_dose_g` sin usar).
- **Lo añadido (`meal_additions`) es plan de la persona y NO entra en `computeDayPortions`** (si entrase, bajaría las principales). Viaja en `DayPerson.additions`/`addedMacros`. Toda escritura llama a `markPlanChanged()`. Un batido por persona y día.
- **Añadir o sustituir (#364)**: `shakeReplaces(perfil, comida, añadido)` es lo único que lo decide: `meal_additions.replaces_meal` de esa comida y, si es null, `shakeReplacesMeal` del perfil (la preferencia); solo media mañana o merienda. No leer el perfil directamente. Los batidos nuevos guardan `true`/`false`.
- Las opciones y sus dosis salen de `shakeChoices.ts` (se prueban recalculando el día con `withShake` y midiendo con `projectedDay`), nunca de un componente. Sustituir solo se ofrece si deja < 5 g sin cubrir (aviso, tarjeta, «⋯», «Recalcular», «Mover»).
- `Appear` abre y recoge la fila del batido, los alimentos y el aviso; lo que ya está al montar no se anima.
- Sustituyendo (solo media mañana o merienda): el menú queda sin la opción; `DayPerson.planMenu` es el menú **sin** sustituir y es el que hay que dar al motor al recalcular (no `menu`). Para un plato que sí se come ahí, `withoutShakeSwap`.
- La comida del batido es `shakeMealOf(perfil, añadido)`; como decide qué se sustituye, compra y `meal_needs` también cargan `meal_additions`. Se puede mover entre media mañana y merienda, con «Deshacer».
- **El batido solo cuenta si se marca**: la automática no lo apunta; `detail.lines['shake:<alimento>:<persona>']` se guarda siempre (0 = no tomado); «sin marcar» (`unmarkedShake`) se suma a la previsión y se enseña aparte. Los avisos repiten `shakeLogged` en SQL (ver `notificaciones.md`).
- `proposed` marca los batidos nacidos de una propuesta; solo esos ofrecen «Recalcular», nunca en silencio. Si la comida del batido es libre, cae a la otra o se crea como comida propia del día (`shakeCreatedMeal`).
- Media de 7 días (`proteinWeek.ts`): solo días completos.

## «Qué encaja ahora» (issue 117)

- Solo hoy y por persona: previsión (`projectedDay`) con proteína bajo su margen o kcal `below`; con kcal `above` no hay nada. Botón en la tarjeta de «Hoy» y hoja inferior; en el aviso de proteína las propuestas sustituyen a la lista «Aun así faltan» (sin ellas, el aviso queda como estaba).
- Lo que sobra (`surplus.ts`): stock menos lo que `computeNeeds` reserva a **toda la casa** de hoy a hoy + 7, más los añadidos sin confirmar y lo que cubre un equivalente aceptado. «A gusto» = reservado entero; fuera «hay / no hay», básicos, productos de casa, el batido de la persona y lo abierto caducado. El congelado cubre reservas pero no se ofrece (salvo `thawNeeded=false`).
- Candidatos: solo lo que las dietas (con opciones propias) usan en desayuno, media mañana o merienda, o ya comido suelto (añadidos, puntuales). Nunca carne cruda ni arroz seco porque haya en casa.
- Si falta proteína, solo fuentes de proteína (`proteinSource.ts`: ≥ 35 % de las kcal y ≥ 8 g/100 g), también en «También sobra» y en «Aun así faltan» (`proteinSuggestions`, que además pide ≥ 12 g/100 g). Si solo faltan kcal, vale cualquier candidato. Sin ninguno, no se propone nada.
- Cada propuesta cabe sola (`fitNow.ts`): hasta 2 unidades o 20–250 g de 10 en 10, sin pasar lo que sobra, el tope de ración ni las kcal hasta +5 %.
- Aceptar = comida puntual guardada y confirmada (sale del stock); «Deshacer» la borra. `horizonData.ts` es la carga compartida con `syncMealNeeds`.
- Se carga solo al salir el aviso o abrir la hoja; `FitNowContext` en `TodayPage` (sin él, todo como antes).

## Aligerar un exceso (issue 108)

- Se ofrece con la previsión neta > 10 % sobre el objetivo (15 % con algo estimado). Recorta primero las principales de hidrato (por papel, no por los macros del alimento: las lentejas de un guiso son hidrato) y las de proteína solo con lo que sobre del objetivo; nunca agranda, ni toca líneas fijas, batido ni lo añadido. La merienda puede desaparecer.
- Lo aceptado vive en `day_compensations` (RLS estrictamente propia) y lo aplica `buildDayView` (`compensationApply.ts`): Hoy, olla, confirmación, auto-confirmación, avisos, compra y MCP no calculan nada aparte. `view.uncompensated` es el día sin aligerar. De las demás personas solo llegan comida y gramos (RPC `lightened_meals`).
- Quien cargue un `DayData` debe traer `fetchCompensations`, y fallar si falla: sin ellas se apuntarían las cantidades originales.
- En Hoy: el aviso va encima de la primera comida que queda; la merienda quitada sin batido ni añadidos es `DroppedMealCard` (no se confirma desde la tarjeta, solo «Otra cosa» o «Fuera»). «antes N g» y «Volver a lo normal» solo para quien se aligeró.
- Cena ligera (169, `lightDinner.ts`): solo si tras recortar todo el día sigue por encima. Es una opción del menú sustituida (id `light-dinner:<usuario>`, principales «sueltas»), así que confirmar, auto-confirmar, MCP e historial no tienen camino aparte; se guarda en el mismo jsonb (`light`) y llega a los demás por `lightened_meals` sin cifras.
- Stock libre (#274, `lightDinnerStock.ts`): `DayView.reserved` es lo que el plan pide de hoy al domingo (`computeNeeds` sobre `loadShoppingStatic` de la semana, más básicos, cenas ligeras aceptadas y el batido y lo añadido de la cena que se sustituye). Lo carga `useReservedStock` solo con exceso, en «Hoy» y «Pendientes»; `undefined` = sin cena ligera, `null` = en camino y la propuesta espera. Quien pida una propuesta desde otro sitio (MCP, cron) tiene que rellenarlo.
- Elegir la cena ligera (#274, `lightDinner.ts`): una sola lógica. `lightDinnerChoices` da las propias que caben y las montadas, ordenadas y sin repetir alimentos; `proposeLightDinner` es la primera. Los roles salen del nombre (verdura, fruta, lácteo dulce, pan…): un alimento nuevo que no salga se arregla en esas expresiones. `lightDinnerOffer(...).compose(cena)` recompone la propuesta con la elegida; la elección vive en `useLightChoice` (memoria de la pantalla) y solo se guarda `light = {name, items}` al aceptar. Al editar, el tope es `freeGrams`, no las kcal.
- Compra: la cena sustituida cuenta como no comida (`asDropped`, nunca pide más); `meal_needs` la cambia por los alimentos ligeros (`compensationNeeds.ts`). «Ya descongelado» sale de movimientos congelador→fuera de los últimos 3 días. La marca `own_options.light_dinner` se escribe aparte de la RPC (clientes viejos no la borran).

## Sección «Perfil» (#186)

- `ProfileForm` enseña los grupos de `profileGroups.ts` y abre uno cada vez, partiendo de lo guardado; guardar manda siempre el `Profile` entero (en Recomendado, con los valores vigentes), sea cual sea el grupo.
- El aviso de basal (solo Manual) sale al guardar «Objetivo» y, desde otro grupo, solo si ese cambio mueve las kcal o el basal.
- Un perfil nuevo no ofrece modo ni comidas: nace en Recomendado. En E2E, `createManualProfile` y `saveProfileGroup` (`e2e/helpers.ts`).
- Resumen en «Casa» (#227): `DaySummary` con `folded` solo con dos o más personas; `TargetRow` y `FoldedRow` comparten `useTargetFigures` y `RowHead`.
- Perfil (#233): «Cómo sale» empieza plegado; «Cambiar objetivo» usa `ProfileFormHandle.openGoal()`; el primer uso está en `FirstSteps`.

## Medidas imposibles (#334)

- `measureCoherence.ts`: lo imposible (grasa + agua > 100 %, músculo + grasa + hueso > peso + 2 %) lo rechaza `validateMeasurement`; un salto grande (peso o músculo > 10 %, grasa > 8 puntos, contra la anterior de menos de 90 días) solo avisa y se guarda al repetir (`useJumpConfirm`). Toda pantalla nueva que guarde medidas usa las dos cosas. No hay restricción en la base de datos: las filas antiguas incoherentes siguen editables tras corregirlas.
