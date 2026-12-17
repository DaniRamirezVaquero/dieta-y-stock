# Informe de implementación: Configurar la dieta, parte A (fase 21)

## Resumen
Modelo de la fase y lectura resuelta: opciones marcadas, alternativas «o» (`alt_group`/`selected`), café con leche del desayuno, RPC `set_diet_choices`, `import_diet` v2 (respeta `keeping`), `dietOptions.ts`, `planWholeWeek.ts` y el botón «Para toda la semana». Las partes B, C y D quedan pendientes, así que el plan no se archiva y la fase sigue `in-progress`.

## Validación

| Comprobación | Resultado |
|---|---|
| `db:reset` + `db:test` | 789 pruebas pgTAP en verde (31 nuevas) |
| `typecheck`, `lint` | En verde |
| `test:coverage` | 2708 pruebas; líneas 98,7 %, ramas 91,7 % |
| `build` | En verde |
| E2E de la parte (plan, Hoy, compra) | 12/12 |
| E2E completo (antes de la revisión) | 48 pasan, 1 omitida, 13 fallan: Edge Functions locales paradas, falta `VITE_VAPID_PUBLIC_KEY` y `plan.spec.ts:81` al correr en paralelo con las de dietas (repetido con plan, dietas, consumo, pendientes y entrar: solo falla la de Gemini de dietas) |
| Preview 390 px, claro y oscuro | Botón de 44 px; el desayuno de «Confirmar» lleva la leche |
| `/impeccable audit` (botón y aviso) | Detector sin hallazgos; contraste y zona táctil correctos |

## Desviaciones del plan
- «Para toda la semana»: el nombre accesible es «Para toda la semana: «X»» (antes «Poner «X» en toda la semana»), para que contenga el texto visible (WCAG 2.5.3). El botón lleva icono y color primario: sin ellos se leía como texto suelto.
- El aviso se trae a la vista: pulsando en la cena quedaba fuera de pantalla.
- El plural respeta el género («las 7 cenas»), y «ya está» dice en cuántas comidas si no son las 7.
- Tras guardar, la semana se pinta antes de la recarga.
- `set_diet_choices` bloquea la dieta (`for update`) para que dos guardados a la vez no dejen una comida sin opciones.
- `DietSchedule`: el café con leche no cuenta al decidir si el nombre de la opción enlaza al plato.

## Revisión (`/code-review high`)
6 hallazgos, 5 arreglados con su test. Queda uno: el error al borrar la leche o el café en uso cita «Elige tus opciones», que llega con la parte B.

Pendiente menor: dos avisos «ya está toda la semana» idénticos seguidos no se vuelven a anunciar al lector de pantalla.

## Despliegue
1. `apply_migration` con nombre `diet_choices` en producción, **antes** de fusionar (el cliente nuevo pide las columnas: sin ellas no carga ninguna dieta).
2. `list_migrations` y, en «casita», `select breakfast_milk_food_id from diets` (la leche se busca por nombre).
3. Fusionar. Sin Edge Functions.
