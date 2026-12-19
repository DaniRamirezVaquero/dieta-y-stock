import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '@/auth/useAuth'
import {
  chunkPrompt,
  planComplement,
  mergeChunks,
  outlinePrompt,
  parseOutline,
  planChunks,
  promptFits,
  type ChunkPart,
  type ChunkSpec,
  type MissingFood,
  type Outline,
} from '@/lib/dietChunks'
import { extractDocumentText } from '@/lib/documentText'
import { fetchDishes } from '@/lib/dishes'
import { fetchFoods } from '@/lib/foods'
import { forgetJob, readStoredJob, storeJob, type StoredJob } from '@/lib/dietImportJobStore'
import type { Catalog } from '@/lib/dietImport'
import {
  addChunks,
  deleteImportJob,
  fetchChunks,
  type ChunkRow,
  importFailureMessage,
  runChunk,
  startImportJob,
} from '@/lib/dietImportJob'
import { failureKind, importPhases, type Phase } from '@/lib/dietImportProgress'
import { isOptional, nextSteps, type ChunkMemo, type Step } from '@/lib/dietImportRun'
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
  fileName: string
  // Arranque para el tiempo transcurrido que ve la persona (`startedAt` es el plazo de la espera y se renueva al reintentar).
  clockStart: number
  // Trozos que fallaron y se pidieron de nuevo en otra fila: ya no cuentan.
  replaced: Set<string>
  phases: Phase[]
}

const READING_PHASES: Phase[] = [{ id: 'outline', label: 'Leyendo el documento', status: 'active' }]
const progressOf = (current: Run) => ({ fileName: current.fileName, startedAt: current.clockStart })
// Si ninguna fase quedó marcada como fallida (el error vino de la llamada, no de una fila), lo es la que estaba en curso.
const withFailure = (phases: Phase[]): Phase[] =>
  phases.some((phase) => phase.status === 'failed') ? phases : phases.map((phase, index, all) => (phase.status === 'active' && all.findIndex((other) => other.status === 'active') === index ? { ...phase, status: 'failed' } : phase))
// Al reintentar, lo que fallaba vuelve a estar en curso.
const withoutFailure = (phases: Phase[]): Phase[] => phases.map((phase) => (phase.status === 'failed' ? { ...phase, status: 'active' } : phase))
const phasesKey = (phases: Phase[] | undefined) => (phases ?? []).map((phase) => `${phase.id}:${phase.status}`).join('|')

const sameState = (a: AutoImportState, b: AutoImportState) =>
  a.phase === b.phase &&
  (a.phase === 'idle' || (b.phase !== 'idle' && phasesKey(a.phases) === phasesKey(b.phases) && a.fileName === b.fileName)) &&
  (a.phase !== 'working' || (b.phase === 'working' && a.done === b.done && a.total === b.total && a.waiting === b.waiting)) &&
  a.phase !== 'failed' && a.phase !== 'ready'

