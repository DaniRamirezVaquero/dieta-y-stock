# Hallazgos: fase 17 «Lo que falta, en la misma importación»

Fuentes:
- **Revisión de código** (Opus, `/code-review high`): 0 CRITICAL, 0 HIGH, 4 MEDIUM, 7 LOW. Confirma que el complemento se pide una sola vez y es opcional, que el volcado no pisa nada y que la RLS de `diet_import_jobs` aísla por casa.
- **Dos critiques de diseño** (Sonnet, a 390 px en claro y oscuro):
  - Una en vivo, que no pudo ver los dos éxitos con Gemini porque la base local compartida tiene el esquema de otra rama.
  - Otra estática, sobre el código y las capturas.

Se han unido los duplicados. Antes de anotarlos se comprobaron en el código el JSON entre vallas (`extractJson` recorta de `{` a `}`), el texto de error de la importación (`CREATE_FAILED` en `dietImportJob.ts:32`) y el efecto sin dependencias de `SuggestDataButton.tsx:34`.

## Aplicar

### Lógica (un test por cada corrección)
1. **JSON entre vallas** (MEDIUM, `src/lib/foodData.ts:124`): una lista ```` ```json [ … ] ``` ```` o con texto delante acaba en «JSON roto» con datos válidos.
   - Arreglo: quitar las vallas y el texto previo y, si el primer carácter útil es `[`, envolverla antes de `readJson`.
   - Test: lista entre vallas y lista con texto delante.
2. **Trabajo perdido al abrir un editor** (MEDIUM, `src/pages/diets/import/FoodDataCard.tsx:38`): al abrir un plato o alimento mientras la tarjeta trabaja, se desmonta `ReviewStep`, se cancela el trabajo y se pierde la petición sin aviso.
   - Arreglo: subir `useFoodDataJob` (y el resumen del resultado) a `ImportDietPage` y pasarlo a la tarjeta, así el trabajo y el resumen sobreviven a abrir y volver. Esto resuelve también el punto 9.
3. **Efecto sin dependencias** (MEDIUM, `src/pages/catalog/SuggestDataButton.tsx:34`, `:32` y `FoodDataCard.tsx:47`): llama a `setState` y a `job.cancel()` en cada render y escribe `latest.current` durante el render (4 avisos de oxlint).
   - Arreglo: el hook acepta callbacks (`start(foods, { onDone, onFail })`) y el resultado se aplica ahí, sin efecto de sondeo. Si se mantiene una ref, se actualiza en un efecto. Lint sin esos avisos.
4. **Fila sin memo** (MEDIUM, `src/lib/foodDataRun.ts:35`): no cuenta como hecha y el conductor espera hasta `MAX_JOB_MS` para acabar en «Gemini no responde».
   - Arreglo: contarla como fallida (o fallar en `start` si un trozo no casa con su fila).
5. **`skipped` demasiado amplio** (LOW, `src/lib/dietImportRun.ts:64`): `isOptional` vuelve opcional cualquier fila de `skipped`.
   - Arreglo: exigir además `kind === 'foods'` o `memo?.spec.complement`. Test: un trozo obligatorio en `skipped` sigue tumbando la importación.
6. **Kcal inventadas** (LOW, `src/lib/foodData.ts:88`): no se contrastan con 4P + 4H + 9G.
   - Arreglo: descartar los macros si `kcalMismatch` (de `nutrition.ts`) los marca.
7. **Detalles de código** (LOW): mover `pendingText` de `FoodDataCard.tsx:16` a `dietFoodData.ts` (rompe el fast refresh); `targetCounts` usa `isBlankMacros` (`dietFoodData.ts:26`); añadir `.catch` a la promesa de `runChunk` en `useFoodDataJob.ts:82`.
8. **Tests que faltan**:
   - tope `MAX_JOB_MS`;
   - tres fallos de consulta seguidos;
   - desmontar con `startImportJob` pendiente (que borre el trabajo creado);
   - la tarjeta no toca un alimento con `replacement`.

