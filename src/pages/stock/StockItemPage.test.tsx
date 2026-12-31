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
  removeStock: vi.fn(),
  undoRemoveStock: vi.fn(),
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
  removeStock: mocks.removeStock,
  undoRemoveStock: mocks.undoRemoveStock,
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
const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }))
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
    await press('Corregir')
    expect(screen.getByText('7 días')).toBeInTheDocument()
    await press('Un día menos')
    await press('Guardar')

    expect(mocks.setStockOpenedOn).toHaveBeenCalledWith('h1', 's1', addDays(todayISO(), -6))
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
      await press('Mover')
      await press('Mover todo al congelador')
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

  it('muestra el nombre, la cantidad y el sitio, con las cuatro acciones', async () => {
    setup([item()])

    expect(await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })).toBeInTheDocument()
    expect(screen.getByText('500 g · Nevera')).toBeInTheDocument()
    for (const name of ['Usar', 'Mover', 'Tirar', 'Corregir']) expect(screen.getByRole('button', { name })).toHaveAttribute('aria-expanded', 'false')
  })

  it('«Una parte» saca un brik de la despensa a la nevera y «Deshacer» lo devuelve', async () => {
    mocks.fetchFoods.mockResolvedValue(ok([...Object.values(FOODS), LECHE]))
    mocks.moveStockPart.mockResolvedValue(ok('s2'))
    mocks.moveStock.mockResolvedValue(ok(null))
    setup([item({ foodId: LECHE.id, location: 'pantry', quantity: 7000 })])

    await press('Mover')
    await press('Una parte')
    expect(screen.getByLabelText('Cantidad')).toHaveValue('1')
    await userEvent.click(screen.getByRole('button', { name: /a la nevera$/ }))

    expect(mocks.moveStockPart).toHaveBeenCalledWith('h1', 's1', 1000, 'fridge')
    await userEvent.click(await screen.findByRole('button', { name: 'Deshacer' }))
    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 's2', 'pantry')
  })

  it('«Una parte» en gramos para lo que no tiene paquete', async () => {
    mocks.moveStockPart.mockResolvedValue(ok('s2'))
    setup([item({ quantity: 1400 })])

    await press('Mover')
    await press('Una parte')
    expect(screen.getByLabelText('Cantidad (g)')).toHaveValue('700')
    await userEvent.click(screen.getByRole('button', { name: 'Más' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mover 750 g al congelador' }))

    expect(mocks.moveStockPart).toHaveBeenCalledWith('h1', 's1', 750, 'freezer')
    expect(await screen.findByText('Pechuga de pollo: 750 g al congelador.')).toBeInTheDocument()
  })

  it('si mover una parte falla enseña el error', async () => {
    mocks.moveStockPart.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
    setup([item({ quantity: 1400 })])

    await press('Mover')
    await press('Una parte')
    await userEvent.click(screen.getByRole('button', { name: /al congelador$/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
  })

  it('un plato no se parte ni se «usa»', async () => {
    setup([item({ foodId: null, dishId: LENTEJAS_ID, quantity: 3 })])
    await press('Mover')
    expect(screen.queryByRole('button', { name: 'Una parte' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Usar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mover todo al congelador' })).toBeInTheDocument()
  })

  it('«Cerrado» deshace el abierto', async () => {
    mocks.closeStock.mockResolvedValue(ok(null))
    setup([item({ openedOn: '2026-11-01' })])
    expect(await screen.findByText(/Abierto hace \d+ días/)).toBeInTheDocument()
    mocks.fetchStock.mockResolvedValue(ok([item()]))

    await press('Corregir')
    await press('Cerrado')
    await press('Guardar')

    expect(mocks.closeStock).toHaveBeenCalledWith('h1', 's1')
    await waitFor(() => expect(screen.queryByText(/Abierto hace/)).not.toBeInTheDocument())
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

    await press('Mover')
    await press('Mover todo al congelador')

    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 's1', 'freezer')
    expect(await screen.findByText('500 g · Congelador')).toBeInTheDocument()
      })

  it('no ofrece mover al sitio en el que ya está', async () => {
    setup([item()])
    await press('Mover')

    expect(screen.queryByRole('button', { name: /a la nevera$/ })).not.toBeInTheDocument()
  })

  it('si mover falla muestra el error junto a la acción y no cambia nada', async () => {
    mocks.moveStock.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar. Inténtalo de nuevo.' } })
    setup([item()])
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })

    await press('Mover')
    await press('Mover todo a la despensa')

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    expect(screen.getByText('500 g · Nevera')).toBeInTheDocument()
  })

  it('al abrir un envase separado del lote va al envase nuevo', async () => {
    mocks.openStock.mockResolvedValue(ok('s2'))
    const router = setup([item({ quantity: 240 })])
    await press('Corregir')
    const today = new Date().toISOString().slice(0, 10)
    mocks.fetchStock.mockResolvedValue(ok([item({ quantity: 160 }), item({ id: 's2', quantity: 80, openedOn: today })]))
    await press('Abierto')
    await press('Guardar')

    await waitFor(() => expect(router.state.location.pathname).toBe('/stock/s2'))
    expect(mocks.openStock).toHaveBeenCalledWith('h1', 's1')
  })

  it('un plato se corrige en raciones enteras y no se abre', async () => {
    setup([item({ foodId: null, dishId: 'd-lentejas', quantity: 3 })])
    await press('Corregir')
    expect(screen.queryByRole('button', { name: 'Abierto' })).not.toBeInTheDocument()
    const field = screen.getByLabelText('Quedan (raciones)')
    expect(field).toHaveValue('3')
    await userEvent.clear(field)
    await userEvent.type(field, '2,5')
    await press('Guardar')

    expect(screen.getByRole('alert')).toHaveTextContent('Las raciones van de 1 a 100')
    expect(mocks.setStockQuantity).not.toHaveBeenCalled()
  })

  it('si la recarga falla con datos en pantalla ofrece reintentar encima del contenido', async () => {
    mocks.moveStock.mockResolvedValue(ok(null))
    setup([item()])
    await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })
    mocks.fetchStock.mockResolvedValue({ data: null, error: { message: 'boom' } })

    await press('Mover')
    await press('Mover todo al congelador')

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

  it('ajusta en la unidad del alimento, con fracciones, y convierte a gramos', async () => {
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    setup([item({ foodId: FOODS.huevo.id, quantity: 480 })])
    await press('Corregir')
    const field = screen.getByLabelText('Quedan')
    expect(field).toHaveValue('8')
    await userEvent.clear(field)
    await userEvent.type(field, '1 1/2')
    await press('Guardar')

    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 's1', 90, 'adjust')
  })

  it('guardar sin tocar nada no llama a la base de datos, aunque se cambie de unidad', async () => {
    setup([item({ foodId: FOODS.huevo.id, quantity: 480 })])
    await press('Corregir')
    await chooseUnit(userEvent.setup(), 'g')
    expect(screen.getByLabelText('Quedan')).toHaveValue('480')
    await press('Guardar')

    expect(mocks.setStockQuantity).not.toHaveBeenCalled()
  })

  it('tirarlo todo lo dice y deja deshacer en la misma pantalla', async () => {
    mocks.removeStock.mockResolvedValue(ok(['m1']))
    mocks.undoRemoveStock.mockResolvedValue(ok(null))
    setup([item()], { pathname: '/stock/s1', state: { back: { to: '/stock/alimento/f1', label: 'Pechuga de pollo' } } })
    await press('Tirar')
    mocks.fetchStock.mockResolvedValue(ok([]))
    await press('Tirar 500 g de la nevera')

    expect(mocks.removeStock).toHaveBeenCalledWith('h1', [{ itemId: 's1', quantity: 500 }], 'discard')
    expect(await screen.findByText('Ya no está en el stock.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Pechuga de pollo' })).toHaveAttribute('href', '/stock/alimento/f1')
    mocks.fetchStock.mockResolvedValue(ok([item()]))
    await press('Deshacer')

    expect(mocks.undoRemoveStock).toHaveBeenCalledWith('h1', ['m1'])
    expect(await screen.findByRole('heading', { level: 1, name: 'Pechuga de pollo' })).toBeInTheDocument()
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
    await press('Corregir')
    await press('No está descongelado')
    expect(mocks.clearStockThawed).toHaveBeenCalledWith('h1', 's1')
  })

  it.each([
    ['a la despensa', /En la despensa se estropea/, 'Mover a la despensa', 'pantry'],
    ['al congelador', /no conviene volver a congelarlo/, 'Congelar', 'freezer'],
  ])('pregunta antes de mover lo descongelado a %s', async (place, question, confirm, to) => {
    setup([item({ thawedOn: todayISO() })])

    await press('Mover')
    await press(`Mover todo ${place}`)
    expect(screen.getByText(question)).toBeInTheDocument()
    expect(mocks.moveStock).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: confirm }))
    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 's1', to)
  })

  it('recongelar lo descongelado no ofrece «Deshacer»: le daría plazo de más', async () => {
    setup([item({ thawedOn: todayISO() })])

    await press('Mover')
    await press('Mover todo al congelador')
    await userEvent.click(screen.getByRole('button', { name: 'Congelar' }))
    expect(await screen.findByText(/ahora en congelador/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  it('cancelar no mueve nada', async () => {
    setup([item({ thawedOn: todayISO() })])

    await press('Mover')
    await press('Mover todo a la despensa')
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByText(/se estropea/)).not.toBeInTheDocument()
    expect(mocks.moveStock).not.toHaveBeenCalled()
  })
})
