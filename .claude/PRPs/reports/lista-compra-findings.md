# Hallazgos: Lista de la compra (fase 7b)

Fuentes:
- **Revisión de código** (Opus, `/code-review high`): 0 CRITICAL, 3 HIGH, 5 MEDIUM y 2 LOW.
- **Critique de diseño** (Sonnet, `/impeccable critique`, pasada directa a 390 px en claro y oscuro): 1 P1, 5 P2 y 6 P3. Quedaron sin ver el aviso de persona sin medidas, las notas de tanda y de batido, y la semana sin dieta.

Este archivo es **solo de lectura** para la subsesión que aplica los arreglos.

## Decisiones de diseño (las tomó la sesión principal; confirmar con el usuario)
- **D1. «Comprado» se mide con lo que queda de las compras de esta semana.** Hasta ahora era la cantidad comprada al principio. Así lo comprado y la necesidad cubren el mismo periodo: de hoy al domingo, frente a lo que sigue en casa. La fila se marca si lo que queda de esas compras, sumado al stock de otras semanas, cubre la necesidad. Cuando la fase 9 descuente lo comido, la fila volverá a pedir lo que falte, y eso es lo correcto.
- **D2. Al abrir un envase separado, el nuevo hereda la semana de la lista.** `open_stock` copia `list_week` al envase que separa. Así sus gramos siguen contando como «comprado» y no también como stock (arregla el HIGH de la doble cuenta). Esto exige una migración nueva y pequeña.
- **D3. Una tanda que ya se ha cocinado no vuelve a la lista.** Si `cookOn < hoy`, no cuentan sus fijos de tanda ni las principales de los platos de la tanda en sus comidas pendientes. Las tandas que se cocinan una semana para comidas de la siguiente quedan anotadas.

## Aplicar

### Base de datos
1. **[HIGH, D2] Migración nueva** `supabase/migrations/20261112120000_open_keeps_list_week.sql` (después de `20261111130000_stock.sql` y de la `20261111120000` de la fase 14):
   - `create or replace function public.open_stock` es la misma que en `20261111130000_stock.sql` (con los arreglos de la 7a: rechaza envases vacíos), pero el envase separado copia `list_week` del original.
   - Mantener `revoke`/`grant`.
   - Añadir un test pgTAP en `supabase/tests/stock_rls.test.sql`: al abrir una compra con unidad de compra, el envase nuevo tiene la misma `list_week`; `undo_purchase` sobre el nuevo da `stock_changed`.
   - Ajustar `plan(n)`.
   - Regenerar los tipos solo si cambian; `database.ts` no se commitea con tablas de la fase 14.

### Cálculo (`src/lib`)
2. **[MEDIUM, D1] Lo comprado es lo que queda en casa.**
   - `fetchWeekPurchases` pasa a devolver los envases de `stock_levels` con `list_week = monday` (`itemId`, `foodId`, `grams` = cantidad actual).
   - `shoppingList` usa esa cantidad como `bought`.
   - Los envases de esta semana que ya no están en `stock_levels` (vacíos) no cuentan.
   - Para desmarcar hacen falta todos los ids de las compras de esta semana: la consulta de `stock_items` por `list_week` sigue sirviendo para conocerlos.
   - Tests: compra parcialmente consumida (ajuste a la baja) que deja la fila sin marcar.
3. **[HIGH] Coma flotante en `shoppingList`/`purchaseRounding`.**
   - `GRAMS_TOLERANCE = 0.01`: `net` y `remaining` por debajo de la tolerancia valen 0.
   - Redondear a 2 decimales antes de comparar.
   - La compra propuesta nunca queda por debajo de lo que falta tras redondear a 2 decimales: redondear hacia arriba (`Math.ceil(x * 100) / 100`).
   - Tests de los dos casos de la revisión (300,0000001 g y unidad de 33,334 g).
4. **[MEDIUM, D3] Tandas ya cocinadas** en `shoppingNeeds`. Necesita `today` como entrada. Tests: tanda cocinada ayer (no cuenta) y tanda que se cocina hoy (cuenta).
5. **[LOW] Cantidad de una fila marcada.** Si lo comprado no cae justo en el formato de compra, mostrarlo en gramos.
6. **[MEDIUM] Personas sin medidas por `userId`.**
   - `peopleWithoutTarget` pasa a ser `Array<{ userId, name }>` y el enlace usa `profilePath(userId)`.
   - Tests con dos personas del mismo nombre.
   - El texto del aviso va a 13,5 px, como el aviso de `DESIGN.md` (hoy está en `text-body`, `ShoppingPage.tsx:219`).

