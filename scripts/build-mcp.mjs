// Empaqueta las Edge Functions que comparten el cálculo con la app (`mcp` desde src/mcp y `reader` desde src/reader),
// cada una en un solo fichero: Deno no entiende el alias `@/` ni los imports sin extensión de src/. `@/lib/supabase` se
// cambia por el cliente de cada función, que limita lo que puede pedir.
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const path = (relative) => fileURLToPath(new URL(`../${relative}`, import.meta.url))

const buildFunction = (name) => build({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  resolve: {
    alias: [
      { find: /^@\/lib\/supabase$/, replacement: path(`src/${name}/supabaseClient.ts`) },
      { find: /^@\//, replacement: path('src/') },
    ],
  },
  // Sin dependencias externas: lo que se despliega es lo que fija package-lock.json.
  ssr: { noExternal: true, target: 'webworker' },
  build: {
    ssr: path(`src/${name}/main.ts`),
    target: 'es2023',
    outDir: path(`supabase/functions/${name}`),
    emptyOutDir: false,
    minify: false,
    rolldownOptions: { output: { entryFileNames: 'server.bundle.js', codeSplitting: false } },
  },
})

for (const name of ['mcp', 'reader']) await buildFunction(name)
