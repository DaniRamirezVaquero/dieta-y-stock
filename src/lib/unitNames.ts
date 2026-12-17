import { foodKey } from '@/lib/foodNames'

// Formas de contar piezas: todas son la misma unidad. Van ya en singular (las cortas, como «uds», no se recortan).
const COUNT_KEYS: ReadonlySet<string> = new Set(['ud', 'uds', 'unidad', 'pieza'])
const COUNT_KEY = 'ud'

// Clave para comparar unidades de un alimento: ignora mayúsculas, acentos, signos y plurales. Nunca se muestra.
export function unitKey(name: string): string {
  const key = foodKey(name)
  return COUNT_KEYS.has(key) ? COUNT_KEY : key
}

export const sameUnit = (a: string, b: string): boolean => unitKey(a) === unitKey(b)
