import type { ComponentProps, ReactNode } from 'react'
import { MARKS } from '../shared/marks'
import type { MarkState } from '@/lib/readerView'
import { cn } from '@/lib/utils'

export function Card({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('min-w-0 rounded-card bg-card px-3.5 py-2.5 shadow-recipiente dark:ring-1 dark:ring-border', className)} {...props} />
}

export function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="pt-[3px] pb-0.5">
      <h1 className="text-[21px] leading-[1.16] font-[750] tracking-[-0.02em] text-balance break-words tabular-nums">{children}</h1>
      {sub && <p className="mt-1 text-[13.5px] leading-[1.35] text-muted-foreground tabular-nums">{sub}</p>}
    </div>
  )
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="text-[13px] leading-snug text-muted-foreground tabular-nums">{children}</p>
}

export function Empty({ title, text }: { title: string; text: string }) {
  return <Title sub={text}>{title}</Title>
}

// El estado de una comida: fondo e icono; el nombre del estado lo pone quien lo usa.
export function MarkChip({ state }: { state: MarkState }) {
  const { chip, icon: Icon } = MARKS[state]
  return (
    <span aria-hidden className={cn('flex h-[26px] w-[25px] flex-none items-center justify-center rounded-lg', chip)}>
      <Icon className="size-4" />
    </span>
  )
}
