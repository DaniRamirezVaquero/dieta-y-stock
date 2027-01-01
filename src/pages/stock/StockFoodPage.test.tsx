import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FOODS } from '@/test/dayFixtures'
import { addDays, todayISO } from '@/lib/dates'
import type { StockItem } from '@/lib/stock'
import { StockFoodPage } from './StockFoodPage'

const mocks = vi.hoisted(() => ({
  removeStock: vi.fn(),
  undoRemoveStock: vi.fn(),
  fetchFoodPresence: vi.fn(),
  useAuth: vi.fn(),
  fetchStock: vi.fn(),
  setStockQuantity: vi.fn(),
  moveStock: vi.fn(),
  openStock: vi.fn(),
  moveStockPart: vi.fn(),
  moveStockRefrozen: vi.fn(),
  clearStockThawed: vi.fn(),
  spendStockItem: vi.fn(),
  closeStock: vi.fn(),
  setStockOpenedOn: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
  replaceDietFood: vi.fn(),
  setFoodPresence: vi.fn(),
  loadShoppingStatic: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/stock', () => ({
  removeStock: mocks.removeStock,
  undoRemoveStock: mocks.undoRemoveStock,
  fetchStock: mocks.fetchStock,
  setStockQuantity: mocks.setStockQuantity,
  spendStockItem: mocks.spendStockItem,
  closeStock: mocks.closeStock,
  setStockOpenedOn: mocks.setStockOpenedOn,
  moveStock: mocks.moveStock,
  openStock: mocks.openStock,
  moveStockPart: mocks.moveStockPart,
  moveStockRefrozen: mocks.moveStockRefrozen,
  clearStockThawed: mocks.clearStockThawed,
}))
vi.mock('@/lib/foods', () => ({ fetchFoods: mocks.fetchFoods }))
vi.mock('@/lib/foodPresence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foodPresence')>()),
  fetchFoodPresence: mocks.fetchFoodPresence,
  setFoodPresence: mocks.setFoodPresence,
}))
vi.mock('@/lib/dishes', () => ({ fetchDishes: mocks.fetchDishes }))
vi.mock('@/lib/shoppingWeek', () => ({ loadShoppingStatic: mocks.loadShoppingStatic }))
vi.mock('@/lib/replaceFood', () => ({ replaceDietFood: mocks.replaceDietFood }))

const ok = <T,>(data: T) => ({ data, error: null })

function item(extra: Partial<StockItem> = {}): StockItem {
  return {
    id: 's1',
    foodId: FOODS.pollo.id,
    dishId: null,
    location: 'fridge',
    openedOn: null,
    listWeek: null,
    createdAt: '2026-11-03T10:00:00Z',
    quantity: 900,
    ...extra,
  }
}

function setup(foodId: string, search = '') {
  const router = createMemoryRouter(
    [
      { path: '/stock', element: <p>Pantalla stock</p> },
      { path: '/stock/nuevo', element: <p>Pantalla añadir</p> },
      { path: '/stock/alimento/:foodId', element: <StockFoodPage /> },
      { path: '/stock/:itemId', element: <p>Pantalla envase</p> },
    ],
    { initialEntries: [`/stock/alimento/${foodId}${search}`] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }))

