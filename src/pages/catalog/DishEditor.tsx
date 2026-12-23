import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { SEARCH_SELECT_TRIGGER } from '@/components/SearchSelect'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Button } from '@/components/ui/button'
import { categoryForRole } from '@/lib/catalogLabels'
import { withFoodRangeUnit, type DishDraft, type DishField } from '@/lib/dishes'
import {
  createFood,
  pendingFoodId,
  quickFoodDraft,
  recoverPendingFood,
  toPendingFood,
  type Food,
  type FoodDraft,
  type PendingFood,
  type SaveFoodInput,
} from '@/lib/foods'
import type { FoodPrefill } from '@/lib/productDraft'
import type { FailureDetail } from '@/lib/result'
import { DishFields } from './DishFields'
import { QuickFoodForm } from './QuickFoodForm'

type DishEditorProps = {
  householdId: string
  foods: Food[]
  // Un alimento creado desde un ingrediente: quien lo guarda lo añade a su lista.
  onFoodAdded: (food: Food) => void
  draft: DishDraft
  setDraft: (update: (current: DishDraft) => DishDraft) => void
  // Lo de arriba del formulario (volver, título). Con un alimento en creación se sustituye por su ficha.
  top: ReactNode
  error: FailureDetail | null
  saving: boolean
  submitLabel: string
  savingLabel: string
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  // Lo que va junto a «Guardar» en el pie fijo (p. ej. «Cancelar»).
  saveBarExtra?: ReactNode
  // Lo que va tras el pie fijo, dentro del formulario (p. ej. «Borrar plato»).
  after?: ReactNode
}

// El formulario de un plato (campos, ingredientes, pasos) con la creación de alimentos como sub-vista: lo comparten
// «Platos» y «Crear plato nuevo» desde una opción propia. El borrador y el guardado son de quien lo usa.
export function DishEditor({
  householdId,
  foods,
  onFoodAdded,
  draft,
  setDraft,
  top,
  error,
  saving,
  submitLabel,
  savingLabel,
  onSubmit,
  saveBarExtra,
  after,
}: DishEditorProps) {
  const errorId = useId()
  // Ingrediente para el que se está creando un alimento (sub-vista); el borrador del plato sigue en `draft`.
  const [creatingFor, setCreatingFor] = useState<string | null>(null)
  const [creatingPrefill, setCreatingPrefill] = useState<FoodPrefill>({ name: '' })
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<FailureDetail | null>(null)
  // Alimento ya guardado cuya lectura falló (ligado a su ingrediente y a lo guardado): reintentar no lo vuelve a crear.
  const [pendingFood, setPendingFood] = useState<PendingFood | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const focusAfterReturn = useRef<string | null>(null)

  useEffect(() => {
    const key = focusAfterReturn.current
    if (key === null || creatingFor !== null) return
    const row = document.querySelector(`[data-ingredient="${key}"]`)
    if (!row) return
    focusAfterReturn.current = null
    row.scrollIntoView({ block: 'center' })
    row.querySelector<HTMLElement>(SEARCH_SELECT_TRIGGER)?.focus({ preventScroll: true })
  })

  const patch = (change: Partial<DishDraft>) => setDraft((current) => ({ ...current, ...change }))

  // Foco en el desplegable «Alimento» del ingrediente de origen: se pide aquí y se cumple en el efecto, ya pintado el plato.
  const focusFoodSelect = (key: string) => {
    focusAfterReturn.current = key
  }

  const startCreating = (key: string, prefill: FoodPrefill) => {
    setCreatingPrefill(prefill)
    setCreateError(null)
    setPendingFood(null)
    setCreatingFor(key)
  }

  // Al cancelar con un alimento ya guardado (falló la lectura), se intenta traer a la lista para no perderlo.
  function cancelCreating() {
    const key = creatingFor
    const pending = pendingFood
    setPendingFood(null)
    setCreatingFor(null)
    if (key) focusFoodSelect(key)
    void recoverPendingFood(pending).then((food) => food && onFoodAdded(food))
  }

  async function handleCreateFood(_: FoodDraft, input: SaveFoodInput) {
    if (!creatingFor) return
    const key = creatingFor
    setCreating(true)
    const created = await createFood(householdId, input, pendingFoodId(pendingFood, key, input))
    setCreating(false)
    setPendingFood(toPendingFood(key, input, created.savedId))
    if (created.error || !created.food) {
      setCreateError(created.error)
      return
    }
    const food = created.food
    setPendingFood(null)
    onFoodAdded(food)
    setAnnouncement(`Alimento «${food.name}» creado y elegido.`)
    setDraft((current) => ({
      ...current,
      ingredients: current.ingredients.map((item) =>
        item.key === key ? withFoodRangeUnit({ ...item, foodId: food.id, unitId: '', rangeUnit: null }, food) : item,
      ),
    }))
    setCreatingFor(null)
    focusFoodSelect(key)
  }

  // La región viva va siempre en primer lugar y en las dos vistas: así sigue montada y lo que aparece se anuncia.
  const live = (
    <p key="live" role="status" aria-live="polite" className="sr-only">
      {announcement}
    </p>
  )

  const creatingIngredient = draft.ingredients.find((item) => item.key === creatingFor)
  if (creatingFor && creatingIngredient) {
    return (
      <>
        {live}
        <QuickFoodForm
          initial={quickFoodDraft({
            name: creatingPrefill.name,
            mercadonaProduct: creatingPrefill.product ?? null,
            skipNameSearch: creatingPrefill.manual,
            category: categoryForRole(creatingIngredient.role),
          })}
          backLabel="Volver al plato"
          context={draft.name.trim() ? `Para «${draft.name.trim()}»` : 'Para el plato nuevo'}
          busy={creating}
          error={createError}
          onSubmit={(d, input) => void handleCreateFood(d, input)}
          onCancel={cancelCreating}
        />
      </>
    )
  }

  // El error se enlaza al campo que lo causa; sin campo, solo se anuncia junto a «Guardar».
  const invalid = (field: DishField) => (error?.field === field ? errorId : undefined)

  return (
    <>
      {live}
      {top}
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <DishFields draft={draft} foods={foods} onChange={patch} invalid={invalid} onCreateFood={startCreating} />
        <StickySaveBar>
          {error && (
            <p id={errorId} role="alert" className="px-1 text-body text-destructive">
              {error.message}
            </p>
          )}
          <Button type="submit" disabled={saving}>
            {saving ? savingLabel : submitLabel}
          </Button>
          {saveBarExtra}
        </StickySaveBar>
        {after}
      </form>
    </>
  )
}
