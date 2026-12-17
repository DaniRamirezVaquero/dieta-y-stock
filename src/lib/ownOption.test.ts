import { beforeEach, describe, expect, it, vi } from 'vitest'
import { food } from '@/lib/dietTestKit'
import {
  addOwnOption,
  appliesToAllDays,
  defaultAllDays,
  hasDayChoice,
  targetCount,
  validateOwnOption,
  type OwnItemDraft,
  type OwnOptionDraft,
} from '@/lib/ownOption'
import { diet, slot } from '@/lib/planTestKit'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn() } }))
vi.mock('@/lib/scheduleSignal', () => ({ markPlanChanged: vi.fn() }))

const FOODS = [food('f-pan', 'Pan', [['u-reb', 'rebanada', 40]]), food('f-jamon', 'Jamón')]
const item = (extra: Partial<OwnItemDraft> = {}): OwnItemDraft => ({
  key: 'k1',
  target: 'food:f-pan',
  amount: '',
  unitId: '',
  ...extra,
})
const draft = (extra: Partial<OwnOptionDraft> = {}): OwnOptionDraft => ({
  name: ' Mi tostada ',
  allDays: true,
  items: [item()],
  ...extra,
})

describe('alcance', () => {
  it('propone todos los días solo en las comidas ligeras', () => {
    expect(['breakfast', 'mid_morning', 'snack'].map((meal) => defaultAllDays(meal as never))).toEqual([true, true, true])
    expect(defaultAllDays('lunch')).toBe(false)
    expect(defaultAllDays('dinner')).toBe(false)
  })

  it('solo pregunta si esa comida tiene varios días y cuenta los bloques', () => {
    const monday = slot('s-mon', 'lunch', 1, 1, [])
    const tuesday = slot('s-tue', 'lunch', 1, 2, [])
    const free = slot('s-wed', 'lunch', 1, 3, [], true)
    const daily = slot('s-bk', 'breakfast', null, null, [])
    const base = diet('d1', '2026-11-02', [monday, tuesday, free, daily])

    expect(hasDayChoice(base, monday)).toBe(true)
    expect(targetCount(base, monday)).toBe(2)
    expect(hasDayChoice(base, daily)).toBe(false)
    expect(hasDayChoice(diet('d2', '2026-11-02', [monday, free]), monday)).toBe(false)
  })
})

describe('appliesToAllDays', () => {
  const monday = slot('s-mon', 'lunch', 1, 1, [])
  const tuesday = slot('s-tue', 'lunch', 1, 2, [])
  const general = slot('s-all', 'snack', null, null, [])
  const saturday = slot('s-sat', 'snack', 1, 6, [])
  const mixed = diet('d1', '2026-11-02', [monday, tuesday, general, saturday])

  it('respeta lo elegido cuando se pregunta', () => {
    expect(appliesToAllDays(mixed, monday, true)).toBe(true)
    expect(appliesToAllDays(mixed, monday, false)).toBe(false)
  })

  it('desde el bloque general alcanza también a los días con bloque propio', () => {
    expect(appliesToAllDays(mixed, general, false)).toBe(true)
  })

  it('con un solo día de esa comida no hay más que ese', () => {
    expect(appliesToAllDays(diet('d2', '2026-11-02', [monday]), monday, true)).toBe(false)
  })
})

describe('validateOwnOption', () => {
  it('recorta el nombre y deja sin cantidad lo vacío', () => {
    const result = validateOwnOption(
      draft({ items: [item(), item({ key: 'k2', target: 'dish:d-1', amount: '9' })] }),
      FOODS,
    )

    expect(result.data).toEqual({
      name: 'Mi tostada',
      allDays: true,
      items: [{ foodId: 'f-pan', amount: null, unitId: null }, { dishId: 'd-1' }],
    })
  })

  it('lee la cantidad con coma y la unidad del alimento', () => {
    const result = validateOwnOption(draft({ items: [item({ amount: '1,5', unitId: 'u-reb' })] }), FOODS)

    expect(result.data?.items).toEqual([{ foodId: 'f-pan', amount: 1.5, unitId: 'u-reb' }])
  })

  it('en una unidad casera admite fracciones («½», «1 1/2»)', () => {
    const half = validateOwnOption(draft({ items: [item({ amount: '½', unitId: 'u-reb' })] }), FOODS)
    const mixed = validateOwnOption(draft({ items: [item({ amount: '1 1/2', unitId: 'u-reb' })] }), FOODS)

    expect(half.data?.items).toEqual([{ foodId: 'f-pan', amount: 0.5, unitId: 'u-reb' }])
    expect(mixed.data?.items).toEqual([{ foodId: 'f-pan', amount: 1.5, unitId: 'u-reb' }])
  })

  it('no manda una unidad que no es del alimento', () => {
    const result = validateOwnOption(
      draft({ items: [item({ target: 'food:f-jamon', amount: '40', unitId: 'u-reb' })] }),
      FOODS,
    )

    expect(result.data?.items).toEqual([{ foodId: 'f-jamon', amount: 40, unitId: null }])
  })

  it.each([
    ['sin nombre', draft({ name: '  ' }), 'name'],
    ['nombre largo', draft({ name: 'a'.repeat(121) }), 'name'],
    ['sin elementos', draft({ items: [] }), 'items'],
    ['demasiados', draft({ items: Array.from({ length: 13 }, (_, n) => item({ key: `k${n}` })) }), 'items'],
    ['sin elegir', draft({ items: [item({ target: '' })] }), 'item:k1'],
    ['alimento borrado', draft({ items: [item({ target: 'food:nada' })] }), 'item:k1'],
    ['cantidad cero', draft({ items: [item({ amount: '0' })] }), 'item:k1'],
    ['cantidad sin número', draft({ items: [item({ amount: 'mucho' })] }), 'item:k1'],
    ['cantidad enorme', draft({ items: [item({ amount: '10000' })] }), 'item:k1'],
  ])('rechaza: %s', (_, value, field) => {
    const result = validateOwnOption(value, FOODS)

    expect(result.error?.field).toBe(field)
    expect(result.error?.message).toBeTruthy()
  })
})

describe('addOwnOption', () => {
  const input = {
    name: 'Mi tostada',
    allDays: false,
    items: [{ dishId: 'd-1' }, { foodId: 'f-pan', amount: 2, unitId: 'u-reb' }],
  }

  beforeEach(() => vi.clearAllMocks())

  it('llama a la RPC, avisa del cambio de plan y devuelve la opción', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: 'o-new', error: null } as never)

    const result = await addOwnOption('h-1', 's-1', input)

    expect(supabase.rpc).toHaveBeenCalledWith('add_own_option', {
      hid: 'h-1',
      slot: 's-1',
      all_days: false,
      name: 'Mi tostada',
      description: '',
      items: [{ dish_id: 'd-1' }, { food_id: 'f-pan', amount: 2, unit_id: 'u-reb' }],
    })
    expect(result.data).toBe('o-new')
    expect(markPlanChanged).toHaveBeenCalled()
  })

  it('explica el error sin tocar el plan', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: 'invalid_option' } } as never)

    const result = await addOwnOption('h-1', 's-1', input)

    expect(result.error?.message).toMatch(/Esa opción no encaja/)
    expect(markPlanChanged).not.toHaveBeenCalled()
  })
})
