import type { Catalog, MealPortion } from '@/lib/dayPortions'
import { isByEye } from '@/lib/foods'
import { PERSON_MAX_GRAMS } from '@/lib/amountLimits'
import type { ProposalLine } from '@/lib/mealConsumption'
import { amountText, fieldUnit, personGrams, unitLabel, type FieldUnit } from '@/lib/mealUnits'

// Las principales de una persona al confirmar: lo propuesto, lo que escribe y con qué línea de stock sale.

export type MainField = {
  ingredientId: string
  foodId: string
  name: string
  // Gramos propuestos.
  grams: number
  // El campo va en unidades de este tamaño si lo propuesto son unidades enteras; null = en gramos.
  unit: FieldUnit | null
  // La línea de «Sale del stock» que cambia con él; null = corregirlo solo cuenta en los macros.
  lineKey: string | null
  // Por qué solo cuenta en los macros.
  kcalOnly: 'batch' | 'prepared' | 'byEye' | null
  // Issue 244: a qué alimento sustituye.
  replaces?: string
}

// Por debajo de esta diferencia (g) lo escrito es lo propuesto.
const SAME_GRAMS = 0.05

type FieldsInput = {
  portion: MealPortion | undefined
  userId: string
  lines: ProposalLine[]
  catalog: Catalog
  // El plato de la tanda de esta comida, si la hay.
  batchDishId: string | null
}

export function mainFields({ portion, userId, lines, catalog, batchDishId }: FieldsInput): MainField[] {
  const batchDish = batchDishId === null ? undefined : catalog.dishes.get(batchDishId)
  const ofBatch = new Set((batchDish?.ingredients ?? []).map((ingredient) => ingredient.id))

  return (portion?.mains ?? []).map((main) => {
    const line = lines.find((item) => item.owner === userId && item.ingredientIds?.includes(main.ingredientId))
    const food = catalog.foods.get(main.foodId)
    const reason = food && isByEye(food) ? 'byEye' : ofBatch.has(main.ingredientId) ? 'batch' : 'prepared'
    return {
      ingredientId: main.ingredientId,
      foodId: main.foodId,
      name: main.foodName,
      grams: main.grams,
      unit: fieldUnit(catalog.foods.get(main.foodId), main.grams),
      lineKey: line?.key ?? null,
      kcalOnly: line ? null : reason,
      ...(main.replaces ? { replaces: main.replaces } : {}),
    }
  })
}

// La palabra de la unidad del campo, concordando con la cifra: «1 hamburguesa», «2 hamburguesas».
export const unitWord = (field: MainField, count: number): string =>
  unitLabel(field.unit, count)

export const proposedText = (field: MainField): string =>
  amountText(field.grams, field.unit)

// El máximo que admite el campo, en su unidad.
export const fieldMaximum = (field: MainField): number =>
  field.unit ? Math.floor(PERSON_MAX_GRAMS / field.unit.grams) : PERSON_MAX_GRAMS

// Los gramos de lo escrito en el campo (sin escribir nada, lo propuesto); null si no vale.
export function writtenGrams(field: MainField, text: string | undefined): number | null {
  if (text === undefined) return field.grams
  return personGrams(text, field.unit)
}

const isChanged = (field: MainField, grams: number) => Math.abs(grams - field.grams) > SAME_GRAMS

// Solo las principales corregidas (ingrediente → gramos); lo mal escrito no cuenta.
export function changedGrams(fields: MainField[], textOf: (field: MainField) => string | undefined): Map<string, number> {
  return new Map(
    fields.flatMap((field): Array<[string, number]> => {
      const grams = writtenGrams(field, textOf(field))
      return grams !== null && isChanged(field, grams) ? [[field.ingredientId, grams]] : []
    }),
  )
}

// Gramos de una línea de principales corregida; null si alguna está mal escrita, undefined si no hay cambios.
export function mainLineText(
  fields: MainField[],
  lineKey: string,
  textOf: (field: MainField) => string | undefined,
): number | null | undefined {
  const written = fields
    .filter((field) => field.lineKey === lineKey)
    .map((field) => ({ field, grams: writtenGrams(field, textOf(field)) }))
  if (written.every(({ field, grams }) => grams !== null && !isChanged(field, grams))) return undefined
  if (written.some(({ grams }) => grams === null)) return null
  return Math.round(written.reduce((sum, { grams }) => sum + (grams ?? 0), 0) * 100) / 100
}
