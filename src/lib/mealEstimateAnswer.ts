import { extractJson } from '@/lib/dietSchema'
import type { Macros } from '@/lib/nutrition'
import { failure, type Result } from '@/lib/result'
import { parseEstimate, TEXT_MAX } from '../../supabase/functions/_shared/mealEstimate.ts'

export const UNRECOGNIZED_ANSWER = 'No reconozco la respuesta. Copia el mensaje entero de Gemini o escribe las kcal.'

// «650,5» sin comillas rompería el JSON: se pasa a punto solo cuando va como valor.
const fixDecimalCommas = (json: string): string => json.replace(/(:\s*)(\d+),(\d+)(?=\s*[,}\n\r])/g, '$1$2.$3')

// Un número que llega como texto («650» o «650,5») también vale.
function numeric(value: unknown): unknown {
  if (typeof value !== 'string') return value
  const clean = value.trim().replace(',', '.')
  return clean !== '' && /^\d*\.?\d+$/.test(clean) ? Number(clean) : value
}

// Lee lo que la persona pega de la app de Gemini: un JSON { descripcion, kcal, protein, carbs, fat }, con o sin bloque de
// código y con texto alrededor. Valida con las mismas reglas que la función del servidor.
export function parsePastedEstimate(raw: string): Result<{ macros: Macros; description: string | null }> {
  let json: unknown
  try {
    json = JSON.parse(fixDecimalCommas(extractJson(raw)))
  } catch {
    return failure(UNRECOGNIZED_ANSWER)
  }
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return failure(UNRECOGNIZED_ANSWER)
  const item = json as Record<string, unknown>
  const macros = parseEstimate({
    kcal: numeric(item.kcal),
    protein: numeric(item.protein),
    carbs: numeric(item.carbs),
    fat: numeric(item.fat),
  })
  if (!macros) return failure(UNRECOGNIZED_ANSWER)
  const text = typeof item.descripcion === 'string' ? item.descripcion.trim().replace(/\s+/g, ' ').slice(0, TEXT_MAX) : ''
  return { data: { macros, description: text === '' ? null : text }, error: null }
}
