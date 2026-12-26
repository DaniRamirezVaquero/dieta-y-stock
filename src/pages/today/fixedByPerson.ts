import type { MenuEntry } from '@/lib/dayMenu'
import { fixedLines, type Catalog, type FixedLine } from '@/lib/dayPortions'
import { personEntry } from '@/lib/dayView'
import type { DayPerson } from './useDayPortions'

// `only`: de quién es la línea cuando no la comen todos (alguien no come ese alimento).
export type SharedFixedLine = FixedLine & { only?: string }

const keyOf = (line: FixedLine) => `${line.dishId}|${line.foodId}|${line.basis}|${line.amount}|${line.unitName}`

// Lo fijo de `entry` persona a persona (issue 244).
export function fixedByPerson(entry: MenuEntry, people: DayPerson[], catalog: Catalog): SharedFixedLine[] {
  if (people.length === 0) return fixedLines(entry, catalog)
  const each = people.map((person) => fixedLines(personEntry(entry, person, catalog), catalog))
  const seen = new Map<string, { line: FixedLine; who: string[] }>()
  each.forEach((lines, index) => {
    // Dos líneas iguales de una misma persona (dos platos, o dos veces en uno) son dos: se emparejan por orden.
    const repeated = new Map<string, number>()
    for (const line of lines) {
      const same = keyOf(line)
      const occurrence = repeated.get(same) ?? 0
      repeated.set(same, occurrence + 1)
      const key = `${same}|${occurrence}`
      const found = seen.get(key) ?? { line, who: [] }
      const name = people[index].member.displayName
      if (!found.who.includes(name)) found.who.push(name)
      seen.set(key, found)
    }
  })
  return [...seen.values()].map(({ line, who }) => (who.length === people.length ? line : { ...line, only: who.join(' y ') }))
}
