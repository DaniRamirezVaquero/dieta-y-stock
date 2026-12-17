# Implementation Report: API de Mercadona (fase 11)

**Rama**: `claude/mercadona-api-fase-11-9e92b5` (worktree `.claude/worktrees/mercadona-api-fase-11-9e92b5`), sin commitear.

## Summary
Fase 11 del PRD, implementada a partir del plan [mercadona-api.plan.md](../plans/completed/mercadona-api.plan.md).

La app guarda una **copia global del surtido de Mercadona**: 109 categorías de comida y unos 3000 productos, con foto y formato y sin precios. La mantiene un cron horario que llama a la Edge Function `mercadona-sync` solo cuando hay categorías sin copiar o con más de 7 días.

La copia se usa en cuatro sitios:
- **Ticket.** Cada línea nueva propone hasta 3 productos y tiene un buscador en línea. Al elegir un producto se rellenan los gramos por unidad y, si un alimento ya está vinculado a ese producto, también el alimento. Al importar, `import_receipt` v2 vincula el alimento que aún no tenía producto; nunca sustituye un vínculo existente.
- **Ficha del alimento.** Nueva sección «Producto de Mercadona»: vincular, cambiar o quitar, «Usar como formato de compra» y «Traer macros de Open Food Facts». Para los macros se pide el EAN a la Edge Function `mercadona-product` y se consulta OFF desde el navegador; solo rellenan el borrador.
- **Lista de la compra.** Las filas con producto vinculado muestran su foto y el producto. Si no hay foto, aparece el icono `Package`.

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Large | Large |
| Files Changed | 16 nuevos + 14 modificados | 20 nuevos + 25 modificados. Los extra son tests y fixtures `Food` con `mercadonaProduct: null` |
| Confidence | 7/10 | La lógica sale en una pasada. Sigue sin probarse si Akamai bloquea la API desde la nube |

## Tasks Completed

| # | Tarea | Estado |
|---|---|---|
| 1 | Almacén de 29580 | ✅ La web dice que ese código postal **no tiene servicio online**, así que `MERCADONA_WAREHOUSE` queda vacío (surtido por defecto) |
| 2 | Migración `20261115120000_mercadona.sql` | ✅ |
| 3 | pgTAP `mercadona.test.sql` (32 pruebas) | ✅ |
| 4 | `_shared/mercadona.ts` (+ test) | ✅ |
| 5 | Edge Function `mercadona-sync` | ✅ |
| 6 | Edge Function `mercadona-product` | ✅ |
| 7 | `mercadonaFormat.ts` | ✅ |
| 8 | `mercadona.ts` | ✅ |
| 9 | `openFoodFacts.ts` | ✅ |
| 10 | `foods.ts` con el vínculo | ✅ |
| 11 | Lógica del ticket (`receiptMatch`, `reviewDraft`) | ✅ |
| 12 | `ProductThumb` y `MercadonaPicker` | ✅ |
| 13 | Revisión del ticket con productos | ✅ |
| 14 | `MercadonaSection` en la ficha | ✅ |
| 15 | Lista de la compra | ✅ |
| 16 | Seed, tipos y `.env.example` | ✅ |
| 17 | E2E `e2e/mercadona.spec.ts` | ✅ |
| 18 | Nota de la fase 11 en `CLAUDE.md` | ✅ |

## Validation Results

| Comando | Resultado |
|---|---|
| `npm run typecheck` | ✅ limpio (comprobado de nuevo por la sesión principal) |
| `npm run lint` | ✅ 0 errores; solo avisos antiguos |
| `npx vitest run` | ✅ 107 archivos, 1608 tests (comprobado de nuevo por la sesión principal) |
| `npm run test:coverage` | ✅ 98,8 % líneas · 91,6 % ramas |
| `npm run db:reset` + `npm run db:test` | ✅ 566 pruebas pgTAP |
| `npm run build` | ✅ precache de 7 entradas (1007 KiB) |
| `npm run test:e2e` | ✅ 33 pasan y 1 se salta (ya se saltaba) en `mobile-chrome` y `mobile-390-dark` |
| Sync real en local (`MERCADONA_FAKE=0`) | ✅ 109 categorías y 3002 productos con foto, 0 fallos en 6 llamadas. Después se volvió a `MERCADONA_FAKE=1` |

La sesión principal ha revisado la migración:
- RPC con `search_path = ''`;
- `pg_trgm` cualificado en `extensions`;
- copia de solo lectura para `authenticated` y sin permisos para `anon`;
- `import_receipt` solo vincula si `mercadona_product_id is null`;
- `private.invoke_mercadona_sync` sin `execute` para los clientes;
- ni la migración ni `_shared/mercadona.ts` guardan precios.

Capturas a 390 px en claro y oscuro del ticket, la ficha y la lista en `test-results/shots-mercadona/` (6 PNG, fuera de git).

## Deviations from Plan

