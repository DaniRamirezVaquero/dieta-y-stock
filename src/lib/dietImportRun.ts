import {
  fixPrompt,
  parseChunkAnswer,
  parseOutline,
  undeclaredDishes,
  undeclaredFoods,
  undeclaredUnits,
  type ChunkPart,
  type ChunkSpec,
  type MissingFood,
  type Outline,
} from '@/lib/dietChunks'
import type { Catalog } from '@/lib/dietImport'
import type { ChunkRow } from '@/lib/dietImportJob'
import { STALE_RUNNING_MS } from '../../supabase/functions/_shared/limits.ts'

export const MAX_PARALLEL = 4

// Lo que el conductor recuerda de cada trozo: su especificación, su prompt original, si ya se le pidió la corrección y el
// prompt vigente (la corrección) para que un reintento del servidor relance ese y no el original.
export type ChunkMemo = { spec: ChunkSpec; prompt: string; fixSent: boolean; active?: string }

export type Step =
  | { kind: 'run'; chunkId: string; prompt: string } // lanzar (o relanzar con la corrección) un trozo
  | { kind: 'fail'; reason: string } // clave para importFailureMessage
  | { kind: 'outlineReady'; outline: Outline } // crear el resto de trozos
  | { kind: 'complementNeeded'; foods: MissingFood[]; dishes: string[]; parts: ChunkPart[] } // platos y alimentos que nadie declaró: pedirlos
  | { kind: 'merge'; parts: ChunkPart[] } // todos válidos, en el orden de la dieta

export type RunPlan = { steps: Step[]; done: number; total: number; waiting: boolean }

type Input = {
  rows: ChunkRow[]
  memo: Record<string, ChunkMemo>
  outline: Outline | null
  catalog: Catalog
  inFlight: ReadonlySet<string>
  now: number
  // Trozos opcionales que el cliente abandonó (la función dio error): cuentan como hechos y vacíos.
  skipped?: ReadonlySet<string>
  // El trozo de complemento se pide una sola vez, salga bien o mal.
  complementRequested?: boolean
}

type Checked = { ok: true; outline?: Outline; part?: ChunkPart } | { ok: false; errors: string[] }

function check(row: ChunkRow, memo: ChunkMemo, outline: Outline | null): Checked {
  const answer = row.answer ?? ''
  if (row.kind === 'outline') {
    const parsed = parseOutline(answer)
    return parsed.ok ? { ok: true, outline: parsed.outline } : parsed
  }
  if (!outline) return { ok: false, errors: [] }
  const parsed = parseChunkAnswer(memo.spec, outline, answer)
  return parsed.ok ? { ok: true, part: parsed.part } : parsed
}

const isDue = (row: ChunkRow, now: number) => row.retryAfter === null || new Date(row.retryAfter).getTime() <= now
// Un `running` sin noticias más tiempo del que la función tarda como mucho: murió a mitad (o falló al guardar).
const isStaleRunning = (row: ChunkRow, now: number) =>
  row.status === 'running' && now - new Date(row.updatedAt).getTime() > STALE_RUNNING_MS

// Decide los siguientes pasos a partir de las filas del trabajo; no tiene efectos.
// El trozo de alimentos y el de complemento son extras: si fallan o no validan, lo que pedían se crea vacío en la revisión.
// `skipped` solo vale para extras: una fila sin memo que el cliente apartó (complemento sin reconocer); un trozo obligatorio
// con memo que acabe en `skipped` sigue siendo obligatorio.
export const isOptional = (row: ChunkRow, memo: Record<string, ChunkMemo>, skipped?: ReadonlySet<string>) =>
  row.kind === 'foods' || memo[row.id]?.spec.complement === true || (memo[row.id] === undefined && skipped?.has(row.id) === true)

export function nextSteps({ rows, memo, outline, catalog, inFlight, now, skipped, complementRequested }: Input): RunPlan {
  const optional = (row: ChunkRow) => isOptional(row, memo, skipped)
  const failed = rows.find((row) => row.status === 'failed' && !optional(row))
  const total = rows.length
  if (failed) return { steps: [{ kind: 'fail', reason: failed.error ?? 'busy' }], done: 0, total, waiting: false }

  const steps: Step[] = []
  const parts: ChunkPart[] = []
  let done = 0
  let outlineFound: Outline | null = null
  let capacity = MAX_PARALLEL - rows.filter((row) => (row.status === 'running' && !isStaleRunning(row, now)) || inFlight.has(row.id)).length

  for (const row of rows) {
    const known = memo[row.id]
    // Un trozo opcional sin memo (no se encontró al crearlo) o abandonado cuenta como hecho y vacío: no bloquea la unión.
    if (optional(row) && (!known || skipped?.has(row.id))) {
      done += 1
      continue
    }
    if (!known || inFlight.has(row.id)) continue
    if (row.status === 'failed') {
      done += 1 // solo llega aquí un trozo opcional fallido
    } else if (row.status === 'done') {
      const checked = check(row, known, outline)
      if (checked.ok) {
        done += 1
        if (checked.outline) outlineFound = checked.outline
        if (checked.part) parts.push(checked.part)
      } else if (known.fixSent && optional(row)) {
        done += 1
      } else if (known.fixSent) {
        return { steps: [{ kind: 'fail', reason: 'invalid' }], done, total, waiting: false }
      } else if (capacity > 0 && (outline || row.kind === 'outline')) {
        const fix = fixPrompt(known.prompt, row.answer ?? '', checked.errors)
        if (fix === null && optional(row)) {
          done += 1
        } else if (fix === null) {
          return { steps: [{ kind: 'fail', reason: 'invalid' }], done, total, waiting: false }
        } else {
          capacity -= 1
          steps.push({ kind: 'run', chunkId: row.id, prompt: fix })
        }
      }
    } else if (((row.status === 'queued' && isDue(row, now)) || isStaleRunning(row, now)) && capacity > 0) {
      capacity -= 1
      steps.push({ kind: 'run', chunkId: row.id, prompt: known.active ?? known.prompt })
    }
  }

  const waiting = rows.some((row) => row.status === 'queued' && !isDue(row, now))
  if (steps.length > 0) return { steps, done, total, waiting }
  if (!outline && outlineFound) return { steps: [{ kind: 'outlineReady', outline: outlineFound }], done, total, waiting }
  if (outline && total > 1 && done === total) {
    // Una sola vez: la guarda es la bandera del conductor, no que exista una fila o que su parte esté vacía.
    if (!complementRequested) {
      // Alimentos sin declarar y, de los conocidos, las unidades de las que faltan los gramos.
      const foods = [...undeclaredFoods(parts, catalog), ...undeclaredUnits(parts, catalog)]
      const dishes = undeclaredDishes(parts, catalog)
      if (foods.length > 0 || dishes.length > 0) {
        return { steps: [{ kind: 'complementNeeded', foods, dishes, parts }], done, total, waiting }
      }
    }
    return { steps: [{ kind: 'merge', parts }], done, total, waiting }
  }
  return { steps: [], done, total, waiting }
}
