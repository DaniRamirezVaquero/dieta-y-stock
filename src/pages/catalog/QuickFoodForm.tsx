import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { BackButton } from '@/components/BackLink'
import { KindCards } from '@/components/KindCards'
import { LeaveConfirm } from '@/components/LeaveConfirm'
import { PageHeader } from '@/components/PageHeader'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Button } from '@/components/ui/button'
import { validateFoodDraft, withStockProposal, type FoodDraft, type FoodField, type SaveFoodInput } from '@/lib/foods'
import { focusInvalid } from '@/lib/forms'
import type { FailureDetail } from '@/lib/result'
import { FoodFields } from './FoodFields'
import { SimilarFoodsNotice } from './SimilarFoodsNotice'
import { useHouseholdFoods } from './useHouseholdFoods'

type QuickFoodFormProps = {
  initial: FoodDraft
  backLabel: string
  submitLabel?: string
  // Para qué se crea el alimento («Para «Pollo al horno»»): el formulario no es una pantalla con nombre propio.
  context?: string
  busy?: boolean
  // Error del guardado, que pone quien lo hace (nombre repetido, red…).
  error?: FailureDetail | null
  onSubmit: (draft: FoodDraft, input: SaveFoodInput) => void
  onCancel: () => void
  // Con él, arriba salen las tarjetas «¿Qué es?» (un alimento, ya elegida) para cambiar a «Otra cosa de casa».
  onSwitchToHome?: (name: string) => void
  // Al importar una dieta, el envase de «Por envases» no frena el alta.
  envaseOptional?: boolean
  // Campos de más de quien pide el alimento, encima de «Guardar» (la cantidad para la compra).
  extra?: (draft: FoodDraft) => ReactNode
}

// Sub-vista de alimento nuevo para crearlo sin salir de lo que se está haciendo: estado, no ruta.
// Quien la pinta conserva su borrador y recibe el alimento por `onSubmit`.
export function QuickFoodForm({
  initial,
  backLabel,
  submitLabel = 'Guardar y usar',
  context,
  busy = false,
  error = null,
  onSubmit,
  onCancel,
  onSwitchToHome,
  envaseOptional,
  extra,
}: QuickFoodFormProps) {
  const errorId = useId()
  // Lo que ya se sabe del alimento (nombre, tienda…) también propone «Cómo se gasta» y «Abierto dura».
  const [draft, setDraft] = useState(() => ({ ...initial, ...withStockProposal(initial, {}) }))
  // Borrador tal como se abrió: si cambia, «Volver» pregunta antes de descartarlo.
  const [opened] = useState(() => JSON.stringify(draft))
  const [confirmingLeave, setConfirmingLeave] = useState(false)
  const [validation, setValidation] = useState<FailureDetail | null>(null)
  const householdFoods = useHouseholdFoods()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  const shown = validation ?? error
  const invalid = (field: FoodField) => (shown?.field === field ? errorId : undefined)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = validateFoodDraft(draft, { envaseOptional })
    if (input.error) {
      setValidation(input.error)
      focusInvalid(event.currentTarget)
      return
    }
    setValidation(null)
    onSubmit(draft, input.data)
  }

  return (
    <>
      <BackButton onClick={() => (JSON.stringify(draft) === opened ? onCancel() : setConfirmingLeave(true))} label={backLabel} />
      {confirmingLeave && <LeaveConfirm question="¿Salir sin guardar el alimento?" onStay={() => setConfirmingLeave(false)} onLeave={onCancel} />}
      <PageHeader title="Nuevo alimento" subtitle={context} focusOnMount />
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {onSwitchToHome && (
          <div className="flex flex-col gap-1.5">
            <span className="text-label">¿Qué es?</span>
            <KindCards value="food" onChange={(kind) => kind === 'home' && onSwitchToHome(draft.name.trim())} />
          </div>
        )}
        <FoodFields
          draft={draft}
          onChange={(change) => setDraft((current) => ({ ...current, ...change }))}
          invalid={invalid}
          nameNotice={<SimilarFoodsNotice name={draft.name} foods={householdFoods} />}
          nameSearch={{ foods: householdFoods }}
          macrosFromProduct
          footer={
            <>
              {extra?.(draft)}
              <StickySaveBar>
              {shown && (
                <p id={errorId} role="alert" className="px-1 text-body text-destructive">
                  {shown.message}
                </p>
              )}
              <Button type="submit" disabled={busy}>
                {busy ? 'Guardando…' : submitLabel}
              </Button>
              </StickySaveBar>
            </>
          }
        />
      </form>
    </>
  )
}
