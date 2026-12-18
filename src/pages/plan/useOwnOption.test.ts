import { describe, expect, it, vi } from 'vitest'
import { NO_DRINK } from '@/lib/dietOptions'
import { diet, option, slot } from '@/lib/planTestKit'
import { markOnly } from './useOwnOption'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const off = (id: string) => ({ ...option(id, id), selected: false })
const ownOff = (id: string) => ({ ...off(id), own: true })

describe('markOnly («Usar la existente»)', () => {
  // Un almuerzo con dos marcadas y un bloque sin ninguna: no se normalizan al marcar otra fila.
  const SLOTS = [
    slot('s-lunch', 'lunch', 1, 1, [option('a', 'a'), option('b', 'b'), ownOff('mine')]),
    slot('s-din', 'dinner', 1, 1, [off('c'), off('d'), ownOff('mine2')]),
    slot('s-bk', 'breakfast', null, null, [option('e', 'e'), ownOff('mine3')]),
  ]

  it('solo marca esa fila; el resto de marcas se queda como estaba', () => {
    const lunch = SLOTS[0]
    const twoMarked = { ...lunch, allOptions: lunch.allOptions.map((o) => (o.id === 'b' ? { ...o, selected: true } : o)) }
    const input = markOnly({ ...diet('d1', '2026-11-02', [twoMarked, SLOTS[1], SLOTS[2]]), breakfastDrink: NO_DRINK }, 'mine')

    const marks = Object.fromEntries(input.options.map((o) => [o.id, o.selected]))
    expect(marks).toEqual({ a: true, b: true, mine: true, c: false, d: false, mine2: false, e: true, mine3: false })
  })

  it('no marca la bebida del desayuno si aún no está elegida', () => {
    const input = markOnly({ ...diet('d1', '2026-11-02', SLOTS), breakfastDrink: NO_DRINK }, 'mine3')
    expect(input.drink).toBeNull()
  })

  it('con la bebida ya elegida la reenvía tal cual', () => {
    const drink = { ...NO_DRINK, chosen: true, milkFoodId: 'f-leche', milkGrams: 150 }
    const input = markOnly({ ...diet('d1', '2026-11-02', SLOTS), breakfastDrink: drink }, 'mine3')
    expect(input.drink).toEqual({ coffeeFoodId: null, milkFoodId: 'f-leche', milkGrams: 150 })
  })
})
