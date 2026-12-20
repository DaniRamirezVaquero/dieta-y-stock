# Auditoría UI/UX — 12-12-2026

**Qué se buscaba.** Problemas de experiencia de usuario en toda la app: flujos demasiado complicados, cosas que requieren demasiados toques pudiendo requerir menos, y cosas que no se ven bien. Pedida por usuario 1 el 12-12-2026, después de la auditoría de desincronizaciones del mismo día.

**Método.** Cinco frentes en paralelo sobre `master` (solo lectura): A) Hoy y confirmación; B) Plan y dieta; C) Compra; D) Stock, Repaso y catálogo; E) navegación, Más, perfil y patrones transversales. Cada hallazgo tiene evidencia de código (fichero/componente) y propuesta pequeña. Lo ya planeado en PRD o backlog se marca «ya previsto» y no cuenta como hallazgo nuevo. Sin cortes de GitHub esta vez.

**Resultado en una frase.** 74 hallazgos (14 de gravedad alta). La app está bien construida por dentro (objetivos táctiles de 44 px, foco cuidado, deshacer donde existe, textos claros), pero paga tres patrones repetidos: **las acciones frecuentes están enterradas** (bajo scroll, en menús o a dos pantallas), **guardar/confirmar vive al final** en sitios donde ya existe barra fija, y **el deshacer es inconsistente** (en unos sitios existe, en otros se pide confirmación de algo reversible y en otros no hay vuelta atrás).

---

## Gravedad alta (14)

### Hoy y confirmación
1. **Confirmar tal cual obliga a cambiar de pantalla y recorrer el formulario completo.** «He comido esto» no confirma, navega al formulario donde el botón está al final tras personas, «otra cosa», stock, tanda y congelar. El camino feliz (90 %) paga el coste del caso complejo: 2 toques + carga + scroll. Propuesta: confirmar directo desde la tarjeta con aviso flotante y Deshacer; «Revisar antes» como enlace secundario. Toques: 2 + scroll → 1. La fase 45 prevé botón fijo y logística plegada, pero no elimina el cambio de pantalla.
2. **El aviso de proteína baja sale tres veces en la misma pantalla** (fila flotante de pendientes, enlace bajo las barras y tarjeta accionable en la comida). Solo uno tiene el botón útil. Propuesta: dejar la tarjeta accionable y el fragmento flotante; quitar el enlace del resumen.
3. **En «Casa», los paneles por persona viven en media pantalla** (`grid-cols-2`): nombres y cantidades bajan de línea, «Mover a la merienda» a 13 px en dos líneas, botón «Batido · 25 g» sin verbo. Es la vista que más se mira y la que peor se lee. Propuesta: paneles apilados a ancho completo o cantidad bajo el nombre y botón con verbo («+ Batido 25 g»).

### Plan y dieta
4. **Las acciones de semana están enterradas bajo el día entero.** Tras las 5 comidas van «Fuera varios días», reglas, «Semana de la dieta» y «Copiar de otra semana» (el ritual semanal, lo último de la página), cuatro botones idénticos cuyo estado abierto se persiste. Propuesta: bloque «Semana» con filas tipo lista bajo la tira de días. Toques: scroll completo + 3 → 3 sin scroll.
5. **No hay forma de ver la semana de un vistazo.** Plan muestra un solo día; revisar la semana son 7 toques y memorizar. La hoja de nevera es lo más parecido, pero se entra por un icono de impresora sin etiqueta. Propuesta: resumen de semana compacto (día → almuerzo/cena). Toques: 7 → 1.

