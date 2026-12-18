import { describe, expect, it } from 'vitest'
import { emptyFoodDraft, type FoodDraft } from '@/lib/foods'
import { portionUnitFitWarning } from './portionUnitFit'

const draft = (change: Partial<FoodDraft> = {}): FoodDraft => ({
  ...emptyFoodDraft(),
  category: 'protein',
  units: [{ key: 'u', name: 'ud', grams: '150' }],
  portionUnit: 'ud',
  ...change,
})

describe('portionUnitFitWarning', () => {
  it('avisa si dos unidades no caben en el tope de su tipo (contramuslo: 150 g y tope 250 g)', () => {
    expect(portionUnitFitWarning(draft({ mainKind: 'lean' }))).toContain('nunca pasará de 1 unidad')
  })

  it('no avisa si caben dos veces: con hueso, tope 300 g', () => {
    expect(portionUnitFitWarning(draft({ mainKind: 'bone_in' }))).toBeNull()
  })

  it('el máximo propio manda sobre el tipo', () => {
    expect(portionUnitFitWarning(draft({ mainKind: 'bone_in', maxServingG: '200' }))).toContain('tope de 200 g')
    expect(portionUnitFitWarning(draft({ mainKind: 'lean', maxServingG: '300' }))).toBeNull()
  })

  it('sin tipo usa el tope de la categoría (proteína 250 g, hidrato 150 g)', () => {
    expect(portionUnitFitWarning(draft())).toContain('tope de 250 g')
    expect(portionUnitFitWarning(draft({ category: 'carb', units: [{ key: 'u', name: 'ud', grams: '80' }] }))).toContain('tope de 150 g')
  })

  it('si la unidad sola ya supera el tope, lo dice distinto', () => {
    expect(portionUnitFitWarning(draft({ units: [{ key: 'u', name: 'ud', grams: '300' }], mainKind: 'lean' }))).toContain('no cabe ni en una unidad')
  })

  it('no avisa sin unidad de ración, con gramos vacíos o sin ser principal', () => {
    expect(portionUnitFitWarning(draft({ portionUnit: '' }))).toBeNull()
    expect(portionUnitFitWarning(draft({ units: [{ key: 'u', name: 'ud', grams: '' }] }))).toBeNull()
    expect(portionUnitFitWarning(draft({ category: 'other', mainKind: '' }))).toBeNull()
  })
})
