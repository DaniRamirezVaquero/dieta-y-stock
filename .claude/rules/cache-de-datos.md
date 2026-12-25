---
paths:
  - "src/lib/{dataCache,screenMemory,useDataVersion,supabase,backgroundSync,dietLoad}*"
  - "src/routes/**"
  - "src/notifications/MealNeedsSync*"
  - "src/pages/today/use*"
  - "src/pages/stock/useStockData.ts"
  - "src/pages/{TodayPage,MorePage}.tsx"
  - "src/pages/plan/{PlanPage.tsx,usePlanOptionInfo.ts}"
  - "src/pages/shopping/ShoppingPage.tsx"
  - "supabase/migrations/**"
---

# Caché de datos (issue 209)

- Vive en el `fetch` del cliente del navegador (`supabase.ts` → `withDataCache`), no en los `fetch…` de `src/lib`: el MCP y el lector los comparten con su propio cliente y **no deben cachear nunca** (mezclarían personas). Solo en memoria, y se vacía al cambiar de persona.
- **Lecturas**: solo se guardan las tablas de `READS`; una tabla nueva va siempre a la red hasta añadirla. `live` (plan, stock, confirmaciones) se comprueba cada vez que se lee pasados 10 s; `people` y `catalog`, a los 5 min. Se enseña lo guardado y se actualiza por detrás; más de 30 min, espera a la red.
- **Escrituras**: una tabla o RPC que no esté en `WRITES` lo invalida todo (seguro, pero vuelve a bajar el catálogo). Al añadir una RPC de uso frecuente, mirar qué tablas toca y ponerla en su grupo. Si una RPC de `WRITES.live` pasa a escribir en `foods`, `dishes`, `diets` u `own_options`, **sacarla de ahí**. Una RPC que solo lee con POST va en `none`.
- **Pantallas que se actualizan solas**: `useDataVersion()` como dependencia de la carga, o `useBackgroundRefresh` si la pantalla pinta cambios optimistas (Plan, Compra): lo cargado solo se aplica si `isCurrent()`. Para pintar desde el primer instante, `recall`/`remember` (`screenMemory`), que se vacía con cada guardado.
- **Lo que guarda algo calculado parte de datos frescos**: `lazyScreen` llama a `requireFreshData` antes de las cargas de la pantalla. `{ cached: true }` solo para pantallas que enseñan y usan `useDataVersion`. Un formulario dentro de una pestaña la llama él (`useOwnCatalog`), y nunca usa `live`: no puede cambiar debajo de quien lo rellena.
- Las tres sincronizaciones van juntas en `syncBackground` para compartir lecturas. Para que dos cargas compartan petición, la consulta tiene que ser idéntica (mismas columnas y filtros).
- El detalle de las dietas se pide con `fetchDietsWithDetail` (`dietLoad.ts`), en cuanto se sabe cuáles son.
