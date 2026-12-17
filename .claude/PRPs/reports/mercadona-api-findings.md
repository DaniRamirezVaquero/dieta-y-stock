# Hallazgos: API de Mercadona (fase 11)

Fuentes, ambas sobre el commit `8b398be`, ya fusionado en master con la PR 15:
- critique de diseño (Sonnet, `/impeccable critique`);
- revisión de código (Opus, `/code-review high`): 1 HIGH, 4 MEDIUM y 5 LOW.

La critique se hizo sobre el código y las capturas, sin la app en vivo: la base local no tenía `mercadona_products` porque otra sesión la reseteó con la rama de la fase 15. La sesión principal comprobó en el código el HIGH (C1) y la búsqueda sin índice (C3).

Lo que la revisión da por bueno:
- RLS de la copia global;
- `save_food` v4 e `import_receipt` v2, que copian íntegra la versión anterior;
- vínculo limitado a la casa y que nunca se pisa;
- `search_path = ''` y `pg_trgm` cualificado;
- autenticación de las dos funciones;
- validación de id y almacén, sin SSRF;
- modo falso solo en local;
- presupuesto de tiempo de unos 115 s;
- ningún precio guardado;
- los macros solo rellenan el borrador.

## Aplicar

### Código y base de datos
| # | Sev. | Archivo | Problema | Arreglo |
|---|---|---|---|---|
| C1 | HIGH | `src/pages/stock/ReceiptReview.tsx:108` (`chooseFood`) | Al cambiar el alimento por uno sin producto, se conserva el producto del alimento sugerido antes. Al importar, el alimento nuevo queda vinculado a un producto ajeno para siempre, porque el vínculo no se pisa | Añadir `productChosen: boolean` al `LineDraft` (true solo con `chooseProduct`). En `chooseFood`: `productId = chosen.mercadonaProduct?.id ?? (draft.productChosen ? draft.productId : null)`. Pasar la lógica a una función pura en `reviewDraft.ts`, con test (cambiar de alimento sugerido a uno sin vínculo → `productId` null; producto elegido a mano → se conserva) |
| C2 | MEDIUM | `src/lib/mercadona.ts:54` | Cualquier 404 de `mercadona-product`, también «sin EAN», se presenta como «el producto ya no está» | Leer el cuerpo del error (`error.context.json()`) y dar a `ean_not_found` su mensaje: «Mercadona no da el código de barras de este producto.». Con test |
| C3 | MEDIUM | `supabase/migrations/…_mercadona.sql:71,92` | Se filtra con `word_similarity(...) > 0.3`, así que el índice GIN no se usa y cada consulta recorre la tabla (hasta 200 por llamada) | **Migración nueva** (no editar la ya aplicada): `create or replace` de las dos RPC filtrando con `q operator(extensions.<%) p.search_name` y `set pg_trgm.word_similarity_threshold` en la propia función (`set` de la función o `set_config` local). Para las propuestas el umbral sube a **0.5** (ver D2). Comprobar con `explain` que usa el índice |
| C4 | MEDIUM | `supabase/functions/_shared/mercadona.ts:59,127` | Los tamaños no tienen tope: un `unit_size` ≥ 1e6 o un `total_units` > int4 hace fallar la categoría entera, que se reintenta cada hora y acaba despublicada | Descartar a null los valores fuera de rango (`unit_size`, `pack_size` y `drained_weight` < 1e6; `total_units` ≤ 100000), con test |
| C5 | MEDIUM | `supabase/tests/mercadona.test.sql:149` | No se prueba la salida temprana de `invoke_mercadona_sync` | Casos pgTAP: con categorías al día no hace `net.http_post` (contar en `net.http_request_queue`); con categorías sin copiar, sí |
| C6 | LOW | `supabase/functions/mercadona-sync/index.ts:52,76,80,106,113` | Errores de Supabase ignorados sin log; si falla la lectura de categorías, devuelve 200 sin copiar nada | Comprobar `error` en cada llamada, hacer `console.error('mercadona-sync', { step, reason: error.code })` y devolver 500 donde toque |
| C7 | LOW | `src/components/MercadonaPicker.tsx:72-87` | Mientras llega la búsqueda nueva se ven, y se pueden pulsar, los resultados de la anterior | Al cambiar la consulta, pasar a «Buscando…» y vaciar los resultados. Con test |
| C8 | LOW | migración (`q` y `queries`) | Sin longitud máxima | Limitar a 100 caracteres por consulta en la migración nueva de C3 (`left(q, 100)` o rechazar) |
| C9 | LOW | `src/lib/foods.ts:310` | Guardar la ficha siempre reescribe el producto; si un ticket lo vinculó mientras la ficha estaba abierta, se pierde | Mandar `mercadona_product_id` solo si la sección se tocó (`draft.mercadonaTouched`); `save_food` v5 en la migración nueva: **no cambiar** la columna si la clave no llega (`food ? 'mercadona_product_id'`). pgTAP de los dos casos |
| C10 | LOW | `src/components/ProductThumb.tsx:19` | `failed` no se reinicia al cambiar la URL | `key={url}` en quien lo usa, o guardar la URL que falló |

