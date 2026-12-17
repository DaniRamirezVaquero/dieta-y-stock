# Mejoras antes de la 1.0

Análisis de vectores de mejora de toda la app hecho el 10-12-2026, cruzado contra la PRD y las 26 notas para no repetir lo ya planeado, y revisado el 11-12-2026 contra `master` (tras la revisión de pendientes y el cierre de la ola M). Dani decidió el 11-12-2026 guardar todo aquí y atenderlo antes de la 1.0. El 12-12-2026 se añadió la auditoría de desincronizaciones de toda la app (sección propia al final, detalle en `docs/Auditoria_desincronizaciones_2026-12-12.md`). Ese mismo día se añadió también la auditoría UI/UX (sección propia, detalle en `docs/Auditoria_ui_ux_2026-12-12.md`).

**Cómo usar este documento:** es una lista de candidatos, no fases de la PRD todavía. Cuando se atienda uno, primero se verifica contra el código y la PRD actuales (puede haber quedado cubierto por una fase posterior), y si sigue vivo se escribe en la PRD como fase nueva con el siguiente número libre, siguiendo el formato de las demás. Al cerrarlo, se marca aquí con la fecha y la fase o PR que lo resolvió. El análisis no se pudo comprobar contra los datos de producción, así que lo que dependa de eso hay que mirarlo al atenderlo.

Tamaños como en la PRD: N1 pequeño, N2 mediano, N3 grande.

## Los 12 más fuertes

### 1. En «Plan» se elige a ciegas (N2)
Cambiar una opción no enseña gramos, macros ni kcal de esa opción: hay que guardar, ir a «Hoy» y volver para ver si cuadra. Propuesta: vista previa por opción reutilizando `computeDayPortions` (gramos de las principales y macros del día con esa opción), sin guardar nada hasta elegir.

### 2. «Repasar» no deja corregir la cantidad de lo que va por envase (N1)
Si la app dice 7 briks y hay 6, solo se puede poner «Se acabó»; no hay −/+ ni campo de cantidad para lo que va por envase. Propuesta: −/+ y cantidad editable también en envases. Relacionado con la 49 (multipacks): mirarlo junto.

### 3. La lista pierde en silencio las necesidades de un alimento borrado (N1)
Si una necesidad de la compra apunta a un alimento sin ficha en el catálogo, desaparece de la lista sin aviso y la lista parece completa. Propuesta: la fila se queda con un aviso («alimento borrado: revisa esta necesidad») en vez de desaparecer. Relacionado con la 34 (necesidad y producto).

### 4. El ticket usa el paso de compra como peso de unidad (N1)
Una línea «2 UND» sin unidad de compra definida se pre-rellena con el paso de compra (p. ej. 100 g) y se puede confirmar sin revisar, metiendo gramos inventados en el stock. Propuesta: si no se conoce el peso de la unidad, dejar el campo vacío y pedirlo, nunca rellenarlo con el paso.

### 5. Borrar un alimento o plato en uso no avisa de dónde se usa (N2)
El borrado es directo: el plato queda con un ingrediente con nombre vacío o la opción de la dieta apunta a un plato inexistente. Propuesta: antes de borrar, enseñar dónde se usa (platos, opciones de dieta, stock) y pedir confirmación con esa lista; o bloquear el borrado mientras esté en uso.

### 6. En la importación, los conflictos entre trozos se resuelven en silencio (N2)
Si Gemini declara el mismo alimento o plato en dos trozos con macros distintos, gana el primero sin avisar. Propuesta: detectar declaraciones repetidas con datos distintos y enseñarlas en la revisión para elegir, como el resto de conflictos de la importación.

### 7. Nadie comprueba que las kcal cuadren con los macros de un alimento nuevo (N1)
Unos macros inventados por Gemini al importar (300 kcal con macros que suman 90) pasan y se guardan sin señal. Propuesta: aviso en la revisión cuando las kcal no cuadren con proteína/hidratos/grasa (reutilizar la comprobación que ya exista, tipo `kcalMismatch`), sin bloquear: solo señalar. El punto 21 es el mismo agujero por la vía de Open Food Facts; se pueden atender juntos.

### 8. «Copiar semana» pierde en silencio las opciones personales (N1)
Copia solo la opción de la casa; si un día comes distinto a tu pareja, esas elecciones personales no se copian y el mensaje no avisa. Propuesta: copiar también las opciones por persona, o avisar de que no se copian.

