---
paths:
  - "src/mcp/**"
  - "supabase/functions/mcp/**"
  - "scripts/build-mcp.mjs"
  - "docs/mcp.md"
---

# MCP de solo lectura (fase 26, ruta B)

- Conexión de clientes, secretos, rotación y despliegue: `docs/mcp.md`.
- La función usa `service_role`, que se salta la RLS: las barreras son `readOnlyFetch` (solo GET a `READABLE_TABLES`) y el filtro por `Owner`. Los datos personales de la otra persona se leen para repartir raciones, pero no pueden salir: toda herramienta nueva lleva un test de fuga con valores centinela (`src/mcp/tools.test.ts`).
- Las cifras salen de `src/lib` (mismo cálculo que «Hoy»); no duplicar cuentas en `src/mcp`. `@/lib/supabase` se sustituye por `src/mcp/supabaseClient.ts` al empaquetar: ese código no puede importar nada que dependa del navegador.
- Vercel no despliega esta función: al cambiar cálculos de `src/lib` que use el MCP, o las tablas que leen, el flujo `deploy-functions.yml` lo redespliega solo al fusionar en `master` (empaqueta con `npm run mcp:build`). `npm run mcp:deploy` queda para desplegar a mano.
- Las Edge Functions van en UTC: usar `madridNow()`, nunca `new Date()` a secas.
