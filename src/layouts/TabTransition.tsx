import type { ReactNode } from 'react'
import { useLocation } from 'react-router'
import { slideIn } from '@/components/motion'
import { useSlideDirection } from '@/components/slideDirection'
import { ROUTES } from '@/routes/paths'

// En el orden de la barra inferior. Lo que no es de ninguna de estas es de «Hoy» (pendientes, confirmar, ficha…).
const TABS = [ROUTES.plan, ROUTES.stock, ROUTES.shopping, ROUTES.more]

const tabOf = (pathname: string) => TABS.findIndex((tab) => pathname === tab || pathname.startsWith(`${tab}/`)) + 1

// Al cambiar de pestaña, la pantalla entra por el lado de la pestaña tocada (issue 109). Dentro de una pestaña no
// se vuelve a montar nada.
export function TabTransition({ children }: { children: ReactNode }) {
  const tab = tabOf(useLocation().pathname)
  const direction = useSlideDirection(tab)
  return (
    <div key={tab} data-tab-enter={direction ?? undefined} className={slideIn(direction)}>
      {children}
    </div>
  )
}
