# Informe: Fase 30 · Cantidades sensatas

## Resumen
A) Tope a la redistribución (`MAX_RECEIVED_SHARE` = 0,25) con motivo `capped` y aviso calmado; B) periféricos con cantidad en kcal por defecto (esquema, prompt, editor, migración de datos); C) margen de compra ajustable por casa (0–20 %, 5 % por defecto) con RPC `set_shopping_margin` y bloque en «Más › Casa».

## Reparto
- A (`dayPortions.ts` + tests): delegado en Codex. Entregó el tope y el motivo `capped`, pero (1) no añadió los tests de regresión pedidos, solo suavizó una expectativa existente, y (2) la comida de origen soltaba el total aunque el destino no lo aceptase, así que lo recortado desaparecía del déficit. Corregido y probado a mano (la fuente solo suelta lo aceptado).
- B, C, A2, integración y cierre: hechos directamente.

## Desviaciones
- `cuenta_kcal` pasa a `optional()` y se resuelve por papel en `dietImport.ts` (la opción simple del plan).
- La migración `shopping_margin` añade `grant select (shopping_margin_pct)`: sin él, `authenticated` no podía leer la columna (lo detectó pgTAP).
- Botón del margen: «Guardar margen» (el «Guardar» del renombrado ya existía).
- Fixtures de tests ajustados por el efecto del tope (más días con déficit pequeño): `PendingPage` (`lunchSharePct: 60`), `TodayPage` («Usuario 1 y Laura»), `DaySummary`.

## Validación
typecheck, lint (solo avisos previos), 3515 tests, cobertura global 97 %, pgTAP 995 tests (pila aislada 573xx), build, E2E de Hoy, Compra y Pendientes.

## Producción
`apply_migration` de `peripherals_count_kcal` y `shopping_margin` → `npx supabase functions deploy diet-import-chunk` → fusionar. Los platos guardados ganan kcal (los periféricos con cantidad pasan a contar).
