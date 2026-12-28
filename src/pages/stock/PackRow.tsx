import { Trash2, Undo2 } from 'lucide-react'
import { gramsOf, isChanged, mealText, type DraftPack } from '@/lib/packDraft'
import { formatNumber } from '@/lib/nutrition'
import { cn } from '@/lib/utils'

type PackRowProps = {
  draft: DraftPack
  // Número que llevará el paquete en el congelador.
  number: number
  onGrams: (grams: string) => void
  onReset: () => void
  onLabel: (label: string) => void
  onRemove: () => void
}

const LABEL_MAX = 24

// Un paquete: número, plato y comida con su fecha y corte (issue 286), y su peso. Solo el peso se edita. Los textos
// se truncan con elipsis en una línea: nunca empujan el campo de peso ni parten la fecha.
export function PackRow({ draft, number, onGrams, onReset, onLabel, onRemove }: PackRowProps) {
  const { proposal } = draft
  const changed = isChanged(draft)
  const empty = gramsOf(draft) === null
  return (
    <li className="flex flex-col border-b border-border py-2 last:border-b-0">
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden
          className="mt-1.5 grid size-9 shrink-0 place-items-center rounded-check border-[1.5px] border-foreground text-body font-bold tabular-nums"
        >
          {number}
        </span>
        <div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
          {proposal ? (
            proposal.dishName ? (
              <>
                <span className="min-w-0 truncate text-body font-[650]">{proposal.dishName}</span>
                <span className="min-w-0 truncate text-label font-normal text-muted-foreground">
                  {mealText(proposal)}
                  {proposal.cut ? ` · ${proposal.cut}` : ''}
                </span>
              </>
            ) : (
              <>
                <span className="min-w-0 truncate text-body font-[650]">{mealText(proposal)}</span>
                {proposal.cut && (
                  <span className="min-w-0 truncate text-label font-normal text-muted-foreground">{proposal.cut}</span>
                )}
              </>
            )
          ) : (
            <>
              <span className="text-body font-[650] text-muted-foreground">Sin comida</span>
              <input
                type="text"
                value={draft.label}
                maxLength={LABEL_MAX}
                placeholder="Etiqueta (opcional)"
                aria-label={`Etiqueta del paquete ${number}`}
                onChange={(event) => onLabel(event.target.value)}
                className="min-h-8 w-full border-0 border-b border-dashed border-field-border bg-transparent py-0.5 text-label font-normal outline-none placeholder:text-muted-foreground focus:border-primary"
              />
            </>
          )}
        </div>
        <div className="flex w-[136px] shrink-0 flex-col items-end gap-0.5">
          <div
            className={cn(
              'flex h-11 w-full items-center gap-1 rounded-control border bg-card px-2.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-solid focus-within:outline-ring',
              empty ? 'border-destructive' : changed ? 'border-primary ring-1 ring-primary' : 'border-field-border',
            )}
          >
            {changed && (
              <button
                type="button"
                aria-label={`Volver al peso propuesto, ${formatNumber(proposal?.grams ?? 0)} g`}
                onClick={onReset}
                className="grid size-[30px] shrink-0 place-items-center rounded-inner bg-secondary text-primary"
              >
                <Undo2 className="size-4" strokeWidth={2.2} aria-hidden />
              </button>
            )}
            <input
              inputMode="decimal"
              autoComplete="off"
              value={draft.grams}
              aria-label={`Peso del paquete ${number}, gramos`}
              aria-invalid={empty || undefined}
              onChange={(event) => onGrams(event.target.value)}
              onFocus={(event) => event.target.select()}
              className={cn(
                'min-w-0 flex-1 border-0 bg-transparent p-0 text-right text-[16px] tabular-nums outline-none',
                changed ? 'font-bold text-foreground' : 'font-[650] text-muted-foreground',
              )}
            />
            <span className="text-label text-muted-foreground">g</span>
          </div>
          {empty && <span className="text-label font-normal text-destructive">Escribe el peso</span>}
          {changed && proposal && (
            <span className="text-label tabular-nums text-muted-foreground">era {formatNumber(proposal.grams)} g</span>
          )}
        </div>
      </div>
      {!proposal && (
        <button
          type="button"
          onClick={onRemove}
          className="ml-[46px] inline-flex min-h-11 w-fit items-center gap-1.5 text-label text-muted-foreground"
        >
          <Trash2 className="size-4" strokeWidth={1.9} aria-hidden />
          Quitar
        </button>
      )}
    </li>
  )
}
