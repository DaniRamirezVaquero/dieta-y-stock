import { CalendarCheck } from 'lucide-react'
import { Notice } from '@/components/Notice'
import { reviewStatus } from '@/lib/review'
import { reviewPath } from '@/routes/paths'

type Props = { userId: string; nextReviewOn: string | null | undefined; today: string }

// El día que toca la revisión propia (y mientras siga sin hacer), «Hoy» lleva al registro guiado: Tanita, perímetros y
// fotos. Al terminarlo se pone la siguiente fecha y el aviso se va solo. Sin anillo: en «Hoy» es de «Ahora».
export function ReviewNotice({ userId, nextReviewOn, today }: Props) {
  const status = reviewStatus(nextReviewOn, today)
  if (status.kind !== 'today' && status.kind !== 'overdue') return null

  return (
    <div className="mb-2 rounded-card bg-card text-card-foreground shadow-recipiente dark:ring-1 dark:ring-border">
      <Notice icon={CalendarCheck} level="note" to={reviewPath(userId)} title={status.title} detail={status.detail} className="p-3" />
    </div>
  )
}
