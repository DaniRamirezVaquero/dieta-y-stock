import type { Food } from '@/lib/foods'
import type { Result } from '@/lib/result'
import { removeStock, undoRemoveStock } from '@/lib/stock'
import { isFeminine, packName, type Allocation, type StockRowGroup } from '@/lib/stockRows'

export type Finish = (key: string, done: string | (() => string), action: () => Promise<Result<null>>, onUndo?: () => void) => Promise<boolean>

// Lo que recibe cada panel de la tarjeta de un envase.
export type PanelProps = {
  row: StockRowGroup
  // Sin alimento, es un plato preparado.
  food: Food | undefined
  name: string
  householdId: string
  busy: boolean
  finish: Finish
}

// «1 ud», «½ aguacate»: en singular.
const isOne = (amount: string) => /^(1|~?[¼½¾]) /.test(amount)

// «Usar los 90 g», «Usar las 3 latas», «Usar 1 lata».
export function allText(amount: string, food: Food | undefined): string {
  if (isOne(amount)) return amount
  const feminine = isFeminine(packName(food)) && amount.includes(packName(food).slice(0, 3).toLowerCase())
  return `${feminine ? 'las' : 'los'} ${amount}`
}

// «Tirados 180 g», «Tirado 1 paquete», «Tiradas 2 latas», «Tiradas 3 rac.».
export function thrownText(amount: string, food: Food | undefined): string {
  const feminine = /rac\.$/.test(amount) || (isFeminine(packName(food)) && amount.includes(packName(food).slice(0, 3).toLowerCase()))
  return `Tirad${feminine ? 'a' : 'o'}${isOne(amount) ? '' : 's'} ${amount}`
}

// «Tirar», «Se acabó» y «Usar» al acabar un envase: sale todo o nada y se puede deshacer.
export function removeWithUndo(
  { row, householdId, finish }: PanelProps,
  allocations: Allocation[],
  reason: 'discard' | 'consume',
  done: string,
): Promise<boolean> {
  let movements: string[] = []
  return finish(
    row.key,
    done,
    async () => {
      const result = await removeStock(
        householdId,
        allocations.map(({ item, quantity }) => ({ itemId: item.id, quantity })),
        reason,
      )
      if (result.error) return result
      movements = result.data
      return { data: null, error: null }
    },
    () => void finish(row.key, 'Vuelve a estar como antes.', () => undoRemoveStock(householdId, movements)),
  )
}
