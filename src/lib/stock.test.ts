import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))

import { addStock, fetchStock, fetchListPurchases, moveStock, moveStockPart, openStock, setStockQuantity, undoPurchase } from './stock'

type Chain = Record<string, ReturnType<typeof vi.fn>>

function queryChain(result: unknown): Chain {
  const chain: Chain = {}
  for (const method of ['select', 'eq', 'in', 'order']) chain[method] = vi.fn(() => chain)
  Object.assign(chain, { then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) })
  return chain
}

const bad = { data: null, error: { message: 'boom' } }

beforeEach(() => {
  from.mockReset()
  rpc.mockReset()
})

describe('fetchStock', () => {
  it('mapea las filas de la vista y convierte la cantidad a número', async () => {
    const chain = queryChain({
      data: [
        {
          id: 's1',
          food_id: 'f1',
          dish_id: null,
          location: 'fridge',
          opened_on: '2026-11-07',
          list_week: null,
          created_at: '2026-11-01T10:00:00Z',
          quantity: '450.00',
        },
        {
          id: 's2',
          food_id: null,
          dish_id: 'd1',
          location: 'freezer',
          opened_on: null,
          list_week: '2026-11-09',
          created_at: '2026-11-03T10:00:00Z',
          quantity: 3,
        },
      ],
      error: null,
    })
    from.mockReturnValue(chain)

    const { data } = await fetchStock('h1')

    expect(from).toHaveBeenCalledWith('stock_levels')
    expect(chain.eq).toHaveBeenCalledWith('household_id', 'h1')
    expect(data).toEqual([
      {
        id: 's1',
        foodId: 'f1',
        dishId: null,
        location: 'fridge',
        openedOn: '2026-11-07',
        listWeek: null,
        createdAt: '2026-11-01T10:00:00Z',
        quantity: 450,
      },
      {
        id: 's2',
        foodId: null,
        dishId: 'd1',
        location: 'freezer',
        openedOn: null,
        listWeek: '2026-11-09',
        createdAt: '2026-11-03T10:00:00Z',
        quantity: 3,
      },
    ])
  })

  it('un paquete numerado lleva su etiqueta y el resto no', async () => {
    from.mockReturnValue(
      queryChain({
        data: [
          { id: 's1', food_id: 'f1', dish_id: null, location: 'freezer', opened_on: null, list_week: null, created_at: 'c', quantity: 300,
            pack_no: 4, pack_meal_date: '2026-11-05', pack_meal: 'lunch', pack_cut: 'en filetes' },
          { id: 's2', food_id: 'f1', dish_id: null, location: 'freezer', opened_on: null, list_week: null, created_at: 'c', quantity: 90,
            pack_no: null, pack_meal_date: null, pack_meal: null, pack_cut: null },
        ],
        error: null,
      }),
    )
    const { data } = await fetchStock('h1')
    expect(data?.[0].pack).toEqual({ no: 4, mealDate: '2026-11-05', meal: 'lunch', cut: 'en filetes' })
    expect(data?.[1]).not.toHaveProperty('pack')
  })

  it('un fallo de carga da el mensaje genérico', async () => {
    from.mockReturnValue(queryChain(bad))
    expect(await fetchStock('h1')).toEqual({
      data: null,
      error: { message: 'No se han podido cargar. Inténtalo de nuevo.' },
    })
  })
})

