import { useEffect, useId, useRef } from 'react'
import { Button } from '@/components/ui/button'
import type { MoveWarning } from '@/lib/thawYield'

const TEXT: Record<MoveWarning, { question: string; confirm: string }> = {
  pantry: { question: 'En la despensa se estropea. ¿Moverlo igualmente?', confirm: 'Mover a la despensa' },
  refreeze: { question: 'Está descongelado y no conviene volver a congelarlo. ¿Congelarlo igualmente?', confirm: 'Congelar' },
}

type Props = { warning: MoveWarning; busy: boolean; onConfirm: () => void; onCancel: () => void }

// Sin confirmar no se mueve nada.
export function MoveConfirm({ warning, busy, onConfirm, onCancel }: Props) {
  const questionId = useId()
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => cancel.current?.focus(), [warning])
  const { question, confirm } = TEXT[warning]

  return (
    <div
      role="group"
      aria-labelledby={questionId}
      onKeyDown={(event) => event.key === 'Escape' && onCancel()}
      className="flex flex-col gap-2 rounded-inner bg-warning-soft p-3"
    >
      <p id={questionId} className="text-body text-warning-foreground">
        {question}
      </p>
      <Button type="button" variant="outline" className="h-auto min-h-11 whitespace-normal" disabled={busy} onClick={onConfirm}>
        {confirm}
      </Button>
      <Button ref={cancel} type="button" variant="ghost" disabled={busy} onClick={onCancel}>
        Cancelar
      </Button>
    </div>
  )
}
