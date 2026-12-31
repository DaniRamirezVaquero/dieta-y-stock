import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DISHES, FOODS, LENTEJAS_CON_POLLO } from '@/test/dayFixtures'
import type { StockItem } from '@/lib/stock'
import { addDays, todayISO } from '@/lib/dates'
import { StockItemPage } from './StockItemPage'
import { chooseUnit } from '@/test/chooseUnit'

const mocks = vi.hoisted(() => ({
  moveStockRefrozen: vi.fn(),
  clearStockThawed: vi.fn(),
  fetchFoodPresence: vi.fn(),
  setFoodPresence: vi.fn(),
  useAuth: vi.fn(),
  fetchStock: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
  moveStock: vi.fn(),
  moveStockPart: vi.fn(),
  openStock: vi.fn(),
  closeStock: vi.fn(),
  setStockOpenedOn: vi.fn(),
  setStockQuantity: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/stock', () => ({
  fetchStock: mocks.fetchStock,
  moveStock: mocks.moveStock,
  moveStockPart: mocks.moveStockPart,
  moveStockRefrozen: mocks.moveStockRefrozen,
  clearStockThawed: mocks.clearStockThawed,
  openStock: mocks.openStock,
  closeStock: mocks.closeStock,
  setStockOpenedOn: mocks.setStockOpenedOn,
  setStockQuantity: mocks.setStockQuantity,
}))
vi.mock('@/lib/foods', () => ({ fetchFoods: mocks.fetchFoods }))
vi.mock('@/lib/foodPresence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foodPresence')>()),
  fetchFoodPresence: mocks.fetchFoodPresence,
  setFoodPresence: mocks.setFoodPresence,
}))
vi.mock('@/lib/dishes', () => ({ fetchDishes: mocks.fetchDishes }))

const ok = <T,>(data: T) => ({ data, error: null })
const LENTEJAS_ID = LENTEJAS_CON_POLLO.id
const LECHE = { ...FOODS.yogur, id: 'f-leche', name: 'Leche', units: [{ id: 'u-brik', name: 'Brik', grams: 1000 }], purchaseUnitId: 'u-brik' }

function item(extra: Partial<StockItem> = {}): StockItem {
  return {
    id: 's1',
    foodId: FOODS.pollo.id,
    dishId: null,
    location: 'fridge',
    openedOn: null,
    listWeek: null,
    createdAt: '2026-11-03T10:00:00Z',
    quantity: 500,
    ...extra,
  }
}

function setup(stock: StockItem[] | null, url: string | { pathname: string; state: unknown } = '/stock/s1') {
  mocks.fetchStock.mockResolvedValue(stock ? ok(stock) : { data: null, error: { message: 'boom' } })
  const router = createMemoryRouter(
    [
      { path: '/stock', element: <p>Pantalla stock</p> },
      { path: '/stock/alimento/:foodId', element: <p>Pantalla alimento</p> },
      { path: '/stock/:itemId', element: <StockItemPage /> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
  return router
}

describe('StockItemPage: días abierto', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchFoodPresence.mockResolvedValue({ data: new Map(), error: null })
    mocks.fetchFoods.mockResolvedValue(ok([...Object.values(FOODS), LECHE]))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.setStockOpenedOn.mockResolvedValue(ok(null))
  })

  it('corrige los días que lleva abierto', async () => {
    setup([item({ openedOn: addDays(todayISO(), -7) })])

    const field = await screen.findByLabelText('Días que lleva abierto')
    expect(field).toHaveValue('7')
    await userEvent.clear(field)
    await userEvent.type(field, '2')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar los días' }))

    expect(mocks.setStockOpenedOn).toHaveBeenCalledWith('h1', 's1', addDays(todayISO(), -2))
  })

  it('no guarda algo que no sea un número de días', async () => {
    setup([item({ openedOn: todayISO() })])

    const field = await screen.findByLabelText('Días que lleva abierto')
    await userEvent.clear(field)
    await userEvent.type(field, '1,5')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar los días' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Pon los días en número')
    expect(mocks.setStockOpenedOn).not.toHaveBeenCalled()
  })
})

