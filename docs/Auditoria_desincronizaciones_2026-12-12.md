# Auditoría de desincronizaciones — 12-12-2026

**Qué se buscaba.** El patrón del caso detectado hoy: la barra de proteína de «Hoy» contaba la estimación del almuerzo libre pendiente (plan 148 g) y el aviso de previsión la excluía («te quedarás en 87 g», objetivo 155 g; la diferencia era el almuerzo libre, 61 g). Dos partes que miran lo mismo con referencias distintas, por haberse construido en fases distintas. Usuario 1 pidió buscar más casos del mismo patrón en toda la app.

**Método.** Cinco frentes en paralelo sobre `master` (solo lectura): A) objetivo/macros/previsión/comidas libres; B) plan/porciones/confirmaciones/fechas; C) stock/compra/descongelación; D) MCP frente a la app, notificaciones y medidas; E) catálogo y cruce con PRD/backlog. Cada hallazgo confirmado tiene evidencia de código de ambos lados (fichero y función).

**Limitación.** GitHub devolvió HTTP 429 a mitad de los frentes A y E. A leyó enteros 9 ficheros (`targets`, `nutrition`, `proteinForecast`, `proteinSuggestions`, `dayWarnings`, `dayProjection`, `planCoverage`, `targetTolerance`, `mealIntake`); E leyó `foods`, `dishes`, `diets`, `foodData`, `foodDefaults`, el backlog y la PRD. Quedan sin revisar directamente, entre otros: estimación IA de comida fuera y su relación con `AWAY_FACTOR`, `shakeDose`, proteína semanal, `activity.ts`, rangos de plato/comida, consumidores en páginas/componentes (donde puede haber cifras calculadas en pantalla, p. ej. la zona sombreada de la barra), Mercadona/Open Food Facts/ticket, ficha de cocina y hoja de nevera. Esos conceptos **no** deben darse por «sin hallazgos»; conviene una segunda pasada cuando se levante el límite. B, C y D completaron su cobertura (B reanudó tras el 429 a ritmo lento).

**Resultado en una frase.** El patrón no es un caso aislado: hay **30 desincronizaciones confirmadas** (tras deduplicar solapes entre frentes) y una veintena de riesgos latentes. La buena noticia: los motores centrales suelen ser únicos (`computeDayPortions`, `computeNeeds`, `targetFor`, `plannedMealMacros`, `intakeFor`); las divergencias viven en los bordes: qué inputs recibe cada consumidor, qué exclusiones aplica cada aviso, y definiciones reimplementadas en SQL/Deno o en la pantalla de al lado.

---

## Tabla resumen — confirmadas, por gravedad

Gravedad: **P** = se ve en pantalla / contradicción visible · **S** = afecta a compra, stock o a lo que se apunta · **I** = solo interno. «Previsto» = ya cubierto por una fase pendiente o mejora del backlog (ver cruce al final).

| # | Hallazgo | Grav. | Previsto |
|---|---|---|---|
| 1 | Previsión de proteína excluye la libre/fuera pendiente; la barra/proyección la incluye (tres referencias para la misma comida) | P, S | Prompt dado hoy; sin fase |
| 2 | `confirmStarted` usa la hora por defecto, no el horario personal: libre/fuera cuenta como comida a otra hora de la pintada y de la auto-confirmación | P, S | No |
| 3 | Descongelar se apaga con *cualquier* cantidad fuera del congelador, no con la que cubre la necesidad (cliente y SQL) | P, S | No (la 61 es el culillo) |
| 4 | Los gramos que se suben para avisos ignoran platos preparados y confirmaciones por persona: avisos de descongelar falsos o que desaparecen para los dos | P, S | No |
| 5 | Comensales de la olla: los macros reparten entre quien no come (o sin objetivo); la ficha y la compra cuentan otra población | P, S | No |
| 6 | Lo añadido a mano (batido añadido, alimento proteico) no existe para la compra ni para `meal_needs`: se descuenta al confirmar pero no se compra | S | No |
| 7 | Estimación de fuera/libre con otra fórmula que la parte que el motor reserva a esa comida | P | No |
| 8 | Necesidad de una tanda atribuida al día de comer, pero se cocina y se gasta el día de cocinar: la compra llega corta sin verse | S | No |
| 9 | Lista de una semana futura descuenta el stock de hoy sin descontar lo que se comerá antes | S | No |
| 10 | «Hay / no hay» sin fila: tres definiciones (app: no hay; SQL: no falta; MCP: invisible) | P, S | No |
| 11 | Alimentos hay/no hay con gramos fantasma del ticket que nadie gasta y Stock enseña dos veces | P, S | No |
| 12 | Tandas: raciones y frontera nevera/congelador calculadas de dos maneras (Plan vs confirmación) | P, S | No |
| 13 | Actividad medida: se mezclan dos definiciones de kcal activas en la misma media, y la tarjeta de Health Connect usa otra | P | Parcial: mejora 11, fase 43 |
| 14 | Kcal guardadas pueden contradecir los macros y cada vía de entrada aplica una política distinta (manual guarda, IA descarta en silencio) | P, S | Mejoras 7 y 21 (parcial) |
| 15 | Alimento con macros parciales: callejón sin salida (tres definiciones de «tiene macros») | P | No |
| 16 | Avisos de stock de una comida no saben de tandas cocinadas ni de cobertura por preparados | P | No |
| 17 | El «pack» de la asignación/culillo no es el pack del resto de la app (ignora el envase de Mercadona) | P, S | No (arreglo de una línea) |
| 18 | En «weekly», el sobrante de stock pasa a la semana siguiente pero el sobrante comprado no: se compra de más | S | No |
| 19 | Extras de compra: desaparecen en silencio si hay stock, semana equivocada en alcance dieta, sin pack de Mercadona | P, S | Parcial: fase 55b |
| 20 | «Dónde guardar» propone según el primer uso del plan, no según el primer uso que esa compra cubre | S | Mejora 12 (parcial) |
| 21 | Tres definiciones de «unidad de compra/pack» según la pantalla | P, S | Parcial: fases 34/49/55 |
| 22 | Dieta vigente: `dietTimeline` ignora `firstMeal`; el menú no (compra trata la dieta nueva como vigente antes de que sirva comidas) | S | No |
| 23 | Copiar semana reescribe el pasado; «toda la semana» y la compra no | P, S | Mejora 8 (parcial) |
| 24 | Opciones marcadas en almuerzo/cena: el editor asume una, el resolutor admite varias (guardar elecciones borra opciones) | P | No |
| 25 | Turno de opciones ligeras anclado al inicio de la dieta, no a la rotación ni a las ocurrencias del bloque | P, S | No |
| 26 | Sustitución de alimento con redondeo propio que ignora paso por categoría, unidad y rango | P, S | No |
| 27 | Límites de porción asimétricos: el mínimo del plato se pierde; las unidades pueden salir del rango | P | Mejora 13 (parcial) |
| 28 | Mismo alimento, distinto significado dentro de un plato y como alimento suelto (rol, `countsKcal`, rango se pierden al partir) | S | Fase 53 (sin prueba de equivalencia) |
| 29 | Unidad de ración/compra referenciada por nombre al guardar, aunque el resto usa IDs | S | No (la 55 no lo exige) |
| 30 | MCP: `planificado` puede no cuadrar con la previsión ni con la suma de comidas; confirmaciones huérfanas cuentan en «comido» pero no se ven; `mi_perfil` no permite reproducir el objetivo | P (agente) | No |

