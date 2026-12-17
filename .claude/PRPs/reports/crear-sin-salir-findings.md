# Hallazgos: fase 16 «Crear sin salir del flujo»

Fuentes: revisión de código `/code-review high` (Opus) y critique `/impeccable critique` a 390 px en claro y oscuro (Sonnet; método degradado: sin detector ni subagentes A/B). Consolidado por la sesión principal el 14-11-2026; el HIGH de código se ha comprobado en el código (`savedFoodId` solo se limpia tras un éxito).

## Aplicar

### Código

1. **HIGH · `savedId` reutilizado** — `src/pages/catalog/DishFormPage.tsx:47,125-133`, `src/pages/stock/AddStockPage.tsx:76,112-126`, `src/pages/stock/ReceiptReview.tsx:86,138-145`. Si un alimento se guarda pero falla la lectura y luego se cancela o se abre la sub-vista para otro ingrediente/línea, el siguiente «Guardar y usar» relee el alimento viejo y lo asigna; el nuevo no se crea y lo corregido en el formulario se ignora.
   **Arreglo**: guardar el `savedId` junto a la key del ingrediente/línea y al `SaveFoodInput` con que se guardó; reutilizarlo solo si la key y el input son los mismos. Al abrir la sub-vista para otra key o al cancelar, limpiarlo; al cancelar con un `savedId` pendiente, intentar `fetchFood` y añadir el alimento a la lista (ya existe en la base), sin bloquear si falla. Test en cada página: guardado sin lectura → cancelar → crear otro → se llama a `save_food` con el nuevo.
2. **MEDIUM · cambiar de alimento reinterpreta el rango** — `src/pages/catalog/IngredientEditor.tsx:71-80`. Con 2–3 huevos escritos, al elegir otro alimento los números se toman como gramos (2–3 g de pechuga, 0,03 «huevo campero»).
   **Arreglo**: antes de cambiar de alimento, pasar el rango a gramos con `setRangeUnit(item, null)` y después `withFoodRangeUnit` con el nuevo. Test en `dishes.test.ts` o `DishFormPage.test.tsx`.
3. **MEDIUM · se pierden los ingredientes al volver a «Crear» un plato sustituido** — `src/pages/diets/import/NewDishEditor.tsx:85`. Si el borrador no valida, se deshace el cambio y se llama a `onCancel`: lo escrito se pierde.
   **Arreglo**: en esa rama, `onUndoOther()` + `onDone(draft)` (el plato queda pendiente en «faltan N»). Test en `ImportDietPage.test.tsx`.
4. **MEDIUM · redondeo gramos→unidades altera lo guardado** — `src/lib/dishes.ts:~265`. 100 g con unidad de 55 g → «1,82» → se graba 100,1 g, incluso al abrir y guardar sin tocar nada, y al importar.
   **Arreglo**: en `withFoodRangeUnit` (conversión automática), convertir a la unidad solo si ambos extremos dan un número de unidades con ≤ 2 decimales exactos (|unidades × gramos − g| < 0,05); si no, dejar el rango en gramos (`rangeUnit: null`). `setRangeUnit` manual sigue convirtiendo. Test: 120 g / 60 g → «2» en huevos; 100 g / 55 g → se queda en g.
5. **LOW · `reusedDishIds` no se limpia al deshacer** — `src/lib/dietMissingDishes.ts:102`. El plato sigue en «De tu biblioteca» aunque ya no se use.
   **Arreglo**: en `ReviewStep`, calcular «De tu biblioteca» con los platos del catálogo que algún elemento usa (`isDishInUse`), o quitarlo de `reusedDishIds` en `undoOtherDish`/al cambiar de destino si ningún elemento lo usa. Test.
6. **LOW · unidad con 0 g como unidad del rango** — `src/lib/dietImport.ts:140` y `IngredientEditor` (opciones del rango), `portionRangeUnit`. División entre 0 → Infinity.
   **Arreglo**: filtrar las unidades con `grams <= 0` en las opciones del rango y en `portionRangeUnit`. Test.

### Diseño y accesibilidad

