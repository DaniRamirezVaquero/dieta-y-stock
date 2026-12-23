import { Check } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { PageHeader } from '@/components/PageHeader'
import { SEARCH_SELECT_TRIGGER, SearchSelect } from '@/components/SearchSelect'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { categoryForRole } from '@/lib/catalogLabels'
import { newFoodAsFood, type NewDish, type NewFood } from '@/lib/dietImport'
import { finalReplacementDishId } from '@/lib/dietMissingDishes'
import { similarFoods } from '@/lib/foodNames'
import { summarizeDish, validateDishDraft, withFoodRangeUnit, type Dish, type DishDraft, type DishField } from '@/lib/dishes'
import { quickFoodDraft, type Food, type FoodDraft } from '@/lib/foods'
import { focusInvalid } from '@/lib/forms'
import type { SearchOption } from '@/lib/optionSearch'
import type { FailureDetail } from '@/lib/result'
import { DishFields } from '@/pages/catalog/DishFields'
import type { FoodPrefill } from '@/lib/productDraft'
import { QuickFoodForm } from '@/pages/catalog/QuickFoodForm'
import { ConfirmBack } from './ConfirmBack'
import { ROW_ACTION_CLASS } from './rowStyles'

const SELF = 'self'

type NewDishEditorProps = {
  dish: NewDish
  foods: Food[]
  catalogDishes: Dish[]
  newDishes: NewDish[]
  onDone: (dish: DishDraft & { id: string }) => void
  onUseOther: (targetId: string) => void
  onUndoOther: () => void
  // Un alimento creado aquí: el padre lo añade al borrador de la importación (sin servidor).
  onCreateFood: (food: NewFood) => void
  onCancel: () => void
}

type Option = { id: string; name: string; isNew: boolean }

const labelOf = (option: Option) => (option.isNew ? `${option.name} (nuevo)` : option.name)

