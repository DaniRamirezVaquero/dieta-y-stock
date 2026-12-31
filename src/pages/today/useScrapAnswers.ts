import { useCallback, useEffect, useRef, useState } from 'react'
import { setStockQuantity } from '@/lib/stock'
import { fetchStockScraps, keepStockScraps, type ScrapGroup } from '@/lib/stockScraps'
import { trackScrapSave } from './scrapsSaving'

export type ScrapAnswer = 'gone' | 'kept'
type Pending = { group: ScrapGroup; answer: ScrapAnswer }

const TOLERANCE_G = 0.01
const SAVE_FAILED = 'No se ha podido guardar. Prueba otra vez.'
const CHANGED = 'la cantidad ha cambiado. Revísalo.'

// Lo que se enseñó: si cambia un envase o la cantidad, es otra pregunta.
const signature = (group: ScrapGroup) => `${group.key}|${group.itemIds.join(',')}|${group.grams}`

// null si se ha guardado; si no, por qué.
async function save(householdId: string, { group, answer }: Pending): Promise<string | null> {
  if (answer === 'kept') return (await keepStockScraps(householdId, group.itemIds)).error ? SAVE_FAILED : null
  // Un envase vacío no revive: solo se gasta si sigue habiendo lo que se enseñó.
  const fresh = await fetchStockScraps(householdId)
  if (!fresh.data) return SAVE_FAILED
  const items = fresh.data.filter((scrap) => group.itemIds.includes(scrap.itemId))
  const grams = items.reduce((sum, scrap) => sum + scrap.quantity, 0)
  if (items.length !== group.itemIds.length || Math.abs(grams - group.grams) > TOLERANCE_G) return `${group.name}: ${CHANGED}`
  for (const id of group.itemIds) {
    if ((await setStockQuantity(householdId, id, 0, 'consume')).error) return SAVE_FAILED
  }
  return null
}

// Contestar un resto con «Deshacer»: la fila se va al momento y no se guarda hasta que se cierra el aviso, se contesta
// otra o se sale de la pantalla.
export function useScrapAnswers(householdId: string | null, onSaved: () => void) {
  const [pending, setPending] = useState<Pending | null>(null)
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const pendingRef = useRef<Pending | null>(null)
  const savedRef = useRef(onSaved)
  useEffect(() => {
    savedRef.current = onSaved
  })

  const show = (group: ScrapGroup) =>
    setHidden((current) => {
      const next = new Set(current)
      next.delete(signature(group))
      return next
    })

  const take = useCallback(() => {
    const item = pendingRef.current
    pendingRef.current = null
    setPending(null)
    return item
  }, [])

  const commit = useCallback(() => {
    const item = take()
    if (!item || !householdId) return
    const saving = save(householdId, item)
      .catch(() => SAVE_FAILED)
      .then((failure) => {
        if (failure !== null) {
          setError(failure)
          show(item.group)
        }
      })
    trackScrapSave(saving)
    void saving.then(() => savedRef.current())
  }, [householdId, take])

  useEffect(() => () => commit(), [commit])

  const request = (group: ScrapGroup, answer: ScrapAnswer) => {
    // Solo hay un aviso: contestar otra da por buena la anterior.
    commit()
    setError(null)
    pendingRef.current = { group, answer }
    setPending({ group, answer })
    setHidden((current) => new Set(current).add(signature(group)))
  }

  const undo = () => {
    const item = take()
    if (item) show(item.group)
  }

  const visible = (groups: ScrapGroup[]) => groups.filter((group) => !hidden.has(signature(group)))
  const message = pending ? `${pending.group.name}: ${pending.answer === 'gone' ? 'ya no queda' : 'sigue ahí'}.` : null

  return { message, error, visible, request, undo, commit }
}
