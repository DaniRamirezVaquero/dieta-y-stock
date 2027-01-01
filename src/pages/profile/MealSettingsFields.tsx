import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { Segmented } from '@/components/Segmented'
import { SearchSelect } from '@/components/SearchSelect'
import { formatDecimal, parseDecimal } from '@/lib/decimal'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { SHAKE_NEEDED_G, SHAKE_PROTEIN_MAX_G, SHAKE_PROTEIN_MIN_G } from '@/lib/shakeDose'
import type { ShakeMeal } from '@/lib/profiles'
import { wheyOf, type MealSettings, type ProteinFood } from './mealSettings'

const PERCENT_TOTAL = 100

const SHAKE_MEAL_OPTIONS: ReadonlyArray<{ value: ShakeMeal; label: string }> = [
  { value: 'mid_morning', label: MEAL_LABEL.mid_morning },
  { value: 'snack', label: MEAL_LABEL.snack },
]

const SHAKE_MODE_OPTIONS: ReadonlyArray<{ value: 'add' | 'swap'; label: string }> = [
  { value: 'add', label: 'Además de la comida' },
  { value: 'swap', label: 'En vez de la comida' },
]

type MealSettingsFieldsProps = {
  value: MealSettings
  onChange: (change: Partial<MealSettings>) => void
  proteinFoods: ProteinFood[]
  // Los alimentos no han cargado: se avisa en vez de dejar la lista vacía sin explicación.
  foodsFailed?: boolean
  lunchError?: string | undefined
}

export function MealSettingsFields({ value, onChange, proteinFoods, foodsFailed = false, lunchError }: MealSettingsFieldsProps) {
  const lunchShare = parseDecimal(value.lunchShare)
  const dinnerShare = lunchShare === null ? null : PERCENT_TOTAL - lunchShare
  const preferred = proteinFoods.filter((food) => food.preferred)
  const others = proteinFoods.filter((food) => !food.preferred)
  const known = proteinFoods.some((food) => food.id === value.shakeFoodId)
  const foodOptions = [
    // La guardada siempre aparece, aunque los alimentos no hayan cargado.
    ...(value.shakeFoodId !== '' && !known ? [{ value: value.shakeFoodId, label: 'Proteína guardada', pinned: true }] : []),
    ...preferred.map((food) => ({ value: food.id, label: food.name })),
    ...others.map((food) => ({ value: food.id, label: food.name, group: 'Otras proteínas' })),
  ]

  function toggleShake(shakeEnabled: boolean) {
    onChange({ shakeEnabled, ...(shakeEnabled && value.shakeFoodId === '' ? { shakeFoodId: wheyOf(proteinFoods) } : {}) })
  }

  return (
    <div className="flex flex-col gap-3">
      <Field
        label="Almuerzo (%)"
        type="text"
        inputMode="decimal"
        className="tabular-nums"
        error={lunchError}
        hint={
          lunchShare === null || dinnerShare === null
            ? 'Cómo se reparten las calorías entre almuerzo y cena.'
            : `De lo que suman almuerzo y cena, el almuerzo se lleva el ${formatDecimal(lunchShare)} % y la cena el ${formatDecimal(dinnerShare)} %.`
        }
        value={value.lunchShare}
        onChange={(event) => onChange({ lunchShare: event.target.value })}
      />
      <CheckboxRow label="Usar el batido de whey" checked={value.shakeEnabled} onChange={toggleShake} />
      <p className="-mt-2 text-label font-normal text-muted-foreground">
        Si faltan {SHAKE_NEEDED_G} g de proteína o más, se añade 1 batido al día (de {SHAKE_PROTEIN_MIN_G} a{' '}
        {SHAKE_PROTEIN_MAX_G} g de proteína) y bajan los gramos de las comidas.
      </p>
      {value.shakeEnabled && (
        <>
          <Segmented
            label="Momento"
            showLabel
            inPanel
            options={SHAKE_MEAL_OPTIONS}
            value={value.shakeMeal}
            onChange={(shakeMeal) => onChange({ shakeMeal })}
          />
          <SearchSelect
            label="Proteína del batido"
            placeholder={proteinFoods.length === 0 ? 'Añade la whey en Alimentos' : 'Elige una proteína'}
            options={foodOptions}
            emptyText="Añade la whey en Alimentos."
            value={value.shakeFoodId}
            onChange={(shakeFoodId) => onChange({ shakeFoodId })}
          />
          {foodsFailed && (
            <p role="alert" className="text-label font-normal text-destructive">
              No se han podido cargar los alimentos. Vuelve a abrir el perfil para elegir otra proteína.
            </p>
          )}
          <Segmented
            label="Prefiero el batido"
            showLabel
            inPanel
            options={SHAKE_MODE_OPTIONS}
            value={value.shakeReplacesMeal ? 'swap' : 'add'}
            onChange={(mode) => onChange({ shakeReplacesMeal: mode === 'swap' })}
          />
          <p className="-mt-2 text-label font-normal text-muted-foreground">
            Es lo que te propondremos primero. Cada día puedes elegir lo otro desde la comida, en Hoy.
          </p>
        </>
      )}
    </div>
  )
}
