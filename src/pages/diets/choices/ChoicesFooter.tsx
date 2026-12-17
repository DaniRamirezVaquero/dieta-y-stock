import { useEffect, useRef } from 'react'
import type { Blocker } from 'react-router'
import { Button } from '@/components/ui/button'

type ChoicesFooterProps = {
  blocker: Blocker
  saving: boolean
  error: string | null
  onSave: () => void
}

const PANEL = 'flex flex-col gap-2 rounded-card bg-card p-2 shadow-flotante dark:ring-1 dark:ring-border'

// La pregunta sale lejos de lo que se pulsó: se lleva el foco a «Seguir aquí», que al quedarse lo devuelve.
function LeaveConfirm({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const stay = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previous = document.activeElement
    stay.current?.focus()
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])

  return (
    <div className="flex flex-col gap-2" onKeyDown={(event) => event.key === 'Escape' && onStay()}>
      <p role="alert" className="px-1 text-body">
        ¿Salir sin guardar los cambios?
      </p>
      <div className="flex gap-2">
        <Button ref={stay} type="button" variant="outline" className="flex-1" onClick={onStay}>
          Seguir aquí
        </Button>
        <Button type="button" variant="destructive" className="flex-1" onClick={onLeave}>
          Salir
        </Button>
      </div>
    </div>
  )
}

// Pie fijo sobre la barra de navegación: guardar, o confirmar que se sale sin guardar.
export function ChoicesFooter({ blocker, saving, error, onSave }: ChoicesFooterProps) {
  return (
    <div className="sticky bottom-24 z-10 mt-3 flex flex-col gap-2">
      {error && (
        <p role="alert" className={`${PANEL} text-body text-destructive`}>
          {error}
        </p>
      )}
      <div className={PANEL}>
        {blocker.state === 'blocked' ? (
          <LeaveConfirm onStay={() => blocker.reset()} onLeave={() => blocker.proceed()} />
        ) : (
          <Button type="button" aria-busy={saving} onClick={onSave}>
            {saving ? 'Guardando…' : 'Guardar opciones'}
          </Button>
        )}
      </div>
    </div>
  )
}
