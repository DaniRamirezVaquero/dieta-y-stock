// Lo que ve el nutricionista (fase 59), en solo lectura. El código está en src/reader y usa el mismo cálculo que la app;
// `server.bundle.js` lo genera `npm run mcp:build` y no se commitea.
// verify_jwt queda activo (por defecto) y, además, la función pregunta a Auth quién llama y comprueba su vínculo.
import { handler } from './server.bundle.js'

Deno.serve((request) => handler(request))
