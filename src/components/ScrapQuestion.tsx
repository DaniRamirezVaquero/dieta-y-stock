import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Answer = { label: string; onClick: () => void }

type ScrapQuestionProps = {
  title?: string
  fact: string
  question: string
  first: Answer
  second: Answer
  note?: string
  // De qué alimento o envase se pregunta, cuando hay varias preguntas a la vista.
  subject?: string
  disabled?: boolean
  // Dentro de otro panel: sin fondo ni relleno lateral.
  bare?: boolean
}

// Pregunta por un resto del stock (issue 420): el hecho, la pregunta y dos respuestas a partes iguales.
export function ScrapQuestion({ title, fact, question, first, second, note, subject, disabled, bare = false }: ScrapQuestionProps) {
  const id = useId()
  const answer = ({ label, onClick }: Answer) => (
    <Button
      type="button"
      variant="outline"
      disabled={disabled}
      onClick={onClick}
      aria-label={subject ? `${label}: ${subject}` : undefined}
      className="h-auto min-h-11 min-w-0 flex-1 px-1 py-1.5 text-center whitespace-normal"
    >
      {label}
    </Button>
  )
  return (
    <div
      role="group"
      aria-labelledby={subject ? `${id}-question ${id}-subject` : `${id}-question`}
      className={cn('flex flex-col gap-2', bare ? 'py-2.5' : 'rounded-inner bg-secondary p-2.5')}
    >
      <div className="flex flex-col">
        {title && <p className="text-body font-[650]">{title}</p>}
        <p className="text-body tabular-nums">
          {fact}{' '}
          <span id={`${id}-question`} className="font-[650] whitespace-nowrap">
            {question}
          </span>
        </p>
        {subject && (
          <span id={`${id}-subject`} className="sr-only">
            {subject}
          </span>
        )}
      </div>
      <div className="flex gap-2">
        {answer(first)}
        {answer(second)}
      </div>
      {note && <p className="text-label font-normal text-muted-foreground">{note}</p>}
    </div>
  )
}