### Diseño
| # | Sev. | Pantalla | Problema | Arreglo |
|---|---|---|---|---|
| D1 | P1 | Ticket | Cada fila abierta repite el título «Producto de Mercadona» y un campo de búsqueda vacío de 44 px; con 6 líneas, la pantalla mide unos 8000 px | El buscador se colapsa tras un botón «Buscar otro producto» y el campo solo aparece al pulsarlo o si no hay propuestas. Quitar el título repetido (pasa a `label` pequeña) |
| D2 | P1 | Ticket | Propuestas de baja confianza que se ven igual que las buenas («CANONIGOS» → «Plátano de Canarias») | Umbral de 0.5 para las propuestas (C3). Si el producto elegido no comparte ninguna palabra con el alimento elegido, aviso suave en `text-muted-foreground`: «Este producto no parece {alimento}». Con test de la función pura |
| D3 | P1 | Compra | Nombre, producto y formato ocupan 3–4 líneas y compiten con la cantidad de 21 px | Solo el formato (`Bandeja · ≈520 g`) en una línea con `truncate`; cantidad con `shrink-0`; miniatura de 32 px |
| D4 | P2 | Ticket | Jerarquía plana y orden al revés: el producto (opcional) va antes que el «Alimento» (lo que entra al stock); «Sugerido» queda suelto | Orden: «Alimento» → gramos → producto como ayuda secundaria. «Sugerido» junto a la etiqueta del select |
| D5 | P2 | Ticket y ficha | Los botones ghost no parecen botones; «No volver a preguntar» parece texto suelto | `variant="outline"` para «Usar como formato de compra», «Traer macros» y «No volver a preguntar»; `ghost` solo para «Cambiar». Alinear a la izquierda y separar «No volver a preguntar» del resto |
| D6 | P2 | Ficha | «Traer macros» pisa campos que quedan unos 1000 px más arriba, sin que se vea | Si ya había macros escritos, confirmar en línea («Sustituir los macros actuales»). Al traerlos, hacer scroll a «Por 100 g en crudo» y anunciar con `role="status"` qué cambió |
| D7 | P2 | Ficha | Columna de acciones sin jerarquía; «Usar como formato» cambia campos de más abajo sin decirlo | «Cambiar» y «Quitar» como botones de icono de 44 px (`aria-label`) junto a la tarjeta del producto. Tras «Usar como formato», `role="status"`: «Se compra por: bandeja (520 g)» |
| D8 | P2 | Ticket | Las propuestas llegan tarde, sin estado de carga, y desplazan el contenido | Esqueleto de 2 filas (`bg-muted rounded-inner`) o «Buscando productos…» mientras cargan |
| D9 | P2 | Compra | Las miniaturas solo salen en algunas filas y desalinean el texto; el icono `Package` de relleno es el mismo de la pestaña Stock | Sin foto no se dibuja nada: ni hueco ni icono. Las filas vinculadas sin foto quedan como las demás |
| D10 | P3 | Ticket | En la fila compacta, el badge «Sugerido» se descuelga al envolver | Badge en su propia línea; fila en grid con `items-center` |
| D11 | P3 | Ticket y ficha | La fila elegida del buscador apenas se distingue en oscuro | Anillo de 2 px en `ring` para la fila elegida (además del check) |
| D12 | P3 | Ficha | El botón se llama «Traer macros de Open Food Facts», un texto técnico | «Traer macros del producto»; la fuente se nombra en el aviso posterior |

## Anotar (no se aplica ahora)

- `mercadona-product` no limita cuántas peticiones puede hacer un usuario: es uso personal y cada petición es solo un GET a Mercadona.
- La critique en vivo a 390 px en claro y oscuro queda pendiente: la subsesión de fixes rehace las capturas con la base reseteada.
- Probar el sync desde la nube (Akamai) al desplegar.
