import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { withDataCache } from './dataCache'
// Antes de crear el cliente: supabase-js consume el hash de la URL y hay que leerlo primero.
import './recoveryLink'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY. Copia .env.example a .env.local y rellénalas.',
  )
}

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  global: { fetch: withDataCache((input, init) => fetch(input, init)) },
})