Además, un paquete de **avisos de proteína con puertas y umbrales distintos** (mismo cálculo, tres puertas; umbral según estado del batido y comida que quede; tres tolerancias 5,5 %/10 %/20 %) que se detalla en el hallazgo 1 y en §2.

**Riesgo latente mayor:** el despliegue del MCP es manual y sin huella de versión. Hoy da las mismas cifras porque importa `src/lib`; tras el primer cambio de cálculo sin `npm run mcp:deploy`, divergirá en silencio y ni Claude ni Muse podrán detectarlo.

---

## 1. Detalle de confirmadas (1–10)

### 1. Previsión de proteína vs barra/proyección: tres referencias para la comida libre pendiente
- **0 g:** `proteinForecast.ts:31-40` (`isPending`) exige `!entry.isFree`, opción no nula y no estar fuera. `stillToEat` solo suma esas comidas. De ahí salen `expectedProtein`, `proteinForecast`, el aviso de proteína baja y, vía `dayWarnings.ts:92`, también el aviso «te faltan N g» de hoy.
- **Su parte del objetivo (×1,0):** `dayProjection.ts:11-14` (`wholeDayPlan`) suma las libres con `plannedMealMacros` (`mealIntake.ts:15-24`, reparto del objetivo según `mealWeight`). Es la barra de Hoy y la `prevision_fin_del_dia` del MCP.
- **Parte × factor de tamaño:** `mealIntake.ts:64-69` (`intakeFor`) al registrar: `AWAY_FACTOR = {light: 0.75, normal: 1, heavy: 1.5}`.
- Hay además un **salto temporal**: en cuanto la libre «empieza» (`confirmStarted`) pasa de contar 0 a contar su parte normal en `eatenOn`, sin que el usuario haga nada. Antes de esa hora su proteína no está ni en comido ni en pendiente.
- **Fuente única:** que la previsión de proteína se derive de `projectedDay(...).protein` (una sola definición de «fin de día previsto» para los 4 macros) y `proteinForecast` solo añada metadatos (comidas pendientes, dónde proponer el batido). Si se quiere prudencia con la libre pendiente, factor explícito y compartido con la barra, no exclusión silenciosa en un solo sitio. *(Prompt de arreglo ya entregado al usuario 1 hoy, junto con bajar el inicio de la zona sombreada de la barra.)*

**Paquete asociado — puertas y umbrales de los avisos de proteína:**
- `expectedProtein` y `proteinForecast` son el mismo cálculo con puertas distintas (el segundo es `null` si no se ha comido nada o no queda nada pendiente), y el aviso `shortfall` tiene una tercera puerta (`shortfallReason` del plan + `SHORTFALL_SHOW_G`). Consecuencias: por la mañana puede salir «faltan N g» sin el aviso con ayuda concreta; al final del día, si el plan cubría pero se comió menos, ningún aviso refleja el déficit real aunque la barra sí lo enseñe.
- El umbral para avisar depende del estado del batido y de la comida que quede: sin batido utilizable solo avisa si hay sugerencia de alimento en casa en desayuno/media mañana/merienda sin principales; subiendo el batido del plan no hay mínimo de gramos. Mismo déficit, aviso o silencio según el contexto. Y dos redondeos distintos para «falta apreciable» (`grams < SHORTFALL_SHOW_G` sin redondear vs `Math.round(missing) < SHAKE_NEEDED_G`).
- Tres tolerancias con semánticas distintas: `targetTolerance.ts` ±5 % comparando el porcentaje redondeado (umbral real ≈ −5,5 %; 147 g sobre 155 no avisa, 146 sí), `planCoverage.ts` 10 % exacto solo para déficit, `nutrition.ts:kcalMismatch` 20 % para etiquetas. Cada una con su motivo, pero el usuario ve tres «márgenes aceptables» y ajustar «el margen» exige tocar tres sitios.
- **Fuente única:** un único objeto `DayForecast` por persona calculado una vez; los avisos solo aplican umbrales sobre él; un módulo de tolerancias con las tres constantes nombradas por propósito y sin redondear el porcentaje en `targetFit`.

### 2. Hora de comida: el perfil manda en «Ahora», la hora por defecto manda en confirmar
- `mealSchedule.ts:mealTimeOf/currentMeal` usa `MealTimes` por persona y tipo de día; Hoy pinta esa hora y el MCP devuelve `hora` personal. SQL `private.person_meal_time`/`meal_due_at` auto-confirma a hora personal + 2 h.
- `pendingMeals.ts:mealMinutes/confirmStarted/confirmFromTime/isConfirmable` usa solo `DEFAULT_MEAL_TIME` (08:00/11:00/14:30/18:00/21:30), sin persona ni fin de semana. El propio comentario admite que «la fase 10 solo tendrá que cambiar esta función por la del perfil». De `confirmStarted` cuelgan `mealAutoAway`, `freeMealIntake`, `shakeMove:pendingShake` y `mealRange:hasResolvableMeal`.
- Ejemplo: almuerzo personal a las 15:30 → la comida libre empieza a contar como comida a las 14:00, hora y media antes; el MCP dirá `hora: 15:30` pero ya la contará como comida. Cena de finde a las 22:30: se puede confirmar desde las 21:00.
- **Fuente única:** `confirmStarted(date, meal, now, times)` con el `MealTimes` de la persona (decidiendo de quién es la hora que abre la confirmación de la casa). Relacionado: «hoy» también tiene dos definiciones — fecha local del móvil (`todayISO`) en casi todo, fecha de Madrid (`todayInMadrid`) en ausencias y resolver rango; de viaje, Hoy/Plan/Compra miran un día y marcar ausencia prohíbe otro. Una sola función `today()` para toda la app. Y el MCP fija siempre Europe/Madrid mientras la app usa la hora del móvil y SQL la zona guardada.

### 3. Descongelar se apaga con cualquier cantidad fuera del congelador
- `thawReminders.ts:placementsOf/thawReminders`: `elsewhere` es booleano; si hay >0 g (o >0 raciones) fuera, no hay aviso, sea cual sea la cantidad. El test lo fija («si hay algo fuera del congelador, ya no hace falta») y el comentario dice que es la misma regla que `claim_due_notifications` en SQL (`frz > 0 and oth = 0`: 10 g en nevera suprimen el aviso aunque la comida necesite 600 g).
- `stockView.ts:stockNotices` sí compara cantidades (`outside >= pending - PACK_TOLERANCE_G`, calcula `missing`), pero solo mira envases **abiertos**.
- Ejemplo: nevera 50 g cerrado, congelador 500 g cerrado, comida necesita 300 g → ni tarea de descongelar ni aviso en la tarjeta; faltan 250 g y nadie dice nada. Es el caso inverso del ya conocido (culillo congelado cuando la nevera ya cubre): la regla booleana acierta en un sentido y falla en el otro.
- **Fuente única:** `coverageOutsideFreezer(foodId/dishId, needed)` que devuelva gramos fuera, faltante y si cubre; la usan `thawReminders`, `stockNotices` y la RPC de notificaciones. El aviso debería pedir el *faltante*, no el total del día.