### Interfaz
9. **Aviso repetido y lejos** (P1, `FoodDataCard.tsx:93-97`, `NewFoodsSection.tsx:72-85`, `ReviewStep.tsx:127`): el mismo «sin datos» sale en la tarjeta (arriba, encima de «Vigencia»), en el aviso de `NewFoodsSection`, en la fila y en «Guardar (faltan N)».
   - Arreglo: mover la tarjeta justo bajo el título «Alimentos nuevos», dentro de `NewFoodsSection`, como el único aviso con su acción. Mientras la tarjeta esté visible, el aviso naranja de la sección no sale.
10. **Errores que hablan de «importación»** (P1/P2, `SuggestDataButton.tsx:37`, `FoodDataCard.tsx:101-106`): la tarjeta y el botón muestran «No hemos podido preparar la importación».
    - Arreglo: mensaje propio para fallar al crear el trabajo, «No hemos podido pedir los datos. Inténtalo de nuevo o escríbelos tú.». Los mensajes de cupo y de Gemini caído siguen siendo los de `importFailureMessage`.
    - En la tarjeta, el aviso de fallo ofrece además «Copiar el prompt».
11. **Resultado sin forma** (P2, `FoodDataCard.tsx:27, 98-100`):
    - Si se rellena algo: icono `Check` y botón «Revisar los alimentos», que lleva el foco a la sección.
    - Si no se rellena nada: aviso `bg-warning-soft`, «Gemini no ha traído datos de estos alimentos. Puedes pedirlo otra vez o escribirlos tú.».
    - En la fila, etiqueta «Propuesto» en los alimentos que rellenó Gemini, mientras dure el borrador.
12. **Estado «trabajando»** (P2, `FoodDataCard.tsx:98-112`): añadir un `Loader2` con `animate-spin motion-reduce:animate-none`, «Puede tardar hasta un minuto.» y `aria-busy` en la tarjeta.
13. **Modo manual** (P2, `FoodDataCard.tsx:93-97, 135-171`):
    - Descripción propia: «Pídeselos a tu IA y pega aquí lo que te conteste.».
    - Pasos numerados: 1 «Copia el prompt», 2 «Pégalo en tu IA», 3 «Pega aquí su respuesta».
    - El botón pasa a «Copiado» con `Check`.
    - El error se limpia al editar y el textarea se enfoca cuando hay error.
    - El textarea baja a unos 6 renglones.
14. **Botón de la ficha** (P2, `SuggestDataButton.tsx:57-100`):
    - A ancho completo, como «Añadir unidad».
    - Fallo con el mismo estilo de aviso que la tarjeta.
    - Visible también en «Nuevo alimento» sin nombre, deshabilitado y con «Escribe el nombre primero», para que no salte el diseño.
    - Al terminar, el mensaje de confirmación se queda fijo bajo el botón, y el foco va al primer campo rellenado (o al mensaje si solo se rellenaron gramos). Hoy el foco se pierde cuando el botón desaparece.
15. **Privacidad y textos** (P2/P3):
    - Mismo aviso en la tarjeta y en el botón, encima del botón y con peso normal: «Solo se envía el nombre a Gemini (Google). Revisa lo que proponga.».
    - Ayuda del botón: «Gemini propone los macros», más «y los gramos de tus unidades» solo cuando falten.
    - Las acciones secundarias («Prefiero copiar el prompt», «Usar Gemini») pasan a `Button variant="ghost"`.
16. **Doble anuncio al fallar** (P3, `FoodDataCard.tsx:66-68`): en `failed`, no enfocar el título; enfocar el bloque del fallo (el `role="alert"` ya lo anuncia).

## Anotar (no se aplica)
- **El complemento depende del modelo de recetas** (LOW, `dietChunks.ts:186`): lleva los 40 primeros alimentos con ese modelo y el documento. Si falla (cupo del modelo de recetas), se pierden también los datos de esos alimentos. Con platos que faltan y ningún alimento hay 1 petición más que antes. Es la decisión de diseño de la fase: B cubre lo que quede vacío. Se documenta en el informe.
- **Dos `role="status"` en el modo manual** que se anuncian por separado (P3): se resuelve en parte con el punto 13; si no, se deja así.
- **Éxito con Gemini sin verificar en vivo**: los dos éxitos (tarjeta y botón) no se vieron por la base local desfasada. Los cubren el E2E y los tests; la subsesión de fixes los revisará tras `db:reset`.
