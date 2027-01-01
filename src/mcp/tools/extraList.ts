import type { DayView } from '@/lib/dayView'
import { extraMealStatus, extraTitle, type ExtraStatus } from '@/lib/extraMeals'
import { macrosOut, type Owner } from '../shared'

const STATUS: Record<ExtraStatus, string> = { pending: 'pendiente', confirmed: 'confirmada', partial: 'confirmada a medias' }

// Las comidas puntuales del día, con su id para poder tocarlas. De la otra persona, ni macros ni texto ni alimentos.
export function extrasOut(view: DayView, owner: Owner) {
  return (view.extraMeals ?? []).map((extra) => {
    const mine = extra.people.find((person) => person.userId === owner.userId)
    return {
      id: extra.id,
      hora: extra.time,
      nombre: extraTitle(extra),
      fuera: extra.away,
      estado: STATUS[extraMealStatus(extra)],
      para: extra.people.map((person) => (person.userId === owner.userId ? 'yo' : 'otra persona')),
      ...(mine
        ? {
            mio: {
              confirmada: mine.confirmedAt !== null,
              macros: macrosOut(mine.macros),
              ...(mine.source === 'foods'
                ? {
                    alimentos: mine.items.map((item) => ({
                      alimento: view.catalog.foods.get(item.foodId)?.name ?? 'alimento borrado',
                      gramos: item.grams,
                    })),
                  }
                : { texto: mine.estimate?.text ?? null }),
            },
          }
        : {}),
    }
  })
}
