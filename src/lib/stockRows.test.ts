import { describe, expect, it } from 'vitest'
import { FOODS } from '@/test/dayFixtures'
import type { Food } from '@/lib/foods'
import type { StockItem } from '@/lib/stock'
import { elsewhereText, envelopesText, breakdownText, groupAt } from './stockPlaces'
import { onlyWholeEnvelopes, packsGrams, rowName, stockRowGroups, takeFrom } from './stockRows'
import { groupByFood } from './stockView'

const leche: Food = { ...FOODS.pollo, id: 'leche', name: 'Leche', stockMode: 'by_pack', units: [{ id: 'u', name: 'Brik', grams: 1000 }], purchaseUnitId: 'u', purchaseStepG: null, portionUnitId: null, openUnitId: null }
const item = (id: string, extra: Partial<StockItem> = {}): StockItem => ({
  id, foodId: 'leche', dishId: null, location: 'pantry', openedOn: null, listWeek: null, createdAt: '2026-01-01', quantity: 1000, ...extra,
})
const groupOf = (items: StockItem[]) => groupByFood(items, new Map([[leche.id, leche]]))[0]

describe('envases iguales, juntos', () => {
  it('junta cerrados del mismo sitio y peso, y los lotes de paquetes exactos', () => {
    const rows = stockRowGroups([item('a', { quantity: 5000 }), item('b'), item('c', { location: 'fridge' })], leche)
    expect(rows.map((row) => rowName(row, leche))).toEqual(['6 briks cerrados', 'Cerrado'])
    expect(rows[0].per).toBe(1000)
  })

  it('no junta abiertos, descongelados, recongelados, paquetes numerados ni un lote que no cuadra', () => {
    const rows = stockRowGroups(
      [
        item('a', { openedOn: '2026-01-01' }),
        item('b', { thawedOn: '2026-01-01' }),
        item('c', { refrozen: true }),
        item('d', { pack: { no: 1, mealDate: null, meal: null, cut: null } }),
        item('e', { quantity: 2500 }),
        item('f'),
      ],
      leche,
    )
    expect(rows).toHaveLength(6)
    expect(rows[4].count).toBeNull()
  })

  it('reparte primero paquetes enteros y el resto del siguiente', () => {
    const [row] = stockRowGroups([item('a'), item('b'), item('c')], leche)
    expect(takeFrom(row.items, 1400).map(({ item, quantity, all }) => [item.id, quantity, all])).toEqual([['a', 1000, true], ['b', 400, false]])
    expect(onlyWholeEnvelopes(takeFrom(row.items, 2000), row.per)).toBe(true)
    expect(onlyWholeEnvelopes(takeFrom(row.items, 1400), row.per)).toBe(false)
    expect(packsGrams(row, 2)).toBe(2000)
  })

  it('de un lote, sacar paquetes enteros se puede deshacer', () => {
    const [row] = stockRowGroups([item('a', { quantity: 6000 })], leche)
    expect(onlyWholeEnvelopes(takeFrom(row.items, packsGrams(row, 1)), row.per)).toBe(true)
  })
})

describe('textos de la fila de la lista', () => {
  const items = [item('a', { openedOn: '2026-01-01' }), item('b', { quantity: 2000 }), item('c', { location: 'fridge' })]

  it('cuenta los envases del sitio y dice lo que hay en otro', () => {
    const group = groupOf(items)
    expect(envelopesText(groupAt(group, 'pantry'))).toBe('1 abierto · 2 cerrados · a ojo')
    expect(elsewhereText(group, 'pantry')?.text).toBe('y 1 brik en la nevera')
    expect(elsewhereText(groupOf([item('a')]), 'pantry')).toBeNull()
  })

  it('buscando desglosa por sitio; con uno solo dice sus envases', () => {
    expect(breakdownText(groupOf(items))).toBe('Nevera 1 brik · Despensa 3 briks')
    expect(breakdownText(groupOf([item('a'), item('b')]))).toBe('Despensa · 2 cerrados · a ojo')
  })

  it('paquetes numerados y lotes sin número', () => {
    const numbered = [2, 1].map((no) => item(`p${no}`, { pack: { no, mealDate: null, meal: null, cut: null } }))
    expect(envelopesText(groupOf(numbered))).toBe('Paquetes 1 y 2 · a ojo')
    expect(envelopesText(groupOf([item('a', { quantity: 2500 })]))).toBe('cerrado · a ojo')
  })
})
