# Hallazgos: Importación de dieta (fase 4)

Fuentes: `/impeccable critique` (subsesión B, Nielsen 27/40; sin preview en vivo, solo código y capturas) y `/code-review high` (subsesión C, 9 hallazgos). Consolidado el 02-11-2026 en la sesión principal. Los dos HIGH de código se han comprobado en el código (`dietPayload.ts:82` manda `id: unit.id ?? null` mientras las referencias usan `key`).

Este archivo es de solo lectura para la subsesión de fixes.

## Aplicar

### Código (lógica y datos)
1. **[HIGH] Unidad añadida en la revisión a un alimento nuevo** — `src/lib/dietPayload.ts:82`: las referencias apuntan al `key` de la unidad, pero el payload manda `id: null` y la RPC genera otro uuid, así que salta un 23503. Arreglo: mandar `id: unit.id ?? unit.key` (o fijar `id = key` al pulsar «Listo» en `NewFoodEditor`). Test de payload.
2. **[HIGH] Unidad quitada de un alimento nuevo que usa un plato nuevo** — `src/lib/dietProblems.ts:65` y `ImportDietPage.tsx:121` (`replaceFood`): el `unitId` del ingrediente (y el `unitName` de los elementos) se queda colgando. Arreglo: al reemplazar un alimento nuevo, vaciar los `unitId`/`unitName` que ya no existan y dejar el nombre en `sources`. Además, `findProblems` debe detectar los `unitId` que no están en las unidades del alimento y mostrarlos como problema de unidad. Tests de `dietProblems` y de la página.
3. **[MEDIUM] Comprobación de nombres duplicados** — `dietPayload.ts:69`: compara también el catálogo consigo mismo y sin acentos, así que «Atún»/«Atun» en el catálogo bloquea cualquier importación. Arreglo: comparar solo cada nombre nuevo contra el catálogo y contra los otros nuevos.
4. **[MEDIUM] Mensajes de FK falsos al importar** — `catalogErrors.ts:24`: `importDiet` muestra textos pensados para borrar («Borra la dieta antes»). Arreglo: `importDiet` traduce 23503 / las FK con su propio mensaje («Algo de la dieta ya no existe en tu catálogo. Vuelve a pegar el JSON y revisa.»), sin tocar los mensajes de borrado.
5. **[MEDIUM] Casos que faltan en pgTAP** — `supabase/tests/diets_rls.test.sql`: plato ajeno, unidad ajena o de otro alimento, ingrediente de un plato nuevo con un alimento ajeno, reutilizar un id existente (23505), e INSERT/UPDATE directos del intruso (42501 o 0 filas).
6. **[LOW] Texto vacío convertido en 0** — `dietSchema.ts:53` (`requiredNumber`): `""` pasa a 0. Arreglo: si el texto está vacío, que zod dé error de obligatorio. Test.
7. **[LOW] La RPC acepta dietas inválidas** — `20261101140000_diets.sql:157`: deja pasar un bloque libre con opciones y una dieta sin `slots`. Añadir las dos condiciones a `invalid_diet` y su test pgTAP.
8. **[LOW] Se guarda lo que no se usa** — `ReviewStep.tsx:156` y `dietPayload.ts`: listar y guardar solo los alimentos nuevos y las unidades nuevas que se usan, igual que con `usedDishes`.

### Diseño (critique)
9. **[HIGH] «Para resolver» queda escondido** — `ReviewStep.tsx:130/201`. Arreglo:
   - Mover el panel justo bajo la cabecera, antes de «Vigencia».
   - Con problemas pendientes, el botón dice «Guardar dieta (faltan N)» y al pulsarlo lleva el foco al panel.
   - El panel va en un recipiente (`Card` o panel tintado), con un `h2` o `aria-labelledby` (`ProblemsPanel.tsx:35-72`).
10. **[HIGH] Errores del JSON en bruto** — `PasteStep.tsx:76-84`, `dietSchema.ts` (`formatIssue`). Arreglo:
    - Traducir los mensajes más comunes de zod a frases claras («Falta la lista de comidas», «La semana tiene que ser 1 o 2»).
    - Botón «Copiar errores» (con `copyText`) que copie un texto listo para la IA: «Corrige estos errores del JSON y devuélvelo completo:» + la lista.
    - Al fallar, el foco va al textarea.
