import { useRef, useState } from 'react'
import { setStockQuantity } from '@/lib/stock'
import type { StockNotice } from '@/lib/stockView'

type Opened = Extract<StockNotice, { kind: 'opened' }>

export type FinishPack = {
  // Envases guardándose o ya acabados: su botón no se puede volver a pulsar mientras llega la recarga.
  busy: ReadonlySet<string>
  error: { itemId: string; message: string } | null
  onFinish: (notice: Opened) => void
}

// «¿Se acabó?» en el aviso del envase abierto, ya confirmado: gasta lo que quede (`consume`), recarga el día y lo
// cuenta. No se puede deshacer: el servidor no revive un envase vacío. `done` solo vale para el día en que se hizo.
export function useFinishPack(householdId: string | null, date: string, reload: () => void) {
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<FinishPack['error']>(null)
  const [done, setDone] = useState<{ date: string; text: string } | null>(null)
  // La comprobación va antes de cualquier await: dos toques seguidos no guardan dos veces.
  const taken = useRef(new Set<string>())

  const finish = async ({ itemId, foodName }: Opened) => {
    if (!householdId || taken.current.has(itemId)) return
    taken.current.add(itemId)
    setBusy(new Set(taken.current))
    setError(null)
    setDone(null)
    const result = await setStockQuantity(householdId, itemId, 0, 'consume')
    if (result.error) {
      taken.current.delete(itemId)
      setBusy(new Set(taken.current))
      setError({ itemId, message: result.error.message })
      return
    }
    setDone({ date, text: `${foodName}: envase dado por acabado.` })
    reload()
  }

  const pack: FinishPack = { busy, error, onFinish: (notice) => void finish(notice) }
  return { pack, done: done?.date === date ? done.text : null, dismiss: () => setDone(null) }
}