### 4. Los gramos que se suben para avisos ignoran preparados y confirmaciones por persona
- `mealNeedsSync.ts:gramsOrEmpty` llama a `computeNeeds` con `prepared: new Map()` y `confirmations: []`. Compra llama al mismo `computeNeeds` con `preparedByDish(stock)` y excluye a quien ya confirmó y comidas cubiertas por raciones.
- Ejemplo: 2 raciones de lentejas con pollo en nevera cubren el almuerzo; el pollo crudo está en el congelador. Compra no pide pollo y la confirmación gasta raciones, pero el aviso pide descongelar el pollo; si las lentejas están congeladas, avisa de descongelar **las lentejas y el pollo**.
- Sentido contrario: `thawReminders:upcomingNeeds` elimina la comida de hoy entera si *alguien* la confirmó. Usuario 1 confirma a las 13:00, usuario 2 come a las 14:00 con el pollo congelado: el aviso desaparece para los dos. `MealNeed.dinerIds` existe pero no se usa para esto.
- **Fuente única:** un solo `computeNeeds` con los mismos inputs en Compra, Hoy y sincronización de avisos (stock → preparados, confirmaciones de hoy, pendientes por persona).

### 5. Comensales de la olla: tres poblaciones distintas
- `dayView.ts:dinersOf` cuenta a quien tiene objetivo y come la misma opción, **sin mirar `awayMeals`**; `dayPortions.ts:fixedMacros` divide los gramos de tanda (`basis: 'batch'`) entre ese número. Quien está fuera no tiene porción: su mitad de macros de la olla desaparece del día.
- La ficha de cocina (`CookingCardPage` + `cookingCard.ts:potWeights`) reparte solo entre quien come en casa; `shoppingNeeds:computeNeeds` y `mealConsumption:addGroup` cobran la olla entera una vez.
- Ejemplo: fijo de tanda de 200 g, usuario 2 fuera. Usuario 1 ve 100 g en sus macros, la ficha dice que la olla es para 1 y lleva 200 g, la compra/confirmación descuenta 200 g. La otra mitad no la cuenta nadie.
- Variante sin objetivo: si usuario 2 come sin perfil/medida, `dinersOf` la excluye y usuario 1 se apunta la olla entera; la ficha ni la cuenta como comensal y sus fijos por ración no salen, mientras `computeNeeds` sí los pide y la confirmación sí los descuenta por comensal.
- **Fuente única:** `dinersOfMeal(view, meal)` — quién come esa opción en casa, con o sin objetivo — usada por motor, ficha, compra y confirmación; divisor de tanda y multiplicador de fijos salen de ahí.

### 6. Lo añadido a mano no existe para la compra ni para `meal_needs`
- `mealConsumption.ts:addGroup` descuenta `shakeGramsIn` (añadido o comodín) y adiciones `kind:'protein'`; `plannedMealMacros` suma `addedMacros`. Al confirmar sale del stock y cuenta en macros.
- `shoppingNeeds.ts:computeNeeds` solo suma `person.portions.shake` (el batido automático del motor) y nunca mira `person.additions`. Batido añadido a mano porque el motor no lo pedía → la compra pide 0 g de whey; dosis subida a mano → la compra pide la dosis automática. Igual con un alimento proteico añadido: 0 g en la lista.
- `mealNeeds.ts:eatenFoodIds` no incluye el alimento del batido ni las adiciones, así que `withFoodGrams` descarta los gramos de whey: los avisos del servidor nunca ven necesidad de whey aunque `withShakes` suba quién tiene batido.
- **Fuente única:** que `computeNeeds` use `shakeGramsIn(person, meal)` y sume adiciones igual que `consumptionProposal` (el comentario de esta ya dice que es «la versión de una sola comida de computeNeeds», pero han divergido).

### 7. Estimación de fuera/libre: otra fórmula que la parte reservada por el motor
- `dayPortions.ts:baseTargets`: la libre/fuera guarda su parte de `(objetivo − fijos no escalables − batido)`, repartida solo entre comidas escalables o libres según `mealWeight`.
- `mealIntake.ts:plannedMealMacros` (fallback sin porción, el caso fuera/libre): `objetivo × peso / suma de pesos de todas las comidas con contenido`, incluyendo comidas solo de fijos y sin restar fijos ni batido.
- Ejemplo: objetivo 155 g proteína, desayuno fijo con 30 g, almuerzo fuera peso 55 → el motor reserva ≈57 g; el auto-«fuera» apunta ≈61 g. Además escala kcal/grasa proporcionalmente, mientras el plan real tendría la grasa de sus alimentos.
- Agravante: `plannedMealMacros` recibe menús distintos según el llamante (`view.menu` en previsión/proyección, `person.menu` en sugerencias); si difieren, la «parte del objetivo» de la misma comida sale distinta. Y en la rama «parte del objetivo» no suma `addedMacros`, mientras `wholeDayPlan` sí (ver hallazgo 30).
- **Fuente única:** exponer desde `computeDayPortions` la parte reservada a cada libre/fuera y que `plannedMealMacros` la lea, con el menú de la persona dentro de la función.

### 8. Tanda: necesidad atribuida al día de comer, gasto el día de cocinar
- `shoppingNeeds.ts:computeNeeds` suma principales y fijos en la fecha de cada comida de la tanda y reparte por semana con el lunes de esa fecha; si `cookOn < today`, no cuenta nada. `mealNeeds.ts:withFoodGrams` sí remapea a `cookOn` para descongelar. `mealConsumption.ts:addGroup` al confirmar gasta la tanda entera de golpe.
- Ejemplo: tanda domingo cena + lunes y martes almuerzo, 2 personas, pollo 100 g/persona/comida. La lista de la semana que acaba el domingo pide 200 g; al confirmar el domingo salen 600 g del stock; la lista del lunes ya no pide nada (`cookOn < today`). 400 g nunca se compraron por esta vía. `storeLines` además propone nevera/congelador según el día de comer, no el de cocinar.
- **Fuente única:** atribuir principales y fijos de tanda a `cookOn` (fecha, semana y `firstDate`), como ya hace `withFoodGrams`; si `cookOn` quedó fuera del rango pero la tanda no se ha cocinado, la necesidad sigue existiendo.

### 9. Lista de semana futura descuenta el stock de hoy sin descontar lo intermedio
- `shoppingRange.ts:listRange` permite navegar a un lunes futuro; la lista se construye con el stock actual y necesidades solo de esos días. `computeNeeds` no recibe las comidas intermedias.
- Ejemplo: domingo miras la semana siguiente; hay 1.000 g de pollo, esta semana aún se comerán 800 g y la siguiente pide 500 g → la lista dice «ya en casa» cuando quedarán 200 g y faltarán 300 g. Con alcance «dieta» no pasa. Parecido en Hoy navegando a fecha futura: `stockNotices` con stock de ahora sin descontar días intermedios.
- **Fuente única:** para rangos que no empiezan hoy, restar del stock las necesidades entre hoy y el inicio del rango, o marcar la lista futura como estimación sin descontar stock.

### 10. «Hay / no hay» sin fila: tres definiciones
- App `foodPresence.ts:isPresent`: sin fila = **no hay**. SQL `private.missing_items`: sin fila = **no falta** (no avisa). MCP `tools/stock.ts:byEyeNames`: sin fila = **invisible** (ni en `a_ojo_hay` ni en `a_ojo_no_hay`).
- La notificación puede callar una falta que Hoy/compra muestran, y el agente ve «no consta» donde la app dice «no hay».
- **Fuente única:** decidir el defecto (no hay) y aplicarlo en los tres sitios; el MCP debería listar todo alimento de presencia en una de las dos listas. Relacionado con el 11: un alimento de presencia con envases sale en el MCP a la vez en `alimentos` (con gramos) y en `a_ojo_*`, doble representación que la app evita excluyéndolo de los envases.

## 2. Detalle de confirmadas (11–20)

