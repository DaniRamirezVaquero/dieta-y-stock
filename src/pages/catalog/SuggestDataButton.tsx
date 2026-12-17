import { Check, Loader2, Sparkles, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { applyFoodData, isBlankMacros, missingData, unitsWithoutGrams, type FoodData } from '@/lib/foodData'
import { foodKey } from '@/lib/foodNames'
import type { FoodDraft } from '@/lib/foods'
import { BUSY_IMPORT_MESSAGE, DATA_PRIVACY_TEXT, useFoodDataJob } from '@/lib/useFoodDataJob'

const RENAMED_MESSAGE = 'Has cambiado el nombre: vuelve a pedirlo.'
const NO_DATA_MESSAGE = 'Gemini no ha traído datos de este alimento. Puedes pedirlo otra vez o escribirlos tú.'

type Message = { kind: 'done' | 'warn'; text: string }

type SuggestDataButtonProps = {
  draft: FoodDraft
  onChange: (change: Partial<FoodDraft>) => void
  // La búsqueda automática de macros por nombre aún puede rellenarlos: Gemini espera a que acabe sin aplicar nada.
  searchPending?: boolean
}

function doneText(macros: boolean, units: number): string {
  const parts: string[] = []
  if (macros) parts.push('los macros')
  if (units > 0) parts.push(`los gramos de ${units === 1 ? '1 unidad' : `${units} unidades`}`)
  return `Propuestos ${parts.join(' y ')}. Revísalos antes de guardar.`
}

// «Proponer con Gemini» en la ficha de alimento: solo macros (si están los cuatro vacíos y la búsqueda automática no los
// ha traído) y gramos de unidades vacías. No sale hasta que hay nombre ni mientras la búsqueda automática va primero.
export function SuggestDataButton({ draft, onChange, searchPending = false }: SuggestDataButtonProps) {
  const job = useFoodDataJob()
  const [message, setMessage] = useState<Message | null>(null)
  const latest = useRef({ draft, onChange })
  const focusAfter = useRef<'field' | 'message' | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const messageRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    latest.current = { draft, onChange }
  })
  // Al terminar el botón puede desaparecer: el foco va al primer campo rellenado o, si solo hay gramos, al mensaje.
  useEffect(() => {
    const target = focusAfter.current
    if (message === null || target === null) return
    focusAfter.current = null
    if (target === 'field') root.current?.parentElement?.querySelector('input')?.focus()
    else messageRef.current?.focus()
  }, [message])

  const missing = missingData(draft)
  const working = job.state.phase === 'working'
  const blank = isBlankMacros(draft)
  // Con los macros vacíos y la búsqueda en marcha no se ofrece nada, tampoco los gramos: Gemini lo pediría todo junto.
  const waiting = blank && searchPending
  const wants =
    draft.name.trim() === '' || waiting
      ? []
      : [blank && 'los macros', unitsWithoutGrams(draft).length > 0 && 'los gramos de tus unidades'].filter(Boolean)
  const visible = job.available && (wants.length > 0 || working)

  function finish(key: string, data: Map<string, FoodData>) {
    const { draft: current, onChange: change } = latest.current
    if (foodKey(current.name) !== key) return setMessage({ kind: 'warn', text: RENAMED_MESSAGE })
    const found = data.get(key)
    if (!found) return setMessage({ kind: 'warn', text: NO_DATA_MESSAGE })
    const applied = applyFoodData(current, found)
    if (!applied.macros && applied.units === 0) return setMessage({ kind: 'warn', text: NO_DATA_MESSAGE })
    const patch: Partial<FoodDraft> = {}
    if (applied.macros) Object.assign(patch, { kcal: applied.draft.kcal, protein: applied.draft.protein, carbs: applied.draft.carbs, fat: applied.draft.fat })
    if (applied.units > 0) patch.units = applied.draft.units
    change(patch)
    focusAfter.current = applied.macros ? 'field' : 'message'
    setMessage({ kind: 'done', text: doneText(applied.macros, applied.units) })
  }

  function ask() {
    if (!missing) return
    const key = foodKey(missing.name)
    setMessage(null)
    job.start([missing], {
      onDone: (data) => finish(key, data),
      onFail: (text) => setMessage({ kind: 'warn', text }),
    })
  }

  return (
    <div ref={root} className="flex flex-col gap-2">
      {visible && (
        <>
          {working ? (
            <Button type="button" variant="ghost" className="self-start" onClick={job.cancel}>
              Cancelar
            </Button>
          ) : (
            <Button type="button" variant="ghost" className="self-start" disabled={job.blocked || missing === null} onClick={ask}>
              <Sparkles strokeWidth={1.9} aria-hidden />
              Proponer con Gemini
            </Button>
          )}
          {!working && (
            <p className="text-label font-normal text-muted-foreground">
              {job.blocked ? BUSY_IMPORT_MESSAGE : `Propone ${wants.join(' y ')}. ${DATA_PRIVACY_TEXT}`}
            </p>
          )}
        </>
      )}
      {job.available && (
        <div ref={messageRef} role="status" aria-busy={working || undefined} tabIndex={-1} className="flex flex-col gap-2 outline-none empty:hidden">
          {working && (
            <p className="flex items-start gap-2 text-body">
              <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" strokeWidth={1.9} aria-hidden />
              <span>
                Buscando…
                <span className="block text-label text-muted-foreground">Puede tardar hasta un minuto.</span>
              </span>
            </p>
          )}
          {message?.kind === 'done' && (
            <p className="flex items-start gap-2 text-body">
              <Check className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />
              <span>{message.text}</span>
            </p>
          )}
        </div>
      )}
      {message?.kind === 'warn' && (
        <p role="alert" className="flex items-start gap-2 rounded-inner bg-warning-soft p-3 text-body text-warning-foreground">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <span>{message.text}</span>
        </p>
      )}
    </div>
  )
}
