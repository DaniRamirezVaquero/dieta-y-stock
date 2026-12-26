import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type LeaveConfirmProps = {
  question: string
  onStay: () => void
  onLeave: () => void
  // Con detalle, `question` es el título y salir no destruye nada (queda un borrador): la acción principal es quedarse.
  detail?: string
  className?: string
}

// «¿Salir sin guardar?»: la confirmación de LeaveGuard y de las sub-vistas que se cierran sin cambiar de ruta.
export function LeaveConfirm({ question, onStay, onLeave, detail, className }: LeaveConfirmProps) {
  const stay = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    stay.current?.focus()
  }, [])

  return (
    <div role="alertdialog" aria-label={question} className={cn('flex flex-col gap-2 rounded-card bg-card p-2 shadow-flotante dark:ring-1 dark:ring-border', className)}>
      {detail ? (
        <div className="flex flex-col gap-0.5 px-1.5 pt-1 pb-0.5">
          <p className="text-body font-[650]">{question}</p>
          <p className="text-label font-normal text-muted-foreground">{detail}</p>
        </div>
      ) : (
        <p className="px-1 text-body">{question}</p>
      )}
      <div className="flex gap-2">
        {detail ? (
          <>
            <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={onLeave}>
              Salir
            </Button>
            <Button ref={stay} type="button" className="min-h-11 flex-1" onClick={onStay}>
              Seguir aquí
            </Button>
          </>
        ) : (
          <>
            <Button ref={stay} type="button" variant="outline" className="flex-1" onClick={onStay}>
              Seguir aquí
            </Button>
            <Button type="button" variant="destructive" className="flex-1" onClick={onLeave}>
              Salir
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