### 11. Hay/no hay con gramos fantasma que nadie gasta y Stock enseña dos veces
- `receipt/receiptPresence.ts` lo reconoce: el ticket mete gramos, pero de un alimento hay/no hay la compra solo mira la presencia. Los envases con gramos quedan.
- `mealFoodIds` excluye presencia, `thawReminders` la filtra, `mealConsumption` excluye todo `isByEye`, `presenceRow` ignora los gramos. Pero `stockView.ts:groupByFood` no excluye presencia y `StockPage` enseña a la vez `groups` (con gramos) y `present` («Hay»).
- Ejemplo: ticket con 500 g de un alimento presencia → fila con 500 g y fila «Hay». Al dar «Se acabó» desaparece el «Hay» pero quedan los 500 g para siempre, contando en `stockSummary` y `availableByFood`. Igual si un alimento pasa a presencia teniendo envases.
- **Fuente única:** o el ticket no crea envases para presencia, o `groupByFood`/`availableByFood` excluyen presencia y una limpieza retira los existentes.

### 12. Tandas: raciones y frontera nevera/congelador de dos maneras
- Raciones: `planBatches.ts:mealServings` = `peopleCount − fuera − opt-outs` (incluye sin objetivo). `mealBatch.ts:planBatch` solo cuenta personas con `portions !== null`, para comidas futuras ignora opt-outs y cambios de opción, y la comida de ahora cuenta 1 si come o no está fuera.
- Frontera: `planBatches:splitServings` manda a congelador si `daysBetween(cookOn, date) >= fridgeDays`; `mealBatch:planBatch` sugiere congelador solo si `daysBetween(date, lastDate) > fridgeDays`. Con `fridgeDays = 3`, cocinar lunes para jueves: Plan dice congelador, al confirmar la sugerencia es nevera.
- **Fuente única:** `batchServings(batch, people)` y `storageForServing(cookOn, mealDate, fridgeDays)` compartidas, con la frontera decidida una vez (¿«aguanta 3 días» incluye el tercero?).

### 13. Actividad medida: dos definiciones de kcal activas mezcladas, y la tarjeta usa otra
- `targets.ts:activityValues`: un día con `activeKcal` aporta ese valor; un día solo con `totalKcal` aporta `max(0, totalKcal − bmr)`. `measuredActivity` promedia ambos tipos mezclados y `tdee = bmr × 1,1 + media`. Ejemplo con BMR 1.700 y total medido 2.600 sin activas: aporta 900 y el TDEE sale 2.770, **170 kcal por encima del gasto total que midió el reloj** (el 10 % de digestión se suma sobre un total que ya lo incluye). Un día equivalente con activas de 700 daría 2.570. La misma realidad produce objetivos que difieren ~200 kcal según qué campo traiga la sincronización.
- `healthImported.ts:importedSummary` promedia solo días con `activeKcal` no nulo: 7 días solo con totales → el objetivo usa actividad medida y la tarjeta muestra media `null` («7 días, media —»), pese a que el comentario dice «para que la tarjeta y el cálculo no puedan discrepar».
- **Fuente única:** normalizar cada día a una sola magnitud antes de promediar (con activas → `bmr×1,1+activas`; con total → `total`) y exportar esa conversión para la tarjeta.
- Relacionados: el peso del objetivo es media por medición, no por día (`averageWeight` promedia todas las filas; doble pesada = doble peso, y el peso de la báscula «no fiable» sí entra aunque su % de grasa se excluya); y kcal/macros del objetivo se redondean por separado (155P/153C/62F = 1.790 kcal frente a objetivo 1.788) con clamp de hidratos sin reconciliar si salen negativos.

### 14. Kcal guardadas pueden contradecir los macros; cada vía, una política
- Ficha manual (`foods.ts:validateFoodDraft`): rangos individuales, sin comprobar que las kcal cuadren con los macros. Se puede guardar 300 kcal/100 g con 20 g de proteína y nada más (≈80 kcal reales).
- Datos IA (`foodData.ts:macrosOf`): si `kcalMismatch`, descarta los macros en silencio (`macros: null`) y `applyFoodData` puede aplicar gramos de unidad sin explicar el descarte. Importación y Open Food Facts, según mejoras 7 y 21, también dejan pasar sin señal.
- Agravante: `foodDefaults.ts:suggestCategory` usa las kcal guardadas como denominador: ese alimento es 100 % proteína por macros pero 26,7 % dividiendo entre 300, y no se clasifica como proteína (exige ≥40 %).
- **Fuente única:** una política en `nutrition.ts`: `kcalMismatch` en ficha manual, importación, OFF y propuesta IA; señalar en revisión, no descartar en silencio; clasificar siempre con energía derivada de macros. Decidir si las kcal son dato de etiqueta independiente (con aviso) o derivado: hoy son independientes al guardar pero algunas rutas actúan como si debieran derivarse.

### 15. Alimento con macros parciales: callejón sin salida
- `foodData.ts:missingData`: faltan datos solo si los cuatro macros están vacíos o una unidad no tiene gramos («tiene macros aunque sea alguno»).
- `applyFoodData` solo aplica macros IA si los cuatro están vacíos; `draftMacros` y `validateFoodDraft` exigen los cuatro rellenos.
- Ejemplo: solo `kcal = 165` → `missingData` dice que no falta nada, la IA no rellena y el formulario no se puede guardar. Tres definiciones de «tiene macros».
- **Fuente única:** estado único de completitud (`blank`/`partial`/`complete`) usado en detección, propuesta IA, importación y validación.

### 16. Avisos de stock de una comida sin tandas ni cobertura por preparados
- `stockView.ts:foodsOfMeal` devuelve principales + fijos no básicos de las opciones, sin mirar tandas ni preparados; `stockNotices` avisa de todo envase abierto de esos alimentos.
- `mealNeedsFor` excluye ingredientes si la comida viene de tanda cocinada antes; `computeNeeds`/`consumptionProposal` excluyen si las raciones preparadas cubren el grupo.
- Ejemplo: tanda cocinada el lunes, el martes se come del preparado y queda pollo crudo abierto: la tarjeta enseña «tienes raciones preparadas» y a la vez «usa el abierto de pollo», aunque ese pollo ya no va a esa comida. `mealUsage` devuelve 0 (cubierto), pero el aviso abierto/perishable sale igual.
- **Fuente única:** `foodsOfMeal` desde la misma lógica que `mealNeedsFor` (opciones por comensal + tanda + cobertura), no una tercera implementación con `optionGroups`.

### 17. El «pack» de la asignación/culillo no es el pack del resto
- `mealAllocation.ts:packOf` solo mira `food.purchaseUnitId`. `foodPack.ts:foodPack` (stock, descongelar, resto) mira unidad propia y, si no hay paso de compra, el envase de Mercadona; replica `private.food_pack`.
- Ejemplo: pollo Mercadona 360 g sin unidad propia, lote cerrado 1.080 g, línea de 340 g. Culillo real 20 g, pero `leftoverAfter` con `pack === undefined` calcula resto 740 g y no ofrece «usar todo»; la simulación entre líneas deja 740 g como envase abierto cuando en el servidor quedarían 720 cerrados + 20 abiertos.
- **Fuente única:** `mealAllocation` usa `foodPack(food)?.grams`. Cambio de una línea. (El culillo con dueño en el plan es la fase 61, ya prevista.)

