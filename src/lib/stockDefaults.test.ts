import { describe, it, expect } from 'vitest'
import { proposeHomeDays, proposeOpenDays, proposeOpenedLocation, proposeStockMode, type StockDefaultsInput } from '@/lib/stockDefaults'

describe('stock defaults', () => {
  const cases: Array<{ input: StockDefaultsInput; mode: string; days: number | null }> = [
    { input: { name: 'Calabacín', category: 'other', store: 'greengrocer', location: 'fridge' }, mode: 'presence', days: 4 },
    { input: { name: 'Plátano', category: 'other', store: 'greengrocer', location: 'pantry' }, mode: 'presence', days: null },
    { input: { name: 'Patata', category: 'carb', store: 'greengrocer', location: 'pantry' }, mode: 'weighed', days: null },
    { input: { name: 'Pechuga de pollo', category: 'protein', store: 'butcher', location: 'fridge' }, mode: 'weighed', days: 2 },
    { input: { name: 'Jamón serrano', category: 'protein', store: 'mercadona', location: 'fridge', product: { approx: true } }, mode: 'by_pack', days: 4 },
    { input: { name: 'Pan de centeno', category: 'carb', store: 'mercadona', location: 'pantry' }, mode: 'by_pack', days: null },
    { input: { name: 'Leche desnatada', category: 'other', store: 'mercadona', location: 'pantry' }, mode: 'by_pack', days: null },
    { input: { name: 'Mayonesa', category: 'other', store: 'mercadona', location: 'fridge' }, mode: 'by_pack', days: null },
    { input: { name: 'Arroz', category: 'carb', store: 'mercadona', location: 'pantry' }, mode: 'weighed', days: null },
    { input: { name: 'Brócoli congelado', category: 'other', store: 'greengrocer', location: 'freezer' }, mode: 'weighed', days: null },
  ]

  it.each(cases)('$input.name proposes $mode and $days open days', ({ input, mode, days }) => {
    expect(proposeStockMode(input)).toBe(mode)
    expect(proposeOpenDays(input)).toBe(days)
  })

  it('uses presence and no open days for household items', () => {
    const input: StockDefaultsInput = { name: 'Leche', category: 'other', store: 'mercadona', location: 'fridge', household: true }
    expect(proposeStockMode(input)).toBe('presence')
    expect(proposeOpenDays(input)).toBeNull()
  })

  it('matches bread as a whole word without matching panceta or panadería', () => {
    const base: StockDefaultsInput = { name: 'Panceta', category: 'protein', store: 'mercadona', location: 'pantry' }
    expect(proposeStockMode(base)).toBe('weighed')
    expect(proposeStockMode({ ...base, name: 'Pan', category: 'other' })).toBe('by_pack')
    expect(proposeStockMode({ ...base, name: 'Panadería', category: 'other' })).toBe('weighed')
  })

  it.each(['Leche Puleva Omega 3', 'Bebida de avena', 'Nata para cocinar', 'Tomate frito', 'Salsa de soja'])(
    'propone nevera al abrir %s',
    (name) => {
      expect(proposeOpenedLocation({ name, category: 'other', store: 'mercadona', location: 'pantry' })).toBe('fridge')
    },
  )

  it('no propone nevera para leche ya refrigerada ni para pan de leche o yogur', () => {
    expect(proposeOpenedLocation({ name: 'Leche fresca', category: 'other', store: 'mercadona', location: 'fridge' })).toBeNull()
    expect(proposeOpenedLocation({ name: 'Pan de leche', category: 'other', store: 'mercadona', location: 'pantry' })).toBeNull()
    expect(proposeOpenedLocation({ name: 'Yogur natural', category: 'other', store: 'mercadona', location: 'pantry' })).toBeNull()
  })

  it('no propone nevera para productos de la casa', () => {
    expect(proposeOpenedLocation({ name: 'Leche', category: 'other', store: 'mercadona', location: 'pantry', household: true })).toBeNull()
  })
})

describe('proposeHomeDays', () => {
  const days = (name: string, over: object = {}) =>
    proposeHomeDays({ name, category: 'other', store: 'greengrocer', location: 'fridge', ...over })

  it('da días por alimento y, si no lo conoce, una semana', () => {
    expect([days('Lechuga romana'), days('Tomates cherry'), days('Cebolla', { location: 'pantry' }), days('Plátanos')]).toEqual([4, 7, 30, 5])
    expect(days('Mango')).toBe(7)
  })

  it('no propone nada a lo congelado, lo de despensa de otra tienda ni lo de casa', () => {
    expect(days('Espinacas', { location: 'freezer' })).toBeNull()
    expect(days('Tomate frito', { store: 'mercadona', location: 'pantry' })).toBeNull()
    expect(days('Lejía', { household: true })).toBeNull()
  })
})
