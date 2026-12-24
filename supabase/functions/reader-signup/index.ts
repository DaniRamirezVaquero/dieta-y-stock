// Crea la cuenta del nutricionista si su enlace sigue abierto (fase 59). Solo la crea: después entra con su contraseña y
// acepta la invitación con `accept_reader_invite`, como cualquier cuenta. Solo logs con { step, reason }.
// Sin verify_jwt (config.toml): quien llama aún no tiene sesión; la llave es el token de la invitación.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { jsonReply as reply, preflightResponse } from '../_shared/cors.ts'
import { signUpReader } from '../_shared/readerSignup.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflightResponse()
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const options = { auth: { persistSession: false, autoRefreshToken: false } }
  const result = await signUpReader(await req.json().catch(() => null), {
    inviteStatus: async (token) => {
      const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', options)
      const { data, error } = await anon.rpc('reader_invite_status', { invite_token: token })
      if (error) console.error('reader-signup', { step: 'invite', reason: error.code })
      return error ? null : String((data as { status?: unknown } | null)?.status)
    },
    createUser: async (email, password) => {
      const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', options)
      const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
      if (!error) return null
      console.error('reader-signup', { step: 'create', reason: error.code ?? error.status })
      return error.code ?? 'unknown'
    },
  })
  return reply(result.status, result.body)
})