### 9. La ficha de cocina tiene pasos de texto plano (N2; la parte de solo lectura, N1)
Sin cantidades por paso, sin duración y sin orden paralelo (cuándo empezar la pasta respecto a la salsa), justo lo que se exige en las recetas. Propuesta: cantidades de cada ingrediente dentro de su paso y, en preparaciones en paralelo, el momento exacto de empezar cada una. Relacionado con la 53 (recetas fit) y con el punto 25.

### 10. Sin aviso de platos duplicados o parecidos en la biblioteca (N1)
Para alimentos sí hay aviso de parecidos; para platos no, y un plato creado a mano puede duplicar uno existente sin que nadie lo note. Relevante para la duda del kebab (¿se editó el plato que usa la dieta o un duplicado?). Propuesta: el mismo aviso de parecidos al crear o renombrar un plato. Relacionado con la 53 (partir platos combinados en producción).

### 11. La sincronización de Health Connect falla en silencio (N1)
«Salud» solo enseña «Última vez: …» sin avisar aunque lleve días sin sincronizar, y el objetivo cae al nivel de actividad fijo sin que te enteres. Propuesta: aviso de antigüedad cuando la última sincronización pase de un umbral (p. ej. 48 h) y señal visible cuando el objetivo se calcula con el nivel fijo por falta de datos.

### 12. «Dónde guardar» caduca al día siguiente de la compra (N1)
Si compras por la tarde y no colocas esa noche, al día siguiente dice «No hay nada que guardar» y los envases quedan en la ubicación por defecto sin proponerse otra vez. Propuesta: seguir proponiendo lo comprado sin colocar hasta que se coloque o se descarte, no solo el día de la compra.

## Otros 16

| # | Mejora | Tamaño | Nota |
|---|--------|--------|------|
| 13 | El «Máximo por ración» del alimento solo existe para proteínas, aunque los hidratos también lo necesitan | N1 | La 52 puso topes de hidratos por grupo; verificar si el campo por alimento sigue sin existir para hidratos |
| 14 | El reparto al descongelar ignora qué envase está abierto, contra la regla de la app de gastar primero lo abierto | N1 | Misma zona que la 54 (peso del congelador) |
| 15 | El ticket agrupa por descripción truncada y puede fusionar dos productos distintos en una línea | N2 | |
| 16 | El sexo viene preseleccionado «Mujer» en el formulario de perfil nuevo; si no se toca, el basal sale mal (≈166 kcal de diferencia en Mifflin) | N1 | Dejarlo sin preseleccionar y obligar a elegir |
| 17 | Los pasos de Health Connect se piden y se guardan, pero nunca se enseñan ni se usan | N1 | Enseñarlos (p. ej. en «Progreso», 43) o dejar de pedirlos |
| 18 | El objetivo en «Más» parece vigente aunque esté caducado o calculado con actividad insuficiente | N1 | Señalar su antigüedad y con qué datos se calculó; la 43 propone ajustes de kcal |
| 19 | Las notas de las medidas se guardan pero no se ven en ningún sitio | N1 | Enseñarlas en el historial; mirar al hacer la 43 |
| 20 | `MAX_SLOTS = 120` es menos que los 140 huecos de una dieta de 4 semanas (4 × 7 × 5 comidas) | N1 | Subir el tope o quitarlo si no protege de nada |
| 21 | Los macros de Open Food Facts por EAN entran sin comprobar que las kcal cuadren | N1 | Mismo arreglo que el punto 7 |
| 22 | Cambiar un alimento en la dieta recarga la lista de la compra entera | N1 | Recalcular solo lo afectado |
| 23 | «Hoy» recalcula sin memoizar en cada render | N1 | Memoizar el cálculo del día |
| 24 | En la vista «Casa», la hora de cada comida es solo la de quien mira | N1 | Enseñar la hora de cada persona o ninguna si difieren |
| 25 | La ficha de cocina enseña el mismo alimento como principal en un plato y fijo en otro como dos líneas sin sumar | N1 | Sumar por alimento en la ficha; junto al punto 9 |
| 26 | La tira de días de «Plan» no marca los días sin dieta o con comidas que faltan | N1 | Marca visible en la tira |
| 27 | Sin aviso «sin conexión»: la app solo funciona con conexión (decidido) pero no lo dice cuando se pierde | N1 | Solo el aviso; el modo offline sigue descartado |
| 28 | La descripción del canal de notificaciones de Android quedó desactualizada tras la 39/39b | N1 | Verificar si la 47 ya lo dejó al día |

## Auditoría de desincronizaciones (12-12-2026)