// Conduce la importación con Gemini desde un proveedor montado por encima de las rutas: cambiar de pantalla no la para.
// Recargar o cerrar la app no la abandona: el trabajo vive en la base de datos y, al volver, se reengancha el sondeo (`reattach`).
export function AutoImportProvider({ children, pollMs = POLL_MS, maxJobMs = MAX_JOB_MS }: { children: ReactNode; pollMs?: number; maxJobMs?: number }) {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [state, setState] = useState<AutoImportState>({ phase: 'idle' })
  const run = useRef<Run | null>(null)
  // Importación fallida con los trozos buenos aún en el servidor: «Reintentar solo lo que falta» la retoma.
  const suspended = useRef<Run | null>(null)
  // Para «Reintentar con el mismo archivo» sin volver a elegirlo.
  const lastInput = useRef<{ file: File; catalog: Catalog } | null>(null)
  const signedOut = auth.status === 'signedOut'
  const lastHousehold = useRef(householdId)

  const show = useCallback((next: AutoImportState) => {
    setState((current) => (sameState(current, next) ? current : next))
  }, [])

  const discardSuspended = useCallback(() => {
    const kept = suspended.current
    suspended.current = null
    if (kept?.jobId) {
      forgetJob()
      void deleteImportJob(kept.jobId)
    }
  }, [])

  const stopRun = useCallback(() => {
    const current = run.current
    if (!current) return
    current.stopped = true
    if (current.timer) clearTimeout(current.timer)
    if (current.jobId) {
      forgetJob()
      void deleteImportJob(current.jobId)
    }
    run.current = null
  }, [])

  // Termina la importación (bien o mal) dejando el resultado a la vista y el trabajo borrado.
  const finish = useCallback(
    (current: Run, next: AutoImportState) => {
      if (current.stopped) return
      current.stopped = true
      if (current.jobId) {
        forgetJob()
        void deleteImportJob(current.jobId)
      }
      run.current = null
      show(next)
    },
    [show],
  )

  // `reason` es la clave corta de la función o del conductor: de ella depende qué salida se ofrece. Si lo que falló no es
  // del archivo y ya hay un índice, el trabajo se conserva (los trozos buenos no se vuelven a pedir).
  const failWith = useCallback(
    (current: Run, message: string, partialJson: string | null = null, reason = 'busy') => {
      if (current.stopped) return
      const kind = failureKind(reason)
      const canResume = kind === 'transient' && current.jobId !== null && current.outline !== null
      const next: AutoImportState = {
        phase: 'failed',
        message,
        partialJson,
        kind,
        canResume,
        canRetrySame: kind === 'transient' && lastInput.current !== null,
        ...progressOf(current),
        phases: withFailure(current.phases),
      }
      // Lo que no es transitorio no mejora repitiéndolo: no se guarda el archivo para repetirlo.
      if (kind !== 'transient') lastInput.current = null
      if (!canResume) return finish(current, next)
      current.stopped = true
      if (current.timer) clearTimeout(current.timer)
      run.current = null
      suspended.current = current
      show(next)
    },
    [finish, show],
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
        else failWith(current, outcome.message, null, outcome.reason)
      })
    },
    [failWith],
  )

  const createRest = useCallback(
    async (current: Run, outline: Outline) => {
      current.outline = outline
      const specs = planChunks(outline, current.catalog)
      const prompts = specs.map((spec) => chunkPrompt(spec, outline, current.text, current.catalog))
      if (!prompts.every(promptFits)) return failWith(current, importFailureMessage('document_too_long'), null, 'document_too_long')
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
      if (parsed.ok) finish(current, { phase: 'ready', file: parsed.file, json, ...progressOf(current) })
      else failWith(current, MERGE_FAILED, json, 'invalid')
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
          const rows = fetched.data.filter((row) => !current.replaced.has(row.id))
          current.phases = importPhases(rows, (row) => isOptional(row as ChunkRow, current.memo, current.skipped), current.skipped)
          const plan = nextSteps({ rows, memo: current.memo, outline: current.outline, catalog: current.catalog, inFlight: current.inFlight, now: Date.now(), skipped: current.skipped, complementRequested: current.complementRequested })
          if (current.outline) show({ phase: 'working', done: plan.done, total: plan.total, waiting: plan.waiting, ...progressOf(current), phases: current.phases })
          for (const step of plan.steps) {
            if (current.stopped) return
            if (step.kind === 'run') launch(current, step)
            else if (step.kind === 'fail') return failWith(current, importFailureMessage(step.reason), null, step.reason)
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
        fileName: file.name, clockStart: Date.now(), replaced: new Set(), phases: READING_PHASES,
      }
      discardSuspended()
      lastInput.current = { file, catalog }
      run.current = current
      show({ phase: 'reading', ...progressOf(current), phases: READING_PHASES })
      void (async () => {
        try {
          const extracted = await extractDocumentText(file)
          if (current.stopped) return
          if (extracted.error) return failWith(current, extracted.error.message, null, 'extraction')
          current.text = extracted.data
          // Se comprueba antes de crear nada: un texto que no cabe en el prompt acabaría en un error engañoso de la función.
          const outline = outlinePrompt(current.text, catalog)
          if (!promptFits(outline)) return failWith(current, importFailureMessage('document_too_long'), null, 'document_too_long')
          const job = await startImportJob(householdId)
          if (current.stopped) return
          if (job.error) return failWith(current, job.error.message)
          current.jobId = job.data
          storeJob({ householdId, jobId: job.data, text: current.text, fileName: file.name, startedAt: current.clockStart })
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
    [householdId, show, failWith, tick, discardSuspended],
  )

  // Tras recargar o reabrir la app: si quedó un trabajo en marcha de esta casa, se retoma el sondeo donde estaba. Los
  // prompts se rehacen del texto guardado y las filas se casan con su trozo por tipo, semana y posición; lo que no casa es
  // del complemento (se pide una sola vez) y se da por apartado.
  const reattach = useCallback(
    async (stored: StoredJob) => {
      const [foods, dishes, fetched] = await Promise.all([fetchFoods(stored.householdId), fetchDishes(stored.householdId), fetchChunks(stored.jobId)])
      // Sin red no se sabe: se deja lo guardado para el siguiente arranque.
      if (!foods.data || !dishes.data || fetched.error || run.current) return
      // El trabajo ya no está (lo borró el servidor o acabó en otro sitio): no hay nada que retomar.
      if (fetched.data.length === 0) return forgetJob()
      const catalog: Catalog = { foods: foods.data, dishes: dishes.data }
      const current: Run = {
        householdId: stored.householdId, jobId: stored.jobId, text: stored.text, catalog, memo: {}, outline: null, inFlight: new Set(), complementRequested: false,
        skipped: new Set(), failures: 0, startedAt: Date.now(), stopped: false, timer: null, fileName: stored.fileName, clockStart: stored.startedAt, replaced: new Set(), phases: READING_PHASES,
      }
      const outlineRow = fetched.data.find((row) => row.kind === 'outline')
      const parsed = outlineRow?.status === 'done' ? parseOutline(outlineRow.answer ?? '') : null
      const rest = fetched.data.filter((row) => row.kind !== 'outline')
      if (outlineRow) current.memo[outlineRow.id] = { spec: OUTLINE_SPEC, prompt: outlinePrompt(current.text, catalog), fixSent: false }
      // Sin más filas que el índice, el conductor aún tiene que crear el resto: lo hace al ver el índice hecho.
      if (parsed?.ok && rest.length > 0) {
        current.outline = parsed.outline
        const specs = planChunks(parsed.outline, catalog)
        for (const row of rest) {
          const spec = specs.find((item) => item.kind === row.kind && item.week === row.week && item.position === row.position)
          if (spec) current.memo[row.id] = { spec, prompt: chunkPrompt(spec, parsed.outline, current.text, catalog), fixSent: false }
          else current.skipped.add(row.id)
        }
        current.complementRequested = rest.some((row) => current.skipped.has(row.id))
      }
      run.current = current
      show({ phase: 'working', done: 0, total: 0, waiting: false, ...progressOf(current), phases: current.phases })
      void tick(current)
    },
    [show, tick],
  )

  // Una sola vez por carga de la app y casa conocida.
  const reattachTried = useRef(false)
  useEffect(() => {
    if (!householdId || reattachTried.current) return
    reattachTried.current = true
    const stored = readStoredJob()
    if (stored && stored.householdId === householdId) void reattach(stored)
    else if (stored) forgetJob()
  }, [householdId, reattach])

  const cancel = useCallback(() => {
    stopRun()
    discardSuspended()
    lastInput.current = null
    show({ phase: 'idle' })
  }, [stopRun, discardSuspended, show])

  const consume = useCallback(() => {
    discardSuspended()
    setState((current) => (current.phase === 'ready' || current.phase === 'failed' ? { phase: 'idle' } : current))
  }, [discardSuspended])

  // «Reintentar solo lo que falta»: lo bueno se queda; cada trozo esencial que falló se pide de nuevo en una fila nueva.
  const resume = useCallback(() => {
    const current = suspended.current
    const jobId = current?.jobId
    if (!current || !jobId || run.current) return
    suspended.current = null
    current.stopped = false
    current.failures = 0
    current.startedAt = Date.now()
    current.phases = withoutFailure(current.phases)
    run.current = current
    show({ phase: 'working', done: 0, total: 0, waiting: false, ...progressOf(current), phases: current.phases })
    void (async () => {
      try {
        const fetched = await fetchChunks(jobId)
        if (current.stopped) return
        if (fetched.error) return failWith(current, fetched.error.message)
        const failed = fetched.data.filter(
          (row) => !current.replaced.has(row.id) && row.status === 'failed' && current.memo[row.id] !== undefined && !isOptional(row, current.memo, current.skipped),
        )
        if (failed.length > 0) {
          const added = await addChunks(current.householdId, jobId, failed.map((row) => current.memo[row.id].spec))
          if (current.stopped) return
          if (added.error) return failWith(current, added.error.message)
          const fresh = [...added.data]
          for (const row of failed) {
            const { spec, prompt } = current.memo[row.id]
            const at = fresh.findIndex((item) => item.kind === spec.kind && item.week === spec.week && item.position === spec.position)
            if (at < 0) continue
            current.memo[fresh[at].id] = { spec, prompt, fixSent: false }
            current.replaced.add(row.id)
            fresh.splice(at, 1)
          }
        }
        void tick(current)
      } catch {
        failWith(current, importFailureMessage('busy'))
      }
    })()
  }, [show, failWith, tick])

  const retrySame = useCallback(() => {
    const input = lastInput.current
    if (!input || run.current) return
    start(input.file, input.catalog)
  }, [start])

  // Cerrar sesión o cambiar a otra casa cancela la importación. Una pérdida pasajera de la casa (la sesión se está
  // recargando o falló la lectura de la pertenencia) no: no es una casa distinta. Se compara con la última casa conocida
  // para que el doble montaje de StrictMode no cancele nada.
  useEffect(() => {
    const previous = lastHousehold.current
    if (householdId !== undefined) lastHousehold.current = householdId
    if (signedOut) lastHousehold.current = undefined
    if (signedOut || (householdId !== undefined && previous !== undefined && householdId !== previous)) cancel()
  }, [householdId, signedOut, cancel])

  useEffect(
    () => () => {
      stopRun()
      discardSuspended()
    },
    [stopRun, discardSuspended],
  )

  const value = useMemo<AutoImportValue>(() => ({ state, start, cancel, consume, resume, retrySame }), [state, start, cancel, consume, resume, retrySame])
  return <AutoImportContext.Provider value={value}>{children}</AutoImportContext.Provider>
}
