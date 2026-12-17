// Servidor MCP de solo lectura (fase 26, ruta B). El código está en src/mcp y usa el mismo cálculo que la app;
// `server.bundle.js` lo genera `npm run mcp:build` y no se commitea. Conexión y token: docs/mcp.md.
// verify_jwt = false en config.toml: la autenticación es el token MCP_ACCESS_TOKEN, no un JWT de Supabase.
import { handler } from './server.bundle.js'

Deno.serve((request) => handler(request))