### Compra
6. **Solo marca la casilla; tocar el resto de la fila no hace nada.** Zona táctil de 44 px a la izquierda; en el súper, con una mano, hay que apuntar a un objetivo pequeño. Propuesta: tocar cualquier parte de la fila marca/desmarca.
7. **Corregir la cantidad exige descubrir el gesto.** Deslizar → «Ajustar» → teclear → «Comprado»: 4 gestos, el primero invisible tras la pista inicial. Propuesta: tocar la cantidad abre el editor. Toques: 4 → 2.
8. **Aviso flotante en cada producto marcado.** Cada marca enseña «X, comprado · Deshacer» 6 s sobre la lista y la fila baja a «Comprado» perdiendo su pasillo. En 30 productos es un aviso casi permanente. Propuesta: sin aviso por marca (desmarcar tocando de nuevo ya cubre el error) y valorar fila tachada en su sitio hasta salir.
9. **«Dónde guardar»: acceso al final de todo y pantalla larguísima.** El botón va tras tiendas, «Comprado» y «Ya lo tienes»; dentro, cada producto lleva su selector completo y «Guardar» está al final sin barra fija, aunque `StickySaveBar` ya existe. Propuesta: acceso visible, agrupar por destino propuesto y guardar fijo. Toques: recorrer N tarjetas → 1 si todo está bien propuesto.

### Stock, Repaso y catálogo
10. **En Repaso la cantidad solo se corrige a pasos, no se puede escribir.** Corregir 1.080 g a 340 g son ~15 toques de −/+. Propuesta: tocar la cifra abre campo numérico en la fila. Toques: ~15 → 3.
11. **Las acciones frecuentes de stock están enterradas dos pantallas.** Marcar abierto, mover a la nevera o corregir cantidad: Stock → ficha alimento → ficha envase → acción (4 toques, 2 cargas), mientras presencia y Compra sí tienen acción en fila. Propuesta: acciones rápidas en la fila según sitio/estado. Toques: 4 → 1-2.
12. **El editor de plato muestra todos los ingredientes desplegados siempre.** Un plato de 8 ingredientes es un scroll larguísimo sin ver el conjunto. Propuesta: fila resumen plegable por ingrediente («Pollo · Principal · 150-250 g»).
13. **El papel del ingrediente no se deduce del alimento elegido.** Eliges pechuga (categoría proteína) y el papel queda el que hubiera; la app solo avisa si no cuadra. Propuesta: proponer papel según categoría si no se ha tocado.

### Navegación y patrones
14. **Al cambiar de pantalla se hereda la posición de scroll.** No hay `ScrollRestoration`: tocas una fila en una lista larga y la ficha se abre a media página, sin ver el título. Propuesta: `<ScrollRestoration />` en el layout. Una línea, arregla todas las pantallas.

---

## Gravedad media

### Hoy y confirmación
- **Corregir una confirmación está escondido en el «⋯»**: 4-5 toques para corregir un gramo. Tocar la fila confirmada de la persona debería abrir su edición. Toques: 4-5 → 2.
- **Deshacer pide confirmación de algo reversible**: menú → Deshacer → pregunta → Deshacer. Directo con aviso y rehacer. Toques: 3 → 2.
- **Saltarse una comida es el camino más largo de los frecuentes**: enlace de texto → formulario → píldora «Saltada» → bajar → guardar (4 toques + scroll para decir «no comí»). Acción directa desde la tarjeta. Toques: → 1.
- **Las barras no se leen sin leyenda**: comido sólido, plan rayado y zona del objetivo solo se explican al lector de pantalla. Usuario 1 ya se confundió con estas marcas. Cifra «plan 148 g» junto a cada macro y leyenda la primera vez.
- **«Ver ficha» compite con confirmar**: botón ancho completo justo encima de «He comido esto»; el frecuente es el segundo. Enlace con icono junto al título.
- **El bloque de estimación fuera/libre ofrece demasiadas vías a la vez** (textarea, Calcular, Escribir kcal, foto con Gemini, píldoras a ojo). «Calcular» clara y el resto tras «Otras formas» plegado.
- **Dos modelos de guardado en la comida libre**: la píldora de tamaño guarda al instante y descarta la estimación calculada sin aviso; la estimación escrita exige botón. Avisar o deshacer.
- **Navegar de día es solo flecha a flecha**: revisar hace una semana son 7 toques; «Volver a hoy» empuja el contenido. Chip «Hoy» junto a las flechas o mini calendario al tocar la fecha.
- **Corregir cantidades es solo teclado**: campo por alimento, teclear y cerrar teclado. Steppers −/+ de paso corto junto al campo.
- **«Mi día / Casa» no se recuerda**: vive solo en la URL; cada apertura en frío vuelve al defecto. Persistir la última elección.

