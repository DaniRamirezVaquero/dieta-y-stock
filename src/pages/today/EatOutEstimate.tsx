import { Calculator, Camera, Copy, Loader2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Pills } from '@/components/Pills'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { copyText } from '@/lib/clipboard'
import type { MealType } from '@/lib/dietLabels'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { SIZE_OPTIONS } from '@/lib/freeMeal'
import { estimateMeal } from '@/lib/mealEstimate'
import {
  applyEstimate,
  clearEstimate,
  editField,
  setText,
  startWriting,
  type EstimateDraft,
  type EstimateField,
} from '@/lib/mealEstimateDraft'
import type { AwaySize } from '@/lib/mealLogs'
import type { Macros } from '@/lib/nutrition'
import { photoPrompt } from '../../../supabase/functions/_shared/mealEstimate.ts'
import { EatOutPhotoSteps, type CopyState } from './EatOutPhotoSteps'

const FIELDS: ReadonlyArray<{ field: EstimateField; small: string; label: string; big?: boolean }> = [
  { field: 'kcal', small: 'kcal', label: 'Kcal', big: true },
  { field: 'protein', small: 'Prot. g', label: 'Proteína en gramos' },
  { field: 'carbs', small: 'Hidr. g', label: 'Hidratos en gramos' },
  { field: 'fat', small: 'Grasa g', label: 'Grasa en gramos' },
]
const SOURCE_TEXT = {
  google: 'Estimado con Gemini · puedes corregirlo',
  gemini_app: 'Estimado en la app de Gemini · puedes corregirlo',
  manual: 'Escrito a mano',
} as const
const GHOST =
  'inline-flex h-11 items-center px-2.5 text-body font-[650] text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'

type Props = {
  householdId: string
  meal: MealType
  // Para los nombres accesibles y la pregunta: «¿Qué comiste?» (quien mira) o «¿Qué comió Ana?».
  name: string
  asking: string | null
  draft: EstimateDraft
  onChange: (draft: EstimateDraft) => void
  // Los tamaños «a ojo»; con cifras puestas quedan atenuados y no marcan ninguno.
  size: AwaySize
  sizeLabel: string
  hasMacros: boolean
  onSize: (size: AwaySize) => void
  // Lo que se añade junto a los botones (p. ej. «Guardar» de la comida libre).
  actions?: React.ReactNode
}

// Qué comió una persona fuera de casa o en una comida libre: texto, «Calcular» (Gemini) o las cifras a mano, y debajo
// «o a ojo:» con los tres tamaños de siempre. Confirmar nunca depende de esto.
export function EatOutEstimate({ householdId, meal, name, asking, draft, onChange, size, sizeLabel, hasMacros, onSize, actions }: Props) {
  const id = useId()
  const [calculating, setCalculating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<CopyState>('idle')
  const latest = useRef(draft)
  // Lo último escrito: el cálculo termina más tarde y no debe pisar lo que se tecleó mientras.
  useEffect(() => {
    latest.current = draft
  })

  const text = draft.text.trim()
  const fields = draft.source !== null
  const prompt = photoPrompt(text === '' ? null : text, MEAL_LABEL[meal].toLowerCase())

  const calculate = async () => {
    setCalculating(true)
    setError(null)
    const result = await estimateMeal(householdId, meal, text)
    setCalculating(false)
    if (result.error) return setError(result.error.message)
    onChange(applyEstimate(latest.current, result.data.macros, 'google'))
  }
  const copy = async () => setCopied((await copyText(prompt)) === 'copied' ? 'copied' : 'manual')
  const openPanel = () => onChange({ ...draft, panel: true })
  const copyAndOpen = async () => {
    openPanel()
    await copy()
  }
  const apply = (macros: Macros, description: string | null) => {
    setError(null)
    onChange(applyEstimate(latest.current, macros, 'gemini_app', description))
  }

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-2.5">
        {asking && (
          <label htmlFor={id} className="text-body font-[650]">
            {asking}
          </label>
        )}
        <Textarea
          id={id}
          aria-label={asking ? undefined : `Qué comió ${name}`}
          value={draft.text}
          maxLength={500}
          placeholder="Menú del día: lentejas, filete con patatas y flan"
          onChange={(event) => {
            setError(null)
            onChange(setText(draft, event.target.value))
          }}
          className="min-h-[68px] resize-none rounded-control bg-background leading-snug"
        />
        {draft.panel ? (
          <EatOutPhotoSteps
            name={name}
            prompt={prompt}
            copied={copied}
            onCopy={() => void copy()}
            onApply={apply}
            onClose={() => onChange({ ...draft, panel: false })}
          />
        ) : (
          <>
            {fields && (
              <div className="grid grid-cols-[1.45fr_1fr_1fr_1fr] gap-1.5">
                {FIELDS.map(({ field, small, label, big }) => (
                  <label key={field} className="flex min-w-0 flex-col gap-0.5">
                    <input
                      inputMode="decimal"
                      aria-label={`${label} de ${name}`}
                      value={draft[field]}
                      onChange={(event) => onChange(editField(draft, field, event.target.value))}
                      className={`h-12 w-full min-w-0 rounded-control border border-field-border bg-background text-center font-bold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring ${big ? 'text-[24px]' : 'text-[18px]'}`}
                    />
                    <small aria-hidden className="text-center text-[12px] font-[600] text-muted-foreground">
                      {small}
                    </small>
                  </label>
                ))}
              </div>
            )}
            {fields && draft.source && (
              <div className="-my-1.5 flex min-h-11 items-center justify-between gap-2 text-label font-normal text-muted-foreground">
                <span>{SOURCE_TEXT[draft.source]}</span>
                <button type="button" className={`${GHOST} -mr-2.5`} onClick={() => onChange(clearEstimate(draft))}>
                  Quitar
                </button>
              </div>
            )}
            {error && (
              <p role="alert" className="text-body text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              {error ? (
                <Button type="button" variant="outline" className="rounded-control bg-secondary" onClick={() => void copyAndOpen()}>
                  <Copy className="size-[17px]" aria-hidden />
                  Copiar el prompt
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-control bg-secondary"
                  disabled={text === '' || calculating}
                  onClick={() => void calculate()}
                >
                  {calculating ? (
                    <Loader2 className="size-[17px] animate-spin motion-reduce:animate-none" aria-hidden />
                  ) : (
                    <Calculator className="size-[17px]" aria-hidden />
                  )}
                  {calculating ? 'Calculando…' : draft.source === 'google' ? 'Volver a calcular' : 'Calcular'}
                </Button>
              )}
              {actions}
              {!fields && !calculating && (
                <button type="button" className={GHOST} onClick={() => onChange(startWriting(draft))}>
                  Escribir las kcal
                </button>
              )}
            </div>
            {!fields && !error && !calculating && (
              <button type="button" className={`${GHOST} -my-1.5 -ml-2.5 w-fit gap-2`} onClick={openPanel}>
                <Camera className="size-[17px]" aria-hidden />
                Tengo foto: usar la app de Gemini
              </button>
            )}
          </>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-label font-normal text-muted-foreground">o a ojo:</span>
        <div className={hasMacros ? 'opacity-50' : undefined}>
          <Pills label={sizeLabel} value={hasMacros ? null : size} options={SIZE_OPTIONS} onChange={onSize} />
        </div>
      </div>
    </div>
  )
}
