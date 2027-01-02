# MCP de solo lectura

Servidor MCP propio (fase 26, ruta B) para que Claude y Muse respondan con los datos reales de la app. Es la Edge Function `mcp`; el código está en `src/mcp`.

- **Dirección**: `https://uweuyuntaatindibplzs.supabase.co/functions/v1/mcp`
- **Transporte**: Streamable HTTP sin sesión (solo `POST`; `GET` devuelve 405).
- **Acceso**: el token, en `Authorization: Bearer <token>` o en `x-api-key: <token>`. Nunca en la dirección.

## Qué se puede consultar

| Herramienta | Da | Opciones |
|---|---|---|
| `mi_perfil` | Perfil, objetivo de kcal y macros y última medida | — |
| `mis_medidas` | Histórico de medidas | `desde`, `limite` |
| `mis_confirmaciones` | Lo registrado en cada comida y sus macros | `hasta`, `dias` (máx. 14) |
| `plan_del_dia` | Comidas, gramos, macros, lo comido y la previsión de un día; por comida, `cocina_de_la_casa` (gramos totales de ingredientes de toda la casa y desglose por persona, sin macros) | `fecha` (por defecto, hoy) |
| `plan_de_varios_dias` | Menú de la casa y mis macros por comida | `desde`, `dias` (máx. 14) |
| `dieta_vigente` | La dieta en vigor, por semana de la rotación | `semana` |
| `stock_de_casa` | Alimentos, platos preparados y lo que va a ojo | `buscar`, `sitio` |
| `propuesta_aligerar` | Solo hoy y mi día: si la previsión se pasa de las kcal, los gramos antes y después que propone la app, la previsión y las cenas ligeras posibles con su clave | — |
| `previsualizar_comida` | Lo que haría confirmar o corregir una comida, sin guardar: mis macros, lo que saldría del stock y lo que falta | misma entrada que `confirmar_comida` |
| `buscar_mercadona` | Candidatos de la copia de Mercadona (máx. 5) con id, nombre, formato y foto (`thumbnail_url`) si la fuente la tiene; sin precio ni macros | `texto`, `limite` |
| `ver_alimento` | La ficha real de un alimento (campos editables con los nombres de `crear_alimento`, unidades, producto de Mercadona y los que también sirven, equivalentes) y `si_se_borra`: qué se pierde, qué lo impide y la clave de ese estado | `alimento` |
| `ver_plato` | El plato real (ingredientes con papel, cantidad, unidad, base, porcentaje, rango y corte; pasos, tandas, días en nevera, proporción fija) y `si_se_borra` | `plato` |
| `ver_opcion_propia` | La opción propia real (comida, descripción, elementos, cena ligera) y `si_se_borra`; si el nombre está en varias comidas pide cuál | `opcion`, `comida` |
| `organizacion_del_plan` | Una semana de «Plan»: ausencias marcadas a mano (tramos y comidas sueltas), reglas semanales de «fuera» con su `id`, tandas (guardadas con su `id` y las que se pueden preparar), semana de la dieta y lo que no como | `semana` (por defecto, la actual) |
| `previsualizar_no_lo_como` | Los platos afectados, gramos y diferencia de kcal antes de apuntar que no como algo | `alimento`, `sustituto` |
| `previsualizar_igual_para_todos` | Qué elecciones propias se quitarían de una comida (de la otra persona, solo que la hay) y la clave para hacerlo | `comida`, `fecha` |
| `lista_de_la_compra` | La lista de «Compra» (toda la dieta, con margen) por tienda: pendiente o comprado, cantidad redondeada y para qué comidas | `tienda`, `solo_pendientes` |

Las cifras salen del mismo código que la pantalla «Hoy» (`src/lib`), no de consultas aparte.

## Qué no se puede

- **Escribir con el token de lectura**: no hay herramientas de escritura y `src/mcp/readOnlyFetch.ts` solo deja pasar `GET` a una lista cerrada de tablas. No hay SQL libre ni RPC. Escribir exige el token de escritura (abajo).
- **Ver datos personales de la otra persona de la casa**: ni medidas, ni macros, ni lo que ha registrado. La función sí los lee por dentro, porque una olla o una tanda se reparte entre quienes comen, pero no salen en ninguna respuesta (`src/mcp/tools.test.ts` lo comprueba).
- **Ver la clave `service_role`**: la pone Supabase dentro de la función y no sale de ahí. Como esa clave se salta la RLS, los filtros por casa y por persona del código son la única barrera: toda herramienta nueva necesita su test de fuga.

