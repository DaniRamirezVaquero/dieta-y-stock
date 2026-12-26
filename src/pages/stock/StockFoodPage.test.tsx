import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FOODS } from '@/test/dayFixtures'
import { todayISO } from '@/lib/dates'
import type { StockItem } from '@/lib/stock'
import { StockFoodPage } from './StockFoodPage'

const mocks = vi.hoisted(() => ({
  fetchFoodPresence: vi.fn(),
  useAuth: vi.fn(),
  fetchStock: vi.fn(),
  setStockQuantity: vi.fn(),
  moveStock: vi.fn(),
  openStock: vi.fn(),
  spendFoodStock: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
  replaceDietFood: vi.fn(),
  setFoodPresence: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/stock', () => ({
  fetchStock: mocks.fetchStock,
  setStockQuantity: mocks.setStockQuantity,
  spendFoodStock: mocks.spendFoodStock,
  moveStock: mocks.moveStock,
  openStock: mocks.openStock,
}))
vi.mock('@/lib/foods', () => ({ fetchFoods: mocks.fetchFoods }))
vi.mock('@/lib/foodPresence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foodPresence')>()),
  fetchFoodPresence: mocks.fetchFoodPresence,
  setFoodPresence: mocks.setFoodPresence,
}))
vi.mock('@/lib/dishes', () => ({ fetchDishes: mocks.fetchDishes }))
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

const confirmFinish = () => userEvent.click(screen.getByRole('button', { name: 'Sí, se acabó' }))