describe('StockFoodPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map()))
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.loadShoppingStatic.mockResolvedValue(ok({ views: [], after: [], data: { plan: { batches: [] } } }))
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    mocks.removeStock.mockResolvedValue(ok(['m1']))
    mocks.undoRemoveStock.mockResolvedValue(ok(null))
    mocks.spendStockItem.mockResolvedValue(ok(100))
    mocks.closeStock.mockResolvedValue(ok(null))
    mocks.clearStockThawed.mockResolvedValue(ok(null))
    mocks.setStockOpenedOn.mockResolvedValue(ok(null))
    mocks.fetchStock.mockResolvedValue(
      ok([
        item({ id: 'a', quantity: 320, openedOn: '2020-01-01' }),
        item({ id: 'b', quantity: 310, location: 'freezer' }),
        item({ id: 'c', foodId: FOODS.huevo.id, quantity: 480 }),
      ]),
    )
  })

  const total = () => screen.getByTestId('food-total')
  const section = (name: string) => screen.getByRole('region', { name })
  const daysAgo = (days: number) => addDays(todayISO(), -days)

  it('enseña el total, dónde está y los envases por sitio, con el primer abierto desplegado', async () => {
    setup(FOODS.pollo.id, '?sitio=freezer')

    expect(await screen.findByRole('heading', { level: 1, name: FOODS.pollo.name })).toHaveClass('line-clamp-2')
    expect(total()).toHaveTextContent('630 g')
    expect(screen.getByText('En nevera y congelador')).toBeInTheDocument()
    const opened = within(section('Nevera')).getByRole('button', { name: /Envase abierto/ })
    expect(opened).toHaveAttribute('aria-expanded', 'true')
    const frozen = within(section('Congelador')).getByRole('button', { name: /Cerrado\s*310 g/ })
    expect(frozen).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('link', { name: 'Stock' })).toHaveAttribute('href', '/stock?sitio=freezer')
    // Cuatro acciones y solo en la fila desplegada.
    expect(screen.getAllByRole('button', { name: /^(Usar|Mover|Tirar|Corregir)$/ }).map((button) => button.textContent)).toEqual(['Usar', 'Mover', 'Tirar', 'Corregir'])

    await userEvent.click(frozen)
    expect(frozen).toHaveAttribute('aria-expanded', 'true')
    expect(opened).toHaveAttribute('aria-expanded', 'false')
  })

  it('suma cada sitio en gramos, nunca en kilos, y nombra los paquetes y el recongelado', async () => {
    mocks.fetchStock.mockResolvedValue(
      ok([
        item({ id: 'a', quantity: 220, openedOn: todayISO() }),
        item({ id: 'b', quantity: 700, location: 'freezer', pack: { no: 3, mealDate: '2026-11-05', meal: 'dinner', cut: 'filetes' } }),
        item({ id: 'c', quantity: 500, location: 'freezer', refrozen: true }),
        item({ id: 'd', quantity: 80, location: 'pantry' }),
      ]),
    )
    setup(FOODS.pollo.id)

    expect(await screen.findByText('En nevera, despensa y congelador')).toBeInTheDocument()
    expect(total()).toHaveTextContent('1.500 g')
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Nevera', 'Despensa', 'Congelador'])
    expect(within(section('Congelador')).getByText('1.200 g')).toBeInTheDocument()
    expect(within(section('Congelador')).getByRole('button', { name: /Paquete 3/ })).toHaveTextContent('Cena · jue 5 · filetes')
    expect(within(section('Congelador')).getByRole('button', { name: /Recongelado\s*500 g/ })).toBeInTheDocument()
  })

  it('junta los envases iguales en una fila y tira varios a la vez, con «Deshacer»', async () => {
    mocks.fetchStock.mockResolvedValue(ok(['a', 'b', 'c'].map((id) => item({ id, quantity: 300 }))))
    setup(FOODS.pollo.id)

    expect(await screen.findByText('300 g cada uno')).toBeInTheDocument()
    expect(screen.getByText('3 envases cerrados')).toBeInTheDocument()
    await press('Tirar')
    await userEvent.click(screen.getByRole('button', { name: 'Uno más' }))
    await userEvent.click(screen.getByRole('button', { name: 'Tirar 2 envases de la nevera' }))

    expect(mocks.removeStock).toHaveBeenCalledWith('h1', [{ itemId: 'a', quantity: 300 }, { itemId: 'b', quantity: 300 }], 'discard')
    expect(await screen.findByText('Tirados 2 envases de la nevera.')).toBeInTheDocument()
    await press('Deshacer')
    expect(mocks.undoRemoveStock).toHaveBeenCalledWith('h1', ['m1'])
  })

  it('tirar una parte dice cuánto y de dónde', async () => {
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'a', quantity: 500 })]))
    setup(FOODS.pollo.id)
    await press('Tirar')
    await userEvent.click(screen.getByRole('button', { name: 'Una parte' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Cantidad a tirar (g)' }), '180')
    await userEvent.click(screen.getByRole('button', { name: 'Tirar 180 g de la nevera' }))

    expect(mocks.removeStock).toHaveBeenCalledWith('h1', [{ itemId: 'a', quantity: 180 }], 'discard')
    expect(await screen.findByText('Tirados 180 g de la nevera.')).toBeInTheDocument()
  })

  it('con un solo envase la tarjeta no se pliega y se mueve con «Deshacer»', async () => {
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'a', quantity: 500 })]))
    mocks.moveStock.mockResolvedValue(ok(null))
    setup(FOODS.pollo.id)

    expect(await screen.findByRole('heading', { name: 'Envase' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cerrado/ })).not.toBeInTheDocument()
    await press('Mover')
    await press('Mover todo al congelador')
    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'a', 'freezer')
    expect(await screen.findByText(`${FOODS.pollo.name}: ahora en congelador.`)).toBeInTheDocument()
    await press('Deshacer')
    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'a', 'fridge')
  })

  it('se mueve una parte y «Deshacer» la devuelve sin marcarla como descongelada', async () => {
    mocks.moveStockPart.mockResolvedValue(ok('nuevo'))
    mocks.moveStock.mockResolvedValue(ok(null))
    setup(FOODS.pollo.id)
    await press('Mover')
    await press('Una parte')
    await press('Mover 160 g al congelador')

    expect(mocks.moveStockPart).toHaveBeenCalledWith('h1', 'a', 160, 'freezer')
    expect(await screen.findByText(`${FOODS.pollo.name}: 160 g al congelador.`)).toBeInTheDocument()
    await press('Deshacer')
    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'nuevo', 'fridge')
    expect(mocks.clearStockThawed).toHaveBeenCalledWith('h1', 'nuevo')
  })

  it('sin ninguno abierto despliega el primero', async () => {
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'b', location: 'freezer' }), item({ id: 'a', quantity: 200 })]))
    setup(FOODS.pollo.id)

    expect(await screen.findByRole('button', { name: /Cerrado\s*200 g/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByRole('button', { name: 'Mover' })).toHaveLength(1)
  })

  it('avisa de lo abierto que hay que gastar hoy', async () => {
    mocks.fetchFoods.mockResolvedValue(ok([{ ...FOODS.pollo, openDays: 3 }]))
    mocks.fetchStock.mockResolvedValue(
      ok([item({ id: 'a', quantity: 180, openedOn: daysAgo(3) }), item({ id: 'b', quantity: 400, location: 'freezer' })]),
    )
    setup(FOODS.pollo.id)

    expect(await screen.findByRole('note')).toHaveTextContent('Gasta hoy los 180 g abiertos de la nevera: es su último día.')
  })

  describe('Usar', () => {
    const field = () => screen.findByRole('textbox', { name: 'Cantidad usada (g)' })
    const open = async () => {
      setup(FOODS.pollo.id)
      await press('Usar')
    }

    it('una parte se apunta en ese envase y dice lo que queda', async () => {
      await open()
      expect(await field()).toHaveValue('')
      await userEvent.type(await field(), '100')
      expect(screen.getByText('Quedan 220 g. Cuenta como comido.')).toBeInTheDocument()
      await press('Usar 100 g')

      expect(mocks.spendStockItem).toHaveBeenCalledWith('h1', 'a', 100)
      expect(await screen.findByText('Usados 100 g de pechuga de pollo. Quedan 220 g en ese envase.')).toBeInTheDocument()
      expect(mocks.removeStock).not.toHaveBeenCalled()
    })

    it('usarlo todo lo vacía sin preguntar y se puede deshacer', async () => {
      await open()
      await press('Todo')
      await press('Usar los 320 g')

      expect(mocks.removeStock).toHaveBeenCalledWith('h1', [{ itemId: 'a', quantity: 320 }], 'consume')
      expect(await screen.findByText('Usados 320 g de pechuga de pollo.')).toBeInTheDocument()
      await press('Deshacer')
      expect(mocks.undoRemoveStock).toHaveBeenCalledWith('h1', ['m1'])
    })

    it('una cantidad que no vale no llama al servidor', async () => {
      await open()
      await userEvent.click(screen.getAllByRole('button', { name: 'Usar' })[1])

      expect(screen.getByRole('alert')).toHaveTextContent('Pon una cantidad válida.')
      expect(mocks.spendStockItem).not.toHaveBeenCalled()
    })

    it('el error del servidor se anuncia y conserva lo escrito', async () => {
      mocks.spendStockItem.mockResolvedValue({ data: null, error: { message: 'Esa cantidad no vale.' } })
      await open()
      await userEvent.type(await field(), '100')
      await press('Usar 100 g')

      expect(await screen.findByRole('alert')).toHaveTextContent('Esa cantidad no vale.')
      expect(await field()).toHaveValue('100')
      expect(mocks.fetchStock).toHaveBeenCalledTimes(1)
    })

    it('habla en la unidad de ración si el alimento la tiene', async () => {
      const aguacate = { ...FOODS.zanahoria, id: 'f-ag', name: 'Aguacate', units: [{ id: 'u', name: 'aguacate', grams: 200 }], portionUnitId: 'u' }
      mocks.fetchFoods.mockResolvedValue(ok([aguacate]))
      mocks.fetchStock.mockResolvedValue(ok([item({ id: 'x', foodId: aguacate.id, quantity: 400 })]))
      mocks.spendStockItem.mockResolvedValue(ok(50))
      setup(aguacate.id)
      await press('Usar')
      await userEvent.type(await screen.findByRole('textbox', { name: 'Cantidad usada' }), '¼')
      await press('Usar ¼ aguacate')

      expect(mocks.spendStockItem).toHaveBeenCalledWith('h1', 'x', 50)
      expect(await screen.findByText('Aguacate: usado ¼ aguacate. Quedan 350 g en ese envase.')).toBeInTheDocument()
    })

    it('un alimento por envases no se usa al gramo', async () => {
      mocks.fetchFoods.mockResolvedValue(ok([{ ...FOODS.yogur, stockMode: 'by_pack' as const }]))
      mocks.fetchStock.mockResolvedValue(ok([item({ id: 'c', foodId: FOODS.yogur.id, quantity: 650 })]))
      setup(FOODS.yogur.id)

      expect(await screen.findByText('Se gasta a ojo: solo baja con «Se acabó».')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Usar' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Se acabó' })).toBeInTheDocument()
    })
  })

  describe('Corregir', () => {
    beforeEach(() => {
      mocks.fetchStock.mockResolvedValue(ok([item({ id: 'a', quantity: 180, openedOn: daysAgo(2) })]))
    })
    const open = async () => {
      setup(FOODS.pollo.id)
      await press('Corregir')
    }

    it('guarda la cantidad y los días con un solo botón', async () => {
      await open()
      const field = screen.getByRole('textbox', { name: 'Quedan (g)' })
      await userEvent.clear(field)
      await userEvent.type(field, '100')
      await press('Un día más')
      expect(mocks.setStockOpenedOn).not.toHaveBeenCalled()
      await press('Guardar')

      expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 'a', 100, 'adjust')
      expect(mocks.setStockOpenedOn).toHaveBeenCalledWith('h1', 'a', daysAgo(3))
      expect(await screen.findByText(`${FOODS.pollo.name}: guardado.`)).toBeInTheDocument()
    })

    it('«Cerrado» lo cierra', async () => {
      await open()
      await press('Cerrado')
      await press('Guardar')

      expect(mocks.closeStock).toHaveBeenCalledWith('h1', 'a')
      expect(mocks.setStockQuantity).not.toHaveBeenCalled()
    })

    it('no deja ponerlo a 0: eso es «Usar» o «Tirar»', async () => {
      await open()
      const field = screen.getByRole('textbox', { name: 'Quedan (g)' })
      await userEvent.clear(field)
      await userEvent.type(field, '0')
      await press('Guardar')

      expect(screen.getByRole('alert')).toHaveTextContent('Para dejarlo a 0 usa «Usar» o «Tirar».')
      expect(mocks.setStockQuantity).not.toHaveBeenCalled()
    })

    it('para en el primer fallo y dice qué no se ha guardado', async () => {
      mocks.setStockQuantity.mockResolvedValue({ data: null, error: { message: 'Sin conexión.' } })
      await open()
      const field = screen.getByRole('textbox', { name: 'Quedan (g)' })
      await userEvent.clear(field)
      await userEvent.type(field, '100')
      await press('Un día más')
      await press('Guardar')

      expect(await screen.findByRole('alert')).toHaveTextContent('No se ha guardado la cantidad: Sin conexión.')
      expect(mocks.setStockOpenedOn).not.toHaveBeenCalled()
    })
  })

  it('un alimento sin envases dice que ya no queda y ofrece añadirlo', async () => {
    mocks.fetchStock.mockResolvedValue(ok([]))
    setup(FOODS.pollo.id)

    expect(await screen.findByText('No queda nada en casa')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Añadir al stock' })).toHaveAttribute('href', `/stock/nuevo?alimento=${FOODS.pollo.id}`)
  })

  it('con stock también ofrece «Añadir al stock», y un alimento por envase cuenta en envases', async () => {
    const product = { id: 'p', name: 'Leche', packaging: 'Brik', thumbnailUrl: null, sizeFormat: 'l' as const, unitSize: 1, totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null }
    const leche = { ...FOODS.pollo, id: 'leche', name: 'Leche', stockMode: 'by_pack' as const, mercadonaProduct: product }
    mocks.fetchFoods.mockResolvedValue(ok([leche]))
    mocks.fetchStock.mockResolvedValue(
      ok([
        item({ id: 'x', foodId: 'leche', quantity: 6000, location: 'pantry' }),
        item({ id: 'y', foodId: 'leche', quantity: 1000, location: 'fridge', openedOn: '2020-01-01' }),
      ]),
    )
    setup('leche')

    expect(await screen.findByTestId('food-total')).toHaveTextContent('7 briks')
    expect(screen.getByRole('button', { name: /Envase abierto.*1 brik/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /6 briks cerrados/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('link', { name: 'Añadir al stock' })).toHaveAttribute('href', '/stock/nuevo?alimento=leche')

    await userEvent.click(screen.getByRole('button', { name: 'No queda nada' }))
    expect(screen.getByRole('group', { name: /Se vacían los 7 briks de la nevera y la despensa\. No se puede deshacer\./ })).toBeInTheDocument()
  })

  it('un alimento de «hay / no hay» dice si hay en lugar de «ya no queda»', async () => {
    const fruta = { ...FOODS.zanahoria, id: 'f-fruta', name: 'Fruta', stockMode: 'presence' as const }
    mocks.fetchFoods.mockResolvedValue(ok([fruta]))
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map([[fruta.id, { foodId: fruta.id, inStock: true, listWeek: null }]])))
    setup(fruta.id)

    expect(await screen.findByText('Hay en casa.')).toBeInTheDocument()
    expect(screen.queryByText('No queda nada en casa')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Añadir al stock' })).not.toBeInTheDocument()
  })

  it('«No queda nada» pregunta y deja a cero todos los envases como consumidos', async () => {
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    setup(FOODS.pollo.id)

    await userEvent.click(await screen.findByRole('button', { name: 'No queda nada' }))
    expect(mocks.setStockQuantity).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: /Se vacían los 630 g de la nevera y el congelador\. No se puede deshacer\./ })).toBeInTheDocument()
    mocks.fetchStock.mockResolvedValue(ok([]))
    await userEvent.click(screen.getByRole('button', { name: 'Sí, se acabó' }))

    expect(mocks.setStockQuantity.mock.calls).toEqual([
      ['h1', 'a', 0, 'consume'],
      ['h1', 'b', 0, 'consume'],
    ])
    expect(await screen.findByText(`${FOODS.pollo.name}: ya no queda nada.`)).toBeInTheDocument()
    expect(screen.getByText('No queda nada en casa')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'No queda nada' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  it('«No queda nada» que falla a medias lo cuenta y enseña lo que sigue en casa', async () => {
    mocks.setStockQuantity.mockResolvedValueOnce(ok(null)).mockResolvedValueOnce({ data: null, error: { message: 'No se ha podido guardar.' } })
    setup(FOODS.pollo.id)

    await userEvent.click(await screen.findByRole('button', { name: 'No queda nada' }))
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'b', quantity: 310, location: 'freezer' })]))
    await userEvent.click(screen.getByRole('button', { name: 'Sí, se acabó' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
    expect(screen.getByTestId('food-total')).toHaveTextContent('310 g')
  })

  it('en un alimento de «hay / no hay», «No queda nada» es un toque y se deshace', async () => {
    const fruta = { ...FOODS.zanahoria, id: 'f-fruta', name: 'Fruta', stockMode: 'presence' as const }
    mocks.fetchFoods.mockResolvedValue(ok([fruta]))
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map([[fruta.id, { foodId: fruta.id, inStock: true, listWeek: null }]])))
    mocks.setFoodPresence.mockResolvedValue(ok(null))
    setup(fruta.id)

    await userEvent.click(await screen.findByRole('button', { name: 'No queda nada' }))
    expect(mocks.setFoodPresence).toHaveBeenCalledWith('h1', fruta.id, false)
    await userEvent.click(await screen.findByRole('button', { name: 'Deshacer' }))
    expect(mocks.setFoodPresence).toHaveBeenLastCalledWith('h1', fruta.id, true, null, null)
  })

  it('un alimento que no existe lo dice', async () => {
    setup('f-fantasma')

    expect(await screen.findByText('Este alimento ya no existe.')).toBeInTheDocument()
  })

  it('si falla la carga ofrece reintentar', async () => {
    mocks.fetchStock.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    setup(FOODS.pollo.id)

    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByRole('heading', { name: FOODS.pollo.name })).toBeInTheDocument()
  })
})

