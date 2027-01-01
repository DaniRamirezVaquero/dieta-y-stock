import type { Food } from '@/lib/foods'
import { sortUses } from '@/lib/needUses'
import { formatNumber } from '@/lib/nutrition'
import { purchaseFormat } from '@/lib/purchaseRounding'
import type { NeedUse } from '@/lib/shoppingNeeds'
import type { ShoppingRow } from '@/lib/shoppingList'
import { pluralizeUnit } from '@/lib/text'

// La cuenta de una fila de la compra (#309): «Por qué 500 g». Las cifras van en gramos enteros y siempre suman: lo que
// se necesita se redondea por acumulado y el redondeo de compra sale por diferencia.

export type AccountMeal = { use: NeedUse; grams: number }
export type AccountStep = { key: string; label: string; grams: number }
export type PurchaseAccount = {
  // Almuerzos y cenas con plato, en orden.
  meals: AccountMeal[]
  // Desayunos, medias mañanas, meriendas y batidos, juntos.
  light: { count: number; grams: number } | null
  // Comidas puntuales y añadido a mano.
  loose: AccountStep[]
  // «Hace falta»: solo si arriba hay más de una fila (null si no).
  needTotal: number | null
  // Lo que hace falta en total, para el conteo.
  need: number
  // Margen, lo de casa, lo comprado y el redondeo, cada uno solo si no es cero (con signo).
  steps: AccountStep[]
  // Manda el mínimo en casa: una frase en lugar del resto de la cuenta.
  restock: string | null
  bought: boolean
}

const isCooked = (use: NeedUse) => (use.meal === 'lunch' || use.meal === 'dinner') && use.dishName !== null

// Redondea una serie de sumandos sin que la suma de lo enseñado se separe de la suma real redondeada.
function runningRound() {
  let exact = 0
  let shown = 0
  return (grams: number): number => {
    exact += grams
    const part = Math.round(exact) - shown
    shown += part
    return part
  }
}

function restockText(restock: NonNullable<NonNullable<ShoppingRow['basis']>['restock']>): string {
  const { count, at, qty, unit } = restock
  const left = count === 0 ? 'No queda nada en casa.' : `${count > 1 ? 'Quedan' : 'Queda'} ${pluralizeUnit(count, unit)}.`
  const rule = at === 0 ? `Cuando se acaba, la lista pide ${formatNumber(qty, 0)}.` : `Cuando queda ${formatNumber(at, 0)} o menos, la lista pide ${formatNumber(qty, 0)}.`
  return `${left} ${rule}`
}

// Cómo se redondea lo que falta a lo que se puede comprar.
function roundingLabel(row: ShoppingRow, food: Food): string {
  if (row.checked) return 'Diferencia al comprar'
  const format = purchaseFormat(food)
  if (format.kind === 'unit') {
    const units = row.toBuy?.units ?? 1
    const grams = `${formatNumber(units * format.grams, 0)} g`
    if (units !== 1) return `${pluralizeUnit(units, format.name)} traen ${grams}`
    return format.name.toLowerCase() === 'paquete' ? `El paquete trae ${grams}` : `1 ${format.name.toLowerCase()} trae ${grams}`
  }
  const step = formatNumber(format.stepG)
  return `${food.purchaseStepG === null ? 'Se pide' : 'Se vende'} de ${step} en ${step} g`
}

// null en las filas sin cuenta: «hay / no hay», productos de casa y «a gusto».
export function purchaseAccount(row: ShoppingRow, food: Food, marginPct: number): PurchaseAccount | null {
  const { basis, toBuy } = row
  if (!basis || !toBuy || row.presence || row.household) return null
  const round = runningRound()
  const meals = sortUses(row.uses.filter(isCooked)).map((use) => ({ use, grams: round(use.grams) }))
  const rest = row.uses.filter((use) => !isCooked(use))
  const light =
    rest.length > 0
      ? { count: new Set(rest.map((use) => `${use.date}|${use.meal}`)).size, grams: round(rest.reduce((sum, use) => sum + use.grams, 0)) }
      : null
  const loose: AccountStep[] = []
  if (basis.extraG > 0) loose.push({ key: 'extra', label: 'Comidas puntuales', grams: round(basis.extraG) })
  if (basis.manualG > 0) loose.push({ key: 'manual', label: 'Añadido a mano', grams: round(basis.manualG) })
  const parts = [...meals.map((meal) => meal.grams), ...(light ? [light.grams] : []), ...loose.map((step) => step.grams)]
  const need = parts.reduce((sum, grams) => sum + grams, 0)
  const account = { meals, light, loose, need, needTotal: parts.length > 1 ? need : null, bought: row.checked }
  if (basis.restock) return { ...account, steps: [], restock: restockText(basis.restock) }

  const exactNeed = row.uses.reduce((sum, use) => sum + use.grams, 0) + basis.extraG + basis.manualG
  const steps: AccountStep[] = []
  const push = (key: string, label: string, grams: number) => {
    if (grams !== 0) steps.push({ key, label, grams })
  }
  push('margin', `Un poco más, margen del ${formatNumber(marginPct, 0)} %`, Math.round(exactNeed + basis.marginG) - need)
  push('stock', 'Ya hay en casa', -Math.round(row.inStock))
  if (basis.covered) push('covered', `Con ${basis.covered.name} de casa`, -Math.round(basis.covered.grams))
  // En una fila ya comprada, lo comprado es el total: no se resta.
  if (!row.checked) push('bought', 'Ya comprado', -Math.round(row.bought))
  const sum = steps.reduce((total, step) => total + step.grams, need)
  push('rounding', roundingLabel(row, food), Math.round(toBuy.grams) - sum)
  return { ...account, steps, restock: null }
}
