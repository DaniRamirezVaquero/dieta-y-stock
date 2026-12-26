import type { MenuEntry } from '@/lib/dayMenu'
import { fixedLines, type Catalog, type FixedLine } from '@/lib/dayPortions'
import { personEntry } from '@/lib/dayView'
import type { DayPerson } from './useDayPortions'

// `only`: de quién es la línea cuando no la comen todos (alguien no come ese alimento).
export type SharedFixedLine = FixedLine & { only?: string }

const keyOf = (line: FixedLine) => `${line.foodId}|${line.basis}|${line.amount}|${line.unitName}`

// Lo fijo de `entry` persona a persona (issue 244).
export function fixedByPerson(entry: MenuEntry, people: DayPerson[], catalog: Catalog): SharedFixedLine[] {
  if (people.length === 0) return fixedLines(entry, catalog)
  const each = people.map((person) => fixedLines(personEntry(entry, person, catalog), catalog))
  const seen = new Map<string, { line: FixedLine; who: string[] }>()
  each.forEach((lines, index) => {
    for (const line of lines) {
      const key = keyOf(line)
      const found = seen.get(key) ?? { line, who: [] }
      const name = people[index].member.displayName
      if (!found.who.includes(name)) found.who.push(name)
      seen.set(key, found)
    }
  })
  return [...seen.values()].map(({ line, who }) => (who.length === people.length ? line : { ...line, only: who.join(' y ') }))
}