describe('StockFoodPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map()))
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    mocks.spendFoodStock.mockResolvedValue(ok(200))
    mocks.fetchStock.mockResolvedValue(
      ok([
        item({ id: 'a', quantity: 320, openedOn: '2020-01-01' }),
        item({ id: 'b', quantity: 310, location: 'freezer' }),
        item({ id: 'c', foodId: FOODS.huevo.id, quantity: 480 }),
      ]),
    )
  })

  it('enseña el total, los sitios y un recipiente por envase que lleva a su ficha', async () => {
    const router = setup(FOODS.pollo.id, '?sitio=freezer')

    expect(await screen.findByRole('heading', { name: FOODS.pollo.name })).toBeInTheDocument()
    expect(screen.getByText('630')).toHaveTextContent('630 g')
    expect(screen.getByText('En casa')).toBeInTheDocument()
    const places = within(screen.getByRole('list', { name: 'Dónde está' })).getAllByRole('listitem')
    expect(places.map((place) => place.textContent)).toEqual([
      expect.stringMatching(/^Nevera320 gAbierto hace \d+ días$/),
      'Congelador310 g1 envase',
    ])
    const rows = within(screen.getByRole('heading', { name: 'Envases' }).closest('section') as HTMLElement).getAllByRole('link')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('Nevera')).toBeInTheDocument()
    expect(within(rows[0]).getByText(/Abierto hace \d+ días/)).toBeInTheDocument()
    expect(within(rows[1]).getByText('Congelador')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Stock' })).toHaveAttribute('href', '/stock?sitio=freezer')
    expect(screen.queryByText('8 ud')).not.toBeInTheDocument()

    await userEvent.click(rows[1])
    expect(router.state.location.pathname).toBe('/stock/b')
  })

  it('cuenta los envases de cada sitio y suma sus cantidades', async () => {
    mocks.fetchStock.mockResolvedValue(
      ok([
        item({ id: 'a', quantity: 220, openedOn: todayISO() }),
        ...['b', 'c', 'd'].map((id) => item({ id, quantity: 400, location: 'freezer' })),
        item({ id: 'e', quantity: 80, location: 'pantry' }),
      ]),
    )
    setup(FOODS.pollo.id)

    const places = within(await screen.findByRole('list', { name: 'Dónde está' })).getAllByRole('listitem')
    expect(places.map((place) => place.textContent)).toEqual(['Nevera220 gAbierto hoy', 'Congelador1.200 g3 envases', 'Despensa80 g1 envase'])
    // El total va en gramos, como las partes, para que se sumen de un vistazo.
    expect(screen.getByText('1.500')).toHaveTextContent('1.500 g')
  })

  it.each([
    ['fridge', 'En la nevera'],
    ['freezer', 'En el congelador'],
    ['pantry', 'En la despensa'],
  ] as const)('con todo en un sitio (%s) lo dice bajo el nombre y no repite el total en un panel', async (location, text) => {
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'a', quantity: 450, location }), item({ id: 'b', quantity: 300, location })]))
    setup(FOODS.pollo.id)

    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.queryByText('En casa')).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Dónde está' })).not.toBeInTheDocument()
    expect(screen.getByText('750')).toHaveTextContent('750 g')
  })

  it('con todo en un sitio cada envase dice si está abierto o cerrado, no dónde está', async () => {
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'a', quantity: 450, openedOn: todayISO() }), item({ id: 'b', quantity: 300 })]))
    setup(FOODS.pollo.id)

    const section = (await screen.findByRole('heading', { name: 'Envases' })).closest('section') as HTMLElement
    const rows = within(section).getAllByRole('link')
    expect(rows.map((row) => row.textContent)).toEqual([expect.stringMatching(/^Abierto hoy450/), expect.stringMatching(/^Cerrado300/)])
  })

  it('con un solo envase se traslada y se abre desde la ficha, y el traslado se deshace', async () => {
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'a', quantity: 500 })]))
    mocks.moveStock.mockResolvedValue(ok(null))
    mocks.openStock.mockResolvedValue(ok('a'))
    setup(FOODS.pollo.id)
    await screen.findByRole('heading', { name: 'Envases' })

    await userEvent.click(screen.getByRole('button', { name: 'Congelador' }))
    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'a', 'freezer')
    expect(await screen.findByText(`${FOODS.pollo.name}: ahora en congelador.`)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 'a', 'fridge')

    await userEvent.click(screen.getByRole('button', { name: 'Marcar abierto' }))
    expect(mocks.openStock).toHaveBeenCalledWith('h1', 'a')
  })

  it('con varios envases no ofrece trasladar ni abrir: no se sabría cuál', async () => {
    setup(FOODS.pollo.id)
    await screen.findByRole('heading', { name: 'Envases' })
    expect(screen.queryByRole('group', { name: 'Mover a' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar abierto' })).not.toBeInTheDocument()
  })

  it('el nombre va en una línea y un toque lo despliega entero', async () => {
    setup(FOODS.pollo.id)

    const title = await screen.findByRole('button', { name: FOODS.pollo.name })
    expect(title).toHaveAttribute('aria-expanded', 'false')
    expect(title).toHaveAttribute('title', FOODS.pollo.name)
    expect(title).toHaveClass('truncate')
    await userEvent.click(title)
    expect(title).toHaveAttribute('aria-expanded', 'true')
    expect(title).not.toHaveClass('truncate')
  })

  it('un alimento sin envases dice que ya no queda y ofrece añadirlo', async () => {
    mocks.fetchStock.mockResolvedValue(ok([]))
    setup(FOODS.pollo.id)

    expect(await screen.findByText('Ya no queda en casa.')).toBeInTheDocument()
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

    const section = (await screen.findByRole('heading', { name: 'Envases' })).closest('section') as HTMLElement
    expect(within(section).getByText('6 briks')).toBeInTheDocument()
    expect(within(section).getByText('1 brik')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Añadir al stock' })).toHaveAttribute('href', '/stock/nuevo?alimento=leche')
    // Arriba ya va en envases: los paneles no repiten «1 envase».
    const places = within(screen.getByRole('list', { name: 'Dónde está' }))
    expect(places.queryByText(/envases?$/)).not.toBeInTheDocument()
    expect(screen.getByText('7')).toHaveTextContent('7 briks')
  })

  it('un alimento de «hay / no hay» dice si hay en lugar de «ya no queda»', async () => {
    const fruta = { ...FOODS.zanahoria, id: 'f-fruta', name: 'Fruta', stockMode: 'presence' as const }
    mocks.fetchFoods.mockResolvedValue(ok([fruta]))
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map([[fruta.id, { foodId: fruta.id, inStock: true, listWeek: null }]])))
    setup(fruta.id)

    expect(await screen.findByText('Hay en casa.')).toBeInTheDocument()
    expect(screen.queryByText('Ya no queda en casa.')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Añadir al stock' })).not.toBeInTheDocument()
  })

  it('«No queda nada» pregunta y deja a cero todos los envases como consumidos', async () => {
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    setup(FOODS.pollo.id)

    await userEvent.click(await screen.findByRole('button', { name: 'No queda nada' }))
    expect(mocks.setStockQuantity).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: /Se vacían los 2 envases\. No se puede deshacer\./ })).toBeInTheDocument()
    mocks.fetchStock.mockResolvedValue(ok([]))
    await userEvent.click(screen.getByRole('button', { name: 'Sí, se acabó' }))

    expect(mocks.setStockQuantity.mock.calls).toEqual([
      ['h1', 'a', 0, 'consume'],
      ['h1', 'b', 0, 'consume'],
    ])
    expect(await screen.findByText(`${FOODS.pollo.name}: ya no queda nada.`)).toBeInTheDocument()
    expect(screen.getByText('Ya no queda en casa.')).toBeInTheDocument()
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
    expect(screen.getByText('310')).toHaveTextContent('310 g')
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
    expect(mocks.setFoodPresence).toHaveBeenLastCalledWith('h1', fruta.id, true)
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

  describe('Usar', () => {
    const useField = () => screen.findByRole('textbox', { name: 'Usar (g)' })

    it('gasta lo escrito, cuenta lo usado y recarga el stock', async () => {
      setup(FOODS.pollo.id)
      const field = await useField()
      expect(field).toHaveValue('50')
      await userEvent.clear(field)
      await userEvent.type(field, '200')
      await userEvent.click(screen.getByRole('button', { name: 'Usar' }))

      expect(mocks.spendFoodStock).toHaveBeenCalledWith('h1', FOODS.pollo.id, 200)
      expect(await screen.findByText('Usados 200 g de pechuga de pollo.')).toBeInTheDocument()
      expect(mocks.fetchStock).toHaveBeenCalledTimes(2)
    })

    it('los botones − y + mueven el campo de 50 en 50 g', async () => {
      setup(FOODS.pollo.id)
      const field = await useField()
      await userEvent.click(screen.getByRole('button', { name: 'Más g' }))
      expect(field).toHaveValue('100')
      await userEvent.click(screen.getByRole('button', { name: 'Menos g' }))
      await userEvent.click(screen.getByRole('button', { name: 'Menos g' }))
      expect(field).toHaveValue('50')
    })

    it('si había menos de lo pedido lo dice', async () => {
      mocks.spendFoodStock.mockResolvedValue(ok(120))
      setup(FOODS.pollo.id)
      const field = await useField()
      await userEvent.clear(field)
      await userEvent.type(field, '200')
      await userEvent.click(screen.getByRole('button', { name: 'Usar' }))

      expect(await screen.findByText('Solo quedaban 120 g: apuntado lo que había.')).toBeInTheDocument()
    })

    it('una cantidad que no vale no llama al servidor', async () => {
      setup(FOODS.pollo.id)
      const field = await useField()
      await userEvent.clear(field)
      await userEvent.type(field, 'abc')
      await userEvent.click(screen.getByRole('button', { name: 'Usar' }))

      expect(screen.getByRole('alert')).toHaveTextContent('Pon una cantidad válida.')
      expect(mocks.spendFoodStock).not.toHaveBeenCalled()
    })

    it('el error del servidor se anuncia y no recarga', async () => {
      mocks.spendFoodStock.mockResolvedValue({ data: null, error: { message: 'Esa cantidad no vale.' } })
      setup(FOODS.pollo.id)
      await userEvent.click(await screen.findByRole('button', { name: 'Usar' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('Esa cantidad no vale.')
      expect(mocks.fetchStock).toHaveBeenCalledTimes(1)
    })

    it('habla en unidades de ración con ¼ si el alimento la tiene', async () => {
      const aguacate = { ...FOODS.zanahoria, id: 'f-ag', name: 'Aguacate', units: [{ id: 'u', name: 'aguacate', grams: 200 }], portionUnitId: 'u' }
      mocks.fetchFoods.mockResolvedValue(ok([aguacate]))
      mocks.fetchStock.mockResolvedValue(ok([item({ id: 'x', foodId: aguacate.id, quantity: 400 })]))
      mocks.spendFoodStock.mockResolvedValue(ok(50))
      setup(aguacate.id)
      const field = await screen.findByRole('textbox', { name: 'Usar' })
      await userEvent.click(screen.getByRole('button', { name: 'Menos aguacate' }))
      expect(field).toHaveValue('¾')
      await userEvent.click(screen.getByRole('button', { name: 'Menos aguacate' }))
      await userEvent.click(screen.getByRole('button', { name: 'Menos aguacate' }))
      expect(field).toHaveValue('¼')
      await userEvent.click(screen.getByRole('button', { name: 'Usar' }))

      expect(mocks.spendFoodStock).toHaveBeenCalledWith('h1', 'f-ag', 50)
      expect(await screen.findByText('Aguacate: usado ¼ aguacate.')).toBeInTheDocument()
    })

    it('un alimento por envase no se usa al gramo: solo «Se acabó»', async () => {
      mocks.fetchFoods.mockResolvedValue(ok([{ ...FOODS.yogur, stockMode: 'by_pack' as const }]))
      mocks.fetchStock.mockResolvedValue(ok([item({ id: 'c', foodId: FOODS.yogur.id, quantity: 650 })]))
      setup(FOODS.yogur.id)

      await screen.findByRole('heading', { name: 'Envases' })
      expect(screen.queryByRole('textbox', { name: /Usar/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Usar' })).not.toBeInTheDocument()
    })

    it('un alimento «hay / no hay» no se usa', async () => {
      const fruta = { ...FOODS.zanahoria, id: 'f-fruta', name: 'Fruta', stockMode: 'presence' as const }
      mocks.fetchFoods.mockResolvedValue(ok([fruta]))
      setup(fruta.id)

      await screen.findByRole('heading', { name: 'Fruta' })
      expect(screen.queryByRole('button', { name: 'Usar' })).not.toBeInTheDocument()
    })
  })
})

describe('StockFoodPage: lo que se usa a ojo', () => {
  const byPack = { ...FOODS.yogur, stockMode: 'by_pack' as const }

  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map()))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.setStockQuantity.mockResolvedValue(ok(null))
  })

  it('«Se acabó» de un envase a ojo lo apunta como consumido y lo cuenta', async () => {
    mocks.fetchFoods.mockResolvedValue(ok([byPack]))
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'c', foodId: byPack.id, quantity: 650, openedOn: '2020-01-01' })]))
    setup(byPack.id)
    const button = await screen.findByRole('button', { name: `Se acabó: ${byPack.name}, nevera` })
    expect(screen.getAllByText('A ojo').length).toBeGreaterThan(0)
    mocks.fetchStock.mockResolvedValue(ok([]))

    await userEvent.click(button)
    expect(mocks.setStockQuantity).not.toHaveBeenCalled()
    await confirmFinish()

    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 'c', 0, 'consume')
    expect(await screen.findByText(`${byPack.name}: envase dado por acabado.`)).toBeInTheDocument()
    expect(screen.getByText('Ya no queda en casa.')).toBeInTheDocument()
  })

  it('«Se acabó» en un lote cerrado quita un solo envase y dice lo que queda', async () => {
    const lot = { ...byPack, units: [{ id: 'u-botella', name: 'botella', grams: 1000 }], purchaseUnitId: 'u-botella', portionUnitId: null }
    mocks.fetchFoods.mockResolvedValue(ok([lot]))
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'l', foodId: lot.id, quantity: 3000 })]))
    setup(lot.id)

    const button = await screen.findByRole('button', { name: `Se acabó uno: ${lot.name}, nevera` })
    expect(button).toHaveAccessibleDescription(/3 botellas/)
    await userEvent.click(button)
    expect(screen.getByRole('group', { name: /Quedarán 2 botellas\. No se puede deshacer\./ })).toBeInTheDocument()
    await confirmFinish()

    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 'l', 2000, 'consume')
    expect(await screen.findByText(`${lot.name}: un envase acabado, quedan 2 botellas.`)).toBeInTheDocument()
  })
  it('«Usar este en lugar de…» cambia en la dieta el alimento elegido por este, tras ver los macros', async () => {
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map()))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.replaceDietFood.mockResolvedValue(ok(3))
    mocks.fetchStock.mockResolvedValue(ok([item({ quantity: 900 })]))
    setup(FOODS.pollo.id)

    await userEvent.click(await screen.findByRole('button', { name: 'Usar este en lugar de…' }))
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
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.replaceDietFood.mockResolvedValue({ data: null, error: { message: 'Algún plato ya lleva ese alimento.' } })
    mocks.fetchStock.mockResolvedValue(ok([item({ quantity: 900 })]))
    setup(FOODS.pollo.id)

    await userEvent.click(await screen.findByRole('button', { name: 'Usar este en lugar de…' }))
    await userEvent.click(screen.getByRole('button', { name: /Usar en lugar de/ }))
    await userEvent.click(await screen.findByRole('button', { name: FOODS.lentejas.name }))
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar en la dieta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Algún plato ya lleva ese alimento.')
  })
})
