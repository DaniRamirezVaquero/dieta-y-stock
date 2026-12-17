import { fixPrompt, type ChunkSpec } from '@/lib/dietChunks'
import type { ChunkRow } from '@/lib/dietImportJob'
import { MAX_PARALLEL } from '@/lib/dietImportRun'
import { parseFoodDataAnswer, type FoodData } from '@/lib/foodData'
import { STALE_RUNNING_MS } from '../../supabase/functions/_shared/limits.ts'

export type FoodDataMemo = { spec: ChunkSpec; prompt: string; fixSent: boolean; active?: string }

export type FoodDataStep =
  | { kind: 'run'; chunkId: string; prompt: string }
  | { kind: 'fail'; reason: string }
  | { kind: 'finish'; data: Map<string, FoodData> }

type Input = {
  rows: ChunkRow[]
  memo: Record<string, FoodDataMemo>
  inFlight: ReadonlySet<string>
  now: number
}

const isDue = (row: ChunkRow, now: number) => row.retryAfter === null || new Date(row.retryAfter).getTime() <= now
const isStale = (row: ChunkRow, now: number) => row.status === 'running' && now - new Date(row.updatedAt).getTime() > STALE_RUNNING_MS

// Decide los siguientes pasos de un trabajo de datos de alimentos; sin efectos. Una respuesta que no encaja se corrige
// una vez; si vuelve a fallar, el trabajo falla (no hay nada que unir sin ella).
export function nextFoodDataSteps({ rows, memo, inFlight, now }: Input): FoodDataStep[] {
  const failed = rows.find((row) => row.status === 'failed')
  if (failed) return [{ kind: 'fail', reason: failed.error ?? 'busy' }]
  const steps: FoodDataStep[] = []
  const merged = new Map<string, FoodData>()
  let capacity = MAX_PARALLEL - rows.filter((row) => (row.status === 'running' && !isStale(row, now)) || inFlight.has(row.id)).length
  let done = 0
  for (const row of rows) {
    const known = memo[row.id]
    // Una fila que no casa con ningún trozo pedido nunca contará como hecha: mejor fallar ya que esperar al tope.
    if (!known) return [{ kind: 'fail', reason: 'invalid' }]
    if (inFlight.has(row.id)) continue
    if (row.status === 'done') {
      const parsed = parseFoodDataAnswer(row.answer ?? '', known.spec.foods)
      if (!parsed.error) {
        done += 1
        for (const [key, value] of parsed.data) merged.set(key, value)
      } else if (known.fixSent) {
        return [{ kind: 'fail', reason: 'invalid' }]
      } else if (capacity > 0) {
        const fix = fixPrompt(known.prompt, row.answer ?? '', [parsed.error.message])
        if (fix === null) return [{ kind: 'fail', reason: 'invalid' }]
        capacity -= 1
        steps.push({ kind: 'run', chunkId: row.id, prompt: fix })
      }
    } else if (((row.status === 'queued' && isDue(row, now)) || isStale(row, now)) && capacity > 0) {
      capacity -= 1
      steps.push({ kind: 'run', chunkId: row.id, prompt: known.active ?? known.prompt })
    }
  }
  if (steps.length > 0) return steps
  if (rows.length > 0 && done === rows.length) return [{ kind: 'finish', data: merged }]
  return []
}
