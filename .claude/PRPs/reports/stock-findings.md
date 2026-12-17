# Hallazgos: Stock (fase 7a)

Fuentes:
- **Revisión de código** (Opus, `/code-review high`): 0 CRITICAL, 0 HIGH, 7 MEDIUM y 8 LOW.
- **Critique de diseño** (Sonnet, `/impeccable critique`, una sola pasada sin detector): 1 P1, 5 P2 y 6 P3. Quedaron sin ver el estado vacío y parte del modo oscuro.

Se han quitado los duplicados: la unidad de la cabecera frente al campo del envase (P3) se arregla junto al MEDIUM 1. Se han comprobado en el código el aviso con «el … abierto» (`StockNotices.tsx:18`) y el guardado con la cantidad redondeada (`StockItemPage.tsx:61,100`).

Este archivo es **solo de lectura** para la subsesión que aplica los arreglos.

## Aplicar

### Base de datos (`supabase/migrations/20261111130000_stock.sql`, sin commitear: se edita en el sitio, sin migración nueva)
1. **[MEDIUM] Envases vacíos.** `move_stock` y `open_stock` deben rechazar con `invalid_stock` un envase con cantidad ≤ 0. `set_stock_quantity` con `adjust` sobre un envase vacío también da `invalid_stock`: un envase vacío no revive, y si vuelve a haber, se añade otro.
2. **[MEDIUM] Abierto y comprado a la vez.** `add_stock` rechaza `opened: true` junto con `list_week`. Además, `undo_purchase` da `stock_changed` si `opened_on is not null`.
3. **[MEDIUM] Redondeo a 2 decimales.** Hacer `round(quantity, 2)` antes de validar y de calcular `diff` en `set_stock_quantity`, y lo mismo con la cantidad de `add_stock`. Si `round(diff, 2) = 0`, no se escribe ningún movimiento.
4. **[LOW] Permisos.** `revoke execute on function private.stock_quantity(...)` y `private.locked_stock_item(...)` `from public, anon, authenticated`. Acotar el `check` para que en `kind = 'open'` el `delta` vaya a `delta <= 0` en el envase original y `delta > 0` en el separado: basta con prohibir `delta = 0` cuando hay separación, o documentar que `open` admite los tres signos y probarlo. Elige lo más simple y deja un comentario.
5. **[LOW] Casos que faltan en pgTAP** (`supabase/tests/stock_rls.test.sql`):
   - `anon` sin `EXECUTE` en las 5 RPC.
   - Mover, abrir o ajustar un envase vacío da `invalid_stock`.
   - Compra añadida abierta → `invalid_stock`.
   - Abrir un lote comprado y luego `undo_purchase` → `stock_changed`.
   - Cantidad con 3 decimales: se guarda redondeada y repetir el ajuste no crea otro movimiento.
   - Ajustar `plan(n)`.

### Página del envase (`src/pages/stock/StockItemPage.tsx`, `useStockData.ts`)
6. **[MEDIUM] Guardar sin cambios** (`:61,100`). Si el texto del campo no ha cambiado, «Guardar» no llama a la RPC. Cuando la cantidad no son unidades exactas, el campo y la cabecera se muestran en gramos (también la P3 «1 kg» frente a «1000»: cabecera y campo en la misma unidad).
7. **[MEDIUM] Recarga fallida con datos** (`:80` y `useStockData.ts:270-275`). `reload()` devuelve si ha ido bien. Si falla con datos ya en pantalla, se muestra `PlanLoadError` («Reintentar») encima del contenido.
8. **[MEDIUM] Ajustar a 0** (`:108`). Tras un ajuste a 0, navegar a la lista del sitio (`stockLocationPath`), igual que «Desechar».
9. **[LOW] Parpadeo de «Ya no está en el stock»** (`:80-82,114`). En «Desechar» y en «Marcar abierto» con separación, navegar antes de recargar (o sin esperar a la recarga).
10. **[P2] Fecha del plato preparado** (`:~110`). En la cabecera del plato, `Badge` «Hecho el 11 nov» junto a «3 rac. · Congelador».
11. **[P2] Peso de «Desechar»** (`:174`). Separarlo de las otras acciones (margen superior o un separador) y darle estilo `ghost` con texto `text-destructive` e icono. «Marcar abierto» queda como botón secundario.

