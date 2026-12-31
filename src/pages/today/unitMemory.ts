import { createContext, useContext } from 'react'

// Issue 357: la unidad elegida al confirmar se recuerda en este móvil por día, comida, persona y alimento, para que
// salir sin confirmar y volver no la devuelva a la deducida. Solo cambia cómo se escribe: los gramos no se tocan.

const KEY = 'taper:confirm-units'
const MAX_ENTRIES = 100

// De qué son las filas de debajo; null (fuera de la confirmación) = no se recuerda nada.
export const UnitMemoryScope = createContext<string | null>(null)

function load(): [string, string][] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw.filter((entry): entry is [string, string] => Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string')
  } catch {
    return []
  }
}

function save(id: string, unit: string): void {
  try {
    const rest = load().filter(([other]) => other !== id)
    localStorage.setItem(KEY, JSON.stringify([...rest, [id, unit]].slice(-MAX_ENTRIES)))
  } catch {
    // Sin almacenamiento (modo privado, cuota) se pierde al salir, nada más.
  }
}

// Lo recordado de un alimento en ese ámbito (lo que dice el resumen de una tarjeta plegada).
export const recallUnit = (scope: string, foodId: string): string | null =>
  load().find(([other]) => other === `${scope}|${foodId}`)?.[1] ?? null

export function useUnitMemory(foodId: string | undefined): { recalled: () => string | null; remember: (unit: string) => void } {
  const scope = useContext(UnitMemoryScope)
  const id = scope === null || foodId === undefined ? null : `${scope}|${foodId}`
  return {
    recalled: () => (id === null ? null : (load().find(([other]) => other === id)?.[1] ?? null)),
    remember: (unit) => {
      if (id !== null) save(id, unit)
    },
  }
}
