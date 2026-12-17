# Hallazgos: Ticket de Mercadona (fase 8)

Unión de la critique de diseño (Sonnet, sobre el código y las capturas del E2E: no abrió la preview ni el ticket de 36 líneas) y de la revisión de código `/code-review high` (Opus, sin CRITICAL). La sesión principal ha comprobado en el código el null de `lines` (`receipts.sql:73`), el desempate por nombre más corto (`receiptMatch.ts:66`) y el doble envío (`ReceiptPage.tsx:108`).

Este archivo es de solo lectura para la subsesión de fixes.

## Aplicar

### Código y base de datos

| # | Sev. | Archivo:línea | Problema | Arreglo |
|---|---|---|---|---|
| C1 | MEDIUM | `supabase/migrations/20261113120000_receipts.sql:73` | Con `lines` ausente o null, `jsonb_typeof(null) <> 'array'` da NULL y no salta el error. Se guarda un ticket sin líneas, y el ticket de verdad ya no se puede importar. | `coalesce(jsonb_typeof(lines), '') <> 'array' or jsonb_array_length(lines) = 0 or jsonb_array_length(lines) > 200`. Test pgTAP de `lines` ausente, null, objeto y array vacío. |
| C2 | MEDIUM | `src/lib/receipt/receiptMatch.ts:62-67` | Empate de puntuación → gana el nombre más corto: «PECHUGA 2 UND» sugiere «Pechuga de pavo». | Quitar el desempate por longitud. Entre los de puntuación máxima, quedarse con los de Mercadona si los hay; si queda más de uno, no sugerir (`null`). Tests: pechuga sin sugerencia (pollo y pavo empatan), atún, gambas y canónigos siguen sugiriéndose. Ajustar el E2E si hace falta. |
| C3 | MEDIUM | `src/pages/stock/ReceiptPage.tsx:108` | Doble envío: dos toques rápidos mandan dos llamadas, y el `receipt_already_imported` de la segunda pisa la pantalla «Ticket añadido». | Candado con `useRef` (`if (savingRef.current) return`), y no aplicar un resultado si la fase ya es `done`. Test con dos clics seguidos: una sola llamada. |
| C4 | MEDIUM | `src/pages/stock/ReceiptLineRow.tsx:77` | La fila compacta (reconocida) no muestra ni su error ni el campo de gramos. Si un alias a peso (`unit_grams` null) vuelve como línea por unidades, «Añadir» no hace nada y no avisa. | Al validar, abrir (`editing`) las filas que tienen error, o no usar la vista compacta mientras haya error. Test. |
| C5 | MEDIUM | `src/lib/receipt/fixtures/mercadona-2026-10-24.txt:2-5` y `e2e/fixtures/ticket-mercadona*.pdf` | Quedan datos reales del ticket: dirección y teléfono de la tienda, hora y operador (`OP: 0000000`). | Cambiar por `CL FICTICIA 1`, `00000 PUEBLO`, `TELÉFONO: 900000000`, hora `20:00` y `OP: 0000000`, manteniendo la fecha 24/10/2026. Regenerar los dos PDF del E2E con lo mismo y ajustar los tests que dependan de esas líneas. |
| C6 | LOW | `src/lib/receipt/parseReceipt.ts:38` | «1 REFRESCO 0,33 1,20» toma `0,33` como precio unitario y corta la descripción. Tampoco se comprueba que cantidad × precio = importe. | Si `count === 1` y hay dos importes, el primero vuelve a la descripción. Si `count > 1` y `count × unidad ≠ importe`, la línea va a `unreadable`. Tests. |
| C7 | LOW | `src/pages/stock/ReceiptReview.tsx:249` | La pantalla no limita los gramos por unidad a 50000, que es lo que acepta el servidor; si se pasa, llega un `invalid_receipt` genérico. `numeric(7,1)` redondea sin avisar. | En `lineError`: gramos por unidad ≤ 50000 con un mensaje propio, y como mucho 1 decimal. Tests. |
| C8 | LOW | `src/pages/stock/ReceiptPage.tsx:149` | Con un ticket repetido, «Ver la lista» abre la semana por defecto y no la elegida. | Pasar la semana elegida (`onSeeList(listWeek)`). |
| C9 | LOW | `supabase/tests/receipts_rls.test.sql:91` | Faltan casos. | Añadir: `quantity` ≤ 0; `unit_grams` > 50000; `anon` no puede ejecutar `import_receipt`; el mismo alias en la casa C no toca el de A; «ignore» pisa un alias asignado; borrar el hogar con alias y tickets dentro funciona. Subir `plan()`. |

