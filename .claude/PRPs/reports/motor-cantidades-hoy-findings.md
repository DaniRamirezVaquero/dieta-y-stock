# Hallazgos: Motor de cantidades y «Hoy» (fase 5)

Fuentes: `/impeccable critique` (subsesión B, en vivo a 390 px en claro y oscuro; 0 P0, 3 P1, 11 P2, 3 P3) y `/code-review high` (subsesión C, 0 CRITICAL, 1 HIGH, 5 MEDIUM, 8 LOW). Consolidado el 02-11-2026 en la sesión principal. Se han comprobado en el código el HIGH (`cookingCard.ts:51-58`), la clave duplicada (`CookingCardPage.tsx:113`), el `.then` sin `catch` (`useDayPortions.ts:73`) y el «+ Batido» sin dosis (`MealCard.tsx:195`).

La migración pasa la revisión: `save_food` sigue `security invoker` con `search_path=''` y comprueba la pertenencia a la casa, las FK compuestas impiden cruzar de hogar o de alimento, y el `grant update` cubre solo las 5 columnas nuevas.

**Los 76 g de proteína que le faltan al usuario 1** no son un fallo del motor. El sistema conjunto está bien y aquí no hay caso degenerado. El tope sale de los rangos y de la dieta: desayuno y merienda no tienen principales, y el pollo (200 g por `max_serving_g`), las lentejas (150 g por `CATEGORY_RANGE`), el salmón (180 g, que el redondeo deja en 175) y la patata (150 g) limitan el día a unos 135–140 g de proteína. Lo que sí está mal es el aviso, que culpa a «los platos en su máximo» sea cual sea la causa (punto 3).

Este archivo es de solo lectura para la subsesión de fixes.

## Aplicar

### Código (lógica y datos)
1. **[HIGH] La ficha cuenta solo la primera principal de cada alimento** — `src/lib/cookingCard.ts:51-58` (`mainLines`): usa `find`, así que si el mismo alimento es principal en dos platos de la comida la ficha cuenta la mitad. Arreglo: sumar todas las principales de ese alimento por persona (`filter` + suma de gramos y unidades). Test.
2. **[MEDIUM] Líneas repetidas y claves duplicadas en la ficha** — `src/pages/today/CookingCardPage.tsx:113` y `buildCookingCard`: el mismo alimento sale varias veces (fijo en dos platos, o principal y fijo a la vez) con `key={line.foodId}` repetida. Arreglo: fusionar en `buildCookingCard` las líneas del mismo alimento y la misma base (las principales con las principales, las fijas por ración entre sí, sumando cantidades; las de tanda y «al gusto» aparte) y usar una clave única (`${foodId}-${note}`). Test.
3. **[MEDIUM] El aviso no dice la causa real** — `src/lib/dishSolver.ts:138` (`isSaturated` da verdadero si no hay ninguna principal de ese papel) y `src/pages/today/DaySummary.tsx:51-63`. Arreglo: que el solver y `computeDayPortions` devuelvan el motivo de lo que falta (`no_main`: ninguna comida tiene principal de ese macro; `at_max`: las principales están en su tope; `rounds`: se agotaron las rondas de traspaso) y que `DaySummary` lo diga. Texto (de la critique, P1), con el nombre en negrita y el resto en texto normal:
   - `at_max`: «Al usuario 1 le faltan 76 g de proteína hoy. Los platos ya llevan la ración máxima{ y ya cuenta el batido}. Consulta con tu nutricionista o añade proteína a mano.»
   - `no_main`: «… Ninguna comida de hoy tiene una proteína que se pueda ajustar.»
   - `rounds`: el mismo texto que `at_max` sin culpar a los platos («No se ha podido repartir del todo entre las comidas.»).
   Tests de motor y de componente.
4. **[MEDIUM] Lo que falta se calcula antes de redondear** — `src/lib/dayPortions.ts:249`: el aviso no cuenta lo que se pierde al redondear y no cuadra con el «plan» del resumen. Arreglo: calcular lo que falta sobre los macros ya redondeados (objetivo del día − plan redondeado, ≥ 0), manteniendo `SHAKE_TRIGGER_G` sobre lo que falta antes del batido. Test.
5. **[MEDIUM] El exceso de lo fijo no se compensa** — `src/lib/dayPortions.ts:185-200`: si lo fijo de una comida supera su parte, el objetivo queda en 0 (`withExtra` corta en 0) y ese exceso no se resta a las demás. Arreglo: pasar el objetivo negativo como resta a las otras comidas escalables (mismo reparto por peso que `passOn`). Test.
6. **[MEDIUM] Carga sin `catch`** — `src/pages/today/useDayPortions.ts:73`: si `fetchDayData` o `buildDayView` lanzan, la pantalla se queda en «Cargando». Arreglo: `.catch` → estado de error (y `try` alrededor de `buildDayView`). Test.
7. **[LOW] El reparto de la olla cuenta lo que no va en ella** — `src/lib/cookingCard.ts:81` (`potWeights`): cuenta los alimentos sueltos de la opción (pan, yogur). Arreglo: contar solo los ingredientes de platos. Test.
8. **[LOW] Batido anulado sin avisar** — `src/lib/dayPortions.ts:257` (`shakeFor`): si la comida del batido no existe en la dieta (o es libre), el batido desaparece sin decir nada. Arreglo: devolver el motivo y mostrar una línea en `DaySummary` («El batido no se ha añadido: la dieta no tiene merienda hoy»).
9. **[LOW] Perfil: fallo al cargar los alimentos** — `src/pages/ProfilePage.tsx:205`: el error se pierde y la proteína guardada no aparece en el desplegable. Arreglo: mostrar el fallo y añadir siempre la opción guardada.
10. **[LOW] Error de `save_food` engañoso** — `supabase/migrations/20261102120000_portions.sql:101`: si la unidad de ración no está entre las unidades, devuelve `not_found` y el usuario lee «Ya no existe». Arreglo: código propio (`portion_unit_missing`) con su mensaje en `catalogErrors`. Al ser una migración sin publicar, se edita la misma.
11. **[LOW] pgTAP incompleto** — `supabase/tests/portions.test.sql`: añadir borrar la unidad de ración (pasa a null), borrar el alimento con unidad de ración y el hogar entero (cascada sin error), `save_food` desde otra casa, unidad en distinta capitalización, límite de `shake_dose_g`, y que el test 11 compruebe que se conserva el paso.
12. **[LOW] Unidades sin plural en «Hoy»** — `src/pages/today/MealCard.tsx:25`: usar `pluralizeUnit` como la ficha.
13. **[LOW] Texto de error duplicado** — `src/pages/TodayPage.tsx:21`: importar `DAY_LOAD_FAILED` en vez de repetirlo.
14. **[LOW] «Ahora» y la fecha de hoy no avanzan** — `src/pages/TodayPage.tsx`: recalcular `now` cada minuto y al volver a la pestaña (`visibilitychange`). Esto quita además el aviso `react(purity)` del lint.

