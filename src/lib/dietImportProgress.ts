import type { ChunkRow } from '@/lib/dietImportJob'

// Fases que entiende la persona (no «3 de 7 trozos»).
export type PhaseStatus = 'done' | 'active' | 'pending' | 'failed'
export type Phase = { id: string; label: string; status: PhaseStatus }

// Por qué falló una importación y, por tanto, qué salida tiene:
// - file: es del archivo (no se lee, no tiene texto, demasiado largo…): solo sirve otro archivo.
// - transient: no es del archivo (Gemini saturado, cupo por minuto, red): se puede reintentar.
// - daily: se acabó el cupo diario: reintentar hoy no sirve.
// - unavailable: la importación con Gemini no está disponible o ha gastado todos sus intentos: solo a mano.
export type FailureKind = 'file' | 'transient' | 'daily' | 'unavailable'

const DAILY = new Set(['daily', 'household_daily', 'household_model_daily'])
const FILE = new Set(['blocked', 'bad_request', 'empty', 'too_long', 'document_too_long', 'invalid', 'extraction'])
const UNAVAILABLE = new Set(['not_configured', 'job_budget'])

export function failureKind(reason: string): FailureKind {
  if (DAILY.has(reason)) return 'daily'
  if (FILE.has(reason)) return 'file'
  if (UNAVAILABLE.has(reason)) return 'unavailable'
  return 'transient'
}

const READING = 'Leyendo el documento'
const COMPLETING = 'Completando platos y alimentos'

type RowLike = Pick<ChunkRow, 'id' | 'kind' | 'week' | 'status'>

// Un trozo opcional que falla o se abandona no frena nada: cuenta como hecho.
function rowState(row: RowLike, optional: boolean, skipped: boolean): 'done' | 'failed' | 'open' {
  if (skipped) return 'done'
  if (row.status === 'done') return 'done'
  if (row.status === 'failed') return optional ? 'done' : 'failed'
  return 'open'
}

// Agrupa las filas del trabajo en fases de usuario y marca la primera sin acabar como «en curso».
// Sin filas (se está extrayendo el texto o esperando el índice) solo hay «Leyendo el documento».
export function importPhases(
  rows: readonly RowLike[],
  isOptional: (row: RowLike) => boolean = () => false,
  skipped: ReadonlySet<string> = new Set(),
): Phase[] {
  const outline = rows.filter((row) => row.kind === 'outline')
  const groups: { id: string; label: string; rows: RowLike[] }[] = [{ id: 'outline', label: READING, rows: outline }]
  const fixed = rows.filter((row) => row.kind === 'fixed')
  if (fixed.length > 0) groups.push({ id: 'fixed', label: 'Comidas de todos los días', rows: fixed })
  const weeks = [...new Set(rows.filter((row) => row.kind === 'week' && row.week !== null).map((row) => row.week as number))].sort((a, b) => a - b)
  for (const week of weeks) groups.push({ id: `week-${week}`, label: `Semana ${week}`, rows: rows.filter((row) => row.kind === 'week' && row.week === week) })
  const rest = rows.filter((row) => row.kind === 'dishes' || row.kind === 'foods')
  if (rest.length > 0) groups.push({ id: 'rest', label: COMPLETING, rows: rest })

  let activeTaken = false
  return groups.map(({ id, label, rows: members }) => {
    const states = members.map((row) => rowState(row, isOptional(row), skipped.has(row.id)))
    let status: PhaseStatus
    if (members.length > 0 && states.every((state) => state === 'done')) status = 'done'
    else if (states.includes('failed')) {
      status = 'failed'
      activeTaken = true
    } else if (!activeTaken) {
      status = 'active'
      activeTaken = true
    } else status = 'pending'
    return { id, label, status }
  })
}

// «1:12» o «1:02:03».
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const seconds = String(total % 60).padStart(2, '0')
  const minutes = Math.floor(total / 60)
  if (minutes < 60) return `${minutes}:${seconds}`
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${seconds}`
}

export const currentPhase = (phases: readonly Phase[] | undefined): Phase | undefined =>
  phases?.find((phase) => phase.status === 'active' || phase.status === 'failed')

const join = (labels: string[]) => (labels.length <= 1 ? labels.join('') : `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`)

// Lo que se pierde al cancelar (el cupo ya gastado no vuelve).
export function cancelDetail(phases: readonly Phase[] | undefined): string {
  const done = (phases ?? [])
    .filter((phase) => phase.status === 'done' && (phase.id.startsWith('week-') || phase.id === 'fixed'))
    .map((phase) => phase.label.charAt(0).toLowerCase() + phase.label.slice(1))
  if (done.length === 0) return 'Se pierde lo avanzado y el cupo de Gemini que ya se ha usado.'
  return `Se pierde lo que ya ha leído Gemini (${join(done)}) y el cupo que ya se ha usado.`
}

// Qué falta, para el aviso de un fallo con trozos buenos conservados.
export function missingText(phases: readonly Phase[] | undefined): string | null {
  const failed = (phases ?? []).filter((phase) => phase.status === 'failed').map((phase) => phase.label)
  if (failed.length === 0) return null
  return `Falta: ${join(failed)}.`
}