7. **HIGH · foco perdido al abrir y cerrar la sub-vista** (las 4 pantallas) — `QuickFoodForm.tsx:36`, `DishFormPage.tsx:~152`, `AddStockPage.tsx:~213`, `ReceiptReview.tsx:~246`. `document.activeElement` queda en `BODY`.
   **Arreglo**: al abrir, enfocar el título (`PageHeader focusOnMount` o `<h1 tabIndex={-1}>`). Al volver, enfocar el desplegable «Alimento» del ingrediente/línea de origen (o el del formulario de stock) y anunciar en un `role="status"` «Alimento «X» creado y elegido.». Al cancelar, enfocar el mismo desplegable.
8. **HIGH · la sub-vista no dice para qué se crea el alimento** — `QuickFoodForm.tsx:58`.
   **Arreglo**: prop `context?: string` como subtítulo del `PageHeader`: «Para «{plato}»» (o «Para el plato nuevo» si no tiene nombre), «Para la línea «{descripción}»», «Para añadir al stock». El botón del plato: «Usar en el plato».
9. **MEDIUM · ritmo vertical de la ficha «Plato de la dieta»** — `NewDishEditor.tsx:142-146`. Párrafo, «Parecidos», chips y «¿Es uno que ya tienes?» pegados (`gap-2`).
   **Arreglo**: 16 px entre el párrafo y el bloque de elección y entre el último chip y el select; 8 px solo entre «Parecidos» y sus chips.
10. **MEDIUM · la cabecera de «Plato de la dieta» salta** — `NewDishEditor.tsx:136-138`. El subtítulo con el nombre aparece al elegir un parecido y empuja el contenido ~26 px.
    **Arreglo**: subtítulo siempre con el nombre del plato.
11. **MEDIUM · «Usar X» y «Deshacer» en la revisión** — `ReviewStep.tsx:~186`. Tras «Usar X» se vuelve al tope; tras «Deshacer» el foco cae en `BODY` sin aviso.
    **Arreglo**: al volver a la revisión tras editar un plato o alimento, hacer scroll a su fila (como hace el editor de platos con `data-ingredient`) y enfocarla; tras «Deshacer», enfocar la fila restaurada y anunciar «Cambio deshecho.» en `role="status"`.
12. **MEDIUM · el ticket no restaura el scroll al volver** — `ReceiptReview.tsx:~246`, `QuickFoodForm.tsx:36`. Inconsistente con el editor de platos.
    **Arreglo**: al volver, `scrollIntoView({ block: 'center' })` de `[data-line="{key}"]` y foco en su desplegable (junto con el punto 7).
13. **MEDIUM · «Volver al stock» engaña** — `AddStockPage.tsx:~213`. Devuelve al formulario, no a la lista.
    **Arreglo**: «Volver a añadir al stock».
14. **LOW · bloque «Cambiados por otro»** — `ReviewStep.tsx:170,176`. «Usa: X» sin tono apagado.
    **Arreglo**: «Usa: X» en `text-muted-foreground`. Mantener el título «Cambiados por otro» (es el mismo que en alimentos de la fase 15).
15. **LOW · ayuda del rango redundante** — `IngredientEditor.tsx:~178`.
    **Arreglo**: con unidad, «≈ 120–180 g por ración.»; sin unidad, «Por ración, en crudo.».
16. **LOW · chip «Parecidos» elegido poco visible y sin vuelta atrás** — `NewDishEditor.tsx:~152`.
    **Arreglo**: icono `Check` (Lucide) en el chip elegido; pulsarlo otra vez vuelve a «Crear «X»». Mismo cambio en `NewFoodEditor.tsx` para que coincidan.

## Anotar

- **Sub-vista larga para «crear rápido»** (`QuickFoodForm.tsx:60`): unas 3 pantallas (raciones, unidades, Mercadona, formato de compra). Plegar lo avanzado en «Más opciones» es un cambio de diseño del formulario de alimento que afecta también a `FoodFormPage` y a `NewFoodEditor`: mejor en una tarea aparte.
- La critique se hizo sin el detector `impeccable detect` ni los subagentes A/B.
- Datos de prueba que dejó la critique en la base local («Pan de prueba», «Alimento stock prueba»): desaparecen con `db:reset`.
- Fuera de alcance: pedir a Gemini la receta de los platos que faltan.
