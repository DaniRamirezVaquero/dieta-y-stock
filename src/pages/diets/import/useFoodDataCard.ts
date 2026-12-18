import { useCallback, useEffect, useRef, useState } from 'react'
import type { MissingFood } from '@/lib/dietChunks'
import type { Catalog, ImportDraft } from '@/lib/dietImport'
import { applyDraftData, dataRequests } from '@/lib/dietFoodData'
import { searchDraftMacros, searchTargets } from '@/lib/dietFoodSearch'
import type { FoodData } from '@/lib/foodData'
import { useFoodDataJob } from '@/lib/useFoodDataJob'

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export type FoodDataSummary = { kind: 'done' | 'empty'; text: string }
export type DataSource = 'gemini' | 'manual' | 'search'

function summaryOf(macros: number, units: number, source: DataSource): FoodDataSummary {
  const parts: string[] = []
  if (macros > 0) parts.push(`los macros de ${plural(macros, 'alimento', 'alimentos')}`)
  if (units > 0) parts.push(`los gramos de ${plural(units, 'unidad', 'unidades')}`)
  if (parts.length > 0) {
    const origin = source === 'search' ? ' Vienen de USDA y Open Food Facts.' : ''
    return { kind: 'done', text: `Propuestos ${parts.join(' y ')}.${origin} Revísalos antes de guardar.` }
  }
  const who =
    source === 'gemini'
      ? 'Gemini no ha traído datos de estos alimentos'
      : source === 'search'
        ? 'No hemos encontrado macros en USDA ni en Open Food Facts'
        : 'La respuesta no ha rellenado nada'
  return { kind: 'empty', text: `${who}. Puedes pedirlo otra vez o escribirlos tú.` }
}

// Estado de «Completar los datos»: vive en la página de importación (no en la tarjeta) para que el trabajo y su resumen
// sobrevivan a abrir un plato o un alimento y volver.
export function useFoodDataCard(draft: ImportDraft | null, catalog: Catalog | undefined, onChange: (draft: ImportDraft) => void) {
  const job = useFoodDataJob()
  const [summary, setSummary] = useState<FoodDataSummary | null>(null)
  const [proposed, setProposed] = useState<ReadonlySet<string>>(new Set())
  // Alimentos que se están buscando por nombre (USDA y Open Food Facts) en este momento.
  const [searching, setSearching] = useState(0)
  // Búsquedas terminadas: reactiva el lanzamiento automático aunque `searching` acabe igual que empezó.
  const [searchesDone, setSearchesDone] = useState(0)
  const latest = useRef({ draft, catalog, onChange })
  useEffect(() => {
    latest.current = { draft, catalog, onChange }
  })

  // Vuelca sobre el borrador de ESE momento (lo editado entre medias no se pisa) y cuenta lo que se rellenó.
  const apply = useCallback((data: Map<string, FoodData>, source: DataSource) => {
    const { draft: current, catalog: foods, onChange: change } = latest.current
    if (!current || !foods) return
    const result = applyDraftData(current, data, foods)
    if (result.draft !== current) change(result.draft)
    setProposed((before) => new Set([...before, ...result.filled]))
    setSummary(summaryOf(result.macros, result.units, source))
  }, [])

  // Búsqueda automática por nombre (USDA y Open Food Facts) de los alimentos nuevos sin macros, una vez por alimento.
  // Lo que no encuentra queda para «Completar con Gemini». Se vuelca sobre el borrador de ese momento.
  const searched = useRef(new Set<string>())
  // Búsquedas en curso, contadas al instante (el estado `searching` se actualiza un instante después).
  const pendingSearches = useRef(0)
  useEffect(() => {
    if (!draft) return
    const skip = new Set(searched.current)
    const pending = searchTargets(draft, skip)
    if (pending.length === 0) return
    pending.forEach((food) => searched.current.add(food.id))
    pendingSearches.current += pending.length
    // El contador se sube fuera del cuerpo síncrono del efecto (no hay que re-renderizar en cascada).
    void Promise.resolve().then(() => setSearching((count) => count + pending.length))
    void searchDraftMacros(draft, undefined, skip)
      .then((found) => {
        if (found.size > 0) apply(found, 'search')
        else setSummary(summaryOf(0, 0, 'search'))
      })
      .finally(() => {
        pendingSearches.current = Math.max(0, pendingSearches.current - pending.length)
        setSearching((count) => Math.max(0, count - pending.length))
        setSearchesDone((count) => count + 1)
      })
  }, [draft, apply])

  // «Aceptar los propuestos»: la persona los da por revisados; los datos ya están en el borrador.
  const accept = useCallback(() => {
    setProposed(new Set())
    setSummary((current) => (current?.kind === 'done' ? null : current))
  }, [])

  const { start, cancel, state, blocked, available } = job
  const ask = useCallback(
    (requests: MissingFood[]) => {
      setSummary(null)
      start(requests, { onDone: (data) => apply(data, 'gemini') })
    },
    [start, apply],
  )

  // «Completar los datos» se lanza solo una vez, al llegar a la revisión de una importación con Gemini, cuando ya han
  // terminado las búsquedas por nombre (lo que ellas rellenen no se pide a Gemini). Si no se puede (importación en marcha,
  // sin casa) o no hay nada que completar, queda la tarjeta con su botón.
  const armed = useRef(false)
  const [armedAt, setArmedAt] = useState(0)
  const arm = useCallback(() => {
    armed.current = true
    setArmedAt((count) => count + 1)
  }, [])
  useEffect(() => {
    const { draft: current, catalog: foods } = latest.current
    if (!armed.current || !current || !foods) return
    if (pendingSearches.current > 0 || searching > 0 || state.phase !== 'idle' || !available || blocked) return
    armed.current = false
    const requests = dataRequests(current, foods)
    if (requests.length > 0) ask(requests)
  }, [draft, catalog, searching, searchesDone, state.phase, available, blocked, ask, armedAt])

  return { state, blocked, available, cancel, summary, proposed, searching, ask, apply, accept, arm }
}

export type FoodDataCardState = ReturnType<typeof useFoodDataCard>

// La tarjeta sale mientras haya algo vacío que completar, o algo que contar (trabajo, fallo, resultado).
export const isFoodDataCardVisible = (draft: ImportDraft, catalog: Catalog, card: FoodDataCardState): boolean =>
  dataRequests(draft, catalog).length > 0 || card.summary !== null || card.state.phase !== 'idle' || card.searching > 0
