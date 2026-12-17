import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { AuthContext } from '@/auth/authContext'
import { POLL_MS, MAX_JOB_MS } from '@/import/AutoImportProvider'
import { AutoImportContext } from '@/import/autoImportContext'
import type { MissingFood } from '@/lib/dietChunks'
import { addChunks, deleteImportJob, fetchChunks, importFailureMessage, runChunk, startImportJob } from '@/lib/dietImportJob'
import { foodDataFits, foodDataPromptFor, foodDataSpecs, type FoodData } from '@/lib/foodData'
import { nextFoodDataSteps, type FoodDataMemo } from '@/lib/foodDataRun'

const MAX_POLL_FAILURES = 3
export const DATA_PRIVACY_TEXT = 'Solo se envía el nombre a Gemini (Google). Revisa lo que proponga.'
export const BUSY_IMPORT_MESSAGE = 'Espera a que acabe la importación.'
export const ASK_FAILED_MESSAGE = 'No hemos podido pedir los datos. Inténtalo de nuevo o escríbelos tú.'
const TOO_LONG_MESSAGE = 'Son demasiados alimentos de una vez. Completa algunos a mano.'

export type FoodDataState = { phase: 'idle' } | { phase: 'working' } | { phase: 'failed'; message: string }

// El resultado no se guarda en el estado: llega por `onDone` justo al acabar, para volcarlo sin efectos de sondeo.
export type FoodDataCallbacks = { onDone: (data: Map<string, FoodData>) => void; onFail?: (message: string) => void }

type Job = { id: string | null; stopped: boolean; timer: ReturnType<typeof setTimeout> | null; callbacks: FoodDataCallbacks }

// Conduce una petición de Gemini para completar macros y gramos de unidades de una lista de alimentos. Reutiliza
// `diet_import_jobs` y el trozo `foods`, y borra el trabajo siempre (al acabar, al cancelar y al desmontar).
export function useFoodDataJob() {
  // Sin proveedores (pantallas probadas en aislamiento) no hay casa: `available` es false y no se pide nada.
  const auth = useContext(AuthContext)
  const householdId = auth?.status === 'signedIn' ? auth.membership?.householdId : undefined
  const autoImport = useContext(AutoImportContext)
  const blocked = autoImport?.state.phase === 'reading' || autoImport?.state.phase === 'working'
  const [state, setState] = useState<FoodDataState>({ phase: 'idle' })
  const job = useRef<Job | null>(null)

  const stop = useCallback(() => {
    const current = job.current
    if (!current) return
    current.stopped = true
    if (current.timer) clearTimeout(current.timer)
    if (current.id) void deleteImportJob(current.id)
    job.current = null
  }, [])

  const conclude = useCallback((current: Job, result: { data: Map<string, FoodData> } | { message: string }) => {
    if (current.stopped) return
    if (job.current === current) stop()
    if ('data' in result) {
      setState({ phase: 'idle' })
      current.callbacks.onDone(result.data)
    } else {
      setState({ phase: 'failed', message: result.message })
      current.callbacks.onFail?.(result.message)
    }
  }, [stop])

  const start = useCallback(
    (foods: MissingFood[], callbacks: FoodDataCallbacks) => {
      if (job.current || !householdId || blocked || foods.length === 0) return
      const specs = foodDataSpecs(foods)
      const prompts = specs.map((spec) => foodDataPromptFor(spec, foods))
      if (!foodDataFits(prompts)) {
        setState({ phase: 'failed', message: TOO_LONG_MESSAGE })
        callbacks.onFail?.(TOO_LONG_MESSAGE)
        return
      }
      const current: Job = { id: null, stopped: false, timer: null, callbacks }
      job.current = current
      setState({ phase: 'working' })
      const memo: Record<string, FoodDataMemo> = {}
      const inFlight = new Set<string>()
      const startedAt = Date.now()
      let failures = 0

      const tick = async () => {
        try {
          if (Date.now() - startedAt > MAX_JOB_MS) return conclude(current, { message: importFailureMessage('busy') })
          const fetched = await fetchChunks(current.id ?? '')
          if (current.stopped) return
          if (fetched.error) {
            failures += 1
            if (failures >= MAX_POLL_FAILURES) return conclude(current, { message: fetched.error.message })
          } else {
            failures = 0
            for (const step of nextFoodDataSteps({ rows: fetched.data, memo, inFlight, now: Date.now() })) {
              if (current.stopped) return
              if (step.kind === 'fail') return conclude(current, { message: importFailureMessage(step.reason) })
              if (step.kind === 'finish') return conclude(current, { data: step.data })
              const known = memo[step.chunkId]
              if (step.prompt !== known.prompt) memo[step.chunkId] = { ...known, fixSent: true, active: step.prompt }
              inFlight.add(step.chunkId)
              runChunk(step.chunkId, step.prompt)
                .then((outcome) => {
                  inFlight.delete(step.chunkId)
                  if (outcome.kind === 'error') conclude(current, { message: outcome.message })
                })
                .catch(() => {
                  inFlight.delete(step.chunkId)
                  conclude(current, { message: importFailureMessage('busy') })
                })
            }
          }
          if (!current.stopped) current.timer = setTimeout(() => void tick(), POLL_MS)
        } catch {
          conclude(current, { message: importFailureMessage('busy') })
        }
      }

      void (async () => {
        try {
          const created = await startImportJob(householdId)
          if (current.stopped) {
            if (created.data) void deleteImportJob(created.data)
            return
          }
          if (created.error) return conclude(current, { message: ASK_FAILED_MESSAGE })
          current.id = created.data
          const added = await addChunks(householdId, created.data, specs)
          if (current.stopped) return
          if (added.error) return conclude(current, { message: ASK_FAILED_MESSAGE })
          specs.forEach((spec, index) => {
            const row = added.data.find((item) => item.position === spec.position)
            if (row) memo[row.id] = { spec, prompt: prompts[index], fixSent: false }
          })
          void tick()
        } catch {
          conclude(current, { message: importFailureMessage('busy') })
        }
      })()
    },
    [householdId, blocked, conclude],
  )

  const cancel = useCallback(() => {
    stop()
    setState({ phase: 'idle' })
  }, [stop])

  useEffect(() => stop, [stop])

  return { state, start, cancel, blocked, available: householdId !== undefined }
}
