# Hallazgos: Confirmación de consumo (fase 9)

Salen de dos revisiones:
- **Critique de diseño** (Sonnet, a 390 px, en claro y en oscuro). Fue de un solo contexto y sin `impeccable detect`. No pudo ver «Cocinas la tanda» en directo porque el seed no trae ninguna tanda.
- **Revisión de código** (Opus, `/code-review high`). No hay CRITICAL. Como no ejecutó `db:test`, la parte SQL la revisó leyendo el código.

Ya están quitados los duplicados y descartado lo que no se sostenía al mirar el código. Ninguno de los dos pudo reproducir que la barra tapara «Confirmar»: el botón queda ~150 px por encima. Fue cosa de la captura del E2E y no se corrige.

## Aplicar

| # | Origen | Severidad | Archivo | Problema | Arreglo |
|---|---|---|---|---|---|
| 1 | Revisión | HIGH | `src/pages/today/ConfirmMealForm.tsx:256` | Si `confirm_meal` va bien pero falla un `moveStock`, al reintentar sale `already_confirmed` y lo fresco no llega a congelarse | Recordar que ya está confirmada y, al reintentar, repetir solo los traslados que fallaron (o volver a Hoy con un aviso de lo que no se congeló). Test |
| 2 | Critique | HIGH | `src/pages/today/PendingMeals.tsx:34-41` | La tarjeta «Te faltan N comidas» enseña todas las pendientes (11 enlaces, ~500 px) y deja «Ahora» fuera de la primera pantalla | Enseñar las 3 más recientes (de la más nueva a la más antigua) y debajo «Ver las N» desplegable. Test |
| 3 | Critique | HIGH | `src/pages/today/ConfirmMealForm.tsx:194-205, 277-281` | Con estados mezclados no queda marcado ningún segmento y parecen deshabilitados | Con mezcla, se ven los segmentos normales sin ninguno elegido, y debajo «Cada uno a su manera» en `ink-muted`. No cambies la API de `Segmented` sin necesidad |
| 4 | Revisión | MEDIUM | `src/lib/pendingMeals.ts:30` | `isConfirmable` admite cualquier fecha pasada, pero el servidor rechaza las de hace más de 7 días con un error genérico | Constante `CONFIRM_MAX_DAYS_BACK = 7`, compartida con la regla del servidor (comentario cruzado). Pasado ese plazo, sin botón. Test |
| 5 | Revisión | MEDIUM | `supabase/migrations/20261113140000_meal_confirmations.sql:391` | Deshacer después de ajustar o tirar un envase consumido le devuelve cantidad (stock fantasma) | Bloquear con `confirmation_changed` si algún envase con salidas de esta confirmación tiene movimientos posteriores sin su enlace (los `open` de la propia confirmación no cuentan). Ajustar el texto (ver #13). pgTAP |
| 6 | Revisión | MEDIUM | `supabase/tests/meal_confirmations.test.sql` | Faltan casos pgTAP | Deshacer tras separar un envase con unidad de compra; deshacer con un envase ajustado después (→ `confirmation_changed`); `cooked` y líneas de plato con un plato de la casa C desde A (→ `not_found`) |
| 7 | Critique | MEDIUM | `src/pages/today/MealCard.tsx:210` | Una comida confirmada sigue con el anillo y la etiqueta «Ahora» | El anillo «Ahora» pasa a la primera comida sin confirmar (en `TodayPage`, `currentMeal` sobre las comidas sin confirmación). Test |
| 8 | Critique | MEDIUM | `src/pages/today/MealConfirmation.tsx:106-113` | «Confirmada · usuario 1 comió esto · usuario 2 comió esto» es redundante | Si todos «comieron esto», solo «Confirmada»; el detalle por persona, solo cuando cambia. El aviso de faltas sigue igual (es la métrica de faltas del PRD) |
| 9 | Critique | MEDIUM | `src/pages/today/ConfirmMealForm.tsx:90-92` | «No hay en casa» o «faltan X g» en calabaza en cada línea: la señal de atención pierde fuerza | Un solo aviso arriba de «Sale del stock» («Faltan 2 ingredientes en casa», `role="status"`, icono). Las líneas, en `ink-muted` |
| 10 | Critique | MEDIUM | `src/pages/today/ConfirmMealForm.tsx:334-343` | «¿Congelas lo fresco?» enseña filas iguales («Pechuga de pollo · 450 g» y «· 300 g»); en «saltada» sale «≈ 0 kcal» | Que la etiqueta lleve el estado (p. ej. «Pechuga de pollo · 300 g · abierto hace 4 días»). No mostrar kcal cuando es «saltada» |
| 11 | Critique | MEDIUM | `src/pages/today/ConfirmMealForm.tsx:283` (PersonPanel) | El desplegable corta «Fuera de cas…», los paneles quedan de distinta altura y el «Cómo comió usuario 1» visible repite el nombre | Opciones cortas en el panel («Comió», «Fuera», «Se la saltó»), etiqueta solo para lectores de pantalla (`sr-only`) y los dos paneles con la misma altura (`items-stretch`) |
| 12 | Critique | LOW | `ConfirmMealForm.tsx` (texto de la ubicación) | Errata «de el congelador» | Usar `LOCATION_FROM` de `stockView.ts` |
| 13 | Revisión | LOW | `src/lib/catalogErrors.ts:19` | `confirmation_changed` dice «ya se han usado» aunque solo se hayan movido o ajustado | «Algo de lo que salió o se guardó ya ha cambiado en el stock: corrígelo desde Stock.» |
| 14 | Revisión | LOW | `ConfirmMealForm.tsx:198` | Las raciones se validan hasta 100 000; el servidor admite 100 | Tope de 100 y enteros para `servings`, con error en el campo |
| 15 | Revisión | LOW | `ConfirmMealForm.tsx:238` | Se manda `cooked` aunque todas las líneas de la tanda estén a 0 | Si las líneas de ingredientes de la tanda suman 0, no se manda `cooked`. Test |
| 16 | Revisión | LOW | `meal_confirmations.sql:161` | Si se saca un envase cerrado casi entero (resto ≤ 0,5 g), queda uno de 0,4 g | Si `qty - take <= 0.5`, sacar `qty`. pgTAP |
| 17 | Critique | LOW | `ConfirmMealForm.tsx:71` | «rac.» no se entiende bien | «ración» / «raciones» con `pluralizeUnit` |
| 18 | Critique | LOW | `ConfirmMealPage.tsx` | Una comida que aún no se puede confirmar solo dice eso | Título de la comida y «Podrás confirmarla desde las 14:00» (hora − 30 min) |

## Anotar (no se corrige en esta fase)

- **Avisos de «faltan X g de hidratos/proteína» en «Hoy»** (`DaySummary.tsx:136`): se apilan 3 o 4 casi iguales. Vienen de la fase 5, no de la 9. Agruparlos por persona es una mejora aparte.
- **Poner a una sola persona fuera de casa cuesta 4 toques.** El límite de 3 del PRD es para marcar la comida fuera, y para todos ya cuesta 2.
- **Segmento elegido en oscuro dentro de la tarjeta**: se distingue poco del carril. Es del componente `Segmented` (sistema visual); revisarlo con `/impeccable` en otra pasada.
- **Concurrencia entre dos confirmaciones del mismo alimento a la vez** (`for update` sobre la foto inicial): en el peor caso quedan dos envases abiertos. Es muy improbable en un hogar de dos personas; se pospone el `pg_advisory_xact_lock`.
- **`meal_logs` con `on delete cascade` al miembro**: si alguien deja la casa, se borra su histórico. Se acepta igual que en `plan_away` (es una casa de dos).
- **«Ajustada» apunta las macros planificadas** (decidido en el plan).
- **El seed no tiene ninguna tanda**: «Cocinas la tanda» solo se ha probado con tests unitarios. Se podría añadir una tanda al seed más adelante.
