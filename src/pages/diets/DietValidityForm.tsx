import { useState, type FormEvent } from 'react'
import { Field } from '@/components/Field'
import { NativeSelect } from '@/components/NativeSelect'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { formatDay } from '@/lib/dates'
import { MEAL_LABEL, MEAL_ORDER } from '@/lib/dietLabels'
import type { DietSummary } from '@/lib/diets'
import { countChoicesInRange, daysWithoutDiet, movedRange, startDateError, updateDietValidity } from '@/lib/dietValidity'

const MEAL_OPTIONS = MEAL_ORDER.map((meal) => ({ value: meal, label: MEAL_LABEL[meal] }))

type Props = {
  diet: DietSummary
  householdId: string
  // Resto de dietas de la casa (y esta), para validar la fecha.
  diets: DietSummary[]
  onSaved: () => void
  onCancel: () => void
}

export function DietValidityForm({ diet, householdId, diets, onSaved, onCancel }: Props) {
  const [name, setName] = useState(diet.name)
  const [startsOn, setStartsOn] = useState(diet.startsOn)
  const [firstMeal, setFirstMeal] = useState(diet.firstMeal)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])

  const dateError = startDateError(startsOn, diet.id, diets)
  const nameError = name.trim() ? null : 'Escribe un nombre.'
  const changed = name.trim() !== diet.name || startsOn !== diet.startsOn || firstMeal !== diet.firstMeal

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (dateError || nameError || busy) return
    setBusy(true)
    setError(null)
    // Con avisos pendientes, este segundo pulso es la confirmación.
    if (warnings.length === 0) {
      const found: string[] = []
      const gap = daysWithoutDiet(diet, startsOn, diets)
      if (gap) found.push(`Del ${formatDay(gap.from)} al ${formatDay(gap.to)} no habrá ninguna dieta.`)
      const range = movedRange(diet.startsOn, startsOn)
      if (range) {
        const { data } = await countChoicesInRange(householdId, range)
        if (data) found.push(`Hay ${data === 1 ? '1 comida ya elegida' : `${data} comidas ya elegidas`} entre el ${formatDay(range.from)} y el ${formatDay(range.to)} que cambiarán de dieta y puede que dejen de verse.`)
      }
      if (found.length > 0) {
        setWarnings(found)
        setBusy(false)
        return
      }
    }
    const result = await updateDietValidity(diet.id, { name, startsOn, firstMeal })
    setBusy(false)
    if (result.error) setError(result.error.message)
    else onSaved()
  }

  const day = startsOn ? formatDay(startsOn) : null
  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <Card>
        <CardTitle>Vigencia</CardTitle>
        <Field label="Nombre" maxLength={80} autoComplete="off" value={name} onChange={(event) => { setName(event.target.value); setWarnings([]) }} />
        {nameError && <p className="text-label text-destructive">{nameError}</p>}
        <Field
          label="Empieza el"
          type="date"
          value={startsOn}
          onChange={(event) => { setStartsOn(event.target.value); setWarnings([]) }}
        />
        {dateError && <p role="alert" className="text-label text-destructive">{dateError}</p>}
        <NativeSelect
          label="Primera comida"
          value={firstMeal}
          options={MEAL_OPTIONS}
          onChange={(value) => { setFirstMeal(value); setWarnings([]) }}
        />
        {day && !dateError && (
          <p className="text-label text-muted-foreground">
            Empieza el {day} en {MEAL_LABEL[firstMeal].toLowerCase()}; lo anterior sigue con la dieta anterior.
          </p>
        )}
        {warnings.length > 0 && (
          <div role="alert" className="flex flex-col gap-1 rounded-card bg-warning-soft p-3 text-body text-warning-foreground">
            {warnings.map((warning) => <p key={warning}>{warning}</p>)}
            <p>Pulsa «Guardar de todos modos» para confirmar.</p>
          </div>
        )}
        {error && <p role="alert" className="text-body text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={busy || !changed || Boolean(dateError || nameError)}>
            {warnings.length > 0 ? 'Guardar de todos modos' : 'Guardar'}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
        </div>
      </Card>
    </form>
  )
}
