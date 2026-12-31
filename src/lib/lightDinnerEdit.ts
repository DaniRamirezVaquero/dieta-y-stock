import type { LightDinner, LightItem } from '@/lib/compensationApply'
import type { DayView } from '@/lib/dayView'
import type { Food } from '@/lib/foods'
import { formatQuarter, QUARTER } from '@/lib/fractions'
import { dinnerKey, plateName } from '@/lib/lightDinner'
import { freeGrams } from '@/lib/lightDinnerStock'
import type { FieldUnit } from '@/lib/mealUnits'
import { formatNumber } from '@/lib/nutrition'
import { pluralizeUnit } from '@/lib/text'

// Cambiar a mano la cena ligera elegida (issue 274): nunca por encima de lo libre. Puro.

// Holgura de redondeo al comparar con lo libre.
export const FREE_SLACK_G = 0.5

// La unidad en que se escribe la cantidad de un alimento: la de ración o, sin ella, gramos.
export function dinnerUnit(food: Food): FieldUnit | null {
  const unit = food.units.find((item) => item.id === food.portionUnitId)
  return unit ? { name: unit.name, grams: unit.grams } : null
}

// Lo libre en cifra y unidad («180 g», «4 unidades»); null = consta que hay, pero no cuánto.
export function freeAmount(food: Food, grams: number): { value: string; unit: string } | null {
  if (!Number.isFinite(grams)) return null
  const unit = dinnerUnit(food)
  if (!unit) return { value: formatNumber(Math.floor(grams), 0), unit: 'g' }
  const amount = Math.floor(grams / unit.grams / QUARTER + 1e-9) * QUARTER
  return {
    value: formatQuarter(amount) ?? formatNumber(amount, 2),
    unit: pluralizeUnit(Math.ceil(amount), unit.name).replace(/^\S+\s/, ''),
  }
}

// Sigue cabiendo en lo libre (el stock puede haber cambiado desde que se eligió).
export const fitsFree = (view: DayView, { items }: LightDinner): boolean =>
  items.every((item) => {
    const food = view.catalog.foods.get(item.foodId)
    return food !== undefined && item.grams <= freeGrams(view, food) + FREE_SLACK_G
  })

const sameItems = (a: LightItem[], b: LightItem[]) =>
  a.length === b.length && a.every((item) => b.some((other) => other.foodId === item.foodId && other.grams === item.grams))

// La cena que sale de editar `origin`: conserva su nombre mientras lleve los mismos alimentos.
export function editedDinner(view: Pick<DayView, 'catalog'>, origin: LightDinner, rows: { foodId: string; grams: number }[]) {
  const items = rows.map(({ foodId, grams }): LightItem => {
    const food = view.catalog.foods.get(foodId)
    const unit = food ? dinnerUnit(food) : null
    return { foodId, grams, units: unit ? grams / unit.grams : null }
  })
  const name = dinnerKey({ items }) === dinnerKey(origin) ? origin.name : plateName(view, items)
  return { light: { name, items }, edited: !sameItems(items, origin.items) }
}
