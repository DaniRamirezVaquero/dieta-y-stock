import { Eye, LogOut } from 'lucide-react'
import { useState } from 'react'
import { personFacts } from '@/lib/readerView'
import type { ReaderReport } from '@/lib/readerReport'
import { cn } from '@/lib/utils'
import { Sheet } from './Sheet'
import { FOCUS, OUTLINE_BUTTON } from './styles'

export function Header({ report, email, onSignOut }: { report: ReaderReport; email: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false)
  const { body, goal } = personFacts(report)
  const { name } = report.person
  return (
    <header className="flex min-h-11 items-center justify-between gap-2">
      <div className="min-w-0">
        <div className="flex items-center gap-[7px] text-[15px] leading-tight font-bold">
          <span aria-hidden className="size-[9px] flex-none rounded-full bg-person-1" />
          <span className="truncate">{name}</span>
          {body && <span className="flex-none text-[13px] font-normal text-muted-foreground tabular-nums">{body}</span>}
        </div>
        {goal && <div className="text-[13px] leading-[1.3] text-muted-foreground tabular-nums">{goal}</div>}
      </div>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className={cn('flex min-h-11 flex-none items-center rounded-full', FOCUS)}>
        <span className="flex h-[34px] items-center gap-1.5 rounded-full bg-card px-[11px] text-[13px] font-[650] whitespace-nowrap ring-1 ring-border ring-inset">
          <Eye className="size-[17px]" aria-hidden />
          Solo lectura
        </span>
      </button>
      {open && (
        <Sheet title="Solo lectura" onClose={() => setOpen(false)}>
          <div className="flex flex-col gap-3.5">
            <p className="text-[15px] leading-[1.45]">Puedes ver los datos de {name}, pero no cambiarlos. Te ha dado acceso y puede quitártelo cuando quiera.</p>
            <div className="rounded-inner bg-secondary px-3 py-2.5">
              <div className="text-[13px] text-muted-foreground">Has entrado como</div>
              <div className="text-[15px] font-[650] [overflow-wrap:anywhere]">{email}</div>
            </div>
            <button type="button" className={OUTLINE_BUTTON} onClick={onSignOut}>
              <LogOut className="size-[18px]" aria-hidden />
              Cerrar sesión
            </button>
          </div>
        </Sheet>
      )}
    </header>
  )
}
