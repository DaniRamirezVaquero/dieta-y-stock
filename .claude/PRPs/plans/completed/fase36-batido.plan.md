# Plan: Fase 36 — Batido según la proteína

## Summary
Que el batido se tome solo cuando aporta algo: topes de ración fiables por tipo de proteína (para que los avisos salten por la comida real y no por topes mal puestos), un mínimo de proteína por persona, dosis del batido de 1 a 2 cacitos antes de avisar, aviso del mismo día con «Añadir batido» de un toque, sugerencias concretas de dónde meter la proteína que falta y la media de 7 días en el perfil. **N3 en cuatro partes fusionables por separado**, en este orden:
- **Parte A** (PRD 36.0) — migración `20261213140000_food_main_kind.sql`: enum `main_kind`, `foods.main_kind`, `save_food` v10 e `import_diet` con el tipo; tope real = el menor entre plato y alimento (`portionRange`); Gemini elige el tipo al importar (Edge Function `diet-import-chunk`); «Tipo de ración» en la ficha del alimento.
- **Parte B** (PRD 36 A, D, F) — migración `20261213150000_protein_min.sql`: `person_profiles.protein_min_g_per_kg` (1,6 por defecto); el mínimo en el objetivo, el perfil y la barra de proteína de la 37; dosis variable del comodín (1 → 1½ → 2 cacitos); media de proteína de 7 días y batidos tomados en el perfil.
- **Parte C** (PRD 36 B, C, G) — migración `20261213160000_meal_additions.sql`: tabla `meal_additions` (lo añadido a una comida pendiente, por persona y día); aviso del mismo día con «Añadir batido», «+ Batido» en cualquier comida pendiente, sugerencias «+1 huevo en el desayuno» con un toque; lo añadido suma a los macros, sale del stock al confirmar y lo recoge la confirmación automática.
- **Parte D** (PRD 36 E, sin migración) — el batido deja de pedirse según el plan en la compra. **Va después de la 33 B** (comparten `shoppingNeeds.ts`) y depende de una duda de producto (ver «Dudas»).

A → B → C en serie (B toca `dayPortions.ts`, que C lee; C usa el mínimo de B). D en cualquier momento tras fusionarse la 33 B.

## User Story
Como persona que entrena y quiere perder grasa sin perder músculo, quiero que la app me proponga el batido (y la dosis justa) solo el día en que mi comida real no llega al mínimo de proteína, y que si ni así llego me diga qué añadir de lo que hay en casa, para no tomar batidos que no hacen falta ni quedarme corto sin enterarme.

## Problem → Solution
Hoy el comodín del batido (fase 5) solo salta si las raciones del plan no caben, siempre con la dosis del perfil (30 g ≈ 22 g de proteína); los topes de las principales salen del plato (Gemini, sin criterio común) y el aviso «falta proteína» puede deberse a un tope mal puesto. La comida real (desayuno fuera, media mañana saltada) no dispara nada: el 02-12 usuario 1 se quedó en 119 g de 140 y nadie se lo propuso; el 04-12 ni con el batido llegaba y la app solo decía «añade proteína a mano». → Tope por tipo de alimento (el menor entre plato y alimento), mínimo por persona, comodín de 1 a 2 cacitos, aviso del mismo día con la previsión real (`meal_logs` + lo que queda) y «Añadir batido», sugerencias con lo que hay en casa para las comidas fijas, y la media semanal en el perfil.

## Metadata
- **Complexity**: Large (cuatro partes)
- **Nivel**: N3 (plan por partes; una sesión por parte)
- **Source PRD**: `.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`
- **PRD Phase**: 36 — Batido según la proteína (0, A–G; decisiones del 03-12 y 04-12-2026 en el Decisions Log: «Cuándo tomar el batido», «Dosis del batido y dónde meter proteína», «Topes de ración de proteína», «Mínimos de los hidratos»)
- **Estimated Files**: A ~20, B ~16, C ~26, D ~4
- **Rama**: `feat/fase36-batido` (este plan). Cada parte, su PR desde una rama propia cortada de `master` actualizado: A `feat/fase36-a-topes`, B `feat/fase36-b-minimo-dosis` (tras fusionar A), C `feat/fase36-c-aviso-batido` (tras fusionar B), D `feat/fase36-d-compra` (tras fusionar la 33 B).

## Decisiones ya tomadas (PRD, no preguntar)
- Mínimo 1,6 g/kg por defecto, editable, por debajo del objetivo; entre mínimo y objetivo no se propone nada (36A).
- Sin batido por entreno ni compensación del día siguiente; máximo 1 batido al día contando el del comodín y el añadido a mano (36B).
- Dosis de 1 a 2 cacitos en pasos de medio cacito, máximo fijo (2 × la dosis del perfil), sin ajuste en el perfil (36F).
- Sugerencias: alimentos con ≥ 15 g de proteína/100 g, con stock o «hay» (o ya en la comida), cantidades caseras (unidad, loncha, 20–50 g), máximo 2, solo para comidas fijas (desayuno, media mañana, merienda) (36G).
- Topes por tipo: magra 250 · grasa 200 · conserva 120 · huevo 240 · claras 250 · embutido 100 · lácteo 250 · queso graso 80 · con hueso 300; mínimos de hidratos: seco (pasta, arroz, quinoa, legumbre) 40 · tubérculo (patata, boniato, ñoquis) 100 · pan 30. Real = el menor entre plato y alimento; el plato afina a la baja, nunca sube (36.0).
- El comodín de la fase 5 se mantiene (raciones que no caben).
- Los datos de producción de 36.0 (53 alimentos y 114 filas de platos) ya se tocaron a mano el 03-12-2026.

## Decisiones de arquitectura (tomadas en este plan)
1. **Un solo enum para proteínas e hidratos** (`public.main_kind`, columna `foods.main_kind`, null = sin tipo): 9 valores de proteína y 3 de hidrato. La tabla de topes y mínimos vive **solo en el cliente** (`src/lib/mainKinds.ts`): el motor es cliente, y así cambiar un tope no pide migración. Sin `check` que cruce tipo y `category` (la legumbre puede ser `protein` o `carb`); la ficha ofrece primero los del papel de su categoría.
2. **Regla del menor** en `portionRange` (`dishSolver.ts`): `max = menor(plato, alimento)` con alimento = `max_serving_g ?? tope del tipo`; si ninguno tiene, el de categoría (250/150) como hoy. `min = menor(plato, mínimo del tipo)`, si ninguno el de categoría, y nunca por encima de `max`. Un alimento sin tipo ni máximo se comporta **exactamente como hoy**.
3. **El mínimo de proteína en gramos sale de `targets.ts`** (`DailyTarget.proteinMinG = round(protein_min_g_per_kg × peso)`, el mismo peso que el objetivo). La migración rellena las filas existentes con `least(1.6, protein_g_per_kg)` y un `check (protein_min_g_per_kg <= protein_g_per_kg)`.
4. **Dosis variable en el motor** (`computeDayPortions`): si hace falta batido, se prueba 1, 1½ y 2 veces la dosis (redondeada como hoy a cacitos enteros si la whey tiene cacito) y se queda la primera cuyo déficit final de proteína baja de `SHAKE_TRIGGER_G`; si ninguna, la de 2. Las kcal cuadran solas: el batido entra en `baseTargets` como fijo, así que los hidratos de las comidas escalables bajan lo que aporta; la grasa no la escala el motor (diferencia < 5 g, aceptada).
5. **Lo añadido a una comida pendiente es plan de esa persona, no entrada del motor**: tabla `meal_additions` (batido o alimento de proteína, gramos, persona, día, comida). Se lee en `DayData.additions` → `DayPerson.additions` y **no** entra en `computeDayPortions` (si entrara como fijo, el motor bajaría las principales y anularía lo añadido). Se suma encima: `plannedMealMacros`, la propuesta de salida (`consumptionProposal`, rol nuevo `added`, y `shake` para el batido), las tarjetas de «Hoy», la confirmación y la confirmación automática (`mealDefaults`) lo heredan por ese camino, como el batido del comodín. Al confirmar se puede quitar con «⋯ › Quitar», como cualquier línea con dueño.
6. **Escritura directa con RLS**, sin RPC: `meal_additions` es dato compartido de la casa (`is_household_member` en las cuatro políticas), con FK compuesta a `household_members` (la persona es de la casa) y a `foods`. Máximo 1 batido por persona y día con un índice único parcial (`where kind = 'shake'`). Tras escribir, `markPlanChanged()` para que se resuba la confirmación automática.
7. **Previsión del día** (aviso B) pura en `src/lib/proteinForecast.ts`: lo comido (`eatenOn`) + lo planificado de las comidas sin registro (`plannedMealMacros`, con lo añadido). Solo si hay ≥ 1 registro del día y queda alguna comida pendiente. La dosis propuesta es la que lleva la previsión al **mínimo** (no al objetivo), redondeada a medio cacito entre 1 y 2.
8. **Sugerencias** puras en `src/lib/proteinSuggestions.ts`; salen en dos sitios: bajo «El plan no llega» de la proteína (37, en `DaySummary`) y en el aviso B cuando ni con 2 cacitos se llega. Un toque = insertar en `meal_additions` (`kind 'protein'`).
9. **Media de 7 días** pura en `src/lib/proteinWeek.ts` (la reutilizará la 38): días de ayer hacia atrás; un día cuenta si la persona tiene algún registro con macros (ver duda 4). Batidos tomados = días con un `consume` del alimento del batido para esa persona o, si no salió del stock, con línea `shake:` o añadido de ese alimento en `detail`.
10. **Avisos**: el aviso B es un `DayWarning` nuevo (`kind 'protein_low'`) que se suma a los de `dayWarnings` en `TodayPage`/`PendingPage` (va a la fila flotante y a «Avisos de la dieta» de «Pendientes») y, además, una tarjeta con el botón dentro de la comida propuesta. No se cambia la forma de `shortfall`: la 41 solo tendrá que filtrar `carbs`.

## Compatibilidad con la fase 41 (va después)
- La 41 quita el aviso de hidratos de `dayWarnings` y cambia «faltan macros a…» por «falta proteína a…»: aquí se añade `kind 'protein_low'` con su propio fragmento («proteína baja al usuario 1») y no se toca la rama `carbs`.
- La 41 pinta hidratos y grasa como rango en `DaySummary`: aquí solo se añaden la marca del mínimo en la barra de **proteína** y las sugerencias en un componente aparte (`ProteinSuggestions`), sin tocar `MacroBars` de hidratos y grasa.
- Los mínimos de hidratos por tipo (36.0) van en la línea de la 41 D (el reparto sigue dimensionando la principal de hidratos con los topes).

## Ficheros compartidos con la 33 B (en paralelo)
- `src/types/database.ts` y `supabase/seed.sql` (A, B y C): conflicto mecánico. Al rebasar, regenerar con `npm run db:types` y juntar los dos bloques del seed.
- `src/lib/shoppingNeeds.ts` (+test) y `src/pages/shopping/ShoppingRow.tsx` (`NOTE_TEXT.shake`): **solo la parte D**. Por eso D va tras fusionar la 33 B.
- Migraciones: la 33 B reserva `20261213130000`; las de aquí son `20261213140000`, `…150000` y `…160000`.
- A, B y C no tocan `shoppingList.ts`, `shopping_extras` ni `AddHouseholdItem`.

---

## UX Design (lectura P0: `DESIGN.md` §«Patrones aprobados (04-12-2026, implementados)», «Comida (componente de firma)», «Aviso», «Confirmar y avisos de «hecho»», «Buttons», «Inputs / Fields», «Prohibido»; `PRODUCT.md` §voz)

### Antes
```
┌ Merienda · 17:30 ──────────────── [Batido · usuario 1] ┐   el comodín, siempre 30 g
│ ● usuario 1   Yogur 1 ud · + Batido 1 cacito            │
└────────────────────────────────────────────────────┘
Resumen (desplegado): Proteína 92 / 140 g
  «El plan da 125 g: no llega aunque te lo comas todo»
Pendientes › Avisos: «Los platos ya llevan la ración máxima y ya cuenta el batido.
  Consulta con tu nutricionista o añade proteína a mano.»
Ficha del alimento › Raciones: «Máximo por ración (g)» (solo proteínas)
Perfil: proteína g/kg; nada de mínimo ni de media semanal
```

