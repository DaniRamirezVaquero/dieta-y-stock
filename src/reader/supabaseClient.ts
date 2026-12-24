import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { readEnv } from '../mcp/env'
import { readerFetch } from './readerFetch'

// Sustituye a `@/lib/supabase` en el paquete de la función `reader` (alias en scripts/build-mcp.mjs).
export const supabase = createClient<Database>(readEnv('SUPABASE_URL'), readEnv('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: readerFetch((input, init) => fetch(input, init)) },
})
