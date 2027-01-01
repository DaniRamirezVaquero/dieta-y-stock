import { useState } from 'react'
import { mergeOrder } from './mergeOrder'

export type LeavingRow<T> = { key: string; item: T; leaving: boolean; enter: boolean }

// Filas que, si desaparecen después de que la persona las haya tocado (`touch`), se siguen pintando con sus últimos
// datos hasta plegarse (`done`). Lo que cambia por otro lado desaparece sin más. `idsOf`: una fila sigue siendo la
// misma mientras comparta alguno de sus ids (al gastar el primer envase de un grupo no se vuelve a montar).
export function useLeaving<T>(items: T[], idsOf: (item: T) => string[]) {
  const [known, setKnown] = useState<{ order: string[]; ids: Record<string, string[]> }>({ order: [], ids: {} })
  const [touched, setTouched] = useState<ReadonlyMap<string, T>>(new Map())
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())

  const present = new Map<string, T>()
  const ids = { ...known.ids }
  for (const item of items) {
    const own = idsOf(item)
    const key = known.order.find((slot) => !present.has(slot) && known.ids[slot].some((id) => own.includes(id))) ?? own[0]
    present.set(key, item)
    ids[key] = own
  }
  const order = mergeOrder(known.order, [...present.keys()])
  if (order.length !== known.order.length || [...present.keys()].some((key) => ids[key].join() !== known.ids[key]?.join())) {
    setKnown({ order, ids })
  }

  const rows = order.flatMap((key): LeavingRow<T>[] => {
    const item = present.get(key)
    if (item !== undefined) return [{ key, item, leaving: false, enter: gone.has(key) }]
    const last = touched.get(key)
    return last === undefined || gone.has(key) ? [] : [{ key, item: last, leaving: true, enter: false }]
  })

  // Justo antes de quitar algo de la fila: lo último que enseñaba.
  const touch = (key: string, item: T) => {
    setTouched((current) => new Map(current).set(key, item))
    setGone((current) => new Set([...current].filter((each) => each !== key)))
  }
  const done = (...keys: string[]) => setGone((current) => new Set([...current, ...keys]))

  return { rows, touch, done, removed: gone.size > 0 }
}
