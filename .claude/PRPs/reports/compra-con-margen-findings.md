# Hallazgos: Compra con margen (fase 5)

Fuentes, las dos en modo solo lectura:
- **B**: critique de las tres piezas nuevas (Sonnet, 390 px, claro y oscuro). Capturas en el scratchpad de la sesión B.
- **C**: `/code-review high` (Sonnet). Sin CRITICAL ni HIGH.

Comprobado en pantalla por B: la fila de envase compra los gramos reales (2 bandejas = 1160 g), y todos los controles del editor miden ≥ 44 px.

## Aplicar (D)

| # | Grav. | Origen | Qué | Dónde | Arreglo |
|---|---|---|---|---|---|
| 1 | Media | C | **Choque de nombres.** Si el alimento ya tiene una unidad con el mismo nombre que el envase pero otros gramos (ración «bandeja» de 300 g frente a «Bandeja · 520 g»), `withPurchaseUnit` no añade el envase. La fila dice «2 bandejas» (1040 g), pero el editor compra 2 × 300 g = 600 g | `ShoppingRow.tsx:42-46,103`, `purchaseRounding.ts` | En `purchaseFormat`, si `food.units` tiene ese nombre con otros gramos, llamar al envase `«{nombre} de {gramos} g»` (p. ej. «bandeja de 520 g»). La fila y el editor usan así el mismo nombre. `withPurchaseUnit` compara nombre **y** gramos. Test con la unidad «bandeja» de 300 g |
| 2 | Media | B | La línea del margen tiene el mismo estilo que «Llevas X de Y» y las dos compiten | `ShoppingPage.tsx:374-378` | «Llevas X de Y» queda igual. La del margen pasa a apoyo: `text-label font-normal text-muted-foreground` (peso 400) |
| 3 | Media | B | «Raciones principales» es jerga del motor | `ShoppingPage.tsx:376` | Texto: «Pide un 15 % de más en lo que depende de vuestro objetivo, por si sube.» Formatear el 15 desde `SHOPPING_MARGIN` |
| 4 | Media | B | «Lo de casa llega justo: esto es el margen»: «esto» no tiene antecedente claro y el texto no conecta con la cabecera | `ShoppingRow.tsx:28` | «Lo de casa cubre el plan; esto es el 15 % de más» |
| 5 | Media | C | El E2E cubre menos que antes: ya no se comprueba que la fila comprada desde el editor quede marcada (solo «Llevas 2 de N») | `e2e/shopping.spec.ts` | Abrir «Comprado» y comprobar que la fila está ahí y marcada (`boughtGroup(page).getByText(other)` o equivalente). Si el encabezado de cada tienda sigue mostrando el recuento, volver a comprobarlo |
| 6 | Baja | C | `hasMargin` sale aunque ninguna fila lleve margen (todo cubierto por el stock) | `shoppingList.ts:68`, `ShoppingPage.tsx:374` | Calcularlo solo sobre las necesidades que acaban en fila (no en `covered`). Test con todo cubierto |
| 7 | Baja | C | El comentario dice «la carnicería compra siempre a peso», pero ya no es así si hay un producto vinculado | `purchaseRounding.ts:27-30` | Corregir el comentario y añadir un test de carnicería con producto vinculado |
| 8 | Baja | C | Faltan casos límite de la histéresis | `shoppingList.test.ts` | `bought > 0` con `real = 0` y `target > bought` → marcada con `marginOnly: false`; `need.grams = 0` con algo comprado; «nunca pide 0» con `bought > 0` y margen |
| 9 | Baja | B | El editor no dice cuántos gramos son «2 bandejas» | `ShoppingRow.tsx:111-177` | Línea de apoyo bajo cantidad y unidad: «= 1160 g» (`tabular-nums`, `text-label text-muted-foreground`), que se actualiza al cambiar cantidad o unidad; se oculta si la unidad es «g». Test |

## Anotar (no se hace ahora)
- **Unidad en singular en el selector del editor** («bandeja» con cantidad 2): el selector lista nombres de unidad, igual que con las unidades propias. Es coherente con el resto de la app.
- **Hueco de ~12 px sin miniatura** en filas vinculadas sin `thumbnailUrl`: ya pasaba antes. Queda para un repaso de `ProductThumb`.
- **E2E de las cantidades con margen, envase e histéresis**: lo cubren los tests unitarios. El E2E solo comprueba que aparece el texto.
