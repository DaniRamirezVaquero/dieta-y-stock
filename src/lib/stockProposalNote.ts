import { STOCK_MODE_LABEL } from '@/lib/catalogLabels'
import type { FoodDraft } from '@/lib/foods'
import { proposeStaple, proposeStockMode, type StockDefaultsInput } from '@/lib/stockDefaults'

// Por qué se propone ese modo; null si es el de partida y no hay nada que explicar.
function reason(input: StockDefaultsInput, mode: FoodDraft['stockMode']): string | null {
  if (input.product?.approx) return 'su producto'
  if (mode === 'presence') return 'su tienda'
  if (mode === 'by_pack') return 'su nombre'
  return input.category === 'protein' || input.category === 'carb' ? 'su tipo' : null
}

// «Propuesto por su tienda: Hay o no hay.» bajo los modos de un alimento nuevo, mientras la persona no haya elegido.
export function stockProposalNote(draft: FoodDraft): string | null {
  if (draft.id !== undefined || draft.name.trim() === '') return null
  const input = {
    name: draft.name,
    category: draft.category,
    store: draft.store,
    location: draft.location,
    product: draft.mercadonaProduct,
  }
  if (draft.isStaple) {
    return !draft.isStapleTouched && proposeStaple(input) ? 'Propuesto por su nombre: Básico de despensa.' : null
  }
  if (draft.stockModeTouched || draft.stockMode !== proposeStockMode(input)) return null
  const why = reason(input, draft.stockMode)
  return why && `Propuesto por ${why}: ${STOCK_MODE_LABEL[draft.stockMode]}.`
}
