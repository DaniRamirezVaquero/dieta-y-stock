import { LOCATION_LABEL, type StorageLocation } from '@/lib/catalogLabels'
import type { Food } from '@/lib/foods'
import type { Result } from '@/lib/result'
import { clearStockThawed, moveStock, moveStockPart, moveStockRefrozen, type StockItem } from '@/lib/stock'
import { stockQuantityText } from '@/lib/stockView'
import type { MoveOptions } from './MoveControl'

const TO: Record<StorageLocation, string> = { fridge: 'a la nevera', pantry: 'a la despensa', freezer: 'al congelador' }
type Finish = (key: string, done: string, action: () => Promise<Result<null>>, onUndo?: () => void) => Promise<boolean>
const done = (error: { message: string } | null): Result<null> => (error ? { data: null, error } : { data: null, error: null })

type Move = {
  householdId: string
  item: StockItem
  food: Food | undefined
  name: string
  to: StorageLocation
  options: MoveOptions
}

// Mueve un envase (o una parte) y lo cuenta con «Deshacer». De una parte se deshace devolviendo el trozo movido, que
// queda como otro envase: ninguna RPC los vuelve a juntar.
export function moveWithUndo(finish: Finish, { householdId, item, food, name, to, options }: Move) {
  const { grams, thawed } = options
  const from = item.location
  let movedId = item.id
  const move = async (): Promise<Result<null>> => {
    if (thawed) {
      const { data, error } = await moveStockRefrozen(householdId, item.id, to, true, grams)
      if (data) movedId = data
      return done(error)
    }
    if (grams === undefined) return done((await moveStock(householdId, item.id, to)).error)
    const { data, error } = await moveStockPart(householdId, item.id, grams, to)
    if (data) movedId = data
    return done(error)
  }
  const undo = async (): Promise<Result<null>> => {
    // Deshacer quita también la marca de recongelado.
    const { error } = thawed ? await moveStockRefrozen(householdId, movedId, from, false) : await moveStock(householdId, movedId, from)
    if (error) return done(error)
    // Sacarlo del congelador al deshacer lo marcaría como descongelado sin haberlo estado.
    if (to === 'freezer' && !item.thawedOn) return done((await clearStockThawed(householdId, movedId)).error)
    return done(null)
  }
  const message =
    grams === undefined
      ? `${name}: ahora en ${LOCATION_LABEL[to].toLowerCase()}.`
      : `${name}: ${stockQuantityText({ ...item, quantity: grams }, food, true)} ${TO[to]}.`
  void finish(item.id, message, move, () => void finish(item.id, `${name}: vuelve a ${LOCATION_LABEL[from].toLowerCase()}.`, undo))
}
