# Implementation Report: Catálogo de alimentos (alimentos, unidades caseras y biblioteca de platos)

## Summary
Fase 3 del PRD: tablas `foods`, `food_units`, `dishes` y `dish_ingredients` con RLS por hogar (escritura para cualquier miembro, regla corregida en el PRD el 01-11-2026), FK compuestas para que nada cruce de hogar, RPC `save_food` / `save_dish` de guardado atómico y `load_starter_catalog` idempotente con 191 alimentos (16 dietas reales) y 5 platos. Pantallas «Más → Alimentos» y «Más → Platos» con búsqueda, filtro, formularios de alta, edición y borrado, unidades caseras y editor de ingredientes.

## Assessment vs Reality

| Metric | Predicted (Plan) | Actual |
|---|---|---|
| Complexity | Large | Large |
| Files Changed | ~30 (≈24 nuevos, 6 modificados) | ~45 (35 nuevos con tests y capturas, 10 modificados) |

## Tasks Completed

| # | Task | Status | Notes |
|---|---|---|---|
| 1 | Migración del catálogo | Done | Timestamp `20261101130000` (la fase 2 ya usa `20261101120000_profiles.sql`). CHECK de periférico reforzado con `amount is not null` |
| 2 | Migración del catálogo inicial | Done | `20261101130100_starter_catalog.sql`: 191 alimentos, unidades y 5 platos |
| 3 | Tests pgTAP | Done | `catalog_rls` + `starter_catalog`; incluye el caso del periférico con `amount` nulo |
| 4 | Tipos y utilidades puras | Done | `result.ts`, `nutrition.ts`, `text.ts`, `catalogLabels.ts`, `catalogErrors.ts` |
| 5 | Capa de datos `foods.ts` | Done | |
| 6 | Capa de datos `dishes.ts` | Done | |
| 7 | Componentes compartidos | Done | `NativeSelect`, `CheckboxRow`, `BackLink`, `LinkRow` |
| 8 | Páginas de alimentos | Done | Campo «Nombre» sin `required` para mostrar el mensaje propio en español |
| 9 | Páginas de platos | Done | Confirmación de borrado extraída a `src/pages/catalog/ConfirmDelete.tsx` |
| 10 | Rutas y «Más» | Done | Sin `RequireAdmin` en el catálogo |
| 11 | E2E | Done | `e2e/helpers.ts` + `e2e/catalog.spec.ts` |
| 12 | Documentación y cierre de UI | Done | `CLAUDE.md` y `seed.sql` actualizados; `/impeccable critique` y `/code-review` pasados (ver «Critique y revisión»); capturas rehechas |

## Validation Results

| Level | Status | Notes |
|---|---|---|
| Static Analysis | Pass | `tsc -b` sin errores; oxlint con 5 avisos previos, ninguno en archivos nuevos |
| Unit Tests | Pass | 201 tests en 26 archivos; cobertura 98,5 % líneas / 93,1 % ramas / 95,2 % funciones / 95,9 % sentencias |
| Build | Pass | |
| Database | Pass | `db:reset`, `db:test` (3 archivos, 60 aserciones), `db lint` sin errores, `db:types` regenerado (las RPC no cambian de firma) |
| Integration (E2E) | Pass | 9 pasados, 1 omitido a propósito |
| Design | Pass | `/impeccable critique` (detector limpio + revisión de diseño), fixes aplicados y comprobados a 390 px en claro y oscuro; capturas en `reports/shots/catalogo-*.png` |

## Deviations from Plan
- Timestamps de migración `20261101130000` / `20261101130100` en lugar de `…120000` / `…120100` para no chocar con la fase 2.
- `dish_ingredients_amount_by_role`: con `amount` nulo el CHECK se evaluaba a NULL y dejaba pasar periféricos sin cantidad; se añadió `amount is not null`.
- `ConfirmDelete.tsx` compartido entre alimentos y platos.
- Plantilla RLS de `CLAUDE.md` sin tocar (la actualiza la rama de la fase 2).

## Issues Encountered
- Un hook bloqueó a la sesión de implementación la escritura en `.claude/PRPs/reports/`; este informe se escribió después desde la sesión de planificación.
- `db:reset` desde este worktree recrea la base local compartida sin las migraciones de la fase 2: relanzarlo desde el worktree de la fase 2 antes de probar allí.
- `.env.local` se recreó desde `npx supabase status`.

## Critique y revisión

### `/impeccable critique` (01-11-2026)
Método: dos evaluaciones aisladas (revisión de diseño + detector). El detector salió limpio (0 hallazgos sobre `src/pages/catalog`, los cuatro componentes nuevos y `MorePage.tsx`). Puntuación Nielsen de la revisión de diseño: 22/40 antes de los arreglos; los puntos bajos eran el estado del sistema, el reconocimiento, la eficiencia y la recuperación de errores.

