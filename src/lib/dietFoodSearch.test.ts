import { describe, expect, it, vi } from 'vitest'
import type { ImportDraft, NewFood } from '@/lib/dietImport'
import type { FoodCandidate } from '@/lib/foodSearch'
import { foodKey } from '@/lib/foodNames'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

import { searchDraftMacros, searchTargets } from './dietFoodSearch'

const macros = { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2 }
const usda = (name: string): FoodCandidate => ({ source: 'usda', name, macros })
const food = (id: string, name: string, over: Partial<NewFood> = {}): NewFood =>
  ({ id, name, kcal: '', protein: '', carbs: '', fat: '', units: [], replacement: null, origin: 'missing', ...over }) as NewFood

vi.mock('@/lib/dietProblems', () => ({ usedNewFoods: (draft: { newFoods: NewFood[] }) => draft.newFoods }))
const draftOf = (...newFoods: NewFood[]) => ({ newFoods }) as unknown as ImportDraft

describe('searchTargets', () => {
  it('solo los alimentos nuevos sin macros y sin cambiar por otro', () => {
    const targets = searchTargets(
      draftOf(food('a', 'Manzana'), food('b', 'Pera', { kcal: '50' }), food('c', 'Kiwi', { replacement: { foodId: 'x', itemKeys: [], ingredientKeys: [], units: {} } })),
    )
    expect(targets.map((target) => target.id)).toEqual(['a'])
  })
  it('limita el número de búsquedas por importación', () => {
    const many = Array.from({ length: 30 }, (_v, i) => food(`f${i}`, `Alimento ${i}`))
    expect(searchTargets(draftOf(...many))).toHaveLength(12)
  })
})

describe('searchDraftMacros', () => {
  it('devuelve los macros de los resultados claros, por clave de alimento, y salta los dudosos o vacíos', async () => {
    const lookup = vi.fn(async (name: string) => {
      if (name === 'Manzana') return { data: [usda('Manzana')], error: null }
      if (name === 'Pera') return { data: [{ source: 'off' as const, name: 'Compota de pera y mango con cereales', macros }], error: null }
      return { data: [], error: null }
    })
    const found = await searchDraftMacros(draftOf(food('a', 'Manzana'), food('b', 'Pera'), food('c', 'Xyzzy')), lookup)
    expect([...found.keys()]).toEqual([foodKey('Manzana')])
    expect(found.get(foodKey('Manzana'))).toEqual({ macros, unitGrams: new Map() })
    expect(lookup).toHaveBeenCalledTimes(3)
  })
  it('no repite los ya buscados', async () => {
    const lookup = vi.fn(async () => ({ data: [], error: null }))
    await searchDraftMacros(draftOf(food('a', 'Manzana'), food('b', 'Pera')), lookup, new Set(['a']))
    expect(lookup).toHaveBeenCalledTimes(1)
    expect(lookup).toHaveBeenCalledWith('Pera')
  })
  it('un fallo de una búsqueda no tumba las demás', async () => {
    const lookup = vi.fn(async (name: string) =>
      name === 'Manzana' ? { data: null, error: { message: 'x' } } : { data: [usda('Pera')], error: null },
    )
    const found = await searchDraftMacros(draftOf(food('a', 'Manzana'), food('b', 'Pera')), lookup)
    expect([...found.keys()]).toEqual([foodKey('Pera')])
  })
})
