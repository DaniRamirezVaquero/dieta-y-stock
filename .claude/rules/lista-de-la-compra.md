---
paths:
  - "src/lib/{shopping,householdItems,householdUnits,quantityQuery,lastStore,replaceFood,purchaseRounding,needUses,missingShopping,usePersistedState}*"
  - "src/lib/food{Equivalence,Swaps}*"
  - "supabase/migrations/*food_equivalences*.sql"
  - "src/lib/receipt/**"
  - "src/pages/shopping/**"
  - "src/pages/stock/Receipt*"
  - "public/share-target.js"
  - "supabase/migrations/*{receipts,shopping,household_items,household_manual,replace_diet_food,set_food_store,mercadona_aisles}*.sql"
  - "supabase/tests/{receipts,household_items,household_manual,replace_diet_food}*"
---

# Lista de la compra y ticket

## Cálculo

- La lista **no se guarda**: `computeNeeds` + `buildShoppingList` (puras) sobre `buildDayView`. «Comprado» = `add_stock` (`purchase`, `list_week`); desmarcar = `undo_purchase`. Marcar solo recarga stock y compras.
- Alcance «Semana» o «Toda la dieta» (`dietListEnd`: fin de la vuelta de rotación). `list_week` = lunes de la semana de compra. `computeNeeds` va en **una sola pasada** (una por semana duplicaría preparados y tandas). Solo lo `weekly` se reparte por semana. El estado de la pantalla va por `rowKey` (`listWeek|foodId`).
- Margen: `households.shopping_margin_pct` (0–20, def. 5) solo sobre las principales (`scalableGrams`) y solo cuando de verdad falta algo: si lo de casa cubre la necesidad real, no se pide nada por el margen (#309). En formatos enteros (#282) nunca añade un formato: el número de formatos sale de la falta real sin margen y el colchón solo aprovecha el hueco del redondeo (stock exacto = cubierto); en gramos sueltos se sigue pidiendo en gramos. Histéresis: con algo comprado, solo se vuelve a pedir si no cubre la necesidad real.
- **Mínimo en casa** (#248): `foods.restock_at`/`restock_qty` (envases, solo `by_pack`): con ≤ `restock_at` (el abierto cuenta medio) la fila pide el mayor de lo del plan y `restock_qty`, aunque el plan no lo use. No entra en el aviso «Falta» del servidor.
- Lo ya registrado no se compra (ni la olla de quien tiene `fromPot`). `syncMealNeeds` sube, de una comida de hoy apuntada a medias, solo lo de quien falta (la apuntada del todo ya la ignora el servidor) y avisa con `markNeedsSynced` para que «Hoy» recuente. Las faltas de una confirmación (`missing`) solo se enseñan a quien le faltó (`shownMissing`); «Plan» no vuelve a restar lo ya apuntado.
- Sin formato, paso ni producto con peso se pide de 100 en 100 g (`DEFAULT_PURCHASE_STEP_G`) en todas las tiendas.
- **La cuenta** (#309): `rowFor` deja en `row.basis` lo que no sale de `uses` (puntuales `extraG`, a mano `manualG`, margen, equivalente, mínimo) y `purchaseAccount` (pura) la convierte en filas que siempre suman la cifra: gramos enteros por acumulado y el redondeo de compra por diferencia. El componente no rehace cuentas.
- Un alimento «al peso» = `purchaseStepG` sin unidad de compra. Sin formato propio, se compra por el envase de Mercadona.
- Varios productos por alimento: `foods.mercadona_product_id` es el preferido y `food_products` los que también sirven. **El embebido del preferido necesita la pista `mercadona_products!foods_mercadona_product_id_fkey`.**

## Equivalentes en casa (mejora 87)

- `foods.equivalence_group` junta la misma base en otra forma; solo lo confirma una persona (ficha del alimento, `join_food_group`/`leave_food_group`). `suggestEquivalent` solo sugiere. Sin grupo no se propone nada.
- `food_swaps` (una fila por alimento pedido): aceptado, o rechazado con los gramos que había (no se repite hasta que haya más). Se escribe con `set_food_swap` desde la lista y la revisión de importación.
- La lista cubre por comidas enteras en orden de fecha (`wholeMealsCovered`); sin llegar a una, enseña lo que hay y, si se acepta, descuenta eso. Lo que el equivalente pide para sí va primero.
- Al confirmar, `consumptionProposal` saca del equivalente lo que alcance y el resto de lo pedido. Las macros no cambian. Los avisos de `meal_needs` siguen mirando el alimento de la dieta.

## Lo añadido y lo saltado

- **Alimento nuevo desde el «+»** (#147): la ficha pide la cantidad (`NewFoodAmountField`, `newFoodAmount.ts`) y al guardar se apunta; si apuntarlo falla, la hoja lo deja elegido sin recrearlo. Desde las filas («Cambiar por») no se pide.
- «+» (#311): con algo de la casa de la misma `foodKey` que lo escrito, sale el primero y `SearchStep` no ofrece «Crear a mano».
- **Productos de la casa**: son `foods` con `is_household` y `presence`; en la lista mientras no «haya». `fetchFoods` los excluye salvo `{ withHousehold: true }`. La cantidad vive en `food_presence.want_qty` (se conserva al comprar). RPC `create_household_item`, `add_household_item`, `set_household_quantity`; marcar «No hay» en Stock los mete en la lista (no usar `shopping_extras`, cuya RLS los rechaza). Quitar de la lista borra el alimento, aplazado (`useDeferredRemoval`).
- **Comida a mano** (`shopping_extras`, sin FK directa a `households`): `list_week` = desde qué semana; **se arrastra hasta comprarse o quitarse**. La borran triggers al comprar, no el cliente. No entra en avisos ni lleva margen.
- **«Esta vez no»** (`shopping_skips`): oculta la fila de esa semana, también lo añadido a mano; `private.missing_items` calla los avisos de esa semana.

## Ticket de Mercadona

- `src/lib/receipt/` es puro; escribe solo `import_receipt` (atómica, evita duplicados por código de factura; alias en `receipt_aliases`). **Nada de la sección de pago sale del parser.** El PDF real no se commitea (el fixture está anonimizado).
- El ticket **sustituye** a lo marcado a mano esos días (`markedPurchases.ts`, `replaces` por línea en `import_receipt`): un envase intacto se quita; de uno ya gastado solo entra la diferencia. Lo que vino de otro ticket se reconoce por tener la misma hora que su fila en `receipts`.
- Lo de casa (`foods.is_household`) se empareja en el ticket sin gramos: `import_receipt` aprende el alias y no mete envases; la presencia la apunta `markReceiptPresence`.
- Web Share Target: `public/share-target.js` importado por el SW; solo en build y con la PWA instalada.

## Pantallas

- Fila (#283): una línea (casilla, foto, nombre, cantidad y flecha) **sin subtítulo** (decisión de usuario 1). Casilla, foto y nombre marcan; cantidad y flecha son un solo botón que abre el panel (uno en toda la lista). **Sin gestos de deslizar.** La unidad se corta en el primer « de » («2 bandejas»), con el resto en `sr-only`. Al marcar, la fila espera antes de bajar (`shoppingSettle.ts`, mockear en tests).
- Movimiento (#283): todo panel va dentro de `RowPanelFrame` (la caja lleva `data-panel-box`); abrir, cambiar o cerrar pasa por `holdRow` (`rowMotion.ts`) para que la fila no se mueva, y el foco va con `preventScroll`. Pasillos y tiendas se pliegan con `FoldAway`.
- Estado de pantalla con `usePersistedState` (solo UI, nunca datos personales); por defecto solo Mercadona abierta. E2E: `openAllStores`.
- Mercadona agrupa por categoría raíz (`shoppingAisles.ts`), y va plana si fallan los pasillos.
- Cambiar el alimento de una fila (`replace_diet_food`) cambia dieta, platos y café/leche, todo o nada (`food_in_dish`); no toca stock, alias ni el alimento del batido.
- «Dónde guardar» (`shoppingStore.ts`): propone ubicación a lo comprado hoy y mueve en serie. A la vista solo lo pendiente (`isPendingStoreLine`), lo mismo que cuenta el botón de la lista (#310); lo ya colocado, plegado.
- **Lo que cuenta la compra** (cohesión, #220): lo añadido a una comida (alimento o batido; el batido en la comida del automático, solo la diferencia) y las puntuales. Una tanda se compra entera para su día de cocinar (`computeNeeds` con `from`/`until`; los días de `after` solo aportan tandas cocinadas dentro de la lista). En una semana futura, `shoppingAssemble` resta antes del stock lo que se comerá de hoy a la víspera (`before`). «Hay en casa» es lo mismo en lista, Plan y aviso del servidor: `usableStock` (sin lo abierto y caducado); Plan resta además lo que gastan las comidas de antes. El margen del 10 % del aviso se mantiene; dentro de él, «Plan» dice «casi: faltan N g» sin color de aviso (#325, `ENOUGH_SHARE` en `planOptionInfo.ts`, repetido en `private.missing_items`).
- «Por qué» (#309, `RowAccount`): desde el editor, con una segunda línea de comidas (`mealsSummary`); no en «hay / no hay», productos de casa ni «a gusto». Ocupa el sitio del editor. «¿Cuánto trae el paquete?» solo en despensa con el paso por defecto: crea la unidad «paquete» con `save_food` sobre la ficha recién leída.
- Panel de fila (#233, #283): el editor solo lleva lo de comprar (sin «Dónde lo guardas»: manda `purchaseLocation`); tienda y cambio de alimento van en «Detalles». Las filas «hay / no hay» y de casa abren «Detalles» con la flecha; en casa lleva además la cantidad y «Quitar de la lista». Nada se cierra por tiempo. Con el editor abierto, la casilla equivale a «Comprado» con lo escrito (#308): nunca compra la cantidad de la lista por encima de un 0 u otra cifra.
- Sitio de una compra (#307): `purchaseLocation` (`shoppingStore.ts`) manda sobre `food.location` al marcar (app y MCP) y en «Dónde guardar»; `storeLines` junta las compras iguales en una línea (`itemIds`; la carnicería no) y `atHome` es lo que había sin contar las de hoy.
