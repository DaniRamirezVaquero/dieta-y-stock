import { Trash2 } from 'lucide-react'
import { Field } from '@/components/Field'
import { NativeSelect } from '@/components/NativeSelect'
import { FoodSearchSelect } from '@/components/FoodSearchSelect'
import { Button } from '@/components/ui/button'
import type { Food } from '@/lib/foods'
import type { SearchOption } from '@/lib/optionSearch'
import type { FoodPrefill } from '@/lib/productDraft'
import type { OwnItemDraft, OwnTarget } from '@/lib/ownOption'

type OwnItemRowProps = {
  item: OwnItemDraft
  // Puesto en la lista (desde 1), para nombrar la fila.
  number: number
  // Los alimentos que se pueden elegir y, con ellos, los platos (valor «dish:<id>»).
  foods: readonly Food[]
  dishes: ReadonlyArray<SearchOption<string>>
  food: Food | undefined
  error: string | null
  onChange: (item: OwnItemDraft) => void
  onRemove: () => void
  onCreateFood: (prefill: FoodPrefill) => void
}

// Un plato o un alimento de la opción; los alimentos llevan cantidad (o ninguna) y unidad.
export function OwnItemRow({ item, number, foods, dishes, food, error, onChange, onRemove, onCreateFood }: OwnItemRowProps) {
  const chosen = food?.name ?? dishes.find((dish) => dish.value === item.target)?.label
  const errorId = `own-error-${item.key}`
  const units = food
    ? [{ value: '', label: 'g' }, ...food.units.map((unit) => ({ value: unit.id, label: unit.name }))]
    : []

  return (
    <li data-own-item={item.key} className="flex flex-col gap-2 rounded-inner bg-secondary p-2.5">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <FoodSearchSelect
            label={`Plato o alimento ${number}`}
            foods={foods}
            groupBy={() => 'Alimentos'}
            extraOptions={dishes}
            // Dentro del selector un alimento va solo con su id; la fila lo guarda como «food:<id>».
            value={food ? food.id : item.target}
            placeholder="Elige qué lleva"
            errorId={error && !food ? errorId : undefined}
            onChange={(value) => {
              const target: OwnTarget = dishes.some((dish) => dish.value === value) ? (value as OwnTarget) : `food:${value}`
              onChange({ ...item, target, amount: '', unitId: '' })
            }}
            onCreate={onCreateFood}
          />
        </div>
        <Button type="button" size="icon" variant="outline" aria-label={chosen ? `Quitar ${chosen} (fila ${number})` : `Quitar plato o alimento ${number}`} onClick={onRemove}>
          <Trash2 strokeWidth={1.9} aria-hidden />
        </Button>
      </div>
      {food && (
        <div className="grid grid-cols-2 items-start gap-2">
          <Field
            label="Cantidad"
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            placeholder="Sin cantidad"
            value={item.amount}
            errorId={error ? errorId : undefined}
            onChange={(event) => onChange({ ...item, amount: event.target.value })}
          />
          <NativeSelect
            label="Unidad"
            options={units}
            value={item.unitId}
            onChange={(unitId) => onChange({ ...item, unitId })}
          />
        </div>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </li>
  )
}
