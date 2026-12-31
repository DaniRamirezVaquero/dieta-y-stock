import { useRef, useState } from 'react'
import type { MenuEntry } from '@/lib/dayMenu'
import {
  applyOtherTexts,
  hasOtherContent,
  invalidOtherName,
  newOtherItem,
  parseOtherChoice,
  type OtherItem,
} from '@/lib/mealOther'
import type { DayPerson, DayView } from './useDayPortions'

// Un objeto nuevo en cada intento de guardar: así la tarjeta vuelve a llevar el foco aunque el texto se repita.
export type OtherError = { userId: string; message: string }
export type Removed = { userId: string; item: OtherItem; index: number }

// «Otra cosa»: lo que apunta cada persona, lo que se está escribiendo, lo último quitado y el aviso pendiente.
// `initial`: lo guardado al confirmar (por persona), al editar.
export function useOtherMeal(day: DayView, entry: MenuEntry, initial: Record<string, OtherItem[]> = {}, initialTexts: Record<string, string> = {}) {
  const [others, setOthers] = useState<Record<string, OtherItem[]>>(initial)
  const [texts, setTexts] = useState<Record<string, string>>(initialTexts)
  const [removed, setRemoved] = useState<Removed | null>(null)
  const [error, setError] = useState<OtherError | null>(null)
  // Lo guardado trae sus claves («o1»…): las nuevas empiezan por encima.
  const nextKey = useRef(
    Object.keys(initial).length > 0
      ? Math.max(1000, ...Object.values(initial).flat().map((item) => Number(item.key.slice(1)) || 0))
      : 0,
  )

  const itemsOf = (userId: string) => others[userId] ?? []
  const appliedOf = (person: DayPerson) => applyOtherTexts(itemsOf(person.member.userId), texts)
  // Al tocar algo de una persona, su aviso deja de valer.
  const touch = (userId: string) => setError((current) => (current?.userId === userId ? null : current))

  // `withView`: la vista con un alimento recién creado ya en el catálogo, que la de partida aún no trae.
  const add = (person: DayPerson, value: string, withView: DayView = day) => {
    const choice = parseOtherChoice(value)
    if (!choice) return
    nextKey.current += 1
    const added = newOtherItem(choice, `o${nextKey.current}`, withView, person, entry, appliedOf(person))
    if (!added) return
    const userId = person.member.userId
    touch(userId)
    setRemoved(null)
    setOthers((current) => ({ ...current, [userId]: [...(current[userId] ?? []), added] }))
  }

  const remove = (userId: string, key: string) => {
    const index = itemsOf(userId).findIndex((item) => item.key === key)
    if (index < 0) return
    touch(userId)
    setRemoved({ userId, item: itemsOf(userId)[index], index })
    setOthers((current) => ({ ...current, [userId]: (current[userId] ?? []).filter((item) => item.key !== key) }))
  }

  const undo = () => {
    if (!removed) return
    const { userId, item, index } = removed
    setOthers((current) => {
      const list = current[userId] ?? []
      return { ...current, [userId]: [...list.slice(0, index), item, ...list.slice(index)] }
    })
    setRemoved(null)
  }

  const setText = (userId: string, key: string, text: string) => {
    touch(userId)
    setTexts((current) => ({ ...current, [key]: text }))
  }

  // Cada persona con «otra cosa» necesita cantidades válidas y alguna mayor que 0; avisa de la primera que no.
  const check = (people: DayPerson[], single: boolean): boolean => {
    for (const person of people) {
      const items = appliedOf(person)
      const invalid = invalidOtherName(items, day.catalog)
      if (invalid === null && hasOtherContent(items)) continue
      const empty = single ? 'Apunta qué comiste.' : `Apunta qué comió ${person.member.displayName}.`
      setError({ userId: person.member.userId, message: invalid === null ? empty : `Revisa la cantidad de ${invalid}.` })
      return false
    }
    setError(null)
    return true
  }

  return { others, itemsOf, appliedOf, texts, removed, error, add, remove, undo, setText, check }
}
