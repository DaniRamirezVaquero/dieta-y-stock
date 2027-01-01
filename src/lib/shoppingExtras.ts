import { foodAmountUnits, type UnitChoice } from '@/lib/amountUnits'
import type { Food } from '@/lib/foods'
import type { FoodNeed, NeedsResult } from '@/lib/shoppingNeeds'

export type ShoppingExtra = { id: string; foodId: string; listWeek: string; grams: number | null }

const earliest = (current: string | null, date: string) => (current === null || date < current ? date : current)

// Suma lo añadido a mano a lo que pide el plan, en el grupo principal: sin margen (no escala), con la nota 'extra' y, si
// va «a ojo», «a gusto». Cuenta lo de esta lista y lo arrastrado de semanas anteriores (list_week ≤ último lunes).
export function withExtras(result: NeedsResult, extras: ShoppingExtra[], mondays: string[]): NeedsResult {
  if (mondays.length === 0) return result
  const applicable = extras.filter((extra) => extra.listWeek <= mondays[mondays.length - 1])
  if (applicable.length === 0) return result

  const firstMonday = mondays[0]
  const needs = new Map(result.needs)
  const byWeek = new Map(result.byWeek)
  const weekNeeds = new Map(byWeek.get(firstMonday) ?? [])
  byWeek.set(firstMonday, weekNeeds)

  for (const extra of applicable) {
    for (const target of [needs, weekNeeds]) {
      const current: FoodNeed = target.get(extra.foodId) ?? {
        foodId: extra.foodId,
        grams: 0,
        scalableGrams: 0,
        toTaste: false,
        notes: [],
        firstDate: null,
        uses: [],
      }
      target.set(extra.foodId, {
        ...current,
        grams: current.grams + (extra.grams ?? 0),
        ...(extra.grams === null ? {} : { manualG: (current.manualG ?? 0) + extra.grams }),
        toTaste: current.toTaste || extra.grams === null,
        notes: current.notes.includes('extra') ? current.notes : [...current.notes, 'extra'],
        firstDate: earliest(current.firstDate, firstMonday),
      })
    }
  }

  return { ...result, needs, byWeek }
}

const BY_EYE: UnitChoice = { key: 'eye', label: 'A ojo', grams: null }

// Las unidades del campo de cantidad: la de compra (la propuesta) primero, luego las demás, «g» y «A ojo».
export function amountUnits(food: Food): UnitChoice[] {
  return [...foodAmountUnits(food, 'purchase'), BY_EYE]
}

// Gramos a guardar: null con «a ojo»; 'invalid' si falta la cantidad, no es > 0 o pasa de 100 000 g.
export function extraGrams(amount: number | null, unit: UnitChoice): number | null | 'invalid' {
  if (unit.grams === null) return null
  if (amount === null || !Number.isFinite(amount) || amount <= 0 || amount * unit.grams > 100000) return 'invalid'
  return Math.round(amount * unit.grams * 100) / 100
}
