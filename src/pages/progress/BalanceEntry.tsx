import { CalendarCheck, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { balanceDue } from '@/lib/progressBalance'
import { fetchProgressReviews } from '@/lib/progressReviews'
import { cn } from '@/lib/utils'
import { progressBalancePath } from '@/routes/paths'

type Props = {
  householdId: string
  userId: string
  today: string
  nextReviewOn: string | null
  // Hay una propuesta de kcal que se decidirá dentro.
  proposal: boolean
}

// La entrada a «Cómo ha ido», solo en la propia pantalla: resaltada si toca y, si no, una fila más.
export function BalanceEntry({ householdId, userId, today, nextReviewOn, proposal }: Props) {
  const [reviewed, setReviewed] = useState<string[] | null>(null)

  useEffect(() => {
    let active = true
    void fetchProgressReviews(householdId, userId).then((result) => {
      // Si falla, la fila sigue ahí, sin resaltar.
      if (active && !result.error) setReviewed(result.data.map((item) => item.reviewedOn))
    })
    return () => {
      active = false
    }
  }, [householdId, userId])

  const due = reviewed !== null && balanceDue(nextReviewOn, today, reviewed)

  return (
    <Link
      to={progressBalancePath()}
      data-due={due || undefined}
      className={cn(
        'flex min-h-11 w-full items-center gap-3 rounded-card bg-card p-3.5 text-card-foreground shadow-recipiente focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring dark:ring-1 dark:ring-border',
        due && 'ring-2 ring-primary dark:ring-2 dark:ring-primary',
      )}
    >
      <CalendarCheck className={cn('size-[22px] shrink-0', due ? 'text-primary' : 'text-muted-foreground')} strokeWidth={1.9} aria-hidden />
      <span className="flex min-w-0 grow flex-col">
        <span className="text-body font-[650]">Mira cómo ha ido</span>
        <span className="text-label font-normal text-muted-foreground [overflow-wrap:anywhere]">
          Últimas 4 semanas · 2 minutos{proposal && ' · propone un ajuste de kcal'}
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
    </Link>
  )
}
