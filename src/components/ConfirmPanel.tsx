import { useId, type KeyboardEvent, type Ref } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type ConfirmPanelProps = {
  question: string
  // Qué pasa al confirmar.
  detail: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
  // Quien abre la pregunta enfoca «Cancelar» y devuelve el foco al cerrarla.
  cancelRef: Ref<HTMLButtonElement>
  ariaDescribedBy?: string
  className?: string
  alternative?: { label: string; onConfirm: () => void }
}

// La pregunta en el sitio antes de algo que no se puede deshacer.
export function ConfirmPanel({ question, detail, confirmLabel, onConfirm, onCancel, cancelRef, ariaDescribedBy, className, alternative }: ConfirmPanelProps) {
  const questionId = useId()

  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    onCancel()
  }

  return (
    <div
      role="group"
      aria-labelledby={questionId}
      // Con varias filas, dice de cuál se está preguntando.
      aria-describedby={ariaDescribedBy}
      onKeyDown={closeOnEscape}
      className={cn('flex w-full flex-col gap-2 rounded-inner p-2.5 text-foreground', className)}
    >
      <p id={questionId} className="text-body tabular-nums">
        {question} <span className="text-muted-foreground">{detail}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="flex-1" onClick={onConfirm}>
          {confirmLabel}
        </Button>
        {alternative && (
          <Button type="button" variant="outline" className="flex-1" onClick={alternative.onConfirm}>
            {alternative.label}
          </Button>
        )}
        <Button ref={cancelRef} type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
