import { useEffect, useRef, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

type PageHeaderProps = {
  title: string
  // Perfil de una persona: su color va siempre junto al nombre.
  person?: 1 | 2
  subtitle?: ReactNode
  action?: ReactNode
  // Lleva el foco al título al entrar (pantalla nueva sin que el usuario haya pulsado nada en ella).
  focusOnMount?: boolean
}

export function PageHeader({ title, person, subtitle, action, focusOnMount }: PageHeaderProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (focusOnMount) titleRef.current?.focus({ preventScroll: true })
  }, [focusOnMount])
  return (
    <header className="flex items-center justify-between gap-3 pb-4">
      <div className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
        <h1 ref={titleRef} tabIndex={focusOnMount ? -1 : undefined} className="flex items-center gap-2.5 text-display focus:outline-none">
          {person && <span aria-hidden className={cn('size-3 shrink-0 rounded-full', person === 1 ? 'bg-person-1' : 'bg-person-2')} />}
          {title}
        </h1>
        {subtitle && <div className="text-body text-balance text-muted-foreground">{subtitle}</div>}
      </div>
      {action}
    </header>
  )
}
