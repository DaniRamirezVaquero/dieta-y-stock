# Auditoría UX del flujo de importación de dieta — 13-12-2026

Revisión del código de `master` (pantalla `ImportDietPage`, proveedor `AutoImportProvider`,
componentes de `src/pages/diets/import/`, «Elige tus opciones» y la lógica de
`dietProblems`/`dietPayload`/`dietChoices`), cruzada contra la PRD,
`docs/Mejoras_antes_de_la_1_0.md` y `docs/Auditoria_ui_ux_2026-12-12.md` (esta última no
cubrió la importación: ningún hallazgo de aquí repite los suyos).

Contexto de uso que manda: usuario 1 importa cada ~2 semanas con el catálogo ya maduro. El flujo
está muy trabajado para la primera importación (catálogo vacío, 70 alimentos nuevos) y menos
para el caso quincenal, donde casi todo ya existe y lo que duele es perder trabajo, no poder
comprobar qué ha entendido Gemini y repetir decisiones ya tomadas la quincena anterior.

Tamaños como en la PRD: N1 pequeño, N2 mediano, N3 grande.

## Impacto alto

### A1. El trabajo de revisión se pierde sin aviso (N2)

- **Dónde:** `ImportDietPage.tsx` (el borrador vive solo en estado; solo el texto pegado se
  guarda en `sessionStorage`), `ReviewStep.tsx` («Volver a pegar»).
- **Qué pasa:** todo lo resuelto en la revisión (problemas, «usar otro», ediciones de platos
  y alimentos, vigencia) desaparece si se recarga, se cierra la app o se sale a otra pantalla
  y se vuelve. Peor: «Volver a pegar» y pulsar «Revisar dieta» regenera el borrador desde el
  texto y tira los cambios sin decirlo. En «Elige tus opciones» sí hay confirmación al salir
  con cambios (`useDietChoices` + `LeaveConfirm`); en la revisión, que es donde más trabajo
  hay, no hay ni aviso. Ídem durante la espera de Gemini: recargar o cerrar abandona la
  importación (`AutoImportProvider`) y el cupo ya consumido no vuelve; el texto «no cierres
  la app» es la única protección.
- **Propuesta mínima:** persistir el borrador de revisión (localStorage, con fecha y texto
  origen) y ofrecer «Seguir con la revisión que dejaste» al volver; como mínimo inmediato,
  confirmación al salir/volver a pegar con cambios y aviso de que se rehace. Para la espera,
  guardar el `jobId` y reenganchar el sondeo al recargar (el trabajo ya vive en base de datos).

### A2. No se puede comprobar el menú importado antes de guardar (N2)

- **Dónde:** `ReviewStep.tsx`, sección «Comidas».
- **Qué pasa:** la revisión enseña platos y alimentos nuevos, pero del menú solo un resumen
  críptico por comida («Almuerzo · 7 días · 2 libres»). No hay forma de ver qué ha entendido
  Gemini día a día: un día cambiado, una opción perdida, una comida marcada libre que no lo
  era o una alternativa mal asignada solo se descubren después de guardar, elegir opciones e
  ir a «Plan»/«Hoy», cuando corregir ya es editar la dieta guardada o reimportar (con cupo).
  Es la comprobación que un usuario quincenal más necesita y la única que no puede hacer.
- **Propuesta mínima:** vista previa plegable de solo lectura en la revisión: semana → día →
  comida → opciones (nombre basta), reutilizando la presentación de la ficha de dieta
  (`DietSchedule`). Sin edición: solo mirar.

### A3. «Guardar dieta (faltan N)» no dice qué falta ni dónde (N1)

- **Dónde:** `ReviewStep.tsx` (botón), `dietProblems.ts` (`pendingCount`),
  `dietPayload.ts`, `ImportDietPage.handleSave`.
- **Qué pasa:** el contador mezcla cuatro cosas distintas (nombres sin resolver, alimentos
  sin datos, platos sin completar, unidades sin gramos) en un solo número. El botón sigue
  activo y al pulsarlo sale **un** error cada vez; solo tres campos llevan el foco a su
  sección (`problems`, `newFoods`, `newUnits`): nombre, fecha de inicio, platos y huecos de
  comida dejan el error en el pie fijo y a buscar. La fecha de inicio duplicada («ya tienes
  una dieta que empieza ese día») solo se descubre al final, tras toda la revisión.
