import { AmountWithUnit } from '@/components/AmountWithUnit'
import type { FoodDraft } from '@/lib/foods'
import { chosenUnit, draftUnits, type NewFoodAmount } from './newFoodAmount'

type Props = {
  draft: FoodDraft
  amount: NewFoodAmount
  onChange: (amount: NewFoodAmount) => void
  error: string | null
}

const ERROR_ID = 'new-food-amount-error'

export function NewFoodAmountField({ draft, amount, onChange, error }: Props) {
  const units = draftUnits(draft)
  const unit = chosenUnit(units, amount.unit)
  return (
    <div className="flex flex-col gap-1.5">
      <AmountWithUnit
        label="Cantidad para la compra"
        value={amount.text}
        unit={unit}
        units={units}
        errorId={error ? ERROR_ID : undefined}
        onUnitChange={(key) => onChange({ ...amount, unit: units.find((candidate) => candidate.key === key)?.label ?? '' })}
        onChange={(text) => onChange({ ...amount, text })}
      />
      {error && (
        <p id={ERROR_ID} role="alert" className="text-label text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