### 18. «Weekly»: el sobrante de stock pasa de semana, el comprado no
- `shoppingList.ts:countedStock` excluye del stock lo comprado para las semanas del rango; `rowFor` devuelve `leftover = max(0, inStock − need)`, sin sumar `bought`. El comentario promete que el sobrante pasa a la semana siguiente, y hay test para stock preexistente.
- Ejemplo: semana 1 necesita 100 g y se compra bandeja de 500 g; semana 2 necesita 300 g → pide 300 g otra vez aunque quedan 400 g comprados. Si esos 500 g hubieran estado en casa sin `listWeek`, pediría 0.
- **Fuente única:** `leftover = max(0, inStock + bought − need)`. Ojo: si lo fresco de la semana 1 no debe valer para la 2, tampoco debería pasar el sobrante preexistente; hoy las dos mitades se contradicen.

### 19. Extras de compra: semántica distinta según modo, semana equivocada, unidades incompletas
- `shoppingExtras.ts:withExtras` suma los gramos del extra a la necesidad y `rowFor` descuenta stock: extra de 500 g de pollo con 600 g en casa y sin necesidad del plan → no sale fila, desaparece en silencio. En presencia, `presenceRow` fuerza fila si hay extra aunque conste «hay». Extra «a ojo» de alimento pesado con algo en casa también desaparece.
- El extra entra siempre en el grupo principal aunque su `listWeek` sea la segunda semana: añades mirando la semana 2 y en alcance dieta aparece en el grupo principal.
- `amountUnits` solo ofrece unidad de compra propia, gramos, ración y «A ojo»: no el envase de Mercadona que sí ofrece el editor de la fila (`withPurchaseUnit`). Añadir «1 paquete» a mano puede ser imposible; comprarlo desde la fila, sí.
- **Fuente única:** el extra es una necesidad con su semana y cantidad (visible aunque haya stock, como presencia) y unidades desde `purchaseFormat`.

### 20. «Dónde guardar» según el primer uso del plan, no el primer uso descubierto
- `shoppingStore.ts:storeLines/proposeLocation`: `nextUse = need.firstDate` (con extras, primer lunes; con tanda, día de comer) y `FRIDGE_DAYS = 1`. Si la ubicación por defecto es congelador/despensa, propone eso siempre, aunque se use hoy. Nadie cruza con el stock que ya cubre los primeros usos ni con `openDays`.
- Ejemplos: compras pollo hoy para el viernes pero el primer uso (lunes) ya está cubierto por la nevera → propone nevera y el pollo pasa 4 días ahí. Al revés: ubicación congelador y uso hoy → propone congelador y acto seguido salta el aviso de descongelar.
- **Fuente única:** `nextUncoveredUse(foodId)` asignando stock + compras a los usos en orden (la misma asignación que necesita el hallazgo 3), y propuesta de sitio desde ahí.

## 3. Detalle de confirmadas (21–30)

### 21. Tres definiciones de «unidad de compra/pack»
- `purchaseRounding.ts:purchaseFormat`: unidad propia → paso → envase Mercadona → unidad de ración (salvo carnicería) → paso por defecto de tienda.
- `foodPack.ts:foodPack`: unidad propia o envase Mercadona, nunca ración; `null` si hay paso de compra.
- `stockView.ts:displayUnit`: ración si existe, si no compra (Stock, uso, repaso, hint de confirmación).
- Ejemplo: huevos sin unidad de compra ni producto, ración «huevo» → Compra pide «12 huevos» (formato = ración) pero descongelar no conoce pack y `stockPacks` no cuenta envases. Parte es contexto legítimo (enseñar ≠ comprar); el problema es que la compra inventa un pack que el resto no conoce, y ambos conceptos se llaman casi igual.
- **Fuente única:** `purchaseFormat` como definición de formato de compra en todas partes; `foodPack` como subconjunto explícito («pack físico») con nombre que lo distinga.

### 22. Dieta vigente: `dietTimeline` ignora `firstMeal`
- `dayMenu.ts:dietForMeal` y `planResolve.ts:dietFor`: la dieta que empieza hoy solo cubre desde su `firstMeal`; antes manda la anterior.
- `diets.ts:dietTimeline`: vigente = última con `startsOn <= today`, fin de la anterior = día antes. Lo consumen `shoppingRange.ts:dietListEnd/rotationWeekAt`.
- Ejemplo: dieta nueva desde el miércoles en la cena. Hoy/Plan sirven desayuno–merienda de la vieja, pero la compra en alcance «dieta» ya trata la nueva como vigente ese miércoles y la etiqueta de semana puede salir de la dieta que aún no sirve comidas.
- **Fuente única:** `dietTimeline` con fecha+comida, o alcance de compra derivado de `dietForMeal` por día.

### 23. Copiar semana reescribe el pasado
- `planWholeWeek.ts:offers` filtra `day.date >= today` («lo que ya pasó no se reescribe») y la compra empieza en `max(lunes, hoy)`.
- `planCopy.ts:copyWeekChoices` no recibe `today` ni filtra; Plan lo aplica a la semana visible entera, incluida una pasada. Cambiar la elección de un día pasado cambia retroactivamente lo que Hoy de ese día propone confirmar (ventana de 7 días) y lo que la compra habría pedido.
- **Fuente única:** misma política de pasado para operaciones en bloque, o aviso explícito. `copyWeekChoices(source, target, today)` con el filtro de `wholeWeekChanges`. (La mejora 8 cubre que copiar pierde opciones personales; esto es el pasado.)

### 24. Opciones marcadas en almuerzo/cena: editor vs resolutor
- `dietChoices.ts:slotMarks` conserva solo la primera marcada en comidas no ligeras; guardar desde el editor desmarca el resto.
- `dietOptions.ts:resolveSlot` deja en `options` todas las marcadas sea cual sea la comida; Plan/Hoy las ofrecen y se pueden elegir. `planRotation:rotates` solo rota ligeras.
- Ejemplo: dieta importada con dos almuerzos marcados → en Plan se elige el segundo cualquier día; abrir «Elige tus opciones» y guardar sin tocar nada lo desmarca y desaparece de Plan. Pérdida silenciosa.
- **Fuente única:** que `resolveSlot` aplique la regla del editor, o que el editor admita varias marcadas en principales si esa es la intención de Plan.

### 25. Turno de opciones ligeras anclado al inicio de la dieta
- `planRotation.ts:rotationOption`: índice = días desde `diet.startsOn` módulo nº de opciones. No conoce `weekShifts` (que sí reinician `rotationWeekOn` y qué bloque toca) ni si el bloque es de un día fijo de la semana.
- Ejemplo: bloque de desayuno solo de lunes con 7 opciones y dieta que empieza un lunes → cada lunes han pasado 7 días, índice siempre 0; seis opciones nunca salen por turno. Cambiar la semana de rotación cambia el bloque pero no el turno dentro del bloque.
- **Fuente única:** anclar el turno al mismo origen que `rotationWeekOn` y, para bloques de día fijo, contar ocurrencias del bloque, no días naturales.

### 26. Sustitución de alimento con redondeo propio
- Motor: `portionRounding.ts:roundPortion` + `dishSolver.ts:portionRange` — paso 25 g proteína / 10 g hidrato, afinado a 5 g, unidades enteras si hay unidad de ración, recorte al rango.
- `mealSwap.ts:equivalentGrams`: paso = `portionStepG ?? 5`, sin categoría, sin unidad de ración, sin min/max; solo tope `MAX_GRAMS` y mínimo un paso.
- Ejemplo: cambiar 150 g de pollo por otro alimento puede proponer 5 g o 310 g del sustituto, y huevos en gramos sueltos en vez de unidades.
- **Fuente única:** `equivalentGrams` pasa por `roundPortion` con el mismo `RoundInput` que `dayPortions:roundMeal`.

