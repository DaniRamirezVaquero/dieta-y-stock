import { ChevronRight, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'

type LinkRowProps = { icon: LucideIcon; label: string; to: string; count?: number | string; state?: unknown }

export function LinkRow({ icon: Icon, label, to, count, state }: LinkRowProps) {
  return (
    <Link
      to={to}
      state={state}
      aria-label={label}
      className="group flex min-h-12 items-center gap-3 rounded-inner transition-[background-color,opacity] active:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
    >
      <Icon className="size-5 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      <span className="flex-1 text-body font-[650]">{label}</span>
      {count !== undefined && <span className="text-body text-muted-foreground tabular-nums">{count}</span>}
      <ChevronRight className="size-5 text-muted-foreground transition-transform duration-150 motion-safe:group-active:translate-x-1" strokeWidth={1.9} aria-hidden />
    </Link>
  )
}