Auditoría de toda la app buscando el patrón del caso detectado ese día: la barra de proteína de «Hoy» contaba la estimación del almuerzo libre pendiente (plan 148 g) y el aviso de previsión la excluía («te quedarás en 87 g», objetivo 155 g). Dos partes que miran lo mismo con referencias distintas, por haberse construido en fases distintas. Resultado: **30 desincronizaciones confirmadas** con evidencia de código de ambos lados y una veintena de riesgos latentes. Los motores centrales suelen ser únicos; las divergencias viven en los bordes: qué inputs recibe cada consumidor, qué exclusiones aplica cada aviso y definiciones reimplementadas en SQL/Deno o en la pantalla de al lado.

El detalle completo, con ficheros de ambos lados, ejemplos y qué ya cubren las fases pendientes, está en `docs/Auditoria_desincronizaciones_2026-12-12.md`. Como el resto de este documento, son candidatos: al atender uno, verificar primero contra el código y la PRD actuales.

Gravedad: **P** = se ve en pantalla / contradicción visible · **S** = afecta a compra, stock o a lo que se apunta · **I** = solo interno.

| # | Hallazgo | Grav. | Previsto |
|---|---|---|---|
| 1 | Previsión de proteína excluye la libre/fuera pendiente; la barra/proyección la incluye (tres referencias para la misma comida) | P, S | Prompt dado hoy; sin fase |
| 2 | `confirmStarted` usa la hora por defecto, no el horario personal: libre/fuera cuenta como comida a otra hora de la pintada y de la auto-confirmación | P, S | ✅ Atendido 12-12-2026 |
| 3 | Descongelar se apaga con *cualquier* cantidad fuera del congelador, no con la que cubre la necesidad (cliente y SQL) | P, S | ✅ Atendido 12-12-2026 (cliente y SQL, migración `thaw_coverage`; la 61 sigue siendo el culillo) |
| 4 | Los gramos que se suben para avisos ignoran platos preparados y confirmaciones por persona: avisos de descongelar falsos o que desaparecen para los dos | P, S | No |
| 5 | Comensales de la olla: los macros reparten entre quien no come (o sin objetivo); la ficha y la compra cuentan otra población | P, S | No |
| 6 | Lo añadido a mano (batido añadido, alimento proteico) no existe para la compra ni para `meal_needs`: se descuenta al confirmar pero no se compra | S | No |
| 7 | Estimación de fuera/libre con otra fórmula que la parte que el motor reserva a esa comida | P | No |
| 8 | Necesidad de una tanda atribuida al día de comer, pero se cocina y se gasta el día de cocinar: la compra llega corta sin verse | S | No |
| 9 | Lista de una semana futura descuenta el stock de hoy sin descontar lo que se comerá antes | S | No |
| 10 | «Hay / no hay» sin fila: tres definiciones (app: no hay; SQL: no falta; MCP: invisible) | P, S | No |
| 11 | Alimentos hay/no hay con gramos fantasma del ticket que nadie gasta y Stock enseña dos veces | P, S | No |
| 12 | Tandas: raciones y frontera nevera/congelador calculadas de dos maneras (Plan vs confirmación) | P, S | ✅ Atendido 12-12-2026 solo la frontera nevera/congelador (`storageForServing`); las raciones calculadas de dos maneras siguen abiertas |
| 13 | Actividad medida: se mezclan dos definiciones de kcal activas en la misma media, y la tarjeta de Health Connect usa otra | P | Parcial: mejora 11, fase 43 |
| 14 | Kcal guardadas pueden contradecir los macros y cada vía de entrada aplica una política distinta (manual guarda, IA descarta en silencio) | P, S | Mejoras 7 y 21 (parcial) |
| 15 | Alimento con macros parciales: callejón sin salida (tres definiciones de «tiene macros») | P | No |
| 16 | Avisos de stock de una comida no saben de tandas cocinadas ni de cobertura por preparados | P | No |
| 17 | El «pack» de la asignación/culillo no es el pack del resto de la app (ignora el envase de Mercadona) | P, S | ✅ Atendido 12-12-2026 |
| 18 | En «weekly», el sobrante de stock pasa a la semana siguiente pero el sobrante comprado no: se compra de más | S | ✅ Atendido 12-12-2026 |
| 19 | Extras de compra: desaparecen en silencio si hay stock, semana equivocada en alcance dieta, sin pack de Mercadona | P, S | Parcial: fase 55b |
| 20 | «Dónde guardar» propone según el primer uso del plan, no según el primer uso que esa compra cubre | S | Mejora 12 (parcial) |
| 21 | Tres definiciones de «unidad de compra/pack» según la pantalla | P, S | Parcial: fases 34/49/55 |
| 22 | Dieta vigente: `dietTimeline` ignora `firstMeal`; el menú no (compra trata la dieta nueva como vigente antes de que sirva comidas) | S | No |
| 23 | Copiar semana reescribe el pasado; «toda la semana» y la compra no | P, S | Mejora 8 (parcial) |
| 24 | Opciones marcadas en almuerzo/cena: el editor asume una, el resolutor admite varias (guardar elecciones borra opciones) | P | No |
| 25 | Turno de opciones ligeras anclado al inicio de la dieta, no a la rotación ni a las ocurrencias del bloque | P, S | No |
| 26 | Sustitución de alimento con redondeo propio que ignora paso por categoría, unidad y rango | P, S | No |
| 27 | Límites de porción asimétricos: el mínimo del plato se pierde; las unidades pueden salir del rango | P | Mejora 13 (parcial) |
| 28 | Mismo alimento, distinto significado dentro de un plato y como alimento suelto (rol, `countsKcal`, rango se pierden al partir) | S | Fase 53 (sin prueba de equivalencia) |
| 29 | Unidad de ración/compra referenciada por nombre al guardar, aunque el resto usa IDs | S | No (la 55 no lo exige) |
| 30 | MCP: `planificado` puede no cuadrar con la previsión ni con la suma de comidas; confirmaciones huérfanas cuentan en «comido» pero no se ven; `mi_perfil` no permite reproducir el objetivo | P (agente) | No |