### 27. Límites de porción asimétricos
- `dishSolver.ts:portionRange`: `max = min(max plato, max alimento/tipo)` pero `min = min(min plato, min tipo)`. Un plato de pasta con mínimo 80 g y tipo `dry_carb` (min 40) se resuelve con mínimo 40 g; el mínimo del plato solo manda en proteínas. El comentario dice otra cosa que el código.
- `portionRounding.ts:roundUnits`: si el rango no contiene ninguna unidad entera, devuelve unidades sin recortar (huevo de 60 g con rango 70–100 g puede salir a 120 g, sobre el máximo que el solver respetó). `fitToRange` en gramos sí recorta siempre.
- Además, el máximo por ración del alimento solo existe para proteínas (`foods.ts:validateFoodDraft` descarta `maxServingG` si la categoría no es `protein`, sin error; mejora 13), aunque el plato y el tipo sí tienen topes de hidrato: para patata hay que repetir el límite plato a plato. Y `category` y `mainKind` son campos independientes sin validación cruzada.
- **Fuente única:** decidir la semántica (¿el rango del plato acota o sustituye?) y aplicarla igual a min y max; `roundUnits` recorta al borde; máximo por alimento según pueda ser principal, no solo categoría proteína.

### 28. Mismo alimento, distinto significado en plato y como suelto
- Ingrediente de plato (`DishIngredient`): rol, cantidad, `unitId`, base ración/tanda, `countsKcal`, `share`, rango. Alimento suelto de opción (`DietItem`): solo `foodId`/`dishId`, cantidad, nombre y gramos de unidad. Sin rol, sin `countsKcal`, sin rango, sin `unitId`.
- `amount: null` significa cosas distintas: principal = el motor escala; básico = puede no llevar cantidad; suelto = «a gusto»; plato en opción = se ignora.
- Al partir un plato combinado en la fase 53 (p. ej. «Puré con hamburguesa de espinacas» → plato + hamburguesa suelta), el suelto pierde rol, rango, porcentaje y `countsKcal`: el modelo no puede representar el mismo comportamiento, aunque visualmente sea la misma comida. Dentro de un plato además está prohibido repetir alimento, pero plato + suelto del mismo alimento sí se puede, con dos representaciones (una escalada, otra fija) y la ficha de cocina mostrando dos líneas sin sumar (mejora 25).
- **Fuente única:** representación común de «componente de comida» (ingrediente, suelto, añadido al confirmar, comida puntual de la fase 48) con rol, cantidad/unidad, `countsKcal`, rango y criterio de escalado; o, como mínimo, comprobación automática de equivalencia (macros, gramos, compra, stock de una semana) antes/después al partir platos en la 53.

### 29. Unidad referenciada por nombre al guardar
- Al leer, `portionUnitId`/`purchaseUnitId`/`unitId` son IDs. En el borrador, `FoodDraft.portionUnit/purchaseUnit` son nombres; `validatePortion/validatePurchase` buscan por nombre ignorando mayúsculas y el payload a `save_food` lleva nombres. `DietItem` pierde el `unitId`. En el editor de compra, `ShoppingRow` busca la unidad por `name` y `amountUnits` descarta la ración si se llama igual que la de compra aunque pese distinto.
- Riesgo: renombrar la unidad de ración y crear otra con el nombre antiguo hace que al guardar apunte a la nueva. La UI podría sincronizar el texto; la capa de datos no protege la identidad.
- **Fuente única:** referenciar por ID cuando la unidad existe; clave temporal estable para unidades nuevas del borrador. La fase 55 (desplegable de unidad) debería cerrarlo; hoy solo exige el desplegable.

### 30. MCP: cifras que no cuadran entre sí o no se pueden reproducir
El MCP está bien planteado en lo esencial: **no reimplementa cálculos en Deno, importa `src/lib`** (se empaqueta con `scripts/build-mcp.mjs`); `buildDayView`, `targetFor`, `plannedMealMacros`, `projectedDay`, `eatenOn`, `rotationWeekOn`, `groupByFood` son los mismos de la app. Las divergencias son de presentación y cobertura:
- `planificado` (suma de `plannedMealMacros` por comida) puede no cuadrar con `prevision_fin_del_dia` (`wholeDayPlan`): un añadido a mano en comida libre/fuera entra en la previsión pero no en `planificado` ni en `macros_planificados`. Y `macrosOut` redondea cada comida y cada total por separado: la suma de comidas puede diferir 1–2 g/kcal del total. Ídem gramos/envases en `stock_de_casa` (cuartos de paquete frente a gramos exactos).
- Confirmaciones de comidas que ya no están en el menú (dieta editada después) desaparecen de `mis_confirmaciones` y de `registro`, pero `eatenOn/dayIntake` suma todos los registros: `comido_hasta_ahora` incluye macros que ninguna comida del MCP explica.
- `mi_perfil` devuelve `ultima_medida` (puede ser Health Connect con su % de grasa) pero el objetivo usa media de peso de 7 días y grasa no-Health-Connect ≤30 días respecto a la fecha del peso; nada de eso sale en la respuesta. Un agente que razone desde la última medida contradirá la app sin que la app esté mal. `gasto_segun` además colapsa «insuficiente» y «no disponible».
- `dieta_vigente` devuelve cantidades pautadas sin escalar («Pavo · 40 g») mientras `plan_del_dia` da gramos escalados, y las instrucciones no lo distinguen; pedir una semana fuera de rotación devuelve bloques incompletos fáciles de leer como dieta entera. `foodsOf` lista líneas que no cuentan kcal y gramos de olla entera: sumar `alimentos` no reproduce `macros_planificados`.
- Objetivo anclado a la fecha pedida sin decirlo: a >14 días vista la actividad caduca y el objetivo cae al factor del perfil; en días pasados los macros se recalculan con el peso de hoy. Coherente entre app y MCP (misma función), pero `mi_perfil` frente a `plan_del_dia` en 3 semanas darán objetivos distintos sin explicación.
- **Fuente única:** exportar `wholeDayPlan` para `planificado`; iterar también registros sin hueco de menú; exponer `peso_usado_kg` y `grasa_usada_pct/fecha/origen` desde `TargetStatus`; etiquetar lo pautado como «sin escalar» y las líneas que no cuentan; documentar que las cifras van redondeadas y no deben sumarse.

**Confirmadas menores (mismo patrón, impacto pequeño):**
- Auto-confirmación y su notificación excluyen el batido pero dicen «Lo del plan · X kcal» con la cifra sin batido, mientras `plannedMealMacros` lo incluye: plan 700 con batido 120 → notificación «580 kcal» sin explicación.
- `subtractMacros` con dos semánticas homónimas (`nutrition.ts` con suelo 0; `dayProjection.ts` local sin suelo) y clamp de registro solo en un camino (`actualMealMacros` pasa por `loggable`, `intakeFor` no).
- Redondeos y límites de cantidad no uniformes entre alimento, plato y datos IA (unidad de 55,55 g se muestra así y se guarda 55,6 g; cantidad de ingrediente sin redondeo ni máximo explícito).
- Borrar alimento/plato no comprueba usos en la capa de datos; referencias rotas se convierten en nombre vacío (mejoras 3 y 5).
- Producto de casa y alimento comparten ficha sin definición completa (`FoodDraft` sin `household`, validación exige macros a todo; fase 55b lo prevé).
- Alimento vinculado a un único producto de Mercadona (fase 34 lo prevé; conviene que revise también formato de compra, peso de envase, macros por EAN, ticket y stock de variantes).

