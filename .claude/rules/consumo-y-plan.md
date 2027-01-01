---
paths:
  - "src/lib/meal{Allocation,AutoAway,Batch,ByEye,Confirm,ConfirmationText,Consumption,Defaults,DefaultsSync,Detail,EditState,Intake,Logs,Mains,Other,Range,RangeLoad,Swap,SwapOptions,Units,Estimate}*"
  - "src/lib/{pendingMeals,extraMeals,freeMeal}*"
  - "src/pages/today/**"
  - "src/pages/{Today,Pending,ResolveRange}Page*"
  - "src/lib/{cookingCard,servingShares,foodShape,plateDrawing}*"
  - "supabase/functions/meal-estimate/**"
  - "supabase/functions/_shared/mealEstimate*"
  - "supabase/migrations/*{meal_confirm,meal_range,meal_other,meal_person,meal_edit,meal_auto,meal_by_eye,meal_free,meal_estimate,extra_meals}*.sql"
  - "supabase/tests/{meal,extra_meals}*"
  - "supabase/migrations/*mcp_{extra,confirm,replace}_meal*.sql"
---

# Consumo y confirmación de comidas

Ver también `plan-y-rotacion.md` (qué se come) y `proteina-y-motor.md` (cuánto, barras y batido).

## Modelo y servidor

- `meal_confirmations` es el registro **de la comida** (lo crea la primera persona); cada persona tiene su `meal_log` y sus salidas (`stock_movements.for_user`). Se enlazan por `plan_date`+`meal`, sin FK directa a `households`. Se escribe solo por RPC (`confirm_meal`, `replace_meal_confirmation`, `undo_meal_confirmation`, `resolve_meals`); el núcleo es `private.confirm_meal_core` / `private.undo_person`.
- **Orden de consumo** (servidor `private.consume_food`; cliente `mealAllocation.ts` y `consumptionOrder`; y el «Se acabó» por envase de `confirm_meal_core`): fuera del congelador antes que dentro, abiertos antes que cerrados, por apertura, nevera antes que despensa, entrada. Los platos preparados (`consume_dish`): nevera → congelador → despensa. **Si cambias uno, cambia los demás.** La propuesta de salida es pura (`mealConsumption.ts`).
- Las salidas viajan con **dos decimales** (`mergeConsumption`) o el envase no queda a 0.
- `meal_logs.from_pot` (no el estado) dice quién **comió de la olla**; las salidas sin dueño son «de la comida» (olla y tanda). `confirm_meal` responde `already_confirmed` si la persona ya tiene registro o si llegan líneas de la comida o `cooked` y alguien ya es `from_pot`. `cooked` entra antes que las líneas; `missing` se acumula por persona.
- **Tanda** (`mealBatch.ts`): la primera persona que come de ella la cocina entera (una ración por persona y comida que queda, esté o no confirmada) y cada persona gasta 1 ración con su línea `dish`. Con algún `from_pot` ya no hay olla ni tanda. Límite conocido: con dos ollas distintas en la misma comida confirmadas por separado, la segunda no se propone.
- Deshacer es persona a persona y falla con `confirmation_changed` si lo que volvería se ajustó, tiró o gastó a mano (`adjust`/`discard`/`consume`), o si de la tanda salió algo de otra persona. Sin nadie `from_pot` vuelven también las salidas de la comida. Los envases abiertos siguen abiertos.
- `confirm_meal` admite 7 días hacia atrás (`CONFIRM_MAX_DAYS_BACK`); lo antiguo, por rango. «En hora» = `DEFAULT_MEAL_TIME − 30 min` (`isConfirmable`, `pendingMeals.ts`).
- `meal_logs.detail` (jsonb ≤ 16 KB, `mealDetail.ts`; `parseMealDetail` → `null` si no vale) guarda lo comido para reeditar (`mealEditState.ts`). `finished` (≤ 8 KB, en el log del primer comensal) guarda lo marcado como acabado; `private.restore_finished` lo devuelve solo si nada lo tocó (usa `clock_timestamp()`).
- Tras confirmar, editar o deshacer: `markPlanChanged()`.
- `add value` a un enum y su uso van en transacciones distintas (o se compara como texto).

