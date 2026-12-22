import { describe, expect, it } from 'vitest'
import { emptyFoodDraft, validateFoodDraft, type FoodDraft } from '@/lib/foods'
import { makeProduct } from '@/test/productFixtures'
import { envaseChange, envaseLine, envaseUnit } from './foodEnvase'

const milk = (change: Partial<FoodDraft> = {}): FoodDraft => ({
  ...emptyFoodDraft(),
  name: 'Leche',
  kcal: '46',
  protein: '3,3',
  carbs: '4,8',
  fat: '1,6',
  stockMode: 'by_pack',
  ...change,
})
const write = (draft: FoodDraft, patch: { name?: string; grams?: string }): FoodDraft => ({ ...draft, ...envaseChange(draft, patch) })
const errorOf = (draft: FoodDraft) => validateFoodDraft(draft).error
const savedFood = (draft: FoodDraft) => validateFoodDraft(draft).data?.food as Record<string, unknown>

describe('envase de un alimento «Por envases»', () => {
  it('es obligatorio en un alimento nuevo y señala lo que falta', () => {
    expect(errorOf(milk())).toEqual({ message: 'Falta cómo se llama el envase.', field: 'packName' })
    expect(errorOf(write(milk(), { name: 'brick' }))).toEqual({ message: 'Falta cuántos gramos trae el envase.', field: 'packGrams' })
    expect(errorOf(write(milk(), { grams: '1000' }))?.field).toBe('packName')
    expect(errorOf(write(write(milk(), { name: 'brick' }), { grams: '0' }))?.field).toBe('packGrams')
  })

  it('escrito entero, se guarda como unidad de compra', () => {
    const draft = write(write(milk({ purchaseStepG: '500' }), { name: 'brick' }), { grams: '1000' })
    expect(savedFood(draft)).toMatchObject({ purchase_unit: 'brick', purchase_step_g: null })
    expect(validateFoodDraft(draft).data?.units).toEqual([{ name: 'brick', grams: 1000 }])
  })

  it('en un alimento que ya existe no impide guardar, salvo que quede a medias', () => {
    expect(errorOf(milk({ id: 'f1' }))).toBeNull()
    expect(errorOf(write(milk({ id: 'f1' }), { name: 'brick' }))?.field).toBe('packGrams')
  })

  it('con otro modo o básico, lo que quedó a medias se descarta', () => {
    const half = write(milk(), { name: 'brick' })
    for (const draft of [{ ...half, stockMode: 'weighed' as const }, { ...half, isStaple: true }]) {
      expect(savedFood(draft)).toMatchObject({ purchase_unit: null })
      expect(validateFoodDraft(draft).data?.units).toEqual([])
    }
  })

  it('adopta una unidad que ya existe con los mismos gramos, y avisa si no coinciden', () => {
    const existing = milk({ units: [{ key: 'a', id: 'a', name: 'Brick', grams: '1000' }] })
    const same = write(write(existing, { name: 'brick' }), { grams: '1000' })
    expect(savedFood(same)).toMatchObject({ purchase_unit: 'Brick' })
    expect(validateFoodDraft(same).data?.units).toEqual([{ id: 'a', name: 'Brick', grams: 1000 }])
    expect(errorOf(write(write(existing, { name: 'brick' }), { grams: '500' }))).toMatchObject({ field: 'packName' })
  })

  it('el envase escrito manda aunque luego se pida en gramos o al peso', () => {
    const typed = write(write(milk(), { name: 'brick' }), { grams: '1000' })
    for (const change of [{ purchaseUnit: '' }, { purchaseUnit: '', purchaseStepG: '100' }]) {
      expect(savedFood({ ...typed, ...change })).toMatchObject({ purchase_unit: 'brick', purchase_step_g: null })
    }
  })

  it('al importar una dieta es opcional', () => {
    expect(validateFoodDraft(milk(), { envaseOptional: true }).error).toBeNull()
  })

  it('mientras se escribe sigue siendo el mismo campo, y renombrarlo arrastra la ración', () => {
    const typed = write(write(milk(), { name: 'br' }), { name: 'brick' })
    expect(typed.units).toHaveLength(1)
    const renamed = write({ ...typed, portionUnit: 'brick' }, { name: 'brik' })
    expect(renamed.portionUnit).toBe('brik')
    expect(envaseUnit(renamed)?.name).toBe('brik')
    expect(envaseLine(write(typed, { grams: '1000' }))).toBeNull()
  })

  it('ya puesto se enseña como frase, diciendo si viene de Mercadona', () => {
    const units = [{ key: 'a', name: 'Brick', grams: '1000' }]
    expect(envaseLine(milk({ units, purchaseUnit: 'Brick' }))).toBe('Un envase: brick de 1000 g')
    const product = { ...makeProduct('1', 'Leche'), packaging: 'Brick', sizeFormat: 'l' as const, unitSize: 1, drainedWeight: null }
    expect(envaseLine(milk({ units, purchaseUnit: 'Brick', mercadonaProduct: product }))).toBe('Un envase: brick de 1000 g, de Mercadona')
  })
})
