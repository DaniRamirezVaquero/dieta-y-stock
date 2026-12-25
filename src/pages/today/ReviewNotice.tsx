import { CalendarCheck, ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { reviewStatus } from '@/lib/review'
import { reviewPath } from '@/routes/paths'

type Props = { userId: string; nextReviewOn: string | null | undefined; today: string }

// El día que toca la revisión propia (y mientras siga sin hacer), «Hoy» lleva al registro guiado: Tanita, perímetros y
// fotos. Al terminarlo se pone la siguiente fecha y el aviso se va solo. Sin anillo: en «Hoy» es de «Ahora».
export function ReviewNotice({ userId, nextReviewOn, today }: Props) {
  const status = reviewStatus(nextReviewOn, today)
  if (status.kind !== 'today' && status.kind !== 'overdue') return null

  return (
    <Link
      to={reviewPath(userId)}
      className="mb-2 flex min-h-11 w-full items-center gap-3 rounded-card bg-card p-3 text-card-foreground shadow-recipiente focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring dark:ring-1 dark:ring-border"
    >
      <CalendarCheck className="size-[22px] shrink-0 text-primary" strokeWidth={1.9} aria-hidden />
      <span className="flex min-w-0 grow flex-col">
        <span className="text-body font-[650] [overflow-wrap:anywhere]">{status.title}</span>
        <span className="text-label font-normal text-muted-foreground [overflow-wrap:anywhere]">{status.detail}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
    </Link>
  )
}