describe('StockFoodPage: lo que se usa a ojo', () => {
  const byPack = { ...FOODS.yogur, stockMode: 'by_pack' as const }

  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map()))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.loadShoppingStatic.mockResolvedValue(ok({ views: [], after: [], data: { plan: { batches: [] } } }))
    mocks.setStockQuantity.mockResolvedValue(ok(null))
  })

  it('«Se acabó» de un envase a ojo lo apunta como consumido y se puede deshacer', async () => {
    mocks.removeStock.mockResolvedValue(ok(['m1']))
    mocks.fetchFoods.mockResolvedValue(ok([byPack]))
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'c', foodId: byPack.id, quantity: 650, openedOn: '2020-01-01' })]))
    setup(byPack.id)
    await press('Se acabó')
    mocks.fetchStock.mockResolvedValue(ok([]))
    await press('Sí, se acabó')

    expect(mocks.removeStock).toHaveBeenCalledWith('h1', [{ itemId: 'c', quantity: 650 }], 'consume')
    expect(await screen.findByText(`${byPack.name}: envase acabado.`)).toBeInTheDocument()
    // Primero se pliega la fila; luego la ficha dice que no queda nada.
    expect(document.querySelector('[data-pack]')).toBeInTheDocument()
    expect(await screen.findByText('No queda nada en casa', undefined, { timeout: 2000 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeInTheDocument()
  })

  it('«Deshacer» a mitad del plegado deja la fila entera', async () => {
    mocks.removeStock.mockResolvedValue(ok(['m1']))
    mocks.undoRemoveStock.mockResolvedValue(ok(null))
    mocks.fetchFoods.mockResolvedValue(ok([byPack]))
    const stock = ok([item({ id: 'c', foodId: byPack.id, quantity: 650, openedOn: '2020-01-01' })])
    mocks.fetchStock.mockResolvedValue(stock)
    setup(byPack.id)
    await press('Se acabó')
    mocks.fetchStock.mockResolvedValue(ok([]))
    await press('Sí, se acabó')
    // Tic y nombre tachado mientras se pliega.
    expect(screen.getByText('Envase abierto')).toHaveClass('line-through')
    expect(document.querySelector('[data-pack]')?.closest('[inert]')).not.toBeNull()

    mocks.fetchStock.mockResolvedValue(stock)
    await press('Deshacer')

    await vi.waitFor(() => expect(document.querySelector('[data-pack]')?.closest('[inert]')).toBeNull())
    expect(screen.getByText('Envase abierto')).not.toHaveClass('line-through')
    await new Promise((resolve) => setTimeout(resolve, 700))
    expect(document.querySelector('[data-pack]')).toBeInTheDocument()
    expect(screen.queryByText('No queda nada en casa')).not.toBeInTheDocument()
  })

  it('«Se acabó» en un lote cerrado deja decir cuántos', async () => {
    const lot = { ...byPack, units: [{ id: 'u-botella', name: 'botella', grams: 1000 }], purchaseUnitId: 'u-botella', portionUnitId: null }
    mocks.removeStock.mockResolvedValue(ok(['m1']))
    mocks.fetchFoods.mockResolvedValue(ok([lot]))
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'l', foodId: lot.id, quantity: 3000 })]))
    setup(lot.id)

    await press('Se acabó')
    expect(screen.getByText('de 3')).toBeInTheDocument()
    await press('Uno más')
    await press('Se acabaron 2 botellas')

    expect(mocks.removeStock).toHaveBeenCalledWith('h1', [{ itemId: 'l', quantity: 2000 }], 'consume')
    expect(await screen.findByText(`${lot.name}: 2 botellas acabadas.`)).toBeInTheDocument()
  })

  it('«Poner en la dieta en lugar de…» cambia en la dieta el alimento elegido por este, tras ver los macros', async () => {
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map()))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.loadShoppingStatic.mockResolvedValue(ok({ views: [], after: [], data: { plan: { batches: [] } } }))
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.replaceDietFood.mockResolvedValue(ok(3))
    mocks.fetchStock.mockResolvedValue(ok([item({ quantity: 900 })]))
    setup(FOODS.pollo.id)

    await userEvent.click(await screen.findByRole('button', { name: 'Poner en la dieta en lugar de…' }))
    expect(screen.getByRole('button', { name: 'Cambiar en la dieta' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /Usar en lugar de/ }))
    await userEvent.click(await screen.findByRole('button', { name: FOODS.lentejas.name }))

    expect(screen.getByText(`Ahora: ${FOODS.lentejas.name}`)).toBeInTheDocument()
    expect(screen.getByText(`Después: ${FOODS.pollo.name}`)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar en la dieta' }))

    expect(mocks.replaceDietFood).toHaveBeenCalledWith('h1', FOODS.lentejas.id, FOODS.pollo.id)
    expect(await screen.findByText(`${FOODS.pollo.name} se usa en lugar de ${FOODS.lentejas.name} en la dieta.`)).toBeInTheDocument()
  })

  it('un fallo al cambiar se dice en el panel', async () => {
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map()))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.loadShoppingStatic.mockResolvedValue(ok({ views: [], after: [], data: { plan: { batches: [] } } }))
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.replaceDietFood.mockResolvedValue({ data: null, error: { message: 'Algún plato ya lleva ese alimento.' } })
    mocks.fetchStock.mockResolvedValue(ok([item({ quantity: 900 })]))
    setup(FOODS.pollo.id)

    await userEvent.click(await screen.findByRole('button', { name: 'Poner en la dieta en lugar de…' }))
    await userEvent.click(screen.getByRole('button', { name: /Usar en lugar de/ }))
    await userEvent.click(await screen.findByRole('button', { name: FOODS.lentejas.name }))
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar en la dieta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Algún plato ya lleva ese alimento.')
  })
})
