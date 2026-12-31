import type { MealType } from '@/lib/dietLabels'
import type { DayPerson } from '@/lib/dayView'
import type { CompensationActions } from './useCompensation'

// Lo que la tarjeta de comida necesita saber: de quién es la compensación y cómo deshacerla.
export type Lightened = {
  userId: string
  actions: CompensationActions
  // La cena sustituida de quien mira: el plato que tocaba y lo suyo que ya está descongelado.
  substituted?: { original: string; thawed: string[] }
}

// Lo sustituido de quien mira, si es esta la comida y se ve su panel.
export const ownSubstitution = (people: DayPerson[], meal: MealType, light?: Lightened) =>
  people.some((item) => item.member.userId === light?.userId && item.substituted?.includes(meal)) ? light?.substituted : undefined
