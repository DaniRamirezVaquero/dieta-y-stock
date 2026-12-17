# Hallazgos: buscador en los selects

Juntan la critique de diseño (Sonnet, a 390 px en claro y oscuro) y la revisión de código (Opus, `/code-review high`). Ninguno es CRITICAL ni HIGH. Los he contrastado con el código. Informe de implementación: [buscador-selects-report.md](buscador-selects-report.md).

## Aplicar

| # | Origen | Archivo | Problema | Arreglo |
|---|---|---|---|---|
| 1 | Critique P1 | `src/components/SearchSelect.tsx` (Overlay) | En oscuro, `bg-foreground/40` es un velo gris claro que lava la página y le quita contraste a la hoja | Velo oscuro en los dos temas: token `--scrim` en `src/index.css` (claro y oscuro, expuesto en `@theme inline`), usado como `bg-scrim`; sin hex en el componente. Actualizar `DESIGN.md` |
| 2 | Critique P1 | `SearchSelect.tsx` (lista) | Al abrir con un valor elegido, la lista empieza arriba y la opción elegida queda fuera de pantalla (con 190 filas, a unos 1750 px) | Al abrir y sin búsqueda, `scrollIntoView({ block: 'center' })` de la fila elegida (tras pintar, `requestAnimationFrame`) |
| 3 | Critique P2 | `SearchSelect.tsx` (buscador) | `type="search"` añade el ✕ nativo de borrar (~16 px) junto al ✕ de cerrar: dos X con funciones distintas | `type="text"` + `inputMode="search"` + `enterKeyHint="search"` |
| 4 | Critique P2 | `SearchSelect.tsx` (filas) | Las opciones fijas («Crear alimento nuevo…», «Dejar para luego», «Crear «X»») se ven como un alimento más | Variante para `pinned`: `text-primary` y peso 650, icono `Plus` en las de crear (prop opcional `icon` en `SearchOption`, o detectar `CREATE`) y separador (`border-b border-border pb-2`) bajo el bloque de fijas |
| 5 | Critique P2 | `SearchSelect.tsx` (altura) | Para una lista corta (5 platos) se abre una hoja de 85 dvh casi vacía | `max-h-[85dvh]` con alto según el contenido (sin `h-[85dvh]` fijo); la lista sigue con `min-h-0 flex-1 overflow-y-auto` |
| 6 | Revisión MEDIUM | `SearchSelect.tsx:81` y las pantallas | Filtra en cada render aunque la hoja esté cerrada (con 10 ingredientes y 300 alimentos, unas 3000 normalizaciones por tecla en otro campo) | `useMemo` con `[options, query, open]` y nada si está cerrada; en `searchOptions`, sin búsqueda no se filtra. Memoizar las opciones en `IngredientEditor`, `ProblemsPanel` y `NewFoodEditor` |
| 7 | Revisión MEDIUM | `DishFormPage:68`, `NewDishEditor:55`, `AddStockPage:92`, `ReceiptReview:111` | El foco depende de `button[aria-haspopup="dialog"]`, un detalle interno de Radix | Exportar `SEARCH_SELECT_TRIGGER = '[data-search-select-trigger]'` desde `SearchSelect` (con el atributo en el disparador) y usarlo en los 4 sitios |
| 8 | Revisión MEDIUM | `e2e/helpers.ts:16`, `e2e/catalog.spec.ts:81` | La regex `^Etiqueta (?!preparado)` depende del texto de otro control y busca en toda la página (falla en modo estricto si hay dos disparadores) | `pickOption(scope, label, option)` localiza el disparador por `[data-search-select-trigger]` filtrado por la etiqueta (`has: getByText(label, { exact: true })` o el `aria-labelledby`), dentro de `scope`; sin lookahead |
| 9 | Revisión LOW | `ReceiptLineRow.tsx:124-135` | Con la acción `stock` y un `foodId` que no está en `foods`, el disparador dice «Dejar para luego» aunque la línea va al stock | Si el valor no es `NOT_CHOSEN` y no está en las opciones, placeholder neutro «Elige un alimento» (el placeholder solo se usa cuando el valor no está en la lista) |
| 10 | Revisión LOW | `SearchSelect.tsx` | Sin ninguna opción, la hoja se abre vacía, solo con el buscador | Prop `emptyText` (por defecto «No hay opciones todavía.») cuando `options` no tiene opciones sueltas y no hay búsqueda |
| 11 | Revisión LOW + Critique P3 | `SearchSelect.tsx` | Las filas se anuncian como interruptores (`aria-pressed`); las listas se llaman igual que el diálogo; tocar la etiqueta no abre el selector | `aria-current="true"` en la elegida (en vez de `aria-pressed`, conservando el estilo); lista de fijas sin `aria-label` (o «Acciones»); `htmlFor={triggerId}` en el `Label`. Actualizar los tests que miran `aria-pressed` |
| 12 | Revisión LOW | `AddStockPage.test.tsx:277`, `DishFormPage.test.tsx:461`, `src/test/pickOption.ts` | Timeouts subidos a 15 s que esconden lentitud; faltan tests | `pickOption` con `fireEvent`/`userEvent.setup({ delay: null })` y volver a 5 s. Tests nuevos: valor guardado fuera de la lista, Intro no elige una opción fija, `focusInvalid` llega al disparador, scroll a la elegida (#2) y `emptyText` (#10) |
| 13 | Revisión LOW | `ProblemsPanel.tsx` | El objeto `choose` sobra | `const CHOOSE_LABEL = 'Elige…'` |
| 14 | Critique P2 | `NewFoodEditor.tsx:134` | «¿Es uno que ya tienes?» se contesta con «Crear «X»»: la pregunta pide sí o no y el valor es una acción | Etiqueta «Usar uno que ya tengo», opción fija «No, crear «X»». Actualizar `swapNewFood` en `e2e/helpers.ts` y los tests de importación |

## Anotar (no se aplica ahora)

- **Teclado de Android con `85dvh`** (critique P2): está en Risks del plan. Hay que probarlo en el Xiaomi; si tapa la lista, valorar `interactive-widget=resizes-content` en el `viewport` (cambio global).
- **«Crear «{búsqueda}»» en Stock › Añadir** (critique P2): pasar el texto buscado al formulario de crear alimento cambia la API de `QuickFoodForm` (fase 16). Mejor como mejora aparte.
- **`aria-invalid` en `<button>` / `role="combobox"`** (revisión MEDIUM): ARIA 1.2 sigue tratando `aria-invalid` como global y el mensaje de error se lee por `aria-describedby`. Con `combobox` sobre un disparador de diálogo se anunciaría un listbox que no existe. Se queda igual.
- **15 px en el buscador** (critique P3): iOS no está en el alcance (`PRODUCT.md`) y en Android no se amplía la página.
- **Ticket de Mercadona** no se probó a mano en la critique (hace falta el PDF); lo cubre el E2E `receipt.spec.ts`.
- **`.impeccable/design.json`** está desfasado respecto a `DESIGN.md`: refrescarlo con `/impeccable document` en otro momento.