- **Propuesta mínima:** resumen de pendientes por sección encima del botón, cada uno tocable
  y llevando a su sección; validar la vigencia (fecha duplicada, nombre) en línea al
  escribirla; llevar el foco también en el resto de errores.

### A4. Entrar a importar está escondido para algo quincenal (N1)

- **Dónde:** `DietsPage.tsx` (botón «+» solo icono), navegación «Más › Dietas».
- **Qué pasa:** importar es la tarea que se repite cada dos semanas y exige tres toques por
  una ruta que no se adivina («Más», «Dietas», un «+» sin texto que podría ser cualquier
  cosa). En «Plan», donde se ve que la dieta se acaba, no hay acceso. (usuario 1 lo señaló él
  mismo el 13-12-2026.)
- **Propuesta mínima:** botón con texto «Importar dieta» en «Plan» (y/o en la cabecera de
  «Dietas» en vez del icono solo).

### A5. La vigencia no se puede corregir tras guardar (N2)

- **Dónde:** `ReviewStep.tsx` («Vigencia»: nombre, «Empieza el», «Primera comida», semanas);
  `DietDetailPage.tsx` solo enseña la vigencia y ofrece borrar.
- **Qué pasa:** si al guardar la fecha o la primera comida quedan mal (fácil: el valor por
  defecto es cena si ya había dieta, sin explicar por qué), la única salida es borrar la
  dieta y reimportarla entera, gastando otra vez cupo de Gemini y repitiendo la revisión.
  (Señalado por usuario 1 el 13-12-2026; verificado en la ficha: no hay edición de vigencia.)
- **Propuesta mínima:** editar nombre/fecha/primera comida desde la ficha de la dieta, con
  las mismas validaciones del guardado (fecha no duplicada) y aviso si mueve comidas ya
  confirmadas.

### A6. La espera de Gemini informa en «trozos», no en tiempo ni en fases (N1)

- **Dónde:** `UploadCard.tsx`, `ImportStatusBar.tsx`, `AutoImportProvider.tsx`.
- **Qué pasa:** el progreso es «3 de 7» sin decir qué es un trozo; el total cambia sobre la
  marcha (primero el esquema, luego un trozo por semana, luego el complemento), así que el
  contador puede ir hacia atrás en proporción. «Esperando respuesta…» no distingue entre
  ritmo de llamadas, reintento por 429/503 o Gemini lento. El texto promete «1–3 min» pero
  el tope real es 10 min (`MAX_JOB_MS`): si se pasa de 3, el usuario no sabe si va mal.
  Cancelar no pide confirmación y quema el cupo ya usado. Tampoco se enseña el nombre del
  archivo elegido: no se puede comprobar que era el PDF correcto hasta ver la revisión.
- **Propuesta mínima:** fases en lenguaje de usuario («Leyendo el documento», «Semana 1»,
  «Semana 2», «Completando platos y alimentos»), tiempo transcurrido, nombre del archivo, y
  confirmación al cancelar («se pierde lo avanzado y el cupo usado»).

### A7. Si Gemini falla a mitad, se pierde todo lo avanzado (N2)

- **Dónde:** `AutoImportProvider.tsx` (`failWith`), `UploadCard.tsx` (estado `failed`),
  `dietImportJob.ts` (mensajes).
- **Qué pasa:** un fallo en un trozo esencial (cupo agotado en la semana 2, por ejemplo)
  descarta los trozos ya buenos y manda al copiar/pegar completo: copiar el prompt entero
  con catálogo, ir a otra IA, pegar el JSON. Solo el fallo al unir deja el JSON parcial en
  «Pega la respuesta». Además el botón de reintento dice «Elegir otro archivo» aunque el
  archivo era bueno y el fallo fue de cupo: obliga a reseleccionar el mismo archivo, y en
  mensajes de cupo («prueba mañana») invita a reintentar ya. Los mensajes en sí están bien
  redactados; el problema es el coste de la salida.
- **Propuesta mínima:** conservar los trozos buenos y reintentar solo los que faltan cuando
  vuelva el cupo (el trabajo ya persiste en base de datos); botón «Reintentar con el mismo
  archivo» cuando el fallo no es del archivo, y sin botón de reintento inmediato si es cupo
  diario.

### A8. Cada quincena se repiten decisiones ya tomadas (N2)

