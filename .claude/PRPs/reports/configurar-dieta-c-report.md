# Informe de implementación: Configurar la dieta, parte C (fase 21)

## Resumen
La importación devuelve los «o» como alternativas del elemento (máx. 4, del mismo tipo), ya no fija la bebida del desayuno y propone la «Conservación» de los alimentos nuevos. El borrador y el payload llevan `alt_group`, `selected`, `keeping` y el café con leche propuesto. La revisión lista los «o» y al guardar se pasa a «Elige tus opciones». Sin migración. Falta la parte D: el plan no se archiva y la fase sigue `in-progress`.

## Validación

| Comprobación | Resultado |
|---|---|
| `typecheck`, `lint` | En verde |
| `test:coverage` | 2793 pruebas; líneas 98,7 %, ramas 91,7 % |
| `build` | En verde (precache 1249 KiB) |
| E2E dietas, plan, Hoy, consumo, pendientes, compra, stock y ticket | Pasan salvo lo de abajo. Los de dietas (sin el de Gemini) y el nuevo del «o» pasan en los dos proyectos |
| E2E que necesitan la Edge Function | **Sin verificar**: `diets-upload.spec.ts` (2×2) y «un alimento sin datos se completa con Gemini» (×2) fallan porque el contenedor `edge_runtime` local está parado (exit 255) y además monta el checkout principal. No se ha tocado la infraestructura compartida |
| `plan.spec.ts:81` (retomar semana) | Falla, también a solas con `--workers=1`. No toca código de esta parte (ver «Pendiente») |
| Preview 390 px, claro y oscuro | Revisión con «o» (nombres largos sin desbordar), guardado real con `import_diet` y llegada al paso con el café con leche propuesto |

La prueba contra Gemini real (riesgo del plan: que siga partiendo opciones) **no se ha hecho**: gasta peticiones y necesita visto bueno. La base local no se ha reseteado; la preview dejó una dieta «Dieta preview o» en una casa de pruebas.

## Desviaciones del plan
- Las instrucciones del trozo «comidas fijas» pedían «una opción por cada alternativa», lo contrario de la regla nueva: ahora distinguen el «o» dentro de un elemento. El prompt del trozo `foods` pide también `conservacion`.
- `undeclaredFoods` y `undeclaredDishes` miran las alternativas: si no, lo que solo sale en un «o» no se pedía en los complementos.
- La regla 104 ya no cita el café como acompañamiento.
- `ReviewStep` no listaba elementos: los «o» van en una sección propia, «Lo que lleva «o» (N)», sin repetir frases (`src/lib/dietAlternatives.ts`).
- `proposeImportDrink` (en `dietChoices.ts`) convierte la propuesta de `proposeDrink` a gramos en número.
- Si no se puede leer la última leche, la pantalla avisa como con el resto de cargas en lugar de proponer otra.
- `alternativas: null` se acepta como lista vacía.
- `dietProblems.ts` no ha necesitado cambios.

## Revisión (`/code-review high`)
5 hallazgos, 4 arreglados: el ejemplo de la ensalada en el prompt, el máximo de 4 y el mismo tipo sin decir en el prompt, el desayuno de solo bebida sin elementos y trabajo repetido en la revisión. El límite no se añade al esquema de Gemini (`maxItems` anidado puede hacer que rechace el esquema, y no se puede probar sin gastar cupo).

Queda uno, por decidir: la bebida propuesta es la de la última dieta **que tiene leche** (decisión 3 del plan) y ahora se guarda al importar. Si la última se dejó «Sin leche», la importación repone la anterior hasta que se cambie en el paso.

## Pendiente
- `plan.spec.ts:81`: tras «Volver al orden normal», la última expectativa pide «semana 2» en una semana que en orden normal es la 1; parece pasar solo cuando lee la cabecera antes de que cambie. Ya lo anotó la parte A.
- Notas de área (`importacion-y-catalogo.md`, `consumo-y-plan.md`, `stock-y-compra.md`) y cierre del PRD: en la última parte, como dice el plan.

## Despliegue
1. `npx supabase functions deploy diet-import-chunk` **antes** de fusionar (el esquema de Gemini va en la función).
2. Fusionar. Sin migración.