describe('addStock', () => {
  it('envía una entrada de alimento en snake_case', async () => {
    rpc.mockResolvedValue({ data: 'new-item', error: null })
    const result = await addStock('h1', { kind: 'entry', foodId: 'f1', quantity: 500, location: 'fridge', opened: true })
    expect(rpc).toHaveBeenCalledWith('add_stock', {
      hid: 'h1',
      entry: { kind: 'entry', food_id: 'f1', quantity: 500, location: 'fridge', opened: true },
    })
    expect(result).toEqual({ data: 'new-item', error: null })
  })

  it('una compra de la lista lleva su semana', async () => {
    rpc.mockResolvedValue({ data: 'x', error: null })
    await addStock('h1', { kind: 'purchase', foodId: 'f1', quantity: 300, location: 'pantry', listWeek: '2026-11-09' })
    expect(rpc).toHaveBeenCalledWith('add_stock', {
      hid: 'h1',
      entry: { kind: 'purchase', food_id: 'f1', quantity: 300, location: 'pantry', list_week: '2026-11-09' },
    })
  })

  it('los paquetes con etiqueta se envían en snake_case', async () => {
    rpc.mockResolvedValue({ data: 'x', error: null })
    await addStock('h1', {
      kind: 'purchase',
      foodId: 'f1',
      quantity: 700,
      location: 'freezer',
      packs: [
        { grams: 300, mealDate: '2026-11-05', meal: 'lunch', cut: 'en filetes' },
        { grams: 400, mealDate: '2026-11-06', meal: 'dinner', cut: null },
      ],
    })
    expect(rpc).toHaveBeenCalledWith('add_stock', {
      hid: 'h1',
      entry: {
        kind: 'purchase',
        food_id: 'f1',
        quantity: 700,
        location: 'freezer',
        packs: [
          { grams: 300, meal_date: '2026-11-05', meal: 'lunch', cut: 'en filetes' },
          { grams: 400, meal_date: '2026-11-06', meal: 'dinner', cut: null },
        ],
      },
    })
  })

  it('un plato preparado lleva el plato y no el alimento', async () => {
    rpc.mockResolvedValue({ data: 'x', error: null })
    await addStock('h1', { kind: 'cooked', dishId: 'd1', quantity: 3, location: 'freezer' })
    expect(rpc).toHaveBeenCalledWith('add_stock', {
      hid: 'h1',
      entry: { kind: 'cooked', dish_id: 'd1', quantity: 3, location: 'freezer' },
    })
  })

  it('traduce un error conocido y usa el genérico con el resto', async () => {
    const entry = { kind: 'cooked', dishId: 'd', quantity: 1, location: 'fridge' } as const
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'invalid_stock' } })
    expect((await addStock('h1', entry)).error?.message).toContain('Esa cantidad no vale')
    rpc.mockResolvedValueOnce(bad)
    expect((await addStock('h1', entry)).error?.message).toBe('No se ha podido guardar. Inténtalo de nuevo.')
  })
})

describe('acciones sobre un envase', () => {
  it('moveStock manda el destino', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    expect(await moveStock('h1', 's1', 'freezer')).toEqual({ data: null, error: null })
    expect(rpc).toHaveBeenCalledWith('move_stock', { hid: 'h1', item: 's1', to_location: 'freezer' })
  })

  it('moveStockPart manda la cantidad y devuelve el envase del destino', async () => {
    rpc.mockResolvedValue({ data: 's2', error: null })
    expect(await moveStockPart('h1', 's1', 360, 'fridge')).toEqual({ data: 's2', error: null })
    expect(rpc).toHaveBeenCalledWith('move_stock_part', { hid: 'h1', item: 's1', quantity: 360, to_location: 'fridge' })
  })

  it('openStock devuelve el id del envase abierto', async () => {
    rpc.mockResolvedValue({ data: 's9', error: null })
    expect(await openStock('h1', 's1')).toEqual({ data: 's9', error: null })
    expect(rpc).toHaveBeenCalledWith('open_stock', { hid: 'h1', item: 's1' })
  })

  it('setStockQuantity manda la cantidad y el motivo', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    await setStockQuantity('h1', 's1', 0, 'discard')
    expect(rpc).toHaveBeenCalledWith('set_stock_quantity', { hid: 'h1', item: 's1', quantity: 0, reason: 'discard' })
  })

  it('setStockQuantity manda consume para el gasto manual', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    await setStockQuantity('h1', 's1', 120, 'consume')
    expect(rpc).toHaveBeenCalledWith('set_stock_quantity', { hid: 'h1', item: 's1', quantity: 120, reason: 'consume' })
  })

  it('undoPurchase traduce stock_changed', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'stock_changed' } })
    expect((await undoPurchase('h1', 's1')).error?.message).toContain('ajústala desde Stock')
    expect(rpc).toHaveBeenCalledWith('undo_purchase', { hid: 'h1', item: 's1' })
  })

  it('los errores de cada acción se devuelven sin lanzar', async () => {
    rpc.mockResolvedValue(bad)
    for (const result of [
      await moveStock('h1', 's1', 'pantry'),
      await moveStockPart('h1', 's1', 100, 'pantry'),
      await openStock('h1', 's1'),
      await setStockQuantity('h1', 's1', 1, 'adjust'),
    ]) {
      expect(result.error?.message).toBe('No se ha podido guardar. Inténtalo de nuevo.')
    }
  })
})

