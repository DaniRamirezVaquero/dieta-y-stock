# Hallazgos consolidados: Planificación semanal (fase 6)

Fuentes:
- **Revisión de código** (Opus, `/code-review high`): 1 HIGH, 5 MEDIUM y 4 LOW.
- **Critique de diseño** (Sonnet, `/impeccable critique`): 3 HIGH, 13 MEDIUM y 7 LOW. Se hizo sobre el código y las capturas `f6-*.png`, porque la base compartida tenía la FK de la fase 5 y no se pudo importar la dieta en vivo.

He verificado en el código la sesión principal los puntos marcados con ✔. Las demás filas de Aplicar las he leído pero no comprobado en el código. Al final se indica qué se descartó y por qué.

## Aplicar

### Lógica y datos
| # | Origen | Sev. | Archivo | Problema | Arreglo |
|---|---|---|---|---|---|
| A1 | Revisión ✔ | HIGH | `src/lib/planResolve.ts:52` | `relevantDietIds` coge la última dieta con `startsOn <= lunes`. Si la nueva empieza el lunes con `first_meal` ≠ desayuno, no carga la anterior y el desayuno del lunes desaparece. El test `planResolve.test.ts:64` da el fallo por bueno | Incluir la última con `startsOn < lunes` y todas las que empiezan entre el lunes y el domingo, lunes incluido. Corregir el test y añadir el caso `first_meal: 'lunch'` |
| A2 | Revisión | MEDIUM | `src/pages/plan/PlanPage.tsx:137` | Si un guardado falla, la vuelta atrás restaura el `week` anterior entero. Pisa otros cambios hechos mientras tanto y, si se cambió de semana, mezcla semanas | Deshacer solo esa comida sobre el estado actual, o recargar la semana al fallar. No tocar nada si la semana ya es otra |
| A3 | Revisión | MEDIUM | `src/pages/plan/PlanPage.tsx:60, 103` | Una recarga fallida con la semana ya cargada no se muestra. `loadError \|\| LOAD_FAILED` sobra | Mostrar el error también con semana cargada (`role="alert"` + «Reintentar»). Quitar el `\|\| LOAD_FAILED` |
| A4 | Revisión ✔ | MEDIUM | `src/pages/plan/BatchEditor.tsx:31` | «Cocinar el» se calcula desde `proposal.meals[0]` aunque esté desmarcada. Permite días que el servidor rechaza y un reparto nevera/congelador falso | `cookDayOptions` desde la primera comida **marcada**; si `cookOn` queda fuera, ajustarlo al primer día válido. Test |
| A5 | Revisión | MEDIUM | `supabase/migrations/20261102170000_meal_plan.sql:126` | Las RPC validan poco: `meal` o fecha inválidos dan un error genérico; duplicados en `choices` dan 21000; duplicados en `meals` se traducen como «ya está en otra tanda»; sin límite de tamaño en `dropped_batch_meals`/`meals`; `plan_date` nulo se cuela | Validar al principio (fecha no nula y válida, `meal` del enum, sin duplicados, máximo 100) → `invalid_choice` / `invalid_batch`. pgTAP de cada caso |
| A6 | Revisión ✔ | MEDIUM | `meal_plan.sql:112-115` | `insert`/`update` directos en `cooking_batches`, `cooking_batch_meals` y `plan_choices` se saltan las reglas de las RPC | `cooking_batches` y `cooking_batch_meals`: dejar solo `select, delete` a `authenticated` (escritura solo por RPC). `plan_choices`: igual (`select, delete`), y en `save_plan` comprobar que la opción es de un bloque de ese `meal` (join `diet_options` → `diet_slots.meal`) → `invalid_choice`. Retirar las políticas INSERT/UPDATE que dejen de usarse. pgTAP |
| A7 | Revisión | LOW | `src/lib/planBatches.ts:75` | `hidden` siempre vale 0 (las comidas de tanda ya vienen filtradas por semana): código muerto con comentario que engaña | Quitarlo |
| A8 | Revisión | LOW | `supabase/tests/meal_plan_rls.test.sql` | Faltan casos: intruso escribiendo directo en las tablas, borrar ausencias de otra casa, `meal` inválido, duplicados, `dropped` que no es un array | Añadir `throws_ok` / `is(count)`. Ajustar `plan(N)` |
| A9 | Revisión | LOW | `meal_plan.sql:145` | El `DELETE` final de `save_plan` recorre todas las tandas de la casa en cada guardado | Limitarlo a las tandas de las comidas quitadas; saltarlo si `dropped` está vacío |
| A10 | Revisión | LOW | `src/lib/dates.ts:68` | El ejemplo del comentario empieza en «29 dic 2026», que es martes | Corregir el ejemplo (28 dic) |

