import { useRef, useState } from 'react'
import { addDays, daysBetween, todayISO } from '@/lib/dates'
import { setStockOpenedOn, type StockItem } from '@/lib/stock'
import { openedText } from '@/lib/stockView'
import { RELOAD_FAILED } from './useFinish'

export const daysOpenOf = (openedOn: string) => Math.max(0, daysBetween(openedOn, todayISO()))

type Tell = (text: string, failed?: boolean, onUndo?: () => void) => void

// «Abierto hace N días» con − y +: se guarda al momento. Varios toques seguidos no se pisan: hay un solo guardado en
// marcha por envase y, al acabar, se guarda lo último que se ha pedido.
export function useOpenedDays(householdId: string | null, name: string, reload: () => Promise<boolean>, tell: Tell) {
  // Lo pedido y aún sin confirmar, por envase: es lo que se enseña.
  const [pending, setPending] = useState<Record<string, number>>({})
  const targets = useRef(new Map<string, number>())
  const saving = useRef(new Set<string>())

  async function save(id: string, original: number | null) {
    if (!householdId) return
    saving.current.add(id)
    let days = 0
    let failure: string | null = null
    let reloaded = true
    do {
      days = targets.current.get(id) ?? days
      const { error } = await setStockOpenedOn(householdId, id, addDays(todayISO(), -days))
      if (error) failure = error.message
      // Con otro toque mientras se guardaba, primero se guarda; la recarga, al final.
      else if (targets.current.get(id) !== days) continue
      reloaded = await reload()
    } while (!failure && targets.current.get(id) !== days)
    saving.current.delete(id)
    targets.current.delete(id)
    setPending((now) => Object.fromEntries(Object.entries(now).filter(([key]) => key !== id)))
    if (failure) return tell(failure, true)
    if (!reloaded) return tell(RELOAD_FAILED, true)
    const text = `${name}: ${openedText(addDays(todayISO(), -days), todayISO()).toLowerCase()}.`
    tell(text, false, original === null ? undefined : () => request(id, original, null))
  }

  // `original`: a lo que vuelve «Deshacer»; null en el propio deshacer.
  function request(id: string, days: number, original: number | null) {
    targets.current.set(id, days)
    setPending((now) => ({ ...now, [id]: days }))
    if (!saving.current.has(id)) void save(id, original)
  }

  return {
    pending,
    change: (item: StockItem, days: number) => {
      if (item.openedOn === null) return
      request(item.id, days, daysOpenOf(item.openedOn))
    },
  }
}
