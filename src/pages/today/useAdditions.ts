import { useState } from 'react'
import { mealWithArticle, mealWithDe, type MealType } from '@/lib/dietLabels'
import { addMealAddition, moveMealAddition, removeMealAddition, setAdditionGrams, setShakeChoice, withoutId, type MealAddition, type NewMealAddition } from '@/lib/mealAdditions'
import { success, type Result } from '@/lib/result'
import type { ShakeSwitch } from '@/lib/shakeChoices'
import type { ShakeMove } from '@/lib/shakeMove'

// Lo que «Hoy» enseña tras añadir o quitar algo de una comida (o deshacerla): el mensaje y, si se puede, cómo deshacerlo.
// `ownPulse`: quien lo deshace pulsa su propia tarjeta; «Hoy» no pulsa las demás.
export type AdditionNotice = { message: string; undo?: () => Promise<Result<unknown>>; ownPulse?: boolean; extraId?: string }

type Options = { householdId: string; onChanged: () => void; onNotice: (notice: AdditionNotice) => void }
// `self`: es quien mira en «Mi día», así que el mensaje no le nombra.
type Who = { name: string; meal: MealType; self?: boolean }

const inMeal = ({ name, meal, self }: Who) => `en ${mealWithArticle(meal)}${self ? '' : ` de ${name}`}`
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
// «Merienda sustituida.» (con el nombre en «Casa»): media mañana y merienda son femeninas.
const replacedText = ({ name, meal, self }: Who) =>
  `${capitalized(mealWithArticle(meal).replace(/^la /, ''))}${self ? '' : ` de ${name}`} sustituida.`
const fromMeal = ({ name, meal }: Who) => `${mealWithDe(meal)} de ${name}`

// «35 g»: la dosis del batido, siempre en gramos.
export const doseText = (grams: number): string => `${Math.round(grams)} g`

// Escribe lo añadido a una comida y avisa a «Hoy» para que lo enseñe con «Deshacer». El fallo se queda en `error`.
export function useAdditions({ householdId, onChanged, onNotice }: Options) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const perform = async (action: () => Promise<Result<AdditionNotice>>) => {
    setBusy(true)
    setError(null)
    const result = await action()
    setBusy(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    onChanged()
    onNotice(result.data)
  }

  // `item`: cómo se llama lo añadido en el mensaje («Batido», «Pavo»).
  const add = (who: Who, input: NewMealAddition, item: string) =>
    perform(async () => {
      const result = await addMealAddition(householdId, input)
      if (result.error) return result
      const { id } = result.data
      const message = input.replacesMeal ? replacedText(who) : `${item} añadido ${inMeal(who)}.`
      return success({ message, undo: () => removeMealAddition(householdId, id) })
    })

  // Issue 364: de «además de la comida» a «en vez de ella» y al revés, con la dosis del nuevo modo. El del plan no tiene
  // fila: se crea una.
  const switchShake = (who: Who, choice: ShakeSwitch, addition: MealAddition | null, date: string, userId: string) =>
    perform(async () => {
      const message = choice.replacesMeal ? replacedText(who) : `Batido añadido ${inMeal(who)}.`
      if (addition) {
        const result = await setShakeChoice(householdId, addition.id, choice)
        if (result.error) return result
        return success({
          message,
          undo: () => setShakeChoice(householdId, addition.id, { grams: addition.grams, replacesMeal: addition.replacesMeal ?? null }),
        })
      }
      const { meal, foodId, grams, replacesMeal } = choice
      const result = await addMealAddition(householdId, { date, meal, userId, foodId, grams, replacesMeal, kind: 'shake' })
      if (result.error) return result
      const { id } = result.data
      return success({ message, undo: () => removeMealAddition(householdId, id) })
    })

  // Sube el batido que ya llevaba esa persona (el añadido, si lo hay) a `dose` gramos en total.
  const raiseShake = (who: Who, input: NewMealAddition, current: MealAddition | null, dose: string) =>
    perform(async () => {
      const message = `Batido subido a ${dose} ${inMeal(who)}.`
      if (current) {
        const result = await setAdditionGrams(householdId, current.id, input.grams)
        if (result.error) return result
        return success({ message, undo: () => setAdditionGrams(householdId, current.id, current.grams) })
      }
      const result = await addMealAddition(householdId, input)
      if (result.error) return result
      const { id } = result.data
      return success({ message, undo: () => removeMealAddition(householdId, id) })
    })

  // Mejora 80: cambia la dosis de un batido propuesto a la que la propuesta daría ahora; «Deshacer» la devuelve.
  const resize = (who: Who, addition: MealAddition, grams: number) =>
    perform(async () => {
      const result = await setAdditionGrams(householdId, addition.id, grams)
      if (result.error) return result
      return success({
        message: `Batido recalculado a ${doseText(grams)} ${inMeal(who)}.`,
        undo: () => setAdditionGrams(householdId, addition.id, addition.grams),
      })
    })

  const remove = (who: Who, addition: MealAddition, item: string) =>
    perform(async () => {
      const result = await removeMealAddition(householdId, addition.id)
      if (result.error) return result
      return success({ message: `${item} quitado ${fromMeal(who)}.`, undo: () => addMealAddition(householdId, withoutId(addition)) })
    })

  // Pasa el batido de media mañana a la merienda o al revés, solo ese día, con la dosis de `grams` (la del destino).
  // El del plan no tiene fila: se crea una.
  const move = (who: Who, { addition, from, to, foodId, grams, replacesMeal }: ShakeMove, date: string, userId: string) =>
    perform(async () => {
      const message = `Batido de ${who.name} pasado a ${mealWithArticle(to)}.`
      if (addition) {
        const moved = await moveMealAddition(householdId, addition.id, to, { grams, replacesMeal })
        if (moved.error) return moved
        const before = { grams: addition.grams, replacesMeal: addition.replacesMeal ?? null }
        return success({ message, undo: () => moveMealAddition(householdId, addition.id, from, before) })
      }
      const result = await addMealAddition(householdId, { date, meal: to, userId, foodId, grams, replacesMeal, kind: 'shake' })
      if (result.error) return result
      const { id } = result.data
      return success({ message, undo: () => removeMealAddition(householdId, id) })
    })

  return { busy, error, add, switchShake, raiseShake, resize, remove, move }
}

export type AdditionApi = ReturnType<typeof useAdditions>