describe('StockItemPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchFoodPresence.mockResolvedValue({ data: new Map(), error: null })
    mocks.setFoodPresence.mockResolvedValue({ data: null, error: null })
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.fetchDishes.mockResolvedValue(ok([...DISHES.values()]))
    mocks.clearStockThawed.mockResolvedValue(ok(null))
  })

  describe('volver a congelar algo que merma al descongelar (mejora 88)', () => {
    const toFreezer = async () => {
      mocks.fetchFoods.mockResolvedValue(ok([{ ...FOODS.pollo, thawYield: 0.8 }]))
      mocks.moveStock.mockResolvedValue(ok(null))
      mocks.moveStockRefrozen.mockResolvedValue(ok('s1'))
      setup([item()])
      await userEvent.click(await screen.findByRole('button', { name: 'Mover todo al congelador' }))
      expect(screen.getByText('¿Se ha descongelado del todo?')).toBeInTheDocument()
      expect(mocks.moveStock).not.toHaveBeenCalled()
    }

    it('«Sí» lo mueve marcado como recongelado', async () => {
      await toFreezer()
      await userEvent.click(screen.getByRole('button', { name: 'Sí, ya sin glaseado' }))
      expect(mocks.moveStockRefrozen).toHaveBeenCalledWith('h1', 's1', 'freezer', true, undefined)
    })

    it('«No» lo mueve sin marca', async () => {
      await toFreezer()
      await userEvent.click(screen.getByRole('button', { name: 'No, sigue congelado' }))
      expect(mocks.moveStock).toHaveBeenCalledWith('h1', 's1', 'freezer')
      expect(mocks.moveStockRefrozen).not.toHaveBeenCalled()
    })

    it('«Cancelar» no lo mueve', async () => {
      await toFreezer()
      await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByText('¿Se ha descongelado del todo?')).not.toBeInTheDocument()
      expect(mocks.moveStock).not.toHaveBeenCalled()
      expect(mocks.moveStockRefrozen).not.toHaveBeenCalled()
    })
  })

  it('muestra el nombre, la cantidad y el sitio', async () => {
    setup([item()])

    expect(await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })).toBeInTheDocument()
    expect(screen.getByText('500 g · Nevera')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marcar abierto' })).toBeInTheDocument()
  })

  it('«Una parte» saca un brik de la despensa a la nevera y «Deshacer» lo devuelve', async () => {
    mocks.fetchFoods.mockResolvedValue(ok([...Object.values(FOODS), LECHE]))
    mocks.moveStockPart.mockResolvedValue(ok('s2'))
    mocks.moveStock.mockResolvedValue(ok(null))
    setup([item({ foodId: LECHE.id, location: 'pantry', quantity: 7000 })])

    await userEvent.click(await screen.findByRole('button', { name: 'Una parte' }))
    expect(screen.getByLabelText('Cantidad')).toHaveValue('1')
    await userEvent.click(screen.getByRole('button', { name: /a la nevera$/ }))

    expect(mocks.moveStockPart).toHaveBeenCalledWith('h1', 's1', 1000, 'fridge')
    await userEvent.click(await screen.findByRole('button', { name: 'Deshacer' }))
    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 's2', 'pantry')
  })

  it('«Una parte» en gramos para lo que no tiene paquete', async () => {
    mocks.moveStockPart.mockResolvedValue(ok('s2'))
    setup([item({ quantity: 1400 })])

    await userEvent.click(await screen.findByRole('button', { name: 'Una parte' }))
    expect(screen.getByLabelText('Cantidad (g)')).toHaveValue('700')
    await userEvent.click(screen.getByRole('button', { name: 'Más' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mover 750 g al congelador' }))

    expect(mocks.moveStockPart).toHaveBeenCalledWith('h1', 's1', 750, 'freezer')
    expect(await screen.findByText('Pechuga de pollo: 750 g al congelador.')).toBeInTheDocument()
  })

  it('si mover una parte falla enseña el error', async () => {
    mocks.moveStockPart.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    setup([item({ quantity: 1400 })])

    await userEvent.click(await screen.findByRole('button', { name: 'Una parte' }))
    await userEvent.click(screen.getByRole('button', { name: /al congelador$/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
  })

  it('un plato no se puede partir', async () => {
    setup([item({ foodId: null, dishId: LENTEJAS_ID, quantity: 3 })])
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('button', { name: 'Una parte' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mover todo al congelador' })).toBeInTheDocument()
  })

  it('«Está cerrado» solo sale en un envase abierto', async () => {
    setup([item()])
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })
    expect(screen.queryByRole('button', { name: 'Está cerrado' })).not.toBeInTheDocument()
  })

  it('«Está cerrado» deshace el abierto y la etiqueta desaparece', async () => {
    mocks.closeStock.mockResolvedValue(ok(null))
    setup([item({ openedOn: '2026-11-01' })])
    expect(await screen.findByText(/Abierto hace \d+ días/)).toBeInTheDocument()
    mocks.fetchStock.mockResolvedValue(ok([item()]))

    await userEvent.click(screen.getByRole('button', { name: 'Está cerrado' }))

    expect(mocks.closeStock).toHaveBeenCalledWith('h1', 's1')
    await waitFor(() => expect(screen.queryByText(/Abierto hace/)).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Marcar abierto' })).toBeInTheDocument()
  })

  it('si cerrarlo falla enseña el error junto a la acción', async () => {
    mocks.closeStock.mockResolvedValue({ data: null, error: { message: 'Ya no existe. Vuelve a la lista y recarga.' } })
    setup([item({ openedOn: '2026-11-01' })])

    await userEvent.click(await screen.findByRole('button', { name: 'Está cerrado' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya no existe')
  })

  it('un abierto antiguo de un alimento sin «Abierto dura» no pasa a aviso', async () => {
    setup([item({ openedOn: '2026-01-01' })])
    const plain = await screen.findByText(/Abierto hace \d+ días$/)
    expect(plain.className).not.toContain('warning')
  })

  it('un envase que ya no está lo dice y vuelve a Stock', async () => {
    setup([item({ id: 'otro' })])

    expect(await screen.findByText('Ya no está en el stock.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Stock' })).toHaveAttribute('href', '/stock')
  })

  it('un toque en otro sitio lo mueve y recarga', async () => {
    mocks.moveStock.mockResolvedValue(ok(null))
    setup([item()])
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })
    mocks.fetchStock.mockResolvedValue(ok([item({ location: 'freezer' })]))

    await userEvent.click(screen.getByRole('button', { name: 'Mover todo al congelador' }))

    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 's1', 'freezer')
    expect(await screen.findByText('500 g · Congelador')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mover todo a la nevera' })).toBeInTheDocument()
  })

  it('no ofrece mover al sitio en el que ya está, y hay un solo control de mover', async () => {
    setup([item()])
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })

    expect(screen.getAllByRole('group', { name: 'Mover' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /a la nevera$/ })).not.toBeInTheDocument()
  })

  it('si mover falla muestra el error junto a la acción y no cambia nada', async () => {
    mocks.moveStock.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar. Inténtalo de nuevo.' } })
    setup([item()])
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })

    await userEvent.click(screen.getByRole('button', { name: 'Mover todo a la despensa' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    expect(screen.getByText('500 g · Nevera')).toBeInTheDocument()
  })

  it('marcar abierto sobre el mismo envase recarga y enseña «Abierto hoy»', async () => {
    mocks.openStock.mockResolvedValue(ok('s1'))
    setup([item()])
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })
    const today = new Date().toISOString().slice(0, 10)
    mocks.fetchStock.mockResolvedValue(ok([item({ openedOn: today })]))

    await userEvent.click(screen.getByRole('button', { name: 'Marcar abierto' }))

    expect(mocks.openStock).toHaveBeenCalledWith('h1', 's1')
    expect(await screen.findByText(/Abierto (hoy|ayer)/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar abierto' })).not.toBeInTheDocument()
  })

  it('al separar un envase del lote va al envase nuevo', async () => {
    mocks.openStock.mockResolvedValue(ok('s2'))
    const router = setup([item({ quantity: 240 })])
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })
    const today = new Date().toISOString().slice(0, 10)
    mocks.fetchStock.mockResolvedValue(ok([item({ quantity: 160 }), item({ id: 's2', quantity: 80, openedOn: today })]))

    await userEvent.click(screen.getByRole('button', { name: 'Marcar abierto' }))

    expect(await screen.findByText(/80 g/)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/stock/s2')
  })

  it('los platos preparados no se abren', async () => {
    setup([item({ foodId: null, dishId: 'd-lentejas', quantity: 3 })])

    expect(await screen.findByRole('heading', { level: 1, name: 'Lentejas con pollo' })).toBeInTheDocument()
    expect(screen.getByText('3 rac. · Nevera')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar abierto' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Cantidad que queda (raciones)')).toHaveValue('3')
    expect(screen.queryByText(/=\s*3\s*g/)).not.toBeInTheDocument()
  })

  it('ajusta la cantidad en gramos', async () => {
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    setup([item()])
    const field = await screen.findByLabelText('Cantidad que queda (g)')
    expect(field).toHaveValue('500')

    await userEvent.clear(field)
    await userEvent.type(field, '200,5')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 's1', 200.5, 'adjust')
  })

  it('ajusta en la unidad del alimento y convierte a gramos', async () => {
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    setup([item({ foodId: FOODS.huevo.id, quantity: 480 })])
    const field = await screen.findByLabelText('Cantidad que queda')
    expect(field).toHaveValue('8')

    await userEvent.clear(field)
    await userEvent.type(field, '5')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 's1', 300, 'adjust')
  })

  it('convierte la cantidad al cambiar la unidad y guardar sin tocar conserva los gramos', async () => {
    const leche = { ...LECHE, units: [{ id: 'vaso', name: 'Vaso', grams: 200 }], purchaseUnitId: 'vaso', portionUnitId: null }
    mocks.fetchFoods.mockResolvedValue(ok([...Object.values(FOODS), leche]))
    setup([item({ foodId: leche.id, quantity: 600 })])
    const field = await screen.findByLabelText('Cantidad que queda')
    expect(field).toHaveValue('3')
    await chooseUnit(userEvent.setup(), 'g')
    expect(field).toHaveValue('600')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(mocks.setStockQuantity).not.toHaveBeenCalled()
  })

  it('al cambiar de unidad convierte lo escrito, no lo que había', async () => {
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    setup([item({ foodId: FOODS.huevo.id, quantity: 480 })])
    const field = await screen.findByLabelText('Cantidad que queda')
    await userEvent.clear(field)
    await userEvent.type(field, '2')

    await chooseUnit(userEvent.setup(), 'g')

    expect(field).toHaveValue('120')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 's1', 120, 'adjust')
  })

  it('en unidades admite fracciones («1 1/2» y «½»)', async () => {
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    setup([item({ foodId: FOODS.huevo.id, quantity: 480 })])
    const field = await screen.findByLabelText('Cantidad que queda')

    await userEvent.clear(field)
    await userEvent.type(field, '1 1/2')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(mocks.setStockQuantity).toHaveBeenLastCalledWith('h1', 's1', 90, 'adjust')

    await userEvent.clear(screen.getByLabelText('Cantidad que queda'))
    await userEvent.type(screen.getByLabelText('Cantidad que queda'), '½')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(mocks.setStockQuantity).toHaveBeenLastCalledWith('h1', 's1', 30, 'adjust')
  })

  it('una cantidad que no vale no llama a la base de datos', async () => {
    setup([item()])
    const field = await screen.findByLabelText('Cantidad que queda (g)')

    await userEvent.clear(field)
    await userEvent.type(field, 'abc')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Pon una cantidad válida.')
    expect(mocks.setStockQuantity).not.toHaveBeenCalled()
  })

  it('las raciones de un plato tienen que ser enteras', async () => {
    setup([item({ foodId: null, dishId: 'd-lentejas', quantity: 3 })])
    const field = await screen.findByLabelText('Cantidad que queda (raciones)')

    await userEvent.clear(field)
    await userEvent.type(field, '2,5')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Las raciones van de 0 a 100')
    expect(mocks.setStockQuantity).not.toHaveBeenCalled()
  })

  it('desechar pide confirmación, descuenta todo y vuelve a su sitio en Stock', async () => {
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    const router = setup([item()])
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })
    mocks.fetchStock.mockResolvedValue(ok([]))

    await userEvent.click(screen.getByRole('button', { name: 'Desechar' }))
    expect(screen.getByText('¿Desechar todo lo que queda de Pechuga de pollo? Contará como comida tirada.')).toBeInTheDocument()
    expect(mocks.setStockQuantity).not.toHaveBeenCalled()
    await userEvent.click(screen.getAllByRole('button', { name: 'Desechar' })[0])

    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 's1', 0, 'discard')
    expect(await screen.findByText('Pantalla stock')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?sitio=fridge')
  })

  it('guardar sin tocar la cantidad no llama a la base de datos', async () => {
    setup([item()])
    await screen.findByLabelText('Cantidad que queda (g)')

    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.setStockQuantity).not.toHaveBeenCalled()
  })

  it('si la cantidad no son unidades exactas, cabecera y campo van en gramos', async () => {
    setup([item({ foodId: FOODS.huevo.id, quantity: 500 })])

    expect(await screen.findByLabelText('Cantidad que queda')).toHaveValue('500')
    expect(screen.getByText('500 g · Nevera')).toBeInTheDocument()
  })

  it('mil gramos se ven como 1000 g en la cabecera, igual que en el campo', async () => {
    setup([item({ quantity: 1000 })])

    expect(await screen.findByLabelText('Cantidad que queda (g)')).toHaveValue('1000')
    expect(screen.getByText('1000 g · Nevera')).toBeInTheDocument()
  })

  it('ajustar a 0 vuelve a la lista de su sitio', async () => {
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    const router = setup([item()])
    const field = await screen.findByLabelText('Cantidad que queda (g)')

    await userEvent.clear(field)
    await userEvent.type(field, '0')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 's1', 0, 'adjust')
    expect(await screen.findByText('Pantalla stock')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?sitio=fridge')
  })

  it('desechar navega sin recargar (no enseña «Ya no está en el stock»)', async () => {
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    setup([item()])
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })
    mocks.fetchStock.mockClear()

    await userEvent.click(screen.getByRole('button', { name: 'Desechar' }))
    await userEvent.click(screen.getAllByRole('button', { name: 'Desechar' })[0])

    expect(await screen.findByText('Pantalla stock')).toBeInTheDocument()
    expect(mocks.fetchStock).not.toHaveBeenCalled()
  })

  it('desechar un envase al que se llegó desde la ficha del alimento vuelve a ella', async () => {
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    const router = setup([item()], { pathname: '/stock/s1', state: { back: { to: '/stock/alimento/f1', label: 'Pechuga de pollo' } } })
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })

    await userEvent.click(screen.getByRole('button', { name: 'Desechar' }))
    await userEvent.click(screen.getAllByRole('button', { name: 'Desechar' })[0])

    expect(await screen.findByText('Pantalla alimento')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/stock/alimento/f1')
  })

  it('si la recarga falla con datos en pantalla ofrece reintentar encima del contenido', async () => {
    mocks.moveStock.mockResolvedValue(ok(null))
    setup([item()])
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })
    mocks.fetchStock.mockResolvedValue({ data: null, error: { message: 'boom' } })

    await userEvent.click(screen.getByRole('button', { name: 'Mover todo al congelador' }))

    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Pechuga de pollo' })).toBeInTheDocument()
    mocks.fetchStock.mockResolvedValue(ok([item({ location: 'freezer' })]))
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument())
  })

  it('un plato enseña cuándo se hizo', async () => {
    setup([item({ foodId: null, dishId: 'd-lentejas', quantity: 3 })])

    expect(await screen.findByText(/^Hecho el 3 nov/)).toBeInTheDocument()
  })

  it('cancelar la confirmación no desecha nada', async () => {
    setup([item()])
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })

    await userEvent.click(screen.getByRole('button', { name: 'Desechar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(mocks.setStockQuantity).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Desechar' })).toBeInTheDocument()
  })

  it('si falla la carga ofrece reintentar', async () => {
    setup(null)

    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar')
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
  })
})

