# Refinamiento tras el uso real

Cosas vistas al usar la app en el móvil. Se revisan juntas al acabar la quincena de prueba, antes de la fase 13.

## Salud (Health Connect)

- [x] **Ver lo importado.** En «Más › Salud», tras la primera sincronización solo sale «Todo al día»: no hay forma de ver qué hay. Añadir una tarjeta con la media de kcal activas de 7 días, los días con datos y el último día recibido (y la última medida importada). Visto el 15-11-2026. Hecho el 20-11-2026: tarjeta «Lo importado» en Más › Salud (`importedSummary` en `src/lib/healthImported.ts` + `HealthImportedCard`), con la media de kcal activas de la ventana del objetivo, días con datos de 7 (mínimo 4), último día recibido y última medida de `health_connect`; solo lectura, sin migración.
- [x] **Revisar el cálculo con actividad real.** Basal × 1,2 + kcal activas puede contar dos veces parte de la actividad: con tus datos (≈ 761 kcal activas y ≈ 2032 totales de media) la fórmula da unas 250 kcal más que el total que mide el reloj. Comprobar con el objetivo real y valorar usar las kcal totales del reloj o un factor menor. Visto el 15-11-2026. Hecho: basal × 1,1 (`MEASURED_REST_FACTOR`) + kcal activas, comprobado con datos reales el 20-11-2026.

## Interfaz (Android)

- [x] **Chevrón pegado al borde derecho en los campos de hora y fecha.** En Android (app instalada), los `input` de hora o fecha, como la «Hora» de «Descongelar» en Más › Avisos, muestran el chevrón sin margen, pegado al borde derecho del campo. Los `select` se ven bien. En el navegador de escritorio no se nota porque el campo enseña el icono del reloj. Revisar el relleno derecho de los `input type=time` y `type=date` en todas las pantallas, en móvil real (Android) y en 390 px. Visto el 15-11-2026. Hecho el 20-11-2026: `Input` oculta el icono nativo, lo estira para que todo el campo abra el selector y dibuja el suyo (reloj o calendario) con hueco fijo; comprobado en Android real y en 390 px en claro y oscuro.
- [x] **Buscador en los selects de alimentos y platos.** Las listas largas eran `<select>` nativos con todo el catálogo. Ahora son `SearchSelect`, una hoja inferior con buscador. Plan: [buscador-selects.plan.md](plans/completed/buscador-selects.plan.md) · informe: [buscador-selects-report.md](reports/buscador-selects-report.md). Pendiente: probar en el Xiaomi si el teclado tapa la lista. Hecho el 16-11-2026.

## Hoy

- [x] **Abrir «Hoy» enfocando la comida más próxima.** Al entrar, lo primero que se ve son el aviso de comidas por confirmar, los perfiles y las kcal, y hay que bajar hasta la comida que toca. Hacer que la pantalla se abra (o haga scroll) en la comida más cercana a la hora actual, o que esa quede siempre arriba. Visto el 15-11-2026. Hecho el 20-11-2026: al abrir hace scroll (sin animar) a la comida «Ahora» cuando el día y el horario propio están cargados, una vez por día; los avisos van en una fila flotante arriba, así que no se tapan.
- [x] **Contraer las comidas ya resueltas.** Una comida marcada como «comida fuera», saltada o confirmada sigue saliendo como tarjeta grande, aunque lo importante son las próximas. Mostrarla contraída (una línea con su estado) y poder desplegarla para ver el detalle. Visto el 15-11-2026. Hecho el 20-11-2026: las confirmadas salen en una línea (comida, plato, estado por persona y «Faltó…» si faltó algo) con un único botón para desplegar.

## Salirse del plan

La app solo contempla dos casos: se come lo del plan o no se come. En noviembre: dieta desde el 2-11, viaje del 4 al 11 y, al volver, comimos de lo que había en casa sin seguir la dieta. No hay forma de apuntar eso. Visto el 20-11-2026.

- [x] **«Comí en casa, pero otra cosa».** Cuarta opción al confirmar una comida: elegir un plato de la biblioteca, sobras o alimentos del stock con su cantidad. Gasta del stock en el mismo orden que ahora (abiertos → nevera → despensa → congelador) y guarda las kcal y macros reales. Así cuadran a la vez el stock y la ingesta. Visto el 20-11-2026. Va en la fase 20 del PRD (estado nuevo `other`; `confirm_meal` ya acepta líneas libres, no hace falta v2).
- [x] **Resolver varios días de golpe.** Elegir un rango de fechas (p. ej. del 4 al 11) y marcar todas sus comidas como «Fuera», «Saltada» o un estado nuevo, «Sin registrar». Ninguno de los tres toca el stock. «Sin registrar» no cuenta como comida de 0 kcal en las medias (migración si se añade el estado). Tiene que servir hacia atrás, para las comidas pendientes, y hacia delante, como ausencia por rango en «Plan». Incluye marcar un día completo desde «Hoy» con un botón, en vez de comida a comida (visto el 17-11-2026). Visto el 20-11-2026. Hecho: fase S2 del PRD (PR #41).
- [ ] **Revisar la despensa.** Red de seguridad para cuando no se apuntó lo que se comió. Un modo en «Stock» con todo en una lista y botones rápidos de −/+ y «Se acabó», sin entrar en cada ficha. Los cambios se guardan como «consumido», distinto de «tirado» (`set_stock_quantity` con `consume`, que ya existe en el enum). Visto el 20-11-2026. Va en la fase 18 del PRD.
- [x] **Retomar la dieta donde se dejó.** Pausar la dieta entre dos fechas, o retomarla en un día concreto, y que el ciclo se desplace: tras el viaje, el plan saltó a la semana 2 aunque solo se hicieron 2 días de la 1. Con esto, la lista de la compra y los avisos de descongelar vuelven a cuadrar. Incluye elegir a mano en «Plan» qué semana de la dieta se hace en cada semana del calendario (visto el 17-11-2026). Visto el 20-11-2026. Hecho: fase S1 del PRD (PR #33), con cambios de semana por lunes en lugar de pausas.

## Compra

- [x] **Agrupar y oscurecer lo comprado.** En la lista de la compra, los elementos marcados como comprados se oscurecen y pasan a un grupo aparte al final, como en las apps típicas de lista de la compra. Visto el 17-11-2026.

## Avisos

- [x] **No perder el aviso de sacar algo del congelador.** Cuando llega la notificación de pasar algo del congelador a la nevera y se abre la app, el mensaje desaparece: si se toca el aviso sin querer, ya no se sabe qué había que sacar. Mantener visible lo pendiente (por ejemplo, en «Hoy» hasta que se confirme que está sacado). Visto el 17-11-2026. Hecho el 20-11-2026: pantalla «Pendientes» (`/pendientes`, a la que lleva la notificación) con lo que hay que descongelar y «Pasar a la nevera», y fila flotante en «Hoy» desde la hora del aviso de la víspera hasta que el stock deja de estar solo en el congelador.

- [ ] **Guía de «dónde guardar cada cosa» al volver de la compra.** Al terminar la compra, ver de forma fácil dónde va cada producto (despensa, nevera o congelador). Lo congelado va al congelador, pero también hay cosas compradas frescas que conviene congelar porque no se usan ni hoy ni mañana ni los próximos días. La app debería proponerlo, según cuándo toca usar cada alimento en el plan, y ayudar a decidirlo. Visto el 20-11-2026. Va en la fase 19 del PRD.