### Interfaz
| # | Origen | Sev. | Archivo | Problema | Arreglo |
|---|---|---|---|---|---|
| A11 | Critique | HIGH | `PlanPage.tsx:148-151` | Cambiar la opción de una comida de una tanda la saca de la tanda (o la deshace) sin avisar | Tras el cambio, `role="status"`: «La cena del mié 4 ha salido de la tanda de Pollo al curry.» (o «Se ha deshecho la tanda de…»). Test. (Marcar «fuera» no saca de la tanda: solo baja raciones; la critique lo daba por hecho sin verificarlo) |
| A12 | Critique | HIGH | `PlanPage.tsx:24, 207-221`; `BatchEditor.tsx:43` | «Revisar tanda» es estado, no ruta: el atrás de Android saca de `/plan` y un refresco la pierde. El foco no va al título | `?tanda=<dishId>` junto a `?semana=` con `setSearchParams` (la propuesta se recalcula; si ya no existe, se vuelve a la semana). Al entrar, foco en el `h1` (`tabIndex={-1}`) y scroll arriba; al volver, foco en el botón de origen o en el `h2` del día |
| A13 | Critique ✔ | HIGH | `PlanMealCard.tsx:25, 75` | `disabled={busy}` en `fieldset` y checkboxes: al elegir, el control enfocado se desactiva y se pierde el foco | No desactivar. Ignorar el cambio mientras esa comida guarda y marcar `aria-busy` en la tarjeta |
| A14 | Critique | MEDIUM | `BatchSection.tsx:26-35`, `PlanPage.tsx:252-262` | Cada propuesta es un recipiente grande con primario a todo el ancho encima del día: con 2–3 propuestas, la pantalla se llena de botones verdes | Encabezado «Tandas» siempre visible y una tarjeta compacta con una fila por propuesta: «Pollo al curry con arroz · lun, mar, mié, sáb, dom» y botón `outline` «Preparar». Las guardadas, en la misma tarjeta |
| A15 | Critique ✔ | MEDIUM | `PlanMealCard.tsx:22` | Con una sola opción, el plato va en `text-title` (19 px) y con varias en 15 px/650: la jerarquía cambia entre tarjetas | `text-body font-[650]` en los dos casos |
| A16 | Critique | MEDIUM | `PlanMealCard.tsx:34`, `src/components/CheckboxRow.tsx:16` | Radios y checks nativos con `accent-primary`: en oscuro el borde sin marcar casi no se ve (probable < 3:1, WCAG 1.4.11). DESIGN pide borde de 2 px en `ink-muted` | `appearance-none`, borde de 2 px `border-muted-foreground`, marcado `bg-primary` con tic/punto `primary-foreground`, radio `rounded-check` (check) o `rounded-full` (radio). `CheckboxRow` es compartido: comprobar Perfil y la importación. Medir contraste en claro y oscuro |
| A17 | Critique | MEDIUM | `DayStrip.tsx:11` | A 360 px cada botón mide ~42 px (< 44) | `gap-0.5 p-0.5` (≈ 44,6 px a 360 px). Comprobar a 360 y 390 |
| A18 | Critique | MEDIUM | `DayStrip.tsx:19-21` | No se marca «hoy» y el día elegido solo cambia de fondo (poco visible en oscuro) | `aria-current="date"` y un punto `bg-primary` bajo el número para hoy; el día elegido en `font-bold` además del fondo |
| A19 | Critique | MEDIUM | `PlanPage.tsx:82-92` | No hay forma rápida de volver a esta semana. Con dos dietas, el subtítulo ocupa 3 líneas junto a los botones | Si `monday ≠ mondayOf(hoy)`, botón de texto «Esta semana» bajo la cabecera. Subtítulo en dos líneas: rango de la semana y dieta(s) |
| A20 | Critique | MEDIUM | `PlanPage.tsx:247-251` | `actionError` sale arriba de la lista: si falla la cena, el mensaje queda fuera de pantalla | Mostrar el error en la tarjeta de la comida que falló (`role="alert"`). Los errores de copiar y de tanda, junto a su control |
| A21 | Critique | MEDIUM | `BatchSection.tsx:42-48` | «Ya no cuadra con el plan.» va en gris sin decir qué hacer | Badge de aviso (`bg-warning-soft text-warning-foreground` + `TriangleAlert`) «Cambió el plan» y el texto «Deshaz la tanda y vuelve a prepararla.» |
| A22 | Critique | MEDIUM | `BatchEditor.tsx:65-79` | «Guardar tanda» se desactiva sin decir por qué; el reparto no explica la regla de la nevera | Con < 2 marcadas: ayuda «Marca al menos 2 comidas.». Bajo el resumen: «Aguanta {n} días en la nevera; lo demás va al congelador.» |
| A23 | Critique | MEDIUM | `BatchEditor.tsx:45-64` | El selector y la lista de comidas van sueltos sobre el fondo | Envolver selector y lista en una `Card` |
| A24 | Critique | MEDIUM | `CopyWeek.tsx:24-41` | «Copiar» pisa elecciones sin decirlo; la etiqueta es vaga | Botón «Copiar elecciones»; texto de ayuda «Cambia las opciones elegidas de esta semana; lo marcado fuera no se toca.». `CopyWeek` con `Card`, no clases copiadas |
| A25 | Critique | LOW | `PlanMealCard.tsx:28` | Filas de radio pegadas, con menos de 8 px entre zonas táctiles | `gap-1` entre filas |
| A26 | Critique | LOW | `BatchSection.tsx:31`, `PlanPage.tsx:82` | Faltan `tabular-nums` en «Sale N veces», en el subtítulo y en las raciones | Añadirlos |
| A27 | Critique | LOW | `BatchSection.tsx:44` | «Se cocina el Lunes 2 nov»: mayúscula en mitad de frase | Minúscula en frases corridas: añadir a `dates.ts` una variante o un parámetro, sin cambiar `formatDayLong` en títulos |
| A28 | Critique | LOW | `PlanPage.tsx:237-243, 275` | «Sin dieta este día.» y el error de carga van sueltos, sin recipiente | Ponerlos en `Card` |

