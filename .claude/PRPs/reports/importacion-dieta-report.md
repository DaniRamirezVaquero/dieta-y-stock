# Implementation Report: Importación de dieta (JSON + prompt, validación, revisión y vigencia)

## Summary
Fase 4 del PRD: tablas `diets`, `diet_slots`, `diet_options` y `diet_option_items` con RLS por miembro (dato compartido de la casa), FK compuestas para que nada cruce de hogar y RPC atómica `import_diet` con ids generados en el cliente. Flujo completo en «Más → Dietas»: copiar el prompt (plantilla + catálogo de la casa), pegar el JSON de Gemini/ChatGPT, validarlo con zod 4 (mensajes en español con ruta legible), revisarlo (vigencia, «Para resolver», platos y alimentos nuevos editables, platos de la biblioteca reutilizados) y guardarlo. Lista de dietas (vigente/próxima/anteriores), detalle con borrado.

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Large | Large |
| Files Changed | ~42 (≈30 nuevos, 12 modificados) | ~45 (≈30 nuevos con tests, 16 modificados) |

## Tasks Completed

| # | Task | Status | Notes |
|---|---|---|---|
| 1 | Dependencias y `Textarea` | Done | zod 4.6; `Textarea` con las clases de `Input` y `font-sans` |
| 2 | Migración `20261101140000_diets.sql` | Done | Nombres de constraint exactos; `import_diet` con `coalesce(id, gen_random_uuid())` en unidades |
| 3 | Tests pgTAP | Done | `diets_rls.test.sql`, 38 aserciones |
| 4 | Tipos, etiquetas y errores | Done | `dietLabels.ts`, claves nuevas en `catalogErrors` |
| 5 | Fechas | Done | |
| 6 | Esquema zod | Done | `z.config(z.locales.es())` funciona en la versión instalada |
| 7 | Borrador | Done | |
| 8 | Problemas y resolución | Done | `resolveFood`/`resolveUnit` reciben también `catalog` |
| 9 | Payload | Done | |
| 10 | Prompt | Done | |
| 11 | Capa de datos | Done | |
| 12 | Portapapeles | Done | `InviteCode` usa `copyText` |
| 13 | `FoodFields` / `DishFields` | Done | Tests y E2E del catálogo sin tocar |
| 14 | Lista y detalle | Done | |
| 15 | Asistente | Done | Sub-vistas por estado en `src/pages/diets/import/` |
| 16 | Rutas y «Más» | Done | |
| 17 | Fixture y E2E | Done | 31 bloques (3 «todos los días» + 14 almuerzos + 14 cenas); «Pan integral» no tenía «tostada» → `unidades_nuevas` |
| 18 | Documentación | Done | `CLAUDE.md` (plantilla RLS por tipo de dato, nota de zod); capturas |

## Validation Results

| Level | Status | Notes |
|---|---|---|
| Static Analysis | Pass | `tsc -b` sin errores (comprobado también desde la sesión principal); oxlint con 7 avisos previos, ninguno en archivos nuevos |
| Unit Tests | Pass | 357 tests en 42 archivos (comprobado desde la sesión principal); cobertura 97 % líneas / 88,9 % ramas / 92,5 % funciones / 94,8 % sentencias |
| Build | Pass | |
| Database | Pass | `db:reset`, `db:test` (5 archivos, 112 aserciones), `db lint` limpio, `db:types` regenerado |
| Integration (E2E) | Pass | 13 pasados y 1 omitido a propósito (`auth.spec.ts`); dietas pasa en los dos viewports |
| Design | Pendiente | Capturas a 390 px en claro y oscuro en `reports/shots/f4-*.png`; falta `/impeccable critique` (paso 4 del flujo) |

## Deviations from Plan
- `resolveFood(draft, name, foodId, catalog)` y `resolveUnit(…, catalog)`: necesitan el catálogo para comprobar la unidad en el alimento elegido.
- `import_diet` acepta unidades sin id (`coalesce(id, gen_random_uuid())`): una unidad añadida a mano en la revisión no trae id.
- Nuevo `src/lib/dietTestKit.ts` con el catálogo e ids compartidos por los tests.
- El resumen «Comidas» de la revisión cuenta bloques («Almuerzo · 14 días»).

## Issues Encountered
- Docker Desktop se cerró a mitad de la tarea y `db:types` dejó `database.ts` vacío; se repitieron reset, tests y lint y se regeneraron los tipos.
- Caso no cubierto: quitar en la revisión una unidad de un alimento nuevo que un plato nuevo ya usa da el error de FK de unidad al guardar (candidato para la revisión de código).
- El prompt aún no se ha probado con una dieta real en Gemini/ChatGPT (validación manual del plan).

## Critique y revisión

### Hallazgos
- `/impeccable critique` (02-11-2026): Nielsen 27/40, sin CRITICAL, 3 HIGH (el bloque «Para resolver» escondido, errores del JSON en bruto que no se pueden copiar, detalle largo con los nombres duplicados).
- `/code-review high`: 9 hallazgos, sin CRITICAL, 2 HIGH (referencias a unidades que no se insertan: una unidad añadida en la revisión y una unidad quitada de un alimento nuevo). La RPC `import_diet` sale bien: `security invoker`, `search_path` vacío, FK compuestas y atómica.
- Lista consolidada en [importacion-dieta-findings.md](importacion-dieta-findings.md): 20 puntos a aplicar y 8 a anotar.

