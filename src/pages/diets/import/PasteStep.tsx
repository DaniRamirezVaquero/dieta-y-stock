import { ClipboardPaste, Copy } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { BackLink } from '@/components/BackLink'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { copyText } from '@/lib/clipboard'
import { fixRequestText } from '@/lib/dietSchema'
import { cn } from '@/lib/utils'
import { ROUTES } from '@/routes/paths'

const MAX_ERRORS_SHOWN = 6
const MANUAL_COPY_NOTICE = 'Mantén pulsado el texto de abajo para copiarlo'
const MANUAL_ERRORS_NOTICE = 'Mantén pulsados los mensajes para copiarlos'

type PasteStepProps = {
  // Aviso encima de la subida (catálogo vacío).
  catalogNotice?: ReactNode
  upload: ReactNode
  text: string
  onTextChange: (text: string) => void
  prompt: string
  errors: string[]
  onReview: () => void
  // Plegado hasta que Gemini falla, ya hay algo pegado o la persona lo abre.
  open: boolean
  onOpen: () => void
}

export function PasteStep({ catalogNotice, upload, text, onTextChange, prompt, errors, onReview, open, onOpen }: PasteStepProps) {
  const errorId = useId()
  const pasteId = useId()
  const jsonRef = useRef<HTMLTextAreaElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusOnOpen = useRef(false)
  const [notice, setNotice] = useState('')
  const shown = errors.slice(0, MAX_ERRORS_SHOWN)
  const hidden = errors.length - shown.length

  // Cada intento fallido deja el cursor en el JSON para pegar la versión corregida.
  useEffect(() => {
    if (errors.length > 0) jsonRef.current?.focus()
  }, [errors])

  // El botón «Usar copiar y pegar» desaparece al abrir: el foco pasa al título de la sección.
  useEffect(() => {
    if (open && focusOnOpen.current) {
      focusOnOpen.current = false
      headingRef.current?.focus()
    }
  }, [open])

  async function handleCopy(content: string, done: string, manual: string) {
    setNotice((await copyText(content)) === 'copied' ? done : manual)
  }

  return (
    <>
      <BackLink to={ROUTES.diets} label="Dietas" />
      <PageHeader title="Importar dieta" subtitle="Sube el PDF o el Word." />
      <div className="flex flex-col gap-3">
        {catalogNotice}
        {upload}
        <h2 ref={headingRef} id="con-copiar-y-pegar" tabIndex={-1} className="mt-[18px] scroll-mt-4 text-section focus:outline-none">
          Con copiar y pegar
        </h2>
        {open ? (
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
            <CardTitle>2. Pega la respuesta</CardTitle>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="diet-json">JSON de la dieta</Label>
              <Textarea
                id="diet-json"
                ref={jsonRef}
                value={text}
                spellCheck={false}
                autoComplete="off"
                className="min-h-56 font-sans"
                aria-invalid={errors.length > 0 ? true : undefined}
                aria-describedby={errors.length > 0 ? errorId : undefined}
                onChange={(event) => onTextChange(event.target.value)}
              />
          </div>
          {errors.length > 0 && (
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
          <Button type="button" onClick={onReview}>
            Revisar dieta
          </Button>
        </Card>
          </div>
        ) : (
          <Card>
            <CardDescription>Si Gemini falla o se acaba el cupo, hazlo a mano con Gemini o ChatGPT y pega aquí su respuesta.</CardDescription>
            <Button
              type="button"
              variant="outline"
              aria-expanded={false}
              onClick={() => {
                focusOnOpen.current = true
                onOpen()
              }}
            >
              <ClipboardPaste strokeWidth={1.9} aria-hidden />
              Usar copiar y pegar
            </Button>
          </Card>
        )}
      </div>
    </>
  )
}
