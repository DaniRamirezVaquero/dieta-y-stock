import { beforeEach, describe, expect, it, vi } from 'vitest'
import { food } from '@/lib/dietTestKit'
import {
  addOwnOption,
  appliesToAllDays,
  createOwnOption,
  defaultAllDays,
  deleteOwnOption,
  duplicateOf,
  fetchOwnOptions,
  findDuplicateOwn,
  hasDayChoice,
  ownNameKey,
  ownOptionDraft,
  targetCount,
  updateOwnOption,
  validateOwnOption,
  type OwnItemDraft,
  type OwnOption,
  type OwnOptionDraft,
} from '@/lib/ownOption'
import { diet, slot } from '@/lib/planTestKit'
import { markPlanChanged } from '@/lib/scheduleSignal'
import { supabase } from '@/lib/supabase'

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }))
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

const ownOption = (id: string, meal: OwnOption['meal'], name: string): OwnOption => ({
  id,
  meal,
  name,
  description: null,
  items: [],
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
})

describe('ownNameKey y duplicados', () => {
  it('normaliza mayúsculas, tildes y espacios como lo hace la base', () => {
    expect(ownNameKey('  MÍ   Tostada\tde Jamón ')).toBe('mi tostada de jamon')
    expect(ownNameKey('Añejo')).toBe('anejo')
    expect(ownNameKey('Ç')).toBe('c')
    // NFD (tilde suelta) y NFC dan lo mismo.
    expect(ownNameKey('Jamo\u0301n')).toBe(ownNameKey('Jamón'))
    expect(ownNameKey('   ')).toBe('')
  })

  it('encuentra la existente en la misma comida, salvo la que se edita', () => {
    const options = [ownOption('o1', 'breakfast', 'Mi tostada'), ownOption('o2', 'lunch', 'Mi tostada')]

    expect(findDuplicateOwn(options, 'breakfast', ' MI  tóstada')?.id).toBe('o1')
    expect(findDuplicateOwn(options, 'lunch', 'mi tostada')?.id).toBe('o2')
    expect(findDuplicateOwn(options, 'dinner', 'Mi tostada')).toBeNull()
    expect(findDuplicateOwn(options, 'breakfast', 'Mi tostada', 'o1')).toBeNull()
    expect(findDuplicateOwn(options, 'breakfast', '  ')).toBeNull()
  })
})

describe('fetchOwnOptions', () => {
  const chain = (result: unknown) => {
    const c: Record<string, unknown> = {}
    c.select = vi.fn(() => c)
    c.eq = vi.fn(() => c)
    c.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
    return c
  }
  const row = (id: string, meal: string, name: string, items: unknown[] = []) => ({
    id,
    meal,
    name,
    description: null,
    created_at: 'c',
    updated_at: 'u',
    own_option_items: items,
  })

  beforeEach(() => vi.clearAllMocks())

  it('ordena por comida y nombre y los elementos por posición', async () => {
    vi.mocked(supabase.from).mockReturnValue(
      chain({
        data: [
          row('o3', 'dinner', 'Crema'),
          row('o2', 'breakfast', 'Zumo'),
          row('o1', 'breakfast', 'Avena', [
            { id: 'i2', position: 1, amount: 2, unit_id: 'u1', dish_id: null, food_id: 'f1', dishes: null, foods: { name: 'Pan' }, food_units: { name: 'rebanada', grams: 40 } },
            { id: 'i1', position: 0, amount: null, unit_id: null, dish_id: 'd1', food_id: null, dishes: { name: 'Tostada' }, foods: null, food_units: null },
          ]),
        ],
        error: null,
      }) as never,
    )

    const result = await fetchOwnOptions('h-1')

    expect(supabase.from).toHaveBeenCalledWith('own_options')
    expect(result.data?.map((option) => option.id)).toEqual(['o1', 'o2', 'o3'])
    expect(result.data?.[0].items).toEqual([
      { id: 'i1', dishId: 'd1', foodId: null, name: 'Tostada', amount: null, unitId: null, unitName: null, unitGrams: null },
      { id: 'i2', dishId: null, foodId: 'f1', name: 'Pan', amount: 2, unitId: 'u1', unitName: 'rebanada', unitGrams: 40 },
    ])
  })

  it('explica el error', async () => {
    vi.mocked(supabase.from).mockReturnValue(chain({ data: null, error: { message: 'boom' } }) as never)

    expect((await fetchOwnOptions('h-1')).error?.message).toMatch(/No se han podido cargar/)
  })
})

