# Estado del proyecto

Foto corta para coordinar sin releer la PRD entera. La fuente de verdad sigue siendo la PRD (`.claude/PRPs/prds/gestion-dieta-y-stock.prd.md`), `docs/Bugs.md` y `docs/Mejoras.md`; este fichero solo dice qué está en curso, qué sigue y qué está bloqueado. Cada hilo trabajador lo actualiza al terminar, junto con el estado en la PRD/Bugs/Mejoras.

Última actualización: 18-12-2026.

## En curso

- Nada en curso.

## Hecho recientemente

- 18-12-2026: fase 26 A4 (MCP: `cocina_de_la_casa` en `plan_del_dia`, gramos de cocina de la casa por comida); mejora 69 (buscador de crear alimento: Mercadona primero, parecidos acotados y «Crear a mano» fijo, PR 42); fase 43 partes 1-3 (Progreso Peso y Comida, revisión quincenal, perímetros y fotos privadas), mejora 63 C/D/E (importar dieta sin fricción), fase 67 (opciones propias que perduran), mejoras 79, 80 y 84, y fase 48 (comida puntual desde «Hoy»: formulario con alimentos de casa o estimación con IA, «Fuera de casa», cuenta en macros, stock y compra).
- 17-12-2026: fase 62 (etapas del objetivo), mejora 64B (notificaciones), 78, 81, 82, 85 y 86; bugs 49 B, 61, 64A, 67, 75, 76 y 77 marcados hechos.

## Siguiente, por prioridad

1. Fase 68: «Más» pasa a apartado personal. Propuesta preliminar de Muse: el agente debe reanalizarla contra código y flujos reales, decir si está bien o qué mejoraría, y presentar su propuesta con boceto para aprobación de Dani antes de implementar.
2. Fase 26 A4: cantidades de cocina de la casa por el MCP (gramos totales por comida y desglose por persona solo en gramos de ingredientes; macros y medidas de la otra persona siguen fuera).
3. Fase 26 A2/A3: escritura MCP con confirmación (`importar_dieta` a borrador y lista de la compra).

## Bloqueado o esperando

- Bug 66 D: revisión de actividad medida con datos reales tras una semana limpia de Health Connect; no reactivar el cálculo hasta verificarlo. Falta redesplegar el MCP (`npm run mcp:deploy`) cuando toque.
- Dieta nueva del nutricionista el 04-01-2027: la importación debe ser sin fricción (mejora 63).

## Reglas de coordinación

- El coordinador lee este fichero, no la PRD entera, para decidir qué sigue. Solo abre la PRD/Bugs/Mejoras del punto concreto que va a encargar.
- Un hilo trabajador por tarjeta, con su número. Al terminar: actualizar estado en PRD/Bugs/Mejoras, mover la tarjeta aquí a «Hecho recientemente» y dejar «En curso» limpio.
- Si este fichero y la PRD discrepan, manda la PRD y se corrige este fichero en el mismo cambio.
