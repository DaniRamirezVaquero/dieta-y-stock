import { useRef, useState } from 'react'
import { setStockQuantity } from '@/lib/stock'
import type { StockNotice } from '@/lib/stockView'

type Opened = Extract<StockNotice, { kind: 'opened' }>

export type FinishPack = {
  // Envases guardándose o ya acabados: su botón no se puede volver a pulsar mientras llega la recarga.
  busy: ReadonlySet<string>
  error: { itemId: string; message: string } | null
  // Uno o varios envases del mismo alimento.
  onFinish: (notices: Opened[]) => void
}

// «¿Se acabó?» en el aviso del envase abierto, ya confirmado: gasta lo que quede (`consume`), recarga el día y lo
// cuenta. No se puede deshacer: el servidor no revive un envase vacío. `done` solo vale para el día en que se hizo.
// Varios envases se guardan en serie; si uno falla, se para ahí y no se dice «hecho».
export function useFinishPack(householdId: string | null, date: string, reload: () => void) {
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<FinishPack['error']>(null)
  const [done, setDone] = useState<{ date: string; text: string } | null>(null)
  // La comprobación va antes de cualquier await: dos toques seguidos no guardan dos veces.
  const taken = useRef(new Set<string>())

  const finish = async (notices: Opened[]) => {
    const pending = notices.filter((notice) => !taken.current.has(notice.itemId))
    if (!householdId || pending.length === 0) return
    for (const { itemId } of pending) taken.current.add(itemId)
    setBusy(new Set(taken.current))
    setError(null)
    setDone(null)
    for (const [index, { itemId }] of pending.entries()) {
      const result = await setStockQuantity(householdId, itemId, 0, 'consume')
      if (!result.error) continue
      for (const rest of pending.slice(index)) taken.current.delete(rest.itemId)
      setBusy(new Set(taken.current))
      const some = index > 0 ? `Solo se ha apuntado ${index} de ${pending.length} envases. ` : ''
      setError({ itemId, message: `${some}${result.error.message}` })
      // Lo que sí se gastó ya no está.
      if (index > 0) reload()
      return
    }
    const [{ foodName }] = pending
    const what = pending.length === 1 ? 'envase dado por acabado' : `${pending.length} envases dados por acabados`
    setDone({ date, text: `${foodName}: ${what}.` })
    reload()
  }

  const pack: FinishPack = { busy, error, onFinish: (notices) => void finish(notices) }
  return { pack, done: done?.date === date ? done.text : null, dismiss: () => setDone(null) }
}
