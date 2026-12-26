import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { clearBalanceDraft, loadBalanceDraft, saveBalanceDraft } from '@/lib/balanceDraft'
import { FEELINGS, levelText, NOTE_MAX, type Level, type ProgressReview, type ReviewAnswers } from '@/lib/progressFeelings'
import { saveProgressReview, skipProgressReview } from '@/lib/progressReviews'
import { cn } from '@/lib/utils'

type Props = {
  householdId: string
  userId: string
  today: string
  // La que ya se guardó hoy (se puede corregir) y la contestada anterior (para «La otra vez»).
  current: ProgressReview | null
  previous: ProgressReview | null
  onDone: () => void
}

const LEVELS: readonly Level[] = [1, 2, 3]

export function FeelingsStep({ householdId, userId, today, current, previous, onDone }: Props) {
  // Lo escrito a medias manda sobre lo guardado: volver atrás o recargar no lo pierde.
  const [answers, setAnswers] = useState<ReviewAnswers>(
    () =>
      loadBalanceDraft(userId, today).answers ?? {
        hunger: current?.hunger ?? null,
        energy: current?.energy ?? null,
        digestion: current?.digestion ?? null,
        note: current?.note ?? null,
      },
  )
  const change = (next: ReviewAnswers) => {
    setAnswers(next)
    saveBalanceDraft(userId, today, { answers: next })
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send(skip: boolean) {
    setBusy(true)
    setError(null)
    const result = skip ? await skipProgressReview(householdId, userId, today) : await saveProgressReview(householdId, userId, today, answers)
    setBusy(false)
    if (result.error) setError(result.error.message)
    else {
      clearBalanceDraft(userId)
      onDone()
    }
  }

  return (
    <>
      <Card className="gap-4">
        <h2 className="text-title text-balance">¿Cómo te has encontrado?</h2>
        {FEELINGS.map(({ key, label, levels }) => {
          const before = levelText(key, previous?.[key] ?? null)
          return (
            <div key={key} className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <h3 className="text-section">{label}</h3>
                {before && <span className="text-label font-normal text-muted-foreground">La otra vez: {before}</span>}
              </div>
              <div role="group" aria-label={label} className="flex rounded-control bg-secondary p-1">
                {LEVELS.map((level) => (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={answers[key] === level}
                    // Volver a tocar el elegido lo quita.
                    onClick={() => change({ ...answers, [key]: answers[key] === level ? null : level })}
                    className={cn(
                      'min-h-11 min-w-0 flex-1 rounded-inner px-2 text-sm font-[650] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
                      answers[key] === level ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {levels[level]}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
        <label className="flex flex-col gap-1.5 text-label">
          Nota (opcional)
          <Textarea
            rows={3}
            maxLength={NOTE_MAX}
            placeholder="Lo que quieras recordar o contar"
            className="text-body font-normal"
            value={answers.note ?? ''}
            onChange={(event) => change({ ...answers, note: event.target.value })}
          />
        </label>
        {previous?.note && <p className="text-label font-normal break-words text-muted-foreground">La otra vez apuntaste: «{previous.note}»</p>}
      </Card>
      <p className="text-label font-normal text-muted-foreground">Lo ves tú y, si le diste acceso, tu nutricionista. Nadie más de casa.</p>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <Button type="button" className="min-h-12" disabled={busy} onClick={() => void send(false)}>
        {busy ? 'Guardando…' : 'Guardar y terminar'}
      </Button>
      <Button type="button" variant="ghost" className="min-h-11 text-muted-foreground" disabled={busy} onClick={() => void send(true)}>
        Terminar sin contestar
      </Button>
    </>
  )
}
