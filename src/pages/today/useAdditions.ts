import { useState } from 'react'
import { mealWithArticle, mealWithDe, type MealType } from '@/lib/dietLabels'
import { addMealAddition, moveMealAddition, removeMealAddition, setAdditionGrams, withoutId, type MealAddition, type NewMealAddition } from '@/lib/mealAdditions'
import { success, type Result } from '@/lib/result'
import type { ShakeMove } from '@/lib/shakeMove'

// Lo que «Hoy» enseña tras añadir o quitar algo de una comida (o deshacerla): el mensaje y, si se puede, cómo deshacerlo.
export type AdditionNotice = { message: string; undo?: () => Promise<Result<unknown>> }

type Options = { householdId: string; onChanged: () => void; onNotice: (notice: AdditionNotice) => void }
type Who = { name: string; meal: MealType }

const inMeal = ({ name, meal }: Who) => `en ${mealWithArticle(meal)} de ${name}`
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
      return success({ message: `${item} añadido ${inMeal(who)}.`, undo: () => removeMealAddition(householdId, id) })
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
  const move = (who: Who, { addition, from, to, foodId, grams }: ShakeMove, date: string, userId: string) =>
    perform(async () => {
      const message = `Batido de ${who.name} pasado a ${mealWithArticle(to)}.`
      if (addition) {
        const moved = await moveMealAddition(householdId, addition.id, to)
        if (moved.error) return moved
        const resized = addition.grams === grams ? moved : await setAdditionGrams(householdId, addition.id, grams)
        if (resized.error) {
          await moveMealAddition(householdId, addition.id, from)
          return resized
        }
        return success({
          message,
          undo: async () => {
            const back = await moveMealAddition(householdId, addition.id, from)
            return back.error || addition.grams === grams ? back : setAdditionGrams(householdId, addition.id, addition.grams)
          },
        })
      }
      const result = await addMealAddition(householdId, { date, meal: to, userId, foodId, grams, kind: 'shake' })
      if (result.error) return result
      const { id } = result.data
      return success({ message, undo: () => removeMealAddition(householdId, id) })
    })

  return { busy, error, add, raiseShake, resize, remove, move }
}

export type AdditionApi = ReturnType<typeof useAdditions>