// Sub-vista de la revisión: estado, no ruta, para no perder el borrador al editar.
export function NewDishEditor({ dish, foods, catalogDishes, newDishes, onDone, onUseOther, onUndoOther, onCreateFood, onCancel }: NewDishEditorProps) {
  const errorId = useId()
  const [draft, setDraft] = useState(dish.draft)
  const [error, setError] = useState<FailureDetail | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const focusAfterReturn = useRef<string | null>(null)
  // Ingrediente para el que se está creando un alimento (sub-vista); el borrador del plato sigue aquí.
  const [creatingFor, setCreatingFor] = useState<string | null>(null)
  const [creatingPrefill, setCreatingPrefill] = useState<FoodPrefill>({ name: '' })
  useEffect(() => {
    const key = focusAfterReturn.current
    if (key === null || creatingFor !== null) return
    const row = document.querySelector(`[data-ingredient="${key}"]`)
    if (!row) return
    focusAfterReturn.current = null
    row.scrollIntoView({ block: 'center' })
    row.querySelector<HTMLElement>(SEARCH_SELECT_TRIGGER)?.focus({ preventScroll: true })
  })
  const isMissing = dish.origin === 'missing'
  // Si ya cambia por otro (cadena A→B→C), se abre en el destino final, que siempre está entre las opciones.
  const [choice, setChoice] = useState<string>(finalReplacementDishId(newDishes, dish) ?? SELF)
  // Lo que se abrió, para saber si hay cambios sin aplicar al volver.
  const [opened] = useState(() => JSON.stringify([dish.draft, finalReplacementDishId(newDishes, dish) ?? SELF]))
  const dirty = JSON.stringify([draft, choice]) !== opened

  const options = useMemo<Option[]>(
    () =>
      [
        ...catalogDishes.map((other) => ({ id: other.id, name: other.name, isNew: false })),
        ...newDishes
          .filter((other) => other.replacement === null && other.draft.id !== dish.draft.id)
          .map((other) => ({ id: other.draft.id, name: other.draft.name, isNew: true })),
      ].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [catalogDishes, newDishes, dish.draft.id],
  )
  const similar = useMemo(() => similarFoods(dish.draft.name, options), [dish.draft.name, options])
  const library = useMemo(() => options.filter((option) => !option.isNew), [options])
  const fromDiet = useMemo(() => options.filter((option) => option.isNew), [options])
  const createLabel = `No, crear «${dish.draft.name}»`
  const choiceOptions = useMemo<SearchOption<string>[]>(
    () => [
      { value: SELF, label: createLabel, pinned: true, icon: 'plus' },
      ...library.map((option) => ({ value: option.id, label: labelOf(option), group: 'Tu biblioteca' })),
      ...fromDiet.map((option) => ({ value: option.id, label: labelOf(option), group: 'Nuevos de esta dieta' })),
    ],
    [createLabel, library, fromDiet],
  )

  const chosen = options.find((option) => option.id === choice)
  const usingOther = isMissing && choice !== SELF && chosen !== undefined
  const chosenCatalogDish = catalogDishes.find((candidate) => candidate.id === choice)
  const chosenNewDish = newDishes.find((candidate) => candidate.draft.id === choice)

  const patch = (change: Partial<DishDraft>) => setDraft((current) => ({ ...current, ...change }))
  const invalid = (field: DishField) => (error?.field === field ? errorId : undefined)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (usingOther) {
      onUseOther(choice)
      return
    }
    // Dejar de usar otro plato solo se deshace al confirmar, no al cambiar el desplegable.
    if (dish.replacement) onUndoOther()
    const result = validateDishDraft(draft)
    if (result.error) {
      // Los ingredientes pueden completarse después: se guarda lo escrito y se vuelve a la revisión, donde el plato
      // (ya sin cambiar por otro) cuenta como pendiente.
      if (dish.replacement) {
        onDone(draft)
        return
      }
      setError(result.error)
      focusInvalid(event.currentTarget)
      return
    }
    onDone(draft)
  }

  function startCreating(key: string, prefill: FoodPrefill) {
    setCreatingPrefill(prefill)
    setCreatingFor(key)
  }

  // El alimento creado solo existe en el borrador de la importación: se guarda con la dieta, si algo lo usa.
  function handleCreateFood(foodDraft: FoodDraft) {
    const key = creatingFor
    if (!key) return
    const food: NewFood = {
      ...foodDraft,
      id: crypto.randomUUID(),
      units: foodDraft.units.map((unit) => ({ ...unit, id: unit.id ?? unit.key })),
      origin: 'manual',
      replacement: null,
    }
    onCreateFood(food)
    const asFood = newFoodAsFood(food)
    setDraft((current) => ({
      ...current,
      ingredients: current.ingredients.map((item) =>
        item.key === key ? withFoodRangeUnit({ ...item, foodId: food.id, unitId: '', rangeUnit: null }, asFood) : item,
      ),
    }))
    setCreatingFor(null)
    setAnnouncement(`Alimento «${food.name.trim() || 'nuevo'}» creado y elegido.`)
    focusFoodSelect(key)
  }

  // Foco en el desplegable «Alimento» del ingrediente de origen: se pide aquí y se cumple en el efecto, ya pintado el plato.
  function focusFoodSelect(key: string) {
    focusAfterReturn.current = key
  }

  function cancelCreating() {
    const key = creatingFor
    setCreatingFor(null)
    if (key) focusFoodSelect(key)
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
          initial={quickFoodDraft({ name: creatingPrefill.name, mercadonaProduct: creatingPrefill.product ?? null, skipNameSearch: creatingPrefill.manual, category: categoryForRole(creatingIngredient.role) })}
          backLabel="Volver al plato"
          submitLabel="Usar en el plato"
          envaseOptional
          context={draft.name.trim() ? `Para «${draft.name.trim()}»` : 'Para el plato nuevo'}
          onSubmit={(foodDraft) => handleCreateFood(foodDraft)}
          onCancel={cancelCreating}
        />
      </>
    )
  }

  return (
    <>
      {live}
      <ConfirmBack dirty={dirty} onBack={onCancel} label="Volver a la revisión" detail="Los cambios de este plato que no hayas aplicado con «Listo» se pierden." />
      {/* El subtítulo lleva siempre el nombre del plato: así la cabecera no salta al elegir otro. */}
      <PageHeader title={isMissing ? 'Plato de la dieta' : 'Plato nuevo'} subtitle={dish.draft.name || undefined} />
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {isMissing && (
          <div className="flex flex-col gap-4">
            <p className="text-body text-muted-foreground">
              La dieta lo nombra pero no trae la receta. Añade sus ingredientes o elige uno que ya tengas.
            </p>
            {similar.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-label text-muted-foreground">Parecidos</p>
                {similar.map((option) => (
                  <Button
                    key={option.id}
                    type="button"
                    variant="outline"
                    className={`${ROW_ACTION_CLASS} aria-pressed:border-primary aria-pressed:bg-muted`}
                    aria-pressed={choice === option.id}
                    // Pulsar el elegido otra vez vuelve a «Crear «X»».
                    onClick={() => setChoice(choice === option.id ? SELF : option.id)}
                  >
                    {choice === option.id && <Check className="size-4 shrink-0" strokeWidth={2.2} aria-hidden />}
                    {labelOf(option)}
                  </Button>
                ))}
              </div>
            )}
            <SearchSelect
              label="Usar uno que ya tengo"
              value={usingOther ? choice : SELF}
              placeholder={createLabel}
              options={choiceOptions}
              onChange={setChoice}
            />
          </div>
        )}
        {usingOther && chosen && (
          <Card>
            <p className="text-section">{labelOf(chosen)}</p>
            <p className="text-label text-muted-foreground">
              {chosenCatalogDish
                ? summarizeDish(chosenCatalogDish) || 'Sin ingredientes'
                : chosenNewDish && chosenNewDish.draft.ingredients.length > 0
                  ? `${chosenNewDish.draft.ingredients.length} ingredientes`
                  : 'Sin ingredientes todavía'}
            </p>
          </Card>
        )}
        {!usingOther && (
          <DishFields draft={draft} foods={foods} onChange={patch} invalid={invalid} onCreateFood={startCreating} />
        )}
        {error && !usingOther && (
          <p id={errorId} role="alert" className="text-body text-destructive">
            {error.message}
          </p>
        )}
        <Button type="submit">{usingOther && chosen ? `Usar ${chosen.name}` : 'Listo'}</Button>
      </form>
    </>
  )
}