### Después
```
┌ Merienda · 17:30 ─────────────────────────────────┐
│ ┌ ⚠ usuario 1, hoy vas a quedarte en ~110 g de        ┐ │  Aviso (calabaza-soft, role=status)
│ │   proteína (mínimo 125).                       │ │
│ │   [ + Añadir batido · 1½ cacitos ]             │ │  botón outline ≥ 44 px
│ │   Aun así faltan ~8 g:                         │ │  solo si ni con 2 cacitos se llega
│ │   [ + 1 huevo en el desayuno ]                 │ │
│ └────────────────────────────────────────────────┘ │
│ ● usuario 1                                  ≈ 310 kcal │
│   Yogur griego                          1 ud       │
│   🥤 + Batido                    1½ cacitos   [⋯]  │  ⋯ › Quitar (solo lo añadido a mano)
│   [+ Añadir batido]                                │  botón de texto albahaca, Plus
└────────────────────────────────────────────────────┘
Resumen desplegado, barra de proteína: marca del plan + línea fina del mínimo
  «El plan da 125 g: no llega aunque te lo comas todo»
  (fuera del botón de la tarjeta) Puedes añadir:  [+ 1 huevo en el desayuno] [+ 40 g de pavo en la merienda]
Fila flotante: «proteína baja al usuario 1 · 2 comidas por confirmar»
Ficha › Raciones: «Tipo de ración» [Proteína magra · hasta 250 g ▾]; «Máximo por ración (g)» opcional
Perfil › Objetivo: «Proteína mínima (g/kg)» 1,6; tarjeta «Proteína · últimos 7 días»:
  131 g de media   objetivo 140 · mínimo 125 · 2 batidos · 6 de 7 días
```

### Interaction Changes
| Touchpoint | Antes | Después | Notas |
|---|---|---|---|
| Ficha del alimento | Máximo por ración (g) | «Tipo de ración» (`SelectField`, 12 tipos + «Sin tipo») con su tope o mínimo en el texto de la opción; el máximo pasa a excepción opcional | Parte A |
| Revisión de la importación | — | El tipo viene de Gemini; se ve y se cambia en el mismo campo de `FoodFields` si aparece allí (ver A6) | Parte A |
| Perfil › Objetivo | Proteína g/kg | + «Proteína mínima (g/kg)», `inputMode="decimal"`, validación ≤ proteína | Parte B |
| Perfil | — | Tarjeta «Proteína · últimos 7 días» (cifra protagonista en Quantity, el resto en filas tabulares) | Parte B |
| «Hoy», barra de proteína (37) | Marca del plan | + línea del mínimo y leyenda («la línea fina es tu mínimo, 125 g») | Parte B |
| Comodín del batido | Siempre 1 dosis | 1, 1½ o 2 cacitos; `Quantity` con fracción («1½ cacitos») | Parte B |
| Comida pendiente (panel por persona) | — | «Añadir batido» (texto albahaca + `Plus`, ≥ 44 px) si tiene el batido activado y aún no hay batido ese día; lo añadido sale como fila con «⋯ › Quitar» | Parte C |
| Comida propuesta | — | Aviso B dentro de la tarjeta, arriba de los paneles; un toque añade el batido con la dosis propuesta; `FloatingNotice` «Batido añadido a la merienda del usuario 1.» con «Deshacer» | Parte C |
| Resumen desplegado / aviso B | «añade proteína a mano» | Hasta 2 botones outline «+ 1 huevo en el desayuno»; sin nada en casa, «No hay en casa nada rico en proteína para añadir.» | Parte C; los botones van **fuera** del botón `TargetRow` (un botón no puede contener botones) |
| Confirmar (`/comida/:date/:meal`) | — | Lo añadido sale en «Sale del stock» como línea con dueño (⋯ › Quitar) y suma en «≈ N kcal»; en «+ Añadir», arriba y fija, la opción «Batido (1 cacito)» para quien tiene el batido activado y no lo ha tomado hoy | Parte C |
| Fila flotante y «Pendientes» | «faltan macros a…», «batido sin añadir a…» | + «proteína baja al usuario 1» (entre los dos, por prioridad) y, en «Avisos de la dieta», el bloque con un enlace «Ver la merienda» a la tarjeta de «Hoy» que lleva el botón | Parte C |

Reglas: textos en español y con tuteo; cifras con `tabular-nums`; zonas táctiles ≥ 44 px; colores solo por tokens (`bg-warning-soft`/`text-warning-foreground` para el aviso, `primary` para los botones de texto); nada se sale a 360 px («+ 40 g de pavo en la merienda» baja de línea dentro del botón, nunca se corta); una sola acción primaria por tarjeta (el aviso usa `variant="outline"`). Comprobar a 390 px en claro y oscuro y pasar `/impeccable critique` en «Hoy», la ficha y el perfil al cerrar cada parte con UI.

---

## Mandatory Reading
| Prioridad | Fichero | Líneas | Por qué |
|---|---|---|---|
| P0 | `DESIGN.md`, `PRODUCT.md` | §Components, «Patrones aprobados», «Prohibido» | UX (obligatorio en todo plan con UI) |
| P0 | `.claude/rules/consumo-y-plan.md` | entero | Confirmación por persona, `detail`, 25D, 32, 35b C, 37 |
| P0 | `.claude/rules/importacion-y-catalogo.md` | entero | Importación con Gemini, esquema, `save_food` (parte A) |
| P0 | `src/lib/dishSolver.ts` | 1–130 | `CATEGORY_RANGE`, `portionRange`, `solveMains` |
| P0 | `src/lib/dayPortions.ts` | 1–447 | `shakeFor`, `planDay`, `baseTargets`, `computeDayPortions`, `finalShortfall` |
| P0 | `src/lib/dayWarnings.ts`, `src/pages/today/DayWarnings.tsx`, `PendingSummary.tsx` | todo | Avisos y fragmentos |
| P0 | `src/lib/targets.ts`, `src/lib/profiles.ts` | 1–200 / 1–230 | Objetivo, perfil, validación |
| P0 | `src/lib/mealIntake.ts`, `src/lib/freeMealIntake.ts`, `src/lib/dayView.ts` | todo | `plannedMealMacros`, `eatenOn`, `DayPerson`, `buildDayView` |
| P0 | `src/lib/mealConsumption.ts` | 1–280 | `LineRole`, `addGroup`, `Totals.add`, claves `role:food:owner` |
| P0 | `src/pages/today/ConfirmMealForm.tsx` | 380–520 | Líneas con dueño editables, macros de fijos/batido quitados |
| P1 | `supabase/migrations/20261212120000_thaw_stock_part.sql` | 48–184 | `save_food` v9 (se copia íntegra) |
| P1 | `supabase/migrations/20261210120000_stock_open_days.sql` | 131–256 | `import_diet` (la última; se copia íntegra) |
| P1 | `supabase/migrations/20261205120000_plan_person_choices.sql` | 1–25 | Tabla sin FK directa a `households`, FK a `household_members` |
| P1 | `src/lib/dietSchema.ts` (192–204), `dietImport.ts` (240–260), `dietPrompt.ts` (120–145), `supabase/functions/_shared/dietJsonSchemas.ts` (70–85), `fakeAnswers.ts` | — | Alimento nuevo en la importación |
| P1 | `src/pages/catalog/FoodMoreSettings.tsx` | 100–135 | Sección «Raciones» |
| P1 | `src/pages/today/DaySummary.tsx`, `MacroBars.tsx`, `EatenBar.tsx` | todo | Barras de la 37 y `proteinMin` reservado |
| P1 | `src/pages/today/MealCard.tsx` | 39–200 | `Quantity`, `ShakeRow`, `PersonPanel` |
| P1 | `src/lib/mealDefaults.ts` | 1–80 | Confirmación automática (hereda la propuesta) |
| P1 | `src/pages/ProfilePage.tsx`, `src/pages/profile/ProfileForm.tsx` | todo | Perfil y formulario |
| P2 | `src/lib/today.ts` | 1–80 | `fetchDayData` |
| P2 | `src/lib/stockView.ts`, `src/lib/foodPresence.ts` | — | Qué hay en casa (sugerencias) |
| P2 | `src/lib/fractions.ts` | todo | `formatQuarter` para «1½ cacitos» |

## Patterns to Mirror

### REDEFINIR (copiar la última íntegra)
`save_food` v10 = v9 de `20261212120000_thaw_stock_part.sql` + las líneas marcadas `-- 36`; `import_diet` = la de `20261210120000_stock_open_days.sql` + `-- 36`. Después, `diff` contra la anterior: solo cambian esas líneas.

### TABLA_SIN_FK_A_HOUSEHOLDS
```sql
-- SOURCE: supabase/migrations/20261205120000_plan_person_choices.sql:3-21
constraint plan_person_choices_member_fkey foreign key (household_id, user_id)
  references public.household_members (household_id, user_id) on delete cascade,
```

### CLIENT_DATA (supabase-js con `Result`)
```ts
// SOURCE: src/lib/profiles.ts (fetchProfiles / saveProfile): select con columnas explícitas,
// error → failure('mensaje en español'), 42501 → mensaje de permiso.
```

### UI_AVISO
`DESIGN.md` «Aviso»: bloque `rounded-card bg-warning-soft text-warning-foreground p-3`, icono de 20 px a la izquierda (`TriangleAlert` o `GlassWater`), lo importante en negrita, `role="status"`.

### TEST_LOGICA
Tablas de casos con `it.each`; fixtures del motor con `src/lib/dayPortions.test.ts` (catálogo y menú mínimos) y del día con `src/lib/planTestKit.ts`.

### TEST_PGTAP
```sql
-- SOURCE: supabase/tests/stock_open_days.test.sql:1-30 (begin; plan(n); pg_temp.login; pg_temp.food)
```

---

## Reparto
| Parte | Tarea | Quién | Ficheros que puede escribir | Hecho cuando |
|---|---|---|---|---|
| A | A1 Migración `food_main_kind` + pgTAP + `db:types` | Sonnet | `supabase/migrations/20261213140000_food_main_kind.sql`, `supabase/tests/food_main_kind.test.sql`, `src/types/database.ts` | `npm run db:reset && npm run db:test` verde |
| A | A2 `mainKinds.ts` + `portionRange` (puros, con tests) | Codex | `src/lib/mainKinds.ts` (+test), `src/lib/dishSolver.ts`, `src/lib/dishSolver.test.ts` | Tabla de A2 en verde; nada más tocado |
| A | A3–A8 Tipos, importación, Edge Function, ficha, seed, revisión de lo de Codex | Sonnet | El resto de A | Validación de A |
| B | B1 Migración `protein_min` + pgTAP + `db:types` | Sonnet | `supabase/migrations/20261213150000_protein_min.sql`, `supabase/tests/protein_min.test.sql`, `src/types/database.ts` | `db:test` verde |
| B | B2 `shakeDose.ts` + dosis variable en el motor (puros, con tests) | Codex | `src/lib/shakeDose.ts` (+test), `src/lib/dayPortions.ts`, `src/lib/dayPortions.test.ts` | Tablas de B2 en verde |
| B | B3 `proteinWeek.ts` (puro, con tests) | Codex | `src/lib/proteinWeek.ts` (+test) | Tabla de B3 en verde |
| B | B4–B8 Objetivo, perfil, barra, datos de la media, revisión | Sonnet | El resto de B | Validación de B |
| C | C1 Migración `meal_additions` + pgTAP + `db:types` | Sonnet | `supabase/migrations/20261213160000_meal_additions.sql`, `supabase/tests/meal_additions.test.sql`, `src/types/database.ts` | `db:test` verde |
| C | C2 `proteinForecast.ts` (puro, con tests) | Codex | `src/lib/proteinForecast.ts` (+test) | Tabla de C2 en verde |
| C | C3 `proteinSuggestions.ts` (puro, con tests) | Codex | `src/lib/proteinSuggestions.ts` (+test) | Tabla de C3 en verde |
| C | C4–C11 Datos, vista del día, propuesta, confirmación, «Hoy», avisos, E2E, revisión | Sonnet | El resto de C | Validación de C |
| D | D1 El batido «a gusto» en la compra | Sonnet (o Codex si queda en `shoppingNeeds.ts` + test) | `src/lib/shoppingNeeds.ts` (+test), `src/pages/shopping/ShoppingRow.tsx` | Tabla de D1 en verde |
| — | Datos de producción: tipo de los alimentos ya guardados (según la duda 1) | Principal (Opus) | Solo datos de producción | Repasado con usuario 1 |

