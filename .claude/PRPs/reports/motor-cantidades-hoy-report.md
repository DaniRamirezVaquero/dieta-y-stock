# Implementation Report: Motor de cantidades y «Hoy» (fase 5)

## Summary
Motor puro de cantidades (menú del día, reparto del objetivo, resolución conjunta de principales con rangos, traspaso, batido, redondeo, ficha de cocina), migración `20261102120000_portions.sql`, pantalla «Hoy» con día navegable, ficha de cocina `/ficha/:date/:meal`, ajustes de comidas/batido en el perfil y paso/unidad de ración en el alimento. Todas las validaciones en verde. Sin commit ni PR.

## Validación
| Comando | Resultado |
|---|---|
| `npm run typecheck` | OK |
| `npm run lint` | 0 errores; avisos previos + `react/purity` por `new Date()` en `TodayPage` (mismo patrón que `ProfilePage`/`MorePage`) |
| `npm run test:coverage` | 50 archivos, 598 tests. Global: 96,78 % sentencias / 91,26 % ramas / 96,33 % funciones / 98,34 % líneas. Archivos del motor (`mealSchedule`, `dayMenu`, `portionRounding`, `dishSolver`, `dayPortions`, `cookingCard`) y `today.ts`: 100 % líneas y ramas |
| `npm run db:reset` | 6 migraciones aplicadas |
| `npm run db:test` | 6 archivos, 173 tests, PASS (`portions.test.sql`: 12) |
| `npm run db:types` | `database.ts` estable tras regenerar dos veces |
| `npm run build` | OK |
| `npm run test:e2e` | 15/15 (mobile-chrome y mobile-390-dark), incluido `e2e/today.spec.ts` |

## Capturas (390 px)
En `shots/`: `motor-hoy-light.png`, `motor-hoy-dark.png`, `motor-ficha-light.png`, `motor-ficha-dark.png`. Se regeneran con `SHOTS_DIR=<carpeta> npx playwright test e2e/today.spec.ts --project=mobile-chrome`.

## Desviaciones
- `pluralizeUnit` devuelve el texto completo («2 latas», «2 ud»), como ejemplifica el plan.
- `MainInput.food` pide solo kcal/proteína/hidratos/grasa (no el `NutrientFood` largo del plan).
- Lectura de `foods` usa `food_units!food_units_food_fkey(...)`: la nueva FK compuesta `foods → food_units` hacía ambigua la relación y PostgREST devolvía un objeto en vez de un array.
- El E2E compara la suma de cantidades del usuario 1 y Laura (almuerzo + cena), no el pollo: con la dieta del catálogo inicial la cena de ambos queda topada en el máximo del salmón (175 g).
- `mealSettings.ts` (tipo y helpers del formulario) separado de `MealSettingsFields.tsx` por el lint de fast refresh. `src/test/dayFixtures.ts` y `dayData.ts` como fixtures compartidos (excluidos de cobertura).
- Traspaso: lo que una comida saturada no absorbe se resta de su propio objetivo y se suma a las receptoras (conserva el total); `PASS_ON_MIN_G = 1`. Una comida sin principales de un papel cuenta como saturada para ese macro.
- Redondeo: si el rango no contiene ningún múltiplo del paso se usa el borde, sin salirse del rango.
- Si la whey tiene cacito, la dosis se redondea a cacitos enteros; sin cacito se respeta tal cual.

## Problemas encontrados
- **BD compartida**: otro worktree (fase 6) ejecutó `db:reset` con su migración mientras yo trabajaba y borró mis columnas, y su `vite preview` se quedó en el 4173 sirviendo su build al E2E. Reaplicé mi migración con `psql`, paré ese preview y rehíce `db:reset` + `db:test` + E2E seguidos. **La BD actual solo tiene mi migración: la fase 6 debe relanzar `db:reset` en su worktree.**
- `.env.local` copiado del repo principal tenía una anon key distinta a la de `npx supabase status`; la sustituí. PostgREST (`supabase_rest`) quedó con la conexión vieja tras el reset: `docker restart supabase_rest_Gesti_n_Dieta_y_Stock`.

