import type { Catalog } from '@/lib/dayPortions'
import { formatDecimal } from '@/lib/decimal'
import type { ExtraMealPerson } from '@/lib/extraMeals'
import { MacroParts } from './MacroParts'
import { PanelLines } from './PanelLines'
import { PanelShell } from './PanelShell'
import type { PersonMealState } from './personState'
import { Quantity } from './Quantity'
import type { DayPerson } from './useDayPortions'

type Props = {
  person: ExtraMealPerson
  dayPerson: DayPerson
  state: PersonMealState
  catalog: Catalog
  // El título de la tarjeta: lo escrito que ya es el título no se repite.
  title: string
  mine: boolean
  tinted: boolean
}

// Lo que lleva una persona en una comida puntual: sus alimentos con gramos o lo que escribió, con sus cifras.
export function ExtraPanel({ person, dayPerson, state, catalog, title, mine, tinted }: Props) {
  const estimated = person.source === 'estimate'
  const text = person.estimate?.text ?? null
  const { macros } = person
  return (
    <PanelShell
      name={dayPerson.member.displayName}
      person={dayPerson.person}
      state={state}
      mine={mine}
      tinted={tinted}
      kcal={
        macros ? (
          <span className={estimated ? 'font-bold text-foreground' : 'whitespace-nowrap'}>
            {estimated ? `${person.confirmedAt ? '' : '≈ '}${formatDecimal(macros.kcal, 0)} kcal estimadas` : `${formatDecimal(macros.kcal, 0)} kcal`}
          </span>
        ) : undefined
      }
    >
      {estimated ? (
        text !== title && <span className="text-body break-words">{text ?? 'A ojo'}</span>
      ) : (
        <PanelLines>
          {person.items.map((item) => (
            <div key={item.foodId} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-body break-words">{catalog.foods.get(item.foodId)?.name ?? 'Alimento'}</span>
              <Quantity grams={item.grams} units={null} unitName={null} />
            </div>
          ))}
        </PanelLines>
      )}
      {macros && (
        <p className="text-label font-normal tabular-nums text-muted-foreground">
          <MacroParts macros={macros} />
        </p>
      )}
    </PanelShell>
  )
}
