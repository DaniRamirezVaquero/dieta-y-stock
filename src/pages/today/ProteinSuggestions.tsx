import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDecimal } from '@/lib/decimal'
import { mealWithArticle } from '@/lib/dietLabels'
import type { ProteinSuggestion, SuggestionResult } from '@/lib/proteinSuggestions'
import { pluralizeUnit } from '@/lib/text'
import type { AdditionApi } from './useAdditions'
import type { DayPerson } from './useDayPortions'

// «+ 1 huevo en el desayuno», «+ 40 g de pavo en la merienda».
export function suggestionText({ meal, foodName, grams, units, unitName }: ProteinSuggestion): string {
  const food = foodName.toLowerCase()
  const amount =
    units === null || unitName === null
      ? `${formatDecimal(grams, 0)} g de ${food}`
      : unitName.toLowerCase() === food
        ? pluralizeUnit(units, unitName)
        : `${pluralizeUnit(units, unitName)} de ${food}`
  return `+ ${amount} en ${mealWithArticle(meal)}`
}

type Props = {
  result: SuggestionResult
  person: DayPerson
  date: string
  additions: AdditionApi
}

// Lo que se puede añadir a las comidas fijas con lo que hay en casa; un toque lo apunta (fase 36 C). Fuera de cualquier
// botón de tarjeta: un botón no puede contener botones.
export function ProteinSuggestions({ result, person, date, additions }: Props) {
  if (result.kind === 'no_meal') return null
  if (result.kind === 'no_food') {
    return <p className="text-body text-muted-foreground">No hay en casa nada rico en proteína para añadir.</p>
  }
  if (result.suggestions.length === 0) return null
  return (
    <ul className="flex flex-col gap-2">
      {result.suggestions.map((suggestion) => (
        <li key={suggestion.foodId} className="flex">
          <Button
            type="button"
            variant="outline"
            disabled={additions.busy}
            className="h-auto min-h-11 w-full justify-start py-2 text-left whitespace-normal"
            onClick={() =>
              additions.add(
                { name: person.member.displayName, meal: suggestion.meal },
                { date, meal: suggestion.meal, userId: person.member.userId, foodId: suggestion.foodId, grams: suggestion.grams, kind: 'protein' },
                suggestion.foodName,
              )
            }
          >
            <Plus strokeWidth={1.9} aria-hidden />
            <span className="min-w-0 break-words">
              {suggestionText(suggestion).replace(/^\+ /, '')}{' '}
              <span className="whitespace-nowrap tabular-nums text-muted-foreground">(+{formatDecimal(suggestion.proteinG, 0)} g de proteína)</span>
            </span>
          </Button>
        </li>
      ))}
    </ul>
  )
}
