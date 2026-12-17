import { useState } from 'react'
import { Field } from '@/components/Field'
import { Card } from '@/components/ui/card'
import type { Catalog, ImportDraft, NewUnit } from '@/lib/dietImport'
import { isValidUnitGrams, usedCatalogUnits } from '@/lib/dietProblems'
import { formatNumber, parseDecimal } from '@/lib/nutrition'
import { sentenceCase } from '@/lib/text'

export const NEW_UNITS_SECTION_ID = 'diet-new-units'

type NewUnitsReviewProps = {
  draft: ImportDraft
  catalog: Catalog
  onChange: (draft: ImportDraft) => void
  // id del error de guardado cuando señala estas unidades.
  errorId?: string
}

type UnitRowProps = { unit: NewUnit; foodName: string; errorId?: string; onGrams: (grams: number) => void }

function UnitRow({ unit, foodName, errorId, onGrams }: UnitRowProps) {
  const invalid = !isValidUnitGrams(unit.grams)
  // El texto es del campo (admite «35,» a medias); el borrador guarda el número, y 0 si no se entiende.
  const [text, setText] = useState(() => (unit.grams > 0 ? formatNumber(unit.grams) : ''))
  return (
    <Field
      label={`${sentenceCase(unit.name)} de ${foodName} (g)`}
      inputMode="decimal"
      autoComplete="off"
      errorId={invalid ? errorId : undefined}
      aria-invalid={invalid || undefined}
      value={text}
      onChange={(event) => {
        setText(event.target.value)
        onGrams(parseDecimal(event.target.value) ?? 0)
      }}
    />
  )
}

// Unidades que se van a añadir a alimentos que ya tienes. Suelen ser estimaciones de la IA: se ven y se corrigen.
export function NewUnitsReview({ draft, catalog, onChange, errorId }: NewUnitsReviewProps) {
  const units = usedCatalogUnits(draft, catalog)
  if (units.length === 0) return null
  const setGrams = (id: string, grams: number) =>
    onChange({ ...draft, newUnits: draft.newUnits.map((unit) => (unit.id === id ? { ...unit, grams } : unit)) })

  return (
    <section id={NEW_UNITS_SECTION_ID} tabIndex={-1} className="flex flex-col gap-2 outline-none">
      <h2 className="text-section">Unidades nuevas ({units.length})</h2>
      <Card className="gap-3 p-3.5">
        <p className="text-label text-muted-foreground">Se añaden a tus alimentos. Comprueba cuánto pesa cada una.</p>
        {units.map((unit) => (
          <UnitRow
            key={unit.id}
            unit={unit}
            errorId={errorId}
            foodName={catalog.foods.find((food) => food.id === unit.foodId)?.name ?? ''}
            onGrams={(grams) => setGrams(unit.id, grams)}
          />
        ))}
      </Card>
    </section>
  )
}
