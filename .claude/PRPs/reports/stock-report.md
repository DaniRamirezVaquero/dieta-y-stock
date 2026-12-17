# Implementation Report: Stock (fase 7a — envases, traslados, platos preparados y avisos en «Hoy»)

## Summary
Fase 7a del PRD. El 11-11-2026 la fase 7 se partió en dos: 7a, Stock, y 7b, Lista de la compra.

**Base de datos.** La migración `20261111130000_stock.sql` crea un libro de movimientos inmutable: `stock_items` guarda los envases y lotes (de un alimento o de un plato preparado) y `stock_movements` los movimientos con su `delta`. La vista `stock_levels`, con `security_invoker`, da la cantidad = suma de movimientos. La RLS es solo de lectura y todo se escribe por 5 RPC `security definer` que filtran por `hid`:
- `add_stock`
- `undo_purchase`
- `move_stock`
- `open_stock`, que separa un envase si el alimento tiene unidad de compra
- `set_stock_quantity`, para ajustar o desechar

La migración también añade a `foods` el formato de compra (`purchase_step_g` / `purchase_unit_id`) y `save_food` v3. Las compras de la lista (`kind 'purchase'` + `list_week`) y `undo_purchase` quedan listas y probadas para la 7b.

**Lógica pura.** `src/lib/stock.ts` (datos), `src/lib/stockView.ts` (secciones, textos y avisos) y `src/lib/dayView.ts` (`buildDayView`, que se ha movido desde `pages`).

**Pantallas.** Stock por ubicación (`/stock?sitio=`), Envase (`/stock/:itemId`) y Añadir (`/stock/nuevo`). «Hoy» y la ficha de cocina avisan de los envases abiertos (en calabaza) y de los platos preparados (en neutro). `/compra` sigue con su marcador hasta la 7b.

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Large | Large |
| Files Changed | ~24 (≈14 nuevos, ≈10 modificados) | 44: 13 nuevos (contando `src/pages/stock/` con 8 archivos) y 31 modificados, sobre todo tests y fixtures por los campos nuevos de `Food` y `FixedLine` |

## Tasks Completed

| # | Task | Status | Notes |
|---|---|---|---|
| 1 | Migración `20261111130000_stock.sql` | Done | Timestamp posterior al `20261111120000` reservado por la fase 14 |
| 2 | pgTAP `stock_rls.test.sql` | Done | 73 aserciones: RLS, vista, escritura directa denegada, intruso, validaciones, cada RPC, `save_food` y cascada |
| 3 | Tipos y errores | Done | `invalid_stock`, `stock_changed`, `purchase_unit_missing` |
| 4 | Formato de compra en alimentos | Done | «Se compra por» en `FoodFields` |
| 5 | `FixedLine.dishId/isStaple` | Done | Validada antes de seguir |
| 6 | `buildDayView` → `src/lib/dayView.ts` | Done | `useDayPortions.ts` reexporta los tipos |
| 7 | `src/lib/stock.ts` | Done | `addStock` con `purchase` y `undoPurchase` probados para la 7b |
| 8 | `src/lib/stockView.ts` | Done | |
| 9 | `DayData.stock` | Done | También `DayView.stock` |
| 10 | Avisos en «Hoy» y en la ficha | Done | `StockNotices` (ver Deviations) |
| 11 | Rutas | Done | `/compra` sin tocar |
| 12 | Pantalla Stock | Done | Más `useStockData` |
| 13 | Envase | Done | |
| 14 | Añadir | Done | |
| 15 | Seed | Done | Pollo abierto hace 4 días, huevos, tomate frito, arroz, atún, merluza y 3 raciones de lentejas en el congelador |
| 16 | E2E `e2e/stock.spec.ts` | Done | Helpers movidos a `e2e/helpers.ts`; `diets.spec.ts` sin tocar |
| 17 | `CLAUDE.md` | Done | |

## Validation Results

| Level | Status | Notes |
|---|---|---|
| Static Analysis | Pass | `tsc -b` sin errores (también comprobado desde la sesión principal). oxlint: 0 errores y los 6 avisos que ya había |
| Unit Tests | Pass | 868 tests en 63 archivos (también comprobado desde la sesión principal); cobertura 97,19 % de sentencias, 91,78 % de ramas |
| Build | Pass | |
| Database | Pass | `db:reset`; `db:test` con 8 archivos y 321 aserciones; `db:types` regenerado. `npx supabase db lint` no se pudo lanzar: otra sesión reiniciaba la base |
| Integration (E2E) | Pass | 19 pasan y 1 skipped, en `mobile-chrome` y `mobile-390-dark` |
| Design | Pendiente | Capturas en `C:\Users\usuario\AppData\Local\Temp\claude\shots\{stock-vacio,anadir,stock-nevera,envase,hoy-aviso}-{light,dark}.png` (las `-dark` a 390 px; las `-light`, a la anchura del Pixel 7). Falta `/impeccable critique` (paso 4) |

