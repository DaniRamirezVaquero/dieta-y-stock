import { TriangleAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDayInline } from '@/lib/dates'
import type { BatchDish, BatchProposal, BatchSummary } from '@/lib/planBatches'
import type { CookingBatch } from '@/lib/planResolve'
import { servingsLabel, timesLabel, weekdaysLabel } from './planText'

export type SavedBatch = { batch: CookingBatch; dish: BatchDish; summary: BatchSummary }

type BatchSectionProps = {
  proposals: BatchProposal[]
  saved: SavedBatch[]
  busy: boolean
  error: string | null
  onReview: (proposal: BatchProposal) => void
  onUndo: (batchId: string) => void
}

// Propuestas de tanda (una sugerencia, no un aviso) y tandas ya aceptadas de la semana, en una sola tarjeta con
// una fila por tanda: ningún botón compite con las comidas del día.
export function BatchSection({ proposals, saved, busy, error, onReview, onUndo }: BatchSectionProps) {
  if (proposals.length === 0 && saved.length === 0) return null

  return (
    <Card aria-labelledby="batches-title" role="region">
      <h2 id="batches-title" className="text-section">
        Tandas de la semana
      </h2>
      <ul className="flex flex-col gap-3">
        {proposals.map((proposal) => (
          <li key={proposal.dish.id} className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <span className="text-body font-[650]">{proposal.dish.name}</span>
              <span className="text-label font-normal text-muted-foreground tabular-nums">
                Sale {timesLabel(proposal.meals.length)} · {weekdaysLabel(proposal.meals.map((meal) => meal.date))}
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              data-review-dish={proposal.dish.id}
              aria-label={`Preparar tanda de ${proposal.dish.name}`}
              onClick={() => onReview(proposal)}
            >
              Preparar
            </Button>
          </li>
        ))}
        {saved.map(({ batch, dish, summary }) => (
          <li key={batch.id} className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-body font-[650]">{dish.name}</span>
              {summary.isStale ? (
                <>
                  <Badge variant="warning">
                    <TriangleAlert aria-hidden />
                    Cambió el plan
                  </Badge>
                  <span className="text-label font-normal text-muted-foreground">
                    Deshaz la tanda y vuelve a prepararla.
                  </span>
                </>
              ) : (
                <span className="text-label font-normal text-muted-foreground tabular-nums">
                  Se cocina el {formatDayInline(batch.cookOn)} · {servingsLabel(summary.servings)}
                </span>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              aria-label={`Deshacer tanda de ${dish.name}`}
              onClick={() => onUndo(batch.id)}
            >
              Deshacer
            </Button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </Card>
  )
}
