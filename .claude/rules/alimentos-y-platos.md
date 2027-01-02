---
paths:
  - "src/lib/{foods,foodNames,foodMacros,foodSearch,foodDefaults,foodProducts,foodData,lookalikeFoods,productDraft,unitNames,genericFoods,foodEnvase,foodUnitsPreset}*"
  - "src/lib/{dishes,dishRange,dishRecipe,dishSteps,dishPrep,mainKinds}*"
  - "src/pages/catalog/**"
  - "src/components/{FoodSearchSelect,SearchSelect,LeaveGuard}*"
  - "src/pages/stock/AddStockPage*"
  - "supabase/functions/food-search/**"
  - "supabase/functions/_shared/usdaFoods*"
  - "supabase/migrations/*{catalog,capitalize_unit,dish_prep,food_main_kind}*.sql"
  - "supabase/tests/{catalog,starter}*"
  - "src/lib/{foodAppearances,foodNameSearch,foodSettingsSummary}*"
---

# Alimentos, ficha, búsqueda y platos

## Datos

- Las unidades se guardan con mayúscula por trigger: **comparar siempre sin distinguir mayúsculas**.
- `save_food`: una clave ausente = no tocar; vacía = quitar. Tipo de ración (`main_kind`) y sus topes en `mainKinds.ts`.
- `dish_ingredients.prep`: corte de la pareja plato+alimento (≤ 40); la IA solo lo pone si la dieta lo dice.
- El rango por ración se escribe en la unidad del alimento y se guarda en gramos; solo pasa a unidades si cabe exacto.
- Fusionar platos a mano en producción: repuntar `diet_option_items`, `cooking_batches`, `stock_items` y `meal_needs.dish_ids` antes de borrar.

## Crear sin salir del flujo

- `QuickFoodForm` es una sub-vista por estado, no ruta: el borrador (plato, ticket, stock, compra) se conserva; al volver se restaura foco y se anuncia. `createFood` devuelve `savedId` para no duplicar al reintentar. En el ticket no re-emparejar al añadir.
- `FoodSearchSelect` es el buscador de alimentos (propios + Mercadona + crear); `SearchSelect` para listas cerradas (con opciones que dependen de lo escrito, dar `selectedLabel`).
- **Todo selector de alimento, y toda lista larga del catálogo, usa el buscador común** (`FoodSearchSelect` para alimentos, `SearchSelect` para listas cerradas), nunca un `NativeSelect` con la lista entera. Si un selector nuevo no puede usarlo, se justifica en el propio cambio. Para elegir solo de lo de casa: sin `onCreate` y `mercadona={false}`; `searchOnly` si la lista no debe salir sin escribir.

## Ficha

- Alimento nuevo: `nameSearch` es el paso de búsqueda (su presencia marca «nuevo»). Orden: nombre → parecidos → Mercadona → tipo → macros → compra/guardado → «Más ajustes» (cinco grupos plegables, `FoldGroup`: Conservar, Al abrirlo, Unidades, Ración, Compra; montados con `hidden`, en tests abrir el grupo antes; al crear vienen abiertos los dos primeros).
- **Nada propuesto pisa lo escrito**: macros automáticos (USDA vía `food-search`, luego Open Food Facts; solo el nombre viaja), tipo, nevera, conservación y producto. Los candidatos OFF que no cuadran en kcal se descartan (los de USDA no). Gemini, solo si nada se aplicó.
- `food-search` y `mercadona-product` deben responder `OPTIONS`. Secreto `USDA_API_KEY`; `USDA_FAKE=1` solo local.
- Salir con cambios pide confirmación (`LeaveGuard`); en la sub-vista, sin ruta, «Volver» usa `LeaveConfirm`.
- «¿Caduca una vez abierto?» es `openDays !== ''` salvo que la persona toque la casilla (`openExpires`, solo de la ficha, no se guarda). En despensa «Se congela» no se ofrece y se enseña «Aguanta» sin cambiar el dato.
- Las unidades se crean solo en «Unidades»; «Se sirve en», «Se compra por» y las sueltas solo las eligen.
- Lo de descongelar solo sale si el alimento puede acabar en el congelador (`canThaw`) o ya está marcado.
- «Cómo se gasta» (#138, `StockModeSection`): el «envase» de «Por envases» es la unidad de compra, sin dato propio (`foodEnvase.ts`; las unidades escritas allí llevan `envase: true`, no una key especial: la key acaba siendo el id). Obligatorio solo si `draft.id === undefined`. «Por unidades» (#276) es preset de `weighed` + unidad de ración contable (`foodUnitsPreset.ts`, marca `portion: true` al escribirla; `usageChoice` solo de la ficha): sin modo guardado nuevo, y al reabrir se deduce del nombre contable de la unidad (vaso/cacito/cucharada = «Se pesa»).
- Propuestas (`withStockProposal`, `stockProposalNote`): «Básico» sale por nombre (`isStapleName`); el reparto de kcal solo propone hidrato a partir de 15 g.
- La barra «Guardar» llega a `FoodFields` como `footer` y no se pinta mientras se busca (salvo error del nombre). «Crear a mano» del desplegable pone `skipNameSearch` vía `FoodPrefill.manual` (solo si ya buscó en Mercadona).

## Tests

- Las pantallas que montan estos hooks deben mockear `@/lib/foodSearch`, `@/lib/dietFoodSearch` y `@/lib/mercadona` (`searchMercadonaProducts`, y `fetchProductEan`/`fetchOffMacros`/`lookupByProductName` al crear desde producto). Ayudante `openManualFood`.
- Mejora 79: el contramuslo va por gramos; `load_history_catalog` ya no le pone ración por unidades (la unidad «ud» queda para comprar).

## Alcohol (#473)

- `foods.has_alcohol`: la ficha guarda las kcal de la etiqueta. Dentro de un plato cuenta `asInDish` (`nutrition.ts`: kcal de los macros); suelto, completas. Toda línea nueva que venga de un plato pasa por ahí, también al restar (`MealExtra.dishShare`). No se corrigen kcal a mano.
- El nombre la propone con la misma regla en `isAlcoholName` y `private.is_alcohol_name` (un trigger la pone al insertar; `save_food` manda si llega la clave). Añadir una bebida = tocar las dos y sus dos tests.
- Limitación aceptada: en platos sin cocinar (sangría, tiramisú) tampoco cuenta el alcohol.
