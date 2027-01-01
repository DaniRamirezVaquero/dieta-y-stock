---
paths:
  - "src/lib/{stock,foodPresence,foodPack,thaw,freezerCoverage,packProposal,packDraft,fractions}*"
  - "src/pages/stock/**"
  - "supabase/migrations/*{stock,open_keeps,food_keeping,food_stock_mode,freezer_last,thaw,food_open_unit}*.sql"
  - "supabase/tests/{stock,food_presence,freezer_last,thaw}*"
---

# Stock, envases y congelador

La lista de la compra y el ticket, en `lista-de-la-compra.md`.

## Modelo

- Libro de movimientos: `stock_items` + `stock_movements`, vista `stock_levels` (`security_invoker`; columnas nuevas, al final). Cantidad = suma de movimientos. **Nadie escribe en las tablas: solo RPC**. Los avisos se derivan (`stockView.ts`), no se guardan.
- `set_stock_quantity` es la cantidad de **ese envase**, no del alimento (ante un descuadre, mirar los `adjust` y si había otro envase). Admite `consume` (gasto manual, solo baja), distinto de `discard`.
- `for_user` = de quién es una salida de comida (sin él, de la comida); `user_id` = quién la apuntó. El orden de consumo está en `consumo-y-plan.md`.
- **El stock va siempre en peso útil (descongelado)**. `foods.thaw_yield` solo convierte al sacar del congelador (`thawYieldOf`).
- Recongelado (`stock_items.refrozen`, mejora 88): ese envase rinde el 100 %. Se pregunta al pasar de nevera a congelador (`asksIfThawed`: ficha del envase, ficha del alimento y «¿Congelas lo fresco?») y se marca con la RPC `move_stock_refrozen`. La elección de envases al sacar está repetida en SQL (`private.frozen_yield`, para el push). Limitación: abrir un envase recongelado que se queda en el congelador separa una unidad sin la marca.
- En «Repasar el stock» la cifra va por `reviewQuantityText` (#396): cada −/+ tiene que cambiarla, así que no redondea los kilos a un decimal.

## Alimentos «a ojo» (`foods.stock_mode`)

- `weighed` · `by_pack` (solo baja con «Se acabó») · `presence` (hay / no hay, en `food_presence`, fuera del libro; RPC `set_food_presence`). Nada «a ojo» sale del stock al confirmar. `presence` va en la compra sin cantidad y no se reparte por semanas.
- Con multipack (unidad suelta), lo «por envases» se cuenta y se gasta por esa unidad (`countingPack`, TS y `confirm_meal_core`). La cantidad de stock se enseña en la unidad en que se gasta (#278, `stockQuantity`): pesado en gramos (equivalencia de compra solo en pequeño), «Por unidades» en unidades con gramos en pequeño, «Por envases» en envases, «Hay o no hay» sin cantidad. `displayUnit` queda para formularios y comidas, no para presentar stock.
- Lo irreversible (envases) pregunta antes (`ConfirmFinish`); lo reversible lleva «Deshacer».

## Dura en casa (#280)

- «Hay / no hay» con `open_days` = días hasta revisarlo desde `food_presence.changed_at` (`presenceAge.ts`, repetido en `private.missing_items`). Pasado, no cubre la compra ni «hay en casa» del Plan y avisa en Stock, Pendientes y Hoy; nunca «caducado». Sin días, como siempre.
- Renueva cada compra, «He comprado más» y «Sigue habiendo»; deshacer pasa la fecha anterior (`set_food_presence(…, since)`).
- Días por defecto: `proposeHomeDays` (la migración `presence_keeps` usó la misma tabla una vez). El trigger de `opens = false` no borra los días en «hay / no hay».

## Envases

- Paquete conocido: `private.food_pack` (SQL) y `foodPack` (TS) usan el mismo criterio. `add_stock` parte en un envase por paquete lo que entra cerrado al congelador; `pack_grams: null` = no partir.
- Abrir: se separa la **unidad suelta** si el alimento la tiene (`foods.open_unit_id`; TS `foodOpenGrams`) y va a `opened_location`. `foods.open_days` null = no caduca y no avisa.
- **Lo suelto no se abre** (#294): manda `foods.opens` («Es un envase que se abre» en la ficha; false = no se abre ni tiene `open_days`, y al marcarlo se cierra lo abierto). Con `opens` null lo dice el formato: al peso o por piezas «Ud»/«Pieza», sin `open_days` ni unidad suelta (patata, boniato). `isLooseFood` (TS) y `private.food_is_loose` + trigger `stock_items_loose_closed` (SQL), que deja `opened_on` a null venga de donde venga. Si caduca al empezarlo (carne al peso), sí cuenta como abierto.
- `undo_purchase` no cuenta `move` como «tocado».
- Cantidades: cuartos (`fractions.ts`); ¼–1 en singular.

- En la tarjeta de «Hoy» los abiertos se agrupan por alimento y sitio (`mealStockGroups.ts`): la fila de un grupo de varios enlaza al alimento y «¿Se acabó?» los guarda en serie (`useFinishPack`), o solo uno. La receta sigue con un `Notice` por envase (`StockNotices`).
- El aviso de envase abierto (comida y receta) enlaza a la ficha del envase, con vuelta a la comida (`state.back`). Allí se corrigen los días abierto (RPC `set_stock_opened_on`, solo sobre envases ya abiertos).
- Los avisos de la tarjeta de comida de «Hoy» salen de lo que come quien se ve (`stockNotices` recibe `{ ...day, people: shown }`); las cantidades (`mealUsage`, cobertura del congelador, «¿Se acabó?») siguen siendo de toda la casa (#366).

## Descongelar

- Lo que sale del congelador queda marcado (`stock_items.thawed_on`, #313): lo pone y lo quita el trigger `stock_movements_mark_thawed` sobre los `move` (`move_stock_part` y `open_stock_item` la copian al partir). `thaw_needed = false` no se marca. Se gasta en 2 días (`THAWED_DAYS` en `stockView.ts`, repetido en `private.missing_items` y en `_shared/notifications.ts`); la fecha límite de un envase se calcula con `spoilState`, no con `openState`.
- Mover a la despensa lo descongelado, lo del congelador o un plato, y recongelar lo descongelado, pregunta antes (`moveWarning`). «No está descongelado» (`clear_stock_thawed`) quita la marca; «Dónde guardar» la quita si la compra estaba propuesta para el congelador.
- Se avisa solo si lo de fuera no cubre lo de ese día: `coverageOutsideFreezer` (`freezerCoverage.ts`), **repetido en SQL** (`private.covered_outside_freezer` en `claim_due_notifications`). `thaw_needed = false` no avisa. Con menos del 10 % de lo que se come ese día en el congelador tampoco (`MIN_FROZEN_SHARE`, repetido en `private.thaw_items`): es un resto y ya sale en «falta» (#314).
- El aviso de «Hoy» dice cuánto sacar (`thawGrams`) y el nombre de cada fila de «Descongelar» lleva a su ficha. `useThawReminders` vuelve a leer al subirse el plan (`onNeedsSynced`).
- «Pendientes» no dice «Todo al día» sin haberlo comprobado (#217): `useThawReminders` y `useMissingShopping` dan `failed` y `retry`, y la pantalla avisa con «Reintentar». En «Hoy» el fallo sigue callado.
- «Descongelar» (#464): `moveThawReminder` devuelve `{ ok, ids }` y «Deshacer» los devuelve al congelador con `putBack` (`stockPutBack.ts`, el mismo de «Mover»). La fila que sale se sigue pintando con `useLeaving` (solo lo que se ha tocado; en la ficha de Stock identifica la fila por sus envases, no por el primero) y se pliega con `Fold`.
- Se saca lo justo (`thawAmount`, `pickFreezerItems`, `move_stock_part`).
- El texto del push agrupa por corte (`dish_ingredients.prep`, `cuts`).

## Restos por revisar (issue 420)

- Resto = envase pesado con ≤ ¼ de lo que se gastó o se sacó de él, sin unidades enteras (`lib/isScrap.ts`; la lectura, RPC `stock_scraps`; «Sigue ahí», `keep_stock_scraps`, vale para la casa hasta que cambie la cantidad).
- Se pregunta al sacar del congelador («Descongelar» y «Una parte» de `MoveControl`; cifras de «Descongelar» en peso congelado; ni paquetes numerados ni platos), al confirmar (`consumo-y-plan.md`) y en «Pendientes», con aviso en «Hoy» (el último).
- En «Pendientes» la respuesta se guarda al cerrarse el aviso, al contestar otra o al salir (`useScrapAnswers`): un envase vacío no revive, y antes de dejar a 0 se vuelve a leer la cantidad.

## Paquetes de carnicería

- Solo `store = 'butcher'` y al congelador. `add_stock` acepta `entry.packs` (peso y etiqueta: comida o texto ≤ 24). `pack_no` = menor libre del hogar; no se recalcula si cambia el plan. `proposePacks` es puro; `freeNumbers` replica el reparto del servidor.
- **Sobrante (#287):** lo comprado que no va a un paquete no es un borrador: se calcula (`spareGrams`) y se guarda como paquete sin comida «Sobrante» (un pico de menos de 1 g va al último). Los borradores llevan `grams` numérico (0 = no se guarda) y nunca suman más que el total: `setPack` topa en peso + sobrante, `fitTotal` recorta desde el último. No hay estado inválido salvo total 0. `ProposedPack.wanted` = lo que pide el plan.
- El estado (total corregido, recorte, repartir y sus «Deshacer») vive en `usePackDraft`. Corregir el total no descarta lo editado; cambiar de alimento o de sitio, sí (`discard`). En «Añadir al stock» el total es el campo de cantidad: mientras se escribe el ajuste solo se ve, y se fija al salir del campo.
- `GramsField` aplica al salir, con Intro (sin enviar el formulario) o con − / +. La barra (`PacksBar`) y las cifras (`useTween`) comparten curva y 360 ms.
- En «Dónde guardar», meter los paquetes y quitar lo marcado es **una** RPC (`repack_purchase`): en dos llamadas, reintentar tras un fallo duplicaba los paquetes.

## Pantallas

- «No queda nada» (ficha del alimento) deja a 0 cada envase como `consume`, en serie (pregunta antes: un envase vacío no revive), y en «hay / no hay» lo marca «no hay» con «Deshacer».
- **Una sola tarjeta de envase** (#362, `PackCard`), en la ficha del alimento y en la del envase (`/stock/:id`, destino de avisos y platos): «Usar» / «Se acabó», «Mover», «Tirar» y «Corregir», cada uno con su panel (`UsePanel`, `FinishPanel`, `DiscardPanel`, `FixPanel`). Con varias filas se despliega una; de entrada la primera abierta.
- **Envases iguales, juntos** (`lib/stockRows.ts`, solo presentación): cerrados del mismo sitio y peso, y lotes de paquetes exactos; los numerados no. Lo que se hace sobre N se reparte entre las filas reales (`takeFrom`: enteros primero).
- **Deshacer:** lo que saca envases o paquetes enteros va por `remove_stock` (todo o nada, devuelve los movimientos) y `undo_remove_stock` los borra: solo `discard`/`consume` manuales de los últimos 10 minutos sin nada posterior en el envase. Usar una parte (`use_stock_item`) no se deshace. El `created_at` de `remove_stock` es `clock_timestamp()`.
- La ficha del envase que queda a 0 no navega: enseña «Ya no está en el stock» con el aviso para deshacer.
- **Mover (#315):** un solo bloque, `MoveControl`, el panel «Mover» de la tarjeta. No poner otro control de traslado. Las preguntas (`asksIfThawed` y después `moveWarning`) se resuelven dentro; `moveWithUndo` guarda y ofrece «Deshacer». De una parte, deshacer devuelve el trozo como otro envase (ninguna RPC los junta), y deshacer algo metido al congelador quita la marca de descongelado que pone el trigger (`clearStockThawed`). Con una fila de varios, recibe el total y el paquete de la fila (`pack`).
- `use_food_stock` sigue en la base de datos (lo usa el MCP) pero la app no lo llama.
- «Corregir» guarda en serie (cantidad, abierto o cerrado, días) y para en el primer fallo; 0 se rechaza. En una fila de varios, la cantidad son paquetes y solo baja.
- «Stock» agrupa una fila por alimento (`groupByFood`); ficha en `/stock/alimento/:foodId`. La fila enseña lo del sitio que se mira (`lib/stockPlaces.ts`) y suma envases, pero cada compra sigue siendo el suyo: si hay un abierto urgente y además otros, su aviso dice cuánto es lo abierto (`urgentBadge`, #306). «Repasar el stock» edita un borrador y guarda en serie; lo que falla se queda.
- «Poner en la dieta en lugar de…» (`replace_diet_food`, no toca stock). Las funciones de RPC no empiezan por `use` (regla de hooks): `spendStockItem`.
- Un envase abierto del congelador no avisa si lo de fuera cubre lo pendiente.
- Cabecera de Stock (#362): título, buscador, «⋯» (Repasar, Ticket) y «+»; debajo, un segmentado de sitio con «Hogar».
- **En qué comidas se gasta (#359):** fila plegable en la tarjeta del total (`FoodUsesFold`, `?gastos=1`). Cálculo puro en `foodUses.ts` sobre `lines` de `computeNeeds` (cada aportación suelta; no toca `uses`, lo de la compra) y los datos de `loadShoppingStatic` en alcance «semana»: cuenta de hoy al domingo; de la compra del lunes a hoy + 7 va aparte. Sobra/falta solo en lo que se pesa. Las filas (`FoodUseRow`) llevan a `planDayPath` (`?dia=&comida=`).
