import { LOCATION_LABEL, type StorageLocation } from '@/lib/catalogLabels'
import type { Food } from '@/lib/foods'
import type { Result } from '@/lib/result'
import { keepStockScraps } from '@/lib/stockScraps'
import { clearStockThawed, moveStock, moveStockPart, moveStockRefrozen, type StockItem } from '@/lib/stock'
import { takeFrom } from '@/lib/stockRows'
import { stockQuantityText } from '@/lib/stockView'
import type { MoveOptions } from './MoveControl'

const TO: Record<StorageLocation, string> = { fridge: 'a la nevera', pantry: 'a la despensa', freezer: 'al congelador' }
type Finish = (key: string, done: string | (() => string), action: () => Promise<Result<null>>, onUndo?: () => void) => Promise<boolean>
const done = (error: { message: string } | null): Result<null> => (error ? { data: null, error } : { data: null, error: null })

type Move = {
  householdId: string
  // Los envases de la fila: con varios iguales, lo que se mueve se reparte entre ellos (#362).
  items: StockItem[]
  food: Food | undefined
  name: string
  to: StorageLocation
  options: MoveOptions
}

// Mueve un envase, una fila de iguales o una parte, y lo cuenta con «Deshacer». De una parte se deshace devolviendo el
// trozo movido, que queda como otro envase: ninguna RPC los vuelve a juntar.
export function moveWithUndo(finish: Finish, { householdId, items, food, name, to, options }: Move) {
  const { grams, thawed, keep } = options
  const [first] = items
  const from = first.location
  const total = items.reduce((sum, item) => sum + item.quantity, 0)
  const parts = takeFrom(items, grams ?? total)
  const moved: string[] = []
  let stillThawed = false
  const move = async (): Promise<Result<null>> => {
    for (const { item, quantity, all } of parts) {
      const whole = grams === undefined || all
      if (thawed) {
        const { data, error } = await moveStockRefrozen(householdId, item.id, to, true, whole ? undefined : quantity)
        if (error) return done(error)
        moved.push(data ?? item.id)
      } else if (whole) {
        const { error } = await moveStock(householdId, item.id, to)
        if (error) return done(error)
        moved.push(item.id)
      } else {
        const { data, error } = await moveStockPart(householdId, item.id, quantity, to)
        if (error) return done(error)
        moved.push(data ?? item.id)
        // Si no se puede recordar, se preguntará en «Pendientes»: el movimiento ya está hecho.
        if (keep) await keepStockScraps(householdId, [item.id])
      }
    }
    return done(null)
  }
  const undo = async (): Promise<Result<null>> => {
    for (const id of moved) {
      // Deshacer quita también la marca de recongelado.
      const { error } = thawed ? await moveStockRefrozen(householdId, id, from, false) : await moveStock(householdId, id, from)
      if (error) return done(error)
      // Sacarlo del congelador al deshacer lo marcaría como descongelado sin haberlo estado.
      // Si falla solo esto, ya ha vuelto: se cuenta como hecho (y se recarga) diciendo lo que ha quedado.
      if (to === 'freezer') stillThawed = (await clearStockThawed(householdId, id)).error !== null || stillThawed
    }
    return done(null)
  }
  const message =
    grams === undefined
      ? `${name}: ahora en ${LOCATION_LABEL[to].toLowerCase()}.`
      : `${name}: ${stockQuantityText({ ...first, quantity: grams }, food, true)} ${TO[to]}.`
  const back = () => {
    const where = `${name}: vuelve a ${LOCATION_LABEL[from].toLowerCase()}`
    void finish(first.id, () => (stillThawed ? `${where}, marcado como descongelado. Quítalo en la ficha del envase.` : `${where}.`), undo)
  }
  // Recongelar lo descongelado no se deshace: al volver del congelador ganaría dos días de plazo que no tiene.
  void finish(first.id, message, move, to === 'freezer' && items.some((item) => item.thawedOn) ? undefined : back)
}
