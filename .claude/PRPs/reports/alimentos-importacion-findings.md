# Hallazgos: alimentos que faltan en la importación (fase 15)

Consolidación de la critique de diseño (subsesión B, `/impeccable critique` a 390 px en claro y oscuro) y de la revisión de código (subsesión C, `/code-review high`). Los duplicados están unidos y cada hallazgo de código se ha comprobado contra el código. Este fichero es **solo de lectura** para la subsesión de fixes.

## Aplicar

### Código

1. **[HIGH] El trozo `foods` puede tumbar la importación** — `src/import/AutoImportProvider.tsx:104-107`. `launch` llama a `failWith` con cualquier `{ kind: 'error' }` de `runChunk`, también en el trozo `foods`. Pasa con el cupo de Flash Lite agotado, con el tope por casa, con el máximo de intentos o con la migración aplicada antes que la función. **Arreglo**: si `current.memo[step.chunkId].spec.kind === 'foods'`, no llames a `failWith`; marca el trozo como resuelto sin parte (por ejemplo `current.foodsSkipped.add(chunkId)`, que `nextSteps` trate como hecho y vacío) para que se una sin él. **Test**: `runChunk` → `{ kind: 'error' }` en el trozo `foods` → la importación acaba en `ready`.
2. **[MEDIUM] Fila `foods` sin memo bloquea la importación 10 min** — `AutoImportProvider.tsx:141` y `src/lib/dietImportRun.ts`. Una fila `foods` que no se encuentra en `added.data` se queda sin memo: `nextSteps` la salta y `done` nunca llega a `total`. **Arreglo**: en `nextSteps`, una fila `foods` sin memo cuenta como hecha y vacía. **Test** en `dietImportRun.test.ts`.
3. **[MEDIUM] Deshacer «usar otro» pierde la unidad original** — `src/lib/dietProblems.ts:334` (`moveRefs`). Al deshacer, la unidad se mapea desde el alimento sustituto: si allí se resolvió a gramos, «1 taza» de Avena vuelve como 1 g sin avisar. Además mueve referencias por clave sin comprobar que sigan en el sustituto. **Arreglo**: guardar en `FoodReplacement` la unidad original de cada clave (`unitName` en elementos, `unitId` o el nombre en ingredientes) y restaurarla al deshacer; mover solo las referencias que sigan en `replacement.foodId` (o en su cadena). **Test**: usar otro → resolver la unidad a gramos → deshacer → vuelve «taza».
4. **[MEDIUM] Duplicado por plural en «-ces»** — `src/lib/foodNames.ts:11`. Hoy «dulces» da «dulz» y «dulce» da «dulce», así que «Pimientos dulces» no casa con «Pimiento dulce» y se guarda duplicado. **Arreglo**: cambia la regla para que las dos formas lleguen a la misma raíz: palabra acabada en `ces` → quitar `es`; en `ce` → quitar `e`; en `z` → cambiar por `c`. Con eso, nueces/nuez → `nuec`, dulces/dulce → `dulc` y maíz → `maic`. **Tests**: «dulces»/«dulce», «nueces»/«nuez», «Pimientos dulces»/«Pimiento dulce»; repasa los casos «no junta» existentes.
5. **[LOW] Editor en cadena A→B→C** — `src/pages/diets/import/NewFoodEditor.tsx:62`. El editor de A guarda B como elegido, pero B no está en las opciones (está reemplazado): el select muestra «Crear A» y el botón no hace nada. Además, elegir «Crear» deshace en el acto aunque luego se pulse Volver. **Arreglo**: al abrir, seguir la cadena hasta el destino final (o incluir el destino entre las opciones); deshacer solo al pulsar el botón, no al cambiar el select.
6. **[LOW] Fallo al releer el catálogo tras cargarlo** — `src/pages/diets/ImportDietPage.tsx:149`. Si la RPC va bien pero `fetchFoods`/`fetchDishes` fallan, dice «No hemos podido cargar el catálogo» aunque ya está en el servidor. **Arreglo**: separar los dos casos («Ya está cargado, pero no hemos podido leerlo. Vuelve a intentarlo.») y que reintentar solo relea.
7. **[LOW] Comprobación de gramos duplicada** — `src/lib/dietChunks.ts:113`. Exporta `isGramName` de `dietImport.ts` y úsala en `undeclaredFoods`.

### Diseño (critique)

