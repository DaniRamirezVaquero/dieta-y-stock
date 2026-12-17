# Informe: fase 35b, parte B (envases por sitio)

- Migración `20261212130000_stock_packs.sql` (`add_stock` v2, `private.open_stock_item` v2, `import_receipt` v3) y `stock_packs.test.sql` (21 pruebas).
- Cliente: `proposeOpenedLocation`, `packCountText`, `packEntryText`, `newStockPath`, «Abierto, va a», alta por paquetes, «Añadir al stock» siempre.
- Desviaciones: `thaw_stock_part.test.sql` manda `pack_grams: null` (add_stock v2 partiría sus envases); `e2e/shopping.spec.ts` y `e2e/receipt.spec.ts` actualizados a Stock agrupado por alimento (fase 35, ya rotos en master).
- Codex hizo `stockDefaults.ts` y `stockPacks.ts` con tests; revisado sin cambios.
- Pendiente de producción: `apply_migration` `stock_packs`; después `opened_location` de lo ya guardado.