### Diseño (critique)
15. **[P1] Línea de macros partida** — `src/pages/today/MealCard.tsx:41-48`: a 390 px envuelve en 4 de 9 paneles. Arreglo: las kcal pasan a la cabecera del panel junto al nombre y queda «P 63 · H 46 · G 15» en una línea; `no-underline` en las `abbr`.
16. **[P1] Batido sin dosis** — `MealCard.tsx:195`: mostrar «+ Batido · 30 g» (o «1 cacito») con el mismo formato de cantidad que las principales.
17. **[P2] Resumen del día** — `DaySummary.tsx:30-48`: barra fina de progreso por persona (color de la persona), marca cuando el plan pasa del objetivo y sin `min-h-11` en filas no interactivas.
18. **[P2] Día fuera de la vigencia** — `TodayPage.tsx:110-118` y `:51-66`: si la casa ya tiene alguna dieta, decir «Ninguna dieta cubre este día» con «Volver a hoy» en vez de «Importar dieta». Cuando el día no es hoy, chip «Volver a hoy» en la cabecera.
19. **[P2] Una sola persona** — `MealCard.tsx:151-155, 183-198`: `grid-cols-1` con un solo panel; «Falta el perfil» a todo el ancho y con icono.
20. **[P2] Línea «Fijo»** — `MealCard.tsx:104-108, 159-163`: decir «Por persona:» y cambiar «(tanda)» por «para varios días» (también en la ficha).
21. **[P2] Comida «Ahora» bajo el pliegue** — `TodayPage.tsx` / `MealCard.tsx`: al cargar el día de hoy, desplazar hasta la tarjeta «Ahora» (respetando `prefers-reduced-motion`).
22. **[P2] Orden y textos de la ficha** — `CookingCardPage.tsx:137-156` y `PotCard`: orden Ingredientes → Pasos → Reparto; etiqueta «Peso de la comida cocinada, sin la olla (g)» con placeholder; el campo antes del resultado; texto de ayuda «Reparto según lo que come cada uno».
23. **[P2] Plato sin pasos** — `CookingCardPage.tsx:150-152`: enlace «Añadir pasos al plato» al formulario del plato, en tono neutro.
24. **[P2] Jerarquía del perfil** — `MealSettingsFields.tsx:36-37`: separador superior y subencabezado de menor nivel (`h3`), sin el mismo estilo que «Perfil».
25. **[P2] Proteína del batido** — `MealSettingsFields.tsx:26-29` / `mealSettings.ts`: poner primero los alimentos con unidad de ración o con «whey/proteína en polvo» en el nombre; el resto después, bajo «Otras proteínas».
26. **[P2] Campos de ración del alimento** — `FoodFields.tsx:131-164`: agrupar bajo un `h2 text-section` «Raciones», «Unidades caseras» antes de «Ración en unidades enteras», y renombrar «Paso de ración» a «Redondear a múltiplos de (g)» con la pista «Vacío: 25 g para proteínas, 10 g para el resto».

## Anotar (no se aplica ahora)
- **Rangos y dieta de ejemplo** (de la revisión): subir `max_serving_g` del pollo y del salmón o validar `CATEGORY_RANGE` y `MEAL_WEIGHT` con la dieta real. Es una decisión de producto, no un fallo; pendiente de probar con la dieta de verdad.
- **Navegación anterior/siguiente en la ficha** (P2): útil, pero amplía alcance; mejor cuando la fase 6 decida las tandas.
- **Atenuar o plegar las comidas pasadas** (P2): queda para la fase 9, cuando se confirme lo comido.
- **Almuerzo/Cena en dos columnas y el `-mt-2` del hint** (P3), **tarjeta «Invita a tu pareja» en Hoy** (P3, ya existía), **estado de error con título e icono** (P3).
