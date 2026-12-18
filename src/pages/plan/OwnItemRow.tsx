import { Carrot, CookingPot, Trash2 } from 'lucide-react'
import { Field } from '@/components/Field'
import { NativeSelect } from '@/components/NativeSelect'
import { FoodSearchSelect } from '@/components/FoodSearchSelect'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { Food } from '@/lib/foods'
import type { SearchOption } from '@/lib/optionSearch'
import type { FoodPrefill } from '@/lib/productDraft'
import type { OwnItemDraft, OwnTarget } from '@/lib/ownOption'

type OwnItemRowProps = {
  item: OwnItemDraft
  // Puesto en la lista (desde 1), para nombrar la fila.
  number: number
  // Los alimentos que se pueden elegir y los platos (valor «dish:<id>»).
  foods: readonly Food[]
  dishes: ReadonlyArray<SearchOption<string>>
  food: Food | undefined
  // Plato creado hace un momento desde esta opción.
  isNew?: boolean
  error: string | null
  onChange: (item: OwnItemDraft) => void
  onRemove: () => void
  onCreateFood: (prefill: FoodPrefill) => void
}

// Un plato o un alimento de la opción. Vacía, es el selector de lo que se pidió con su botón (plato de la biblioteca o
// alimento suelto); elegida, dice qué es. Los alimentos llevan cantidad (o ninguna) y unidad.
export function OwnItemRow({ item, number, foods, dishes, food, isNew, error, onChange, onRemove, onCreateFood }: OwnItemRowProps) {
  const dish = dishes.find((candidate) => candidate.value === item.target)
  const chosen = food?.name ?? dish?.label
  const errorId = `own-error-${item.key}`
  const units = food
    ? [{ value: '', label: 'g' }, ...food.units.map((unit) => ({ value: unit.id, label: unit.name }))]
    : []
  const isDish = item.target.startsWith('dish:') || (item.target === '' && item.kind === 'dish')
  const remove = (
    <Button
      type="button"
      size="icon"
      variant="outline"
      className="shrink-0"
      aria-label={chosen ? `Quitar ${chosen} (fila ${number})` : `Quitar plato o alimento ${number}`}
      onClick={onRemove}
    >
      <Trash2 strokeWidth={1.9} aria-hidden />
    </Button>
  )

  if (!chosen) {
    return (
      <li data-own-item={item.key} className="flex flex-col gap-2 rounded-inner bg-secondary p-2.5">
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <FoodSearchSelect
              label={isDish ? `Plato ${number}` : `Alimento ${number}`}
              foods={isDish ? [] : foods}
              groupBy={() => 'Alimentos'}
              extraOptions={isDish ? dishes : []}
              value={item.target}
              placeholder={isDish ? 'Elige un plato' : 'Elige un alimento'}
              errorId={error ? errorId : undefined}
              mercadona={!isDish}
              onChange={(value) => {
                const target: OwnTarget = isDish ? (value as OwnTarget) : `food:${value}`
                onChange({ ...item, target, amount: '', unitId: '' })
              }}
              onCreate={isDish ? undefined : onCreateFood}
            />
          </div>
          {remove}
        </div>
        {error && (
          <p id={errorId} role="alert" className="text-body text-destructive">
            {error}
          </p>
        )}
      </li>
    )
  }

  const Icon = food ? Carrot : CookingPot
  return (
    <li
      data-own-item={item.key}
      tabIndex={-1}
      className="flex flex-col gap-2 rounded-inner bg-secondary p-2.5 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
    >
      <div className="flex items-start gap-2">
        <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 text-body font-[650] break-words">{chosen}</span>
            {isNew && <Badge>Nuevo</Badge>}
          </span>
          <span className="text-label font-normal text-muted-foreground">
            {food
              ? item.amount.trim() === ''
                ? 'Alimento suelto · sin cantidad, no cuenta en las kcal'
                : 'Alimento suelto'
              : 'Plato · se ajusta a cada persona'}
          </span>
        </div>
        {remove}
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
