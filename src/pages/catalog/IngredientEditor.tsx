import { Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { NativeSelect } from '@/components/NativeSelect'
import { Segmented } from '@/components/Segmented'
import { FoodSearchSelect } from '@/components/FoodSearchSelect'
import { Button } from '@/components/ui/button'
import {
  BASIS_LABEL,
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  categoryForRole,
  ROLE_LABEL,
  options,
  type IngredientRole,
} from '@/lib/catalogLabels'
import { cn } from '@/lib/utils'
import { isMainRole, PREP_MAX_LENGTH, setRangeUnit, withFoodRangeUnit, type IngredientDraft } from '@/lib/dishes'
import type { Food } from '@/lib/foods'
import { formatNumber, gramsOf, parseDecimal } from '@/lib/nutrition'
import type { FoodPrefill } from '@/lib/productDraft'

const ROLE_OPTIONS = options(ROLE_LABEL)
const BASIS_OPTIONS = options(BASIS_LABEL)
const GRAMS_UNIT = ''
// Qué significa cada papel, en palabras de cocina: el término solo no se entiende sin el PRD.
const ROLE_HINT: Record<IngredientRole, string> = {
  main_protein: 'Su cantidad se calcula para cada persona.',
  main_carb: 'Su cantidad se calcula para cada persona.',
  peripheral: 'Acompañamiento: cantidad fija por ración o por tanda.',
  staple: 'Sal, aceite, especias… La cantidad es opcional.',
}

// Qué macro reparte cada principal cuando hay varias del mismo tipo.
const SHARE_LABEL: Partial<Record<IngredientRole, string>> = {
  main_protein: '% de la proteína',
  main_carb: '% del hidrato',
}

type IngredientEditorProps = {
  ingredient: IngredientDraft
  foods: Food[]
  // Cuántas principales del mismo papel hay en el plato: el % solo se pide con 2 o más.
  sameRoleCount: number
  onChange: (ingredient: IngredientDraft) => void
  onRemove: () => void
  // Este ingrediente es el que falla al guardar (sin alimento o repetido).
  errorId?: string
  // Abre la sub-vista para crear un alimento sin salir del plato.
  onCreateFood: (prefill: FoodPrefill) => void
}

export function IngredientEditor({ ingredient, foods, sameRoleCount, onChange, onRemove, onCreateFood, errorId }: IngredientEditorProps) {
  const food = foods.find((candidate) => candidate.id === ingredient.foodId)
  const hasQuantity = ingredient.role === 'peripheral' || ingredient.role === 'staple'
  const unit = food?.units.find((candidate) => candidate.id === ingredient.unitId)
  const amount = parseDecimal(ingredient.amount)
  const expected = isMainRole(ingredient.role) ? categoryForRole(ingredient.role) : undefined

  const foodsByCategory = useMemo(
    () => CATEGORY_ORDER.flatMap((category) => foods.filter((candidate) => candidate.category === category)),
    [foods],
  )

  const unitOptions = [
    { value: GRAMS_UNIT, label: 'g' },
    ...(food?.units ?? []).map((item) => ({ value: item.id, label: `${item.name} (${formatNumber(item.grams)} g)` })),
  ]

  const patch = (change: Partial<IngredientDraft>) => onChange({ ...ingredient, ...change })
  const chooseFood = (foodId: string) => {
    // Al cambiar de alimento el rango se pasa a gramos (con la unidad vieja) y coge la unidad de ración del nuevo
    // si los gramos caben exactos: así 2–3 huevos no se leen como 2–3 g de otro alimento.
    onChange(
      withFoodRangeUnit(
        { ...setRangeUnit(ingredient, null), foodId, unitId: GRAMS_UNIT },
        foods.find((candidate) => candidate.id === foodId),
      ),
    )
  }
  const rangeUnit = ingredient.rangeUnit
  const rangeUnitOptions = [
    { value: '', label: 'g' },
    ...(food?.units ?? [])
      .filter((item) => item.grams > 0)
      .map((item) => ({ value: item.id, label: `${item.name} (${formatNumber(item.grams)} g)` })),
  ]
  const rangeMin = parseDecimal(ingredient.minG)
  const rangeMax = parseDecimal(ingredient.maxG)
  const rangeGrams = (value: number | null) => (value === null || !rangeUnit ? null : formatNumber(value * rangeUnit.grams))
  const rangeApprox =
    rangeGrams(rangeMin) && rangeGrams(rangeMax)
      ? `≈ ${rangeGrams(rangeMin)}–${rangeGrams(rangeMax)} g`
      : rangeGrams(rangeMin ?? rangeMax)
        ? `≈ ${rangeGrams(rangeMin ?? rangeMax)} g`
        : null
  const foodName = food?.name ?? 'ingrediente'
  const categoryHint =
    expected && food && food.category !== expected
      ? `Este alimento no está marcado como ${expected === 'protein' ? 'proteína' : 'hidrato'}.`
      : undefined

  return (
    <div
      data-ingredient={ingredient.key}
      className={cn('flex flex-col gap-2 rounded-inner bg-secondary p-2.5', errorId && 'ring-2 ring-destructive')}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-section">
          {food?.name ?? 'Nuevo ingrediente'}
          <span className="text-label font-normal text-muted-foreground"> · {ROLE_LABEL[ingredient.role]}</span>
        </p>
        <Button type="button" size="icon" variant="outline" aria-label={`Quitar ${foodName}`} onClick={onRemove}>
          <Trash2 strokeWidth={1.9} aria-hidden />
        </Button>
      </div>
      <FoodSearchSelect
        label="Alimento"
        value={ingredient.foodId}
        placeholder="Elige un alimento"
        foods={foodsByCategory}
        groupBy={(candidate) => CATEGORY_LABEL[candidate.category]}
        onChange={chooseFood}
        onCreate={onCreateFood}
        hint={categoryHint}
        errorId={errorId}
      />
      <NativeSelect
        label="Papel"
        value={ingredient.role}
        options={ROLE_OPTIONS}
        onChange={(role) => onChange(withFoodRangeUnit({ ...ingredient, role }, food))}
        hint={ROLE_HINT[ingredient.role]}
      />
      {expected && sameRoleCount > 1 && (
        <Field
          label={SHARE_LABEL[ingredient.role] ?? '%'}
          hint="Lo que aporta este ingrediente del total del plato."
          inputMode="decimal"
          autoComplete="off"
          className="tabular-nums"
          value={ingredient.share}
          onChange={(event) => patch({ share: event.target.value })}
        />
      )}
      {expected && (
        <div className="flex flex-col gap-1.5">
          {food && rangeUnitOptions.length > 1 && (
            <NativeSelect
              label="Rango por ración, en"
              value={rangeUnit?.id ?? ''}
              options={rangeUnitOptions}
              onChange={(id) => {
                const picked = food.units.find((item) => item.id === id)
                patch(setRangeUnit(ingredient, picked ? { id: picked.id, name: picked.name, grams: picked.grams } : null))
              }}
            />
          )}
          <div className="grid grid-cols-2 items-start gap-2">
            <Field
              label={rangeUnit ? `mín. (${rangeUnit.name})` : 'mín. g'}
              aria-describedby={`${ingredient.key}-range-hint`}
              inputMode="decimal"
              autoComplete="off"
              className="tabular-nums"
              value={ingredient.minG}
              onChange={(event) => patch({ minG: event.target.value })}
            />
            <Field
              label={rangeUnit ? `máx. (${rangeUnit.name})` : 'máx. g'}
              aria-describedby={`${ingredient.key}-range-hint`}
              inputMode="decimal"
              autoComplete="off"
              className="tabular-nums"
              value={ingredient.maxG}
              onChange={(event) => patch({ maxG: event.target.value })}
            />
          </div>
          <p id={`${ingredient.key}-range-hint`} className="text-label font-normal text-muted-foreground">
            {rangeApprox ? <span className="tabular-nums">{rangeApprox} por ración.</span> : 'Por ración, en crudo.'}
          </p>
        </div>
      )}
      {hasQuantity && (
        <div className="grid grid-cols-2 items-end gap-2">
          <Field
            label="Cantidad"
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            value={ingredient.amount}
            onChange={(event) => patch({ amount: event.target.value })}
          />
          <NativeSelect
            label="Unidad"
            value={ingredient.unitId}
            options={unitOptions}
            onChange={(unitId) => patch({ unitId })}
          />
        </div>
      )}
      {hasQuantity && unit && amount !== null && (
        <p className="text-label text-muted-foreground tabular-nums">≈ {formatNumber(gramsOf(amount, unit.grams))} g</p>
      )}
      {ingredient.role === 'peripheral' && (
        <Segmented
          label="La cantidad es"
          showLabel
          inPanel
          options={BASIS_OPTIONS}
          value={ingredient.basis}
          onChange={(basis) => patch({ basis })}
        />
      )}
      <Field
        label="Corte o preparación (opcional)"
        hint="Por ejemplo, «en filetes». Sale junto a la comida en la compra y en el aviso de descongelar."
        autoComplete="off"
        maxLength={PREP_MAX_LENGTH}
        value={ingredient.prep}
        onChange={(event) => patch({ prep: event.target.value })}
      />
      {hasQuantity && (
        <CheckboxRow
          label="Cuenta en las kcal"
          checked={ingredient.countsKcal}
          onChange={(countsKcal) => patch({ countsKcal })}
        />
      )}
    </div>
  )
}
