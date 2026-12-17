import type { ReactNode } from 'react'
import { Pills } from '@/components/Pills'
import { PersonDot } from '@/components/PersonDot'
import { Card } from '@/components/ui/card'
import { formatDecimal } from '@/lib/decimal'
import type { EstimateDraft } from '@/lib/mealEstimateDraft'
import type { AwaySize } from '@/lib/mealLogs'
import { STATUS_ICON } from './choiceIcons'
import type { DayPerson } from './useDayPortions'

// Lo que se elige en pantalla: «ajustada» no se elige, sale de cambiar una cantidad.
export type Choice = 'eaten' | 'away' | 'skipped' | 'other'
// `estimate`: lo que escribió de una comida fuera (fase 50); solo cuenta con «Fuera».
export type PersonState = { choice: Choice; size: AwaySize; estimate: EstimateDraft }

// Quien mira habla en primera persona; de otra persona, en tercera.
function choiceOptions(first: boolean, alone: boolean) {
  return [
    { value: 'eaten', label: first ? 'Comí' : 'Comió', icon: STATUS_ICON.eaten },
    { value: 'other', label: 'Otra cosa', icon: STATUS_ICON.other },
    { value: 'away', label: 'Fuera', icon: STATUS_ICON.away },
    { value: 'skipped', label: first && !alone ? 'Me la salté' : alone ? 'Saltada' : 'Se la saltó', icon: STATUS_ICON.skipped },
  ] as const
}

type Props = {
  item: DayPerson
  // Su opción, cuando no todos tienen la misma.
  option?: string
  state: PersonState
  kcal: number | null
  // Quien mira (o la única persona de la casa).
  first: boolean
  // Con una sola persona la elección va en botones grandes con icono; con varias, en pastillas (arriba está la de todos).
  alone?: boolean
  onChange: (state: PersonState) => void
  // Con «Fuera»: qué comió y cuánto (texto, cifras o tamaños).
  away?: ReactNode
  // Con «Comió», lo que se puede corregir de sus principales.
  children?: ReactNode
}

// Cómo comió una persona: una tarjeta por persona, una debajo de otra (los campos no caben en media pantalla).
export function PersonPanel({ item, option, state, kcal, first, alone = false, onChange, away, children }: Props) {
  const name = item.member.displayName
  return (
    <Card role="group" aria-label={name} className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <PersonDot name={name} person={item.person} />
        {/* Con «otra cosa» las kcal van en su tarjeta, junto a lo que se edita. */}
        {state.choice !== 'skipped' && state.choice !== 'other' && (
          <span className="shrink-0 text-label font-normal tabular-nums text-muted-foreground">
            {kcal === null ? (
              'Sin objetivo'
            ) : state.choice === 'away' && state.estimate.source !== null ? (
              <>
                <b className="text-body font-bold text-foreground">{formatDecimal(kcal, 0)}</b> kcal
              </>
            ) : (
              `≈ ${formatDecimal(kcal, 0)} kcal`
            )}
          </span>
        )}
      </div>
      {option && <p className="-mt-2 text-label font-normal break-words text-muted-foreground">{option}</p>}
      <Pills
        label={`Cómo comió ${name}`}
        value={state.choice}
        options={choiceOptions(first, alone)}
        variant={alone ? 'bar' : 'pills'}
        onChange={(choice) => onChange({ ...state, choice })}
      />
      {state.choice === 'away' && away}
      {state.choice === 'eaten' && children}
    </Card>
  )
}