## Conectar Claude (Pro)

1. En claude.ai: **Customize > Connectors > + Add > Add custom connector**.
2. Pegar la dirección y pulsar **Continue**.
3. En el método de acceso elegir **API key**, pegar el token y, en **Send as**, dejar **Authorization: Bearer**. La clave va sola, sin escribir «Bearer».
4. **Add**. En una conversación, activar el conector y preguntar, por ejemplo, «¿qué me toca comer hoy?».

Si no aparece «API key»: elegir **No sign-in** y, en **Request headers**, añadir `authorization` con el valor `Bearer <token>`. Los nombres de los botones pueden variar según la versión. Ayuda oficial: [conectores personalizados](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).

## Conectar Muse

No hemos encontrado documentación oficial de Meta; estos pasos salen de [guías de terceros](https://parallel.ai/articles/meta-muse-custom-integrations.md) y **están sin comprobar con Muse**.

1. Pedirle en el chat que cree un **Custom Connector** con un servidor MCP, dándole la dirección y diciendo que usa Streamable HTTP y una API key como `Authorization: Bearer`.
2. Escribir el token **solo en el aviso seguro de credenciales** que abre Muse, nunca en el chat.
3. Probar con «¿qué hay en la nevera?».

Si solo ofrece una cabecera de clave, sirve `x-api-key`.

## Escribir (token de escritura)

Con `MCP_WRITE_TOKEN` (o `_2`) como token del conector, además de leer hay cuarenta y una herramientas: `marcar_comprado`, `desmarcar_comprado`, `anadir_extra_compra`, `anadir_comida_puntual`, `guardar_comida_puntual`, `comida_puntual`, `confirmar_comida`, `corregir_comida`, `deshacer_confirmacion`, `importar_dieta`, `cambiar_comida`, `anadir_stock`, `quitar_stock`, `mover_stock`, `guardar_plato_preparado`, `corregir_envase`, `producto_de_casa`, `ajustar_compra`, `margen_compra`, `sustituir_en_dieta`, `importar_ticket`, `crear_alimento`, `crear_plato`, `crear_opcion_propia`, `asignar_opcion_propia`, `traer_comida`, `batido_del_dia`, `aligerar_dia`, `editar_alimento`, `borrar_alimento`, `marcar_fuera`, `quitar_fuera`, `regla_fuera`, `tanda`, `cambiar_semana_rotacion`, `elecciones_semana` y `no_lo_como`. `anadir_comida_puntual` (fase 26 A5) mete como comida puntual ya confirmada lo que la persona le dice al agente que ha comido: el agente estima él mismo los macros (sin llamar a Gemini), crea el título y propone título, texto, macros por persona, para quién y fecha/hora antes de llamar. Por defecto solo para el dueño del token; la otra persona de la casa solo si se dice expresamente, con sus macros si difieren. Solo estimación, sin alimentos del catálogo y sin descontar stock; sin fecha ni hora, hoy y ahora (Madrid), y una fecha futura se rechaza. Queda con fuente de estimación `agente`. Para el resto (issue 477): `guardar_comida_puntual` crea o edita (con `id`) con fecha y hora obligatorias (si la persona no dice la hora, se pregunta; no hay avisos), alimentos del catálogo o estimación y `fuera` (solo estimación); hoy o futura queda pendiente y una pasada (hasta 7 días) se confirma al guardar, como en la app; quien no se menciona al editar se queda como estaba (`quitar` la saca) y una confirmada se deshace antes. `comida_puntual` hace `confirmar`, `deshacer` o `borrar` por `id` (borrar quita la puntual entera y devuelve el stock; con la otra persona dentro hay que nombrarla). `plan_del_dia` lista las puntuales del día con su `id`; de la otra persona, ni macros ni texto. `confirmar_comida` (fase 26 A6) confirma una comida del plan como en la app: `comida` (desayuno, media_manana, almuerzo, merienda, cena), `fecha` opcional (hoy por defecto; futura rechazada, plazo de 7 días hacia atrás) y `estado`: `comida` es lo planificado tal cual, con sus macros y su descuento de stock (olla/tanda incluida, calculado con el mismo código que la pantalla de confirmar); `saltada` no apunta macros ni stock; `fuera` lleva `texto` y los macros estimados por el agente por persona, con fuente `agente` y sin descontar stock (texto y macros solo en `fuera`, ahí obligatorios). Por defecto solo para el dueño del token; la otra persona solo si se dice expresamente. Una comida ya confirmada no se pisa con `confirmar_comida`: para cambiarla está `corregir_comida` (issue 69), con la misma entrada y estados, que sustituye el registro anterior —también el autoconfirmado por la app según el plan— deshaciéndolo (devuelve su stock) y reconfirmando con lo nuevo, todo o nada como editarla en la app; si no estaba confirmada no crea nada y deriva a `confirmar_comida`. `importar_dieta` recibe el JSON completo de una dieta (mismo formato y mismos errores que «Importar dieta»), lo valida y lo deja como **borrador de la casa** (`diet_import_drafts`, uno por casa; el nuevo sustituye al anterior): en «Importar dieta» sale «Tu asistente te ha dejado una dieta» y la persona la revisa y la guarda; nunca se guarda sola. Cuerpo máximo de la petición: 512 KB.

`confirmar_comida` y `corregir_comida` admiten con estado `comida` unos `ajustes` (`quien`, `alimento`, `gramos`; 0 = no lo tomó): lo mismo que escribir otra cantidad en la pantalla de confirmar, con el stock y los macros según lo comido y el registro como `adjusted`. Además (issue 477): `quien: olla` corrige lo que sale de la olla compartida (si alguien ya comió de ella, no vuelve a salir); `raciones` cambia las de un plato preparado; `cambiar_por` pone otro alimento en su lugar (sin `gramos`, los equivalentes en su macro, como en la app) y `anadir` mete un alimento suelto, que sale del stock (un básico con calorías cuenta macros pero no sale). Los nombres se resuelven contra el catálogo: si hay cero o varios no se escribe y se dicen los posibles.

Dos estados más: `otra_cosa` (comió otra cosa en casa; cada persona lleva `comido` con alimentos y gramos, platos cocinados ahora, con gramos corregibles, o sobras por raciones; se guarda como «Otra cosa», editable en la app, y sale del stock) y `libre`, solo en comidas libres (`tamano` ligera, normal o copiosa, o `texto` con macros; «normal» no se guarda: quita la marca). Una comida libre no admite «saltada».

`deshacer_confirmacion` (comida, fecha y personas) quita el registro sin poner otro: el stock vuelve, la comida queda pendiente y ya no se apunta sola; si lo salido se tocó a mano, no cambia nada.

`batido_del_dia` (issue 477) hace con el batido de un día solo lo que la app ofrece (`anadir`, `cambiar_dosis`, `quitar`, `mover` entre media mañana y merienda y `cambiar_modo`, además o en vez de la comida), con la dosis de la app: `plan_del_dia` trae en `batido` lo puesto y lo que admite (`se_puede`), y si se mandan los `gramos` enseñados y ya no son esos, no guarda. Por defecto el de quien habla; `quien: otra` solo si se dice. Tomarlo se sigue marcando al confirmar la comida.

`aligerar_dia` (issue 477) responde a la propuesta de `propuesta_aligerar`, siempre de hoy y de quien habla: `aceptar` (con la previsión `prevision_kcal` que se enseñó y, si la hay, la clave `cena`; si al recalcular cambia, no guarda y devuelve la nueva), `rechazar` o `deshacer` (una `comida` o todas). Una comida confirmada o cocinada no se toca y los gramos sueltos se editan en la app: el agente no propone los suyos. Tras estas dos herramientas la función vuelve a subir lo que lleva cada comida y lo que se apunta solo, como hace la app al cambiar el plan.

Crear y asignar (issue 285) va en herramientas separadas, cada una con su propuesta y su sí: `crear_alimento` crea un alimento del catálogo con los datos exactos de su ficha (macros por 100 g nunca inventados; si viene de Mercadona se busca antes con `buscar_mercadona`, se enseña la foto junto al nombre y el formato, y el vínculo queda en el producto preferido, con su formato de compra solo si se pide y los gramos constan). `crear_plato` crea un plato con ingredientes que ya existen (si falta uno, se crea antes como alimento). `crear_opcion_propia` crea una opción de la casa para una comida —en almuerzo y cena con proteína e hidrato principales entre sus platos y sin alimentos sueltos; en comidas ligeras, sueltos con cantidad por ración explícita— sin reescribir la dieta del nutricionista. `asignar_opcion_propia` la pone en una comida de hoy o de las próximas cuatro semanas (por defecto solo para quien habla; «casa» solo si se dice), recalculando macros, reservas y compra; no mueve stock ni descongela, si lo sustituido ya estaba comprado avisa del sobrante, y se deshace reasignando la opción de antes con `cambiar_comida`. Duplicado por nombre normalizado (sin tildes ni mayúsculas) devuelve lo existente sin crear otro, y repetir una llamada no duplica alimento, plato, opción ni asignación.

**Ausencias** (issue 476). `marcar_fuera` y `quitar_fuera` hacen lo de «Fuera» y «Fuera varios días»: `quien` (`yo` por defecto; `otra` o `casa` solo si se dice), `desde`, `hasta` (máx. 31 días, de hoy en adelante) y `comidas`. Sin comidas son días enteros y, al quitar, solo se borra lo marcado a mano y se avisa de lo que sigue fuera por una regla; con comidas, quitar anula también la regla ese día. Devuelven `entradas`, que la otra acepta para deshacer justo eso. `regla_fuera` crea o quita una regla de «Fuera cada semana»: cada persona las suyas y quien administra la casa, cualquiera; no se editan, y quitar una ya empezada no cambia los días pasados. Tras escribir, como también `cambiar_comida`, `asignar_opcion_propia` y `traer_comida`, se vuelve a subir lo que depende del plan.

**Tandas, rotación y semana** (issue 476). `tanda` prepara (plato apto que sale en 2 o más comidas; sin `comidas`, todas; el día de cocinar, como mucho 2 antes de la primera) o deshace por `id`, sin mover stock. `cambiar_semana_rotacion` pone la dieta en otra semana desde un lunes o vuelve al orden normal, y devuelve cómo deshacerlo. `elecciones_semana` es de la casa: `toda_la_semana`, `copiar` (de una de las cuatro anteriores, sin ausencias ni tandas) y `restaurar` el `antes` que devuelven las otras dos. `cambiar_comida` admite además `volver_al_turno` e `igual_para_todos`; este último pide la `clave` de `previsualizar_igual_para_todos` porque lo de la otra persona no se puede reponer desde aquí.

**No lo como** (issue 476). `no_lo_como` apunta, solo para quien habla, un alimento que no come con lo que va en su lugar (`guardar`, que también cambia el sustituto) o vuelve a comerlo (`quitar`), con las reglas de la hoja de la app: un principal exige un sustituto con ese macro, que debe estar ya en el catálogo. Antes se enseña `previsualizar_no_lo_como`.

`traer_comida` (issue 453) pone en el almuerzo o la cena de un día (hoy por defecto, nunca uno pasado) la comida de otro día de la misma semana (`desde`), como «Traer la comida de otro día» en «Plan»: por defecto solo para quien habla (`para: casa` la pone para todos, borra las elecciones personales de esa comida y la saca de la tanda si no lleva su plato). El día de origen no cambia y una comida ya confirmada no se toca. `deshacer: true` (misma comida, fecha y `para`) quita lo traído y vuelve a lo que tocaba; `cambiar_comida` también lo sustituye. Devuelve lo que había antes y queda en `mcp_audit`.

`editar_alimento` (issue 474) cambia la ficha de un alimento existente: solo los campos que se pasan (los de `crear_alimento`, con `nombre_nuevo` para renombrar, más `lleva_alcohol` y `es_envase_que_se_abre`), y «quitar» para vaciar uno opcional. Las unidades se añaden, cambian o quitan una a una conservando su id; quitar una que usa un plato, dieta u opción se bloquea. Cambia o quita el producto preferido con las guardas del alta (publicado, aviso si ya es de otro, formato de compra solo si se pide), añade o quita los que «también sirven» y une o saca de equivalentes. Todo va en una transacción y, si la ficha ha cambiado desde que se leyó, no escribe. Se propone «antes → después» y se llama tras el sí; la respuesta trae lo cambiado. `borrar_alimento` exige la `clave` de `ver_alimento`: si lo que se perdería (stock e historial, apuntes de la compra, añadidos a comidas, «no lo como» y batido) ha cambiado, no borra y devuelve el estado nuevo. Lo que bloquea la app (platos, dietas, opciones propias, café o leche del desayuno, puntuales, sustituto de un «no lo como») no se puede forzar. De la otra persona solo se dice que es de «alguien de la casa». Los productos de casa no entran. Lo ya confirmado no se recalcula.

`editar_plato` y `editar_opcion_propia` cambian solo lo que se pasa (ingredientes y elementos uno a uno, conservando el resto y su orden; `pasos` sustituye la lista) con las reglas de crear y del formulario; no escriben si no hay cambio, si el nombre nuevo ya existe o si la ficha cambió desde que se leyó. `borrar_plato` y `borrar_opcion_propia` exigen la `clave` de `ver_plato` / `ver_opcion_propia`: la base recalcula lo que se pierde y lo que lo impide y, si ha cambiado, no borra. Impiden borrar un plato las dietas, las opciones propias y las tandas que lo usan; una opción propia, ser la única de alguna comida.

Productos de casa y compra (issue 475): `producto_de_casa` crea (o reutiliza), pide con cantidad, cambia la cantidad recordada y borra lo que no es comida (borrar no se deshace); el «hay / no hay» sigue en `anadir_stock` y `quitar_stock`. `ajustar_compra` quita lo añadido a mano, «esta vez no» y volver a pedir, y acepta o rechaza el equivalente de casa; `margen_compra` cambia el margen de la casa (0 a 20 %). `lista_de_la_compra` enseña lo saltado, la semana de cada fila, la cantidad pedida de los productos de casa y el equivalente propuesto o en uso; `stock_de_casa`, las cantidades pedidas. La tienda de un alimento se cambia con `editar_alimento`.

Sustituir y ticket (issue 475): `previsualizar_sustitucion` (lectura) dice qué comidas, platos y opciones propias cambiarían en la dieta vigente y los macros de los dos alimentos; `sustituir_en_dieta` la cambia con el `id` de dieta que se enseñó (solo la vigente, a diferencia de la app, que cambia todas). El agente lee el PDF del ticket y manda solo número de factura, fecha y líneas, sin importes, tienda, teléfono ni pago; `revisar_ticket` (lectura) las empareja y `importar_ticket` las mete al stock: si una línea no tiene decisión no se escribe nada, y un ticket ya importado no cambia nada.

`cambiar_comida` elige otra opción de la dieta para una comida de hoy o de las próximas cuatro semanas: por defecto solo para quien habla (`para: casa` cambia la de todos y saca la comida de la tanda si la nueva no lleva su plato). Una comida ya confirmada no se cambia. La respuesta dice la opción de antes, que sirve para deshacer. `anadir_stock` es un alta a mano (no una compra de la lista); `quitar_stock` pide los gramos (alimento), `raciones` (plato preparado) o `todo: true`, con motivo `gastado` o `tirado`; `mover_stock` cambia un alimento o un plato preparado entre despensa, nevera y congelador. Lo que va a ojo y los productos de casa marcan «hay» y «no hay» con `anadir_stock` y `quitar_stock`; «no queda nada» es `quitar_stock` con `todo: true` (todos los envases de todos los sitios). `guardar_plato_preparado` (issue 475) apunta raciones de un plato de la casa (1 a 100, nevera por defecto). `corregir_envase` es «Corregir» de la app: cantidad exacta, abierto o cerrado y días que lleva abierto, todo o nada; `stock_de_casa` da el `id` de cada envase y, si el alimento tiene varios, hay que decir cuál (`envase`).

Reglas:

- **Confirmación**: cada una exige `confirmado: true`; la descripción obliga a proponer en la conversación y llamar solo tras el sí.
- **Mismas reglas que la app**: llaman a RPC `mcp_*` (migraciones `mcp_write`, `mcp_diet_draft`, `mcp_extra_meal`, `mcp_confirm_meal`, `mcp_replace_meal`, `mcp_meal_parity`, `mcp_extra_manage`, `mcp_shake_lighten`, `mcp_plan_stock`, `mcp_create_catalog`, `mcp_edit_food`, `mcp_edit_dishes`, `mcp_stock`, `mcp_household_shopping` y `mcp_swap_ticket`) que actúan «como» la persona del token y reutilizan `add_stock`, `undo_purchase`, `set_food_presence`, `save_dish`, `update_own_option`, `delete_own_option`, `save_extra_meal` + `confirm_extra_meal` el núcleo de `confirm_meal`, `replace_meal_confirmation`, `undo_meal_confirmation`, `save_plan`, `set_person_choices`, `use_food_stock`, `set_stock_quantity`, `move_stock`, `move_stock_part`, `save_food`, `save_dish`, `create_own_option`, `join_food_group` y `leave_food_group`. Solo `service_role` puede ejecutarlas, y `src/mcp/writeClient.ts` solo deja pasar POST a esas RPC.
- **Auditoría**: tabla `mcp_audit` (quién, qué herramienta, detalle y cuándo), legible por el admin de la casa.
- **Deshacer**: desmarcar es todo o nada; si el envase ya se abrió o se gastó, no toca nada y lo dice. Una comida confirmada se corrige con `corregir_comida`, se deshace con `deshacer_confirmacion` o se toca en la app.

## Secretos de la función

| Secreto | Qué es |
|---|---|
| `MCP_ACCESS_TOKEN` | El token de la primera persona. Mínimo 32 caracteres |
| `MCP_USER_ID` | `user_id` de quien es ese token: decide de quién son los datos personales y de qué casa, el stock |
| `MCP_ACCESS_TOKEN_2` | El token de la segunda persona de la casa, con su propio conector |
| `MCP_USER_ID_2` | `user_id` de la segunda persona |
| `MCP_WRITE_TOKEN` | Token de escritura de la primera persona (mismo `user_id`). Mínimo 32 caracteres; distinto del de lectura |
| `MCP_WRITE_TOKEN_2` | Token de escritura de la segunda persona |

Cada token ve solo los datos personales de su dueño; el menú y el stock de la casa son comunes. La segunda pareja es opcional: sin ella, esa persona no puede entrar y la primera sigue igual. Si falta o es corta la primera pareja y tampoco hay segunda, la función responde 503 a todo.

Viven solo en Supabase (Edge Functions > Secrets). No van en el repo, ni en `docs/producto.md`, ni en una issue, ni en una PR.

## Cambiar el token (rotar o revocar)

1. Generar uno nuevo. Se ve en la terminal una sola vez:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

2. En el panel de Supabase, **Edge Functions > Secrets**, cambiar el valor de `MCP_ACCESS_TOKEN` (o `MCP_ACCESS_TOKEN_2` si es el de la segunda persona) por el nuevo. No hace falta volver a desplegar; el token anterior deja de valer.
3. Ponerlo en cada cliente. En Claude no se puede editar el acceso de un conector: hay que quitarlo y añadirlo otra vez.

Para **cortar el acceso** de una persona sin dar otro token, borrar su `MCP_ACCESS_TOKEN` (o el `_2`): su conector deja de entrar y el de la otra persona sigue igual. Cada persona tiene su token, así que rotar uno solo desconecta a su dueño.

Supabase guarda en los registros de la función los 10 primeros caracteres del token. Con un token aleatorio de 43 no basta para usarlo, pero no conviene compartir esos registros.

## Desplegar

Se despliega solo al fusionar en `master` (`.github/workflows/deploy-functions.yml`, con el secreto `SUPABASE_ACCESS_TOKEN` del repo). A mano, o si falla el flujo:

```powershell
npm run mcp:deploy
```

Empaqueta `src/mcp` con lo que usa de `src/lib` en `supabase/functions/mcp/server.bundle.js` (ignorado por git) y lo sube. **Vercel no lo hace** (lo hace el flujo de GitHub): si cambian los cálculos de `src/lib` (objetivo, raciones, plan, stock) o las tablas que leen, hay que repetirlo o el MCP dará cifras distintas a las de la app. Si una consulta usa una tabla nueva, hay que añadirla a `READABLE_TABLES`.

## Si falla

| Respuesta | Causa |
|---|---|
| 401 `invalid_token` | Token equivocado, rotado o enviado sin `Bearer` |
| 503 `not_configured` | Falta un secreto o el token es corto |
| «No se han podido leer los datos.» | Fallo al leer: el motivo está en los registros de la función `mcp` |
