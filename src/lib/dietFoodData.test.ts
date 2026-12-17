import { describe, expect, it } from 'vitest'
import { applyDraftData, dataRequests, dataTargets, targetCounts } from '@/lib/dietFoodData'
import type { ImportDraft, NewFood } from '@/lib/dietImport'
import { findProblems } from '@/lib/dietProblems'
import { CATALOG } from '@/lib/dietTestKit'
import { emptyFoodDraft } from '@/lib/foods'

const newFood = (id: string, name: string, change: Partial<NewFood> = {}): NewFood => ({
  ...emptyFoodDraft(),
  id,
  name,
  origin: 'missing',
  replacement: null,
  ...change,
})
const REPLACED = { foodId: 'z' } as unknown as NewFood['replacement']

// Un borrador mínimo donde un elemento usa cada alimento nuevo.
function draftWith(foods: NewFood[]): ImportDraft {
  const items = foods.map((food, index) => ({ key: `i${index}`, target: { kind: 'food', id: food.id }, amount: 100, unitName: null }))
  return {
    name: 'D',
    startsOn: '2026-01-01',
    firstMeal: 'lunch',
    rotationWeeks: 1,
    reusedDishIds: [],
    newUnits: [],
    newDishes: [],
    newFoods: foods,
    slots: [{ meal: 'lunch', week: null, isFree: false, options: [{ key: 'o', name: '', description: '', items }] }],
  } as unknown as ImportDraft
}

describe('dataTargets', () => {
  it('solo los usados, sin cambiar por otro y con algo vacío', () => {
    const draft = draftWith([
      newFood('a', 'Kéfir'),
      newFood('b', 'Pan', { kcal: '1', protein: '1', carbs: '1', fat: '1' }),
      newFood('c', 'Leche', { replacement: REPLACED }),
      newFood('d', 'Té', { units: [{ key: 'k', name: 'taza', grams: '' }], kcal: '1', protein: '0', carbs: '0', fat: '0' }),
    ])
    expect(dataTargets(draft).map((food) => food.id)).toEqual(['a', 'd'])
    expect(dataRequests(draft, CATALOG)).toEqual([
      { name: 'Kéfir', units: [] },
      { name: 'Té', units: ['taza'] },
    ])
    expect(targetCounts(draft, CATALOG)).toEqual({ foods: 1, units: 1 })
  })
})

describe('applyDraftData', () => {
  const data = new Map([['kefir', { macros: { kcal: 61, protein: 3.3, carbs: 4, fat: 3.5 }, unitGrams: new Map<string, number>() }]])
  it('rellena el objetivo y respeta lo editado entre medias', () => {
    const base = draftWith([newFood('a', 'Kéfir')])
    const edited = { ...base, newFoods: [{ ...base.newFoods[0], fat: '2' }] }
    expect(applyDraftData(edited, data, CATALOG)).toEqual({ draft: edited, macros: 0, units: 0, filled: [] })
    const result = applyDraftData(base, data, CATALOG)
    expect(result.macros).toBe(1)
    expect(result.filled).toEqual(['a'])
    expect(result.draft.newFoods[0].kcal).toBe('61')
  })
  it('no toca alimentos cambiados por otro', () => {
    const base = draftWith([newFood('a', 'Kéfir', { replacement: REPLACED })])
    expect(applyDraftData(base, data, CATALOG).draft).toBe(base)
  })
})

describe('unidades que un alimento no tiene', () => {
  const withItem = (id: string, unitName: string, foods: NewFood[] = []): ImportDraft => {
    const draft = draftWith(foods)
    const items = [{ key: 'u', target: { kind: 'food', id }, amount: 1, unitName }]
    return { ...draft, slots: [{ ...draft.slots[0], options: [{ key: 'o', name: '', description: '', items }] }] } as unknown as ImportDraft
  }
  const grams = (key: string) => new Map([[key, { macros: null, unitGrams: new Map([['punado', 30]]) }]])

  it('se piden y, al llegar los gramos, se añaden a un alimento del catálogo', () => {
    const draft = withItem('f-tomate', 'puñado')
    expect(dataRequests(draft, CATALOG)).toEqual([{ name: 'Tomate', units: ['puñado'] }])
    expect(targetCounts(draft, CATALOG)).toEqual({ foods: 0, units: 1 })
    const result = applyDraftData(draft, grams('tomate'), CATALOG)
    expect(result.units).toBe(1)
    expect(result.draft.newUnits).toEqual([expect.objectContaining({ foodId: 'f-tomate', name: 'puñado', grams: 30 })])
    expect(findProblems(result.draft, CATALOG)).toEqual([])
  })

  it('en un alimento nuevo se suman a lo que ya le faltaba', () => {
    const draft = withItem('a', 'puñado', [newFood('a', 'Kéfir')])
    expect(dataRequests(draft, CATALOG)).toEqual([{ name: 'Kéfir', units: ['puñado'] }])
    const result = applyDraftData(draft, grams('kefir'), CATALOG)
    expect(result.filled).toEqual(['a'])
    expect(result.draft.newFoods[0].units).toEqual([expect.objectContaining({ name: 'puñado', grams: '30' })])
  })

  it('sin gramos en la respuesta el aviso sigue', () => {
    const draft = withItem('f-tomate', 'puñado')
    expect(applyDraftData(draft, grams('otro'), CATALOG).draft).toBe(draft)
  })
})