- **Dónde:** `dietChoices.ts` (`slotMarks`), `DietChoicesPage.tsx`, `DrinkReview.tsx`.
- **Qué pasa:** «Elige tus opciones» parte de cero en cada dieta: en desayuno/media
  mañana/merienda quedan **todas** las opciones marcadas (se turnan), en almuerzo/cena la
  primera. Si usuario 1 guarda sin tocar, la compra pide de todo un poco; si toca, repite las
  mismas elecciones de la quincena anterior. El café con leche sí hereda de la dieta
  anterior (`fetchLatestDrink`), demostrando que el patrón existe; las opciones no.
- **Propuesta mínima:** pre-marcar por coincidencia con la dieta anterior (mismo plato/
  opción por nombre) y decirlo («como en la dieta anterior»); lo nuevo queda como ahora.

### A9. Guardar la dieta obliga a otro paso completo aunque no haya nada que decidir (N1)

- **Dónde:** `ImportDietPage.handleSave` → `dietChoicesPath`; `ChoicesFooter.tsx`.
- **Qué pasa:** tras «Guardar dieta» siempre se aterriza en «Elige tus opciones» y hay que
  pulsar «Guardar opciones» para fijar incluso las propuestas por defecto; solo entonces
  aparecen «Ir al plan» y las tandas. Son dos guardados para una sola tarea mental, y si se
  sale tras el primero, la dieta queda con comidas «sin guardar» que luego avisan en esa
  pantalla. No hay «dejarlo como está propuesto» desde la revisión.
- **Propuesta mínima:** si no hay alternativas que exijan elección (o aceptando las
  propuestas), botón en la revisión «Guardar y dejar las opciones propuestas» que encadene
  ambos guardados; mantener «Elige tus opciones» para quien quiera afinar.

## Impacto medio

### M1. «Para resolver» no dice dónde aparece cada nombre ni deja crear (N1)

- **Dónde:** `ProblemsPanel.tsx`.
- **Qué pasa:** cada problema es un desplegable «Plato «X»» / «Alimento «Y»» sin contexto:
  no se sabe en qué comida o día aparece, ni si es un error de Gemini o algo nuevo de
  verdad. Solo se puede elegir algo existente; si lo correcto es crear, hay que salir del
  panel y buscar otra vía. Tampoco se preselecciona el parecido más probable (en alimentos
  nuevos sí hay botón «Usar X»).
- **Propuesta mínima:** contexto bajo cada nombre («Cena del jueves, semana 1»), parecido
  sugerido como primera opción/botón, y «Crear nuevo» en el propio desplegable.

### M2. Los platos nuevos no se pliegan como los alimentos listos (N1)

- **Dónde:** `ReviewStep.tsx` («Platos nuevos»), frente a `NewFoodsSection.tsx`.
- **Qué pasa:** los alimentos listos van plegados tras «Ver los N listos», pero cada plato
  nuevo es una tarjeta completa aunque esté perfecto; con varios platos la revisión se hace
  un muro y los que piden atención (badge de aviso) se pierden entre los buenos. El resumen
  de la tarjeta solo enseña principales: para ver el resto hay que entrar plato a plato.
- **Propuesta mínima:** mismo patrón que alimentos: «Por revisar» primero y listos plegados;
  o desplegar ingredientes en la propia tarjeta.

### M3. «Completar los datos» es otro viaje manual dentro de la revisión (N1)

- **Dónde:** `FoodDataCard.tsx`, `useFoodDataCard.ts`.
- **Qué pasa:** cuando faltan macros/unidades hay que acordarse de pulsar «Completar con
  Gemini» (otra petición, con su espera de hasta un minuto y su posible fallo de cupo) o
  hacer el ritual copiar prompt → otra IA → pegar respuesta. Si se olvida, el guardado lo
  bloquea al final (ver A3). Tras completar, «Revisar los alimentos» lleva al primero y el
  resto se revisa uno a uno sin poder aceptar el lote.
- **Propuesta mínima:** lanzar la petición automáticamente al llegar a la revisión si hay
  datos que completar (es una llamada y el usuario ya gastó cupo en importar), o al menos
  recordarlo en el resumen de pendientes de A3; «Aceptar los propuestos» en bloque.

### M4. Secciones informativas al final que no se pueden tocar ni se entienden (N1)

- **Dónde:** `GroupedReview.tsx`, `DrinkReview.tsx`, sección «Lo que lleva «o»» y «Comidas»
  en `ReviewStep.tsx`.
