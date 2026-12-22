import { describe, expect, it } from 'vitest'
import { emptyFoodDraft, withStockProposal, type FoodDraft } from '@/lib/foods'
import { suggestCategory, suggestLocation } from '@/lib/foodDefaults'
import { isStapleName } from '@/lib/stockDefaults'
import { stockProposalNote } from '@/lib/stockProposalNote'

// Regresión de #138, de principio a fin: de los macros reales (USDA, por 100 g) a lo que se propone.
function propose(name: string, store: FoodDraft['store'], kcal: number, protein: number, carbs: number, fat: number): FoodDraft {
  const draft = { ...emptyFoodDraft(), name, store }
  const category = isStapleName(name) ? 'other' : (suggestCategory({ kcal, protein, carbs, fat }) ?? 'other')
  const location = suggestLocation(category, store) ?? 'pantry'
  return { ...draft, ...withStockProposal(draft, { category, location }) }
}

describe('propuestas para un alimento nuevo', () => {
  it('un tomate de frutería es «Otro» y «Hay o no hay»', () => {
    const tomato = propose('Tomate', 'greengrocer', 18, 0.9, 3.9, 0.2)
    expect(tomato).toMatchObject({ category: 'other', stockMode: 'presence', isStaple: false })
    expect(stockProposalNote(tomato)).toBe('Propuesto por su tienda: Hay o no hay.')
  })

  it('la patata sigue siendo «Hidrato»', () => {
    expect(propose('Patata', 'greengrocer', 77, 2, 17.5, 0.1)).toMatchObject({ category: 'carb', stockMode: 'weighed' })
  })

  it('el aceite y la pimienta son «Básico de despensa»', () => {
    for (const draft of [propose('Aceite de oliva', 'mercadona', 884, 0, 0, 100), propose('Pimienta negra', 'other', 251, 10.4, 64, 3.3)]) {
      expect(draft).toMatchObject({ category: 'other', isStaple: true })
      expect(stockProposalNote(draft)).toBe('Propuesto por su nombre: Básico de despensa.')
    }
  })

  it('pollo «Se pesa» y leche «Por envases»', () => {
    expect(stockProposalNote(propose('Pechuga de pollo', 'butcher', 110, 23, 0, 1.5))).toBe('Propuesto por su tipo: Se pesa.')
    expect(stockProposalNote(propose('Leche', 'mercadona', 46, 3.3, 4.8, 1.6))).toBe('Propuesto por su nombre: Por envases.')
  })

  it('reconoce los básicos sin confundirlos con otros nombres', () => {
    for (const name of ['Sal', 'sal marina', 'Aceite', 'Pimentón dulce', 'Canela en rama', 'Ajo en polvo', 'Curry']) expect(isStapleName(name)).toBe(true)
    for (const name of ['Salsa de soja', 'Salmón', 'Aceitunas', 'Pimiento rojo', 'Atún en aceite', 'Curry de pollo', 'Curry verde con verduras', 'Ajo', 'Cebolla seca de guiso']) expect(isStapleName(name)).toBe(false)
  })

  it('no pisa lo que la persona ha tocado ni cambia un alimento que ya existe', () => {
    const untouched = { ...emptyFoodDraft(), name: 'Aceite', isStapleTouched: true }
    expect(withStockProposal(untouched, {})).not.toHaveProperty('isStaple')
    expect(withStockProposal({ ...emptyFoodDraft(), id: 'f1', name: 'Aceite' }, {})).toEqual({})
    expect(stockProposalNote({ ...untouched, stockModeTouched: true })).toBeNull()
  })
})