### Pantalla Compra (`src/pages/shopping/`)
7. **[HIGH] Carreras al recargar** (`ShoppingPage.tsx:132-137`).
   - Numerar cada recarga del stock y aplicar solo la última.
   - Guardar `monday` dentro del estado del stock y descartar las respuestas de otra semana.
   - Test con dos filas y respuestas desordenadas.
8. **[LOW] Doble clic** (`:139-140`).
   - Llevar los alimentos ocupados en un `useRef<Set>`, comprobado antes del `await`.
   - Test de doble clic, que solo debe hacer un `addStock`.
9. **[MEDIUM] Fallo de recarga tras una compra que sí se hizo** (`:162`).
   - La fila se da por comprada: se cierra el editor y la casilla queda marcada.
   - El fallo de la recarga sale aparte, como aviso general con «Reintentar» (`PlanLoadError`).
   - Test.
10. **[MEDIUM] Desmarcar a medias** (`:177-183`).
    - Primero comprobar en local qué compras se han tocado: tienen menos cantidad que la compra o están abiertas. Si alguna se ha tocado, no deshacer ninguna y avisar.
    - Si no, intentar deshacer todas y juntar los fallos.
    - El aviso dice cuántas se han deshecho.
    - Test con varias compras y un fallo en medio.
11. **[P1] Foco al marcar con teclado** (`ShoppingRow.tsx:82`).
    - Mientras está ocupada, la casilla no usa `disabled`: usa `aria-disabled` y su `onChange` ignora el cambio, así el foco no se pierde.
    - Test: el foco sigue en la casilla tras marcar.
12. **[P2] Respuesta inmediata al marcar.** Actualización optimista: la casilla se ve marcada (o desmarcada) al instante y vuelve atrás si falla. Mantener `aria-busy`.
13. **[P2] Error de fila** (`ShoppingRow.tsx:131-135`).
    - Icono `TriangleAlert`, el texto con un `Link` a Stock («ajústala en Stock»).
    - Se borra al tocar de nuevo la fila o al cerrar el editor.
14. **[P2] Editor sobre una fila marcada** (`:107-130`). Si `row.checked`, el botón dice «Comprar más» y añade otra compra; no da a entender que es la primera.
15. **[P2] «Ya lo tienes en casa»** (`ShoppingPage.tsx:271-272`).
    - `summary` con `flex items-center justify-between list-none`, sin marcador nativo (incluido `::-webkit-details-marker`) y con `ChevronDown` de Lucide que gira al abrir.
    - Quitar el hueco de unos 59 px.
16. **[P2] Semana pasada** (`:106-110`, `:201-207`).
    - Si se muestra la tarjeta de semana pasada, no se pinta el botón ghost «Esta semana».
    - El título pasa a ser «La semana del 2–8 nov ya pasó» (`formatWeekRange`).
17. **[P2] Separación entre filas** (`ShoppingRow.tsx:79-81`, `ShoppingPage.tsx:250`).
    - `gap-1` (4 px) o un separador fino entre filas.
    - `min-h-12` en cada fila para un ritmo uniforme.
    - Comprobar que la zona táctil de la casilla no alcanza a la fila vecina.
18. **[P3] Cantidad de una fila marcada** (`ShoppingRow.tsx:91`): `text-muted-foreground` cuando está marcada.
19. **[P3] Escape en el editor** (`:54-62`): cierra el editor y devuelve el foco al ⚙.
20. **[P3] Botón «Esta semana»** en semanas que no son la actual (`ShoppingPage.tsx:107`): alinear con `-ml-3` (o `outline` pequeño), como en Plan, si allí ya se resolvió igual. Si no, alinear.

## Anotar (no se arregla ahora)
- **Tandas entre semanas**: una tanda que se cocina el domingo para comidas del lunes siguiente no entra en ninguna lista. Ver al hacer la fase 9.
- **Fijos «por tanda» sin tanda guardada**: la cebolla y el pimiento de la demo salen a 500 g porque cuentan una vez por almuerzo. Valorar un aviso en la lista que proponga la tanda.
- **[P3] Semanas lejanas**: se descuenta el stock de hoy en semanas muy futuras. Es decisión de producto; dejarlo.
- **[P3] Botón ⚙ en `ghost`, sin borde**: excepción a `DESIGN.md` por densidad. Anotarla en `DESIGN.md` en la próxima pasada de `/impeccable document`.
- **Sin ver en la critique**: el aviso de persona sin medidas, las notas «Incluye una tanda» y «Para el batido», y la semana sin dieta. Verlos al comprobar los arreglos.
- **Base local**: la fase 14 la reseteó sin la migración de stock. Se aplicó a mano (`20261111130000`) encima de la de la 14, y la critique dejó datos de prueba en el stock.
