// Estima las kcal y macros de lo que comió una persona fuera de casa (fase 50). Recibe el hogar, la comida y el texto
// escrito (nunca fotos). Con verify_jwt (por defecto) y pertenencia al hogar comprobada con RLS. Confirmar una comida
// nunca depende de esta función: si Gemini falla, el cliente sigue con los tamaños. Solo logs con { step, status }.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { jsonReply as reply, preflightResponse } from '../_shared/cors.ts'
import {
  cleanText,
  estimatePrompt,
  fakeEstimate,
  geminiEstimateBody,
  modelChain,
  outcomeOf,
  readEstimateEnv,
  readGeminiAnswer,
  type EstimateMacros,
  type ModelStep,
} from '../_shared/mealEstimate.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MEAL_LABEL: Record<string, string> = {
  breakfast: 'desayuno',
  mid_morning: 'media mañana',
  lunch: 'almuerzo',
  snack: 'merienda',
  dinner: 'cena',
}

// Una llamada a un modelo: la respuesta válida o null (error de red, timeout, 4xx/5xx o respuesta inservible).
async function ask(step: ModelStep, key: string, prompt: string): Promise<EstimateMacros | null> {
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${step.model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify(geminiEstimateBody(prompt)),
      signal: AbortSignal.timeout(step.timeoutMs),
    })
    const answer = response.status === 200 ? readGeminiAnswer(await response.json().catch(() => null)) : null
    if (outcomeOf(response.status, answer) === 'ok') return answer
    console.error('meal-estimate', { step: 'gemini', model: step.model, status: response.status })
  } catch (error) {
    console.error('meal-estimate', { step: 'gemini', model: step.model, reason: (error as { name?: string }).name ?? 'network' })
  }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflightResponse()
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: auth } = await user.auth.getUser()
  if (!auth.user) return reply(401, { error: 'unauthorized' })

  const body = (await req.json().catch(() => null)) as { householdId?: unknown; meal?: unknown; text?: unknown } | null
  const text = cleanText(body?.text)
  const household = body?.householdId
  const meal = typeof body?.meal === 'string' ? MEAL_LABEL[body.meal] : undefined
  if (text === null || typeof household !== 'string' || !UUID.test(household) || !meal) {
    return reply(400, { error: 'invalid_text' })
  }

  // Con RLS: solo ve su casa quien es miembro.
  const { data: home } = await user.from('households').select('id').eq('id', household).maybeSingle()
  if (!home) return reply(404, { error: 'not_found' })

  const env = readEstimateEnv((name) => Deno.env.get(name))
  if (env.fake) return reply(200, { macros: fakeEstimate(text) })

  const chain = modelChain(env)
  if (chain.length === 0) return reply(503, { error: 'unavailable' })

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
  const prompt = estimatePrompt(text, meal)
  for (const step of chain) {
    const claim = await admin.rpc('claim_meal_estimate', { p_household: household, p_model: step.model, p_daily: step.daily })
    const claimed = claim.data as { ok?: boolean; call_id?: number } | null
    if (claim.error || !claimed?.ok) {
      if (claim.error) console.error('meal-estimate', { step: 'claim', reason: claim.error.code })
      continue
    }
    const macros = await ask(step, env.geminiKey ?? '', prompt)
    const finish = await admin.rpc('finish_meal_estimate', { p_call: claimed.call_id, p_outcome: macros ? 'ok' : 'next' })
    if (finish.error) console.error('meal-estimate', { step: 'finish', reason: finish.error.code })
    if (macros) return reply(200, { macros })
  }
  return reply(503, { error: 'unavailable' })
})
