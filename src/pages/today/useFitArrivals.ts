import { useState } from 'react'
import type { ExtraMeal } from '@/lib/extraMeals'

type Arrival = { out: boolean; last?: ExtraMeal }

// Lo apuntado desde «Qué encaja ahora» (issue 463): esa comida puntual entra abriéndose y, al deshacer, se recoge sin
// esperar a que vuelvan los datos. Las demás puntuales no se animan. Al cambiar de día se olvida.
export function useFitArrivals(date: string) {
  const [state, setState] = useState<{ date: string; items: ReadonlyMap<string, Arrival> }>({ date, items: new Map() })
  if (state.date !== date) setState({ date, items: new Map() })
  const items = state.date === date ? state.items : new Map<string, Arrival>()

  const set = (id: string, arrival: Arrival) => setState((current) => ({ ...current, items: new Map(current.items).set(id, arrival) }))

  return {
    any: items.size > 0,
    has: (id: string) => items.has(id),
    isOut: (id: string) => items.get(id)?.out ?? false,
    add: (id: string) => set(id, { out: false }),
    // «Deshacer»: `last` es lo que enseña mientras se recoge; sin él aún no había llegado.
    remove: (id: string, last: ExtraMeal | undefined) => set(id, { out: true, last }),
    // Deshacer falló: vuelve.
    restore: (id: string) => set(id, { out: false }),
    // Las puntuales a pintar: las de los datos más las que se están recogiendo y ya no están en ellos.
    rows: (extras: ExtraMeal[]) => [
      ...extras.filter((extra) => !items.get(extra.id)?.out),
      ...[...items.values()].flatMap((item) => (item.out && item.last ? [item.last] : [])),
    ],
  }
}
