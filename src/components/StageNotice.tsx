import { ClipboardCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatDayRecent, todayISO } from '@/lib/dates'

// Con una etapa activa, en la tarjeta del objetivo y en el grupo «Objetivo»: quién manda y hasta cuándo.
export function StageNotice({ endsOn, children, action }: { endsOn: string | null; children?: ReactNode; action?: ReactNode }) {
  return (
    <div role="status" className="flex flex-col gap-2 rounded-inner bg-secondary px-3 py-2.5">
      <div className="flex gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card">
          <ClipboardCheck className="size-5 text-muted-foreground" strokeWidth={1.9} aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-body font-[650]">Ahora manda la etapa{endsOn ? `, hasta el ${formatDayRecent(endsOn, todayISO())}` : ''}</p>
          {children && <p className="text-label font-normal text-muted-foreground tabular-nums">{children}</p>}
        </div>
      </div>
      {action}
    </div>
  )
}
