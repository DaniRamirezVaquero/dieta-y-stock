import { Package, PencilLine, X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { FoodSearchSelect } from '@/components/FoodSearchSelect'
import { PersonDot } from '@/components/PersonDot'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDecimal } from '@/lib/decimal'
import type { ExtraSource } from '@/lib/extraMeals'
import { nearestMeal, fromAwaySize, toAwaySize } from './extraMealView'
import type { Food } from '@/lib/foods'
import type { FoodPrefill } from '@/lib/productDraft'
import { EatOutEstimate } from './EatOutEstimate'
import { AmountField } from './AmountField'
import type { ExtraForm } from './useExtraMealForm'
import type { DayPerson } from './useDayPortions'
import { useShownUnit } from './useShownUnit'

type Props = {
  form: ExtraForm
  person: DayPerson
  // Quien mira: «¿Qué comiste?» frente a «¿Qué comió Ana?».
  first: boolean
  onCreateFood: (prefill: FoodPrefill) => void
  // Los alimentos de casa que se pueden elegir (sin los productos de la casa).
  choices: readonly Food[]
  householdId: string
}

const ORIGIN_LINE = 'flex items-start gap-2 text-label font-normal text-muted-foreground'

// La cantidad de un alimento de la comida: el texto de la fila va siempre en gramos y, si el alimento tiene unidades
// caseras, el campo las ofrece (el hook va aquí porque no se puede llamar dentro del `map`).
function FoodAmount({ id, food, grams, label, invalid, onGrams }: {
  id: string
  food: Food | undefined
  grams: string
  label: string
  invalid: boolean
  onGrams: (grams: string) => void
}) {
  const shown = useShownUnit({ food, base: null, text: grams, onText: onGrams })
  return (
    <AmountField
      id={id}
      shown={shown}
      fixed={{ label: 'g', grams: 1 }}
      text={grams}
      onText={onGrams}
      label={label}
      foodName={food?.name}
      invalid={invalid}
      selectOnFocus
    />
  )
}

export function ExtraPersonCard({ form, person, first, onCreateFood, choices, householdId }: Props) {
  const { userId, displayName } = person.member
  const draft = form.state.people[userId]
  const mode: ExtraSource = form.effectiveMode(draft)
  const macros = form.macrosOf(userId)
  const target = form.targets.get(userId) ?? null
  const past = form.state.date < form.today
  const written = draft.estimate.source !== null
  const errors = form.errors.filter((error) => error.userId === userId)
  const messages = [...new Set(errors.map((error) => error.message))]
  const invalidFood = (foodId: string) => errors.some((error) => error.foodId === foodId)
  const focusFood = useRef<string | null>(null)
  const id = useId()
  const taken = new Set(draft.items.map((item) => item.foodId))
  const options = choices.filter((food) => !taken.has(food.id))
  const sizeValue = draft.size ?? (target ? 'normal' : null)

  // Al añadir un alimento, el foco va a su cantidad para escribirla.
  useEffect(() => {
    if (focusFood.current === null) return
    document.getElementById(`${id}-${focusFood.current}`)?.focus()
    focusFood.current = null
  }, [id, draft.items])

  const modeOptions = [
    { value: 'foods', label: 'Alimentos de casa' },
    { value: 'estimate', label: first ? 'Escribir qué comí' : 'Escribir qué comió' },
  ] as const

  return (
    <Card role="group" aria-label={displayName} className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <PersonDot name={displayName} person={person.person} />
        <span className="shrink-0 text-label font-normal tabular-nums text-muted-foreground">
          {mode === 'estimate' && written && macros ? (
            <>
              <b className="text-body font-bold text-foreground">{formatDecimal(macros.kcal, 0)}</b> kcal
            </>
          ) : macros || mode === 'foods' ? (
            `≈ ${formatDecimal(macros?.kcal ?? 0, 0)} kcal`
          ) : null}
        </span>
      </div>
      {!form.state.away && (
        <Segmented<ExtraSource>
          label={`Qué come ${displayName}`}
          inPanel
          options={modeOptions}
          value={mode}
          onChange={(next) => form.setMode(userId, next)}
        />
      )}
      {mode === 'foods' ? (
        <>
          <p className={ORIGIN_LINE}>
            <Package className="mt-0.5 size-4 shrink-0" strokeWidth={1.9} aria-hidden />
            {past ? 'Lo que añadas sale del stock ahora.' : 'Lo que añadas sale del stock al confirmar.'}
          </p>
          {draft.items.length > 0 && (
            <ul className="flex flex-col">
              {draft.items.map((item) => {
                const name = form.foods.get(item.foodId)?.name ?? 'Alimento'
                return (
                  <li key={item.foodId} className="flex min-h-[52px] items-center gap-2">
                    <span className="min-w-0 flex-1 text-body font-[650] break-words">{name}</span>
                    <FoodAmount
                      id={`${id}-${item.foodId}`}
                      food={form.foods.get(item.foodId)}
                      grams={item.grams}
                      label={`Gramos de ${name}${first ? '' : ` para ${displayName}`}`}
                      invalid={invalidFood(item.foodId)}
                      onGrams={(grams) => form.setGrams(userId, item.foodId, grams)}
                    />
                    <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${name}`} onClick={() => form.removeFood(userId, item.foodId)}>
                      <X className="size-5" strokeWidth={1.9} aria-hidden />
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
          <FoodSearchSelect
            label={first ? 'Añadir alimento' : `Añadir alimento de ${displayName}`}
            searchLabel="Buscar"
            placeholder="Añadir un alimento de casa"
            emptyText="No hay nada que añadir."
            foods={options}
            alsoLinked={choices.filter((food) => taken.has(food.id))}
            groupBy={() => 'Tus alimentos'}
            value=""
            onChange={(foodId) => {
              form.addFood(userId, foodId)
              focusFood.current = foodId
            }}
            onCreate={onCreateFood}
          />
          {draft.items.length === 0 && (
            <p className="text-label font-normal text-muted-foreground">Aún no hay nada. Añade al menos una cosa, o escribe qué comiste.</p>
          )}
        </>
      ) : (
        <>
          {!form.state.away && (
            <p className={ORIGIN_LINE}>
              <PencilLine className="mt-0.5 size-4 shrink-0" strokeWidth={1.9} aria-hidden />
              Se estima: no sale nada del stock.
            </p>
          )}
          <EatOutEstimate
            householdId={householdId}
            meal={nearestMeal(form.state.time, form.state.date, form.times)}
            name={displayName}
            asking={first ? '¿Qué comiste?' : `¿Qué comió ${displayName}?`}
            draft={draft.estimate}
            onChange={(estimate) => form.setEstimate(userId, estimate)}
            size={toAwaySize(sizeValue ?? 'normal')}
            sizeLabel={`Tamaño de lo que comió ${displayName}`}
            hasMacros={written || (sizeValue === null && !target)}
            onSize={(size) => form.setSize(userId, fromAwaySize(size))}
          />
        </>
      )}
      {messages.map((message) => (
        <p key={message} role="alert" className="text-body text-destructive">
          {message}
        </p>
      ))}
    </Card>
  )
}
