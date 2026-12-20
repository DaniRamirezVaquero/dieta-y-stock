# Informe: Lista de toda la dieta, parte C («Dónde guardar»)

- Migración `20261126130000_shopping_store.sql`: `undo_purchase` admite `move`. pgTAP: 92 pruebas (+2).
- `touched` ya no cuenta `move`; `src/lib/shoppingStore.ts` (puro) y `StoreShoppingPage` en `/compra/guardar`; botón «Guardar la compra (N)».
- Desviaciones: el motivo dice «hoy/mañana» en vez de la fecha; el botón de la lista no se repite si ya está en la tarjeta «Ya está todo comprado»; el paso 6 del E2E antiguo ahora «abre» el envase (mover ya no «toca»).
- Validación: typecheck, lint, tests (2.5k, cobertura 96,9 %), db:reset + db:test, build y E2E de la compra en verde.
- Pendiente: `apply_migration shopping_store` en producción antes de fusionar; commit y PR.
- Botón de la lista (petición del usuario 1): cuenta solo lo pendiente (`pendingStoreLines`: de hoy, intacto, sin `move` previo y con propuesta distinta de donde está; `WeekPurchase.moved`). `/compra/guardar` sigue enseñando todo lo de hoy. Limitación aceptada: si se deja a propósito algo donde estaba (propuesta «congelador», se queda en nevera), sigue contando, porque sin guardar la decisión no se puede saber.
