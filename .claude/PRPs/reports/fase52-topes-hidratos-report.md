# Fase 52: topes de hidratos (10-12-2026)

## Qué cambió
- Tope por tipo de hidrato en `src/lib/mainKinds.ts`: seco 100 g, patata/boniato/ñoquis 250 g, pan 80 g (mínimos sin cambios). El desplegable «Tipo de ración» enseña el rango.
- El ejemplo de patata del prompt de importación pasa a 150–250 g.
- Parte A de la fase 41: los hidratos que faltan ya no avisan; «Hoy» dice «falta proteína a…».
- Sin migración, sin Edge Functions y sin cambios de datos: no hay nada que aplicar en producción.

## Validación
- `typecheck`, `lint`, `build`: correctos.
- Tests: 4322 en 269 ficheros. Cobertura: 97,07 % sentencias, 92,33 % ramas, 97,35 % funciones, 98,57 % líneas.
- Preview a 390 px con una pila local aislada: aviso de proteína en «Hoy» y «Pendientes», patata topada en 250 g y desplegable del tipo.
- E2E no ejecutados: ningún spec cubre los textos cambiados.

## Cosas a vigilar
- Un «Máximo por ración» en el alimento sustituye al tope del tipo, también si es mayor.
- El tope vale también si el alimento va como proteína principal (legumbre en seco: 100 g).
- Una unidad de ración mayor que el tope se sirve entera.
- El tope «seco» supone peso en crudo: un alimento ya cocido clasificado como seco se quedaría corto.
