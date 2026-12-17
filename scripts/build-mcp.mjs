// Empaqueta src/mcp en un solo fichero para la Edge Function `mcp`: Deno no entiende el alias `@/` ni los imports sin
// extensión de src/. `@/lib/supabase` se cambia por el cliente de solo lectura de la función.
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const path = (relative) => fileURLToPath(new URL(`../${relative}`, import.meta.url))

await build({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  resolve: {
    alias: [
      { find: /^@\/lib\/supabase$/, replacement: path('src/mcp/supabaseClient.ts') },
      { find: /^@\//, replacement: path('src/') },
    ],
  },
  // Sin dependencias externas: lo que se despliega es lo que fija package-lock.json.
  ssr: { noExternal: true, target: 'webworker' },
  build: {
    ssr: path('src/mcp/main.ts'),
    target: 'es2023',
    outDir: path('supabase/functions/mcp'),
    emptyOutDir: false,
    minify: false,
    rolldownOptions: { output: { entryFileNames: 'server.bundle.js', codeSplitting: false } },
  },
})