## Deviations from Plan
- **Avisos de «Hoy»**: se derivan de las principales de los platos de la opción más lo fijo no básico, no de las raciones calculadas por persona. Así también avisa a quien aún no tiene perfil o medida. No hay aviso si todos comen fuera. Hay test para ambos casos.
- **Aviso de platos preparados**: es una línea neutra con el icono `CookingPot`, no un `Badge`, porque el `Badge` es `nowrap` y la frase no cabe en 390 px.
- **Plurales**: se reutiliza `pluralizeUnit` de `text.ts`.
- **`SelectField`**: gana un `errorId` opcional (`aria-invalid` y `aria-describedby`) para llevar el foco al campo con error.
- **`useStockData`** (`src/pages/stock/`): `reload()` devuelve una promesa, así «Marcar abierto» espera los datos antes de navegar al envase separado.
- **E2E**: la ficha no se muestra sin perfil ni medida, así que el E2E comprueba el aviso en «Hoy» con salmón. El aviso en la ficha lo cubre un test unitario.
- **«Hecho el 3 nov 2026»**: `formatDay` incluye el año.

## Issues Encountered
- **Base local compartida**: otra sesión hizo `db:reset` mientras esta trabajaba. Si la fase 14 hace `db:reset` desde su worktree, las tablas de stock desaparecen hasta resetear desde este.
- **Al fusionar con la fase 14**: conservar lo de las dos en `database.ts` (regenerar con `db:types`), `catalogErrors.ts`, `CLAUDE.md` y la tabla de fases del PRD. Si la 14 se fusiona después, renombrar su migración o esta para que el orden sea el de fusión.
- **Hasta la fase 9 nada descuenta del stock lo que se come**: se ajusta a mano desde Envase.

## Critique y revisión

### Hallazgos
- **Revisión de código** (Opus, `/code-review high`): 0 CRITICAL, 0 HIGH, 7 MEDIUM y 8 LOW. Las 5 RPC filtran por `hid`, usan `search_path = ''` y bloquean con `for update`; la vista tiene `security_invoker`.
- **Critique de diseño** (Sonnet, `/impeccable critique`, una sola pasada sin detector): 1 P1, 5 P2 y 6 P3.
- Consolidados en [stock-findings.md](stock-findings.md): 23 para aplicar y 4 para anotar.

### Corregido (los 23 puntos)
- **Base de datos:**
  - Un envase vacío ya no se mueve, abre ni ajusta, y por tanto no revive.
  - No se puede añadir una compra ya abierta, y `undo_purchase` rechaza un envase abierto.
  - Las cantidades se redondean a 2 decimales y no se escriben movimientos nulos.
  - Los auxiliares privados ya no tienen `EXECUTE`.
  - `open` admite los tres signos, documentado en la migración.
  - 11 aserciones pgTAP nuevas (`plan(84)`).
- **Página del envase:**
  - «Guardar» sin cambios no escribe nada.
  - Cabecera y campo en gramos si la cantidad no son unidades exactas.
  - Si la recarga falla, sale «Reintentar».
  - Ajustar a 0 y desechar vuelven a la lista sin parpadeo.
  - Fecha del plato preparado en la cabecera.
  - «Desechar» separado, en `ghost` rojo.
- **Añadir:** el error va bajo su campo, el formulario va en `Card` con placeholders y se exige más de 0 g tras convertir.
- **Avisos:**
  - El de envase abierto no depende del género: «**Pechuga de pollo**: tienes un envase abierto en la nevera · abierto hace 5 días».
  - El de plato preparado es un bloque neutro con enlace.
  - La key usa `dishId`.
  - «0 latas» pasa a gramos.
- **Lista:** el subtítulo cuenta productos distintos («7 productos en casa · 1 abierto») y la fecha va sin el año actual (`formatDayRecent`).
- **Formulario de alimento:** `errorId` en las unidades de ración y de compra, y ayuda más sencilla en «Se compra por».
- **«Hoy»:** sigue cargando aunque falle el stock (sin avisos).

### Validación tras los arreglos
- **Vitest:** 888 tests en 64 archivos (comprobado también desde la sesión principal); cobertura de 97,26 % en sentencias y 92,04 % en ramas.
- **Typecheck y lint:** sin errores (comprobado también aquí). Lint mantiene los avisos que ya había.
- **pgTAP:** 332 aserciones en 8 archivos.
- **Build:** OK.
- **E2E:** 19 pasan y 1 se omite. Una pasada falló una vez por timeout en la importación de la dieta y al repetirla pasó.
- **Capturas** (`-light` a 412 px y `-dark` a 390 px): `C:\Users\usuario\AppData\Local\Temp\claude\9205f84302df55d6\ce29f1fa-076a-4195-af46-9817d0a06be7\scratchpad\shots\`.
- **Pantallas que la critique no vio** y se comprobaron al aplicar los arreglos: el estado vacío, la despensa y el congelador en oscuro, `/stock/nuevo` en oscuro con error y el envase abierto en «Hoy». Todas están bien.

### Anotado (no se arregla ahora)
- Esqueleto de carga (cabecera y segmentado antes de los datos): mejor en todas las pantallas a la vez.
- Contraste de filas y tarjetas en oscuro: medirlo en una pasada de `/impeccable audit` sobre toda la app.
- La ayuda de «Redondear a múltiplos de» empieza por «Vacío:» y la de compra por «Sin rellenar:». Unificar el texto.
- `db:types` en la base compartida añade `diet_import_chunks` de la fase 14. `src/types/database.ts` se ha dejado solo con lo de esta fase: hay que regenerarlo tras el rebase con la que se fusione segunda.