## Para la critique / revisión
- El aviso «los platos ya están en su máximo» sale también si falta por otro motivo (p. ej. sin principal de hidrato).
- Línea de macros de cada panel a 390 px: ahora con segmentos `nowrap`; revisar densidad.
- La dieta del catálogo inicial deja al usuario 1 76 g de proteína por debajo (menú corto); `CATEGORY_RANGE`/`MEAL_WEIGHT` están pendientes de validar con la dieta real.

## Critique y revisión

### Hallazgos
- `/impeccable critique` (02-11-2026, en vivo a 390 px en claro y oscuro): sin P0, 3 P1 (la línea de macros se parte en dos, el batido sale sin dosis, el aviso de lo que falta usa jerga y no dice qué hacer) y 11 P2.
- `/code-review high`: sin CRITICAL, 1 HIGH (la ficha cuenta solo la primera principal de cada alimento), 5 MEDIUM y 8 LOW. La migración sale bien: `save_food` con `security invoker` y `search_path` vacío, FK compuestas que no cruzan de hogar ni de alimento, y `grant update` limitado a las 5 columnas nuevas.
- Los 76 g de proteína que faltan con la dieta del catálogo inicial no son un fallo del motor: el tope viene de los máximos por ración y de un menú sin principales en el desayuno y la merienda.
- Lista consolidada en [motor-cantidades-hoy-findings.md](motor-cantidades-hoy-findings.md): 26 puntos para aplicar y 4 para anotar.

### Corregido (subsesión de fixes, 02-11-2026)
Los 26 puntos de «Aplicar». Los más relevantes:
- **Ficha de cocina:**
  - Suma todas las principales del mismo alimento.
  - Une las líneas repetidas, con claves únicas.
  - La olla solo cuenta los ingredientes de los platos.
  - Orden Ingredientes → Pasos → Reparto, con el campo «Peso de la comida cocinada, sin la olla (g)».
  - Enlace «Añadir pasos al plato».
- **Motivo de lo que falta:** `shortfallReason` puede ser `no_main`, `at_max` o `rounds`, y el aviso lo dice con texto claro. Lo que falta ya cuenta la pérdida por redondeo, y el exceso de lo fijo se resta a las demás comidas.
- **Batido:** se muestra con la dosis. Si no se añade porque falta esa comida en la dieta o es libre, se avisa con `shakeSkipped`.
- **Carga de «Hoy»:** con `try/catch`, para que no se quede en «Cargando».
- **«Ahora» y la fecha:** se recalculan cada minuto y al volver a la pestaña (`useNow`), lo que quita el aviso de `react(purity)`. Al cargar, la pantalla baja hasta la comida «Ahora».
- **Pantalla «Hoy»:**
  - Kcal en la cabecera de cada panel y macros en una sola línea.
  - Barra de progreso por persona en el resumen.
  - «Ninguna dieta cubre este día» con «Volver a hoy».
  - Una sola columna cuando solo hay una persona.
  - «Por persona» y «Para varios días» en lo fijo.
- **Perfil y alimento:**
  - Subsección «Comidas y batido» separada visualmente.
  - Proteínas en polvo primero en el selector del batido, con `optgroup`.
  - Sección «Raciones» en el alimento.
  - `save_food` devuelve `portion_unit_missing`.
- **Tests:** pgTAP de `portions` de 12 a 20 aserciones; 630 tests unitarios. El motor sigue al 100 %.
- **Validación tras los fixes:** typecheck, lint (sin avisos nuevos), cobertura del 96,89 %, `db:reset`, `db:test`, `db:types`, build y E2E (15 bien, 1 omitido). Comprobado desde la sesión principal: typecheck, lint y 630/630 tests.
- **Capturas rehechas** en `shots/motor-*.png`: «Hoy», ficha, perfil (`perfil-comidas`) y alimento (`alimento-raciones`), en claro y oscuro.

### Anotado (sin aplicar)
- Validar `CATEGORY_RANGE`, `MEAL_WEIGHT` y los `max_serving_g` del pollo y del salmón con la dieta real (decisión de producto).
- Navegación anterior/siguiente en la ficha: se decide con las tandas de la fase 6.
- Atenuar o plegar las comidas pasadas: queda para la fase 9, cuando se confirme lo comido.
- Menores de diseño: almuerzo y cena en dos columnas en el perfil, la tarjeta «Invita a tu pareja» en «Hoy» y un estado de error con título e icono.