### Corregido (subsesión de fixes, 02-11-2026)
Los 20 puntos de «Aplicar». Los más relevantes:
- Unidades: `id = key` en las unidades añadidas en la revisión, y `replaceNewFood` que vacía las referencias rotas y las convierte en avisos.
- Comprobación de nombres duplicados solo contra lo nuevo.
- `importErrorMessage` propio para los errores al importar.
- pgTAP de dietas de 38 a 59 aserciones (referencias ajenas, id reutilizado, escritura directa del intruso, `invalid_diet` ampliado).
- «Para resolver» arriba, en un recipiente, con «Guardar dieta (faltan N)».
- Errores del JSON traducidos, con botón «Copiar errores».
- Detalle sin nombres duplicados, días abreviados y etiqueta «Esta semana».
- Tarjetas pulsables con el motivo del aviso.
- Texto pegado en `sessionStorage`.
- Lista de dietas con «Vigente» en color de marca y «Reintentar».
- **Pasos breves de los platos** (ampliación del 02-11-2026): `dishes.steps` con check, `pasos` en el JSON y el prompt, `StepsEditor` en la revisión y en la biblioteca, fixture con 4 pasos y tests.

Después, también en esta ronda, se aplicó la **segunda ampliación (rotación de 1 a 4 semanas)**:
- `MAX_ROTATION_WEEKS = 4` como constante, `RotationWeek` 1–4 con guardas de tipo, y el check `rotation_weeks between 1 and 4` en la migración.
- Esquema, prompt, mensaje del payload y selector de la revisión preparados para 1–4 semanas.
- Tests de 3 y 4 semanas válidas, 5 rechazada, `rotationWeekOn` 1→2→3→1 y pgTAP del check.
- Comprobado desde la sesión principal: typecheck sin errores y 406 tests en verde.

Ampliaciones posteriores, todas en esta misma ronda y decididas el 02-11-2026 al probar una dieta real:
- **(3) Varias principales por plato con reparto en %**:
  - En la base de datos: fuera los índices `dish_ingredients_one_main_*`; `share_pct` (por defecto 100) con suma 100 comprobada en `save_dish` e `import_diet` (`invalid_shares`).
  - En la app: `porcentaje` en el JSON y en el prompt; campo de % y «Repartir a partes iguales» en `IngredientEditor` cuando hay 2 o más principales del mismo tipo.
- **(4) Rango por ración de cada principal**: `min_amount` y `max_amount` en `dish_ingredients` con checks, `racion_min_g` y `racion_max_g` en el JSON y el prompt, y campos mín./máx. en el editor. Los platos del catálogo inicial quedan sin rango; la fase 5 usará el máximo del alimento como respaldo.
- **(5) Reglas nuevas del prompt**: alternativas «o» dentro de una frase, tipo exacto del alimento, bebidas sin cantidad, «yema y claras», el plato incluye lo que lo nombra (sin inventar proteína: la compensan el batido y las demás comidas) y gramos realistas en ensaladas.
- Comprobado desde la sesión principal:
  - typecheck sin errores y 453 tests en verde;
  - el JSON de la dieta real (`Revuelto` y `Noodles` con dos proteínas principales), que antes daba 2 errores, ahora valida con reparto 50/50 y deja un único aviso de unidad (`Remolacha cocida` / `ud`) que se resuelve en la revisión.
- Según la subsesión: pgTAP de dietas con 87 tests, cobertura del 96,2 % y E2E en verde.

El punto 19 (jerarquía de títulos) ya era correcto: solo se añadió un test que la fija.

Validación tras los fixes:
- Comprobado desde la sesión principal: typecheck sin errores y 398 tests en verde.
- Según la subsesión: cobertura 95,8 %; `db:reset`, `db:test` (pgTAP de dietas con 59 aserciones), `db lint`, `db:types`, build y E2E (13 pasan y 1 omitido a propósito) en verde.
- Contrastes y zonas táctiles medidos en vivo en todas las pantallas: ningún texto por debajo de 4,5:1 ni zona táctil por debajo de 44 px.

### Anotado (no se aplica en esta fase)
- Plegar en el detalle la semana que no toca.
- Botón Atrás de Android en las sub-vistas del asistente.
- Confirmar al salir de una sub-vista con cambios.
- Editar la vigencia de una dieta guardada (reconsiderarlo en la fase 6).
- «Ver el plan» antes de guardar.
- Botón «Pegar».
- Texto «Vigente: …» en Más.
- Visto en la captura del detalle: si una alternativa «o …» es un enlace largo, el «o» puede quedarse solo en una línea (domingo, semana 1); y las unidades no van en plural («2 tostada»).

## Capturas
`reports/shots/f4-{dietas-vacio, dietas-con-dietas, importar-errores, revision-para-resolver, revision-resuelta, plato-nuevo, alimento-nuevo, detalle, plato-biblioteca-pasos}-{claro, oscuro}.png` (rehechas tras los fixes).
