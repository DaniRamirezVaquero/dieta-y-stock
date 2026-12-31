import { describe, expect, it } from 'vitest'
import { emptyFoodDraft, type FoodDraft } from '@/lib/foods'
import { foodSettingsSummary } from './foodSettingsSummary'

const summary = (change: Partial<FoodDraft> = {}) => foodSettingsSummary({ ...emptyFoodDraft(), ...change })

describe('foodSettingsSummary', () => {
  it('un alimento en blanco', () => {
    expect(summary()).toEqual({
      keep: 'Aguanta',
      open: 'No caduca · no se mueve',
      units: 'Ninguna',
      portion: 'En gramos, de 10 en 10',
      purchase: 'Por gramos, lo calcula la app',
    })
  })

  it('conservar: «Se congela» fuera de despensa, sin descongelar o rendimiento', () => {
    expect(summary({ location: 'fridge' }).keep).toBe('Se congela')
    expect(summary({ keeping: 'weekly' }).keep).toBe('En su semana')
    expect(summary({ location: 'freezer', thawNeeded: false }).keep).toBe('Se congela · sin descongelar')
    expect(summary({ location: 'freezer', thawYieldPct: '72' }).keep).toBe('Se congela · rinde 72 %')
    expect(summary({ thawNeeded: false, stockMode: 'presence' }).keep).toBe('Aguanta')
  })

  it('al abrirlo: días y a dónde pasa', () => {
    expect(summary({ openDays: '4', openedLocation: 'fridge' }).open).toBe('Dura 4 días · pasa a la nevera')
    expect(summary({ openDays: '1', openedLocation: 'freezer' }).open).toBe('Dura 1 día · pasa al congelador')
    expect(summary({ openExpires: true }).open).toBe('Faltan los días · no se mueve')
  })

  it('lo que no se abre, por marca o por formato', () => {
    expect(summary({ opens: false, purchaseUnit: 'Malla' }).open).toBe('No es un envase que se abra')
    expect(summary({ purchaseStepG: '500' }).open).toBe('No es un envase que se abra')
    expect(summary({ purchaseStepG: '500', opens: true }).open).toBe('No caduca · no se mueve')
  })

  it('unidades con sus gramos, sin las filas sin nombre', () => {
    const units = [
      { key: 'a', name: 'lata', grams: '80' },
      { key: 'b', name: 'loncha', grams: '' },
      { key: 'c', name: '', grams: '5' },
    ]
    expect(summary({ units }).units).toBe('lata 80 g · loncha')
  })

  it('ración: paso propio o por tipo, unidad, y máximo o rango del tipo', () => {
    expect(summary({ portionStepG: '25' }).portion).toBe('En gramos, de 25 en 25')
    expect(summary({ category: 'protein' }).portion).toBe('En gramos, de 25 en 25')
    expect(summary({ portionStepG: '25', portionUnit: 'huevo' }).portion).toBe('En huevo')
    expect(summary({ category: 'protein', maxServingG: '250' }).portion).toContain('máx. 250 g')
    expect(summary({ category: 'carb', mainKind: 'bread' }).portion).toContain('30–80 g')
    expect(summary({ category: 'carb', maxServingG: '250' }).portion).not.toContain('máx.')
  })

  it('compra: por unidad (con las sueltas) o por gramos de tanto en tanto', () => {
    expect(summary({ purchaseUnit: 'pack', openUnit: 'lata' }).purchase).toBe('Por pack · dentro, lata')
    expect(summary({ purchaseStepG: '500' }).purchase).toBe('Por gramos, de 500 en 500')
  })
})
