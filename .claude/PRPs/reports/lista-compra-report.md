# Implementation Report: Lista de la compra (fase 7b — lista = plan − stock, por tienda, con «comprado» → entrada)

## Summary
Fase 7b del PRD, la segunda mitad de la fase 7. La 7a (Stock) se fusionó antes, en la PR #7.

La pestaña **Compra** ya funciona. La lista **no se guarda**: se calcula en `src/lib`, con lógica pura:
- `shoppingNeeds` calcula lo que hace falta cada día con `buildDayView`. Las cantidades fijas que son por tanda cuentan una vez por tanda, los platos preparados cubren comidas enteras y los básicos de despensa no entran.
- `shoppingList` le resta lo que hay en casa y lo ya comprado esa semana, y agrupa por tienda.
- `purchaseRounding` redondea al formato de compra.

Al marcar una fila, la app crea la entrada de stock (`add_stock` con `kind 'purchase'` y `list_week`); al desmarcarla, la deshace (`undo_purchase`). Las dos acciones recargan solo el stock y las compras. La pantalla tiene:
- semana navegable con `?semana=`;
- filas de 48 px con casilla de 22 px que tacha el texto;
- editor ⚙ para cantidad, unidad y sitio;
- «Ya lo tienes en casa»;
- avisos de semana pasada, semana sin dieta y persona sin medidas.

No hay migración.

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Medium-Large | Medium-Large |
| Files Changed | ~14 (≈10 nuevos, ≈4 modificados) | 18: 11 nuevos (con `src/pages/shopping/` de 3 archivos) y 7 modificados, sin contar el PRD |

## Tasks Completed

| # | Task | Status | Notes |
|---|---|---|---|
| 1 | Compras de la semana y disponibilidad | Done | `fetchWeekPurchases`, `availableByFood`, `preparedByDish` |
| 2 | `purchaseRounding.ts` | Done | Tolerancia de coma flotante; textos «1,2 kg», «3 latas» |
| 3 | `shoppingNeeds.ts` | Done | |
| 4 | `shoppingList.ts` | Done | |
| 5 | `shoppingWeek.ts` | Done | `listDates`, `loadShoppingStatic`, `loadShoppingStock` |
| 6 | Ruta `/compra` | Done | |
| 7 | `ShoppingPage` y `ShoppingRow` | Done | Ocupado por alimento, no global |
| 8 | Seed | Done | 300 g de pechuga comprados esta semana; yogur por «ud»; copos de avena en pasos de 500 g |
| 9 | E2E `e2e/shopping.spec.ts` | Done | Sin el paso del plato preparado (ver Deviations) |
| 10 | `CLAUDE.md` | Done | |

## Validation Results

