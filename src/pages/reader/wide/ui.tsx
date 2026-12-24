import type { ReactNode } from 'react'
import { MARKS } from '../shared/marks'
import { STATE_LABEL, type MarkState } from '@/lib/readerView'
import { cn } from '@/lib/utils'

export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'

export function Card({ className, children, label }: { className?: string; children: ReactNode; label?: string }) {
  return (
    <section aria-label={label} className={cn('min-w-0 rounded-card bg-card p-4 shadow-recipiente', className)}>
      {children}
    </section>
  )
}

export function CardTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-[17px] leading-tight font-bold tracking-[-0.005em] tabular-nums">{children}</h2>
}

export const Muted = ({ children, className }: { children: ReactNode; className?: string }) => <p className={cn('text-[13px] leading-[1.3] text-muted-foreground tabular-nums', className)}>{children}</p>

export function Chip({ state, className, size = 'size-[26px]' }: { state: MarkState; className?: string; size?: string }) {
  const mark = MARKS[state]
  const Icon = mark.icon
  return (
    <span aria-hidden className={cn('flex shrink-0 items-center justify-center rounded-lg', size, mark.chip, className)}>
      <Icon className="size-[15px]" />
    </span>
  )
}

const LEGEND: readonly MarkState[] = ['changed', 'out', 'skipped', 'extra', 'free']

export function Legend({ withPlan = false, unrecorded = 'Sin registrar' }: { withPlan?: boolean; unrecorded?: string }) {
  const states: MarkState[] = [...(withPlan ? (['plan'] as const) : []), ...LEGEND, 'unrecorded']
  return (
    <ul className="flex flex-wrap gap-x-3.5 gap-y-1" aria-label="Leyenda">
      {states.map((state) => {
        const mark = MARKS[state]
        const Icon = mark.icon
        return (
          <li key={state} className="inline-flex items-center gap-1.5 text-[13px] leading-[1.3] whitespace-nowrap text-muted-foreground">
            <span aria-hidden className={cn('inline-flex size-5 items-center justify-center rounded-md', state === 'plan' || state === 'unrecorded' ? mark.cell : mark.chip)}>
              {state !== 'plan' && state !== 'unrecorded' && <Icon className="size-[13px]" />}
            </span>
            {state === 'unrecorded' ? unrecorded : STATE_LABEL[state]}
          </li>
        )
      })}
    </ul>
  )
}

export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <h2 className="text-title">{title}</h2>
      <p className="max-w-[46ch] text-body text-muted-foreground">{text}</p>
    </Card>
  )
}
