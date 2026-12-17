import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { readEnv } from './env'
import { readOnlyFetch } from './readOnlyFetch'

// Sustituye a `@/lib/supabase` en el paquete de la función (alias en scripts/build-mcp.mjs): las mismas consultas de la
// app, con la clave que solo existe dentro de la función y sin poder escribir.
export const supabase = createClient<Database>(readEnv('SUPABASE_URL'), readEnv('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: readOnlyFetch((input, init) => fetch(input, init)) },
})
