---
paths:
  - "src/pages/**"
  - "src/components/**"
---

# Break UI: datos incómodos antes de marcar una PR como lista (issue 351)

Toda PR que cambie la interfaz pasa esta comprobación sobre las pantallas y hojas que toca, **antes de marcarla ready**. La hace el hilo en su papel de revisor (junto a `/code-review`, con el código ya cerrado), no mientras implementa. Los valores salen de la skill `break-ui` (`.claude/skills/break-ui/CATALOG.md`), siempre plausibles y de demo.

## Cómo, sin abrir la app

Manda «Revisión visual por preview» del `CLAUDE.md`: nada de abrir la app ni de capturas, y no se monta el conmutador «Demo / Worst case» que propone la skill.

1. Lista lo que pinta la pantalla tocada y su límite real (esquema o `maxLength`).
2. Pasa los casos de su tipo a 390 px, de una de estas tres formas, y di cuál en cada hallazgo:
   - **Test**: lo que es comportamiento (vacío, plurales, coma decimal, fuera de rango, guardar dos veces) se comprueba con un test de componente.
   - **Código**: lo que es maquetación se razona desde el CSS (`min-w-0`, `break-words`, `shrink-0`, recortes).
   - **Preview**: lo que solo se ve mirando va como pasos concretos para usuario 1, con el dato incómodo que tiene que escribir. No se da por comprobado.
3. Anota el resultado en «Break UI» de la descripción de la PR.

## Qué bloquea

- Un caso que rompe lo que la PR cambia (texto ilegible, acción inalcanzable, dato mal mostrado, envío duplicado) se arregla en la misma PR, con test si es de lógica, antes de marcarla ready.
- Un fallo anterior a la PR, fuera de lo que cambia, va a su propia issue (mirando antes si ya existe) y no bloquea.
- Si el arreglo es una decisión (recortar o partir, qué enseñar sin dato), se recomienda una; si cambia el producto, se pregunta.

## Casos mínimos por tipo de pantalla

- **Listas** (Compra, Stock, Plan): nombres muy largos y sin espacios, nombres repetidos, 0 g, 1 g y 9999 g, lista vacía y muy larga, plurales con 1.
- **Formularios y editores** (confirmar comida, alimento, perfil): campos vacíos o solo con espacios, decimales con coma, valores fuera de rango, guardar dos veces seguidas, error del servidor.
- **Invitaciones y enlaces** (nutricionista, usuario 2): invitar dos veces a la misma persona, enlace caducado, enlace ya usado.
- **Hoy y Pendientes**: día sin dieta, todo confirmado, una sola persona y dos, avisos que aparecen y desaparecen, textos que no caben a 390 px.
- En todas: modo oscuro si toca color, y emoji o tildes donde el texto lo escribe la persona.

## Límites reales (comprobar en el esquema si la pantalla usa otro)

| Dato | Máximo |
| --- | --- |
| Nombre de persona / de la casa | 40 / 60 |
| Alimento, plato, comida puntual | 80 |
| Texto de una comida estimada | 500 (puede acabar de título) |
| Producto de Mercadona | 200 |
| Gramos de un alimento en una puntual | 20000 |