### Plan y dieta
- **Cambiar de semana pierde el día que estabas mirando**: viernes → semana siguiente aterriza en lunes. Conservar el día de la semana. Toques: 2 → 1.
- **La tira de días no dice nada de cada día**: solo marca hoy. Días sin dieta es la mejora 26 (ya prevista); cambios y ausencias no están en ninguna parte. Segundo indicador mínimo.
- **«Para toda la semana» tiene peso de acción principal en cada tarjeta** y se ejecuta sin confirmación ni deshacer, reescribiendo hasta 7 días; «Igual para los dos» sí tiene Deshacer. Bajarlo a acción secundaria con Deshacer.
- **«Distinta para cada uno» triplica la tarjeta**: lista completa de opciones tres veces (casa, usuario 1, usuario 2); con 4 opciones, 12 radios. Colapsar la casa a línea resumen cuando está abierto.
- **En una comida libre no se puede marcar «fuera»**: la tarjeta es solo texto, sin checkboxes ni acciones, ocupando lo mismo que las demás. Mantener «fuera» o fila compacta.
- **Marcar ausencia de varios días es un formulario largo** (6-8 toques + scroll, sin atajos) y «Quitar ausencias» comparte formulario sin confirmación. Atajos de rango y separar quitar.
- **Copiar semana sin vista previa ni deshacer** (perder opciones personales en silencio ya es la mejora 8). Mensaje con Deshacer tras copiar.

### Compra
- **El editor de la fila mezcla el súper con la casa y el catálogo**: cantidad, unidad, dónde se guarda (se vuelve a preguntar en «Dónde guardar»), dónde se compra y «Cambiar este alimento en la dieta», acción global destructiva a un toque de ajustar gramos. Editor corto en el lineal.
- **Añadir algo en mitad del súper te saca de tu sitio**: el «+» no es fijo y el panel empuja la lista; paso previo Comida/De casa siempre en Comida. Botón flotante con hoja inferior y recordar pestaña.
- **Añadir comida: cantidad por defecto «1» y teclado para todo** (si la unidad es gramos, propone 1 g). Defecto un envase y botones −/+.
- **Producto de casa: un toque lo añade sin vuelta atrás visible**; tocar otra vez lo vuelve a añadir. Fila «En la lista» deshabilitada o segundo toque quita.
- **El pliegue de tiendas se recuerda entre compras**: si pliegas Mercadona, la siguiente compra parece vacía. No recordar pliegue con pendientes.
- **No se ve cuánto queda de un vistazo**: «Llevas X de Y» pequeño y desaparece al bajar; existe `ProgressBar` sin usar. Cabecera fija compacta con progreso.
- **Ticket: guardar al final y «Ya conocidas» ocupando pantalla** sin barra fija; las ignoradas sí van plegadas. Plegar conocidas y guardar fijo con recuento. (Foto del ticket de papel sería fase aparte.)

### Stock, Repaso y catálogo
- **Añadir al stock es de uno en uno y te echa a la lista**: guardar compra sin ticket repite el flujo por producto. «Añadir y seguir» conservando sitio. Toques: ~6 → ~3 por producto extra.
- **La cantidad nace vacía aunque se conoce el paquete**: prellenar «1» cuando la unidad es el paquete.
- **QuickFoodForm ni es rápido, ni tiene guardar fijo, ni protege la salida**: reutiliza el formulario completo, guardar al final sin `StickySaveBar` y «Volver» pierde las macros sin confirmar. Barra fija + `LeaveGuard`; modo reducido nombre+macros a medio plazo.
- **En Repaso no se sabe qué ya has repasado**: fila revisada y correcta se ve igual que sin mirar; sin progreso. Toque «Está bien» que atenúa y contador «12 de 40».
- **La búsqueda de Stock y Repaso se recuerda entre sesiones** (la de Alimentos decidió no persistirla): volver días después muestra lista filtrada sin entender por qué. No persistir o chip «Filtrando por…».
- **Desde la ficha de un envase, «Atrás» no vuelve a la ficha del alimento**: corregir varios envases obliga a buscar otra vez. Mismo mecanismo `origin` que `FoodFormPage`.
- **Sin deshacer en acciones de envase, pero sí en «hay/no hay»**: mover, abrir, corregir y «Se acabó» son definitivos; presencia ofrece deshacer. Deshacer en aviso flotante para las reversibles.
- **Catálogo menos escaneable que Stock e inconsistente**: Alimentos sin foto (Stock sí), buscador de Platos no fijo, duplicar/borrar exige entrar en ficha. Miniatura, buscador fijo, duplicar desde la fila.

