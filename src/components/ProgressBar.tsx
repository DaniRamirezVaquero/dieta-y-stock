import { cn } from '@/lib/utils'

type ProgressBarProps = {
  label: string
  // Sin cifras la barra es indeterminada: no sabemos todavía cuánto falta.
  done?: number
  total?: number
  className?: string
}

export function ProgressBar({ label, done, total, className }: ProgressBarProps) {
  const known = done !== undefined && total !== undefined && total > 0
  const percent = known ? Math.min(100, Math.round((done / total) * 100)) : null
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={known ? total : undefined}
      aria-valuenow={known ? done : undefined}
      aria-valuetext={known ? `${done} de ${total} partes` : undefined}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-border', className)}
    >
      <div
        className={cn('bar-grow h-full rounded-full bg-primary transition-[width] duration-200 motion-reduce:transition-none', percent === null && 'motion-safe:animate-pulse')}
        style={{ width: `${percent ?? 30}%` }}
      />
    </div>
  )
}
