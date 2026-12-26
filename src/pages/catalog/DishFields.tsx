import { useState } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { FloatingNotice } from '@/components/FloatingNotice'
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
  // El último ingrediente quitado con alimento elegido: «Deshacer» lo devuelve a su sitio.
  const [removed, setRemoved] = useState<{ item: IngredientDraft; index: number; before: IngredientDraft[]; after: IngredientDraft[] } | null>(null)
  const removeIngredient = (ingredient: IngredientDraft) => {
    const after = rebalanceShares(draft.ingredients.filter((item) => item.key !== ingredient.key))
    if (ingredient.foodId) setRemoved({ item: ingredient, index: draft.ingredients.indexOf(ingredient), before: draft.ingredients, after })
    onChange({ ingredients: after })
  }
  const restoreIngredient = () => {
    if (!removed) return
    // Sin más cambios desde entonces, todo vuelve como estaba (reparto incluido); si los hubo, se conserva lo nuevo.
    const untouched = draft.ingredients === removed.after
    onChange({ ingredients: untouched ? removed.before : rebalanceShares(draft.ingredients.toSpliced(removed.index, 0, removed.item)) })
    setRemoved(null)
  }
  // El ingrediente al que se refiere el error: el que no tiene alimento o el que lo repite.
  const failing = (ingredient: IngredientDraft, index: number) =>
    !ingredient.foodId || draft.ingredients.findIndex((item) => item.foodId === ingredient.foodId) !== index
      ? invalid('ingredients')
      : undefined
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
      <CheckboxRow
        label="Proporción fija"
        checked={draft.fixedProportion ?? false}
        onChange={(fixedProportion) => onChange({ fixedProportion })}
      />
      {draft.fixedProportion && (
        <div className="flex flex-col gap-2 rounded-inner bg-secondary p-2.5">
          <p className="text-label">
            La receta es una unidad: se come entera o más pequeña, nunca un ingrediente suelto. Lleva una sola principal;
            los periféricos por ración son para los gramos de la receta.
          </p>
          <Field
            label="Gramos de la principal en la receta"
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            errorId={invalid('proportion')}
            value={draft.referenceG ?? ''}
            onChange={(event) => onChange({ referenceG: event.target.value })}
          />
          <Field
            label="Ración total mínima (g)"
            hint="Principal y periféricos juntos. Vacío = sin mínimo."
            errorId={invalid('proportion')}
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            value={draft.totalMinG ?? ''}
            onChange={(event) => onChange({ totalMinG: event.target.value })}
          />
          <Field
            label="Ración total máxima (g)"
            hint="Vacío = sin máximo."
            errorId={invalid('proportion')}
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            value={draft.totalMaxG ?? ''}
            onChange={(event) => onChange({ totalMaxG: event.target.value })}
          />
        </div>
      )}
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
        {draft.ingredients.map((ingredient, index) => (
          <IngredientEditor
            key={ingredient.key}
            ingredient={ingredient}
            foods={foods}
            sameRoleCount={sameRoleCount(ingredient.role)}
            onChange={updateIngredient}
            onCreateFood={(prefill) => onCreateFood(ingredient.key, prefill)}
            onRemove={() => removeIngredient(ingredient)}
            errorId={failing(ingredient, index)}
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
        {removed && (
          <FloatingNotice
            message={`${foods.find((food) => food.id === removed.item.foodId)?.name ?? 'Ingrediente'} quitado.`}
            onDismiss={() => setRemoved(null)}
            onUndo={restoreIngredient}
          />
        )}
      </div>
      <StepsEditor steps={draft.steps} onChange={(steps) => onChange({ steps })} errorId={invalid('steps')} />
    </>
  )
}
