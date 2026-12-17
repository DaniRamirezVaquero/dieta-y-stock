# Informe: Fase 27 — Días que repiten otros

## Resumen
El JSON de la dieta admite `repite: { semana, dia }` y la importación lo expande en bloques propios; la revisión avisa de las semanas con días de menos y los copia; la ficha ofrece «Copiar de…» (RPC `copy_diet_days`) y «Plan» enlaza ahí.

## Validación

| Nivel | Estado | Notas |
|---|---|---|
| typecheck y lint | bien | sin avisos en los ficheros de la fase |
| Unitarios | bien | 3114 tests; cobertura 97,2 % sentencias, 92,1 % ramas |
| pgTAP | bien | 869 tests (pila aislada 573xx), incluidos 18 nuevos |
| Build | bien | precache 12 entradas |
| E2E | bien | `diets`, `plan` (14/14). `diets-upload` pasó porque la respuesta falsa cambió. En una tanda con la máquina cargada fallaron 2 por tiempos y pasaron en serie |
| Preview 390 px, claro y oscuro | bien | aviso, ficha, panel, copia y enlace de «Plan» |

## Desviaciones del plan
- `expandRepeats` corta los ciclos con un conjunto de visitados, sin tope de 4 saltos (un tope descartaría cadenas válidas).
- El panel «Copiar de…» se abre bajo la fila pulsada (no solo bajo la primera comida que falta): la fila de la cena queda muy lejos de la del almuerzo.
- El aviso de «copiado» de la ficha usa `FloatingNotice` (el de arriba quedaba fuera de la vista) y el de la revisión recibe el foco en vez de ser `role="status"`.
- `MissingDietMeals` pinta también «Sin dieta este día.» para que no salgan los dos mensajes a la vez.
- Las reglas del prompt no llevan llaves (rompían `extractJson` al pegar el prompt).
- `supabase/seed.sql` no cambia: la dieta demo es de todos los días.

## Revisión
- `/code-review high`: 5 hallazgos menores. Aplicados 3 con test (foco al copiar, otros botones durante la copia, ficha desactualizada tras un fallo). Sin aplicar: `repite` junto a opciones da error de esquema (decisión del plan) y un `repite` roto no avisa en la revisión si ninguna otra semana trae ese día (la ficha y «Plan» lo enseñan).
- `/impeccable critique` (en un solo contexto, sin subagentes): 26/36, un P1 aplicado (el panel enseña lo que va a copiar). Instantánea en `.impeccable/critique/`.

## Pendiente para el cierre de ola (P2/P3)
- «La semana N viene vacía» cuando faltan los siete días.
- «Deshacer» de la copia en la revisión.
- El aviso de «copiado» de la revisión no nombra la semana de destino.
- Encabezado de las casillas del panel y aire de la tarjeta de «Plan».

## Despliegue
`apply_migration` de `copy_diet_days` → `npx supabase functions deploy diet-import-chunk` → fusionar.