Además, un paquete de **avisos de proteína con puertas y umbrales distintos** (mismo cálculo, tres puertas; umbral según estado del batido y comida que quede; tres tolerancias 5,5 %/10 %/20 %) que se detalla en el hallazgo 1 del informe.

**Riesgo latente mayor:** el despliegue del MCP es manual y sin huella de versión. Hoy da las mismas cifras porque importa `src/lib`; tras el primer cambio de cálculo sin `npm run mcp:deploy`, divergirá en silencio y ni Claude ni Muse podrán detectarlo. Propuesta: desplegar en CI al fusionar a master, o incluir el hash del commit en la respuesta y un test que compare con el repo.

Otros riesgos latentes a tener presentes: las fotos `meal_defaults`/`meal_needs` que sube la app para auto-confirmación y notificaciones no se invalidan si el plan cambia desde otro móvil; constantes y textos duplicados entre TS, SQL y Deno hoy coincidentes a base de comentarios «si cambias uno, cambia el otro»; ~~`dietFor`/`slotFor` duplicados ya con desempate distinto~~ (✅ atendido 12-12-2026: queda `dietForMeal`/`slotFor` en `dayMenu.ts`); constantes repetidas en TS (`KCAL_PER_G`, días de la semana en cinco ficheros, tolerancias y redondeos en varios sitios). El informe lista los 18 con propuesta para cada uno.

**Limitación de la auditoría:** GitHub devolvió HTTP 429 a mitad de dos de los cinco frentes. Quedan sin revisar directamente, entre otros: estimación IA de comida fuera y su relación con `AWAY_FACTOR`, `shakeDose`, proteína semanal, `activity.ts`, rangos de plato/comida, consumidores en páginas/componentes (donde puede haber cifras calculadas en pantalla), Mercadona/Open Food Facts/ticket, ficha de cocina y hoja de nevera. Esos conceptos no deben darse por «sin hallazgos»; conviene una segunda pasada.

**Prioridad propuesta:**

1. Arreglos de una línea o casi: pack del culillo (17), sobrante comprado en `leftover` (18), frontera `fridgeDays` compartida (12), borrar `dietFor`/`slotFor` duplicados. ✅ Los cuatro, el 12-12-2026.
2. Mismo patrón del caso de hoy, visibles a diario: previsión desde `projectedDay` (1, prompt ya dado a un agente el 12-12-2026), hora de confirmación personal (2, ✅ 12-12-2026), fórmula de estimación fuera/libre desde el motor (7).
3. Avisos que faltan o sobran cada día: cobertura de descongelar por cantidades (3, ✅ 12-12-2026) y mismos inputs de `computeNeeds` para avisos (4), avisos sin cobertura (16), hay/no hay sin fila (10).
4. Compra corta o de más sin verse: comensales de olla (5), añadidos a mano (6), atribución de tandas (8), lista futura (9), extras (19).
5. Antes de que el MCP empiece a mentir: despliegue en CI o huella de versión y que sus cifras cuadren entre sí (30).
6. De fondo, al tocar cada zona: fuente única de comensales, de cobertura fuera del congelador, de tolerancias, de completitud de macros, de componente de comida (antes de la 53) y de identidad de unidad (con la 55).

## Auditoría UI/UX (12-12-2026)