describe('createOwnOption', () => {
  const input = { name: 'Mi tostada', items: [{ dishId: 'd-1' }] }

  beforeEach(() => vi.clearAllMocks())

  it('crea en la casa y en el bloque pedido, y avisa del cambio de plan', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: { id: 'own-1', option_id: 'o-9' }, error: null } as never)

    const result = await createOwnOption('h-1', 'breakfast', input, { slotId: 's-1', allDays: true })

    expect(supabase.rpc).toHaveBeenCalledWith('create_own_option', {
      hid: 'h-1',
      for_meal: 'breakfast',
      name: 'Mi tostada',
      description: '',
      items: [{ dish_id: 'd-1' }],
      slot: 's-1',
      all_days: true,
    })
    expect(result.data).toEqual({ id: 'own-1', optionId: 'o-9' })
    expect(markPlanChanged).toHaveBeenCalled()
  })

  it('sin bloque no manda slot', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: { id: 'own-1', option_id: null }, error: null } as never)

    const result = await createOwnOption('h-1', 'dinner', input)

    expect(vi.mocked(supabase.rpc).mock.calls[0][1]).not.toHaveProperty('slot')
    expect(result.data).toEqual({ id: 'own-1', optionId: null })
  })

  it('un duplicado trae el id de la existente y el campo del nombre', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({
      data: null,
      error: { message: 'duplicate_own_option', code: 'P0001', details: 'own-7' },
    } as never)

    const result = await createOwnOption('h-1', 'breakfast', input)

    expect(result.error).toMatchObject({ field: 'name', duplicateOf: 'own-7' })
    expect(result.error?.message).toMatch(/Ya tienes una opción propia/)
    expect(duplicateOf(result)).toBe('own-7')
    expect(markPlanChanged).not.toHaveBeenCalled()
  })

  it('otros errores no traen duplicado', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: 'invalid_option' } } as never)

    const result = await createOwnOption('h-1', 'breakfast', input)

    expect(duplicateOf(result)).toBeNull()
    expect(result.error?.field).toBeUndefined()
  })

  it('add_own_option también devuelve el duplicado', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({
      data: null,
      error: { message: 'duplicate_own_option', details: 'own-7' },
    } as never)

    expect(duplicateOf(await addOwnOption('h-1', 's-1', { ...input, allDays: false }))).toBe('own-7')
  })
})

describe('updateOwnOption y deleteOwnOption', () => {
  beforeEach(() => vi.clearAllMocks())

  it('edita por la RPC y avisa del cambio de plan', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never)

    const result = await updateOwnOption('h-1', 'own-1', {
      name: 'Otra',
      description: 'con jamón',
      items: [{ foodId: 'f-1', amount: 30, unitId: null }],
    })

    expect(supabase.rpc).toHaveBeenCalledWith('update_own_option', {
      hid: 'h-1',
      own_id: 'own-1',
      name: 'Otra',
      description: 'con jamón',
      items: [{ food_id: 'f-1', amount: 30, unit_id: null }],
    })
    expect(result.error).toBeNull()
    expect(markPlanChanged).toHaveBeenCalled()
  })

  it('editar a un nombre repetido trae el duplicado', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: { message: 'duplicate_own_option', details: 'own-2' } } as never)

    const result = await updateOwnOption('h-1', 'own-1', { name: 'Otra', items: [{ dishId: 'd-1' }] })

    expect(duplicateOf(result)).toBe('own-2')
  })

  it('borra por la RPC y traduce el error', async () => {
    vi.mocked(supabase.rpc).mockResolvedValueOnce({ data: null, error: null } as never)
    expect((await deleteOwnOption('h-1', 'own-1')).error).toBeNull()
    expect(supabase.rpc).toHaveBeenCalledWith('delete_own_option', { hid: 'h-1', own_id: 'own-1' })
    expect(markPlanChanged).toHaveBeenCalledTimes(1)

    vi.mocked(supabase.rpc).mockResolvedValueOnce({ data: null, error: { message: 'not_found' } } as never)
    expect((await deleteOwnOption('h-1', 'own-1')).error?.message).toMatch(/Ya no existe/)
    expect(markPlanChanged).toHaveBeenCalledTimes(1)
  })
})

