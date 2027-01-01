import { useRef, useState } from 'react'
import { parseDecimal } from '@/lib/decimal'
import type { AddedItem } from '@/lib/mealDetail'
import { PERSON_MAX_GRAMS } from '@/lib/amountLimits'
import { formatNumber } from '@/lib/nutrition'


type Input = { removed?: string[]; added?: AddedItem[]; texts?: Record<string, string> }

// Lo que cada persona quita (✕), cambia por otra cosa o añade al confirmar. Lo quitado es solo presentación: el valor
// real sigue siendo el texto «0» de su campo; los añadidos viven aquí con su cantidad.
export function useRowEdits({ removed: initialRemoved = [], added: initialAdded = [], texts: initialTexts = {} }: Input = {}) {
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set(initialRemoved))
  const [added, setAdded] = useState<AddedItem[]>(initialAdded)
  const [texts, setTexts] = useState<Record<string, string>>(initialTexts)
  // Las claves nuevas empiezan por encima de las guardadas (`a1`…).
  const seq = useRef(Math.max(initialAdded.length, ...initialAdded.map((item) => Number(item.key.slice(1)) || 0)))

  const mark = (keys: string[]) => setRemoved((current) => new Set([...current, ...keys]))
  const unmark = (keys: string[]) => setRemoved((current) => new Set([...current].filter((key) => !keys.includes(key))))

  const textOf = (item: AddedItem) => texts[item.key] ?? formatNumber(item.grams, 2)
  // Los gramos escritos; null si no valen.
  const gramsOf = (item: AddedItem): number | null => {
    const value = parseDecimal(textOf(item))
    return value === null || value < 0 || value > PERSON_MAX_GRAMS ? null : value
  }

  return {
    added,
    texts,
    isRemoved: (key: string) => removed.has(key),
    removedKeys: () => [...removed],
    mark,
    unmark,
    // Al cambiar quién come, lo quitado de «Sale del stock» deja de valer (las principales conservan lo suyo).
    clearLines: (lines: ReadonlySet<string>) =>
      setRemoved((current) => new Set([...current].filter((key) => !lines.has(key.replace(/^line:/, '')) || !key.startsWith('line:')))),
    textOf,
    gramsOf,
    setText: (key: string, text: string) => setTexts((current) => ({ ...current, [key]: text })),
    // Un alimento nuevo: `replaces` es la clave de lo que sustituye, si sustituye algo.
    add: (userId: string, foodId: string, grams: number, replaces?: string) => {
      seq.current += 1
      setAdded((current) => [...current, { key: `a${seq.current}`, userId, foodId, grams, ...(replaces ? { replaces } : {}) }])
    },
    removeAdded: (key: string) => setAdded((current) => current.filter((item) => item.key !== key)),
    removeReplacing: (key: string) => setAdded((current) => current.filter((item) => item.replaces !== key)),
    replacementOf: (key: string) => added.find((item) => item.replaces === key),
  }
}