### Navegación, Más y perfil
- **Tres patrones de guardado conviviendo y salir del perfil pierde cambios sin avisar**: botón con barra fija, autoguardado sin botón y botón en tarjeta en la misma zona; `ProfileForm` no usa `LeaveGuard` y el «Guardado.» de Avisos queda fuera de pantalla. Criterio único: ajustes pequeños con autoguardado y aviso flotante; formularios grandes con botón y guarda de salida.
- **Cambiar el objetivo borra el ajuste % sin avisar**: tocar «Perder grasa» ya seleccionado devuelve el −25 % de Navidad a −20 % en silencio. No resetear si es el mismo objetivo; conservar y ofrecer el defecto como texto.
- **El perfil no tiene puerta propia y «Avisos» está bajo «Sesión»**: se entra tocando el panel de objetivo, que no dice «Perfil». Fila explícita «Mi perfil» y sección «Ajustes».
- **«Más» mezcla lo de una vez con lo de siempre**: código de invitación, margen y renombrar casa ocupan la primera pantalla. Plegar Casa o subpantalla.
- **Perfil: página única larguísima y las medidas al final**: añadir medida, lo más frecuente, exige pasar dos formularios; histórico completo sin límite ni cabeceras de columna. Botón de nueva medida en cabecera y lista recortada a 10. (La fase 43 aliviará esto.)
- **Carga y error inconsistentes entre pantallas**: el patrón bueno existe (Avisos/Hoy con reintento); Perfil pinta en blanco y Más usa esqueletos y errores sin botón. Aplicar el patrón bueno en todas.
- **Errores crudos del servidor en pantalla**: `error.message` de Supabase en inglés al guardar perfil, horario, medidas, casa y avisos. Mapa de errores en español como el de auth.
- **Sin recuperar contraseña**: si usuario 1 o usuario 2 la pierden, no hay salida en la app. Enlace y flujo de restablecimiento.
- **Ninguna pestaña marcada en Pendientes, confirmar y ficha**: la barra inferior se queda sin activo justo en las pantallas diarias. Mapear esas rutas a «Hoy».
- **Formulario de perfil con todo desplegado, incluido un campo que no hace nada** («Proteína mínima», solo referencia). Pliegue «Ajuste fino» con resumen.

---

## Gravedad baja

- Hoy: comida libre marcada sin cambio de estado visual; nota «manda la pauta de tu nutricionista» repetida en cada confirmación; el título del plato salta al abrir la tarjeta.
- Plan: acciones secundarias a 13 px pegadas entre sí; «Semana de la dieta» se elige a ciegas sin decir qué trae cada semana.
- Compra: controles de semana y alcance siempre visibles en el súper (un toque accidental recarga la lista); unidad de la cantidad en letra pequeña gris que se parte en dos líneas; fila «hay/no hay» con semántica de casilla confusa.
- Stock/catálogo: cabecera con tres iconos sin texto que se confunden; «Días en nevera» visible aunque el plato no sea de tanda; pasos de receta sin reordenar; título truncado con toque invisible para desplegar; hint «a ojo» repetido en cada fila de Repaso.
- Navegación: volver atrás con tres aspectos distintos; Sexo y Objetivo sin etiqueta visible; margen de compra en Más con etiqueta que hay que descifrar; onboarding que acaba en un Hoy vacío sin orden de puesta en marcha; textos diminutos (nav 11 px, chips 10,5 px) y tamaños de botón de 24-28 px por debajo de los 44 px que respeta el resto.