8. **[P1] Se corta el destino en «Usan otro alimento»** — `src/pages/diets/import/NewFoodsSection.tsx:31` y `:128`. «Queso fresco batido → Queso fresco b…». **Arreglo**: dos líneas: el nombre de la dieta como título y «Usa: X» debajo (`text-label`, `line-clamp-2`), sin `truncate` en esa fila.
9. **[P1] Aceptar un parecido cuesta 4 toques** — `NewFoodsSection.tsx:87`. **Arreglo**: en las filas con parecido, un botón de 44 px **debajo** de la fila, dentro de la misma Card y no anidado en el botón de la fila: «Usar Pechuga de pollo», que llame a `useOtherFood` con el primer parecido. En «Usan otro alimento», un botón «Deshacer» de 44 px. La fila sigue abriendo la ficha. El badge «Parecido: X» desaparece de esas filas, porque el botón ya lo dice.
10. **[P2] Dos avisos calabaza apilados en la revisión con catálogo vacío** — `StarterCatalogCard.tsx:17` y `ReviewStep.tsx:98-99`. **Arreglo**: con el catálogo vacío, la tarjeta de carga es el único aviso: `ProblemsPanel` no muestra su párrafo de aviso, solo el título y los selects.
11. **[P2] La pérdida de cambios al reemparejar pesa como una nota** — `REMATCH_HINT` en `ImportDietPage.tsx` y `StarterCatalogCard.tsx:24`. **Arreglo**: dentro del aviso, en `text-body`, no en muted de 12,5 px.
12. **[P2] Dos primarios en el paso 1 con catálogo vacío** — `StarterCatalogCard.tsx:28` y `UploadCard`. **Arreglo**: con el catálogo vacío, «Elegir PDF o Word» pasa a `variant="outline"`. La tarjeta dice cuánto carga y que se edita luego: «**Tu catálogo está vacío.** Carga los 191 alimentos y 5 platos de tu dieta y la importación los reconocerá por su nombre. Luego puedes cambiarlos.» Voz (P3): sustituye «la IA usa sus nombres».
13. **[P2] El badge «Sin datos» se repite en todas las filas** — `NewFoodsSection.tsx:86`. **Arreglo**: «Sin datos» va como texto en la línea de macros (`text-label text-muted-foreground`). El badge `warning` se queda solo para «Revisa los datos» (datos presentes pero no válidos). El aviso de la sección sigue con la cifra.
14. **[P2] Tipo, tienda y ubicación por defecto sin aviso** — `NewFoodEditor.tsx:33`. **Arreglo**: en los alimentos con `origin: 'missing'`, una pista sobre los campos: «Comprueba el tipo, la tienda y la ubicación: los hemos puesto por defecto.» Si `createMissingFoods` dedujo la categoría, la pista solo nombra tienda y ubicación.
15. **[P2] Ficha redundante y parecidos escondidos en el select** — `NewFoodEditor.tsx:49-56` y `:86-94`. **Arreglo**: etiqueta «¿Es uno que ya tienes?»; los parecidos (hasta 3) como botones de 44 px encima del select; en el select, los alimentos nuevos de la importación con «(nuevo)»; quita el subtítulo del `PageHeader` si el nombre ya está en el campo Nombre.
16. **[P2] «Usar este» no dice cuál ni lo enseña** — `NewFoodEditor.tsx:95-101`. **Arreglo**: botón «Usar <nombre>» y, encima, una tarjeta con el elegido: nombre, kcal y macros (`tabular-nums`).
17. **[P3] Plural roto** — `NewFoodsSection.tsx:106`. «Ver los 1 listos» → con 1: «Ver el listo» / «Ocultar el listo».
18. **[P3] Ritmo de los subtítulos** — `NewFoodsSection.tsx:77` y `:125`. `mt-3` en cada h3 («18 px encima, 8 debajo») y `text-body font-[650]` en lugar de label muted.
19. **[P3] Aviso anidado dentro de una Card y `role="status"` en texto estático** — `StarterCatalogCard.tsx:16-17`. **Arreglo**: la tarjeta es el propio Aviso (`bg-warning-soft`, `rounded-card`), con el botón dentro; quita `role="status"` (solo `role="alert"` en el error).

## Anotar

- **Falsos positivos de «Parecido»** (critique P3): «Pollo a la plancha» sugiere «Alitas de pollo» con la misma puntuación (0,5) que «Pechuga de pollo». Subir el umbral quitaría también el caso bueno. Como el parecido nunca se preselecciona y el botón dice el nombre, se acepta. Los nuevos de la importación siguen entre los candidatos (sirven para juntar duplicados) y van marcados «(nuevo)» (punto 15).
- **Test inestable**: «con la dieta ya importada entra directa en la revisión» falló una vez con la suite completa (foco bajo carga). Vigilarlo.
- **Trozo `foods` sin probar contra la función real** ni contra Gemini: se prueba tras desplegar.
- **«Pez»/«peces»** y otras palabras de 3 letras no se singularizan (`MIN_SINGULAR_LENGTH`): aceptado.
- **Cuentas de prueba locales** creadas por la critique: `critique15@demo.test` («Casa Critique») y `vacio@demo.test`. Solo en Supabase local; desaparecen con `db:reset`.
- **E2E de notificaciones**: necesita `VITE_VAPID_PUBLIC_KEY` en `.env.local`; no es de esta fase.

## Comprobado sin problemas (revisión)

- **RLS**: no se puede insertar un trozo en otra casa (política de miembro y FK compuesta `(household_id, job_id)`).
- **Migración**: el nombre de la restricción es el que genera Postgres.
- **Despliegue**: el orden migración → función → cliente es correcto; el único riesgo es el del punto 1.
- **Trozo `foods`**: la cadena de modelos es outline → reserva, sin `thinking`, y `foodsNeeded` sale una sola vez.
- **Reemplazos**: las cadenas A→B→C se deshacen bien y tienen tests (salvo la unidad, punto 3).
- **Duplicados**: no se duplica ningún alimento del catálogo al guardar, salvo el caso «-ces» (punto 4).
