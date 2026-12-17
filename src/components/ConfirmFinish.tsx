import { PackageX } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type ConfirmFinishProps = {
  // El botón que abre la pregunta.
  label: string
  ariaLabel?: string
  ariaDescribedBy?: string
  variant: 'ghost' | 'outline'
  question: string
  // Qué pasa al confirmar: un envase gastado no revive, así que se dice antes.
  detail: string
  busy: boolean
  onConfirm: () => void
  className?: string
  panelClassName?: string
}

// «Se acabó» de un envase: no se puede deshacer, así que se pregunta en el sitio antes de guardarlo.
export function ConfirmFinish(props: ConfirmFinishProps) {
  const { label, ariaLabel, ariaDescribedBy, variant, question, detail, busy, onConfirm, className, panelClassName } = props
  const [asking, setAsking] = useState(false)
  const questionId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  // Al cerrar la pregunta (contestada o no) el foco vuelve al botón, que se acaba de volver a pintar.
  const returnFocus = useRef(false)

  useEffect(() => {
    if (asking) cancel.current?.focus()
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
      <Button
        ref={trigger}
        type="button"
        variant={variant}
        className={cn('aria-disabled:opacity-50', className)}
        aria-disabled={busy || undefined}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        onClick={() => {
          if (!busy) setAsking(true)
        }}
      >
        <PackageX strokeWidth={1.9} aria-hidden />
        {label}
      </Button>
    )
  }

  return (
    <div
      role="group"
      aria-labelledby={questionId}
      // Con varias filas, dice de cuál se está preguntando.
      aria-describedby={ariaDescribedBy}
      onKeyDown={closeOnEscape}
      className={cn('flex w-full flex-col gap-2 rounded-inner p-2.5 text-foreground', panelClassName)}
    >
      <p id={questionId} className="text-body tabular-nums">
        {question} <span className="text-muted-foreground">{detail}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="flex-1"
          onClick={() => {
            close()
            onConfirm()
          }}
        >
          Sí, se acabó
        </Button>
        <Button ref={cancel} type="button" variant="outline" onClick={close}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
