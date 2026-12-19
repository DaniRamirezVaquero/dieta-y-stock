import { Check } from 'lucide-react'
import { useId, useMemo, useState, type FormEvent } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CATEGORY_LABEL, type FoodCategory } from '@/lib/catalogLabels'
import type { NewFood } from '@/lib/dietImport'
import { defaultedFieldsHint, finalReplacementId } from '@/lib/dietProblems'
import { macrosLine } from '@/lib/foodMacros'
import { similarFoods } from '@/lib/foodNames'
import { validateFoodDraft, type Food, type FoodDraft, type FoodField } from '@/lib/foods'
import { focusInvalid } from '@/lib/forms'
import type { SearchOption } from '@/lib/optionSearch'
import type { FailureDetail } from '@/lib/result'
import { FoodFields } from '@/pages/catalog/FoodFields'
import { ConfirmBack } from './ConfirmBack'
import { ROW_ACTION_CLASS } from './rowStyles'

const SELF = 'self'
const CATEGORY_ORDER: FoodCategory[] = ['protein', 'carb', 'other']

type NewFoodEditorProps = {
  food: NewFood
  catalogFoods: Food[]
  newFoods: NewFood[]
  onDone: (food: NewFood) => void
  onUseOther: (targetId: string) => void
  onUndoOther: () => void
  onCancel: () => void
}

type Option = {
  id: string
  name: string
  category: FoodCategory
  isNew: boolean
  kcal: number | string
  protein: number | string
  carbs: number | string
  fat: number | string
}

const labelOf = (option: Option) => (option.isNew ? `${option.name} (nuevo)` : option.name)

// Sub-vista de la revisión: estado, no ruta, para no perder el borrador al editar.
export function NewFoodEditor({ food, catalogFoods, newFoods, onDone, onUseOther, onUndoOther, onCancel }: NewFoodEditorProps) {
  const errorId = useId()
  const [draft, setDraft] = useState(food)
  // Si ya cambia por otro (cadena A→B→C), se abre en el destino final, que siempre está entre las opciones.
  const [choice, setChoice] = useState<string>(finalReplacementId(newFoods, food) ?? SELF)
  const [error, setError] = useState<FailureDetail | null>(null)
  // Lo que se abrió, para saber si hay cambios sin aplicar al volver.
  const [opened] = useState(() => JSON.stringify([food, finalReplacementId(newFoods, food) ?? SELF]))
  const dirty = JSON.stringify([draft, choice]) !== opened

  // Los alimentos con los que se puede sustituir: los del catálogo y los nuevos que no se hayan cambiado por otro.
  const options = useMemo<Option[]>(
    () =>
      [
        ...catalogFoods.map((other) => ({ ...other, isNew: false })),
        ...newFoods.filter((other) => other.replacement === null).map((other) => ({ ...other, isNew: true })),
      ]
        .filter((other) => other.id !== food.id)
        .map((other) => ({
          id: other.id,
          name: other.name,
          category: other.category,
          isNew: other.isNew,
          kcal: other.kcal,
          protein: other.protein,
          carbs: other.carbs,
          fat: other.fat,
        })),
    [catalogFoods, newFoods, food.id],
  )
  const similar = useMemo(() => similarFoods(food.name, options), [food.name, options])
  const createLabel = `No, crear «${food.name}»`
  const choiceOptions = useMemo<SearchOption<string>[]>(
    () => [
      { value: SELF, label: createLabel, pinned: true, icon: 'plus' },
      ...CATEGORY_ORDER.flatMap((category) =>
        options
          .filter((other) => other.category === category)
          .map((other) => ({ value: other.id, label: labelOf(other), group: CATEGORY_LABEL[category] })),
      ),
    ],
    [createLabel, options],
  )

  const chosen = options.find((option) => option.id === choice)
  const usingOther = choice !== SELF && chosen !== undefined
  const hint = defaultedFieldsHint(food)
  const patch = (change: Partial<FoodDraft>) => setDraft((current) => ({ ...current, ...change }))
  const invalid = (field: FoodField) => (error?.field === field ? errorId : undefined)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (usingOther) {
      onUseOther(choice)
      return
    }
    // Dejar de usar otro alimento solo se deshace al confirmar, no al cambiar el desplegable.
    if (food.replacement) onUndoOther()
    const result = validateFoodDraft(draft)
    if (result.error) {
      // Los datos pueden completarse después: se vuelve a la revisión, donde el alimento ya cuenta como pendiente.
      if (food.replacement) {
        onCancel()
        return
      }
      setError(result.error)
      focusInvalid(event.currentTarget)
      return
    }
    // Las unidades añadidas aquí no tienen id: su key lo hace, porque los platos y la dieta las referencian por ella.
    onDone({ ...draft, units: draft.units.map((unit) => ({ ...unit, id: unit.id ?? unit.key })) })
  }

  return (
    <>
      <ConfirmBack dirty={dirty} onBack={onCancel} label="Volver a la revisión" detail="Los cambios de este alimento que no hayas aplicado con «Listo» se pierden." />
      <PageHeader title={food.origin === 'missing' ? 'Alimento de la dieta' : 'Alimento nuevo'} subtitle={usingOther ? food.name : undefined} />
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          {similar.length > 0 && <p className="text-label text-muted-foreground">Parecidos</p>}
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
          <SearchSelect
            label="Usar uno que ya tengo"
            value={usingOther ? choice : SELF}
            placeholder={createLabel}
            options={choiceOptions}
            onChange={setChoice}
          />
        </div>
        {usingOther && chosen && (
          <Card>
            <p className="text-section">{labelOf(chosen)}</p>
            <p className="text-label text-muted-foreground tabular-nums">{macrosLine(chosen)}</p>
          </Card>
        )}
        {!usingOther && hint && <p className="text-label text-muted-foreground">{hint}</p>}
        {!usingOther && <FoodFields draft={draft} onChange={patch} invalid={invalid} nameSearch={{ foods: options }} />}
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
