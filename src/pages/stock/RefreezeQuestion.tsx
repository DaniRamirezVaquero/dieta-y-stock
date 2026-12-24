import { useEffect, useId, useRef } from 'react'
import { Button } from '@/components/ui/button'

type Props = {
  busy?: boolean
  onAnswer: (thawed: boolean) => void
  // Sin respuesta no se mueve nada.
  onCancel: () => void
}

const ANSWER_CLASS = 'h-auto min-h-11 whitespace-normal'

// Al volver a congelar algo con rendimiento al descongelar (mejora 88): si perdió el glaseado, ese envase rinde el 100 %.
export function RefreezeQuestion({ busy = false, onAnswer, onCancel }: Props) {
  const questionId = useId()
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => first.current?.focus(), [])

  return (
    <div
      role="group"
      aria-labelledby={questionId}
      onKeyDown={(event) => event.key === 'Escape' && onCancel()}
      className="flex flex-col gap-2 rounded-inner bg-secondary p-3"
    >
      <p id={questionId} className="text-body">
        ¿Se ha descongelado del todo?
      </p>
      <Button ref={first} type="button" variant="outline" className={ANSWER_CLASS} disabled={busy} onClick={() => onAnswer(true)}>
        Sí, ya sin glaseado
      </Button>
      <Button type="button" variant="outline" className={ANSWER_CLASS} disabled={busy} onClick={() => onAnswer(false)}>
        No, sigue congelado
      </Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
        Cancelar
      </Button>
    </div>
  )
}
