import type { PlanPerson } from '@/lib/planWeek'

export const EVERYONE = 'all'

// A quién queda elegida la opción: 'all' o el id de una persona.
export const recipientIds = (choice: string, people: PlanPerson[]): string[] =>
  choice === EVERYONE ? people.map((person) => person.userId) : [choice]