## Patrones que se repiten entre frentes

1. **Lo frecuente, enterrado**: acciones de semana bajo el día entero (Plan), «Dónde guardar» al final (Compra), acciones de stock a dos pantallas (Stock), perfil sin puerta y medidas al final (Más), corregir confirmación en el «⋯» y saltar comida como camino más largo (Hoy).
2. **Guardar al final sin barra fija donde ya existe**: «Dónde guardar», ticket, QuickFoodForm. La app ya tiene `StickySaveBar` y usuario 1 pidió guardar fijo en formularios largos; falta aplicarlo en estos tres.
3. **Deshacer inconsistente**: existe y bien (añadir/quitar en Hoy, «Igual para los dos», presencia), se pide confirmación de lo reversible (deshacer comida), o no hay vuelta atrás («Para toda la semana», copiar semana, acciones de envase, producto de casa añadido).
4. **Estado recordado que confunde, y al revés**: pliegues de Plan y Compra y búsqueda de Stock se recuerdan entre sesiones y esconden cosas; «Mi día/Casa» no se recuerda y obliga a tocar en cada apertura.
5. **Avisos que compiten**: proteína baja tres veces en Hoy; aviso flotante en cada producto marcado en Compra.
6. **Tocar la fila no hace lo esperado**: en Compra solo marca la casilla; en Repaso la cifra no se puede escribir; corregir cantidades es solo teclado en Hoy y en Compra.

## Ya previsto, no es hallazgo nuevo

Fase 45 (confirmar más claro: botón fijo, logística plegada, sin duplicar «¿Cómo fue?», cantidades primero); 48 comida puntual; 50 bloque de estimación desde 30 min antes, aceptado; 34 necesidad/producto; 42 «esta vez no lo compro»; 42/49/54/55/55b en Compra y Stock; 53 platos sueltos/fit; 57 marca e icono; 43 progreso; 59 lector nutricionista; 60 objetivo calculado; 62 etapas; mejoras 1 (Plan elige a ciegas), 8 (copiar pierde opciones), 16 (sexo preseleccionado), 26 (tira sin marcar días sin dieta), 27 (aviso sin conexión). Dirección visual «Táper»/«Huerta» vinculante; rotación a vertical y «hay/no hay» a propósito.

## Bien resuelto

Objetivos táctiles de 44 px consistentes y foco que no se pierde al plegar, marcar o mover el batido; deshacer con aviso flotante donde existe; tarjeta de «Ahora» abierta con scroll automático; estados de comida bien diferenciados; elegir opción en Plan en 1 toque con guardado optimista; marca optimista en Compra con agrupación por pasillos y foto para reconocer en el lineal; borrador de Repaso con bloqueo de salida y secciones por urgencia; propuestas automáticas al crear alimento; pantalla de Avisos entera; estados vacíos con explicación; contraste de la paleta Huerta en claro y oscuro.

## Prioridad propuesta

1. **Una línea o casi**: `ScrollRestoration` (14); no resetear el ajuste % al tocar el objetivo ya elegido; persistir «Mi día/Casa»; prellenar «1» paquete al añadir stock; conservar el día al cambiar de semana en Plan.
2. **El camino diario**: confirmar directo desde la tarjeta con deshacer (1), saltar comida en 1 toque, aviso de proteína una sola vez (2), paneles de Casa legibles (3).
3. **En el súper y al llegar a casa**: tocar la fila marca (6), tocar la cantidad edita (7), sin aviso por marca (8), «Dónde guardar» agrupado con guardar fijo (9).
4. **Ritual semanal**: acciones de semana arriba en Plan (4) y vista de semana de un vistazo (5).
5. **Stock sin excavación**: cifra editable en Repaso (10), acciones rápidas en fila (11), ingredientes plegables y papel deducido (12, 13).
6. **Consistencia de fondo**: un criterio de guardado y deshacer en toda la app, errores en español, carga/error con reintento en todas las pantallas, recuperar contraseña.

*Informe generado el 12-12-2026 a partir de cinco auditorías parciales sobre `master`. Solo lectura: no se ha escrito nada en el repo ni en la PRD.*