Codex: `codex exec --sandbox workspace-write --skip-git-repo-check "<tarea>"`, con la firma y la tabla de casos de este plan como contrato; después `git diff` y `npm test` antes de seguir. Si falla o no tiene cuota, lo hace Sonnet y se anota. **Migraciones, SQL, pgTAP, commits, push y producción: nunca Codex.** Un solo escritor por fichero: mientras Codex hace A2/B2/B3/C2/C3, Sonnet no toca esos ficheros.

---

# PARTE A — Topes por tipo (migración `food_main_kind`)
**PR**: `feat(engine): serving caps by food type, the lower of dish and food (phase 36, part A)`

## Files to Change (Parte A)
| File | Action | Why |
|---|---|---|
| `supabase/migrations/20261213140000_food_main_kind.sql` | CREATE | Enum, columna, `save_food` v10, `import_diet` |
| `supabase/tests/food_main_kind.test.sql` | CREATE | pgTAP |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/mainKinds.ts` (+test) | CREATE | Tabla de tipos, etiquetas, mapa del JSON |
| `src/lib/dishSolver.ts` (+test) | UPDATE | `portionRange` con la regla del menor |
| `src/lib/foods.ts` (+test) | UPDATE | `Food.mainKind`, `FoodDraft.mainKind`, columnas, payload `main_kind` |
| `src/lib/dietSchema.ts` (+test) | UPDATE | `tipo_principal` opcional en `alimentos_nuevos` |
| `src/lib/dietImport.ts` (+test) | UPDATE | `tipo_principal` → `mainKind` en el borrador y el payload |
| `src/lib/dietPrompt.ts` (+test) | UPDATE | Instrucción y ejemplo del tipo |
| `supabase/functions/_shared/dietJsonSchemas.ts` | UPDATE | `tipo_principal` en el esquema de Gemini |
| `supabase/functions/_shared/fakeAnswers.ts` (+test) | UPDATE | Tipo en las respuestas fijas |
| `src/pages/catalog/FoodMoreSettings.tsx` (+ `FoodFormPage.test.tsx`) | UPDATE | «Tipo de ración» y el máximo como excepción |
| `supabase/seed.sql` | UPDATE | Tipos de las proteínas e hidratos del seed |
| `src/lib/dayPortions.test.ts` | UPDATE | Un caso con tipo (el resto no cambia) |
| `.claude/rules/importacion-y-catalogo.md` | UPDATE | Viñeta de la parte (en el cierre) |

### Task A1: Migración `supabase/migrations/20261213140000_food_main_kind.sql` (Sonnet)
SQL completo (las dos funciones son copia íntegra de su última versión con las líneas `-- 36`):

```sql
-- Fase 36 (parte A): topes de ración fiables por tipo de alimento.
-- foods.main_kind: tipo de principal (proteína o hidrato). Los topes y mínimos de cada tipo viven en el cliente
-- (src/lib/mainKinds.ts): el motor de cantidades es cliente y así cambiar un valor no pide migración.
-- null = sin tipo: el motor usa el máximo del alimento o el de su categoría, como antes.
create type public.main_kind as enum (
  -- proteína (con tope)
  'lean', 'fatty', 'canned', 'egg', 'egg_white', 'cold_cut', 'dairy', 'fatty_cheese', 'bone_in',
  -- hidrato (con mínimo)
  'dry_carb', 'tuber', 'bread'
);

alter table public.foods add column main_kind public.main_kind;

