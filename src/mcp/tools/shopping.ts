import type { StoreKind } from '@/lib/catalogLabels'
import { STORE_LABEL } from '@/lib/catalogLabels'
import { mondayOf } from '@/lib/dates'
import { formatWanted } from '@/lib/householdUnits'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { fetchShoppingMargin } from '@/lib/household'
import { purchaseAmountText } from '@/lib/purchaseRounding'
import { shoppingListFor, shoppingNeedsFor } from '@/lib/shoppingAssemble'
import type { ShoppingList, ShoppingRow } from '@/lib/shoppingList'
import { SHOPPING_MARGIN_DEFAULT, STORE_ORDER } from '@/lib/shoppingList'
import { loadShoppingStatic, loadShoppingStock } from '@/lib/shoppingWeek'
import { dataOf, round, type Owner } from '../shared'

export type ShoppingFilter = { store?: StoreKind; onlyPending: boolean }

const rowOut = (row: ShoppingRow) => ({
  alimento: row.name,
  ...(row.household ? { producto_de_la_casa: true } : {}),
  ...(row.wanted ? { cantidad_pedida: formatWanted(row.wanted) } : {}),
  ...(row.notes.includes('extra') ? { anadido_a_mano: true } : {}),
  ...(row.swap
    ? {
        equivalente_en_casa: {
          alimento: row.swap.name,
          estado: row.swap.accepted ? 'se usa' : 'propuesto',
          en_casa_g: round(row.swap.available),
          cubriria_g: round(row.swap.grams),
        },
      }
    : {}),
  estado: row.checked ? 'comprado' : 'pendiente',
  semana_de_compra: row.listWeek,
  ...(row.presence ? { cantidad_a_comprar: 'hay / no hay' } : {}),
  ...(row.toBuy ? { cantidad_a_comprar: purchaseAmountText(row.toBuy) } : row.presence ? {} : { cantidad_a_comprar: 'a gusto' }),
  ...(row.bought > 0 ? { comprado_g: round(row.bought) } : {}),
  ...(row.inStock > 0 ? { en_casa_g: round(row.inStock) } : {}),
  ...(row.uses.length > 0
    ? {
        para_que_comidas: row.uses.map((use) => ({
          dia: use.date,
          comida: MEAL_LABEL[use.meal],
          plato: use.dishName ?? 'batido',
          gramos: round(use.grams),
        })),
      }
    : {}),
})

// La lista que enseña la pantalla, tienda a tienda. Las filas «Esta vez no» no salen: la pantalla tampoco las cuenta.
export function shoppingOut(list: ShoppingList, filter: ShoppingFilter) {
  const keep = (row: ShoppingRow) => !filter.onlyPending || !row.checked
  const stores = STORE_ORDER.filter((store) => !filter.store || store === filter.store).flatMap((store) => {
    const rows = [
      ...(list.stores.find((item) => item.store === store)?.rows ?? []),
      ...list.freshWeeks.flatMap((week) => week.rows.filter((row) => row.store === store)),
    ].filter(keep)
    return rows.length > 0 ? [{ tienda: STORE_LABEL[store], filas: rows.map(rowOut) }] : []
  })
  return {
    ...(list.skipped.length > 0
      ? { esta_vez_no: list.skipped.map((row) => ({ alimento: row.name, semana_de_compra: row.listWeek })) }
      : {}),
    tiendas: stores,
    ya_cubierto_con_lo_que_hay: list.covered.map((item) => item.name),
  }
}

// La lista de hoy, con lo que hace falta para actuar sobre ella (semanas de compra y alimentos).
export async function loadCurrentShopping(owner: Owner, today: string) {
  const monday = mondayOf(today)
  const statics = dataOf(await loadShoppingStatic(owner.householdId, monday, today, 'diet'))
  const [stock, margin] = await Promise.all([
    loadShoppingStock(owner.householdId, statics.range.mondays),
    fetchShoppingMargin(owner.householdId),
  ])
  const stockData = dataOf(stock)
  const foods = new Map(statics.data.foods.map((food) => [food.id, food]))
  const needs = shoppingNeedsFor(statics, stockData, today)
  const list = shoppingListFor({
    needs,
    statics,
    stock: stockData,
    foods,
    today,
    marginPct: margin.data ?? SHOPPING_MARGIN_DEFAULT,
  })
  return { list, foods, monday, stock: stockData.stock, lastMonday: statics.range.mondays[statics.range.mondays.length - 1] }
}

export async function readShopping(owner: Owner, filter: ShoppingFilter, today: string) {
  return shoppingOut((await loadCurrentShopping(owner, today)).list, filter)
}