## Estados

- `meal_status`: `eaten`, `adjusted`, `other`, `away`, `skipped`, `unrecorded` (macros `null`, no cuenta), `free`. `ateAtHome` (`mealIntake.ts`) dice cuáles gastan stock.
- `resolve_meals` (1–200 comidas, todo o nada, sin plazo, fecha ≤ hoy en Madrid) solo admite `away`, `skipped` y `unrecorded`: nada que toque stock. Rango del cliente ≤ `RANGE_MAX_DAYS` = 31, «hoy» = `todayInMadrid()`.
- **Fuera derivado**: quien está fuera según el plan y no tiene registro cuenta como «Fuera · normal» desde la hora de confirmar. Se calcula al leer (`withAutoAway`), **no se escribe**; un registro real siempre manda. `MealLog.auto` (derivado) ≠ `MealLog.autoConfirmed` (apuntada sola).
- **Comida libre** (`free`): ligera/copiosa = `confirm_meal`, cambiar = `replace_meal_confirmation`, «Normal» = deshacer; «normal» nunca se guarda. Sin registro cuenta como normal, derivada al leer (`freeMealIntake.ts`). Ni `resolve_meals` ni el cron la tocan.
- **Día sin plan** (`isNoPlanDay`: fuera en todas las comidas que piden confirmación): no se deriva ni se autoconfirma nada, sin avisos de proteína, sin resolver en rango. El MCP dice `dia_sin_plan`/`sin_plan`, y su `confirmar_comida` con estado `comida` solo vale en día sin plan.

## Inicio del día (mejora 102)

- `day_cutoffs` (por persona, sin fila 04:00, tope 06:00). `dayClock` (`dates.ts`) convierte el «ahora»: antes del corte es las 23:59 del día anterior, y así el resto de la lógica no cambia. En pantallas, `useAppNow()`; en el MCP, `mealDay`. Una fecha explícita manda siempre.
- Solo lo de comidas. Stock, compra, progreso, salud y el servidor (auto-confirmación, avisos, plazos) siguen el calendario: nada de eso dispara antes del corte por un cambio de día.
- Las pruebas ponen `VITE_DAY_CUTOFF=00:00` (vitest y Playwright) para no depender de la hora a la que corren.

## Se apunta sola

