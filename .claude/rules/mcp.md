---
paths:
  - "src/mcp/**"
  - "supabase/functions/mcp/**"
  - "scripts/build-mcp.mjs"
  - "docs/mcp.md"
---

# MCP de solo lectura (fase 26, ruta B)

- Conexión de clientes, secretos, rotación y despliegue: `docs/mcp.md`.
- La función usa `service_role`, que se salta la RLS: las barreras son `readOnlyFetch` (solo GET a `READABLE_TABLES` y a la RPC de lectura `lightened_meals`) y el filtro por `Owner`. Los datos personales de la otra persona se leen para repartir raciones, pero no pueden salir: toda herramienta nueva lleva un test de fuga con valores centinela (`src/mcp/tools.test.ts`).
- Las cifras salen de `src/lib` (mismo cálculo que «Hoy»); no duplicar cuentas en `src/mcp`. `@/lib/supabase` se sustituye por `src/mcp/supabaseClient.ts` al empaquetar: ese código no puede importar nada que dependa del navegador.
- Vercel no despliega esta función: al cambiar cálculos de `src/lib` que use el MCP, o las tablas que leen, el flujo `deploy-functions.yml` lo redespliega solo al fusionar en `master` (empaqueta con `npm run mcp:build`). `npm run mcp:deploy` queda para desplegar a mano.
- Las Edge Functions van en UTC: usar `madridNow()`, nunca `new Date()` a secas.
- Escritura (fase 26 A/A3): token aparte (`MCP_WRITE_TOKEN`), RPC `mcp_*` solo para `service_role` que actúan como la persona (`private.mcp_as`) y reutilizan las RPC de la app, cliente `writeClient` limitado a esas RPC, `confirmado: true` obligatorio y auditoría en `mcp_audit`. Una herramienta de escritura nueva añade su RPC a `WRITABLE_RPCS`, su test pgTAP (`supabase/tests/mcp_write.test.sql`) y su prueba de que un token de lectura no la ve.
- `importar_dieta` (fase 26 A2, migración `mcp_diet_draft`): valida con `parseDietText` y llama a `mcp_save_diet_draft`; el borrador vive en `diet_import_drafts` (RLS: miembros leen y descartan; solo el MCP inserta) y `ImportDietPage` lo ofrece con `AgentDraftCard` y lo borra al abrirlo (`src/lib/dietAgentDraft.ts`). Si cambia el esquema de la dieta, el borrador se valida de nuevo al abrirlo, como un JSON pegado.
- `anadir_comida_puntual` (fase 26 A5, migración `mcp_extra_meal`): el agente estima los macros él mismo (sin Gemini) y la RPC `mcp_add_extra_meal` reutiliza `save_extra_meal` + `confirm_extra_meal` con `estimate_source = 'agente'`; por defecto solo el dueño del token, «otra» solo si se pide expresamente. El borrador de la app nunca produce `agente` (`DraftSource` lo excluye; al editarla pasa a «a mano»).
- `confirmar_comida` (fase 26 A6, migración `mcp_confirm_meal`): «comida» arma people/lines/cooked en la función con `consumptionProposal` + `confirmationConsumption` (valores por defecto del formulario, batido en el detalle) y la RPC aplica `private.confirm_meal_core`; «saltada» sin macros ni stock y «fuera» con estimación `agente` sin stock. Ya confirmada no se pisa; plazo 7 días hacia atrás.
- `corregir_comida` (issue 69, migración `mcp_replace_meal`): mismo cálculo y entrada que `confirmar_comida` (modo en `confirmMealWrite.ts`, esquema compartido en `server.ts`); la RPC comparte `private.mcp_build_meal_people` con confirmar y llama a `replace_meal_confirmation` (deshace devolviendo stock y reconfirma, todo o nada). Exige registro previo de cada persona, también el autoconfirmado (`autoConfirmed`); los derivados de ausencia (`auto`) no existen en la base y no se corrigen. Sin confirmar: `not_found`, no crea nada.
- Plan y stock (issue 69, migración `mcp_plan_stock`, `planStockTools.ts`): `cambiar_comida` usa `mealSwitch` (lo de «Cambiar» en la app); `anadir/quitar/mover_stock` llaman a las RPC de stock de la app, y quitarlo todo exige `todo: true`. Los `ajustes` de gramos (`mealAdjust.ts`) repiten las reglas del formulario de confirmar (principales y sus macros con `actualMealMacros`, líneas propias) y mandan `adjusted: true`, que el helper de la base guarda como `adjusted`; si cambia `useMains`/`extrasOf` en la app, revisar aquí.
