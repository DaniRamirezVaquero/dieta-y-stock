import { readEnv } from './env'
import { createHandler } from './server'

// Entrada del paquete de la Edge Function `mcp` (scripts/build-mcp.mjs).
// Una pareja token/persona por cada quien tenga acceso (las dos personas del hogar). La segunda es opcional:
// sin sus secretos, esa persona simplemente no puede entrar y la primera sigue igual.
export const handler = createHandler({
  users: [
    { token: readEnv('MCP_ACCESS_TOKEN'), userId: readEnv('MCP_USER_ID') },
    { token: readEnv('MCP_ACCESS_TOKEN_2'), userId: readEnv('MCP_USER_ID_2') },
  ],
  // Los tokens de escritura son aparte de los de lectura y cada uno es de la misma persona que su pareja de arriba.
  writers: [
    { token: readEnv('MCP_WRITE_TOKEN'), userId: readEnv('MCP_USER_ID') },
    { token: readEnv('MCP_WRITE_TOKEN_2'), userId: readEnv('MCP_USER_ID_2') },
  ],
})