Auditoría de experiencia de usuario de toda la app pedida por Dani el 12-12-2026: flujos demasiado complicados, cosas con demasiados toques y cosas que no se ven bien. Resultado: **74 hallazgos, 14 de gravedad alta**, sin repetir lo ya planeado en la PRD y en este backlog. La app está bien construida por dentro (objetivos táctiles de 44 px, foco cuidado, deshacer donde existe), pero se repiten tres patrones: lo frecuente está enterrado (bajo scroll, en menús o a dos pantallas), guardar/confirmar vive al final en sitios donde ya existe `StickySaveBar`, y el deshacer es inconsistente.

El detalle completo, por gravedad y con propuesta pequeña para cada hallazgo, está en `docs/Auditoria_ui_ux_2026-12-12.md`. Como el resto de este documento, son candidatos: al atender uno, verificar primero contra el código y la PRD actuales.

**Gravedad alta:**

| # | Hallazgo | Dónde | Estado |
|---|---|---|---|
| 1 | Confirmar tal cual obliga a cambiar de pantalla y recorrer el formulario entero; podría ser 1 toque con deshacer | Hoy | ✅ Atendido 12-12-2026 |
| 2 | El aviso de proteína baja sale tres veces en la misma pantalla | Hoy | ✅ Atendido 12-12-2026 |
| 3 | En «Casa» los paneles por persona viven en media pantalla y se leen mal | Hoy | Pendiente |
| 4 | Las acciones de semana (copiar, fuera varios días) están enterradas bajo el día entero | Plan | Pendiente |
| 5 | No hay forma de ver la semana de un vistazo sin tocar los 7 días | Plan | Pendiente |
| 6 | En el súper solo marca la casilla, no la fila | Compra | ✅ Atendido 12-12-2026 |
| 7 | Corregir la cantidad exige descubrir el gesto de deslizar | Compra | ✅ Atendido 12-12-2026 |
| 8 | Aviso flotante en cada producto marcado, tapando la lista | Compra | ✅ Atendido 12-12-2026 |
| 9 | «Dónde guardar»: acceso al final y pantalla larguísima sin guardar fijo | Compra | Pendiente |
| 10 | En Repaso la cantidad solo se corrige a pasos (~15 toques), no se puede escribir | Stock | Pendiente |
| 11 | Las acciones frecuentes de stock están a dos pantallas | Stock | Pendiente |
| 12 | El editor de plato muestra todos los ingredientes desplegados siempre | Catálogo | Pendiente |
| 13 | El papel del ingrediente no se deduce del alimento elegido | Catálogo | Pendiente |
| 14 | Al cambiar de pantalla se hereda la posición de scroll (sin `ScrollRestoration`) | Navegación | ✅ Atendido 12-12-2026 |

**Prioridad propuesta:**

1. Una línea o casi: `ScrollRestoration`; no resetear el ajuste % al tocar el objetivo ya elegido (hoy tocar «Perder grasa» devuelve el −25 % a −20 % sin avisar); persistir «Mi día/Casa»; prellenar «1» paquete al añadir stock; conservar el día al cambiar de semana en Plan. ✅ Los cinco, el 12-12-2026.
2. El camino diario: confirmar directo desde la tarjeta con deshacer, saltar comida en 1 toque, aviso de proteína una sola vez, paneles de Casa legibles. ✅ Los tres primeros, el 12-12-2026; quedan los paneles de Casa.
3. En el súper y al llegar a casa: tocar la fila marca, tocar la cantidad edita, sin aviso por marca, «Dónde guardar» agrupado con guardar fijo. ✅ Fila, cantidad y avisos, el 12-12-2026; queda «Dónde guardar».
4. Ritual semanal: acciones de semana arriba en Plan y vista de semana de un vistazo.
5. Stock sin excavación: cifra editable en Repaso, acciones rápidas en fila, ingredientes plegables y papel deducido.
6. Consistencia de fondo: un criterio de guardado y deshacer en toda la app, errores en español, carga/error con reintento en todas las pantallas, recuperar contraseña.

## Descartado en el análisis por ya estar planeado o decidido

Para no volver a proponerlo: las fases pendientes de la PRD (26, 34, 42, 43, 45, 48–50, 53–55b, 57, 58 a 11-12-2026) ya cubren su zona; el modo offline está decidido en contra (solo el aviso del punto 27); la báscula de casa no es fuente de composición corporal y los % de grasa de las dos básculas nunca se mezclan; partir los platos combinados lo hace un agente de Claude, no Gemini al importar ni Dani a mano; ante la duda de si algo es comprado o casero se pregunta a Dani (las albóndigas son caseras). Fuera de alcance explícito: precios y coste total de la compra, y control de caducidades fuera del MVP.
