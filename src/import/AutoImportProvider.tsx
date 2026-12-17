import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '@/auth/useAuth'
import {
  chunkPrompt,
  planComplement,
  mergeChunks,
  outlinePrompt,
  planChunks,
  promptFits,
  type ChunkPart,
  type ChunkSpec,
  type MissingFood,
  type Outline,
} from '@/lib/dietChunks'
import { extractDocumentText } from '@/lib/documentText'
import type { Catalog } from '@/lib/dietImport'
import {
  addChunks,
  deleteImportJob,
  fetchChunks,
  importFailureMessage,
  runChunk,
  startImportJob,
} from '@/lib/dietImportJob'
import { nextSteps, type ChunkMemo, type Step } from '@/lib/dietImportRun'
import { parseDietJson } from '@/lib/dietSchema'
import { AutoImportContext, type AutoImportState, type AutoImportValue } from './autoImportContext'

export const POLL_MS = 2000
// Tope global de una importación: pasado este tiempo se da por fallida aunque algún trozo siga «en marcha».
export const MAX_JOB_MS = 10 * 60_000
const MAX_POLL_FAILURES = 3
const MERGE_FAILED = 'La dieta unida no encaja con la plantilla. La tienes en «Pega la respuesta» para corregirla a mano.'
const OUTLINE_SPEC: ChunkSpec = { kind: 'outline', week: null, position: 0, dishes: [], foods: [] }

// Todo lo de una importación en curso vive aquí, en refs: no debe volver a pintar la app en cada sondeo.
type Run = {
  householdId: string
  jobId: string | null
  text: string
  catalog: Catalog
  memo: Record<string, ChunkMemo>
  outline: Outline | null
  inFlight: Set<string>
  // El trozo de complemento (platos y alimentos que faltan) se pide una sola vez, salga bien o mal.
  complementRequested: boolean
  // Trozos opcionales abandonados tras un error de la función.
  skipped: Set<string>
  failures: number
  startedAt: number
  stopped: boolean
  timer: ReturnType<typeof setTimeout> | null
}

const sameState = (a: AutoImportState, b: AutoImportState) =>
  a.phase === b.phase &&
  (a.phase !== 'working' || (b.phase === 'working' && a.done === b.done && a.total === b.total && a.waiting === b.waiting))

