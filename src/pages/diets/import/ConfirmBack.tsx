import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { BackButton } from '@/components/BackLink'
import { Button } from '@/components/ui/button'

type ConfirmBackProps = {
  // Hay cambios hechos a mano que se perderían al volver.
  dirty: boolean
  onBack: () => void
  // Texto del botón de volver y de su confirmación («Volver a pegar»).
  label: string
  // Qué pasa al volver, tras la pregunta en negrita («Se rehace la revisión…»).
  detail: string
  stayLabel?: string
}

// Volver con cambios no vuelve de golpe: pregunta en el sitio y dice qué se pierde. «Seguir» recibe el foco, para que un
// toque de más no tire lo hecho (mejora 63 B).
export function ConfirmBack({ dirty, onBack, label, detail, stayLabel = 'Seguir aquí' }: ConfirmBackProps) {
  const [asking, setAsking] = useState(false)
  const questionId = useId()
  const keep = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (asking) keep.current?.focus()
  }, [asking])

  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    setAsking(false)
  }

  if (!asking) return <BackButton onClick={dirty ? () => setAsking(true) : onBack} label={label} />
  return (
    <div role="group" aria-labelledby={questionId} onKeyDown={closeOnEscape} className="flex flex-col gap-2 rounded-inner bg-warning-soft p-3 text-warning-foreground">
      <p id={questionId} className="text-body">
        <strong>¿{label}?</strong> {detail}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button ref={keep} type="button" className="flex-1" onClick={() => setAsking(false)}>
          {stayLabel}
        </Button>
        <Button type="button" variant="outline" className="flex-1" onClick={onBack}>
          {label}
        </Button>
      </div>
    </div>
  )
}