- El cliente calcula (`mealDefaults.ts`, puro) hoy y mañana y lo sube con `sync_meal_defaults`; el cron `auto-confirm-meals` (cada 15 min) lo aplica 2 h después de la hora de cada persona. Una foto con `basis` obsoleta solo se salta si de ella saldría la olla o la tanda (lo de cada persona no depende de las demás). La olla y la tanda salen una sola vez. En local el seed deja `private.auto_confirm_config.since` en `infinity` para que el cron no cambie los E2E a mitad (#148): para probar la auto-confirmación a mano, `update private.auto_confirm_config set since = current_date - 1`.
- **Deshacer = pendiente para siempre** (`private.auto_confirm_skips`); solo confirmar o editar la vuelve a apuntar.
- No apunta el batido (ver `proteina-y-motor.md`).

## Pantallas

- Avisos de la dieta: `todayWarnings` para hoy y días futuros (misma previsión que `ProteinLowCard`); los pasados no avisan. «Hoy» y «Pendientes» pasan por `shownWarnings` (en «Mi día» solo los de quien mira; con la propuesta de aligerar sin responder, su proteína espera) y la fila, además, por `needsAttention`. El texto recibe quién mira (`selfId`/`userId`) y si es hoy; el de otra persona enlaza a «Casa», donde está su tarjeta. En un día pasado los avisos de stock son los de después de comer (`afterMealNotices`).
- Lista de avisos de «Hoy»: qué filas, en qué orden y a dónde llevan es puro (`lib/todayNotices.ts`); la pieza común, `components/Notice.tsx`. Un aviso nuevo de «Hoy» tiene que salir también en «Pendientes» (lo cuenta «Ver los N avisos»).
- Paneles por persona de las tarjetas de «Hoy» (`PanelShell`): apilados a todo el ancho; los ingredientes van en `PanelLines`, uno por línea y con la cantidad siempre al borde derecho (cualquier control de la fila va antes).
- La línea fija se pega en `--notice-top` (`index.css`), que usa también el `scroll-mt` de `MealCard`; `ImportStatusBar` publica su alto en `--import-bar-height`.
- «Hoy» y «Pendientes» abren en «Mi día»; `?vista=casa` enseña la casa. **Todo enlace entre Hoy, Pendientes, ficha, confirmar y rango conserva la vista** (helpers de `routes/paths.ts`). Avisos de stock y descongelado son de la casa; lo demás va por quienes se ven.
- `confirmMealPath`: `?para=yo|<id>`, `?como=fuera|otra|plan`, `?editar=1`, `?batido=1`.
- `QuickConfirm` abre la revisión; solo «Saltada» confirma al instante. `DirectConfirm` es `ConfirmMealForm` sin pintar: lo que guarde el formulario vale para el toque.
- Orden de validación = orden en pantalla: principales, «otra cosa», «Sale del stock». Botón y error en `StickySaveBar`. Con varias personas, el «¿Cómo fue?» de arriba es el único.
- «Resto del plato» (#299, `mealRest.ts`): lo del plato que cuenta kcal y no tiene fila (medidos y básicos). Quitarlo (`rest:<persona>` en las filas quitadas, `detail.restRemoved`) resta sus macros y pone a 0 sus líneas propias, no las de la olla. Quien lo quita todo no puede confirmar «Comí».
- Confirmar: una tarjeta por persona (`PersonPanel`), cada fila con `AmountField` a la derecha y «⋯» (Cambiar por / Quitar) a su izquierda. Lo quitado es el texto `'0'`: no resta macros ni stock.
- Recargar a mitad de confirmar (#327, `confirmDraft.ts`): lo cambiado se guarda en `sessionStorage` y se borra al salir de la pantalla o al guardar. Un campo nuevo del formulario que la persona edite tiene que entrar en `ConfirmDraft`.
- Tarjetas plegables (#361): solo con `asked.length > 1` (`PersonPanel` con `fold`) y en el panel de «también»; se abre la de quien mira (o la primera) y la de «Otra cosa» vacía. El contenido sigue montado (`Collapse`, `inert`), así que **abrir antes de enfocar** y sin animación (`instant`). La cabecera dice estado, lista y error (`summaryOf`, `cardSummary.ts`), con la unidad recordada del campo (`shownAmount`). El pliegue no entra en lo que se guarda. Los tests despliegan con `openCards` (`confirmChoice.ts`).
- «Sale del stock» (#137): lo principal va en el panel «Lo principal» de cada persona, solo lectura. «Cambiar arriba» busca `data-main-line={lineKey}` en `MainsEditor`, y solo se ofrece si algún campo tiene esa línea (`fieldKeys`). Ahí los gramos de la unidad casera van tras «Ver gramos» (no `ShownQuantityText`). «A ojo: no resta del stock» se calla si el alimento está marcado como acabado.
- Topes al confirmar (#301, `amountLimits.ts`): 5.000 g por persona y alimento (`personGrams`, `PERSON_MAX_GRAMS`), 20 kg en una línea sin dueño (`maxLineGrams`), aviso `BigAmountNote` desde 1.500 g. Son del cliente: el servidor sigue en `MAX_GRAMS`, y la comida puntual y la cena ligera no los usan. Con algo mal escrito no se enseñan las kcal de esa persona (`badAmount`).
- **Todo se calcula y guarda en gramos**; la unidad casera es solo presentación (`mealUnits.ts`, `useShownUnit`, `shownQuantity`). La unidad de ración admite ¼, la de compra solo enteras. El batido siempre en gramos. Un campo editable se rellena con `formatNumber` (`formatDecimal` pone punto de millar y se lee mal).
- La unidad elegida al confirmar se recuerda en el móvil (#357, `unitMemory.ts`): clave fecha+comida+persona (o `stock`)+alimento, sin caducidad, las 100 últimas. La da `UnitMemoryScope`; fuera de él (comida puntual, cena ligera) no se recuerda nada.
- Corregir un principal cambia los macros de esa persona (`actualMealMacros`) y la marca `adjusted`; fijos y batido se cambian en «Sale del stock» y no alteran macros. Un campo sin línea (tanda, ración hecha, «a ojo») solo cuenta en macros.
- «Cambiar por» / «+ Añadir» (`mealSwap.ts`): «Cambiar por» entra con `equivalentGrams` (unidades enteras de ración si el alimento tiene); «+ Añadir» con 1 unidad de ración o 100 g y, si falta una principal, el último añadido ofrece «Igualar…» (`compensation`, issue 303). Lo que se enseña (botón o nota) sale de la cantidad del campo, sin estado en `ConfirmDraft`. «+ Añadir» ofrece básicos con ≥ `STAPLE_KCAL_MIN` kcal, que **nunca** salen del stock.
- Ración preparada y «Cambiar por» (#300): quien cambia una principal de un plato no gasta su ración; `consumptionProposal` recibe `fresh` (`freshKey(persona, plato)`, sacado de lo añadido con `replaces` `main:…`) y salen los ingredientes. Quitar o corregir gramos sigue gastando la ración.
- «Otra cosa» (`mealOther.ts`): sobras en raciones enteras, stock o un plato cocinado; no la admite `resolve_meals`.
- Sueltos de la opción (con o sin plato al lado): van en la tarjeta de su persona (`loose`). «A gusto» = `estimatedG` (solo sueltos; lo de dentro de un plato no lo lleva): la misma cifra en macros, propuesta de salida, `computeNeeds` y sobrante (#356). Si tocas una, tocan las cuatro.
- «A ojo» al confirmar (`byEyeRows`): la cantidad va en la tarjeta de cada persona y ajusta macros, no stock. «Se acabó» gasta **un** envase (`by_pack`; de un lote cerrado uno solo, lo abierto entero; `packCount` en `mealFinish.ts` es su espejo en la pantalla, que enseña «Quedan N») o marca «no hay» (`presence`). La pregunta cambia según el modo (`finishTexts`).
- Restos al confirmar (issue 420, antes «Usar todo»): si `isScrap(resto, total que gasta la comida)` (`lib/isScrap.ts`: ≤ ¼ y no unidades enteras) y no lo cubre `pendingOf`, «Sale del stock» pregunta una vez por alimento, visible plegada. «Ya no queda» sube la salida, no los macros ni marca ajustada; corregir la cantidad descarta la respuesta; «Sigue ahí» se apunta tras guardar (`keepAnswered`, sin que un fallo estropee nada). `ReviewStock` lo anuncia en neutro y sigue abierto. `DirectConfirm` no pregunta. `leftoverAfter` usa la misma holgura de 0,5 g que `private.consume_food`.
- Tarjeta plegada (#124, `CollapsedActions.tsx`): qué comidas ofrecen acciones lo decide `MealCard` (`quickCollapsed`); a quién se confirma sigue en `MealConfirmation` (prop `compact`) y `QuickConfirm` (`compact`), y «Cambiar» en `useMealSwitch`, compartido con la desplegada. Solo se monta plegada. Sus «Cambiar …» llevan `aria-expanded`: los E2E que despliegan todo los excluyen con `hasNotText: /^Cambiar/`.
- Toda tarjeta usa `MealToggle` y, por persona, `PersonRows` plegada o `PanelShell` abierta, con el estado de `personState.ts` (única fuente de icono y texto). Quien tiene la comida quitada (`eatsNothing`) no entra en «confirmar» ni cuenta para platos distintos. Con platos distintos no hay `h2`, y el botón de la cabecera no contiene texto (en E2E localizar la tarjeta por texto y el botón con `[aria-expanded]:not([aria-haspopup])`). Los «⋯» llevan `aria-expanded` (los E2E que despliegan excluyen `[aria-haspopup]`). Helpers de test: `src/test/confirmChoice.ts`.

## Raciones hechas, último día y puntual que coincide (#324)

- La ficha de cocina decide qué sale de raciones preparadas con `readyDishes` (líneas `dish` de `consumptionProposal`, solo quien está en casa y sin registro), no con una cuenta propia. Con todos los platos de la opción cubiertos la receta va plegada y los sueltos, a la vista.
- En ficha y tarjeta de «Hoy» la fecha de lo abierto sale de `mealDeadlineText`; lo que gasta cada envase, de `takenByItem` (orden de `mealAllocation.ts`) y solo si la comida es de hoy. Stock sigue con `openDeadlineText`.
- La puntual a ≤ 30 min de una comida pendiente avisa (`extraClash.ts`); «Es en lugar de…» abre la confirmación en «Otra cosa».

## Comida puntual (`extra_meals`)

- En «Hoy» (#448): fichas «Comido»/«Editar» plegada (`extraConfirmable`); el gesto vive en `useExtraGesture` (en `TodayPage`, porque las barras del día no pueden subir antes que la tapa); si «Ahora» es una puntual, ni se despliega la comida siguiente ni se le desplaza. `useScrollToMeal` vuelve arriba si no hay comida marcada y el esqueleto ya se había movido.
- Sin nombre, el título es lo escrito (hasta 500 caracteres): plegada se recorta a dos líneas (`clampTitle` de `MealToggle`, #469), igual que «¿Borrar «…»?».
- Hueco con hora propia que no sustituye a ninguna comida. Solo `select`; se escribe por `save_extra_meal`, `confirm_extra_meal`, `undo_extra_meal`, `delete_extra_meal`. **Nunca se confirma sola** (el cliente confirma tras guardar una fecha pasada).
- `extra_meal_items` tiene FK directa a `households` (sin ella no se podría borrar la casa). Sus salidas llevan `stock_movements.extra_meal_id`, `plan_date` y `meal` null: lo que filtra por fecha+comida las ignora; lo que mira solo la fecha las cuenta.
- Si cambias el orden de `consume_food`, ver arriba (`mealAllocation.ts`).

## Comer fuera, estimado con IA

- Edge Function `meal-estimate` (solo texto, nunca fotos; cupos por casa; reserva de modelo; 503 `unavailable` → el cliente ofrece copiar el prompt). **Confirmar nunca depende de la IA** y no se registra el texto del usuario.
- `estimate_source` (`google`, `gemini_app`, `manual`, `sizes`) solo en `away`/`free`. Con cifras se guarda `away_size = 'normal'` y mandan los macros. El borrador vive en `localStorage` 2 días. Vía «Tengo foto»: se copia un prompt a la app de Gemini y se pega la respuesta; la foto no llega a la API.
- Trampa de tests: `beforeEach(() => mock.mockReset())` sin llaves lo llama como limpieza.

## «Cómo repartirlo» (issue 365)

- En la ficha de cocina con ≥ 2 comensales, `ServingCard` (`src/pages/today/serving/`): `FoldSection` siempre plegado; el SVG se construye al abrirlo la primera vez.
- Lo que se reparte sale de `buildServingSplit` (`servingShares.ts`): principales y fijo por ración que no es igual para todos, sin básicos, «a gusto» ni tanda. Cucharones usa `potShare` (la olla), no esos alimentos.
- Vista de partida: cucharones si algún plato empieza por una palabra de `POT_DISHES`; la elegida se recuerda en `localStorage` por opción.
- Dibujos sin un gráfico por alimento: `foodShape` (palabras del nombre y, si no, `main_kind`) elige silueta y tono; `plateLayout` es determinista y el área de cada persona es proporcional a sus gramos **dentro de cada alimento** (hay test). Como mucho 4 alimentos dibujados.

## Apuntado en días sin dieta (issue 302)

- Una comida con registro real que ninguna dieta vigente trae (vigencia cambiada, dieta borrada o nueva sin esa comida) sale igual en «Hoy» (`recordedMeals`, `RecordedMealCard`), con «Cambiar» y «Deshacer». No se mete en el menú: cantidades, avisos y pendientes no la ven.
- «Cambiar» abre la revisión con `recordedEntry` y sin «Comí» (no hay plan que repetir); una libre así solo se deshace.
- Mientras dura el gesto de recién confirmada la tarjeta lleva `data-celebrating`: un E2E que vaya a tocar algo dentro espera a que no quede ninguno (issue 386; la tapa tarda 350 ms en salir y no sirve de señal).