Corregido:
- **Segmentados sin etiqueta visible** (Tipo, Dónde se compra, Dónde se guarda, La cantidad es): `Segmented` gana `showLabel` (etiqueta visible enlazada con `aria-labelledby`).
- **Carril del segmentado invisible**: en oscuro sobre la página se fundía con el fondo y en claro dentro del panel de ingrediente se fundía con el panel. Ahora el carril es `surface-dark` en oscuro e `inPanel` usa el fondo de página. `DESIGN.md` actualizado.
- **Pantalla en blanco al cargar**: nuevo `Loading` («Cargando…», `role="status"`) en Alimentos, Platos y los dos formularios.
- **Errores anclados a «Nombre»**: la validación devuelve `field` (`Failure` en `result.ts`); el error marca `aria-invalid` en su campo y el foco va allí.
- **Editor de ingrediente**: cabecera con el nombre y el papel, «Quitar» como botón de icono de 44 px y una pista bajo «Papel» que explica cada papel en palabras de cocina.
- **Lista de alimentos**: buscador y filtro fijos (`sticky`) al hacer scroll. El mensaje sin resultados distingue búsqueda y filtro de tipo. El subtítulo se oculta con 0 y está en singular con 1.
- **«Borrar» separado 24 px de «Guardar»** para no pulsarlo por error.
- Cifras tabulares en los campos numéricos; la pista de unidades caseras pasa a peso normal.

Anotado, sin hacer (menores o de más alcance):
- Editor de plato plegable: fila compacta por ingrediente («Zanahoria · 1 ud · por tanda») que se despliega al tocar, agrupada en Principales / Acompañamiento / Básicos. Hoy sigue desplegado (≈ 4200 px para las lentejas, antes ≈ 5000).
- Lista de alimentos agrupada (por letra o tienda) y filas más densas; abrir la lista con lo que pide atención (kcal que no cuadran, alimentos sin unidad casera).
- Recuentos en «Más → Cocina» (`LinkRow` ya admite `count`).
- El checkbox nativo con `accent-primary` no sigue el borde de 2 px ni el radio de 7 px de `DESIGN.md`.
- El aviso de kcal aparece mientras se escribe; valorar evaluarlo al salir del campo.
- Sin aviso de cambios sin guardar al pulsar «‹ Alimentos» / «‹ Platos».
- Las filas de Alimentos y Platos no llevan chevron aunque toda la tarjeta es enlace.

### `/code-review` (nivel high)
Corregido:
- **HIGH, `save_food`**: aceptaba ids de unidad de otro alimento de la misma casa y el `on conflict (id) do update` los renombraba o cambiaba sus gramos. Ahora lanza `not_found`; test pgTAP nuevo (la unidad ajena queda intacta). Entre casas ya lo impedía la RLS de UPDATE.
- **MEDIUM, `load_starter_catalog`**: pasa de `security definer` a `security invoker`. Cualquier miembro puede insertar por RLS, así que no hace falta saltarse la RLS; la comprobación explícita de miembro se mantiene para el mensaje de error.
- **MEDIUM, macros redondeadas**: el cliente validaba la suma sin redondear y las columnas son `numeric(4,1)`, así que 33,35 + 33,35 + 33,3 pasaba en el cliente y fallaba en Postgres con un mensaje genérico. Ahora se redondea a un decimal antes de validar y `foods_macros_le_100` tiene mensaje propio.
- **MEDIUM, máximo por ración oculto**: se validaba y se guardaba aunque el tipo no fuera proteína. Ahora solo cuenta para proteínas.
- **MEDIUM, errores mal anclados**: corregido (ver arriba).
- **MEDIUM, eficiencia**: editar un alimento descargaba todo el catálogo. Ahora usa `fetchFood(id)`.
- **LOW, mensajes**: borrar y cargar ya no dicen «No se ha podido guardar» (`DELETE_FAILED`, `LOAD_FAILED`).
- **LOW, mensaje sin resultados** con búsqueda vacía: «No hay alimentos con «»». Corregido.
- **LOW, unidades nuevas con key por índice**: ahora llevan `key` estable.

Anotado, sin hacer:
- `save_dish` borra y reinserta todos los ingredientes en cada guardado, así que sus ids cambian. Hoy nada los referencia. Si el plan o el stock de fases posteriores apuntan a `dish_ingredients.id`, pasar a upsert por `(dish_id, food_id)`.
- Intercambiar los nombres de dos unidades del mismo alimento en un solo guardado choca con el índice único (`food_units_food_name_key`) y muestra «Hay dos unidades con el mismo nombre». Caso raro.

Revalidado tras los arreglos: `typecheck`, `lint` (5 avisos previos), `test:coverage` (201 tests; 98,5 % líneas), `db:reset`, `db:test` (60 aserciones), `build` y `test:e2e` (9 pasados, 1 omitido a propósito).

Aviso: `db:reset` desde este worktree recrea la base local compartida sin las migraciones de la fase 2. Hay que relanzarlo desde el worktree de la fase 2 antes de probar allí.

## Not Done / Pending
- Commit y PR: hecho (PR #3, fusionada en master).
- Mejoras anotadas en «Critique y revisión».

## Next Steps
- [x] `/impeccable critique`
- [x] Code review via `/code-review`
- [x] Commit y PR via `/prp-pr` (PR #3)