1. **Sin almacén.** El 29580 no tiene servicio online. El `wh=vlc1` que aparece en la web es el surtido por defecto, no el de la zona.
2. **Fallo del sync real corregido.** El azafrán (0,0004 kg) se redondeaba a 0 en `numeric(9,3)` y rompía el CHECK, con lo que se perdía su categoría entera. Ahora `toProductRow` redondea a 3 decimales, con test.
3. **`catalogErrors`.** `product_not_found` va antes de `not_found`, porque la búsqueda por contenido hacía que la segunda capturara a la primera.
4. **Modo falso sin fotos.** `mercadonaFake.ts` no trae `thumbnail`, para que el sync falso no machaque las miniaturas nulas del seed.
5. **Formato de compra de más de 5 kg.** El botón se deshabilita (`UNIT_GRAMS_MAX`, ahora exportado).
6. **Entorno local (ignorado por git).**
   - Se creó `supabase/functions/.env` a partir de `.env.example`, porque no existía en el checkout principal.
   - Se añadió una `VITE_VAPID_PUBLIC_KEY` generada al `.env.local` del worktree para el E2E de avisos, que ya falla en master sin ella.

## Critique y revisión

Se hicieron después de fusionar la PR 15, a petición del usuario:
- **Critique de diseño** (Sonnet, `/impeccable critique`). Se hizo sobre el código y las capturas: la base local no tenía la copia porque otra rama la había reseteado.
- **Revisión de código** (Opus, `/code-review high`). Encontró 1 HIGH, 4 MEDIUM y 5 LOW y da por buenos la RLS, las RPC, la autenticación, que no haya precios y que los macros solo rellenen el borrador.

Las dos se unieron en [mercadona-api-findings.md](mercadona-api-findings.md): 22 puntos para aplicar y 3 anotados. Una subsesión (Sonnet) los aplicó todos en la rama `claude/mercadona-fixes-01dae4`.

**Código y base de datos (C1–C10):**
- **C1 (HIGH):** cambiar de alimento ya no arrastra el producto sugerido. El producto solo se conserva si se eligió a mano (`productAfterFoodChange`).
- **C2:** «sin EAN» tiene su propio mensaje.
- **C3 y C8:** migración `20261116120000_mercadona_fixes.sql`:
  - búsqueda y propuestas con `<%` sobre el índice GIN (`explain` muestra un `Bitmap Index Scan`);
  - umbral de 0,3 para la búsqueda y de 0,5 para las propuestas;
  - consultas de 100 caracteres como mucho.
- **C4:** los tamaños fuera de rango quedan a null en el sync.
- **C5:** pgTAP de la salida temprana de `invoke_mercadona_sync`.
- **C6:** `mercadona-sync` registra cada error y devuelve 500 donde toca.
- **C7:** el buscador no enseña resultados viejos.
- **C9:** `save_food` v5 solo cambia el vínculo si llega la clave; el cliente solo la manda si se tocó la sección.
- **C10:** la miniatura recuerda qué URL falló.

**Diseño (D1–D12):**
- **D1:** el buscador queda tras «Buscar otro producto».
- **D2:** aviso «Este producto no parece {alimento}».
- **D3:** la lista muestra el formato en una línea.
- **D4:** orden Alimento → gramos → producto.
- **D5:** botones `outline`.
- **D6:** confirmación antes de sustituir los macros, scroll y aviso.
- **D7:** botones de icono de 44 px y aviso del formato de compra.
- **D8:** esqueleto de carga.
- **D9:** sin foto no se dibuja nada.
- **D10:** fila compacta en grid.
- **D11:** anillo en la fila elegida.
- **D12:** «Traer macros del producto».

**Validación tras los fixes:**
- **Subsesión:** typecheck, lint, cobertura 97,2 % (1705 tests), `db:reset` + `db:test` (577) y build pasan. En el E2E pasan 31, se salta 1 y fallan 2 en `notifications.spec`. Ese spec es intermitente, depende del push real del navegador y no lo toca este cambio; `mercadona.spec`, `receipt.spec` y `shopping.spec` pasan.
- **Sesión principal:** typecheck limpio y Vitest 1705/1705.
- **Capturas:** en `test-results/shots-mercadona-fixes/`.

**Anotado para más adelante:**
- límite de peticiones por usuario en `mercadona-product`;
- critique en vivo en la preview `dev`;
- sync desde la nube (Akamai).

## Pending

- [x] Paso 3 del flujo: verificar la implementación (sesión principal).
- [x] Paso 4: critique de diseño y revisión de código (después de fusionar la PR 15).
- [x] Pasos 5–7: consolidar, aplicar fixes y verificar.
- [ ] Al desplegar:
  - comprobar que Akamai no bloquea el sync desde la nube (si responde 403, aplicar el plan B de Risks);
  - crear el secreto de Vault `mercadona_sync_url`;
  - desplegar `mercadona-sync` y `mercadona-product`.
