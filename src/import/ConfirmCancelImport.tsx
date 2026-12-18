import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'

type ConfirmCancelImportProps = {
  // Qué se pierde al cancelar: el cupo gastado no vuelve.
  detail: string
  onConfirm: () => void
}

// «Cancelar importación» no cancela de golpe: pregunta en el sitio, diciendo qué se pierde. «Seguir esperando» es lo que
// recibe el foco al abrir la pregunta, para que un toque de más no tire lo avanzado.
export function ConfirmCancelImport({ detail, onConfirm }: ConfirmCancelImportProps) {
  const [asking, setAsking] = useState(false)
  const questionId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const keep = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef(false)

  useEffect(() => {
    if (asking) keep.current?.focus()
    else if (returnFocus.current) trigger.current?.focus()
    returnFocus.current = false
  }, [asking])

  const close = () => {
    returnFocus.current = true
    setAsking(false)
  }
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    close()
  }

  if (!asking) {
    return (
      <Button ref={trigger} type="button" variant="outline" onClick={() => setAsking(true)}>
        Cancelar importación
      </Button>
    )
  }
  return (
    <div role="group" aria-labelledby={questionId} onKeyDown={closeOnEscape} className="flex flex-col gap-2 rounded-inner bg-warning-soft p-3 text-warning-foreground">
      <p id={questionId} className="text-body">
        <strong>¿Cancelar la importación?</strong> {detail}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button ref={keep} type="button" className="flex-1" onClick={close}>
          Seguir esperando
        </Button>
        <Button type="button" variant="outline" className="flex-1" onClick={onConfirm}>
          Cancelar importación
        </Button>
      </div>
    </div>
  )
}
