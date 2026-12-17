import { describe, expect, it } from 'vitest'
import { newStockPath } from './paths'

describe('newStockPath', () => {
  it('sin alimento va a «Añadir al stock»', () => {
    expect(newStockPath()).toBe('/stock/nuevo')
  })

  it('con alimento lo lleva en ?alimento=', () => {
    expect(newStockPath('f1')).toBe('/stock/nuevo?alimento=f1')
  })
})