describe('ownOptionDraft', () => {
  it('convierte la opción de la casa en el borrador del formulario', () => {
    let n = 0
    const option: OwnOption = {
      ...ownOption('own-1', 'breakfast', 'Mi tostada'),
      items: [
        { id: 'i1', dishId: 'd-1', foodId: null, name: 'Tostada', amount: null, unitId: null, unitName: null, unitGrams: null },
        { id: 'i2', dishId: null, foodId: 'f-pan', name: 'Pan', amount: 1.5, unitId: 'u-reb', unitName: 'rebanada', unitGrams: 40 },
        { id: 'i3', dishId: null, foodId: 'f-jamon', name: 'Jamón', amount: 30, unitId: null, unitName: null, unitGrams: null },
      ],
    }

    const result = ownOptionDraft(option, () => `k${++n}`)

    expect(result).toEqual({
      name: 'Mi tostada',
      allDays: false,
      items: [
        { key: 'k1', target: 'dish:d-1', amount: '', unitId: '' },
        { key: 'k2', target: 'food:f-pan', amount: '1½', unitId: 'u-reb' },
        { key: 'k3', target: 'food:f-jamon', amount: '30', unitId: '' },
      ],
    })
    // Y vuelve a ser válido tal cual.
    expect(validateOwnOption(result, FOODS).error).toBeNull()
  })
})

describe('marca «Sirve como cena ligera»', () => {
  const input = { name: 'Yogur con fruta', items: [{ dishId: 'd-1' }] }
  const update = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    const done = { eq: () => ({ eq: async () => ({ error: null }) }) }
    update.mockReturnValue(done)
    vi.mocked(supabase.from).mockReturnValue({ update } as never)
    vi.mocked(supabase.rpc).mockResolvedValue({ data: { id: 'own-1', option_id: null }, error: null } as never)
  })

  it('se guarda aparte al crear una cena marcada', async () => {
    await createOwnOption('h-1', 'dinner', { ...input, lightDinner: true })
    expect(update).toHaveBeenCalledWith({ light_dinner: true })
  })

  it('no se escribe sin marcar ni en otra comida', async () => {
    await createOwnOption('h-1', 'dinner', input)
    await createOwnOption('h-1', 'lunch', { ...input, lightDinner: true })
    await updateOwnOption('h-1', 'own-1', input)
    expect(update).not.toHaveBeenCalled()
  })

  it('al editar se puede quitar', async () => {
    await updateOwnOption('h-1', 'own-1', { ...input, lightDinner: false })
    expect(update).toHaveBeenCalledWith({ light_dinner: false })
  })

  it('pasa por la validación y el borrador', () => {
    expect(validateOwnOption(draft({ lightDinner: true }), FOODS).data?.lightDinner).toBe(true)
    const own = { id: 'o', meal: 'dinner', name: 'x', description: null, createdAt: '', updatedAt: '', items: [], lightDinner: true } as const
    expect(ownOptionDraft({ ...own, items: [] }, () => 'k').lightDinner).toBe(true)
  })
})