### Añadir (`src/pages/stock/AddStockPage.tsx`)
12. **[P2] Errores junto al campo** (`:211`, `:151`, `:166`). El mensaje va justo debajo del campo que falla, con `aria-invalid` y el borde `destructive` que ya usa `Field`; no debajo de «Ya está abierto». El botón no salta.
13. **[P2] Formulario en un recipiente** (`:146-215`). Envolverlo en `Card`, como en `StockItemPage`. Añadir el placeholder «Ej. 400» en Cantidad y «Ej. 3» en Raciones.
14. **[LOW] Validación** (`:99,104`). Después de convertir a gramos, exigir `grams > 0` («Pon una cantidad mayor que 0.»). Sin casa, el envío no se queda mudo: el patrón de otras páginas es `if (!householdId) return null` en el render; sigue ese patrón.

### Avisos de «Hoy» y de la ficha (`src/pages/today/StockNotices.tsx`, `src/lib/stockView.ts`)
15. **[P1] Concordancia** (`StockNotices.tsx:18`). El texto no debe depender del género: «**Pechuga de pollo**: tienes un envase abierto en la nevera · abierto hace 5 días», o el que mejor quede sin artículo. Actualizar también los tests y el E2E que buscan el texto.
16. **[P2] Aviso de plato preparado** (`:28`). Bloque neutro (`rounded-card bg-secondary px-3 py-2.5`, texto `text-[13.5px]`, icono `CookingPot` de 20 px) con enlace al envase (`stockItemPath`) cuando hay un solo envase, o a `/stock?sitio=<sitio>` si hay varios. Texto: «Tienes 3 raciones preparadas en el congelador». No es calabaza.
17. **[LOW] Key del aviso** (`:20`). Añadir `dishId` a `StockNotice` y usarlo en la key.
18. **[LOW] «0 latas»** (`stockView.ts:70-72`). Si la cuenta en unidades redondea a 0, mostrar gramos.

### Lista de Stock (`src/lib/stockView.ts`, `StockRow.tsx`, `StockPage.tsx`)
19. **[LOW + P3] Recuento** (`stockView.ts:47-49`, `StockPage.tsx`). `stockSummary` cuenta alimentos y platos distintos (no lotes), y el subtítulo dice «7 productos en casa · 1 abierto».
20. **[P3] Año en la fecha** (`StockRow.tsx:25`). Si el año es el actual, «Hecho el 3 nov». Sirve una función en `dates.ts` (p. ej. `formatDayShort`, que ya existe como `shortDay` interna: exponerla) con test.

### Formulario de alimento (`src/pages/catalog/FoodFields.tsx`)
21. **[LOW] `errorId` en los selectores** (`:177-183`). Pasar `errorId={invalid('purchaseUnit')}` a «Unidad de compra», y lo mismo con la unidad de ración (`invalid('portionUnit')`).
22. **[P3] Bloque «Se compra por»**. El título usa el mismo nivel que el bloque «Ración» (si «Ración» no tiene título, `text-section` de 16 px en los dos). Ayuda más simple: «Una lata o una bandeja cuentan como una unidad. Sin rellenar: carnicería de 100 en 100 g y fruta por unidad.» El múltiplo se deshabilita si hay unidad, igual que en «Ración»; no ocultarlo.

### Datos (`src/lib/today.ts`)
23. **[MEDIUM] Si falla el stock, «Hoy» no cae** (`:41`). Si `fetchStock` falla, seguir con `stock: []` (sin avisos), en vez de `DAY_LOAD_FAILED`. Con test.

## Anotar (no se arregla ahora)
- **[P3] Esqueleto de carga** en `/stock`, `/stock/:id` y `/stock/nuevo`: pintar `PageHeader` y el segmentado antes de que lleguen los datos. Las demás pantallas de la app tampoco lo hacen; si se cambia, que sea en todas a la vez.
- **[P3] Contraste en oscuro** de las filas y la tarjeta del envase frente al fondo. Medir `surface-dark` contra `background-dark` en una pasada de `/impeccable audit` sobre toda la app.
- **Critique incompleta**: queda por ver el estado vacío de un sitio, la despensa y el congelador en oscuro, `/stock/nuevo` en oscuro y el envase abierto en «Hoy» (en la ficha sí se vio). Revisarlo al verificar los arreglos.
- `npm run db:test` no se lanzó en la revisión (Supabase local parado). Lo repite la subsesión de arreglos.
