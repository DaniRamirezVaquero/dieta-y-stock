import { Check, ChevronRight } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { saveNextReview } from '@/lib/profiles'
import { defaultNextReview } from '@/lib/review'
import type { ReviewCardView, ReviewPart, ReviewTag } from '@/lib/reviewCard'
import { cn } from '@/lib/utils'

type ReviewCardProps = {
  view: ReviewCardView
  householdId: string
  userId: string
  today: string
  nextReviewOn: string | null
  // El admin puede mover la fecha de otra persona; sin perfil no hay dónde guardarla.
  canEditDate: boolean
  // Sin destino, la fila solo informa (medidas de otra persona).
  measuresTo: string | null
  showMeasures: boolean
  balanceTo: string
  onChange: (day: string | null) => void
}

const TAG: Record<Exclude<ReviewTag, null>, string> = { today: 'Hoy', overdue: 'Pendiente', missing: 'Falta una parte', done: 'Hecha' }
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'

function Mark({ state, n }: { state: ReviewPart['state']; n: number }) {
  if (state === 'done') {
    return (
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <Check className="size-4" strokeWidth={2.6} aria-hidden />
        <span className="sr-only">Hecha: </span>
      </span>
    )
  }
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-label font-bold tabular-nums',
        state === 'now' ? 'border-primary text-primary' : 'border-field-border text-muted-foreground',
      )}
    >
      {n}
    </span>
  )
}

function Part({ n, name, part, to }: { n: number; name: string; part: ReviewPart; to: string | null }) {
  const head = (chevron: boolean) => (
    <>
      <Mark state={part.state} n={n} />
      <span className="flex min-w-0 grow flex-col">
        <span className="text-body font-[650]">{name}</span>
        <span className="text-label font-normal text-muted-foreground tabular-nums [overflow-wrap:anywhere]">{part.detail}</span>
      </span>
      {chevron && <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />}
    </>
  )
  const row = 'flex min-h-[52px] items-center gap-3'
  if (part.action && to) {
    return (
      <div className="flex flex-col gap-2 pt-1 pb-3">
        <div className={row}>{head(false)}</div>
        <Button asChild className="min-h-11 w-full">
          <Link to={to}>{part.action}</Link>
        </Button>
      </div>
    )
  }
  return (
    <div className="py-1">
      {to ? (
        <Link to={to} className={cn(row, 'rounded-inner', FOCUS)}>
          {head(true)}
        </Link>
      ) : (
        <div className={row}>{head(false)}</div>
      )}
    </div>
  )
}

// La tarjeta «Revisión»: la fecha (cada 14 días por defecto) y sus dos partes, que se marcan al hacerlas.
export function ReviewCard({ view, householdId, userId, today, nextReviewOn, canEditDate, measuresTo, showMeasures, balanceTo, onChange }: ReviewCardProps) {
  const [editing, setEditing] = useState(false)
  const [day, setDay] = useState(nextReviewOn ?? defaultNextReview(today))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function save(next: string | null) {
    setSaving(true)
    const { error: failure } = await saveNextReview(householdId, userId, next)
    setSaving(false)
    if (failure) {
      setError(failure.message)
      return
    }
    setError(null)
    onChange(next)
    setEditing(false)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!day) {
      setError('Apunta una fecha.')
      return
    }
    void save(day)
  }

  return (
    <section
      aria-label="Revisión"
      data-ring={view.ring || undefined}
      className={cn(
        'flex flex-col divide-y divide-border rounded-card bg-card px-3.5 pt-3 pb-1 text-card-foreground shadow-recipiente dark:ring-1 dark:ring-border',
        view.ring && 'shadow-ahora ring-2 ring-primary dark:ring-2 dark:ring-primary',
      )}
    >
      <div className="flex items-start gap-2 pb-1.5">
        <div className="flex min-w-0 grow flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-section">Revisión</h2>
            {view.tag && (
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-[650]',
                  view.tag === 'today' ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground',
                )}
              >
                {view.tag === 'done' && <Check className="size-3" strokeWidth={2.6} aria-hidden />}
                {TAG[view.tag]}
              </span>
            )}
          </div>
          <p className="text-label font-normal text-muted-foreground tabular-nums [overflow-wrap:anywhere]">{view.sub}</p>
        </div>
        {canEditDate && !editing && (
          <Button type="button" variant="ghost" className="min-h-11 shrink-0 px-1 text-primary" onClick={() => setEditing(true)}>
            Cambiar fecha
          </Button>
        )}
      </div>
      {editing && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-2 py-3">
          <Field label="Fecha de la próxima revisión" type="date" min={today} value={day} onChange={(event) => setDay(event.target.value)} />
          {error && (
            <p role="alert" className="text-body text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving} className="min-h-11 flex-1">
              {saving ? 'Guardando…' : 'Guardar fecha'}
            </Button>
            {nextReviewOn && (
              <Button type="button" variant="outline" className="min-h-11" disabled={saving} onClick={() => void save(null)}>
                Quitar
              </Button>
            )}
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
      {showMeasures && <Part n={1} name="Medidas" part={view.measures} to={measuresTo} />}
      {view.balance && <Part n={showMeasures ? 2 : 1} name="Cómo ha ido" part={view.balance} to={balanceTo} />}
    </section>
  )
}
