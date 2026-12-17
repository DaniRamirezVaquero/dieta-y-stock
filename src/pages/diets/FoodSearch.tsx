import { useEffect, useMemo, useState } from 'react'
import { Field } from '@/components/Field'
import { MEAL_LABEL, WEEKDAY_SHORT } from '@/lib/dietLabels'
import type { Diet } from '@/lib/diets'
import { fetchDishes, type Dish } from '@/lib/dishes'
import { dietFoods, foodAppearances, matchFoods, type Appearance } from '@/lib/foodAppearances'
import { foodKey } from '@/lib/foodNames'
import { isString, usePersistedState } from '@/lib/usePersistedState'

const MAX_SUGGESTIONS = 6
const DISHES_ERROR = 'No hemos podido cargar los platos: solo se ven los alimentos que van sueltos.'

// «Semana 2 · Jue» (sin semana si la dieta es de una o vale para todas; «Todos los días» si no hay día).
function whenText(appearance: Appearance, withWeek: boolean): string {
  const week = withWeek && appearance.week !== null ? `Semana ${appearance.week}` : null
  const day = appearance.weekday === null ? 'Todos los días' : WEEKDAY_SHORT[appearance.weekday]
  return [week, day].filter(Boolean).join(' · ')
}

type FoodSearchProps = { diet: Diet; householdId: string }

// «¿Dónde sale?»: elegir un alimento de la dieta y ver en qué días, comidas y platos aparece.
export function FoodSearch({ diet, householdId }: FoodSearchProps) {
  const [query, setQuery] = usePersistedState(`diets:foodSearch:${diet.id}`, '', { parse: (raw) => (isString(raw) ? raw : undefined) })
  const [dishes, setDishes] = useState<Map<string, Dish>>(new Map())
  const [dishesFailed, setDishesFailed] = useState(false)

  useEffect(() => {
    let ignore = false
    fetchDishes(householdId).then(({ data, error }) => {
      if (ignore) return
      setDishesFailed(error !== null)
      if (data) setDishes(new Map(data.map((dish) => [dish.id, dish])))
    })
    return () => {
      ignore = true
    }
  }, [householdId])

  const foods = useMemo(() => dietFoods(diet, dishes), [diet, dishes])
  const matches = useMemo(() => matchFoods(foods, query), [foods, query])
  const exact = matches.find((food) => foodKey(food.name) === foodKey(query))
  const picked = exact ?? (matches.length === 1 ? matches[0] : undefined)
  const appearances = useMemo(() => (picked ? foodAppearances(diet, picked.id, dishes) : []), [diet, dishes, picked])
  const withWeek = diet.rotationWeeks > 1
  const typed = query.trim() !== ''

  return (
    <section aria-labelledby="food-search-title" className="mb-4 flex flex-col gap-2">
      <h2 id="food-search-title" className="text-section">
        ¿Dónde sale?
      </h2>
      <Field
        label="Buscar un alimento"
        hint="Mira en qué días y comidas aparece."
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {dishesFailed && (
        <p role="alert" className="text-body text-destructive">
          {DISHES_ERROR}
        </p>
      )}
      <div role="status" aria-live="polite" className="flex flex-col gap-1">
        {typed && matches.length === 0 && <p className="text-body text-muted-foreground">Ese alimento no sale en la dieta.</p>}
        {typed && !picked && matches.length > 1 && (
          <ul className="flex flex-wrap gap-2">
            {matches.slice(0, MAX_SUGGESTIONS).map((food) => (
              <li key={food.id}>
                <button
                  type="button"
                  className="min-h-11 rounded-control border border-border bg-card px-3 text-body"
                  onClick={() => setQuery(food.name)}
                >
                  {food.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        {picked && appearances.length === 0 && <p className="text-body text-muted-foreground">{picked.name} no sale en la dieta.</p>}
        {picked && appearances.length > 0 && (
          <>
            <p className="text-label font-[650]">{picked.name}</p>
            <ul className="flex flex-col gap-2 text-body">
              {appearances.map((appearance) => (
                <li
                  key={`${appearance.week}|${appearance.weekday}|${appearance.meal}|${appearance.optionName}|${appearance.dishName}`}
                  className={appearance.selected ? undefined : 'text-muted-foreground'}
                >
                  <span className="block text-label tabular-nums text-muted-foreground">{whenText(appearance, withWeek)}</span>
                  {MEAL_LABEL[appearance.meal]} · {appearance.dishName ?? appearance.optionName}
                  {!appearance.selected && ' (descartada)'}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  )
}