- **Qué pasa:** genéricos, alternativas y café con leche se enseñan al final de una pantalla
  larga, sin acción posible, con textos que remiten a un después difuso («Al guardar eliges
  cuál coméis», «Al guardar puedes cambiarlo» — en realidad es en la pantalla siguiente).
  Quien no conoce el interior no sabe si tiene que hacer algo con eso. La sección «De tu
  biblioteca» es una ristra de nombres separados por «·» imposible de escanear.
- **Propuesta mínima:** juntarlas en un «Así queda» plegado con una línea por tema y texto
  que diga dónde se cambia («se elige en el paso siguiente»); biblioteca como lista o
  contador con despliegue.

### M5. Unidades nuevas sin referencia para juzgar los gramos (N1)

- **Dónde:** `NewUnitsReview.tsx`.
- **Qué pasa:** campos «Tostada de Pan integral (g)» con la estimación de la IA y la consigna
  «comprueba cuánto pesa cada una», sin ninguna referencia (ni rango típico ni dónde se usa).
  Si se deja a 0 o mal, el error solo sale al guardar. Es una decisión que la app podría
  tomar sola en la mayoría de casos y señalar solo las dudosas.
- **Propuesta mínima:** marcar solo las que se salgan de un rango razonable para su tipo y
  plegar el resto como «propuestas por la IA»; error en línea al salir del campo.

### M6. Editores de plato/alimento: salir descarta y el parecido se decide a ciegas (N1)

- **Dónde:** `NewDishEditor.tsx`, `NewFoodEditor.tsx`.
- **Qué pasa:** «Volver a la revisión» descarta los cambios del editor sin aviso. Los botones
  de parecidos se desmarcan pulsándolos otra vez, un gesto que nadie descubre. En alimentos,
  «Usar X» desde la lista (en `NewFoodsSection`) solo ofrece el primer parecido y sin
  comparar macros; para ver el segundo hay que entrar en la ficha. Crear un alimento desde
  un plato es una sub-sub-vista: tres niveles de profundidad con el mismo «volver».
- **Propuesta mínima:** aviso al salir con cambios (mismo patrón que «Elige tus opciones»),
  macros en el botón de parecido, y hasta 2-3 parecidos en la fila.

### M7. El respaldo copiar/pegar es un ritual con JSON a la vista (N1)

- **Dónde:** `PasteStep.tsx`.
- **Qué pasa:** textarea gigante con el JSON, errores de plantilla en lenguaje de esquema
  (aunque con botón «Copiar errores», que está bien), «Revisar dieta» activo con el campo
  vacío, y el aviso «Copiado» que desaparece. Es el camino de emergencia cuando Gemini
  falla: llega el usuario ya frustrado y se le pide el procedimiento más técnico de la app.
  El texto pegado sobrevive en `sessionStorage`, pero si se cierra la pestaña se pierde
  también (y con él, la respuesta de la IA externa).
- **Propuesta mínima:** deshabilitar «Revisar dieta» sin texto, guardar el texto en
  localStorage, y al pegar detectar JSON válido y ofrecer revisar directamente.

### M8. Subida: sin arrastrar, sin foto y sin memoria del último archivo (N1)

- **Dónde:** `UploadCard.tsx`, `documentText.ts`.
- **Qué pasa:** solo PDF/Word por selector de archivo; un PDF escaneado manda a copiar/pegar
  («Gemini, que lee imágenes» — pero el prompt manual tampoco acepta la foto dentro de la
  app). En escritorio no hay arrastrar y soltar. Cada quincena se vuelve a navegar hasta el
  archivo sin que la app recuerde la carpeta ni ofrezca «el mismo de la otra vez» (no puede
  por permisos, pero sí puede decir el nombre del último importado para reconocerlo).
- **Propuesta mínima:** arrastrar y soltar en la tarjeta; enseñar nombre/fecha de la última
  dieta importada como referencia; valorar foto del papel vía Gemini en el mismo flujo.

### M9. Valores por defecto de vigencia sin explicar (N1)

- **Dónde:** `dietImport.ts` (`buildImportDraft`), `ReviewStep.tsx` («Vigencia»).
- **Qué pasa:** la fecha sale de `defaultDietStart` y la primera comida es cena si ya había
  dieta, desayuno si no; nada en pantalla dice por qué ni qué pasa con el día de transición
  más allá de una pista pequeña. Cambiar «Semanas» a menos de las que trae la dieta no avisa
  hasta el error de guardado («amplíala a N semanas»). El nombre automático «Dieta del …»
  rara vez es el que se quiere y se edita cada vez.
