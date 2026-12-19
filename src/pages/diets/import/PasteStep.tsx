import { ChevronDown, Copy } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { BackLink } from '@/components/BackLink'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { copyText } from '@/lib/clipboard'
import { TRUNCATED_MESSAGE, type JsonStatus } from '@/lib/dietJsonStatus'
import { fixRequestText } from '@/lib/dietSchema'
import { cn } from '@/lib/utils'
import { ROUTES } from '@/routes/paths'

const MAX_ERRORS_SHOWN = 6
const MANUAL_COPY_NOTICE = 'Mantén pulsado el texto de abajo para copiarlo'
const MANUAL_ERRORS_NOTICE = 'Mantén pulsados los mensajes para copiarlos'

type PasteStepProps = {
  // Revisión a medias que se puede retomar (mejora 63 B).
  resume?: ReactNode
  // Aviso encima de la subida (catálogo vacío).
  catalogNotice?: ReactNode
  upload: ReactNode
  text: string
  onTextChange: (text: string) => void
  prompt: string
  // Qué hay en el cuadro: vacío, cortado, inválido o válido (con sus semanas y platos).
  status: JsonStatus
  onReview: () => void
  // Plegado hasta que Gemini falla, ya hay algo pegado o la persona lo abre.
  open: boolean
  onToggle: () => void
}

const number = (value: number) => value.toLocaleString('es-ES')
const plural = (count: number, one: string, many: string) => `${number(count)} ${count === 1 ? one : many}`

export function PasteStep({ resume, catalogNotice, upload, text, onTextChange, prompt, status, onReview, open, onToggle }: PasteStepProps) {
  const errorId = useId()
  const pasteId = useId()
  const countId = useId()
  const [notice, setNotice] = useState('')
  const errors = status.kind === 'invalid' ? status.errors : []
  const shown = errors.slice(0, MAX_ERRORS_SHOWN)
  const hidden = errors.length - shown.length
  const broken = status.kind === 'truncated' || status.kind === 'invalid'

  async function handleCopy(content: string, done: string, manual: string) {
    setNotice((await copyText(content)) === 'copied' ? done : manual)
  }

  return (
    <>
      <BackLink to={ROUTES.diets} label="Dietas" />
      <PageHeader title="Importar dieta" subtitle="Sube el PDF, el Word o el JSON." />
      <div className="flex flex-col gap-3">
        {resume}
        {catalogNotice}
        {upload}
        <button
          type="button"
          id="con-copiar-y-pegar"
          aria-expanded={open}
          aria-controls={pasteId}
          onClick={onToggle}
          className="mt-2 flex min-h-11 items-center gap-1 self-start rounded-control text-body font-[650] text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          ¿Gemini no puede? Hazlo a mano
          <ChevronDown className={cn('size-5 shrink-0 transition-transform', open && 'rotate-180')} strokeWidth={1.9} aria-hidden />
        </button>
        {open && (
          <div id={pasteId} className="flex flex-col gap-3">
            <Card>
              <CardTitle>1. Copia el prompt</CardTitle>
              <CardDescription>Llévalo a Gemini o ChatGPT junto al PDF o el Word de la dieta.</CardDescription>
              <Button type="button" variant="outline" onClick={() => void handleCopy(prompt, 'Copiado', MANUAL_COPY_NOTICE)}>
                <Copy strokeWidth={1.9} aria-hidden />
                Copiar prompt
              </Button>
              <p role="status" className={cn(notice ? 'text-label text-muted-foreground' : 'sr-only')}>
                {notice}
              </p>
              <details className="flex flex-col gap-2">
                <summary className="min-h-11 cursor-pointer py-2.5 text-body">Ver el prompt</summary>
                <Textarea
                  readOnly
                  aria-label="Prompt para la IA"
                  value={prompt}
                  spellCheck={false}
                  className="font-sans"
                  onFocus={(event) => event.currentTarget.select()}
                />
              </details>
            </Card>
            <Card>
              <CardTitle>2. Pega la respuesta o sube el .json</CardTitle>
              <CardDescription>
                Si la respuesta es muy larga, descárgala como archivo y súbela con «Elegir PDF, Word o JSON»: el portapapeles a veces la corta.
              </CardDescription>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="diet-json">JSON de la dieta</Label>
                <Textarea
                  id="diet-json"
                  value={text}
                  spellCheck={false}
                  autoComplete="off"
                  className="min-h-56 font-sans"
                  aria-invalid={broken ? true : undefined}
                  aria-describedby={[countId, broken ? errorId : null].filter(Boolean).join(' ')}
                  onChange={(event) => onTextChange(event.target.value)}
                />
                {status.kind !== 'empty' && (
                  <p id={countId} className="flex flex-wrap items-baseline justify-between gap-x-3 text-label tabular-nums">
                    <span className="text-muted-foreground">
                      {number(status.size.chars)} caracteres · {number(status.size.kb)} KB
                    </span>
                    <span role="status" className={cn('font-[650]', status.kind === 'valid' ? 'text-primary' : 'text-destructive')}>
                      {status.kind === 'valid'
                        ? `JSON válido · ${plural(status.weeks, 'semana', 'semanas')} · ${plural(status.dishes, 'plato', 'platos')}`
                        : status.kind === 'truncated'
                          ? 'Incompleto'
                          : 'No encaja'}
                    </span>
                  </p>
                )}
              </div>
              {status.kind === 'truncated' && (
                <p id={errorId} role="alert" className="text-body text-destructive">
                  {TRUNCATED_MESSAGE}
                </p>
              )}
              {status.kind === 'invalid' && (
                <div id={errorId} role="alert" className="flex flex-col gap-2 text-body text-destructive">
                  <p>La respuesta no encaja con la plantilla:</p>
                  <ul className="list-disc pl-5">
                    {shown.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                  {hidden > 0 && <p>y {hidden} más.</p>}
                  <p>Pídele a la IA que lo corrija con estos mensajes o pega otra respuesta.</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="self-start"
                    onClick={() => void handleCopy(fixRequestText(errors), 'Errores copiados', MANUAL_ERRORS_NOTICE)}
                  >
                    <Copy strokeWidth={1.9} aria-hidden />
                    Copiar errores
                  </Button>
                </div>
              )}
              <Button type="button" disabled={status.kind !== 'valid'} onClick={onReview}>
                Revisar dieta
              </Button>
              <p className="text-label font-normal text-muted-foreground">Lo pegado se guarda en este móvil hasta que guardes la dieta.</p>
            </Card>
          </div>
        )}
      </div>
    </>
  )
}
