import { cn } from '@/lib/utils'

// El tic de «Guardado», que se dibuja al aparecer (issue 109). Con «reducir movimiento» sale ya dibujado.
export function DrawnCheck({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('drawn-check size-4 shrink-0', className)}
      aria-hidden
    >
      <path pathLength={1} d="M20 6 9 17l-5-5" />
    </svg>
  )
}
