// Devuelve el EAN de un producto de Mercadona (lo pide la ficha del alimento) y lo guarda en la copia.
// Con verify_jwt (por defecto): solo usuarios autenticados. Solo logs con { step, status|reason }.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { jsonReply as reply, preflightResponse } from '../_shared/cors.ts'
import { isLocalSupabaseUrl } from '../_shared/gemini.ts'
import { apiUrl, FETCH_TIMEOUT_MS, isValidProductId } from '../_shared/mercadona.ts'
import { FAKE_EAN } from '../_shared/mercadonaFake.ts'

const EAN_PATTERN = /^\d{8,14}$/

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflightResponse()
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: auth } = await user.auth.getUser()
  if (!auth.user) return reply(401, { error: 'unauthorized' })

  const body = await req.json().catch(() => null)
  const productId = body && typeof body === 'object' ? (body as { productId?: unknown }).productId : null
  if (!isValidProductId(productId)) return reply(400, { error: 'invalid_product' })

  // Ya en la copia: no se llama a Mercadona.
  const { data: row } = await user.from('mercadona_products').select('ean').eq('id', productId).maybeSingle()
  if (!row) return reply(404, { error: 'product_not_found' })
  if (row.ean) return reply(200, { ean: row.ean })

  let ean: string | null = null
  if (Deno.env.get('MERCADONA_FAKE') === '1' && isLocalSupabaseUrl(url)) {
    ean = FAKE_EAN
  } else {
    try {
      const res = await fetch(apiUrl(`products/${productId}/`, Deno.env.get('MERCADONA_WAREHOUSE') ?? ''), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      })
      if (res.status === 404) return reply(404, { error: 'product_not_found' })
      if (!res.ok) {
        console.error('mercadona-product', { step: 'fetch', status: res.status })
        return reply(502, { error: 'upstream' })
      }
      const json = (await res.json()) as { ean?: unknown }
      ean = typeof json.ean === 'string' && EAN_PATTERN.test(json.ean) ? json.ean : null
    } catch {
      console.error('mercadona-product', { step: 'fetch', reason: 'network' })
      return reply(502, { error: 'upstream' })
    }
  }
  if (!ean) return reply(404, { error: 'ean_not_found' })

  // Solo se toca el ean, con el cliente admin (la tabla es de solo lectura para los usuarios).
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
  const { error } = await admin.from('mercadona_products').update({ ean }).eq('id', productId)
  if (error) console.error('mercadona-product', { step: 'save', reason: error.code })
  return reply(200, { ean })
})
