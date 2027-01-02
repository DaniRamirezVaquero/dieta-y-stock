import { Check, Copy, Loader2, Sparkles, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { copyText } from '@/lib/clipboard'
import type { Catalog, ImportDraft } from '@/lib/dietImport'
import { dataRequests, pendingText, targetCounts } from '@/lib/dietFoodData'
import { foodDataPrompt, parseFoodDataAnswer } from '@/lib/foodData'
import { BUSY_IMPORT_MESSAGE, DATA_PRIVACY_TEXT } from '@/lib/useFoodDataJob'
import { isFoodDataCardVisible, type FoodDataCardState } from './useFoodDataCard'

const MANUAL_DESCRIPTION = 'Pídeselos a tu IA y pega aquí lo que te conteste.'
const COPY_FALLBACK = 'Mantén pulsado el texto de abajo para copiarlo'
const SECONDARY_CLASS = 'min-h-11'

type FoodDataCardProps = {
  draft: ImportDraft
  catalog: Catalog
  card: FoodDataCardState
  // Lleva el foco a los alimentos que se acaban de rellenar.
  onReview: () => void
}

// Completa macros de los alimentos nuevos y gramos de unidades vacías o que faltan: con Gemini (1 petición) o copiando el
// prompt a otra IA (0 peticiones). El trabajo y el resumen viven en la página (`card`), no aquí.
export function FoodDataCard({ draft, catalog, card, onReview }: FoodDataCardProps) {
  const { state, summary, ask, apply, cancel, blocked, searching } = card
  const [manual, setManual] = useState(false)
  const [answer, setAnswer] = useState('')
  const [copied, setCopied] = useState<'idle' | 'copied' | 'fallback'>('idle')
  const [error, setError] = useState('')
  const headingRef = useRef<HTMLHeadingElement>(null)
  const failRef = useRef<HTMLDivElement>(null)
  const answerRef = useRef<HTMLTextAreaElement>(null)
  // Solo se mueve el foco ante un cambio visto aquí: al volver de un editor la tarjeta no le roba el sitio a la fila.
  const seen = useRef({ summary, phase: state.phase })

  useEffect(() => {
    if (summary && summary !== seen.current.summary) headingRef.current?.focus()
    if (state.phase === 'failed' && seen.current.phase !== 'failed') failRef.current?.focus()
    seen.current = { summary, phase: state.phase }
  }, [summary, state.phase])
  useEffect(() => {
    if (error !== '') answerRef.current?.focus()
  }, [error])

  if (!isFoodDataCardVisible(draft, catalog, card)) return null

  const counts = targetCounts(draft, catalog)
  const requests = dataRequests(draft, catalog)
  const pending = requests.length > 0
  const working = state.phase === 'working'
  const prompt = foodDataPrompt(requests, false)

  async function handleCopy() {
    setCopied((await copyText(prompt)) === 'copied' ? 'copied' : 'fallback')
  }

  function openManual(copyNow: boolean) {
    cancel()
    setManual(true)
    setCopied('idle')
    if (copyNow) void handleCopy()
  }

  function handleApplyAnswer() {
    const parsed = parseFoodDataAnswer(answer, requests.map((food) => food.name))
    if (parsed.error) return setError(parsed.error.message)
    setError('')
    setAnswer('')
    apply(parsed.data, 'manual')
  }

  return (
    <Card aria-busy={working || undefined}>
      <CardTitle ref={headingRef} tabIndex={-1} className="focus:outline-none">
        Completar los datos
      </CardTitle>
      {pending && <CardDescription>{manual ? MANUAL_DESCRIPTION : pendingText(counts.foods, counts.units)}</CardDescription>}
      <div role="status" className="flex flex-col gap-3 empty:hidden">
        {working && (
          <p className="flex items-start gap-2 text-body">
            <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" strokeWidth={1.9} aria-hidden />
            <span>
              Buscando los datos…
              <span className="block text-label text-muted-foreground">Puede tardar hasta un minuto.</span>
            </span>
          </p>
        )}
        {searching > 0 && !working && (
          <p className="flex items-start gap-2 text-body">
            <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" strokeWidth={1.9} aria-hidden />
            <span>{searching === 1 ? 'Buscando los macros de 1 alimento…' : `Buscando los macros de ${searching} alimentos…`}</span>
          </p>
        )}
        {summary?.kind === 'done' && (
          <p className="flex items-start gap-2 text-body">
            <Check className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />
            <span>{summary.text}</span>
          </p>
        )}
        {summary?.kind === 'empty' && (
          <p className="flex items-start gap-2 rounded-inner bg-warning-soft p-3 text-body text-warning-foreground">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
            <span>{summary.text}</span>
          </p>
        )}
      </div>
      {summary?.kind === 'done' && card.proposed.size > 0 && (
        <Button type="button" variant="outline" onClick={onReview}>
          Revisar los alimentos
        </Button>
      )}
      {state.phase === 'failed' && !manual && (
        <div ref={failRef} tabIndex={-1} role="alert" className="flex flex-col gap-3 rounded-card bg-warning-soft p-3 text-body text-warning-foreground outline-none">
          <p className="flex gap-2">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
            <span>{state.message}</span>
          </p>
          {pending && (
            <Button type="button" variant="outline" onClick={() => openManual(true)}>
              <Copy strokeWidth={1.9} aria-hidden />
              Copiar el prompt
            </Button>
          )}
        </div>
      )}
      {pending && !manual && (
        <>
          {!working && <p className="text-label text-muted-foreground">{DATA_PRIVACY_TEXT}</p>}
          {working ? (
            <Button type="button" variant="outline" onClick={cancel}>
              Cancelar
            </Button>
          ) : (
            <Button type="button" variant="tinted" disabled={blocked} onClick={() => ask(requests)}>
              <Sparkles strokeWidth={1.9} aria-hidden />
              Completar con Gemini
            </Button>
          )}
          {blocked && <p className="text-label text-muted-foreground">{BUSY_IMPORT_MESSAGE}</p>}
          {!working && (
            <Button type="button" variant="ghost" className={SECONDARY_CLASS} onClick={() => openManual(false)}>
              Prefiero copiar el prompt
            </Button>
          )}
        </>
      )}
      {pending && manual && (
        <ol className="flex flex-col gap-4">
          <li className="flex flex-col gap-2">
            <span className="text-body font-[650]">1. Copia el prompt</span>
            <Button type="button" variant="outline" onClick={() => void handleCopy()}>
              {copied === 'copied' ? <Check strokeWidth={1.9} aria-hidden /> : <Copy strokeWidth={1.9} aria-hidden />}
              {copied === 'copied' ? 'Copiado' : 'Copiar el prompt'}
            </Button>
            <p role="status" className={copied === 'fallback' ? 'text-label text-muted-foreground' : 'sr-only'}>
              {copied === 'fallback' ? COPY_FALLBACK : copied === 'copied' ? 'Copiado' : ''}
            </p>
            {copied === 'fallback' && (
              <Textarea readOnly aria-label="Prompt para la IA" value={prompt} spellCheck={false} rows={6} className="min-h-0 font-sans" onFocus={(event) => event.currentTarget.select()} />
            )}
          </li>
          <li>
            <span className="text-body font-[650]">2. Pégalo en tu IA</span>
          </li>
          <li className="flex flex-col gap-2">
            <Label htmlFor="food-data-answer" className="text-body font-[650]">
              3. Pega aquí su respuesta
            </Label>
            <Textarea
              ref={answerRef}
              id="food-data-answer"
              value={answer}
              rows={6}
              spellCheck={false}
              autoComplete="off"
              className="min-h-0 font-sans"
              aria-invalid={error !== '' ? true : undefined}
              aria-describedby={error !== '' ? 'food-data-error' : undefined}
              onChange={(event) => {
                setAnswer(event.target.value)
                if (error !== '') setError('')
              }}
            />
            {error !== '' && (
              <p id="food-data-error" role="alert" className="text-body text-destructive">
                {error}
              </p>
            )}
            <Button type="button" variant="tinted" disabled={answer.trim() === ''} onClick={handleApplyAnswer}>
              Aplicar respuesta
            </Button>
          </li>
          <li>
            <Button type="button" variant="ghost" className={SECONDARY_CLASS} onClick={() => setManual(false)}>
              Usar Gemini
            </Button>
          </li>
        </ol>
      )}
    </Card>
  )
}
