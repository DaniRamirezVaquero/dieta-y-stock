import type { CardLine } from '@/lib/cookingCard'
import type { Catalog } from '@/lib/dayPortions'
import type { MenuEntry } from '@/lib/dayMenu'
import { entryChanges, type EntryChanges } from '@/lib/foodExclusions'
import { lowerFirst } from '@/lib/foodExclusionsView'
import type { DayPerson } from './useDayPortions'

export type CookChanges = { userId: string; name: string; changes: EntryChanges }

export const cookChanges = (cooks: DayPerson[], entries: MenuEntry[], catalog: Catalog): CookChanges[] =>
  cooks.map((cook, index) => ({ userId: cook.member.userId, name: cook.member.displayName, changes: entryChanges(entries[index], catalog) }))

const list = (names: string[], last: string) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} ${last} ${names[names.length - 1]}` : names[0])

export type CookNotice = { key: string; title: string; text: string; warning: boolean }

// Arriba de la ficha (issue 244): qué hay que apartar (aviso) y quién come otra cosa (solo informa).
export function cookNotices(all: CookChanges[]): CookNotice[] {
  return all.flatMap(({ userId, name, changes }): CookNotice[] => {
    // Solo hay que apartar lo que otro de la olla sí se come.
    const removed = changes.removed.filter((food) => all.some((other) => !other.changes.removed.includes(food) && !other.changes.replaced.some((item) => item.from === food)))
    const others = all.filter((other) => other.userId !== userId).map((other) => other.name)
    return [
      ...(removed.length > 0
        ? [{ key: `${userId}|removed`, title: `${name} no come ${list(removed.map(lowerFirst), 'ni')}`, text: `Apártalo y ponlo solo en el plato de ${list(others, 'y')}.`, warning: true }]
        : []),
      ...changes.replaced.map(({ from, to }) => ({
        key: `${userId}|${from}`,
        title: `${name} come ${lowerFirst(to)} en vez de ${lowerFirst(from)}`,
        text: 'Se hace aparte.',
        warning: false,
      })),
    ]
  })
}

export type PersonCell = { userId: string; quantity: NonNullable<CardLine['perPerson']>[number]['quantity']; note: 'no come' | null; replaces: string | null }

// Lo de cada persona en una línea: quien come otra cosa en su lugar no sale en la de ese alimento.
export function personCells(line: CardLine, all: CookChanges[]): PersonCell[] {
  return (line.perPerson ?? []).flatMap(({ userId, quantity }): PersonCell[] => {
    const changes = all.find((item) => item.userId === userId)?.changes
    const swap = changes?.replaced.find((item) => item.to === line.name)
    if (quantity) return [{ userId, quantity, note: null, replaces: swap ? lowerFirst(swap.from) : null }]
    if (changes?.replaced.some((item) => item.from === line.name)) return []
    // En la línea del sustituto, quien no lo cambia no pinta nada.
    if (line.replaces && !swap) return []
    return [{ userId, quantity: null, note: changes?.removed.includes(line.name) ? 'no come' : null, replaces: null }]
  })
}
