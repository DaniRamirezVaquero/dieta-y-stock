import { useState } from 'react'
import { dishShare, type MealPortion } from '@/lib/dayPortions'
import { eatingAtHome } from '@/lib/dayView'
import type { MealType } from '@/lib/dietLabels'
import type { ProposalLine } from '@/lib/mealConsumption'
import { byEyeOfMeal } from '@/lib/mealByEye'
import { actualMealMacros, type MealExtra } from '@/lib/mealIntake'
import { changedGrams, mainFields, mainLineText, proposedText, writtenGrams, type MainField } from '@/lib/mealMains'
import { amountText, fieldUnit } from '@/lib/mealUnits'
import { addMacros, type Macros } from '@/lib/nutrition'
import type { DayPerson, DayView } from './useDayPortions'

// Un objeto nuevo en cada intento de guardar: así el campo vuelve a llevar el foco aunque el texto se repita.
export type MainError = { userId: string; message: string }

type Input = {
  day: DayView
  meal: MealType
  lines: ProposalLine[]
  batchDishId: string | null
  // Quienes comen lo del plan: entre ellos se reparte lo «a ojo» de la olla.
  eaters: string[]
  // Lo guardado al confirmar (gramos por «persona:ingrediente»), al editar.
  saved?: Record<string, number>
  written?: Record<string, string>
}

// Lo que cada persona corrige de sus principales. Es suyo: no se pierde porque cambie quién más come.
// Lo «a ojo» que aporta kcal de verdad va como un campo más de «Lo que comí»; su clave no choca con la de un ingrediente.
export const BY_EYE_PREFIX = 'byeye:'

const withAdded = (portion: MealPortion | undefined, added: Macros | undefined): MealPortion | undefined =>
  portion && added ? { ...portion, macros: addMacros(portion.macros, added) } : portion

export function useMains({ day, meal, lines, batchDishId, eaters, saved: initial = {}, written = {} }: Input) {
  const [texts, setTexts] = useState<Record<string, string>>(written)
  const [saved, setSaved] = useState(initial)
  const [error, setError] = useState<MainError | null>(null)
  const idOf = (userId: string, ingredientId: string) => `${userId}:${ingredientId}`

  const portionOf = (item: DayPerson) => eatingAtHome(day, item, meal).portions?.meals[meal]
  const optionIdOf = (item: DayPerson) => eatingAtHome(day, item, meal).menu.find((entry) => entry.meal === meal)?.option?.id
  const byEyeFields = (item: DayPerson): MainField[] => {
    const entry = eatingAtHome(day, item, meal).menu.find((candidate) => candidate.meal === meal)
    if (!entry) return []
    const diners = day.people.filter((other) => eaters.includes(other.member.userId) && optionIdOf(other) === entry.option?.id).length
    const mainFoodIds = new Set((portionOf(item)?.mains ?? []).map((main) => main.foodId))
    return byEyeOfMeal({ entry, catalog: day.catalog, diners, mainFoodIds })
      .filter((byEye) => byEye.field)
      .map((byEye): MainField => ({
        ingredientId: `${BY_EYE_PREFIX}${byEye.foodId}`,
        foodId: byEye.foodId,
        name: byEye.name,
        grams: byEye.grams,
        unit: fieldUnit(day.catalog.foods.get(byEye.foodId), byEye.grams),
        lineKey: null,
        kcalOnly: 'byEye',
      }))
  }
  const fieldsOf = (item: DayPerson) => [
    ...mainFields({ portion: portionOf(item), userId: item.member.userId, lines, catalog: day.catalog, batchDishId }),
    ...byEyeFields(item),
  ]
  const savedText = (id: string, field: MainField): string | undefined => {
    const grams = saved[id]
    return grams === undefined ? undefined : amountText(grams, field.unit)
  }
  const textsOf = (userId: string) => (field: MainField) => {
    const id = idOf(userId, field.ingredientId)
    return texts[id] ?? savedText(id, field)
  }
  const changesOf = (item: DayPerson) => changedGrams(fieldsOf(item), textsOf(item.member.userId))

  // Lo «a ojo» va en un plato, suelto o las dos cosas (#473).
  const shareOf = (item: DayPerson, foodId: string): number => {
    const entry = eatingAtHome(day, item, meal).menu.find((candidate) => candidate.meal === meal)
    return entry ? dishShare(entry, day.catalog, foodId) : 0
  }

  // Lo «a ojo» corregido (o quitado) cambia los macros: lo propuesto ya está en la comida planificada.
  const byEyeExtras = (item: DayPerson): MealExtra[] => {
    const textOf = textsOf(item.member.userId)
    return byEyeFields(item).flatMap((field): MealExtra[] => {
      const eaten = writtenGrams(field, textOf(field))
      return eaten === null || Math.abs(eaten - field.grams) <= 0.05 ? [] : [{ foodId: field.foodId, planned: field.grams, eaten, dishShare: shareOf(item, field.foodId) }]
    })
  }

  const set = (userId: string, ingredientId: string, text: string) => {
    setTexts((current) => ({ ...current, [idOf(userId, ingredientId)]: text }))
    setError(null)
  }

  // Vuelve a lo propuesto (también si venía de lo guardado).
  const reset = (userId: string, field: MainField) => set(userId, field.ingredientId, proposedText(field))

  // La cantidad de una línea de «Sale del stock» que viene de principales corregidas.
  const lineText = (line: ProposalLine): string | undefined => {
    const person = line.role === 'main' ? day.people.find((item) => item.member.userId === line.owner) : undefined
    const grams = person ? mainLineText(fieldsOf(person), line.key, textsOf(person.member.userId)) : undefined
    // '' = alguna cantidad mal escrita.
    return grams === undefined ? undefined : grams === null ? '' : amountText(grams, line.fieldUnit ?? null)
  }

  // Descarta todo lo corregido de una persona (cambió lo que no come).
  const forget = (userId: string) => {
    const keep = <T,>(record: Record<string, T>) => Object.fromEntries(Object.entries(record).filter(([id]) => !id.startsWith(`${userId}:`)))
    setTexts(keep)
    setSaved(keep)
  }

  // Descarta lo corregido de las principales de una línea.
  const clearLine = (line: ProposalLine) => {
    const ids = new Set((line.ingredientIds ?? []).map((ingredientId) => idOf(line.owner ?? '', ingredientId)))
    setTexts((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.has(id))))
    setSaved((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.has(id))))
  }

  // ¿Se puede guardar lo de quienes comen? Avisa en la primera persona (en el orden dado) con algo mal escrito.
  const check = (eating: DayPerson[]): boolean => {
    for (const item of eating) {
      const textOf = textsOf(item.member.userId)
      const bad = fieldsOf(item).find((field) => writtenGrams(field, textOf(field)) === null)
      if (bad) {
        setError({ userId: item.member.userId, message: `Revisa la cantidad de ${bad.name}.` })
        return false
      }
    }
    setError(null)
    return true
  }

  return {
    texts,
    saved,
    fieldsOf,
    textsOf,
    set,
    reset,
    changesOf,
    lineText,
    clearLine,
    forget,
    check,
    error,
    clearError: () => setError(null),
    isChanged: (item: DayPerson) => changesOf(item).size > 0,
    // Los macros con lo corregido; null sin objetivo.
    // La ración parte de lo planificado con lo añadido a mano (fase 36 C): quitar una línea añadida lo resta.
    macrosOf: (item: DayPerson, extras: MealExtra[] = []) =>
      actualMealMacros(withAdded(portionOf(item), item.addedMacros[meal]), changesOf(item), day.catalog, [...extras, ...byEyeExtras(item)]),
  }
}
