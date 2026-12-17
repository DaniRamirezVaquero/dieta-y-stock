// Busca los macros por 100 g de un alimento genérico (crudo) en USDA FoodData Central. Solo recibe el nombre del
// alimento. Con verify_jwt (por defecto): solo usuarios autenticados. Solo logs con { step, status|reason }.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { jsonReply as reply, preflightResponse } from '../_shared/cors.ts'
import { isLocalSupabaseUrl } from '../_shared/gemini.ts'
import { FETCH_TIMEOUT_MS } from '../_shared/mercadona.ts'
import { parseUsdaSearch, searchUrl, translateFood, type UsdaCandidate } from '../_shared/usdaFoods.ts'

const MAX_NAME_LENGTH = 80
const FAKE_CANDIDATES: UsdaCandidate[] = [
  { description: 'Fake food, raw', macros: { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2 } },
]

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
  const name = body && typeof body === 'object' ? (body as { name?: unknown }).name : null
  if (typeof name !== 'string' || name.trim() === '' || name.length > MAX_NAME_LENGTH) return reply(400, { error: 'invalid_name' })

  const term = translateFood(name)
  if (!term) return reply(200, { candidates: [] })

  if (Deno.env.get('USDA_FAKE') === '1' && isLocalSupabaseUrl(url)) return reply(200, { candidates: FAKE_CANDIDATES })

  const apiKey = Deno.env.get('USDA_API_KEY') ?? ''
  if (apiKey === '') {
    console.error('food-search', { step: 'config', reason: 'missing_key' })
    return reply(503, { error: 'not_configured' })
  }
  try {
    const res = await fetch(searchUrl(term.query, apiKey), { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    if (!res.ok) {
      console.error('food-search', { step: 'fetch', status: res.status })
      return reply(502, { error: 'upstream' })
    }
    return reply(200, { candidates: parseUsdaSearch(await res.json(), term.head, term.raw) })
  } catch {
    console.error('food-search', { step: 'fetch', reason: 'network' })
    return reply(502, { error: 'upstream' })
  }
})
