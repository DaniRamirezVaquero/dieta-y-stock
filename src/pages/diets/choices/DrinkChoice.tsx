import { useMemo, useState } from 'react'
import { AmountWithUnit } from '@/components/AmountWithUnit'
import { SearchSelect } from '@/components/SearchSelect'
import { Card } from '@/components/ui/card'
import { convertText, foodAmountUnits, GRAMS_UNIT, toGrams, type AmountUnit } from '@/lib/amountUnits'
import { CATEGORY_LABEL, CATEGORY_ORDER } from '@/lib/catalogLabels'
import { MILK_KEY, type DraftError, type DrinkDraft } from '@/lib/dietChoices'
import type { Food } from '@/lib/foods'
import { parseAmount } from '@/lib/fractions'
import { formatNumber } from '@/lib/nutrition'
import type { SearchOption } from '@/lib/optionSearch'

const NONE = 'none'
const ERROR_ID = 'choices-error-milk'

type DrinkChoiceProps = {
  foods: Food[]
  drink: DrinkDraft
  // La leche y el café aún no están guardados: los propone la app.
  proposed: boolean
  error: DraftError | null
  onChange: (drink: DrinkDraft) => void
}

// Lo escrito en una unidad, en gramos para el borrador; a medias o mal escrito queda vacío y lo avisa al guardar.
function draftGrams(text: string, unit: AmountUnit): string {
  const amount = parseAmount(text)
  return amount === null ? '' : formatNumber(toGrams(amount, unit), 2)
}

export function DrinkChoice({ foods, drink, proposed, error, onChange }: DrinkChoiceProps) {
  const units = foodAmountUnits(foods.find((food) => food.id === drink.milkFoodId))
  const [picked, setPicked] = useState({ unitKey: GRAMS_UNIT.key, text: '' })
  const unit = units.find((candidate) => candidate.key === picked.unitKey) ?? GRAMS_UNIT
  const inGrams = unit.key === GRAMS_UNIT.key
  // Lo escrito se respeta mientras valga lo mismo que el borrador (que siempre va en gramos).
  const shown = inGrams
    ? drink.milkGrams
    : draftGrams(picked.text, unit) === drink.milkGrams
      ? picked.text
      : convertText(drink.milkGrams, GRAMS_UNIT, unit)

  function changeUnit(key: string) {
    const next = units.find((candidate) => candidate.key === key)
    if (next) setPicked({ unitKey: key, text: convertText(drink.milkGrams, GRAMS_UNIT, next) })
  }

  function changeAmount(text: string) {
    setPicked({ unitKey: unit.key, text })
    onChange({ ...drink, milkGrams: inGrams ? text : draftGrams(text, unit) })
  }

  const foodOptions = useMemo<SearchOption<string>[]>(
    () =>
      CATEGORY_ORDER.flatMap((category) =>
        foods
          .filter((food) => food.category === category)
          .map((food) => ({ value: food.id, label: food.name, group: CATEGORY_LABEL[category] })),
      ),
    [foods],
  )
  const withNone = (label: string): SearchOption<string>[] => [{ value: NONE, label, pinned: true }, ...foodOptions]
  const toId = (value: string) => (value === NONE ? null : value)
  const message = error?.key === MILK_KEY ? error.message : null

  return (
    <section className="flex flex-col gap-2">
      <h2 className="mt-[18px] text-section">Café con leche del desayuno</h2>
      <Card>
        <SearchSelect
          label="Leche"
          options={withNone('Sin leche')}
          value={drink.milkFoodId ?? NONE}
          onChange={(value) => onChange({ ...drink, milkFoodId: toId(value) })}
          placeholder="Elige la leche"
        />
        {drink.milkFoodId && (
          <div data-choice-key={MILK_KEY} className="flex flex-col gap-1.5">
            <AmountWithUnit
              label="Por persona"
              value={shown}
              unit={unit}
              units={units}
              onUnitChange={changeUnit}
              onChange={changeAmount}
              errorId={message ? ERROR_ID : undefined}
            />
            {message && (
              <p id={ERROR_ID} role="alert" className="text-body text-destructive">
                {message}
              </p>
            )}
          </div>
        )}
        <SearchSelect
          label="Café"
          options={withNone('Sin café')}
          value={drink.coffeeFoodId ?? NONE}
          onChange={(value) => onChange({ ...drink, coffeeFoodId: toId(value) })}
          placeholder="Elige el café"
        />
        <p className="text-label font-normal text-muted-foreground">
          Cada desayuno lleva un café con esta leche por persona. Cuenta en las kcal y en la compra.
        </p>
        {proposed && <p className="text-label">Es una propuesta: se guarda con «Guardar opciones».</p>}
      </Card>
    </section>
  )
}