### Diseño (critique)

| # | Sev. | Pantalla | Problema | Arreglo |
|---|---|---|---|---|
| D1 | P1 | Revisión | Cada fila nueva mide unos 290 px aunque venga sugerida con gramos: con 30 líneas, unos 9.000 px de scroll. | Una línea nueva con sugerencia y gramos válidos se muestra compacta, como las reconocidas (alimento · n × g, badge «Sugerido», «Cambiar»). Expandidas solo las que faltan por decidir o tienen error. Las sugeridas siguen en «Por decidir», y su compacta lleva el badge. |
| D2 | P1 | Revisión | No se entiende qué pasa con lo que no se decide («Saltar esta vez» escondido en el select). | Encima del botón principal: «N líneas sin decidir: no entran al stock y te las volveremos a preguntar» (solo si N > 0, `tabular-nums`). Cambiar la primera opción del select a «Dejar para luego». |
| D3 | P1 | Revisión → resumen | Se pierde el foco al pulsar «Cambiar», «Ignorar siempre» y «Meter en el stock», y el resumen no recibe el foco. | Tras «Cambiar» y «Meter en el stock», foco en el select de la fila. Tras ignorar, anunciar «Ignorada: <descripción>» en una región `aria-live="polite"` montada siempre, y llevar el foco a la fila siguiente (o al botón principal si no hay más). `focusOnMount` en el título del resumen. |
| D4 | P1 | Revisión, ticket repetido | El botón «Añadir N al stock» sigue como primario aunque reintentar solo repite el error. | Con `alreadyImported`, ocultar el envío y dejar «Ver la lista» como único primario. |
| D5 | P2 | Revisión | «Ignorar siempre» es un botón ancho que parece destructivo y no explica lo que hace. | Botón `ghost` «No volver a preguntar» (zona táctil ≥ 44 px). En las ignoradas, «Meter en el stock» también `ghost`. |
| D6 | P2 | Revisión | Con varios errores, solo se marca cada fila; no se sabe cuántos son. «Esa cantidad no vale» suena seco. | Un `role="alert"` sobre el botón: «Faltan los gramos de N líneas» (o «Revisa N líneas»). Mensajes por campo tipo «Escribe cuánto pesa una unidad, por ejemplo 450.». |
| D7 | P2 | Revisión | El aviso de total junta dos problemas en una frase vaga. | Textos concretos: «El total no cuadra por 3,20 €: puede faltar alguna línea.» y/o «No hemos podido leer N líneas del ticket.». Contenedor `role="status"` montado siempre. |
| D8 | P2 | Revisión | «Lista de la compra» con dos semanas no explica qué controla. | Etiqueta: «Marcar como comprado en la lista de». |
| D9 | P2 | Revisión | «Nuevas» y «Reconocidas» son ambiguas. | «Por decidir (n)» y «Ya conocidas (n)». Ajustar los tests y el E2E. |
| D10 | P2 | Subida / lectura / error | La región `role="status"` aparece ya con el texto y no se anuncia. El título sigue siendo «Sube el ticket» mientras lee. El foco salta al botón a la vez que se monta el error. | Región viva montada siempre en la tarjeta. Título «Leyendo el ticket…» durante la lectura. En el error, `aria-describedby` del botón apuntando al mensaje. |

## Anotar (no se aplica en esta fase)

- **Barra de acción pegada** sobre la navegación y contador de progreso en la revisión. Con D1 y D2 baja mucho la altura; se valorará con un ticket real.
- **Combobox con búsqueda** para elegir el alimento, en lugar del select nativo con el catálogo entero.
- **Acceso al lector desde Stock** solo con icono. Más adelante, botón con texto o entrada en el estado vacío; el acceso habitual será compartir desde Gmail.
- **Contraste de la opción activa del `Segmented` en oscuro**: queda justo en 3:1. Es del sistema (`Segmented.tsx`), no de esta fase: revisarlo con `/impeccable` en todo el sistema.
- **Resumen**: añadir «Marcados como comprados en …» y deshacer el ticket entero.
- **Descripciones del ticket en mayúsculas**: se dejan, porque así se reconocen frente al papel.
- **Cancelar la lectura** del PDF (tarda menos de 1 s con un ticket).
- **Desempate** de sugerencias con la lista de la compra pendiente, que propone la revisión de código: es más complejo; con C2 basta por ahora.