11. **[HIGH] Detalle demasiado largo y con nombres duplicados** — `DietSchedule.tsx:14-28/54`. Arreglo:
    - Cuando la opción es un solo plato, el nombre de la opción es el enlace y no se repite debajo.
    - Columna del día más estrecha (≈ 56 px, o abreviada «Lun»).
    - Marcar la semana de rotación en curso de la dieta vigente con una etiqueta «Esta semana».
12. **[MEDIUM] Botones de volver distintos** — «Volver a pegar», «Volver a la revisión» y «Volver a la lista»: mismo aspecto que `BackLink` (chevron), aunque sean botones (`ReviewStep.tsx:88`, `NewDishEditor.tsx:39`, `NewFoodEditor.tsx`).
13. **[MEDIUM] Tarjetas de platos y alimentos nuevos** (`ReviewStep.tsx:141-169`):
    - La tarjeta entera es pulsable, con chevron, y sin el botón a todo el ancho.
    - La insignia de aviso dice el motivo («Falta una unidad», «Revisa los ingredientes»).
    - Quitar la insignia de tienda.
14. **[MEDIUM] Resumen «Comidas»** (`ReviewStep.tsx:187-193`):
    - Líneas en `text-body`.
    - El subtítulo de la cabecera dice «{n} semanas», sin el recuento de «comidas», que confunde.
15. **[MEDIUM] Sub-vistas sin contexto** (`NewDishEditor`/`NewFoodEditor`): subtítulo con el nombre del plato o alimento («Pollo al curry con arroz»).
16. **[MEDIUM] Se pierde lo pegado al salir** (`ImportDietPage.tsx:35`): guardar el texto pegado en `sessionStorage` (con try/catch) y recuperarlo al volver a la pantalla; borrarlo al guardar la dieta. El borrador no se persiste (NOT Building).
17. **[MEDIUM] Lista de dietas** (`DietsPage.tsx`):
    - Insignia «Vigente» con el estilo de la marca (`bg-primary text-primary-foreground`, o la variante que encaje en `DESIGN.md`), distinta de «Próxima».
    - Chevron en las filas pulsables.
    - `p-3.5`.
    - Icono `ClipboardList` en el vacío.
    - Botón «Reintentar» si falla la carga.
18. **[LOW] Pantalla de pegar**:
    - Textarea `min-h-56`.
    - Botón «Revisar dieta».
    - `summary` «Ver el prompt» en `text-body`.
    - El `<p role="status">` del aviso de copiado solo ocupa sitio cuando hay aviso (`PasteStep.tsx:45-87`, `textarea.tsx:9`).
19. **[LOW] Jerarquía de títulos del detalle** (`DietSchedule.tsx:41/50`): `h2` por comida, `h3` para «Todos los días» / «Semana N», coherente con una o dos semanas.

### Ampliación del alcance (decidida con usuario 1 el 02-11-2026)
20. **Pasos breves de los platos**: aplicar entera la sección «Ampliación 02-11-2026» del plan (`.claude/PRPs/plans/completed/importacion-dieta.plan.md`, al final). Incluye:
    - Columna `dishes.steps` con su check, en la migración `20261101140000_diets.sql`.
    - `import_diet` y `save_dish` guardan los pasos.
    - `pasos` en el esquema y en el prompt.
    - Borrador y payload.
    - Lista editable en `NewDishEditor` y en `DishFields`/`DishFormPage`.
    - Fixture con 4 pasos y sus tests (esquema, payload y pgTAP).

## Anotar (no se aplica ahora)
- Plegar en el detalle la semana que no toca (se aplica solo la etiqueta «Esta semana»).
- Enganchar el botón Atrás de Android a las sub-vistas del asistente (`history.pushState`).
- Confirmar al salir de «Plato nuevo» o «Alimento nuevo» si hubo cambios.
- Editar la vigencia de una dieta guardada (nombre, inicio, primera comida). Hoy se borra y se reimporta; reconsiderarlo en la fase 6.
- «Ver el plan» de solo lectura antes de guardar.
- Botón «Pegar» con lectura del portapapeles.
- Texto «Vigente: …» en la fila «Dietas» de Más.
- Pendiente de la critique: medir contrastes y zonas táctiles en vivo y ver la sub-vista «Alimento nuevo», que la critique no abrió. Lo hace la subsesión de fixes con las capturas nuevas.
