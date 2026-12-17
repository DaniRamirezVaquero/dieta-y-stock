# Informe de implementación: Configurar la dieta, parte B (fase 21)

## Resumen
Paso «Elige tus opciones» (`/mas/dietas/:dietId/opciones`): casillas en desayuno, media mañana y merienda; radios en almuerzos y cenas con alternativa; los «o»; el café con leche; guardado de una vez con `set_diet_choices`; tandas propuestas tras guardar y aviso al salir con cambios. La ficha gana «Elegir opciones» y el horario dice «{n} sin elegir». Sin migración ni Edge Functions. Quedan C y D: el plan no se archiva y la fase sigue `in-progress`.

## Validación

| Comprobación | Resultado |
|---|---|
| `typecheck`, `lint` | En verde |
| `test:coverage` | En verde, por encima del 80 % |
| `build` | En verde |
| E2E `diets.spec.ts` y `plan.spec.ts` | Pasan salvo «un alimento sin datos se completa con Gemini» (×2): el `edge_runtime` local está parado |
| Preview 390 px, claro y oscuro | Pantalla, guardado, error de bloque, aviso al salir y ficha |
| `/impeccable critique` | 30/40, detector sin hallazgos; en un solo contexto, sin subagentes |

La base local no se ha reseteado. Para la preview se añadieron un «o» y tres alimentos a una casa creada por el E2E.

## Desviaciones del plan
- `hasChanges(base, draft)` compara dos borradores, no la dieta con el borrador: así una propuesta sin tocar no obliga a confirmar la salida.
- La leche solo se propone en una dieta con desayunos, sin café ni leche y con todo marcado (el plan decía «si no tiene leche»): si no, «Sin leche» se volvía a proponer y se guardaba sin querer.
- Las filas usan `ChoiceRow` (casilla o radio con descripción) en lugar de `CheckboxRow`.
- El pie con «Guardar opciones» es fijo, como en «Repasar el stock».
- `CATEGORY_ORDER` pasa a `catalogLabels.ts` para compartirlo con `IngredientEditor`.
- `PlanPage` solo vuelve atrás al cerrar una tanda abierta desde el propio plan; si se llegó desde fuera, se queda en la semana.

## Revisión (`/code-review high`)
4 hallazgos, los 4 arreglados con test: «Sin leche» propuesta de nuevo, vuelta a esta pantalla al guardar una tanda, salida colgada durante el guardado y aviso de tandas sin anunciar.

## Pendiente
- Una dieta sin comidas con alternativa en la que se guarde «Sin leche» y «Sin café» sin desmarcar nada volverá a proponer el café con leche (el esquema no distingue «sin elegir» de «sin nada»).
- Con 2–4 semanas la pantalla es larga (una tarjeta por almuerzo y cena, como pide el plan).
- «Elige una por día» sería más exacto como «una por comida».

## Despliegue
Fusionar. La migración `diet_choices` ya está en producción.
