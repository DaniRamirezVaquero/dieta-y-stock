import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { parsePastedEstimate } from '@/lib/mealEstimateAnswer'
import type { Macros } from '@/lib/nutrition'

export type CopyState = 'idle' | 'copied' | 'manual'

type Props = {
  name: string
  prompt: string
  copied: CopyState
  onCopy: () => void
  // La respuesta pegada era válida: se aplica sola.
  onApply: (macros: Macros, description: string | null) => void
  onClose: () => void
}

// «Tengo foto»: se copia el prompt, se pega en la app de Gemini con la foto del plato y se pega aquí su respuesta.
// La foto solo va a Gemini; aquí no se guarda.
export function EatOutPhotoSteps({ name, prompt, copied, onCopy, onApply, onClose }: Props) {
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState<string | null>(null)

  const paste = (value: string) => {
    setAnswer(value)
    if (value.trim() === '') return setError(null)
    const parsed = parsePastedEstimate(value)
    if (parsed.error) return setError(parsed.error.message)
    setError(null)
    onApply(parsed.data.macros, parsed.data.description)
  }

  return (
    <div className="flex flex-col gap-3.5 rounded-inner bg-secondary p-3">
      <div className="flex flex-col items-start gap-2">
        <b className="text-body font-[650]">1. Copia el prompt</b>
        <Button type="button" variant="outline" className="min-h-11 rounded-control" onClick={onCopy}>
          {copied === 'copied' ? <Check className="size-[17px]" aria-hidden /> : <Copy className="size-[17px]" aria-hidden />}
          {copied === 'copied' ? 'Copiado' : 'Copiar el prompt'}
        </Button>
        {copied === 'manual' && (
          <Textarea
            readOnly
            aria-label={`Prompt para la app de Gemini de ${name}`}
            value={prompt}
            onFocus={(event) => event.currentTarget.select()}
            className="field-sizing-content max-h-80 min-h-40 resize-none bg-card text-label font-normal"
          />
        )}
      </div>
      <div className="flex flex-col items-start gap-1">
        <b className="text-body font-[650]">2. Pégalo en Gemini con la foto del plato</b>
        <p className="text-label font-normal text-muted-foreground">La foto solo va a Gemini; aquí no se guarda.</p>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`answer-${name}`} className="text-body font-[650]">
          3. Pega aquí su respuesta
        </label>
        <Textarea
          id={`answer-${name}`}
          value={answer}
          onChange={(event) => paste(event.target.value)}
          placeholder="Se rellena sola al pegarla"
          aria-invalid={error !== null}
          className="min-h-[68px] resize-none rounded-control bg-card"
        />
        {error && (
          <p role="alert" className="text-body text-destructive">
            {error}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        className="-ml-2.5 inline-flex h-11 w-fit items-center px-2.5 text-body font-[650] text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        Volver
      </button>
    </div>
  )
}
