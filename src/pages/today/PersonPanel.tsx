import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { Collapse } from '@/components/Collapse'
import { Pills } from '@/components/Pills'
import { FadePresence } from '@/components/FadePresence'
import { SwapContent } from '@/components/SwapContent'
import { PersonDot } from '@/components/PersonDot'
import { useCountUp } from '@/components/useCountUp'
import { Card } from '@/components/ui/card'
import { formatDecimal } from '@/lib/decimal'
import type { EstimateDraft } from '@/lib/mealEstimateDraft'
import type { AwaySize } from '@/lib/mealLogs'
import { cn } from '@/lib/utils'
import { STATUS_ICON } from './choiceIcons'
import { CardError } from './CardError'
import type { CardSummary } from './cardSummary'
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

export type CardFold = CardSummary & { open: boolean; instant: boolean; onToggle: () => void }

type Props = {
  item: DayPerson
  // Su opción, cuando no todos tienen la misma.
  option?: string
  state: PersonState
  kcal: number | null
  // Con una cantidad mal escrita no se enseña ninguna cifra.
  badAmount?: boolean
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
  // Con varias personas la tarjeta se pliega por su cabecera (#361); sin él, va siempre abierta.
  fold?: CardFold
  // Con «Comió», lo que se puede corregir de sus principales.
  children?: ReactNode
}

// Cómo comió una persona: una tarjeta por persona, una debajo de otra (los campos no caben en media pantalla).
export function PersonPanel({ item, option, state, kcal, badAmount = false, first, alone = false, planless = false, compact = false, differs = false, onChange, away, other, fold, children }: Props) {
  const name = item.member.displayName
  const [changing, setChanging] = useState(false)
  const options = choiceOptions(first, alone, planless)
  const folded = compact && !differs && !changing
  const id = useId()
  const nameId = `${id}-name`
  const bodyId = `${id}-body`
  const summaryId = `${id}-summary`
  // Con «otra cosa» las kcal van en su tarjeta, junto a lo que se edita; plegada, en la cabecera.
  const shownKcal = state.choice === 'other' ? (fold && !fold.open ? fold.kcal : null) : kcal
  // La cifra cuenta desde la que se ve al cambiar una cantidad.
  const counted = useCountUp(shownKcal ?? 0, { fromZero: false, ms: 300, jumpFromZero: true })
  const header = (
    <div className="flex items-baseline justify-between gap-3">
      <span id={nameId} className="flex min-w-0">
        <PersonDot name={name} person={item.person} />
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <FadePresence
          show={!badAmount && state.choice !== 'skipped' && (state.choice !== 'other' || shownKcal !== null)}
          className="shrink-0 text-label font-normal tabular-nums text-muted-foreground"
        >
            {shownKcal === null ? (
              planless ? 'Sin cifras' : 'Sin objetivo'
            ) : state.choice === 'away' && state.estimate.source !== null ? (
              <>
                <b className="text-body font-bold text-foreground">{formatDecimal(counted, 0)}</b> kcal
              </>
            ) : (
              `≈ ${formatDecimal(counted, 0)} kcal`
            )}
        </FadePresence>
        {fold && (
          <ChevronDown
            className={cn('size-5 shrink-0 self-center text-muted-foreground transition-transform duration-200 motion-reduce:transition-none', fold.open && 'rotate-180')}
            strokeWidth={1.9}
            aria-hidden
          />
        )}
      </span>
    </div>
  )
  const optionLine = option && <p className="text-label font-normal break-words text-muted-foreground">{option}</p>
  const content = state.choice === 'away' ? away : state.choice === 'other' ? other : state.choice === 'eaten' ? children : null
  const body = (
    <>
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
      {/* El margen negativo anula el `gap` de la tarjeta: sin contenido («Se la saltó») el hueco queda en cero. */}
      <SwapContent as="div" swapKey={state.choice} className="-mt-3">
        {content && <div className="pt-3">{content}</div>}
      </SwapContent>
    </>
  )
  if (!fold) {
    return (
      <Card role="group" aria-label={name} data-person-card={item.member.userId} className="min-w-0">
        {header}
        {option && <p className="-mt-2 text-label font-normal break-words text-muted-foreground">{option}</p>}
        {body}
      </Card>
    )
  }
  return (
    <Card role="group" aria-label={name} data-person-card={item.member.userId} className="min-w-0 gap-0 p-0">
      <div className="relative flex min-h-12 flex-col justify-center gap-1 px-3.5 py-3">
        {header}
        {optionLine}
        {!fold.open && (
          <div id={summaryId} className="flex flex-col gap-0.5">
            <span className="text-[13.5px] font-[650]">{fold.status}</span>
            {fold.list && <span className="line-clamp-2 text-[13.5px] tabular-nums break-words text-muted-foreground">{fold.list}</span>}
            {fold.error && <CardError message={fold.error} />}
          </div>
        )}
        <button
          type="button"
          aria-expanded={fold.open}
          aria-controls={bodyId}
          aria-labelledby={nameId}
          aria-describedby={fold.open ? undefined : summaryId}
          className="absolute inset-0 rounded-card focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
          onClick={fold.onToggle}
        />
      </div>
      <Collapse id={bodyId} open={fold.open} instant={fold.instant} className="-mt-1">
        <div className="flex flex-col gap-3 px-3.5 pt-1 pb-3.5">{body}</div>
      </Collapse>
    </Card>
  )
}
