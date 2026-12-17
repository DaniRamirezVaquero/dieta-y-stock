import { describe, expect, it } from 'vitest'
import { emptyFoodDraft, type FoodDraft } from '@/lib/foods'
import { foodSettingsSummary } from './foodSettingsSummary'

const draft = (change: Partial<FoodDraft> = {}): FoodDraft => ({ ...emptyFoodDraft(), ...change })

describe('foodSettingsSummary', () => {
  it('resume lo de siempre: conservación, cómo se gasta, redondeo y compra', () => {
    expect(foodSettingsSummary(draft())).toBe('Se congela · Se pesa · redondeo 10 g · se compra por gramos')
  })

  it('añade «se usa sin descongelar» solo si no se descongela y no es «hay / no hay»', () => {
    expect(foodSettingsSummary(draft({ thawNeeded: false }))).toContain('Se pesa · se usa sin descongelar · redondeo')
    expect(foodSettingsSummary(draft({ thawNeeded: true }))).not.toContain('sin descongelar')
    expect(foodSettingsSummary(draft({ thawNeeded: false, stockMode: 'presence' }))).not.toContain('sin descongelar')
  })

  it('añade «abierto dura» solo si el alimento se estropea abierto', () => {
    expect(foodSettingsSummary(draft({ openDays: '4' }))).toBe('Se congela · Se pesa · abierto dura 4 días · redondeo 10 g · se compra por gramos')
    expect(foodSettingsSummary(draft({ openDays: '1' }))).toContain('abierto dura 1 día ·')
    expect(foodSettingsSummary(draft({ openDays: '4', stockMode: 'presence' }))).not.toContain('abierto dura')
  })

  it('añade «abierto va a» con el artículo del sitio, salvo en «hay / no hay»', () => {
    expect(foodSettingsSummary(draft({ openedLocation: 'fridge' }))).toContain('Se pesa · abierto va a la nevera · redondeo')
    expect(foodSettingsSummary(draft({ openedLocation: 'freezer' }))).toContain('abierto va a el congelador')
    expect(foodSettingsSummary(draft({ openedLocation: '' }))).not.toContain('abierto va a')
    expect(foodSettingsSummary(draft({ openedLocation: 'fridge', stockMode: 'presence' }))).not.toContain('abierto va a')
  })

  it('usa el redondeo propio, o la unidad de ración si la hay', () => {
    expect(foodSettingsSummary(draft({ portionStepG: '25' }))).toContain('redondeo 25 g')
    expect(foodSettingsSummary(draft({ portionStepG: '25', portionUnit: 'huevo' }))).toContain('ración en huevo')
  })

  it('el redondeo por defecto depende del tipo', () => {
    expect(foodSettingsSummary(draft({ category: 'protein' }))).toContain('redondeo 25 g')
  })

  it('añade básico, máximo por ración (solo proteína), unidad de compra y unidades caseras', () => {
    const text = foodSettingsSummary(
      draft({
        category: 'protein',
        isStaple: true,
        maxServingG: '250',
        purchaseUnit: 'lata',
        units: [
          { key: 'a', name: 'lata', grams: '80' },
          { key: 'b', name: 'loncha', grams: '' },
          { key: 'c', name: '', grams: '5' },
        ],
      }),
    )
    expect(text).toBe('Básico de despensa · Se congela · Se pesa · máx. 250 g por ración · redondeo 25 g · se compra por lata · unidades: lata 80 g, loncha')
    expect(foodSettingsSummary(draft({ category: 'carb', maxServingG: '250' }))).not.toContain('máx.')
  })
})
