---
paths:
  - "src/lib/plan*"
  - "src/lib/bringMeal*"
  - "supabase/{migrations,tests}/*bring_meal*"
  - "src/lib/{diets,dietOptions,dietChoices,dietChoicesConfirmed,dietProposedChoices,dietWeekImpact,dates,today,dayView,dayMenu,fridgeSheet,ownOption,mealSwitch}*"
  - "src/pages/plan/**"
  - "src/pages/ownOptions/**"
  - "src/pages/diets/choices/**"
  - "supabase/migrations/*{diet_week,plan_away,diet_choices,diet_drink,own_options,plan_person}*.sql"
  - "supabase/tests/{diet_week,plan_away,own_options}*"
  - "supabase/migrations/*{_diets,meal_plan}.sql"
---

# Plan, rotación, ausencias y opciones

## Qué se come (se resuelve solo al leer: no crear un segundo camino)

- Cada dieta marca lo elegido en sus filas (`diet_options.selected`; los «o» en `diet_option_items.alt_group`/`selected`, uno por grupo). `toDiet` → `dietOptions.ts`: `slot.options` = marcadas (`allOptions` = todas), `option.items` = lo que se come. Plan, Hoy, compra, avisos, pendientes y confirmación lo heredan.
- **Semana de rotación**: `rotationWeekOn` (`diets.ts`) es el único cálculo (manda el último `diet_week_shifts` empezado; si no, `starts_on`). Si se calcula en SQL, aplicar también los cambios. `set_diet_week` nunca reescribe semanas pasadas.
- **Turno de desayunos y meriendas**: `planRotation.ts` es el único cálculo (comidas ligeras con ≥ 2 marcadas; días desde `startsOn` mod n). Almuerzo y cena, la primera. **La opción que toca por turno se guarda como `null`** (`choiceIdFor`).
- **Café con leche**: no se materializa; `drinkItems` lo añade a cada desayuno. `breakfast_drink_chosen` separa «sin elegir» de «sin café/leche». Si la opción ya trae el café como alimento suelto (mismo alimento o nombre) solo se añade la leche, o nada si también la trae; la leche sola no quita nada (#322).
- **Elección por persona** (`plan_person_choices`, RPC `set_person_choices`; `null` = la de la casa). `view.menu` es el de la casa; lo que dependa de **qué se come** va por `mealGroups`/`optionGroups`. Quien elige una opción sin el plato sale de la tanda (`batchOptOuts`). «Para toda la semana», «Copiar semana» y «Añadir opción» solo tocan la de la casa.
- Plan, Hoy, Pendientes, compra, avisos y ficha usan `diets`/`planResolve`: `DIET_COLUMNS` trae los cambios de semana embebidos.
- **Comida traída de otro día** (#453, `bringMeal.ts`, RPC `bring_meal`): es una elección normal con `from_date` en `plan_choices`/`plan_person_choices`. La resuelve solo `chosenOption` (`dayMenu.ts`): sin `from_date`, en el bloque del día; con él, por id en esa comida de las dietas cargadas (si no está, la de por defecto). Sin la marca, las elecciones viejas de otro bloque reaparecerían. La traída se añade a una copia de `slot.options` (`broughtFrom`, `outOfSlot`): lo que enseña o copia opciones del bloque usa `blockOptions`. Los cargadores por día necesitan las dietas de toda la semana (`dietIdsForDay`). Una elección normal encima escribe `from_date` a `null`; «Copiar semana» y «Para toda la semana» no la copian, y `dietWeekImpact` no la cuenta. «Hoy» no la marca. «Deshacer» repone lo anterior exacto (`useBringMeal.ts`); «Volver a…» solo quita lo traído.

## Ausencias («Fuera»)

- `plan_away` (manual) ∪ `plan_away_rules` (recurrentes) − `plan_away_skips`. La regla **no se materializa**: `effectiveAway` la resuelve en `fetchPlanRange`/`fetchBatchPlan`. `ruleCovers` (TS) y `private.away_rule_covers` (SQL) deben coincidir.
- Una comida escribe por `set_plan_away` («<nombre> fuera» en el «⋯», «come en casa» en el chip); `setAwayRange` marca `plan_away` directo y devuelve **solo las filas nuevas**. Quitar un día o un tramo (`removeAwayEntries`) no anula reglas. Una regla la toca la propia persona o el admin; quitarla no reescribe el pasado.
- **Tramos** (#247, `planAway.ts`): solo cuenta lo marcado a mano; días seguidos con ≥ 2 comidas (o el día entero), y un día suelto solo si está entero. Salen en el bloque de «Plan» y en «Ya marcadas». `PlanWeek.manualAway` trae lo marcado de todas las semanas desde hace 60 días (`fetchManualAway`, por páginas) y `applyManualAway` lo mantiene al guardar.
- **«Deshacer» repone o borra exactamente las filas tocadas** (`addAwayEntries` / `removeAwayEntries`), nunca un rango. Los días pasados no se tocan.

## Opciones propias (de la casa)

- Fuente: `own_options` + `own_option_items`, únicas por casa+comida+nombre normalizado (`ownNameKey` = misma normalización que SQL). Cada dieta las lleva **materializadas** en `diet_options` (`own_option_id`, `is_own`). Un `is_own` sin `own_option_id` es archivada: la UI no la ofrece.
- RPC `create_own_option` / `update_own_option` (solo dietas vivas; las terminadas conservan lo comido) / `delete_own_option` (borra lo futuro, archiva lo ya elegido en el pasado). `import_diet` las añade a la dieta nueva (`attach_own_options`).
- **Si `diet_options` o `diet_option_items` ganan una columna, añádela a `materialize_own_option`, `sync_own_option` y `copy_diet_days`.**
- Los alimentos sueltos sin papel («Fijo») son cantidad fija por persona; los platos y los sueltos con papel (`main_role`, ver `proteina-y-motor.md`) se ajustan. La regla de almuerzo y cena (proteína e hidrato principales en platos, sin suelto nuevo) es solo del formulario (`requiresMains`): SQL no la exige.
- «¿Para quién queda elegida?» (`useOwnOption.select`): toda la casa = elección de la casa y sin personales; una persona = `set_person_choices` y, sin elección guardada, se fija la de la casa (el turno o la primera marcada cambian al añadir una opción). Un duplicado solo ofrece usar, editar o renombrar (no hay «crear de todos modos»).

## Pantallas

- El aviso de dieta que acaba o se repite (`DietEndingCard`) se cierra con su ×, por persona y móvil (`dietNoticeDismissed.ts`, `localStorage` con el id de la dieta, issue 363). Cerrado, solo queda «· repitiéndose» en `DietLine` cuando la vuelta ya acabó.
- Sin elegir en «Elige tus opciones» = bloque con varias marcadas; en almuerzo y cena las propias van aparte y no desplazan a la elegida.
- «Elige tus opciones» parte de lo elegido en «Plan» de hoy en adelante (`dietChoicesPlan.ts`, issue 323): manda sobre la propuesta de la dieta anterior (etiqueta «Como en Plan») y avisa bajo la comida si al guardar cambiaría un día ya elegido (también las elecciones personales).
- «Para toda la semana» no toca días pasados ni la comida de hoy ya confirmada por todos (`wholeWeekOpenDays`, issue 414); «Copiar semana» tampoco (`withoutDoneMeals`, issue 430). No añade la opción donde no existe (eso cambiaría la dieta): el aviso dice en cuántas comidas queda y qué días no la tienen (`wholeWeekMissing`, issue 318). Las herramientas de semana viven en `/plan/semana` (`WeekToolsPage`); la cabecera de Plan no lleva subtítulo ni resumen (decisión).
- Cantidades y stock por opción (`planOptionInfo.ts`) salen de construir el día como si la casa comiera esa opción. En tests de `PlanPage`, mockear `@/lib/today` y dejar `@/lib/dishes` parcial.
- «Para la nevera» (`/plan/imprimir`, `fridgeSheet.ts`): solo lo que dice la dieta (nunca elecciones ni ausencias), almuerzo y cena. CSS de impresión en `index.css` (`@media print` después de la paleta oscura). `printPage` en `src/platform/print.ts`.
- El seed no trae cambios de semana (dieta de 1 semana): para probar, importar `src/test/fixtures/dieta-ejemplo.json`.
- **Solo lectura** (`planDone.ts`): un día pasado, o una comida de hoy con registro de todos los que comen en casa, se pinta con `DoneMealCard` y se corrige en «Hoy» (`todayPath`, máximo `CONFIRM_MAX_DAYS_BACK`). A medias sigue editable. En tests y E2E que tocan una comida, fija el reloj o usa una semana futura.

## Lo que no come cada persona (issue 244)

- `food_exclusions` (por persona y alimento, sustituto opcional). La dieta es de la casa: cambia solo su plato. Principal: el sustituto la ocupa y el motor pone sus gramos; resto, mismos gramos; sin sustituto se quita. Lo «para varios días» solo cambia si lo excluyen todos los de la olla o la tanda (`foodExclusionsDay.ts`). Las kcal no se compensan.
- La versión de una persona viaja en la entrada (`foodExclusions.ts`): `entry.dishes` (platos cambiados, mismos ids) y `option.base`. `person.menu`/`planMenu` ya vienen así. **Para mirar un plato de una comida usa `dishOf(entry, catalog, id)`, no `catalog.dishes`; y para lo fijo de un grupo, `personEntry(group.entry, persona, catalog)`** (`group.entry` es la de la dieta si el grupo no come igual).
- Quien cargue un `DayData` debe traer `fetchFoodExclusions` y fallar si falla: sin ellas se apuntaría y compraría lo que no come.
- «Para la nevera» no las usa.

- Pantallas: la lista vive en `/mas/perfil/:userId/no-como` (en el perfil solo una fila de altura fija); la hoja es `pages/exclusions/ExclusionFlow` y la usan la lista, la ficha del alimento («Quién no lo come») y «No lo como nunca…» al confirmar. Un principal exige sustituto y no se marca algo que ya es sustituto de otra suya.

- Una propia idéntica a una opción de la dieta (mismo nombre, ingredientes y cantidades) no se enseña: `resolveSlot` la apunta en `twins` de la de la dieta. Lo guardado con su id sigue valiendo: busca una opción por id con `findOption` / `findOwnRow` (`dietOptions.ts`), nunca con `find`.
- **Buscar en el plan (#359):** primera entrada del «⋮»; modo `?buscar=` sobre `PlanPage` (`PlanSearch`), que al cerrar restaura semana y día. Datos de `loadShoppingStatic` (`planSearch.ts`), mismas filas que la ficha de Stock; lo pasado de la semana va apagado al final y no cuenta.
