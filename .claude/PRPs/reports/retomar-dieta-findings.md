# Hallazgos: Retomar la dieta (fase 1)

Fuentes:
- **B:** critique de diseño (Sonnet), hecha a 390 px en claro y oscuro.
- **C:** `/code-review high` (Opus).

Las dos fueron de solo lectura.

## Decisiones de producto (propuestas, pendientes de confirmar)

1. **Semanas pasadas (C3).**
   - En la RPC: rechazar con `invalid_week` un `from_monday` anterior al lunes de hoy (`Europe/Madrid`).
   - En la UI: ocultar el selector en las semanas pasadas.
   - Sigue valiendo para la semana en curso: retomar justo es «desde esta semana». Los días ya confirmados no cambian, porque su consumo va en `meal_logs`.
2. **Elecciones y tandas de la semana (C2).**
   - No se borran en el servidor: así, «Volver al orden normal» las recupera.
   - `DietWeekPicker` avisa antes de guardar si esa semana tiene elecciones o tandas: «Las elecciones de esta semana son de la semana N y dejarán de verse.»

## A arreglar (D)

| # | Grav. | Origen | Qué | Dónde | Arreglo |
|---|---|---|---|---|---|
| 1 | Media | C1 | Tras guardar, el select vuelve a mostrar la semana vieja (se llama a `setWorking(false)` antes de `reload()`) y se puede enviar dos veces | `PlanPage.tsx:252` | Mantener `working` hasta que termine la recarga; `if (working) return` |
| 2 | Media | C3 | Se pueden reescribir semanas pasadas | migración `:40`, `DietWeekPicker` | Decisión 1. Test pgTAP y test de UI |
| 3 | Media | C2 | Elecciones y tandas huérfanas sin aviso | `DietWeekPicker`, `PlanPage` | Decisión 2. Test |
| 4 | P1 | B | El foco cae a BODY al abrir la tarjeta y al pulsar «Volver al orden normal» | `DietWeekPicker.tsx:29,55` | Botón de apertura como toggle con `aria-expanded`/`aria-controls` que no se desmonta. Al abrir y al quitar el cambio, el foco va al select. Así también se puede cerrar la tarjeta (B P2) |
| 5 | P2 | B | Al deshabilitar el select mientras guarda pierde el foco | `DietWeekPicker.tsx:44` | `aria-disabled` e ignorar el cambio mientras está ocupado (o devolver el foco al terminar) |
| 6 | P2 | B | Aviso y error se montan con texto, fuera de la tarjeta y tapados por la barra inferior | `DietWeekPicker.tsx:70` | `role=status`/`alert` siempre montados con `empty:hidden`, **dentro** de la `Card` y bajo el select |
| 7 | P2 | B | «A partir de esta semana» es ambiguo | `PlanPage.tsx:257` | «A partir de la semana del {rango}, «X» va por la semana N.» (`formatWeekRange`) |
| 8 | P2 | B | «Volver al orden normal» en `ghost`, sangrado; no se lee como acción | `DietWeekPicker.tsx:56` | `variant="outline"` a ancho completo |
| 9 | P2 | B | Con un cambio activo y la tarjeta cerrada, nada lo indica | `DietWeekPicker.tsx:29` | Etiqueta del botón con el estado («Semana N · cambiada») o `Badge` |
| 10 | P3 | B | La pista se repite con el cambio ya hecho | `DietWeekPicker.tsx:53` | Con cambio: «Cambiada desde el lunes {fecha}.» |
| 11 | Baja | C4 | Elegir la semana que tocaría sin el cambio guarda un cambio que no hace nada | `DietWeekPicker.tsx:46` | Calcular la semana natural sin el cambio de ese lunes; si coincide, `onChange(diet, null)` |
| 12 | Baja | C6 | Faltan pgTAP: `anon` → 42501, `from_monday` null, semana 5; variables `diet1`/`diet2` cruzadas | `diet_week_shifts.test.sql` | Añadirlos y renombrar las variables |
| 13 | Baja | C7 | Faltan tests: select ocupado mientras guarda; `weekMessage`/`weekError` se borran al cambiar de semana | `PlanPage.test.tsx` | Añadirlos |
| 14 | Muy baja | C8 | `mondayOf(date)` se calcula dentro del `filter` | `diets.ts:222` | Calcularlo una vez y usar `findLast` |

## Fuera de esta fase o descartado

- **C5 (CLAUDE.md, línea de React Native borrada):** el cambio ya estaba antes de la fase. No es de D: ese trozo de diff **no va en el commit** de esta fase.
- **B P3, posición y jerarquía frente a «Copiar de otra semana»:** queda como está. Es una acción poco frecuente y su sitio junto a las acciones de la semana es coherente. Se revisará si el uso real dice otra cosa.
