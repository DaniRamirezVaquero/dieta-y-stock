import { useEffect, useRef } from 'react'
import { useBlocker } from 'react-router'
import { Button } from '@/components/ui/button'

type LeaveGuardProps = {
  // Se lee al navegar (no al pintar): así un «Guardar» que navega justo después puede apagarlo con un ref.
  when: () => boolean
  question: string
}

// Con cambios sin guardar, salir a otra ruta pide confirmación en una barra flotante sobre la de navegación.
export function LeaveGuard({ when, question }: LeaveGuardProps) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => when() && currentLocation.pathname !== nextLocation.pathname)
  const stay = useRef<HTMLButtonElement>(null)
  const blocked = blocker.state === 'blocked'
  useEffect(() => {
    if (blocked) stay.current?.focus()
  }, [blocked])

  if (!blocked) return null
  return (
    <div role="alertdialog" aria-label={question} className="sticky bottom-24 z-10 flex flex-col gap-2 rounded-card bg-card p-2 shadow-flotante dark:ring-1 dark:ring-border">
      <p className="px-1 text-body">{question}</p>
      <div className="flex gap-2">
        <Button ref={stay} type="button" variant="outline" className="flex-1" onClick={() => blocker.reset()}>
          Seguir aquí
        </Button>
        <Button type="button" variant="destructive" className="flex-1" onClick={() => blocker.proceed()}>
          Salir
        </Button>
      </div>
    </div>
  )
}