// Conduce la importación con Gemini desde un proveedor montado por encima de las rutas: cambiar de pantalla no la para.
// Recargar o cerrar la app sí la abandona (el texto del documento no se guarda en ningún sitio).
export function AutoImportProvider({ children, pollMs = POLL_MS, maxJobMs = MAX_JOB_MS }: { children: ReactNode; pollMs?: number; maxJobMs?: number }) {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [state, setState] = useState<AutoImportState>({ phase: 'idle' })
  const run = useRef<Run | null>(null)
  const signedOut = auth.status === 'signedOut'
  const lastHousehold = useRef(householdId)

  const show = useCallback((next: AutoImportState) => {
    setState((current) => (sameState(current, next) ? current : next))
  }, [])

  const stopRun = useCallback(() => {
    const current = run.current
    if (!current) return
    current.stopped = true
    if (current.timer) clearTimeout(current.timer)
    if (current.jobId) void deleteImportJob(current.jobId)
    run.current = null
  }, [])

  // Termina la importación (bien o mal) dejando el resultado a la vista y el trabajo borrado.
  const finish = useCallback(
    (current: Run, next: AutoImportState) => {
      if (current.stopped) return
      current.stopped = true
      if (current.jobId) void deleteImportJob(current.jobId)
      run.current = null
      show(next)
    },
    [show],
  )

  const failWith = useCallback(
    (current: Run, message: string, partialJson: string | null = null) => finish(current, { phase: 'failed', message, partialJson }),
    [finish],
  )

  const launch = useCallback(
    (current: Run, step: Extract<Step, { kind: 'run' }>) => {
      const known = current.memo[step.chunkId]
      // Si el prompt no es el original es la corrección: solo se pide una vez, y un reintento posterior relanza esta.
      if (step.prompt !== known.prompt) current.memo[step.chunkId] = { ...known, fixSent: true, active: step.prompt }
      current.inFlight.add(step.chunkId)
      void runChunk(step.chunkId, step.prompt).then((outcome) => {
        current.inFlight.delete(step.chunkId)
        if (outcome.kind !== 'error') return
        // El trozo de alimentos y el de complemento son extras: si la función da error (cupo, tope, migración sin aplicar) se une sin él.
        if (known.spec.kind === 'foods' || known.spec.complement) current.skipped.add(step.chunkId)
        else failWith(current, outcome.message)
      })
    },
    [failWith],
  )

  const createRest = useCallback(
    async (current: Run, outline: Outline) => {
      current.outline = outline
      const specs = planChunks(outline, current.catalog)
      const prompts = specs.map((spec) => chunkPrompt(spec, outline, current.text, current.catalog))
      if (!prompts.every(promptFits)) return failWith(current, importFailureMessage('document_too_long'))
      const added = await addChunks(current.householdId, current.jobId ?? '', specs)
      if (current.stopped) return
      if (added.error) return failWith(current, added.error.message)
      specs.forEach((spec, index) => {
        const created = added.data.find((item) => item.kind === spec.kind && item.week === spec.week && item.position === spec.position)
        if (created) current.memo[created.id] = { spec, prompt: prompts[index], fixSent: false }
      })
    },
    [failWith],
  )

  // Pide, en la petición final, las recetas de los platos que ningún trozo declaró y los datos de los alimentos que
  // faltan. Es un extra: si no se puede crear el trozo (migración sin desplegar, prompt largo), se une sin él y lo que
  // faltaba se crea vacío en la revisión. Si el prompt con el documento no cabe, se piden solo los alimentos.
  const createComplement = useCallback(
    async (current: Run, foods: MissingFood[], dishes: string[], parts: ChunkPart[], merge: (parts: ChunkPart[]) => void) => {
      current.complementRequested = true
      const plan = planComplement(foods, dishes, Object.keys(current.memo).length, current.catalog, current.text)
      if (!plan) return merge(parts)
      const added = await addChunks(current.householdId, current.jobId ?? '', plan.specs)
      if (current.stopped) return
      if (added.error) return merge(parts)
      plan.specs.forEach((spec, index) => {
        const created = added.data.find((item) => item.kind === spec.kind && item.position === spec.position)
        if (created) current.memo[created.id] = { spec, prompt: plan.prompts[index], fixSent: false }
      })
      // Una fila del complemento que no se reconoce cuenta como hecha y vacía: no debe bloquear la unión.
      for (const item of added.data) if (!current.memo[item.id]) current.skipped.add(item.id)
    },
    [],
  )

  const mergeAndFinish = useCallback(
    (current: Run, parts: ChunkPart[]) => {
      if (!current.outline) return
      const merged = mergeChunks(current.outline, parts, current.catalog)
      const json = JSON.stringify(merged, null, 2)
      const parsed = parseDietJson(merged)
      if (parsed.ok) finish(current, { phase: 'ready', file: parsed.file, json })
      else failWith(current, MERGE_FAILED, json)
    },
    [finish, failWith],
  )

  const tick = useCallback(
    async function runTick(current: Run) {
      try {
        if (Date.now() - current.startedAt > maxJobMs) return failWith(current, importFailureMessage('busy'))
        const fetched = await fetchChunks(current.jobId ?? '')
        if (current.stopped) return
        if (fetched.error) {
          current.failures += 1
          if (current.failures >= MAX_POLL_FAILURES) return failWith(current, fetched.error.message)
        } else {
          current.failures = 0
          const plan = nextSteps({ rows: fetched.data, memo: current.memo, outline: current.outline, catalog: current.catalog, inFlight: current.inFlight, now: Date.now(), skipped: current.skipped, complementRequested: current.complementRequested })
          if (current.outline) show({ phase: 'working', done: plan.done, total: plan.total, waiting: plan.waiting })
          for (const step of plan.steps) {
            if (current.stopped) return
            if (step.kind === 'run') launch(current, step)
            else if (step.kind === 'fail') return failWith(current, importFailureMessage(step.reason))
            else if (step.kind === 'outlineReady') await createRest(current, step.outline)
            else if (step.kind === 'complementNeeded') {
              if (current.complementRequested) return mergeAndFinish(current, step.parts)
              await createComplement(current, step.foods, step.dishes, step.parts, (parts) => mergeAndFinish(current, parts))
            }
            else return mergeAndFinish(current, step.parts)
          }
        }
        if (!current.stopped) current.timer = setTimeout(() => void runTick(current), pollMs)
      } catch {
        // Un fallo inesperado no debe cortar el sondeo sin avisar.
        failWith(current, importFailureMessage('busy'))
      }
    },
    [failWith, launch, createRest, createComplement, mergeAndFinish, show, pollMs, maxJobMs],
  )

  const start = useCallback(
    (file: File, catalog: Catalog) => {
      if (run.current || !householdId) return
      const current: Run = {
        householdId, jobId: null, text: '', catalog, memo: {}, outline: null, inFlight: new Set(), complementRequested: false, skipped: new Set(), failures: 0, startedAt: Date.now(), stopped: false, timer: null,
      }
      run.current = current
      show({ phase: 'reading' })
      void (async () => {
        try {
          const extracted = await extractDocumentText(file)
          if (current.stopped) return
          if (extracted.error) return failWith(current, extracted.error.message)
          current.text = extracted.data
          // Se comprueba antes de crear nada: un texto que no cabe en el prompt acabaría en un error engañoso de la función.
          const outline = outlinePrompt(current.text, catalog)
          if (!promptFits(outline)) return failWith(current, importFailureMessage('document_too_long'))
          const job = await startImportJob(householdId)
          if (current.stopped) return
          if (job.error) return failWith(current, job.error.message)
          current.jobId = job.data
          const first = await addChunks(householdId, job.data, [OUTLINE_SPEC])
          if (current.stopped) return
          if (first.error) return failWith(current, first.error.message)
          for (const created of first.data) current.memo[created.id] = { spec: OUTLINE_SPEC, prompt: outline, fixSent: false }
          void tick(current)
        } catch {
          failWith(current, importFailureMessage('busy'))
        }
      })()
    },
    [householdId, show, failWith, tick],
  )

  const cancel = useCallback(() => {
    stopRun()
    show({ phase: 'idle' })
  }, [stopRun, show])

  const consume = useCallback(() => {
    setState((current) => (current.phase === 'ready' || current.phase === 'failed' ? { phase: 'idle' } : current))
  }, [])

  // Cerrar sesión o cambiar a otra casa cancela la importación. Una pérdida pasajera de la casa (la sesión se está
  // recargando o falló la lectura de la pertenencia) no: no es una casa distinta. Se compara con la última casa conocida
  // para que el doble montaje de StrictMode no cancele nada.
  useEffect(() => {
    const previous = lastHousehold.current
    if (householdId !== undefined) lastHousehold.current = householdId
    if (signedOut) lastHousehold.current = undefined
    if (signedOut || (householdId !== undefined && previous !== undefined && householdId !== previous)) cancel()
  }, [householdId, signedOut, cancel])

  useEffect(() => stopRun, [stopRun])

  const value = useMemo<AutoImportValue>(() => ({ state, start, cancel, consume }), [state, start, cancel, consume])
  return <AutoImportContext.Provider value={value}>{children}</AutoImportContext.Provider>
}
