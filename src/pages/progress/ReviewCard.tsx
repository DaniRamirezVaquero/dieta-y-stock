import { CalendarCheck, ChevronRight } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { saveNextReview } from '@/lib/profiles'
import { defaultNextReview, reviewStatus } from '@/lib/review'
import { reviewPath } from '@/routes/paths'
import { cn } from '@/lib/utils'

type ReviewCardProps = {
  householdId: string
  userId: string
  today: string
  nextReviewOn: string | null
  // Solo la propia persona hace la revisión (las fotos son suyas); el admin puede mover la fecha.
  canStart: boolean
  onChange: (day: string | null) => void
}

const ROW =
  'flex min-h-11 w-full items-center gap-3 rounded-card bg-card p-3 text-left text-card-foreground shadow-recipiente focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring dark:ring-1 dark:ring-border'

// «Próxima revisión»: una fila que abre el asistente y, debajo, el cambio de fecha (cada 14 días por defecto).
export function ReviewCard({ householdId, userId, today, nextReviewOn, canStart, onChange }: ReviewCardProps) {
  const status = reviewStatus(nextReviewOn, today)
  const [editing, setEditing] = useState(false)
  const [day, setDay] = useState(nextReviewOn ?? defaultNextReview(today))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const due = status.kind === 'today' || status.kind === 'overdue'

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

  const body = (
    <>
      <CalendarCheck className={cn('size-[22px] shrink-0', due ? 'text-primary' : 'text-muted-foreground')} strokeWidth={1.9} aria-hidden />
      <span className="flex min-w-0 grow flex-col">
        <span className="text-body font-[650] [overflow-wrap:anywhere]">{status.title}</span>
        <span className="text-label font-normal text-muted-foreground [overflow-wrap:anywhere]">{status.detail}</span>
      </span>
      {canStart && <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />}
    </>
  )

  return (
    <div className="flex flex-col gap-1">
      {canStart ? (
        <Link to={reviewPath(userId)} className={cn(ROW, due && 'ring-2 ring-primary')}>
          {body}
        </Link>
      ) : (
        <div className={ROW}>{body}</div>
      )}
      {editing ? (
        <form onSubmit={handleSubmit} className="flex flex-col gap-2 rounded-card bg-card p-3 shadow-recipiente dark:ring-1 dark:ring-border">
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
      ) : (
        <Button type="button" variant="ghost" className="min-h-11 self-start text-muted-foreground" onClick={() => setEditing(true)}>
          Cambiar fecha
        </Button>
      )}
    </div>
  )
}
