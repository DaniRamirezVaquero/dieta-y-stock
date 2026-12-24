import { CalendarDays, Ellipsis, Package, ShoppingBasket, Sun, type LucideIcon } from 'lucide-react'
import { NavLink, useLocation } from 'react-router'
import { ROUTES } from '@/routes/paths'
import { cn } from '@/lib/utils'

const ITEMS: ReadonlyArray<{ to: string; label: string; icon: LucideIcon; end?: boolean }> = [
  { to: ROUTES.today, label: 'Hoy', icon: Sun, end: true },
  { to: ROUTES.plan, label: 'Plan', icon: CalendarDays },
  { to: ROUTES.stock, label: 'Stock', icon: Package },
  { to: ROUTES.shopping, label: 'Compra', icon: ShoppingBasket },
  { to: ROUTES.more, label: 'Más', icon: Ellipsis },
]

// El asistente de revisión y «Cómo ha ido» son de pantalla completa: sin barra inferior para no tapar sus botones.
export function BottomNav() {
  const { pathname } = useLocation()
  if (pathname === ROUTES.progressReview || pathname === ROUTES.progressBalance) return null
  return (
    <nav
      aria-label="Principal"
      className="fixed z-20 inset-x-2.5 bottom-[calc(10px+env(safe-area-inset-bottom))] mx-auto flex max-w-[540px] rounded-sheet bg-card p-1.5 shadow-flotante dark:ring-1 dark:ring-border print:hidden"
    >
      {ITEMS.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cn(
              'group flex min-h-11 flex-1 flex-col items-center gap-0.5 rounded-inner py-1 text-[11px] leading-tight font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
              isActive ? 'text-foreground' : 'text-muted-foreground',
            )
          }
        >
          {({ isActive }) => (
            <>
              <span
                className={cn(
                  'flex h-7 w-[52px] items-center justify-center rounded-full transition-colors duration-200 ease-standard motion-reduce:transition-none',
                  isActive && 'bg-secondary',
                )}
              >
                <Icon className="size-5" strokeWidth={1.9} aria-hidden />
              </span>
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
