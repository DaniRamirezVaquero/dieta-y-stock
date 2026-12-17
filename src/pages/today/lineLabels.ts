import type { ProposalLine } from '@/lib/mealConsumption'
import type { DayPerson } from './useDayPortions'

// El nombre de cada campo de «Sale del stock»: con quién es cuando hay otra línea que se llama igual.
export function lineLabels(lines: ProposalLine[], people: DayPerson[]): Map<string, string> {
  const times = new Map<string, number>()
  for (const line of lines) times.set(line.name, (times.get(line.name) ?? 0) + 1)
  return new Map(
    lines.map((line) => {
      const owner = people.find((item) => item.member.userId === line.owner)?.member.displayName ?? 'olla'
      return [line.key, (times.get(line.name) ?? 0) > 1 ? `${line.name} · ${owner}` : line.name]
    }),
  )
}