-- save_food v10: la v9 íntegra (20261212120000_thaw_stock_part.sql), más main_kind (líneas -- 36).
create or replace function public.save_food(hid uuid, food jsonb, units jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  fid uuid;
  unit_name text := nullif(trim(food->>'portion_unit'), '');
  buy_unit_name text := nullif(trim(food->>'purchase_unit'), '');
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  begin
    if food->>'id' is null then
      insert into public.foods (household_id, name, category, kcal_100g, protein_100g, carbs_100g,
        fat_100g, default_store, default_location, is_pantry_staple, max_serving_g, portion_step_g,
        purchase_step_g, mercadona_product_id, keeping, stock_mode, open_days,
        thaw_needed, opened_location, -- 35b
        main_kind) -- 36
      values (hid, trim(food->>'name'), (food->>'category')::public.food_category,
        (food->>'kcal_100g')::numeric, (food->>'protein_100g')::numeric,
        (food->>'carbs_100g')::numeric, (food->>'fat_100g')::numeric,
        (food->>'default_store')::public.store_kind,
        (food->>'default_location')::public.storage_location,
        coalesce((food->>'is_pantry_staple')::boolean, false),
        nullif(food->>'max_serving_g', '')::numeric,
        case when unit_name is null then nullif(food->>'portion_step_g', '')::numeric end,
        case when buy_unit_name is null then nullif(food->>'purchase_step_g', '')::numeric end,
        nullif(food->>'mercadona_product_id', ''),
        coalesce(nullif(food->>'keeping', '')::public.food_keeping, 'freezes'),
        coalesce(nullif(food->>'stock_mode', '')::public.food_stock_mode, 'weighed'),
        nullif(food->>'open_days', '')::smallint,
        coalesce(nullif(food->>'thaw_needed', '')::boolean, true), -- 35b
        nullif(food->>'opened_location', '')::public.storage_location, -- 35b
        nullif(food->>'main_kind', '')::public.main_kind) -- 36
      returning id into fid;
    else
      update public.foods f set
        name = trim(food->>'name'),
        category = (food->>'category')::public.food_category,
        kcal_100g = (food->>'kcal_100g')::numeric,
        protein_100g = (food->>'protein_100g')::numeric,
        carbs_100g = (food->>'carbs_100g')::numeric,
        fat_100g = (food->>'fat_100g')::numeric,
        default_store = (food->>'default_store')::public.store_kind,
        default_location = (food->>'default_location')::public.storage_location,
        is_pantry_staple = coalesce((food->>'is_pantry_staple')::boolean, false),
        max_serving_g = nullif(food->>'max_serving_g', '')::numeric,
        portion_step_g = case when unit_name is null then nullif(food->>'portion_step_g', '')::numeric end,
        portion_unit_id = null,
        purchase_step_g = case when buy_unit_name is null then nullif(food->>'purchase_step_g', '')::numeric end,
        purchase_unit_id = null,
        -- Clave ausente = no tocar; presente y vacía = quitar el vínculo.
        mercadona_product_id = case
          when food ? 'mercadona_product_id' then nullif(food->>'mercadona_product_id', '')
          else f.mercadona_product_id
        end,
        keeping = case
          when food ? 'keeping' then coalesce(nullif(food->>'keeping', '')::public.food_keeping, 'freezes')
          else f.keeping
        end,
        stock_mode = case
          when food ? 'stock_mode' then coalesce(nullif(food->>'stock_mode', '')::public.food_stock_mode, 'weighed')
          else f.stock_mode
        end,
        -- Clave ausente = no tocar; presente y vacía = no caduca al abrirse.
        open_days = case
          when food ? 'open_days' then nullif(food->>'open_days', '')::smallint
          else f.open_days
        end,
        -- 35b: clave ausente = no tocar; vacía = se descongela (true) / se queda donde está (null).
        thaw_needed = case
          when food ? 'thaw_needed' then coalesce(nullif(food->>'thaw_needed', '')::boolean, true)
          else f.thaw_needed
        end,
        opened_location = case
          when food ? 'opened_location' then nullif(food->>'opened_location', '')::public.storage_location
          else f.opened_location
        end,
        -- 36: clave ausente = no tocar; presente y vacía = sin tipo.
        main_kind = case
          when food ? 'main_kind' then nullif(food->>'main_kind', '')::public.main_kind
          else f.main_kind
        end
      where f.id = (food->>'id')::uuid and f.household_id = hid
      returning f.id into fid;
      if fid is null then
        raise exception 'not_found';
      end if;
    end if;
  exception when foreign_key_violation then
    raise exception 'product_not_found';
  end;

  delete from public.food_units fu
  where fu.food_id = fid
    and not exists (
      select 1 from jsonb_array_elements(units) u where (u->>'id')::uuid = fu.id
    );

  -- Un id de unidad que no es de este alimento no se acepta: el upsert de abajo
  -- pisaría la unidad de otro alimento de la casa.
  if exists (
    select 1 from jsonb_array_elements(units) u
    where u->>'id' is not null
      and not exists (
        select 1 from public.food_units fu where fu.id = (u->>'id')::uuid and fu.food_id = fid
      )
  ) then
    raise exception 'not_found';
  end if;

  insert into public.food_units (id, household_id, food_id, name, grams)
  select coalesce((u->>'id')::uuid, gen_random_uuid()), hid, fid, trim(u->>'name'), (u->>'grams')::numeric
  from jsonb_array_elements(units) u
  on conflict (id) do update set name = excluded.name, grams = excluded.grams;

  if unit_name is not null then
    update public.foods f set portion_unit_id = (
      select fu.id from public.food_units fu
      where fu.food_id = fid and lower(fu.name) = lower(unit_name)
    ) where f.id = fid;
    if (select f.portion_unit_id from public.foods f where f.id = fid) is null then
      raise exception 'portion_unit_missing';
    end if;
  end if;

  if buy_unit_name is not null then
    update public.foods f set purchase_unit_id = (
      select fu.id from public.food_units fu
      where fu.food_id = fid and lower(fu.name) = lower(buy_unit_name)
    ) where f.id = fid;
    if (select f.purchase_unit_id from public.foods f where f.id = fid) is null then
      raise exception 'purchase_unit_missing';
    end if;
  end if;

  return fid;
end;
$$;
revoke execute on function public.save_food(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_food(uuid, jsonb, jsonb) to authenticated;

-- sync_meal_needs v2: la v1 íntegra (20261114120000_notifications.sql), más food_grams por comida:

-- import_diet: la última íntegra (20261210120000_stock_open_days.sql), más main_kind de los alimentos nuevos
-- (clave opcional; ausente o vacía = null). Líneas -- 36.
create or replace function public.import_diet(hid uuid, payload jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  did uuid;
  weeks smallint := (payload->'diet'->>'rotation_weeks')::smallint;
begin
  if not (select private.is_household_member(hid)) then
    raise exception 'not_member';
  end if;

  -- Una dieta sin bloques no tiene sentido; un bloque libre no lleva opciones y uno que no es libre las necesita.
  if jsonb_typeof(payload->'diet'->'slots') is distinct from 'array'
     or jsonb_array_length(payload->'diet'->'slots') = 0 then
    raise exception 'invalid_diet';
  end if;

  if weeks is null or weeks not between 1 and 4 then
    raise exception 'invalid_diet';
  end if;

  if exists (
    select 1 from jsonb_array_elements(coalesce(payload->'dishes', '[]')) d
    where not private.dish_shares_valid(coalesce(d->'ingredients', '[]'))
  ) then
    raise exception 'invalid_shares';
  end if;

  if exists (
    select 1 from jsonb_array_elements(payload->'diet'->'slots') s
    where (s->>'week')::smallint > weeks
       or (not coalesce((s->>'is_free')::boolean, false) and jsonb_array_length(coalesce(s->'options', '[]')) = 0)
       or (coalesce((s->>'is_free')::boolean, false) and jsonb_array_length(coalesce(s->'options', '[]')) > 0)
  ) then
    raise exception 'invalid_diet';
  end if;

  -- Cada «o» tiene exactamente un elemento elegido y cada comida que no es libre, alguna opción marcada.
  if exists (
    select 1 from jsonb_array_elements(payload->'diet'->'slots') s,
      jsonb_array_elements(coalesce(s->'options', '[]')) o,
      jsonb_array_elements(o->'items') i
    where nullif(i->>'alt_group', '') is not null
    group by o->>'id', i->>'alt_group'
    having count(*) filter (where coalesce((i->>'selected')::boolean, true)) <> 1
  ) or exists (
    select 1 from jsonb_array_elements(payload->'diet'->'slots') s
    where not coalesce((s->>'is_free')::boolean, false)
      and not exists (select 1 from jsonb_array_elements(coalesce(s->'options', '[]')) o
                      where coalesce((o->>'selected')::boolean, true))
  ) then
    raise exception 'invalid_diet';
  end if;

  insert into public.foods (id, household_id, name, category, kcal_100g, protein_100g, carbs_100g,
    fat_100g, default_store, default_location, is_pantry_staple, max_serving_g, keeping, stock_mode, open_days,
    main_kind) -- 36
  select (f->>'id')::uuid, hid, trim(f->>'name'), (f->>'category')::public.food_category,
    (f->>'kcal_100g')::numeric, (f->>'protein_100g')::numeric, (f->>'carbs_100g')::numeric,
    (f->>'fat_100g')::numeric, (f->>'default_store')::public.store_kind,
    (f->>'default_location')::public.storage_location,
    coalesce((f->>'is_pantry_staple')::boolean, false), nullif(f->>'max_serving_g', '')::numeric,
    coalesce(nullif(f->>'keeping', '')::public.food_keeping, 'freezes'),
    coalesce(nullif(f->>'stock_mode', '')::public.food_stock_mode, 'weighed'),
    nullif(f->>'open_days', '')::smallint,
    nullif(f->>'main_kind', '')::public.main_kind -- 36
  from jsonb_array_elements(coalesce(payload->'foods', '[]')) f;

  insert into public.food_units (id, household_id, food_id, name, grams)
  select coalesce((u->>'id')::uuid, gen_random_uuid()), hid, (u->>'food_id')::uuid, trim(u->>'name'), (u->>'grams')::numeric
  from jsonb_array_elements(coalesce(payload->'units', '[]')) u;

  insert into public.dishes (id, household_id, name, batch_friendly, fridge_days, steps)
  select (d->>'id')::uuid, hid, trim(d->>'name'), coalesce((d->>'batch_friendly')::boolean, false),
    (d->>'fridge_days')::smallint,
    array(select trim(st) from jsonb_array_elements_text(coalesce(d->'steps', '[]')) st)
  from jsonb_array_elements(coalesce(payload->'dishes', '[]')) d;

  insert into public.dish_ingredients (household_id, dish_id, food_id, role, amount, unit_id,
    basis, counts_kcal, position, share_pct, min_amount, max_amount)
  select hid, (d->>'id')::uuid, (i.item->>'food_id')::uuid, (i.item->>'role')::public.ingredient_role,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid,
    nullif(i.item->>'basis', '')::public.quantity_basis,
    coalesce((i.item->>'counts_kcal')::boolean, false), (i.ord - 1)::smallint,
    case when i.item->>'role' in ('main_protein', 'main_carb')
      then coalesce(nullif(i.item->>'share_pct', '')::numeric, 100) else 100 end,
    nullif(i.item->>'min_amount', '')::numeric, nullif(i.item->>'max_amount', '')::numeric
  from jsonb_array_elements(coalesce(payload->'dishes', '[]')) d,
    jsonb_array_elements(d->'ingredients') with ordinality as i(item, ord);

  insert into public.diets (household_id, name, starts_on, first_meal, rotation_weeks,
    breakfast_coffee_food_id, breakfast_milk_food_id, breakfast_milk_g, breakfast_drink_chosen)
  values (hid, trim(payload->'diet'->>'name'), (payload->'diet'->>'starts_on')::date,
    (payload->'diet'->>'first_meal')::public.meal_type, weeks,
    nullif(payload->'diet'->>'breakfast_coffee_food_id', '')::uuid,
    nullif(payload->'diet'->>'breakfast_milk_food_id', '')::uuid,
    coalesce(nullif(payload->'diet'->>'breakfast_milk_g', '')::numeric, 150),
    coalesce((payload->'diet'->>'breakfast_drink_chosen')::boolean, false))
  returning id into did;

  insert into public.diet_slots (id, household_id, diet_id, meal, week, weekday, is_free)
  select (s->>'id')::uuid, hid, did, (s->>'meal')::public.meal_type, (s->>'week')::smallint,
    (s->>'weekday')::smallint, coalesce((s->>'is_free')::boolean, false)
  from jsonb_array_elements(payload->'diet'->'slots') s;

  insert into public.diet_options (id, household_id, slot_id, position, name, description, selected)
  select (o.item->>'id')::uuid, hid, (s->>'id')::uuid, (o.ord - 1)::smallint, trim(o.item->>'name'),
    nullif(trim(o.item->>'description'), ''), coalesce((o.item->>'selected')::boolean, true)
  from jsonb_array_elements(payload->'diet'->'slots') s,
    jsonb_array_elements(coalesce(s->'options', '[]')) with ordinality as o(item, ord);

  insert into public.diet_option_items (household_id, option_id, dish_id, food_id, amount, unit_id, position,
    alt_group, selected)
  select hid, (o->>'id')::uuid, nullif(i.item->>'dish_id', '')::uuid, nullif(i.item->>'food_id', '')::uuid,
    nullif(i.item->>'amount', '')::numeric, nullif(i.item->>'unit_id', '')::uuid, (i.ord - 1)::smallint,
    nullif(i.item->>'alt_group', '')::smallint, coalesce((i.item->>'selected')::boolean, true)
  from jsonb_array_elements(payload->'diet'->'slots') s,
    jsonb_array_elements(coalesce(s->'options', '[]')) o,
    jsonb_array_elements(o->'items') with ordinality as i(item, ord);

  return did;
end;
$$;

revoke execute on function public.import_diet(uuid, jsonb) from public, anon;
grant execute on function public.import_diet(uuid, jsonb) to authenticated;

```

`supabase/tests/food_main_kind.test.sql` (patrón de `stock_open_days.test.sql`: `pg_temp.login`, `pg_temp.food`), `plan(8)`:
| Caso | Esperado |
|---|---|
| `save_food` nuevo con `main_kind: 'lean'` | la fila tiene `main_kind = 'lean'` |
| `save_food` de edición sin la clave `main_kind` | conserva `'lean'` |
| `save_food` de edición con `main_kind: ''` | `null` |
| `save_food` con `main_kind: 'bread'` en un alimento `category = 'protein'` | se guarda (sin `check` cruzado) |
| `save_food` con `main_kind: 'otro'` | `throws_ok` (`22P02`, valor de enum no válido) |
| `import_diet` con un alimento nuevo `main_kind: 'canned'` | el alimento lo tiene |
| `import_diet` con un alimento sin la clave | `null` |
| Un usuario de otra casa no ve `main_kind` de los alimentos ajenos | `is_empty` (RLS de `foods` sin cambios) |

Después: `npm run db:reset && npm run db:test && npm run db:types`.

### Task A2: `src/lib/mainKinds.ts` + `portionRange` (Codex)
```ts
// src/lib/mainKinds.ts
import type { Database } from '@/types/database'

export type MainKind = Database['public']['Enums']['main_kind']
export type MainKindInfo = { label: string; group: 'protein' | 'carb'; max: number | null; min: number | null }

// Topes (proteínas) y mínimos (hidratos) por tipo, en gramos del catálogo (PRD 36.0, 03-12-2026).
export const MAIN_KINDS: Record<MainKind, MainKindInfo> = {
  lean: { label: 'Proteína magra', group: 'protein', max: 250, min: null },
  fatty: { label: 'Proteína grasa', group: 'protein', max: 200, min: null },
  canned: { label: 'Conserva o ahumado', group: 'protein', max: 120, min: null },
  egg: { label: 'Huevo', group: 'protein', max: 240, min: null },
  egg_white: { label: 'Claras', group: 'protein', max: 250, min: null },
  cold_cut: { label: 'Embutido', group: 'protein', max: 100, min: null },
  dairy: { label: 'Lácteo', group: 'protein', max: 250, min: null },
  fatty_cheese: { label: 'Queso graso', group: 'protein', max: 80, min: null },
  bone_in: { label: 'Con hueso', group: 'protein', max: 300, min: null },
  dry_carb: { label: 'Pasta, arroz o legumbre en seco', group: 'carb', max: null, min: 40 },
  tuber: { label: 'Patata, boniato o ñoquis', group: 'carb', max: null, min: 100 },
  bread: { label: 'Pan', group: 'carb', max: null, min: 30 },
}
export const MAIN_KIND_VALUES = Object.keys(MAIN_KINDS) as MainKind[]

// Valor del JSON de la importación (`tipo_principal`) → tipo.
export const MAIN_KIND_FROM_JSON = {
  magra: 'lean', grasa: 'fatty', conserva: 'canned', huevo: 'egg', claras: 'egg_white', embutido: 'cold_cut',
  lacteo: 'dairy', queso_graso: 'fatty_cheese', con_hueso: 'bone_in', seco: 'dry_carb', tuberculo: 'tuber', pan: 'bread',
} as const satisfies Record<string, MainKind>
export type MainKindJson = keyof typeof MAIN_KIND_FROM_JSON

// «Proteína magra · hasta 250 g» / «Pan · desde 30 g»: texto de la opción en la ficha.
export function mainKindOptionLabel(kind: MainKind): string

// Tipos en el orden de la ficha: primero los del grupo de la categoría (protein → proteína, carb → hidrato), luego el resto.
export function mainKindsFor(category: 'protein' | 'carb' | 'other'): MainKind[]
```

```ts
// src/lib/dishSolver.ts — nueva firma (el resto del fichero no cambia)
// max = el menor entre el del plato y el del alimento (su máximo o, si no, el de su tipo); sin ninguno, el de categoría.
// min = el menor entre el del plato y el mínimo del tipo; sin ninguno, el de categoría; nunca por encima de max.
export function portionRange(
  ingredient: Pick<DishIngredient, 'role' | 'minAmount' | 'maxAmount'>,
  food: Pick<Food, 'maxServingG' | 'mainKind'>,
): { min: number; max: number }
```

Tabla de tests (`dishSolver.test.ts`, `it.each`; proteína = `role 'main_protein'`, hidrato = `'main_carb'`):
| Plato (min–max) | Alimento (`maxServingG`, `mainKind`) | Papel | Esperado |
|---|---|---|---|
| null–null | null, null | proteína | 60–250 (categoría, como hoy) |
| null–null | null, null | hidrato | 30–150 (como hoy) |
| 100–300 | null, null | proteína | 100–300 (plato, como hoy) |
| 100–300 | null, `lean` | proteína | 100–250 (el menor) |
| 100–200 | null, `lean` | proteína | 100–200 (el plato afina a la baja) |
| null–null | null, `canned` | proteína | 60–120 |
| 100–300 | 180, `lean` | proteína | 100–180 (el máximo del alimento manda sobre su tipo) |
| 150–300 | null, `fatty_cheese` | proteína | 80–80 (min recortado al max) |
| 60–120 | null, `dry_carb` | hidrato | 40–120 |
| 30–150 | null, `dry_carb` | hidrato | 30–150 (el plato ya es menor) |
| null–null | null, `tuber` | hidrato | 100–150 |
| null–null | null, `bread` | hidrato | 30–150 |
| null–200 | null, `tuber` | hidrato | 100–200 |
| 60–90 | null, `lean` | hidrato | 60–90 (un tipo sin mínimo no cambia el mínimo) |

`mainKinds.test.ts`: `mainKindOptionLabel('lean')` = «Proteína magra · hasta 250 g», `('bread')` = «Pan · desde 30 g»; `mainKindsFor('carb')` empieza por `dry_carb, tuber, bread`; `mainKindsFor('other')` = los 12 en el orden de `MAIN_KINDS`; cada clave de `MAIN_KIND_FROM_JSON` da un valor de `MAIN_KIND_VALUES`.

### Task A3: `foods.ts` (Sonnet)
- `Food.mainKind: MainKind | null` (de `row.main_kind`), columna `main_kind` en el `select` de `fetchFoods`/`fetchFood` y en el resto de selects con lista explícita de columnas de `foods` que construyan un `Food` (buscar `max_serving_g` en `src/lib`).
- `FoodDraft.mainKind: MainKind | ''` (`emptyFoodDraft` → `''`; `draftFromFood` → `food.mainKind ?? ''`); el payload de `save_food` manda `main_kind: draft.mainKind` (vacío = sin tipo).
- Todos los fixtures de `Food` en los tests ganan `mainKind: null` (typecheck los señala).

### Task A4: Importación (Sonnet)
- `dietSchema.ts` (`newFood`): `tipo_principal: looseEnum([...claves de MAIN_KIND_FROM_JSON]).nullish()`. `looseEnum` (`z.preprocess(slug, z.enum(...))`) rechaza un valor desconocido: añadir `.catch(null)` para que un tipo inventado por Gemini no tumbe la importación (el alimento queda sin tipo).
- `dietImport.ts`: `mainKind: item.tipo_principal ? MAIN_KIND_FROM_JSON[item.tipo_principal] : ''` en el borrador del alimento nuevo, y `main_kind` en el payload de `import_diet` (junto a `max_serving_g`).
- `dietPrompt.ts`: una regla nueva tras la de `conservacion`: «`tipo_principal` de cada alimento nuevo que pueda ser proteína o hidrato principal: `magra` (pollo, pavo, pescado blanco, marisco, ternera y cerdo magros), `grasa` (salmón, sardina, picada, hamburguesa, kebab, entrecot, salchichas, secreto), `conserva` (latas, ahumados, boquerones), `huevo`, `claras`, `embutido`, `lacteo` (yogures, cottage, queso fresco), `queso_graso`, `con_hueso`; hidratos: `seco` (pasta, arroz, quinoa, legumbre en seco), `tuberculo` (patata, boniato, ñoquis), `pan`. Si no es principal, omítelo.» y el ejemplo de alimento nuevo con `tipo_principal`.
- `supabase/functions/_shared/dietJsonSchemas.ts`: propiedad `tipo_principal: en([...12 valores])` en el alimento nuevo (no requerida). `fakeAnswers.ts`: el alimento de proteína de la respuesta fija lleva `tipo_principal: 'magra'`.
- Tests: `dietSchema.test.ts` (acepta los 12, sin la clave → `undefined`), `dietImport.test.ts` (llega `main_kind` al payload), `dietPrompt.test.ts` (el texto nombra `tipo_principal`), `fakeAnswers.test.ts` (sigue validando con el esquema).

### Task A5: Ficha del alimento (Sonnet)
En `FoodMoreSettings.tsx`, sección «Raciones», **antes** del máximo: `SelectField` «Tipo de ración» con la opción vacía «Sin tipo» y `mainKindsFor(draft.category)` con `mainKindOptionLabel`, `hint` «Hasta dónde puede subir (o bajar) la ración que calcula la app.». Se ve en proteínas e hidratos (`category !== 'other'`, o siempre que el alimento ya tenga tipo). El «Máximo por ración (g)» sigue solo en proteínas, con el `hint` nuevo «Solo si este alimento es distinto de su tipo. Manda sobre el tipo.». Test en `FoodFormPage.test.tsx`: elegir «Proteína magra · hasta 250 g» manda `main_kind: 'lean'` a `save_food`; en un hidrato no sale el máximo pero sí el tipo.

### Task A6: Revisión de la importación (Sonnet, comprobar)
Si la revisión de alimentos nuevos usa `FoodMoreSettings`/`FoodFields`, el campo sale solo; si no, no se añade nada (el tipo se cambia luego en la ficha). Comprobarlo en la preview con `GEMINI_FAKE=1`.

### Task A7: Seed (Sonnet)
En `supabase/seed.sql`, tras `load_starter_catalog`: `update public.foods set main_kind = … where household_id = hid and name = …` para las proteínas e hidratos principales del seed (pechuga → `lean`, huevo → `egg`, arroz/pasta/lentejas → `dry_carb`, patata → `tuber`, pan → `bread`; ver los nombres reales en `20261101130100_starter_catalog.sql`). **No** tocar `load_starter_catalog` (es una RPC de producción; ver duda 1).

### Task A8: Revisión de lo de Codex e integración (Sonnet)
`git diff` de A2; `npm test`; en `dayPortions.test.ts`, un caso: pechuga `lean` en un plato con rango 100–300 queda en 250 como máximo.

### Validación de la parte A
`npm run typecheck && npm run lint && npm test && npm run test:coverage && npm run build`; `npm run db:reset && npm run db:test`; `npx playwright test e2e/diets-upload.spec.ts e2e/catalog.spec.ts`. Preview: ficha de la pechuga a 390 px en claro y oscuro; `/impeccable critique` de la sección «Raciones».

### Despliegue de la parte A (principal)
1. `apply_migration` con el nombre **`food_main_kind`**; `list_migrations`.
2. `npx supabase functions deploy diet-import-chunk` (lee `_shared/dietJsonSchemas.ts`).
3. Fusionar la PR (el cliente pide `main_kind`).
4. Según la duda 1: tipo de los alimentos ya guardados (script de la principal).

---

# PARTE B — Mínimo, dosis variable y media semanal (migración `protein_min`)
**PR**: `feat(profile): protein minimum, variable shake dose and 7-day average (phase 36, part B)`

## Files to Change (Parte B)
| File | Action | Why |
|---|---|---|
| `supabase/migrations/20261213150000_protein_min.sql` | CREATE | Columna, `check`, `grant update` |
| `supabase/tests/protein_min.test.sql` | CREATE | pgTAP |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/profiles.ts` (+test) | UPDATE | `Profile.proteinMinGPerKg`, columnas, validación, guardado |
| `src/lib/targets.ts` (+test) | UPDATE | `TargetInput.proteinMinGPerKg`, `DailyTarget.proteinMinG` |
| `src/lib/shakeDose.ts` (+test) | CREATE | Dosis base y en medios cacitos (Codex) |
| `src/lib/dayPortions.ts` (+test) | UPDATE | Dosis 1 → 1½ → 2 (Codex) |
| `src/lib/proteinWeek.ts` (+test) | CREATE | Media de 7 días y batidos (Codex) |
| `src/lib/proteinWeekData.ts` (+test) | CREATE | `fetchShakeDays` (salidas del batido) |
| `src/pages/profile/ProfileForm.tsx`, `src/pages/ProfilePage.tsx` (+tests) | UPDATE | Campo del mínimo y tarjeta de la media |
| `src/pages/profile/ProteinWeekCard.tsx` (+test) | CREATE | Tarjeta «Proteína · últimos 7 días» |
| `src/pages/today/EatenBar.tsx`, `MacroBars.tsx`, `DaySummary.tsx` (+tests) | UPDATE | Marca y leyenda del mínimo (lee `proteinMin`) |
| `src/pages/TodayPage.tsx` | UPDATE | Pasa `proteinMin` a `DaySummary` |
| `src/pages/today/MealCard.tsx` | UPDATE | `Quantity` con fracción («1½ cacitos») |
| `src/pages/profile/MealSettingsFields.tsx` | UPDATE | Texto del batido («hasta 2 cacitos») |
| `.claude/rules/consumo-y-plan.md` | UPDATE | Viñeta (en el cierre) |

### Task B1: Migración `supabase/migrations/20261213150000_protein_min.sql` (Sonnet)
```sql
-- Fase 36 (parte B): proteína mínima por persona, en g/kg (PRD 36A). Por debajo de ella la app propone el batido
-- (parte C); entre el mínimo y el objetivo no se propone nada. Siempre por debajo (o igual) del objetivo.
alter table public.person_profiles add column protein_min_g_per_kg numeric(3,1);
-- Las filas existentes: 1,6 o, si su objetivo es menor, el objetivo.
update public.person_profiles set protein_min_g_per_kg = least(1.6, protein_g_per_kg);
alter table public.person_profiles
  alter column protein_min_g_per_kg set not null,
  alter column protein_min_g_per_kg set default 1.6,
  add constraint person_profiles_protein_min_range check (protein_min_g_per_kg between 0.8 and 3.5),
  add constraint person_profiles_protein_min_below check (protein_min_g_per_kg <= protein_g_per_kg);
-- authenticated solo actualiza columnas concretas (20261101120000_profiles.sql:103): hay que darle esta.
grant update (protein_min_g_per_kg) on public.person_profiles to authenticated;
```
`supabase/tests/protein_min.test.sql`, `plan(6)`: valor por defecto 1,6 al crear un perfil sin la columna; perfil con `protein_g_per_kg = 1.4` antes de la migración no aplica (cubierto por el `update`: probar `least` con un `insert` explícito de 1,4/1,4); `update` a 0,7 → `23514`; `update` a 2,2 con objetivo 2,0 → `23514`; la propia persona puede actualizarlo (`lives_ok`); un miembro de otra casa no cambia nada (0 filas). `npm run db:reset && npm run db:test && npm run db:types`.

### Task B2: Dosis variable del comodín (Codex)
Nuevo `src/lib/shakeDose.ts` (lo usa el motor aquí y la parte C para «Añadir batido»), y `src/lib/dayPortions.ts` lo usa sin cambiar `PersonInput`, `DayPortions` ni `ShakePortion`:
```ts
// src/lib/shakeDose.ts
import type { Food } from '@/lib/foods'
import type { Profile } from '@/lib/profiles'

// Dosis que se prueban, en veces la del perfil: 1, 1½ y 2 cacitos (PRD 36F; máximo fijo, sin ajuste en el perfil).
export const SHAKE_DOSE_FACTORS = [1, 1.5, 2] as const
export type ShakeDose = { foodId: string; grams: number; units: number | null; unitName: string | null; protein: number }

// La dosis del perfil tal cual, salvo que la whey tenga cacito (unidad de ración): entonces, cacitos enteros
// (la regla que hoy está en `shakeFor`, movida aquí). null sin batido activado o sin su alimento.
export function baseShakeDose(profile: Profile, food: Food | undefined): ShakeDose | null

// `factor` veces la base: gramos × factor y, si va en cacitos, cacitos × factor (1,5 = 1½).
export function scaleShakeDose(base: ShakeDose, factor: number, food: Food): ShakeDose

// La menor de SHAKE_DOSE_FACTORS cuya proteína cubre `neededG`; si ninguna, la de 2. neededG ≤ 0 → la base.
export function shakeDoseFor(profile: Profile, food: Food | undefined, neededG: number): ShakeDose | null
```
`computeDayPortions`: si `needsShake` y hay candidato (`shakeFor`, que ahora usa `baseShakeDose`), recorre `SHAKE_DOSE_FACTORS`; para cada uno `planDay(composed, dayTarget, shake.macros, lunchShare)`, redondea (`roundMeal`) y calcula `finalShortfall`; se queda con la **primera** cuya `shortfall.protein < SHAKE_TRIGGER_G` y, si ninguna, con la de 2. El resto del cálculo (`shortfallReason`, `shakeSkipped`, `planned`) usa el plan elegido.

`shakeDose.test.ts`: whey 75 g de proteína/100 g con cacito de 30 g y dosis 30 → base 30 g/1 cacito/22,5 g; `shakeDoseFor` con 10 g → 1 cacito; con 30 g → 1,5 (33,75 g); con 40 g → 2 (45 g); con 60 g → 2; con 0 → 1; sin cacito y dosis 25 → 25 / 37,5 / 50 g con `units` null; batido desactivado o sin alimento → null.

Tabla de tests (`dayPortions.test.ts`; fixture: una comida escalable con la principal de proteína en su tope para que el déficit sea fijo; whey 80 g de proteína/100 g con unidad «cacito» de 30 g y dosis 30 g, salvo donde se diga):
| Caso | Esperado |
|---|---|
| Déficit sin batido de 15 g | batido 30 g, 1 cacito; sin déficit |
| Déficit de 30 g | 45 g, 1,5 cacitos; sin déficit (≥ 5 g) |
| Déficit de 45 g | 60 g, 2 cacitos; déficit < 5 g |
| Déficit de 70 g | 60 g, 2 cacitos; `shortfall.protein` ≈ 22 g, `shortfallReason.protein` = `at_max` o `capped` |
| Déficit de 4 g | sin batido (como hoy) |
| Batido desactivado | sin batido, mismo resultado que hoy |
| Whey sin cacito, dosis 25 g, déficit de 25 g | 37,5 g, `units` null |
| Comida del batido libre | `shakeSkipped` como hoy, sin batido |
| `planned.protein` | incluye la dosis elegida (no la base) |

### Task B3: `src/lib/proteinWeek.ts` (Codex)
```ts
import type { MealConfirmation } from '@/lib/mealLogs'

export const PROTEIN_WEEK_DAYS = 7
export type ProteinWeek = { days: number; averageG: number | null; shakes: number }

// Los 7 días anteriores a `today` (ayer y 6 más). Un día cuenta si la persona tiene algún registro con macros
// (ver duda 4); la media es la proteína de esos días / días. Batidos: días de la ventana en `shakeDays` (salidas del
// alimento del batido para esa persona) o con, en el `detail` de algún registro suyo, una línea `shake:…` con gramos
// > 0 o un añadido de `shakeFoodId` con gramos > 0. Cada día cuenta como mucho 1 batido.
export function proteinWeek(input: {
  confirmations: MealConfirmation[]
  shakeDays: string[]
  userId: string
  shakeFoodId: string | null
  today: string
}): ProteinWeek
```
Tabla: sin registros → `{ days: 0, averageG: null, shakes: 0 }`; 7 días con 130 g → media 130, días 7; 5 días (dos sin registro) → días 5, media de esos 5; registros de hoy o de hace 8 días → no cuentan; registro con macros `null` (sin objetivo) → ese día no cuenta si no tiene otro; un día con `shakeDays` y además línea `shake:` → 1 batido; añadido de la whey con 0 g → no cuenta; otra persona → no cuenta. Comprobar la forma real de las claves de `detail.lines` en `mealConsumption.ts:110` (`${role}:${id}:${owner}`) antes de escribir el test.

### Task B4: Perfil y objetivo (Sonnet)
- `profiles.ts`: `Profile.proteinMinGPerKg`, columna `protein_min_g_per_kg` en `PROFILE_COLUMNS`, `toProfile`, el guardado (insert y update) y la validación: rango `PROTEIN_MIN_G_PER_KG` = `PROTEIN_G_PER_KG` y «La proteína mínima no puede pasar de la proteína objetivo.» si es mayor. `DEFAULT_PROTEIN_MIN_G_PER_KG = 1.6`.
- `targets.ts`: `TargetInput.proteinMinGPerKg`, `DailyTarget.proteinMinG = Math.round(proteinMinGPerKg × weightKg)` (el mismo `weightKg` que el objetivo); `targetFor` lo pasa del perfil. Test: 80 kg, 2,0 y 1,6 → 156 y 125.
- `ProfileForm.tsx`: campo «Proteína mínima (g/kg)» bajo «Proteína (g/kg)», `inputMode="decimal"`, `hint` «Por debajo de esto, la app te propone el batido. 1,6 por defecto.»; en `TargetBreakdown`, bajo la cifra de proteína, Label «mín. 125 g».

### Task B5: Media de 7 días en el perfil (Sonnet)
- `proteinWeekData.ts`: `fetchShakeDays(householdId, userId, foodId, from, to): Promise<Result<string[]>>` = fechas (`plan_date`) de salidas `consume` de envases de ese alimento con `for_user = userId` (embed `stock_items!inner(food_id)` con la pista de la FK; comprobar el nombre en `database.ts`). Error → `failure` y la tarjeta sale sin el número de batidos.
- `ProteinWeekCard`: en `ProfilePage`, tras el objetivo, para la persona elegida con objetivo `ready`. Carga `fetchMealConfirmations(hid, hoy − 7, hoy − 1)` y `fetchShakeDays`. Cifra protagonista «131 g» (Quantity, «de media»), debajo una fila tabular «objetivo 140 · mínimo 125 · 2 batidos» y, si `days < 7`, «en 5 de 7 días». Sin días: «Aún no hay días registrados en la última semana.» Estado de carga con `aria-busy`; fallo con texto `role="alert"` y botón «Reintentar».
- Si la 38 ya existe al implementar esto, la tarjeta enlaza a «Cómo voy» (PRD 38).

### Task B6: Marca del mínimo en «Hoy» (Sonnet)
`TodayPage` pasa `proteinMin` (`userId → status.target.proteinMinG`, solo `ready`). `MacroBars` lo pasa a la barra de proteína; `EatenBar` gana `min?: number` (marca hueca, distinta de la del plan y del objetivo: p. ej. `MARK` con `bg-background ring-1 ring-foreground`; decidir con `/impeccable critique`). La escala ya cubre el mínimo (siempre ≤ objetivo). Leyenda: «La marca es lo que da el plan; la hueca, tu mínimo (125 g).» solo en la proteína. Test en `DaySummary.test.tsx`: con `proteinMin` se ve la leyenda con 125 g; sin él, como hoy.

### Task B7: Textos del batido (Sonnet)
- `MealCard.tsx` `Quantity`: si `units` no es entero, `formatQuarter(units)` («1½ cacitos»; plural con `pluralizeUnit` sobre el número redondeado hacia arriba).
- `MealSettingsFields.tsx`: «Si falta proteína, se añade 1 batido al día (de 1 a 2 cacitos) y bajan los gramos de las comidas.»; `ProfileForm` resumen «batido en la merienda (30 g, hasta 60 g)».

### Task B8: Revisión de lo de Codex e integración (Sonnet)
`git diff` de B2/B3, `npm test`; repasar que `DayWarnings` («ya cuenta el batido») sigue siendo cierto con la dosis variable.

### Validación de la parte B
`npm run typecheck && npm run lint && npm test && npm run test:coverage && npm run build`; `npm run db:reset && npm run db:test`; `npx playwright test e2e/profiles.spec.ts e2e/today.spec.ts`. Preview: perfil y «Hoy» desplegado a 390 px en claro y oscuro; `/impeccable critique` del perfil.

### Despliegue de la parte B (principal)
1. `apply_migration` con el nombre **`protein_min`**; `list_migrations`.
2. Sin Edge Functions.
3. Fusionar la PR (el cliente pide `protein_min_g_per_kg`).

---

# PARTE C — Aviso del mismo día, «Añadir batido» y sugerencias (migración `meal_additions`)
**PR**: `feat(today): same-day protein warning, one-tap shake and protein suggestions (phase 36, part C)`

## Files to Change (Parte C)
| File | Action | Why |
|---|---|---|
| `supabase/migrations/20261213160000_meal_additions.sql` | CREATE | Enum, tabla, índices, RLS |
| `supabase/tests/meal_additions.test.sql` | CREATE | pgTAP |
| `src/types/database.ts` | UPDATE | `npm run db:types` |
| `src/lib/mealAdditions.ts` (+test) | CREATE | Tipo, `fetchMealAdditions`, `addMealAddition`, `removeMealAddition` |
| `src/lib/mealAdditionsView.ts` (+test) | CREATE | `additionsOf`, `portionWithAdditions`, `plannedWithAdditions`, `hasShakeOn` (puros) |
| `src/lib/proteinForecast.ts` (+test) | CREATE | Previsión del día y aviso B (Codex) |
| `src/lib/proteinSuggestions.ts` (+test) | CREATE | Sugerencias de G (Codex) |
| `src/lib/today.ts` (+test) | UPDATE | `DayData.additions?` |
| `src/lib/dayView.ts` (+test) | UPDATE | `DayPerson.additions` |
| `src/lib/mealRangeLoad.ts` (+test) | UPDATE | Carga lo añadido del rango («Resolver las comidas pendientes») |
| `src/lib/mealIntake.ts` (+test) | UPDATE | `plannedMealMacros` con lo añadido |
| `src/lib/mealConsumption.ts` (+test) | UPDATE | `LineRole` `'added'`; lo añadido en `addGroup` |
| `src/lib/dayWarnings.ts` (+test) | UPDATE | `kind 'protein_low'`, `proteinLowWarnings`, fragmento |
| `src/pages/today/ConfirmMealForm.tsx` (+test) | UPDATE | Líneas `added` editables; macros sobre `portionWithAdditions`; «Batido» fijo en «+ Añadir» |
| `src/pages/today/SwapFoodSheet.tsx` | UPDATE | Opción fija «Batido (1 cacito)» |
| `src/pages/today/MealCard.tsx` (+test) | UPDATE | Filas de lo añadido con «⋯ › Quitar», «Añadir batido», aviso B |
| `src/pages/today/ProteinLowCard.tsx` (+test) | CREATE | Aviso B dentro de la comida |
| `src/pages/today/ProteinSuggestions.tsx` (+test) | CREATE | Botones «+ 1 huevo en el desayuno» |
| `src/pages/today/DaySummary.tsx` (+test) | UPDATE | Plan con lo añadido; sugerencias bajo «El plan no llega» |
| `src/pages/today/DayWarnings.tsx`, `PendingSummary.tsx` (+tests) | UPDATE | Bloque y fragmento de `protein_low` |
| `src/pages/TodayPage.tsx`, `src/pages/PendingPage.tsx` | UPDATE | Avisos, aviso flotante de «Deshacer» |
| `supabase/seed.sql` | UPDATE | Nada obligatorio (ver C11) |
| `e2e/today.spec.ts` | UPDATE | Aviso B y «Añadir batido» |
| `.claude/rules/consumo-y-plan.md` | UPDATE | Viñeta (en el cierre) |

### Task C1: Migración `supabase/migrations/20261213160000_meal_additions.sql` (Sonnet)
```sql
-- Fase 36 (parte C): lo que se añade a una comida aún sin confirmar, por persona y día (PRD 36 B, C y G): el batido
-- (propuesto por el aviso o añadido a mano) y los alimentos de proteína sugeridos. Es plan de esa persona: la app lo
-- suma a sus macros y lo saca del stock al confirmar como cualquier línea con dueño; no entra en el motor de
-- cantidades. Dato compartido de la casa (cualquier miembro, como la confirmación). Sin FK directa a households
-- (como plan_person_choices y meal_logs: evita PGRST201); la casa llega por las compuestas.
create type public.meal_addition_kind as enum ('shake', 'protein');

create table public.meal_additions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  plan_date date not null,
  meal public.meal_type not null,
  user_id uuid not null,
  food_id uuid not null,
  grams numeric(6,1) not null constraint meal_additions_grams_range check (grams > 0 and grams <= 2000),
  kind public.meal_addition_kind not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint meal_additions_member_fkey foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade,
  -- Borrar el alimento quita lo añadido (es plan de un día, no historial).
  constraint meal_additions_food_fkey foreign key (household_id, food_id)
    references public.foods (household_id, id) on delete cascade
);
create index meal_additions_day_idx on public.meal_additions (household_id, plan_date);
create index meal_additions_member_idx on public.meal_additions (household_id, user_id);
create index meal_additions_food_idx on public.meal_additions (household_id, food_id);
-- Máximo 1 batido por persona y día (PRD 36B; el del comodín lo cuida el cliente).
create unique index meal_additions_one_shake on public.meal_additions (household_id, plan_date, user_id)
  where kind = 'shake';
-- Un alimento una sola vez por comida y persona: volver a añadirlo cambia los gramos.
create unique index meal_additions_one_food on public.meal_additions (household_id, plan_date, meal, user_id, food_id);

alter table public.meal_additions enable row level security;
create policy "Miembros ven lo añadido a las comidas" on public.meal_additions
  for select to authenticated using ((select private.is_household_member(household_id)));
create policy "Miembros añaden a las comidas" on public.meal_additions
  for insert to authenticated with check ((select private.is_household_member(household_id)));
create policy "Miembros cambian lo añadido" on public.meal_additions
  for update to authenticated using ((select private.is_household_member(household_id)))
  with check ((select private.is_household_member(household_id)));
create policy "Miembros quitan lo añadido" on public.meal_additions
  for delete to authenticated using ((select private.is_household_member(household_id)));
revoke all on public.meal_additions from anon, authenticated;
grant select, insert, delete on public.meal_additions to authenticated;
grant update (grams) on public.meal_additions to authenticated;
```
`supabase/tests/meal_additions.test.sql`, `plan(10)`: un miembro añade un batido para sí y otro para su pareja otro día (`lives_ok`); un segundo batido de la misma persona y día → `23505`; el mismo alimento dos veces en la misma comida → `23505`; `grams = 0` → `23514`; `user_id` de otra casa → `23503`; `food_id` de otra casa → `23503`; un intruso no ve nada (`is_empty`) ni inserta (`42501`); el miembro cambia `grams` y no puede cambiar `food_id` (`42501`, sin permiso de columna); borrar el alimento borra lo añadido. `npm run db:reset && npm run db:test && npm run db:types`.

### Task C2: `src/lib/proteinForecast.ts` (Codex)
```ts
import type { DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { MealConfirmation } from '@/lib/mealLogs'
import type { ShakeDose } from '@/lib/shakeDose'

export type ProteinForecast = { eatenG: number; pendingG: number; forecastG: number; pending: MealType[] }
export type ProteinLow = {
  userId: string
  forecastG: number
  minG: number
  meal: MealType // comida donde se propone el batido
  dose: ShakeDose
  missingAfterShakeG: number // lo que falta aun con esa dosis (≥ 0)
}

// Lo comido (`eatenOn`) más lo planificado de las comidas sin registro de esa persona (`plannedMealMacros`, que ya
// incluye lo añadido). Las libres ya contadas por `freeMealIntake` (pasada su hora) no se suman dos veces.
// null si la persona no tiene objetivo, si aún no tiene ningún registro ese día o si no le queda ninguna comida.
export function proteinForecast(view: DayView, confirmations: MealConfirmation[], date: string, now: Date, userId: string): ProteinForecast | null

// Aviso B: solo con el batido activado, sin batido ese día (`hasShakeOn`: comodín, añadido o ya confirmado) y con la
// previsión redondeada por debajo de `target.proteinMinG`. La comida es la del perfil si sigue pendiente (sin registro,
// no libre, no fuera) o la siguiente pendiente en `MEAL_ORDER`; si no queda ninguna desde la del perfil, null.
// Dosis = `shakeDoseFor(profile, food, minG − forecastG)`.
export function proteinLow(view: DayView, confirmations: MealConfirmation[], date: string, now: Date, userId: string): ProteinLow | null
```
Tabla (fixture con `planTestKit`/`dayPortions.test.ts`; usuario 1 80 kg, mínimo 125 g, batido en la merienda, whey 30 g = 22,5 g):
| Caso | Esperado |
|---|---|
| Ningún registro hoy | `proteinForecast` null, `proteinLow` null |
| Desayuno saltado, resto pendiente, previsión 110 | `proteinLow` en `snack`, dosis 1 cacito (15 g → 1), `missingAfterShakeG` 0 |
| Previsión 95 | dosis 1½ (30 g de falta) |
| Previsión 70 | dosis 2, `missingAfterShakeG` ≈ 10 |
| Previsión 126 | null (llega al mínimo) |
| Merienda ya confirmada, cena pendiente | comida `dinner` |
| Solo queda pendiente el desayuno (lo de después confirmado) | null |
| Batido desactivado | null |
| Ya hay un batido añadido hoy o el comodín (`portions.shake`) | null |
| Comida libre pasada su hora sin registro | cuenta una vez (no en `pending`) |
| Lo añadido a la cena (40 g de pavo) | sube `pendingG` |

### Task C3: `src/lib/proteinSuggestions.ts` (Codex)
```ts
import type { DayPerson, DayView } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { MealConfirmation } from '@/lib/mealLogs'

export const SUGGESTION_MIN_PROTEIN_100G = 15
export const SUGGESTION_MAX = 2
export const SUGGESTION_GRAMS = { min: 20, max: 50, step: 10 } as const
export const SUGGESTION_MAX_UNITS = 2

export type ProteinSuggestion = {
  meal: MealType
  foodId: string
  foodName: string
  grams: number
  units: number | null // con unidad de ración (huevo, loncha, lata): unidades enteras
  unitName: string | null
  proteinG: number
}
export type SuggestionResult =
  | { kind: 'ok'; suggestions: ProteinSuggestion[] }
  | { kind: 'no_meal' } // no queda ninguna comida fija pendiente
  | { kind: 'no_food' } // no hay en casa nada adecuado

// Para cubrir `missingG` de proteína en las comidas fijas pendientes de `person` (desayuno, media mañana o merienda;
// sin principales escalables en `person.portions.meals[meal]`, no libre, no fuera, sin registro): alimentos con
// ≥ 15 g/100 g, que no sean básicos, de la casa ni el del batido, con stock (`view.stock`) o «hay» (`view.presence`),
// o ya en esa comida (`fixedLines`). Orden: los que ya están en una comida (y van a esa), luego por proteína por 100 g
// y nombre. Comida de los demás: la fija pendiente con menos proteína planificada. Cantidad: con unidad de ración,
// las unidades que cubren lo que falta (1 a 2); sin ella, gramos redondeados hacia arriba a 10 entre 20 y 50.
// Hasta cubrir lo que falta o `SUGGESTION_MAX`, cada una de un alimento distinto.
export function proteinSuggestions(view: DayView, person: DayPerson, confirmations: MealConfirmation[], missingG: number): SuggestionResult
```
Tabla:
| Caso | Esperado |
|---|---|
| Faltan 6 g, solo huevos en casa (unidad 60 g, 12,6 g/100 g) | `no_food` (< 15 g/100 g; cambia según la duda 2) |
| Faltan 8 g, pavo en lonchas (loncha 10 g, 20 g/100 g) con stock, desayuno pendiente | `+ 2 lonchas` en el desayuno (no pasa de 2 unidades) |
| Faltan 8 g, pechuga de pavo sin unidad (22 g/100 g) con stock | 40 g (36,4 → 40) |
| Faltan 30 g, pavo y atún con stock | 2 sugerencias, cada una ≤ 50 g |
| El queso cottage ya está en la merienda | va a la merienda, antes que los demás |
| Sin stock ni «hay» de ninguno | `no_food` |
| Desayuno, media mañana y merienda ya confirmadas | `no_meal` |
| La whey (alimento del batido) con stock | nunca sale |
| Aceite (básico) o un producto de la casa | nunca salen |
| `missingG` ≤ 0 | `ok` con lista vacía |

### Task C4: Datos de lo añadido (Sonnet)
- `src/lib/mealAdditions.ts`: `type MealAddition = { id, date, meal, userId, foodId, grams, kind: 'shake' | 'protein' }`; `fetchMealAdditions(householdId, from, to)` (columnas explícitas); `addMealAddition(householdId, input)` (insert; si choca `meal_additions_one_food`, suma los gramos con un `update`; si choca `meal_additions_one_shake` → `failure('Ya hay un batido ese día.')`); `removeMealAddition(householdId, id)`. Las dos de escritura llaman a `markPlanChanged()` (se resube la confirmación automática). Tests con el `vi.mock` de `@/lib/supabase` y `@/lib/scheduleSignal` como `diets.test.ts`.
- `src/lib/mealAdditionsView.ts` (puro): `additionsOf(person, meal)`; `portionWithAdditions(portion, additions, catalog)` (macros + los de lo añadido; `undefined` si no hay porción); `plannedWithAdditions(person, catalog, confirmations)` (`portions.planned` + lo añadido de las comidas sin registro); `hasShakeOn(person, confirmations)` (comodín de hoy, batido añadido o registro de hoy con línea `shake:` o añadido de la whey). Tests de cada una.

### Task C5: Vista del día (Sonnet)
- `today.ts`: `DayData.additions?: MealAddition[]` (opcional, para no tocar `shoppingWeek.ts`); `fetchDayData` lo carga para el día (si falla, `[]`, como el stock).
- `dayView.ts`: `DayPerson.additions` (las de su `userId` y la fecha; `[]` sin datos). `eatingAtHome` las conserva.
- `mealRangeLoad.ts`: carga `fetchMealAdditions` del rango para que «Resolver las comidas pendientes» confirme también lo añadido.
- `mealDefaultsSync.ts` ya usa `fetchDayData`: comprobar con un test de `mealDefaults.test.ts` que lo añadido sale en las líneas y en los macros de lo que se apunta solo.

### Task C6: Plan, propuesta y confirmación (Sonnet)
- `mealIntake.ts` `plannedMealMacros`: suma lo añadido de esa comida (`portionWithAdditions`); en una comida fuera según el plan (sin porción) no hay añadido.
- `mealConsumption.ts`: `LineRole` gana `'added'`; en `addGroup`, por cada persona, `totals.add(kind === 'shake' ? 'shake' : 'added', foodId, userId, grams, [userId])` para lo añadido de `entry.meal`. Si `mealAllocation.ts` tiene algo por rol, mismo cambio (regla de la fase 9: si cambias uno, cambia el otro).
- `ConfirmMealForm.tsx`: las líneas `added` se tratan como `shake` (con dueño, editables y con «⋯ › Quitar»: líneas 395 y 491–501); los macros de cada persona parten de `portionWithAdditions(...)`, así que quitar lo añadido lo resta. En «+ Añadir» (`SwapFoodSheet`), para quien tiene el batido activado y `!hasShakeOn`, una opción fija arriba «Batido (1 cacito)» (dosis `shakeDoseFor(..., 0)`) que entra como añadido de 32G (`detail.added`).
- Tests: `mealConsumption.test.ts` (batido añadido → línea `shake:` con dueño; pavo → `added:`), `ConfirmMealForm.test.tsx` (lo añadido sale en «Sale del stock», quitarlo baja «≈ N kcal», confirmar lo manda en `lines`), `mealIntake.test.ts`.

### Task C7: «Hoy»: filas, «Añadir batido» y aviso B (Sonnet)
- `MealCard` `PersonPanel`: lo añadido sale bajo las cantidades (el batido con `ShakeRow`, el resto «+ Pavo · 40 g» con `Quantity`), cada fila con «⋯» (`RowMenu`, `aria-label` «Opciones de Batido») → «Quitar» (`removeMealAddition`). Solo si esa persona aún no tiene registro de la comida.
- Bajo las filas, «Añadir batido» (botón de texto `primary` con `Plus`, ≥ 44 px) si: batido activado, alimento del batido en el catálogo, `!hasShakeOn`, comida pendiente para esa persona, no libre ni fuera. Añade con `shakeDoseFor(profile, food, falta hasta el mínimo)` (1 cacito si ya llega).
- `ProteinLowCard` (arriba de los paneles de la comida de `proteinLow`): bloque de aviso (`rounded-card bg-warning-soft text-warning-foreground p-3`, icono `GlassWater` de 20 px, `role="status"`): «**Usuario 1, hoy vas a quedarte en ~110 g de proteína** (mínimo 125).», botón `variant="outline"` «Añadir batido · 1½ cacitos» y, si `missingAfterShakeG ≥ SHORTFALL_SHOW_G`, «Aun así faltan ~10 g:» + `ProteinSuggestions`. En «Casa», una tarjeta por persona afectada; en «Mi día», solo la propia.
- Tras añadir o quitar: `onChanged()` y `FloatingNotice` de `TodayPage` «Batido añadido a la merienda del usuario 1.» / «Pavo añadido al desayuno del usuario 1.» con «Deshacer» (borra lo añadido). Un fallo se queda en el aviso (no se cierra solo).
- `ProteinSuggestions`: un botón `variant="outline"` (`min-h-11`, texto que baja de línea, nunca cortado) por sugerencia: «+ 1 huevo en el desayuno», «+ 40 g de pavo en la merienda» (unidad con `pluralizeUnit`); `no_food` → «No hay en casa nada rico en proteína para añadir.»; `no_meal` → nada. Un toque = `addMealAddition(kind 'protein')`.

### Task C8: Sugerencias bajo «El plan no llega» (Sonnet)
`DaySummary`: el plan de la barra y de `planShortMacros` pasa a `plannedWithAdditions` (lo añadido cuenta como plan). Si la proteína queda corta y la fecha es hoy o futura, bajo la tarjeta desplegada de esa persona y **fuera** del botón `TargetRow`: «Puedes añadir:» + `ProteinSuggestions` con `missingG = target.protein − plan`. Test: con huevos en casa y el desayuno pendiente salen los botones; tras añadir, la línea «El plan da…» desaparece si ya llega.

### Task C9: Avisos (Sonnet)
- `dayWarnings.ts`: `DayWarning` gana `{ kind: 'protein_low'; meal: MealType; forecastG: number; minG: number }`; `proteinLowWarnings(view, confirmations, date, now): DayWarning[]` (una por persona con `proteinLow`); `warningsFragment`: prioridad `shortfall` > `protein_low` («proteína baja al usuario 1 y usuario 2») > `shake`. La rama `shortfall` no cambia (la 41 la recortará a proteína).
- `TodayPage` (solo hoy) y `PendingPage`: `[...dayWarnings(people), ...proteinLowWarnings(...)]`.
- `DayWarnings.tsx`: bloque «**Usuario 1:** hoy vas a quedarte en ~110 g de proteína (mínimo 125).» con enlace «Ver la merienda» a «Hoy» con `comida=snack` (la tarjeta lleva el botón).
- Tests: `dayWarnings.test.ts`, `DayWarnings.test.tsx`, `PendingSummary.test.tsx` (fragmento y prioridad).

### Task C10: Revisión de lo de Codex e integración (Sonnet)
`git diff` de C2/C3, `npm test`. Repasar que `hasShakeOn` y `proteinLow` usan la misma idea de «batido de hoy».

### Task C11: E2E (Sonnet)
`e2e/today.spec.ts`: en el propio test, activar el batido del usuario 1 desde el perfil (no en el seed: cambiaría los demás E2E por el comodín); marcar el desayuno «Se la saltó»; en la merienda sale «hoy vas a quedarte en…»; «Añadir batido» → fila «+ Batido» y aviso «Batido añadido…»; «Deshacer» la quita. Localizar las tarjetas por texto (regla de «Comida confirmada»).

### Validación de la parte C
`npm run typecheck && npm run lint && npm test && npm run test:coverage && npm run build`; `npm run db:reset && npm run db:test`; `npx playwright test e2e/today.spec.ts e2e/pending.spec.ts e2e/consumption.spec.ts`. Preview: «Hoy» con el aviso B y las sugerencias, y la confirmación de una comida con batido añadido, a 390 px en claro y oscuro; `/impeccable critique` de «Hoy».

### Despliegue de la parte C (principal)
1. `apply_migration` con el nombre **`meal_additions`**; `list_migrations`.
2. Sin Edge Functions (la confirmación automática del servidor no cambia: lo añadido llega en las líneas de `meal_defaults`).
3. Fusionar la PR.

---

# PARTE D — El batido en la compra (sin migración; tras la 33 B)
**PR**: `feat(shopping): stop asking for whey by the plan (phase 36, part D)`

Hoy `computeNeeds` (`shoppingNeeds.ts:142-143`) suma a la lista los gramos del batido del comodín con la nota `'shake'` («Para el batido»). PRD 36 E: el whey deja de pedirse según el plan y pasa a básico de despensa, «se pide cuando queda poco». **No implementar hasta resolver la duda 3.** Opción por defecto que propone este plan (la más pequeña):

### Task D1 (si se elige «cuando se acaba»)
- `shoppingNeeds.ts`: el batido ya no suma gramos: `acc.markToTaste(shake.foodId, date)` (como los básicos sin cantidad); la nota `'shake'` desaparece de `NeedNote` y de `NOTE_TEXT` en `ShoppingRow.tsx`. `buildShoppingList` ya pide lo «a gusto» solo con stock 0 (`shoppingList.ts:121`): sin tocar `shoppingList.ts`.
- Tests: `shoppingNeeds.test.ts` (el batido marca «a gusto», 0 g, sin nota `shake`), `shoppingList.test.ts` (whey con stock → no sale; sin stock → fila sin cantidad).
- Con «cuando queda poco» (umbral), en cambio, hay que tocar `rowFor` en `shoppingList.ts` (compartido con la 33 B) y fijar el umbral.

### Validación y despliegue de la parte D
`npm run typecheck && npm run lint && npm test && npm run build`; `npx playwright test e2e/shopping.spec.ts`. Despliegue: solo fusionar.

---

## NOT Building
- Batido por entreno o compensación al día siguiente (PRD).
- Ajuste del máximo de cacitos en el perfil (lo fija la app).
- Rellenar en este plan el tipo de los alimentos ya guardados (duda 1; si se decide, script de la principal o «Completar» de la fase 17).
- Que lo añadido a una comida recalcule el resto del día (bajar hidratos de las comidas pendientes para cuadrar sus kcal; duda 5).
- La pantalla «Cómo voy» (38): aquí solo la tarjeta de 7 días; su cálculo (`proteinWeek.ts`) queda listo para reutilizarse.
- Avisos de hidratos (los quita la 41).
- Notificación push del aviso B (solo dentro de la app).

## Testing Strategy (resumen; el detalle está en cada tarea)
### Edge Cases Checklist
- [ ] Alimento sin tipo ni máximo: rango idéntico al de hoy
- [ ] Tipo con plato más alto (ternera 300 en el plato, `lean`): 250
- [ ] Mínimo del tipo de hidrato por debajo del del plato (pasta 60 en el plato, `dry_carb`): 40
- [ ] Perfil con objetivo 1,4 g/kg: la migración deja el mínimo en 1,4; el formulario no deja guardar un mínimo mayor
- [ ] Comodín que ni con 2 cacitos llega: aviso de la 37 con sugerencias
- [ ] Persona sin batido activado: ni aviso B ni «Añadir batido»; sí sugerencias bajo la 37
- [ ] Ya hay batido ese día (comodín, añadido o confirmado): ni aviso B ni botón
- [ ] Comida propuesta libre o fuera: se salta a la siguiente pendiente
- [ ] Dos móviles añaden el batido a la vez: el segundo recibe «Ya hay un batido ese día.»
- [ ] Comida con lo añadido que se apunta sola: lo añadido sale del stock y suma a los macros
- [ ] Quitar lo añadido al confirmar: no sale del stock, resta en «≈ N kcal»
- [ ] Deshacer la confirmación: lo añadido vuelve a verse en la tarjeta
- [ ] Alimento borrado con lo añadido pendiente: desaparece (cascade)
- [ ] Media de 7 días sin registros, con 5 días y con batidos sin stock (línea `shake:` en `detail`)

## Validation Commands
```bash
npm run typecheck && npm run lint && npm test && npm run test:coverage && npm run build
npm run db:reset && npm run db:test && npm run db:types
npx playwright test e2e/diets-upload.spec.ts e2e/catalog.spec.ts                    # A
npx playwright test e2e/profiles.spec.ts e2e/today.spec.ts                          # B
npx playwright test e2e/today.spec.ts e2e/pending.spec.ts e2e/consumption.spec.ts   # C
npx playwright test e2e/shopping.spec.ts                                            # D
```
EXPECT: todo en verde; cobertura ≥ 80 %. Base local compartida: no lanzar `db:reset`/E2E a la vez que otra sesión (pila aparte en 573xx si hace falta).

## Acceptance Criteria
- [ ] La pechuga con tipo «Proteína magra» en un plato con rango 100–300 g no pasa de 250 g; un alimento sin tipo se calcula como antes.
- [ ] Un alimento nuevo importado con Gemini llega con su tipo y la ficha lo deja cambiar.
- [ ] El perfil guarda «Proteína mínima» (1,6 por defecto) y «Hoy» la marca en la barra de proteína.
- [ ] Un día como el 04-12 (gambas y atún en su tope) sube el comodín a 1½–2 cacitos antes de avisar y, si aun así falta, propone «+ 1 huevo en el desayuno» (o lo que haya en casa) bajo «El plan no llega».
- [ ] Un día como el 02-12 (desayuno fuera, media mañana saltada) propone el batido en la merienda con «Añadir batido», que lo deja en la tarjeta y lo saca del stock al confirmar.
- [ ] Un día que llega al mínimo no propone nada.
- [ ] El perfil enseña «131 g de media · objetivo 140 · mínimo 125 · 2 batidos».
- [ ] (D, si se decide) La lista ya no pide whey según el plan.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Copiar mal `save_food` o `import_diet` | M | H | El SQL de A1 sale de las últimas versiones; `diff` contra ellas (solo líneas `-- 36`); pgTAP de todas las suites |
| La regla del menor cambia las raciones de los alimentos con tipo y se mueven los fixtures del motor | M | M | Los fixtures actuales no tienen tipo (`mainKind: null`) → igual que hoy; solo los casos nuevos lo usan |
| Lo añadido entra en el motor por error y anula el efecto (baja las principales) | M | H | Decisión 5: nunca va a `computeDayPortions`; test de que `portions.meals` no cambia con lo añadido |
| Lo añadido no llega a la confirmación automática o a «Resolver las comidas pendientes» | M | H | C5: `fetchDayData` y `mealRangeLoad` lo cargan; test en `mealDefaults.test.ts`; `markPlanChanged()` tras escribir |
| Coste del motor (hasta 3 `planDay` más por persona y día; la compra calcula ~28 días) | L | L | Solo cuando hace falta batido; medir la compra en la preview |
| La media de 7 días cuenta como completos días a medio registrar | M | M | Duda 4; se dice «en N de 7 días»; la 38 afinará «día completo» |
| Batidos de comidas apuntadas solas no tienen `detail` | M | L | Se cuentan por la salida de stock (`fetchShakeDays`); sin stock y sin `detail` no se ven (aceptado) |
| Conflicto con la 33 B en `database.ts` y `seed.sql` | A | L | Regenerar tipos y juntar bloques del seed al rebasar |
| Gemini devuelve un tipo que no existe | M | L | `.catch(null)` en el esquema: el alimento queda sin tipo |
| Desplegar el cliente sin la migración de su parte | M | H | Orden de «Despliegue»: migración → Edge Function (A) → fusionar |

## Dudas de producto resueltas (04-12-2026, usuario 1; Decisions Log del PRD)
1. **Tipo de los alimentos ya guardados (A) → (b)**: la sesión principal, tras desplegar la parte A, propone al usuario 1 la lista de tipos de los 53 alimentos, la aplica en producción y borra el `max_serving_g` que coincida con el tope de su tipo. La parte A no implementa nada para esto.
2. **Huevo en las sugerencias (C) → (a)**: umbral **12 g de proteína/100 g** (`PROTEIN_RICH_MIN_G = 12`), sin excepciones.
3. **Whey en la compra (D) → (c) dejarlo como hoy**: **la parte D no se hace.** La 36 son las partes A, B y C.
4. **Día completo en la media de 7 días (B) → (b)**: solo cuentan los días en que **todas las comidas del plan de esa persona tienen registro** (cualquier estado: comió, ajustada, otra cosa, fuera, libre, saltada…; una comida libre sin marcar cuenta como registrada porque vale «normal»). Se carga el plan de los 7 días como «Resolver las comidas pendientes» (`mealRangeLoad`). El perfil dice «en N de 7 días»; si N = 0, no hay media. `proteinWeek.ts` recibe por día un `complete: boolean` además de los macros.
5. **Lo añadido a mano cuadra kcal (C) → (a)**: no; se suma encima.
6. **Aviso B con comodín ya puesto (C) → (b)**: proponer **subir ese batido** a 1½ o 2 cacitos (la dosis que lleva la previsión al mínimo, tope 2). Se guarda como una fila `meal_additions` `kind 'shake'` de esa persona y día en la comida del comodín **que sustituye su dosis** (`grams` = dosis total): el motor sigue calculando su comodín, y la capa de «lo añadido» reemplaza la cantidad del batido de esa comida en lugar de sumar otro (el índice único de 1 batido por persona y día sigue valiendo). Si ni con 2 cacitos se llega, sugerencias de comida.
7. **Sugerencias según la comida (C) → (b) con respaldo**: primero alimentos que ya aparecen en alguna opción de esa comida en la dieta; si ninguno cumple (rico en proteína y en casa), cualquiera de la casa.

## Cerrar la fase
Al terminar la **última** parte (C, o D si se hace) en fusionarse, en su PR:
- **PRD** (`.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`): fila 36 a `complete` con el enlace a este plan **movido** a `.claude/PRPs/plans/completed/fase36-batido.plan.md` (`git mv`) y las dudas resueltas en el Decisions Log.
- **`.claude/rules/importacion-y-catalogo.md`** (parte A): viñeta «Topes por tipo (fase 36 A, migración `food_main_kind`)»: enum `main_kind`, `save_food` v10 e `import_diet` con `main_kind`, tabla en `mainKinds.ts`, regla del menor en `portionRange`, `tipo_principal` en el JSON de Gemini (`.catch(null)`).
- **`.claude/rules/consumo-y-plan.md`** (partes B y C): viñetas «Mínimo y dosis del batido (fase 36 B, migración `protein_min`)» (`proteinMinG`, `shakeDose.ts`, `SHAKE_DOSE_FACTORS`, `proteinWeek.ts`) y «Lo añadido a una comida (fase 36 C, migración `meal_additions`)» (tabla, `DayPerson.additions`, no entra en el motor, roles `shake`/`added` en la propuesta, `hasShakeOn`, `proteinLow`, `proteinSuggestions`, aviso `protein_low`).
- **`.claude/rules/stock-y-compra.md`** (parte D, si se hace): el batido como «a gusto».
- `DESIGN.md`: si el aviso B o la marca del mínimo fijan un patrón nuevo, `/impeccable document`.

## Despliegue (lo hace la sesión principal)
Orden de cada parte: **migración → Edge Functions → fusionar** (Vercel publica el cliente al fusionar en `master`; el proyecto es `uweuyuntaatindibplzs` y las migraciones se aplican con `apply_migration`, nombre sin fecha; nunca `db push`).
1. **Parte A**: `apply_migration` **`food_main_kind`**; `list_migrations`; `npx supabase functions deploy diet-import-chunk`; fusionar. Después, según la duda 1, tipos de los alimentos ya guardados.
2. **Parte B**: `apply_migration` **`protein_min`**; `list_migrations`; sin Edge Functions; fusionar.
3. **Parte C**: `apply_migration` **`meal_additions`**; `list_migrations`; sin Edge Functions; fusionar.
4. ~~Parte D~~: no se hace (duda 3 → dejar la compra como hoy).

## Notes
- La 38 reutiliza `proteinWeek.ts` (media y batidos) y decide «día completo» (duda 4).
- La 41 filtra la rama `carbs` de `dayWarnings` y cambia el fragmento «faltan macros a…»; `protein_low` y las sugerencias no le estorban.
- La 43 sustituye el peso de `targetFor` por la tendencia: `proteinMinG` usa el mismo `weightKg`, así que la sigue sin cambios.
- La 40 («Qué fruta fue») y la 34 tocan la confirmación: lo añadido entra por la propuesta (`added`), no por `detail.added`, así que no chocan con sus cambios de alimento.
