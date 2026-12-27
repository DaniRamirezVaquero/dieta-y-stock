import { describe, expect, it } from 'vitest'
import type { CardLine } from '@/lib/cookingCard'
import { cookNotices, personCells, type CookChanges } from './cookingChanges'

const person = (userId: string, name: string, changes: Partial<CookChanges['changes']> = {}): CookChanges => ({
  userId,
  name,
  changes: { removed: [], replaced: [], ...changes },
})
const quantity = { text: '115 g', gramsText: null }
const line = (name: string, extra: Partial<CardLine> = {}): CardLine => ({
  key: name,
  foodId: name,
  name,
  total: quantity,
  perPerson: null,
  note: null,
  ...extra,
})

describe('cookNotices', () => {
  it('avisa de apartar lo que otro sí come y solo informa de lo sustituido', () => {
    const notices = cookNotices([
      person('u1', 'Dani'),
      person('u2', 'Ana', { removed: ['Champiñones', 'Cebolla'], replaced: [{ from: 'Salmón', to: 'Pechuga de pollo' }] }),
    ])
    expect(notices.map((item) => [item.title, item.warning])).toEqual([
      ['Ana no come champiñones ni cebolla', true],
      ['Ana come pechuga de pollo en vez de salmón', false],
    ])
    expect(notices[0].text).toContain('Dani')
  })

  it('sin nadie que lo coma no hay nada que apartar', () => {
    expect(cookNotices([person('u1', 'Dani', { removed: ['Ajo'] }), person('u2', 'Ana', { removed: ['Ajo'] })])).toEqual([])
  })
})

describe('personCells', () => {
  const ana = person('u2', 'Ana', { removed: ['Champiñones'], replaced: [{ from: 'Salmón', to: 'Pollo' }] })
  const all = [person('u1', 'Dani'), ana]

  it('dice «no come» en lo que se quita', () => {
    const cells = personCells(line('Champiñones', { perPerson: [{ userId: 'u1', quantity }, { userId: 'u2', quantity: null }] }), all)
    expect(cells.map((cell) => cell.note)).toEqual([null, 'no come'])
  })

  it('quien come otra cosa no sale en la línea original, y en la suya dice «en vez de»', () => {
    const original = personCells(line('Salmón', { perPerson: [{ userId: 'u1', quantity }, { userId: 'u2', quantity: null }] }), all)
    expect(original.map((cell) => cell.userId)).toEqual(['u1'])
    const swapped = personCells(line('Pollo', { replaces: 'Salmón', perPerson: [{ userId: 'u1', quantity: null }, { userId: 'u2', quantity }] }), all)
    expect(swapped).toEqual([{ userId: 'u2', quantity, note: null, replaces: 'salmón' }])
  })
})
