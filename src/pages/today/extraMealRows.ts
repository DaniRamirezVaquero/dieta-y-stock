import type { ExtraMealPerson } from '@/lib/extraMeals'
import type { PersonMealState } from './personState'

// El círculo y el texto de una persona en una comida puntual; las kcal, solo ya apuntada.
export function extraState(person: ExtraMealPerson, away: boolean, first: boolean): PersonMealState {
  const done = person.confirmedAt !== null
  const [kind, third, own] = away
    ? (['away', done ? 'fuera' : 'come fuera', done ? 'Fuera' : 'Como fuera'] as const)
    : done
      ? (['eaten', 'comió', 'Comí'] as const)
      : (['pending', 'pendiente', 'Pendiente'] as const)
  return {
    kind,
    text: first ? own : third,
    kcal: done && person.macros ? Math.round(person.macros.kcal) : null,
    estimated: person.source === 'estimate',
    macros: null,
    note: null,
  }
}
