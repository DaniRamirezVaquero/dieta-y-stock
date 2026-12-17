import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import type { IngredientRole } from '@/lib/catalogLabels'
import {
  newIngredientDraft,
  rebalanceShares,
  splitSharesEvenly,
  type DishDraft,
  type DishField,
  type IngredientDraft,
} from '@/lib/dishes'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import type { Food } from '@/lib/foods'
import type { FoodPrefill } from '@/lib/productDraft'
import { IngredientEditor } from './IngredientEditor'
import { StepsEditor } from './StepsEditor'

type DishFieldsProps = {
  draft: DishDraft
  foods: Food[]
  onChange: (change: Partial<DishDraft>) => void
  // id del mensaje de error si ese campo es el que falla.
  invalid: (field: DishField) => string | undefined
  // Crear un alimento nuevo (con ese nombre inicial) para el ingrediente con esa key, sin salir del plato.
  onCreateFood: (ingredientKey: string, prefill: FoodPrefill) => void
}

const SHARE_GROUPS: Array<{ role: IngredientRole; title: string }> = [
  { role: 'main_protein', title: 'Proteínas principales' },
  { role: 'main_carb', title: 'Hidratos principales' },
]

export function DishFields({ draft, foods, onChange, invalid, onCreateFood }: DishFieldsProps) {
  // Al cambiar el papel o quitar una principal, los % que dejan de sumar 100 se reparten de nuevo.
  const updateIngredient = (updated: IngredientDraft) => {
    const previous = draft.ingredients.find((item) => item.key === updated.key)
    const next = draft.ingredients.map((item) => (item.key === updated.key ? updated : item))
    onChange({ ingredients: previous?.role === updated.role ? next : rebalanceShares(next) })
  }
  const sameRoleCount = (role: IngredientRole) => draft.ingredients.filter((item) => item.role === role).length

  return (
    <>
      <Field
        label="Nombre"
        maxLength={80}
        autoComplete="off"
        errorId={invalid('name')}
        value={draft.name}
        onChange={(event) => onChange({ name: event.target.value })}
      />
      <CheckboxRow
        label="Apto para tanda"
        checked={draft.batchFriendly}
        onChange={(batchFriendly) => onChange({ batchFriendly })}
      />
      <Field
        label="Días en nevera"
        hint="Lo que aguanta cocinado."
        inputMode="numeric"
        autoComplete="off"
        className="tabular-nums"
        errorId={invalid('fridgeDays')}
        value={draft.fridgeDays}
        onChange={(event) => onChange({ fridgeDays: event.target.value })}
      />
      <div className="flex flex-col gap-2">
        <h2 className="text-section">Ingredientes</h2>
        {draft.ingredients.map((ingredient) => (
          <IngredientEditor
            key={ingredient.key}
            ingredient={ingredient}
            foods={foods}
            sameRoleCount={sameRoleCount(ingredient.role)}
            onChange={updateIngredient}
            onCreateFood={(prefill) => onCreateFood(ingredient.key, prefill)}
            onRemove={() =>
              onChange({ ingredients: rebalanceShares(draft.ingredients.filter((item) => item.key !== ingredient.key)) })
            }
          />
        ))}
        {SHARE_GROUPS.filter((group) => sameRoleCount(group.role) > 1).map((group) => {
          const total = draft.ingredients
            .filter((item) => item.role === group.role)
            .reduce((sum, item) => sum + (parseDecimal(item.share) ?? 0), 0)
          return (
            <div key={group.role} role="group" aria-label={group.title} className="flex flex-col gap-2 rounded-inner bg-secondary p-2.5">
              <p className="text-label tabular-nums">
                {group.title}: suman {formatNumber(total)} %{Math.abs(total - 100) > 0.5 && ' · tienen que sumar 100'}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => onChange({ ingredients: splitSharesEvenly(draft.ingredients, group.role) })}
              >
                Repartir a partes iguales
              </Button>
            </div>
          )
        })}
        <Button
          type="button"
          variant="outline"
          onClick={() => onChange({ ingredients: [...draft.ingredients, newIngredientDraft()] })}
        >
          Añadir ingrediente
        </Button>
      </div>
      <StepsEditor steps={draft.steps} onChange={(steps) => onChange({ steps })} errorId={invalid('steps')} />
    </>
  )
}
