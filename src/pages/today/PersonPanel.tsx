import { useState, type ReactNode } from 'react'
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
function choiceOptions(first: boolean, alone: boolean, planless: boolean) {
  const options = [
    { value: 'eaten', label: first ? 'Comí' : 'Comió', icon: STATUS_ICON.eaten },
    { value: 'other', label: 'Otra cosa', icon: STATUS_ICON.other },
    { value: 'away', label: 'Fuera', icon: STATUS_ICON.away },
    { value: 'skipped', label: first && !alone ? 'Me la salté' : alone ? 'Saltada' : 'Se la saltó', icon: STATUS_ICON.skipped },
  ] as const
  // Sin plan de ese día no hay «comí lo del plan».
  return planless ? options.filter((option) => option.value !== 'eaten') : options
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
  // Ninguna dieta cubre ya la comida (issue 302).
  planless?: boolean
  onChange: (state: PersonState) => void
  // Con varias personas y la elección común arriba: la de cada una se resume y solo se despliega para cambiarla, o si
  // difiere de la de las demás (mejora 45 (3): un solo «¿Cómo fue?»).
  compact?: boolean
  differs?: boolean
  // Con «Fuera»: qué comió y cuánto (texto, cifras o tamaños).
  away?: ReactNode
  // Con «Otra cosa»: lo que comió en su lugar, dentro de su tarjeta (mejora 45 (4)).
  other?: ReactNode
  // Con «Comió», lo que se puede corregir de sus principales.
  children?: ReactNode
}

// Cómo comió una persona: una tarjeta por persona, una debajo de otra (los campos no caben en media pantalla).
export function PersonPanel({ item, option, state, kcal, first, alone = false, planless = false, compact = false, differs = false, onChange, away, other, children }: Props) {
  const name = item.member.displayName
  const [changing, setChanging] = useState(false)
  const options = choiceOptions(first, alone, planless)
  const folded = compact && !differs && !changing
  return (
    <Card role="group" aria-label={name} className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <PersonDot name={name} person={item.person} />
        {/* Con «otra cosa» las kcal van en su tarjeta, junto a lo que se edita. */}
        {state.choice !== 'skipped' && state.choice !== 'other' && (
          <span className="shrink-0 text-label font-normal tabular-nums text-muted-foreground">
            {kcal === null ? (
              planless ? 'Sin cifras' : 'Sin objetivo'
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
      {folded ? (
        <div className="-mt-1 flex items-center justify-between gap-2">
          <span className="text-body text-muted-foreground">{options.find((entry) => entry.value === state.choice)?.label}</span>
          <button
            type="button"
            aria-label={`Cambiar cómo comió ${name}`}
            className="inline-flex min-h-11 items-center px-1 text-body font-[650] text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
            onClick={() => setChanging(true)}
          >
            Cambiar
          </button>
        </div>
      ) : (
        <Pills
          label={`Cómo comió ${name}`}
          value={state.choice}
          options={options}
          variant={alone ? 'bar' : 'pills'}
          onChange={(choice) => onChange({ ...state, choice })}
        />
      )}
      {state.choice === 'away' && away}
      {state.choice === 'other' && other}
      {state.choice === 'eaten' && children}
    </Card>
  )
}
