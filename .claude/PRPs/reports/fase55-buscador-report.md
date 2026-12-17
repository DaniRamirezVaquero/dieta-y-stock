# Informe de implementación: fase 55, buscador y cantidad estándar

## Resumen
Un buscador de alimentos único (`FoodSearchSelect`: lo propio con 3 y «Ver más», debajo Mercadona con 5 y «Ver más», y «Crear «X» a mano»), la ficha rellena al tocar un producto («Guardar y usar»), «De casa» sin parpadeo y cantidad con unidad (`AmountWithUnit`) donde se elige una cantidad. Sin migración ni Edge Functions: producción no necesita nada.

## Reparto
La tarea E (cantidad con unidad) se delegó en Codex; la revisión encontró fallos reales y gran parte se reescribió. El resto lo hizo la sesión de implementación.

## Validación
- Typecheck, lint (sin avisos nuevos), build y suite con cobertura por encima del 80 %.
- E2E `shopping`, `stock`, `mercadona`, `catalog`, `plan` y `receipt` en verde.
- `/code-review high`: 5 hallazgos, todos arreglados con test donde había lógica.
- Revisión visual a 390 px en claro y oscuro (y «Usar» y el buscador a 360 px).
- `impeccable detect`: 0 hallazgos. `impeccable-finish-reviewer`: sin P0 ni P1; 4 P2 aplicados. La crítica se hizo con ese revisor y el detector, no con las dos valoraciones aisladas que pide `/impeccable critique`, y no se guardó instantánea.

## Desviaciones y arreglos fuera del plan
- El desplegable de unidad enseña cerrado solo el nombre («Docena»); los gramos van en la lista.
- `e2e/mercadona.spec.ts` esperaba el envase en la fila; desde el 10-12-2026 va en «Detalles»: se actualizó el spec.

## Pendiente (fuera de la fase)
- `import_diet` no guarda `mercadona_product_id` de los alimentos creados desde un producto en la revisión de la importación (haría falta migración).
- La ficha ofrece «Usar como formato de compra» aunque ese ya sea el formato.
- Los tests de desplazamiento de `TodayPage` fallan a veces con la máquina cargada.
- La pantalla de confirmar comida pasará a estas piezas en la fase 45.
