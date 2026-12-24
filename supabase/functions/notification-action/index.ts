// Botones de los avisos nativos que escriben (issue 73). Lo llama el APK sin sesión: verify_jwt = false y la barrera
// es el token firmado que viajó en el propio aviso (_shared/actionToken.ts). Hoy solo «Tomado» del batido.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { verifyAction } from '../_shared/actionToken.ts'

const reply = (status: number, body: Record<string, unknown> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })
  const input = (await req.json().catch(() => null)) as { token?: unknown } | null
  const claims = await verifyAction(Deno.env.get('NOTIFICATIONS_CRON_SECRET') ?? '', input?.token, Date.now() / 1000)
  if (!claims) return reply(401, { error: 'unauthorized' })

  const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
  const { data, error } = await admin.rpc('notification_shake_taken', { person: claims.u, hid: claims.h, on_date: claims.d })
  if (error) {
    console.error('notification-action', { step: 'shake', reason: error.code })
    return reply(409, { error: 'not_recorded' })
  }
  return reply(200, { result: data })
})