- **Propuesta mínima:** una línea bajo Vigencia («Empieza el lunes 15 en la cena; el resto
  del lunes sigue con la dieta anterior»), aviso en línea al bajar semanas, y nombre
  propuesto con el rango («15 dic – 28 dic»).

### M10. La franja de estado no se puede descartar ni avisa al terminar (N1)

- **Dónde:** `ImportStatusBar.tsx`.
- **Qué pasa:** si la importación falla y el usuario está en otra pantalla, la franja de error
  se queda fija hasta entrar a verla; no hay forma de descartarla. Si termina bien mientras
  hace otra cosa, solo cambia la franja: sin aviso sonoro/vibración ni notificación, fácil
  no enterarse y seguir esperando. El mensaje de error va recortado a dos líneas.
- **Propuesta mínima:** botón de descartar en el error; notificación local al terminar
  (la app ya tiene notificaciones) o al menos vibración si está en primer plano.

## Impacto bajo

- **B1.** «Sube la dieta» / «Con copiar y pegar» como títulos: el segundo suena a apaño; en
  el estado normal ocupa media pantalla para algo que casi nunca se usa. Plegarlo en un
  enlace «¿Gemini no puede? Hazlo a mano» (N1).
- **B2.** En la revisión, «Volver a pegar» es mentira cuando se vino de subir el PDF: no se
  pegó nada. «Volver» a secas, o «Cambiar de archivo» (N1).
- **B3.** `ProblemsPanel` y otros avisos repiten el contador en título y en texto («Para
  resolver (3)» + «Hay 3 nombres…»): ruido visual en una pantalla ya larga (N1).
- **B4.** «Cambiados por otro» / «Usan otro alimento» ocupan tarjetas completas por cada
  cambio ya resuelto; bastaría una línea plegada con deshacer (N1).
- **B5.** En «Elige tus opciones», las semanas plegadas recuerdan su estado por dieta pero la
  primera abierta es la primera con pendientes: al volver a una dieta ya elegida puede abrir
  una semana distinta de la que se dejó (N1).
- **B6.** El botón «Completar con Gemini» y el de subir no dicen cuánto cupo queda hoy; el
  usuario descubre el cupo agotado fallando (N1, si la función puede devolver el resto).

## Ya apuntado en backlog/PRD (no repetir)

- **Conflictos entre trozos resueltos en silencio** (mismo alimento/plato declarado dos
  veces con datos distintos): backlog punto 6 (N2).
- **Kcal que no cuadran con los macros** en alimentos nuevos de Gemini: backlog punto 7
  (N1), junto al 21 de Open Food Facts.
- **`MAX_SLOTS = 120`** menor que una dieta de 4 semanas: backlog punto 20 (N1).
- **Partir platos combinados y que la importación no los vuelva a unir**: fase 53 pendiente.
- **Buscador único** para los desplegables de problemas/parecidos: fase 55 ya completa;
  verificar que `SearchSelect` de la importación es ese buscador y no una variante.
- La auditoría UI/UX del 12-12-2026 no cubrió importación; sus patrones (acciones frecuentes
  enterradas, guardar al fondo, deshacer inconsistente) sí se repiten aquí: A4, A9 y M6 son
  la versión importación de esos patrones.

## Lo que ya está bien (no tocar)

- Mensajes de fallo de Gemini claros y con salida («usa copiar y pegar»), y el respaldo se
  abre solo al fallar, con salto directo a la sección.
- La importación sigue en segundo plano al cambiar de pantalla, con franja de estado.
- Alimentos listos plegados, parecidos con «Usar X» y deshacer, foco que vuelve a la fila
  editada, y «Elige tus opciones» con confirmación al salir con cambios.
- El complemento final (recetas y datos que faltan) es opcional y su fallo no bloquea.
- Café con leche heredado de la dieta anterior y visible antes de guardar.

## Orden sugerido si se convierte en fase/prompt

1. A1 + A3 (no perder trabajo y saber qué falta): es lo que convierte un fallo en
   «reimportar todo» en un tropiezo menor. N2 en conjunto.
2. A2 (ver el menú antes de guardar): la comprobación que hoy no existe. N2.
3. A4 + A5 (entrada visible y vigencia editable): fricción quincenal pura, señalada por
   usuario 1. N1 + N2.
4. A8 + A9 (heredar opciones y un solo guardado): el caso quincenal feliz pasa a ser
   subir → revisar lo nuevo → guardar. N2.
5. A6 + A7 (espera y fallo con salida barata). N1 + N2.