## Anotar (no se aplica ahora)
- **Hora de la comida en la tarjeta** (DESIGN). Los horarios por perfil aún no existen en la base; se añadirá cuando estén (fase 5 o 10).
- **«Tanda · N raciones» en la etiqueta de la comida**, y qué tanda la cubre. Útil, pero las raciones ya se ven en «Tandas». Para cuando «Hoy» muestre la tanda.
- **Punto de color de persona en «fuera»**. Ahora no se usa color, así que la regla Name-Beside-Color no se incumple. Vale la pena unificarlo con «Hoy» (fase 5).
- **Panel tintado de «fuera» más ligero cuando nadie está fuera.** Esperar a ver la pantalla en uso real.
- **Semana sin dieta con enlace «Ir a la semana del…»** de la dieta más cercana.
- **Pedir confirmación al deshacer una tanda**: rehacerla cuesta dos toques; no compensa.
- **Mover las propuestas debajo de las comidas del día**: con A14 dejan de pesar; revisar tras la próxima critique.
- **Al fusionar con la fase 5**:
  - `src/lib/foods.ts` debe usar `food_units!food_units_food_fkey`, porque la FK `foods_portion_unit_fkey` de la fase 5 hace ambiguo el embed (PGRST201).
  - Regenerar `database.ts`.
  - Conectar `pickOption` (`src/lib/dayMenu.ts`, fase 5) con `resolveWeek`/`dietFor`.

## Descartado
- **«Marcar fuera quita comidas de la tanda»** (parte de la HIGH 1 de la critique): no es así. «Fuera» solo baja las raciones y no se manda `dropped`. Queda la parte de cambiar de opción (A11).