## 4. Riesgos latentes (hoy coinciden por duplicación, o falta verificar un lado)

1. **Despliegue del MCP manual y sin huella de versión.** `docs/mcp.md` lo reconoce: si cambian los cálculos de `src/lib` y no se repite `npm run mcp:deploy`, el MCP dará cifras distintas. El bundle no se commitea, `version: '1.0.0'` fijo, ninguna respuesta incluye commit/fecha. Propuesta: desplegar en CI al fusionar a master, o incluir el hash del commit en las instrucciones/respuesta y un test que compare con el repo. Es el riesgo con más probabilidad de materializarse en silencio.
2. **Fotos subidas por la app (`meal_defaults`, `meal_needs`).** Auto-confirmación y notificaciones aplican macros/necesidades calculados y subidos por la app (horizonte 2 y 7 días). La guarda `basis` solo invalida si alguien confirmó a mano; si el plan, la dieta, el objetivo o el stock cambian desde otro móvil sin reabrir la app que sincroniza, se apunta la foto vieja. Los umbrales de aviso viven solo en SQL (`total < 0.9 × need` en pesados, `total = 0` en by_pack) sin equivalente en `src/lib`. Propuesta: invalidar/regenerar fotos ante cambios de plan/dieta/perfil (señal `scheduleSignal` ya existe) y documentar los umbrales junto a su equivalente de compra.
3. **Constantes y textos duplicados entre TS, SQL y Deno**, hoy coincidentes salvo comentarios «si cambias uno, cambia el otro»: horas por defecto, ajustes de notificación por defecto, ventana de confirmación de 7 días, `private.shake_taken` vs `shakeLogged` (el SQL además suprime el aviso si la comida consta fuera/saltada/libre, criterio que no existe en el cliente), etiquetas de comida y pluralización en la Edge Function (no puede importar de `src/`), texto de caducidad de abierto, `MAX_COOK_DAYS_AHEAD`, regla de ausencias semanales. Propuesta: tests cruzados que lean la migración y comparen constantes, o generar el `_shared` desde `src/lib` como se hace con el MCP.
4. **`dietFor`/`slotFor` duplicados** en `planResolve.ts` y `dayMenu.ts`, ya con desempate distinto: dos dietas con el mismo `startsOn` → Plan se queda con la primera, Hoy con la última. Borrar una pareja antes de que diverja más.
5. **Constantes repetidas en TS:** `KCAL_PER_G` en `nutrition.ts` y `targets.ts`; `DAYS_PER_WEEK = 7` redefinido en cinco ficheros (y `DAYS_IN_WEEK`, `WEEK_DAYS`); `mondayFromParam` duplicado literal en Plan y Compra; tolerancia 0,5 g en cuatro sitios; tolerancia de unidad exacta 0,005 en tres; paso 50 g en tres (uno ignora paso de compra y unidad de ración); `round2` en al menos cuatro; límites kcal/macros duplicados entre `foods.ts` y `foodData.ts` (900/100/100); clasificación de envases duplicada en Stock y Repaso.
6. **Mínimo de proteína vs objetivo:** `proteinMinG` se calcula pero ningún aviso de los ficheros leídos lo usa; todos comparan contra el objetivo con tolerancia ~5,5 %. Falta verificar si `dayPortions` usa el mínimo para `shortfall`: si lo hace, el mismo aviso mezcla dos referencias según haya previsión o no.
7. **Posible doble conteo en `wholeDayPlan`** si una comida libre tuviera porción en `portions.meals` (se sumaría porción+añadidos dos veces), y **posible doble conteo del batido sin marcar** si `unmarkedShake` devolviera algo con su comida aún pendiente. Ambos dependen de ficheros no leídos por el 429; verificar.
8. **Cobertura por preparados todo-o-nada:** 1 ración para 2 personas → Compra pide ingredientes para 2 y la confirmación conjunta gasta ingredientes para 2, la ración queda intacta; si confirma primero una persona sola, se come la ración. El resultado depende del orden de confirmación. Compra y confirmación coinciden entre sí; el aviso «tienes 1 ración» no cuenta esta historia.
9. **Orden de salida de envases distinto al descongelar:** la asignación gasta fuera del congelador antes, abiertos por fecha; `thawAmount.pickFreezerItems` elige el envase más pequeño que cubre o los más grandes, ignorando abierto/cerrado y antigüedad. Descongelar puede sacar un paquete cerrado nuevo y dejar el culillo abierto en el congelador.
10. **Abierto «por envase» cuenta la mitad solo en Compra** (`BY_PACK_OPEN_SHARE = 0.5`): heurística deliberada y comentada, pero «En casa: 500 g» se presenta como hecho, sin «≈», y si la cantidad se ajustó a mano a lo real, Compra la vuelve a partir por la mitad.
11. **Genéricos sin marca en el tipo `Food`** («Fruta» y similares): si la identidad de genérico depende del nombre o de IDs en otra capa, renombrar rompería el comportamiento especial. No verificado por el 429; la fase 45 trata qué fruta fue, pero no define el genérico.
12. **Defaults de creación de alimento en sitios distintos** (`emptyFoodDraft` siempre Mercadona/despensa/congela/pesado vs sugerencias de `foodDefaults`): riesgo de que crear desde ficha, plato, ticket, stock o importación produzca distinta ubicación/conservación/modo para el mismo producto. La fase 55 unifica el buscador, no necesariamente el borrador resultante.
13. **Sugerencia de categoría asimétrica** (proteína exige gramos y %; hidrato basta gramos o %): puede ser deliberado, pero la categoría afecta a topes y pasos, no es solo etiqueta.
14. **`openDays` corre también en el congelador:** un abierto congelado sigue «caducando» y el aviso dice «gástalo hoy» estando congelado. Puede ser la semántica querida, pero no está escrita y choca con congelar para conservar.
15. **«Comprado» significa «cubierto», no «comprado»:** una compra gastada en otra comida reaparece como pendiente sin explicación en la fila. Coherente consigo mismo (hay test), pero la misma casilla en presencia/casa significa «hay».
16. **Descongelar suma todo el día y deduplica por alimento:** en la ventana de la víspera solo sale el aviso de hoy con los gramos de hoy; tras moverlos, el hallazgo 3 apaga también el de mañana hasta consumir lo de la nevera.
17. **Fijos que cuentan macros:** alimento suelto cuenta si tiene cantidad aunque sea básico; ingrediente de plato solo si `countsKcal`. La regla «qué fijo cuenta» vive en dos sitios. Y Compra marca «a gusto» un básico aunque el alimento ya tenga necesidad con gramos: la fila con gramos se traga el «a gusto» sin decirlo.
18. **`rangeMeals` no excluye a quien está fuera según el plan** (resolver un rango podría convertir un «fuera» derivado en registro real, o pisar la estimación con 0 si se elige «saltada»); no verificado qué pasa el cargador. **`shakeMealsFor` no comprueba que la comida exista**, mientras `shakeMove:canReceive` sí: dos definiciones de «puede llevar batido».

## 5. Ya unificado (descartado tras leer ambos lados)

