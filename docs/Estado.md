# Estado del proyecto

Foto corta para coordinar sin releer la PRD entera. La fuente de verdad sigue siendo la PRD (`.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`), `docs/Bugs.md` y `docs/Mejoras.md`; este fichero solo dice qué está en curso, qué sigue y qué está bloqueado. Cada hilo trabajador lo actualiza al terminar, junto con el estado en la PRD/Bugs/Mejoras.

Última actualización: 20-12-2026.

## En curso

- Nada en curso.

## Hecho recientemente

- 20-12-2026: fase 26 A6 (confirmar una comida del plan por el MCP: `confirmar_comida` comida/saltada/fuera como en la app, con descuento de stock y olla/tanda en «comida» y estimación del agente en «fuera»; solo para el dueño del token salvo que se pida también para la otra persona; PR en borrador).
- 20-12-2026: fase 26 A5 (comida puntual estimada por el agente por el MCP: `anadir_comida_puntual` con macros estimados por el agente sin Gemini, solo para el dueño del token salvo que se pida también para la otra persona; PR 67).
- 20-12-2026: mejora 91 (el botón «Resolver las comidas pendientes del día» ya no aparece por comidas de hoy, solo al mirar un día anterior con pendientes; PR en borrador).
- 20-12-2026: mejora 57 (marca «Táper»: nombre, símbolo «Vapor sobre táper» en todos los formatos web y Android, y pantalla de carga animada con apertura, bucle y salida; PR en borrador). Falta rehacer y reinstalar el APK (`npm run android:apk`). Los estados de carga dentro de la app van en la mejora 89.
- 19-12-2026: fase 55b completa («Añadir cualquier producto»): datos y RPC (PR 61) y pantallas (PR 62): hoja del «+» con cantidad separada («2 packs de agua»), «Crear a mano» con las dos tarjetas, Stock › Casa («Hay / No hay» que apunta en la lista) y cantidad recordada editable en la fila.
- 19-12-2026: fase 26 A/A2/A3 (escritura del MCP con token de escritura, RPC `mcp_*` y auditoría `mcp_audit`): lectura `lista_de_la_compra`, `marcar_comprado`, `desmarcar_comprado`, `anadir_extra_compra` e `importar_dieta` (borrador que se revisa en «Importar dieta»); PR 52 y 53 y la de A2. Queda la escritura de plan y stock (resto de A, a pedir cuando Dani la quiera).
- 19-12-2026: fase 54 completa: rendimiento al descongelar (PR 48) y paquetes numerados de carnicería con peso, corte y comida (propuestos por comida; PR 56, 57, 59 y 60). Pendiente aparte: el push de descongelar sigue sin número de paquete y que Dani rellene el rendimiento de gambas, calamar, sepia y pescado.
- 18-12-2026: fase 68 («Más» como apartado personal: resumen de quien mira, Cocina secundaria y Ajustes plegado); bug 84 (test pgTAP con la fecha de Madrid, PR 46).
- 18-12-2026: fase 26 A4 (MCP: `cocina_de_la_casa` en `plan_del_dia`, gramos de cocina de la casa por comida); mejora 69 (buscador de crear alimento: Mercadona primero, parecidos acotados y «Crear a mano» fijo, PR 42); fase 43 partes 1-3 (Progreso Peso y Comida, revisión quincenal, perímetros y fotos privadas), mejora 63 C/D/E (importar dieta sin fricción), fase 67 (opciones propias que perduran), mejoras 79, 80 y 84, y fase 48 (comida puntual desde «Hoy»: formulario con alimentos de casa o estimación con IA, «Fuera de casa», cuenta en macros, stock y compra).
- 17-12-2026: fase 62 (etapas del objetivo), mejora 64B (notificaciones), 78, 81, 82, 85 y 86; bugs 49 B, 61, 64A, 67, 75, 76 y 77 marcados hechos.

## Siguiente, por carriles

Carriles por zona de ficheros: puede ir un hilo por carril a la vez si no comparten ficheros ni migración. Dentro de cada carril, orden de prioridad.

### Carril interfaz (pantallas y navegación)

- Sin tarjeta siguiente asignada.

### Carril MCP y servidor (Edge Functions, herramientas)

- Fase 26 A2/A3: escritura MCP con confirmación (`importar_dieta` a borrador y lista de la compra). Bloqueada (18-12-2026): necesita un token de escritura separado y secretos nuevos del MCP, que crea Dani.

### Carril motor y datos (cálculo, migraciones, stock y compra)

- Sin tarjeta siguiente asignada; bug 66 D está bloqueado, ver abajo.

## Bloqueado o esperando

- Bug 66 D: revisión de actividad medida con datos reales tras una semana limpia de Health Connect; no reactivar el cálculo hasta verificarlo. Falta redesplegar el MCP (`npm run mcp:deploy`) cuando toque.
- Dieta nueva del nutricionista el 04-01-2027: la importación debe ser sin fricción (mejora 63).

## Reglas de coordinación

- El coordinador lee este fichero, no la PRD entera, para decidir qué sigue. Solo abre la PRD/Bugs/Mejoras del punto concreto que va a encargar.
- Un hilo trabajador por tarjeta, con su número. Al terminar: actualizar estado en PRD/Bugs/Mejoras, mover la tarjeta aquí a «Hecho recientemente» y dejar «En curso» limpio.
- Paralelo por carriles: el coordinador puede abrir un hilo por carril a la vez (interfaz, MCP y servidor, motor y datos) si las tarjetas no comparten ficheros, ni migración, ni dependen una de otra. Dos tarjetas del mismo carril van en serie. Si al planificar se ve que dos tarjetas de carriles distintos tocan el mismo fichero o la misma migración, se serializan y se anota aquí por qué.
- En «En curso» se anota cada hilo abierto con su carril y número, para que el siguiente coordinador sepa qué carriles están ocupados.
- Si este fichero y la PRD discrepan, manda la PRD y se corrige este fichero en el mismo cambio.