describe('StockItemPage: descongelado (#313)', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchFoodPresence.mockResolvedValue({ data: new Map(), error: null })
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.moveStock.mockResolvedValue(ok(null))
    mocks.clearStockThawed.mockResolvedValue(ok(null))
  })

  it('dice desde cuándo y hasta cuándo, y deja quitar la marca', async () => {
    setup([item({ thawedOn: todayISO() })])

    expect(await screen.findByText(/^Descongelado hoy · gástalo antes/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'No está descongelado' }))
    expect(mocks.clearStockThawed).toHaveBeenCalledWith('h1', 's1')
  })

  it.each([
    ['a la despensa', /En la despensa se estropea/, 'Mover a la despensa', 'pantry'],
    ['al congelador', /no conviene volver a congelarlo/, 'Congelar', 'freezer'],
  ])('pregunta antes de mover lo descongelado a %s', async (place, question, confirm, to) => {
    setup([item({ thawedOn: todayISO() })])

    await userEvent.click(await screen.findByRole('button', { name: `Mover todo ${place}` }))
    expect(screen.getByText(question)).toBeInTheDocument()
    expect(mocks.moveStock).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: confirm }))
    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 's1', to)
  })

  it('recongelar lo descongelado no ofrece «Deshacer»: le daría plazo de más', async () => {
    setup([item({ thawedOn: todayISO() })])

    await userEvent.click(await screen.findByRole('button', { name: 'Mover todo al congelador' }))
    await userEvent.click(screen.getByRole('button', { name: 'Congelar' }))
    expect(await screen.findByText(/ahora en congelador/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  it('cancelar no mueve nada', async () => {
    setup([item({ thawedOn: todayISO() })])

    await userEvent.click(await screen.findByRole('button', { name: 'Mover todo a la despensa' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByText(/se estropea/)).not.toBeInTheDocument()
    expect(mocks.moveStock).not.toHaveBeenCalled()
  })
})
