import { describe, expect, it } from 'vitest'
import { emptyFoodDraft, validateFoodDraft, type FoodDraft } from './foods'
import { isCountableUnitName, presetUnitChange, presetUnitLine, usesUnitsPreset } from './foodUnitsPreset'

const bread = (change: Partial<FoodDraft> = {}): FoodDraft => ({
  ...emptyFoodDraft(),
  name: 'Pan de molde',
  kcal: '250',
  protein: '8',
  carbs: '45',
  fat: '3',
  stockMode: 'weighed',
  usageChoice: 'units',
  units: [{ key: 'p', name: 'Paquete', grams: '450' }],
  purchaseUnit: 'Paquete',
  ...change,
})
const write = (draft: FoodDraft, patch: { name?: string; grams?: string }): FoodDraft => ({
  ...draft,
  ...presetUnitChange(draft, patch),
})
const errorOf = (draft: FoodDraft) => validateFoodDraft(draft).error
const saved = (draft: FoodDraft) => validateFoodDraft(draft).data

describe('preset «Por unidades»', () => {
  it('pide nombre y gramos, y guarda weighed con ración por unidad sin tocar la compra', () => {
    expect(errorOf(bread())).toEqual({ message: 'Falta cómo se llama la unidad.', field: 'unitName' })
    expect(errorOf(write(bread(), { name: 'rebanada' }))).toEqual({
      message: 'Falta cuántos gramos pesa la unidad.',
      field: 'unitGrams',
    })
    const draft = write(write(bread({ portionStepG: '10' }), { name: 'rebanada' }), { grams: '30' })
    expect(saved(draft)?.food).toMatchObject({
      stock_mode: 'weighed',
      portion_unit: 'rebanada',
      portion_step_g: null,
      purchase_unit: 'Paquete',
    })
    expect(saved(draft)?.units).toEqual([
      { name: 'Paquete', grams: 450 },
      { name: 'rebanada', grams: 30 },
    ])
  })

  it('adopta una unidad existente y avisa si el nombre ya pesa otra cosa', () => {
    const existing = bread({ units: [{ key: 'p', name: 'Paquete', grams: '450' }, { key: 'a', id: 'a', name: 'Rebanada', grams: '30' }] })
    const same = write(write(existing, { name: 'rebanada' }), { grams: '30' })
    expect(saved(same)?.units).toEqual([{ name: 'Paquete', grams: 450 }, { id: 'a', name: 'Rebanada', grams: 30 }])
    expect(errorOf(write(write(existing, { name: 'rebanada' }), { grams: '40' }))?.field).toBe('unitName')
  })

  it('lo escrito a medias se descarta al cambiar de opción y no roba el foco', () => {
    const half = write(bread(), { name: 'rebanada' })
    for (const draft of [
      { ...half, usageChoice: 'weighed' as const },
      { ...half, stockMode: 'by_pack' as const },
      { ...half, isStaple: true },
    ]) {
      expect(errorOf(draft)).toBeNull()
      expect(saved(draft)?.units).toEqual([{ name: 'Paquete', grams: 450 }])
    }
  })

  it('al reabrir manda el nombre contable, sin acentos ni mayúsculas', () => {
    for (const name of ['Rebanada', 'huevo', 'Tortilla', 'loncha', 'Ud', 'Cápsula', 'porción']) {
      expect(isCountableUnitName(name)).toBe(true)
      expect(usesUnitsPreset(bread({ usageChoice: undefined, portionUnit: name }))).toBe(true)
    }
    for (const name of ['vaso', 'cacito', 'cucharada', 'puñado', 'taza', '']) {
      expect(isCountableUnitName(name)).toBe(false)
      expect(usesUnitsPreset(bread({ usageChoice: undefined, portionUnit: name }))).toBe(false)
    }
    expect(usesUnitsPreset(bread({ usageChoice: 'weighed', portionUnit: 'rebanada' }))).toBe(false)
    expect(usesUnitsPreset(bread({ stockMode: 'by_pack', portionUnit: 'loncha' }))).toBe(false)
  })

  it('ya puesta se enseña como frase y renombrarla arrastra compra y suelta', () => {
    const draft = bread({
      usageChoice: undefined,
      portionUnit: 'Rebanada',
      units: [{ key: 'a', name: 'Rebanada', grams: '30' }],
    })
    expect(presetUnitLine(draft)).toBe('Una unidad: rebanada de 30 g')
    const renamed = write({ ...draft, purchaseUnit: 'Rebanada', openUnit: 'Rebanada' }, { name: 'loncha' })
    expect(renamed).toMatchObject({ portionUnit: 'loncha', purchaseUnit: 'loncha', openUnit: 'loncha' })
  })
})