describe('fetchListPurchases', () => {
  it('devuelve lo que queda de cada envase de la semana y si ya no es la compra intacta', async () => {
    const chain = queryChain({
      data: [
        {
          id: 's1',
          food_id: 'f1',
          list_week: '2026-11-09',
          location: 'fridge',
          created_at: 'c1',
          opened_on: null,
          stock_movements: [{ kind: 'purchase', delta: '300.00' }, { kind: 'move', delta: 0 }],
        },
        {
          id: 's2',
          food_id: 'f2',
          list_week: '2026-11-16',
          location: 'freezer',
          created_at: 'c2',
          opened_on: null,
          stock_movements: [{ kind: 'purchase', delta: 200 }, { kind: 'adjust', delta: -50 }],
        },
        {
          id: 's3',
          food_id: 'f3',
          list_week: '2026-11-09',
          location: 'pantry',
          created_at: 'c3',
          opened_on: '2026-11-10',
          stock_movements: [{ kind: 'open', delta: 80 }],
        },
        { id: 's4', food_id: 'f4', list_week: '2026-11-09', location: 'fridge', created_at: 'c4', opened_on: null, stock_movements: [{ kind: 'purchase', delta: 100 }, { kind: 'discard', delta: -100 }] },
        { id: 's5', food_id: null, list_week: '2026-11-09', location: 'fridge', created_at: 'c5', opened_on: null, stock_movements: [] },
        { id: 's6', food_id: 'f6', list_week: '2026-11-09', location: 'fridge', created_at: 'c6', opened_on: null, pack_no: 4, stock_movements: [{ kind: 'purchase', delta: '400.00' }] },
        { id: 's7', food_id: 'f6', list_week: '2026-11-09', location: 'freezer', created_at: 'c6', opened_on: null, pack_no: null, pack_leftover: true, stock_movements: [{ kind: 'purchase', delta: 200 }] },
      ],
      error: null,
    })
    from.mockReturnValue(chain)

    const { data } = await fetchListPurchases('h1', ['2026-11-09', '2026-11-16'])

    expect(from).toHaveBeenCalledWith('stock_items')
    expect(chain.eq).toHaveBeenCalledWith('household_id', 'h1')
    expect(chain.in).toHaveBeenCalledWith('list_week', ['2026-11-09', '2026-11-16'])
    // El envase vacío (s4) y el que no es un alimento (s5) no cuentan; s6 es un paquete numerado (fase 54).
    expect(data).toEqual([
      // s1 solo tiene un cambio de sitio: sigue siendo la compra intacta.
      { itemId: 's1', foodId: 'f1', listWeek: '2026-11-09', location: 'fridge', createdAt: 'c1', grams: 300, openedOn: null, touched: false, moved: true, packed: false, leftover: false },
      { itemId: 's2', foodId: 'f2', listWeek: '2026-11-16', location: 'freezer', createdAt: 'c2', grams: 150, openedOn: null, touched: true, moved: false, packed: false, leftover: false },
      { itemId: 's3', foodId: 'f3', listWeek: '2026-11-09', location: 'pantry', createdAt: 'c3', grams: 80, openedOn: '2026-11-10', touched: true, moved: false, packed: false, leftover: false },
      { itemId: 's6', foodId: 'f6', listWeek: '2026-11-09', location: 'fridge', createdAt: 'c6', grams: 400, openedOn: null, touched: false, moved: false, packed: true, leftover: false },
      // s7 es el resto sin numerar de ese reparto (issue 304): cuenta como comprado, pero ya está guardado.
      { itemId: 's7', foodId: 'f6', listWeek: '2026-11-09', location: 'freezer', createdAt: 'c6', grams: 200, openedOn: null, touched: false, moved: false, packed: false, leftover: true },
    ])
  })

  it('un error de la base de datos es un fallo de carga', async () => {
    from.mockReturnValue(queryChain(bad))
    expect((await fetchListPurchases('h1', ['2026-11-09'])).error?.message).toContain('cargar')
  })
})
