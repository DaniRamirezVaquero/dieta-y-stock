import { Plus } from 'lucide-react'
import { amountText, type Proposal } from '@/lib/fitNow'
import { formatDecimal } from '@/lib/decimal'
import { leftText } from './proteinLeftText'

type Props = {
  proposals: Proposal[]
  disabled: boolean
  onAccept: (proposal: Proposal) => void
  // Lo que falta hasta el objetivo: con él, cada una dice cuánto seguiría faltando.
  missingG?: number
}

const label = (proposal: Proposal, left: string | null) => {
  return `Añadir ${amountText(proposal)} de ${proposal.foodName}: ${formatDecimal(proposal.proteinG, 0)} g de proteína y ${formatDecimal(proposal.kcal, 0)} kcal. ${left ? `${left}. ` : ''}${proposal.reason}`
}

// Las alternativas: un toque apunta una.
export function FitNowProposals({ proposals, disabled, onAccept, missingG }: Props) {
  return (
    <ul aria-label="Propuestas" className="flex flex-col gap-2">
      {proposals.map((proposal) => {
        const left = missingG === undefined ? null : leftText(missingG - proposal.proteinG)
        return (
          <li key={proposal.foodId} className="flex">
            <button
              type="button"
              disabled={disabled}
              aria-label={label(proposal, left)}
              onClick={() => onAccept(proposal)}
              className="grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2.5 rounded-inner border border-border bg-card p-3 text-left text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring disabled:opacity-60"
            >
              <Plus className="mt-0.5 size-5 text-primary" strokeWidth={2.2} aria-hidden />
              <span className="min-w-0 text-body font-bold break-words">{proposal.foodName}</span>
              <span className="whitespace-nowrap tabular-nums">
                <span className="text-quantity">{proposal.amount}</span>
                <span className="text-label font-normal text-muted-foreground"> {proposal.unit}</span>
              </span>
              <span className="col-span-2 col-start-2 text-body tabular-nums">
                <b>+{formatDecimal(proposal.proteinG, 0)} g</b> de proteína · {formatDecimal(proposal.kcal, 0)} kcal
              </span>
              {left && <span className="col-span-2 col-start-2 text-body text-muted-foreground tabular-nums">{left}</span>}
              <span className="col-span-2 col-start-2 text-label font-normal text-muted-foreground">{proposal.reason}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