- **Motores centrales únicos:** gramos por persona y solver (`computeDayPortions` + `solveMains/portionRange` + `roundPortion`); necesidades del plan (`computeNeeds` para Compra y gramos de avisos; las divergencias son de inputs y atribución, hallazgos 4 y 8); objetivo diario (`targetFor` para perfil, Hoy, Plan y MCP); lo planificado por comida (`plannedMealMacros`, con las salvedades de los hallazgos 7 y 30); factores ligera/normal/copiosa (`AWAY_FACTOR` único); estado de comida pendiente (`needsConfirmation/hasLog`); dosis y comida del batido (`shakeDoses`, `shakeMealOf`, `shakeGramsIn`); semana de rotación (`rotationWeekOn`); raciones preparadas (`preparedByDish`, misma regla en Compra y confirmación); redondeo de compra (`roundPurchase/purchaseFormat`); fecha límite de abierto (`openState`); stock disponible base (`availableByFood`); macros por 100 g como base del catálogo; gramos de unidad en `food_units`; exclusividad paso en gramos/unidad entera; shares de principales; conversión rango gramos↔unidades protegida; vínculo Mercadona protegido con `mercadonaTouched`.
- **MCP = app en cálculo:** importa `src/lib`, no reimplementa (salvo presentación y redondeo). Auto-confirmación: los macros los calcula la app y SQL solo aplica la foto a hora personal + 2 h. Notificaciones: `send-notifications` es solo transporte. Medidas: una sola vía de entrada Health Connect y ordenación común.
- **Decisiones documentadas que no son desincronización:** hoja de nevera con `defaultOption` a propósito (el papel no sigue cambios de Plan, fase 56); compra recortada a hoy en adelante frente a Plan que muestra la semana entera; batido nunca auto-apuntado (fase 46) de forma consistente.

## 6. Cobertura por dominio

- **A (parcial, 429):** objetivo, tolerancias, previsión, avisos, proyección, ingesta, sugerencias de proteína. Sin revisar: estimación IA de fuera, dosis del batido, proteína semanal, `activity.ts`, rangos/límites, `today.ts`, consumidores en páginas/componentes.
- **B (completa):** gramos y redistribución entre comidas, redondeo del motor, elecciones y grupos «o», café con leche, opción propia, intercambio entre personas, auto-ausencias semanales, defaults de comida, fechas ISO, semana de rotación, pesos de comida, tandas, batido, hoja de nevera.
- **C (completa):** cantidad disponible, abierto y caducidad, multipacks y lote cerrado, hay/no hay y casa, necesidad por rango/semana, falta e histéresis de comprado, culillo, descongelar (cantidad, paquetes, elección, ventana), asignación y orden de salida, tandas, preparados, extras, dónde guardar, rango de lista, repaso de stock, uso manual, defaults de stock. Sin leer el SQL: las réplicas cliente/servidor quedan como riesgo latente.
- **D (completa):** las 7 herramientas MCP una a una, `readOnlyFetch`, límites de rango, notificaciones y auto-confirmación, textos, Health Connect, medidas y objetivo.
- **E (parcial, 429):** catálogo base, platos, dietas, datos IA, defaults, PRD y backlog enteros. Sin revisar: motor de macros de plato en plan/Hoy/cocina, factores Atwater exactos, conversión unidades/gramos, Mercadona, Open Food Facts, ticket, importación completa, genéricos, ficha de cocina y hoja de nevera.

## 7. Cruce con PRD y backlog

Fases pendientes confirmadas en la tabla de la PRD: **26, 34, 42, 43, 45, 48, 49, 53, 54, 55, 55b, 57, 58, 59, 60, 61, 62**. Olas: O = 55 · P = 45 · Q = 48 (50 completa) · R = 42 → 34 → 49 → 54 → 55b · S = 43 · T = 53 · 57 · 58 · 59 · 60 · 61 · 62 · 26. Las mejoras de `Mejoras_antes_de_la_1_0.md` son candidatas, ninguna marcada como cerrada.

**Ya previsto que cubre desincronizaciones:** fase 34 (necesidad frente a producto, hallazgo 21 parcial y producto singular), 42 (no comprar sin falsear stock), 49 (multipack: qué es «abierto»), 54 (peso congelado/descongelado como fuente única), 55 (buscador único y desplegable de unidad; no exige identidad por ID, hallazgo 29 sobrevive), 55b (no alimentarios sin macros), 45 (confirmar más claro, qué fruta fue), 53 (partir platos; sin prueba de equivalencia, hallazgo 28), 61 (culillo con dueño), 62 (etapas: objetivo por día como fuente única temporal para plan, compra, barras, avisos, MCP y lector), 60 (objetivo calculado, sin sexo preseleccionado), 43 (progreso, EWMA también en objetivo, fuentes de báscula separadas), 58 (RENPHO solo tendencia), 59 (el nutricionista en solo lectura reutilizando cifras), 26 (MCP con escritura y mismas cifras que Hoy). Mejoras que tocan el patrón: 1 (Plan elige a ciegas, reutilizar `computeDayPortions`), 2, 3, 4 (ticket usa paso de compra como peso de unidad), 5, 6, 7, 8, 10, 11, 12, 13, 14 (descongelar ignora envase abierto), 15, 18, 20, 21, 24 (hora en Casa solo de quien mira), 25, 26, 28.

**Huecos sin cubrir por PRD ni backlog:** macros parciales (15); unidad por nombre (29); política única de redondeo; constantes duplicadas; marca de genérico en `Food`; defaults de creación por varias vías; equivalencia al partir platos en la 53; ficha manual con kcal incoherentes (la mejora 7 cubre importación y la 21 OFF); y, de esta auditoría, casi todo lo demás: hora de confirmación (2), cobertura de descongelar (3, 4), comensales de olla (5), añadidos a mano en compra (6), fórmula de estimación fuera/libre (7), atribución de tandas (8), lista futura (9), hay/no hay sin fila (10) y gramos fantasma (11), frontera de tanda (12), actividad mezclada (13), avisos sin cobertura (16), pack del culillo (17), sobrante comprado (18), extras (19, 20), `firstMeal` en compra (22), copiar al pasado (23), opciones marcadas (24), turno ligero (25), redondeo de sustitución (26), mínimos asimétricos (27), MCP que no cuadra consigo mismo (30) y despliegue manual del MCP.

## 8. Prioridad propuesta

1. **Arreglos de una línea o casi:** pack del culillo (17), sobrante comprado en `leftover` (18), frontera `fridgeDays` compartida (12), borrar `dietFor/slotFor` duplicados (riesgo 4).
2. **Mismo patrón del caso de hoy, visibles a diario:** previsión desde `projectedDay` (1, prompt ya dado), hora de confirmación personal (2), fórmula de estimación fuera/libre desde el motor (7).
3. **Avisos que faltan o sobran cada día:** cobertura de descongelar por cantidades (3) y mismos inputs de `computeNeeds` para avisos (4), avisos sin cobertura (16), hay/no hay sin fila (10).
4. **Compra corta o de más sin verse:** comensales de olla (5), añadidos a mano (6), atribución de tandas (8), lista futura (9), extras (19).
5. **Antes de que el MCP empiece a mentir:** despliegue en CI o huella de versión (riesgo 1) y que sus cifras cuadren entre sí (30).
6. **De fondo, al tocar cada zona:** fuente única de comensales, de cobertura fuera del congelador, de tolerancias, de completitud de macros, de componente de comida (antes de la 53) y de identidad de unidad (con la 55).

*Informe generado el 12-12-2026 a partir de cinco auditorías parciales sobre `master`. Solo lectura: no se ha escrito nada en el repo ni en la PRD.*