| Level | Status | Notes |
|---|---|---|
| Static Analysis | Pass | `tsc -b` sin errores (comprobado también desde la sesión principal). oxlint: 0 errores y los 7 avisos que ya había, ninguno en archivos nuevos |
| Unit Tests | Pass | 944 tests en 69 archivos (comprobado también desde la sesión principal); 97,06 % de líneas y 91,7 % de ramas |
| Build | Pass | |
| Database | Pass | `db:reset` con el seed nuevo; `db:test`: 8 archivos y 332 tests. Sin cambios de esquema; `src/types/database.ts` sin tocar |
| Integration (E2E) | Pass | 21 pasan y 1 se omite (uno de tema oscuro de `auth.spec.ts`, de antes). `shopping.spec.ts` pasa en los dos proyectos |
| Design | Pendiente | Capturas a 390 px en claro y oscuro: `C:\Users\usuario\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\side-session-notes\local_a03dc0a0-bdbb-46d7-8bee-8d92ab0b3a48\capturas-7b\`. Falta `/impeccable critique` |

## Señal de éxito del PRD: lista frente a compra a mano
Con la dieta demo, de jueves 12 a domingo 15, coinciden las lentejas, el salmón, la patata, los copos de avena, el plátano, la manzana, las nueces, la zanahoria y la pechuga. La pechuga sale en 3 almuerzos porque las 3 raciones preparadas del congelador cubren el de hoy; descontando lo que hay en casa y lo ya comprado quedan 150 g, que se redondean a 200 g. Diferencias con una compra a mano:
- **Cebolla y pimiento**: salen 500 g de cada uno. Son «por tanda», pero el plan demo no tiene ninguna tanda guardada, así que cuentan una vez por almuerzo. Con la tanda creada en Plan baja a 1 ud. Funciona según lo diseñado, pero sin tanda engaña: conviene avisar o proponer la tanda.
- **Aceite y ajo**: no salen porque son básicos de despensa. Es lo decidido en el PRD.
- **Redondeo**: el paso por defecto de la frutería (100 g) sube algo algunas cantidades.

## Deviations from Plan
- **Nota de tanda**: dice «Incluye una tanda», sin el día, porque la lista no conoce el día de cocinado.
- **Plato preparado**: el E2E no lo cubre, porque el resultado depende del día en que se ejecuta. Lo cubren los tests de `computeNeeds`.
- **E2E**: la casilla es controlada y se actualiza después de una llamada asíncrona, así que se usa `click()` + `toBeChecked()` en lugar de `check()`.
- **Enlace al perfil**: el aviso de persona sin medidas busca al miembro por nombre, porque `peopleWithoutTarget` solo guarda nombres. Lo mejor sería guardar `userId`; es candidato para la revisión.

## Issues Encountered
- **Stock que no baja**: hasta la fase 9, nada descuenta del stock lo que se come. La lista de la semana siguiente restará comida ya comida.
- **Conflictos con la fase 14**: puede haberlos en `router.tsx` y `CLAUDE.md` (solo líneas añadidas).
- **Hueco en «Ya lo tienes en casa»**: queda algo grande entre el título y la primera fila.

## Critique y revisión

### Hallazgos
- **Revisión de código** (Opus, `/code-review high`): 0 CRITICAL, 3 HIGH, 5 MEDIUM y 2 LOW. Los HIGH:
  - carreras al recargar el stock;
  - doble cuenta al abrir un envase comprado con la lista;
  - restos de coma flotante en el neto.
- **Critique de diseño** (Sonnet, `/impeccable critique` a 390 px en claro y oscuro): 1 P1 (el foco se perdía al marcar con teclado), 5 P2 y 6 P3. Primero no pudo empezar, porque la fase 14 había reseteado la base local sin la migración de stock; se aplicó a mano y la retomó.
- Están consolidados en [lista-compra-findings.md](lista-compra-findings.md): 20 para aplicar y 6 para anotar, con tres decisiones de diseño que el usuario aceptó:
  - **D1**: «comprado» es lo que queda en casa de las compras de esta semana.
  - **D2**: al abrir un envase separado, el nuevo hereda `list_week`.
  - **D3**: una tanda ya cocinada no vuelve a la lista.

### Corregido (los 20 puntos)
- **Migración `20261112120000_open_keeps_list_week.sql`:**
  - `open_stock` es el de la 7a más la copia de `list_week` al envase separado;
  - 3 aserciones pgTAP más (`plan(87)`);
  - `database.ts` sin cambios.
- **Cálculo:**
  - lo comprado es lo que queda en `stock_levels` (D1);
  - `GRAMS_TOLERANCE = 0.01`, con redondeo a 2 decimales hacia arriba;
  - las tandas ya cocinadas no cuentan (D3);
  - una fila marcada que no cuadra con el formato se muestra en gramos;
  - las personas sin medidas se identifican por `userId`, y su aviso va a 13,5 px.
- **Pantalla:**
  - recargas numeradas y ligadas a la semana;
  - los alimentos ocupados van en un `useRef<Set>`;
  - si la compra se hizo pero la recarga falla, la fila queda marcada y sale un aviso general con «Reintentar»;
  - al desmarcar, no se deshace ninguna compra si alguna está tocada. «Tocada» significa abierta, movida o con otro movimiento, con la misma regla que `undo_purchase`;
  - `aria-disabled` en vez de `disabled`, así el foco no se pierde;
  - marcado optimista;
  - error de fila con icono y enlace a Stock;
  - «Comprar más» en las filas marcadas;
  - `summary` con `ChevronDown` y sin hueco;
  - semana pasada con su propio título y un solo botón;
  - `gap-1` y `min-h-12` entre filas;
  - cantidad atenuada en las filas marcadas;
  - Escape cierra el editor;
  - `-ml-3` en «Esta semana».

### Validación tras los arreglos
| Comprobación | Resultado |
|---|---|
| Vitest | 966 tests en 69 archivos (comprobado también desde la sesión principal); 97,1 % de sentencias y 92 % de ramas |
| Typecheck | Sin errores (comprobado aquí) |
| Lint | 0 errores |
| pgTAP | 335 aserciones |
| Build | OK |
| E2E | 21 pasan y 1 omitido (de antes) |

Capturas a 390 px en claro y oscuro en `test-results/shots-fixes/` (fuera de git).

Estados que la critique no vio, revisados al aplicar los arreglos:
- aviso de persona sin medidas;
- «Incluye una tanda»;
- «Para el batido» (120 g de whey en «Otra / online»);
- semana sin dieta, forzada retrasando la dieta.

Todos se ven bien. La base local se dejó limpia con `db:reset`.

### Anotado (no se arregla ahora)
- Tandas que se cocinan una semana para comidas de la siguiente: no entran en ninguna lista.
- Fijos «por tanda» sin tanda guardada (cebolla y pimiento de la demo a 500 g): valorar un aviso que proponga la tanda.
- Las semanas lejanas descuentan el stock de hoy.
- El botón ⚙ va en `ghost`, sin borde: excepción a `DESIGN.md` que hay que anotar en la próxima pasada de `/impeccable document`.
- «Esta semana» lleva `-ml-3` en Compra y no en Plan: igualarlo en Plan (una línea).
- Revisar en vivo el chevron de «Ya lo tienes en casa»: en una captura salió cortado, probablemente por la transición de giro.
