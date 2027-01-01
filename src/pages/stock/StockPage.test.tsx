import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DISHES, FOODS } from '@/test/dayFixtures'
import type { StockItem } from '@/lib/stock'
import { StockPage } from './StockPage'

const mocks = vi.hoisted(() => ({
  fetchFoodPresence: vi.fn(),
  setFoodPresence: vi.fn(),
  useAuth: vi.fn(),
  fetchStock: vi.fn(),
  setStockQuantity: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/stock', () => ({ fetchStock: mocks.fetchStock, setStockQuantity: mocks.setStockQuantity }))
vi.mock('@/lib/foods', () => ({ fetchFoods: mocks.fetchFoods }))
vi.mock('@/lib/foodPresence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foodPresence')>()),
  fetchFoodPresence: mocks.fetchFoodPresence,
  setFoodPresence: mocks.setFoodPresence,
}))
vi.mock('@/lib/dishes', () => ({ fetchDishes: mocks.fetchDishes }))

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

const STOCK: StockItem[] = [
  item({ id: 'a', foodId: FOODS.pollo.id, quantity: 900 }),
  item({ id: 'b', foodId: FOODS.huevo.id, quantity: 480 }),
  item({ id: 'c', foodId: FOODS.yogur.id, quantity: 250, openedOn: '2020-01-01' }),
  item({ id: 'd', foodId: null, dishId: 'd-lentejas', location: 'fridge', quantity: 3 }),
  item({ id: 'e', foodId: FOODS.arroz.id, location: 'pantry', quantity: 1350 }),
  item({ id: 'f', foodId: FOODS.salmon.id, location: 'freezer', quantity: 400 }),
]

function setup(url = '/stock') {
  const router = createMemoryRouter(
    [
      { path: '/stock', element: <StockPage /> },
      { path: '/stock/nuevo', element: <p>Pantalla añadir</p> },
      { path: '/stock/alimento/:foodId', element: <p>Pantalla alimento</p> },
      { path: '/stock/:itemId', element: <p>Pantalla envase</p> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
  return { router }
}

describe('StockPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchFoodPresence.mockResolvedValue({ data: new Map(), error: null })
    mocks.setFoodPresence.mockResolvedValue({ data: null, error: null })
    mocks.fetchStock.mockResolvedValue(ok(STOCK))
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.fetchDishes.mockResolvedValue(ok([...DISHES.values()]))
  })

  it('abre en la nevera con una fila por alimento y el resumen de toda la casa', async () => {
    setup()

    expect(await screen.findByText('Yogur natural')).toBeInTheDocument()
    expect(screen.queryByText(/productos en casa/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nevera' })).toHaveAttribute('aria-pressed', 'true')
    const yogur = screen.getByRole('link', { name: /Yogur natural/ })
    expect(within(yogur).getByText('1 abierto')).toBeInTheDocument()
    const pollo = screen.getByRole('link', { name: /Pechuga de pollo/ })
    expect(within(pollo).getByText('900 g')).toBeInTheDocument()
    expect(within(pollo).getByText('1 cerrado')).toBeInTheDocument()
    expect(within(screen.getByRole('link', { name: /Huevo/ })).getByText('8 ud')).toBeInTheDocument()
    const prepared = screen.getByRole('heading', { name: 'Platos preparados' }).closest('section') as HTMLElement
    expect(within(prepared).getByText('Lentejas con pollo')).toBeInTheDocument()
    expect(within(prepared).getByText('3 rac.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Envases abiertos' })).not.toBeInTheDocument()
    expect(screen.queryByText('Arroz')).not.toBeInTheDocument()
  })

  it('con texto suma toda la casa y desglosa por sitio', async () => {
    mocks.fetchStock.mockResolvedValue(
      ok([item({ id: 'a', quantity: 600 }), item({ id: 'b', location: 'freezer', quantity: 800 })]),
    )
    setup()

    await userEvent.type(await screen.findByRole('searchbox', { name: '¿Tengo…?' }), 'pollo')

    const row = screen.getByRole('link', { name: /Pechuga de pollo/ })
    expect(screen.getAllByRole('link', { name: /Pechuga de pollo/ })).toHaveLength(1)
    expect(within(row).getByText('1,4 kg')).toBeInTheDocument()
    expect(within(row).getByText('Nevera 600 g · Congelador 800 g')).toBeInTheDocument()
  })

  it('lo recién comprado no hereda el aviso: la fila dice cuánto es lo abierto (#306)', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-04T12:00:00') })
    mocks.fetchFoods.mockResolvedValue(ok([{ ...FOODS.salmon, openDays: 2 }]))
    mocks.fetchStock.mockResolvedValue(
      ok([
        item({ id: 'a', foodId: FOODS.salmon.id, quantity: 320, openedOn: '2026-11-03' }),
        item({ id: 'b', foodId: FOODS.salmon.id, quantity: 400 }),
      ]),
    )
    setup()

    const row = await screen.findByRole('link', { name: /Salmón/ })
    expect(within(row).getByText('720 g')).toBeInTheDocument()
    expect(within(row).getByText('Abierto ayer: 320 g · gástalo mañana')).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('si todo lo que hay es lo abierto, el aviso no repite la cantidad', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-04T12:00:00') })
    mocks.fetchFoods.mockResolvedValue(ok([{ ...FOODS.salmon, openDays: 2 }]))
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'a', foodId: FOODS.salmon.id, quantity: 320, openedOn: '2026-11-03' })]))
    setup()

    const row = await screen.findByRole('link', { name: /Salmón/ })
    expect(within(row).getByText('Abierto ayer · gástalo mañana')).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('en un sitio dice lo que hay en él y, aparte, lo que hay en otro', async () => {
    mocks.fetchStock.mockResolvedValue(
      ok([item({ id: 'a', quantity: 600 }), item({ id: 'b', location: 'freezer', quantity: 800 })]),
    )
    setup()

    const row = await screen.findByRole('link', { name: /Pechuga de pollo/ })
    expect(within(row).getByText('600 g')).toBeInTheDocument()
    expect(within(row).getByText('y 800 g en el congelador')).toBeInTheDocument()
  })

  it('buscar muestra todos los sitios, cuenta lo que sale y se acuerda del texto', async () => {
    const view = setup()
    await screen.findByText('Pechuga de pollo')

    await userEvent.type(screen.getByRole('searchbox', { name: '¿Tengo…?' }), 'arro')

    expect(screen.getByText('Arroz')).toBeInTheDocument()
    expect(screen.queryByText('Pechuga de pollo')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nevera' })).not.toBeInTheDocument()
    expect(screen.getByText('En todos los sitios')).toBeInTheDocument()
    expect(screen.getByText('1 alimento')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Añadir al stock' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Más acciones de Stock' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Arroz/ })).toHaveAttribute('href', '/stock/alimento/f-arroz')
    await view.router.navigate('/stock/nuevo')
    await view.router.navigate('/stock')
    expect(screen.getByRole('searchbox', { name: '¿Tengo…?' })).toHaveValue('arro')

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByRole('searchbox', { name: '¿Tengo…?' })).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Nevera' })).toBeInTheDocument()
  })

  it('sin resultados dice que no lo tienes y ofrece añadirlo', async () => {
    setup()
    await userEvent.type(await screen.findByRole('searchbox', { name: '¿Tengo…?' }), 'kiwi')

    expect(screen.getByText('No tienes «kiwi».')).toBeInTheDocument()
    const buttons = screen.getAllByRole('link', { name: 'Añadir al stock' })
    expect(buttons.some((link) => link.getAttribute('href') === '/stock/nuevo')).toBe(true)
  })

  it('«Repasar» y «Ticket» van en «⋯», junto a «+»', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Más acciones de Stock' }))

    expect(screen.getByRole('menuitem', { name: /Repasar el stock/ })).toHaveAttribute('href', '/stock/revisar')
    expect(screen.getByRole('menuitem', { name: /Ticket de Mercadona/ })).toHaveAttribute('href', '/stock/ticket')
    expect(screen.getByRole('link', { name: 'Añadir al stock' })).toHaveAttribute('href', '/stock/nuevo')
    expect(screen.queryByRole('button', { name: 'Hogar' })).not.toBeInTheDocument()
  })

  it('cambiar de sitio actualiza la dirección y la lista', async () => {
    const { router } = setup()
    await screen.findByText('Pechuga de pollo')

    await userEvent.click(screen.getByRole('button', { name: 'Despensa' }))

    expect(router.state.location.search).toBe('?sitio=pantry')
    expect(screen.getByText('Arroz')).toBeInTheDocument()
    expect(screen.getByText('1,4 kg')).toBeInTheDocument()
    expect(screen.queryByText('Pechuga de pollo')).not.toBeInTheDocument()
  })

  it('respeta ?sitio= y cada fila lleva a la ficha del alimento', async () => {
    const { router } = setup('/stock?sitio=freezer')

    await userEvent.click(await screen.findByRole('link', { name: /Salmón/ }))

    expect(router.state.location.pathname).toBe(`/stock/alimento/${FOODS.salmon.id}`)
    expect(router.state.location.search).toBe('?sitio=freezer')
  })

  it('un sitio vacío lo dice y ofrece añadir', async () => {
    mocks.fetchStock.mockResolvedValue(ok([item({ location: 'pantry' })]))
    setup()

    expect(await screen.findByText('No hay nada en la nevera.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Añadir' })).toHaveAttribute('href', '/stock/nuevo')
    expect(screen.getByRole('link', { name: 'Añadir al stock' })).toHaveAttribute('href', '/stock/nuevo')
  })

  it('sin nada en casa no hay subtítulo de resumen', async () => {
    mocks.fetchStock.mockResolvedValue(ok([]))
    setup()

    expect(await screen.findByText('No hay nada en la nevera.')).toBeInTheDocument()
    expect(screen.queryByText('Nada en casa todavía')).not.toBeInTheDocument()
  })

  it('si falla la carga ofrece reintentar', async () => {
    mocks.fetchStock.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    setup()

    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByText('Pechuga de pollo')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('StockPage: lo que se usa a ojo', () => {
  const byPack = { ...FOODS.yogur, stockMode: 'by_pack' as const }
  const fruit = { ...FOODS.zanahoria, id: 'f-fruta', name: 'Fruta', stockMode: 'presence' as const, location: 'fridge' as const }
  const presence = (inStock: boolean) => ok(new Map([[fruit.id, { foodId: fruit.id, inStock, listWeek: null }]]))

  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'c', foodId: byPack.id, quantity: 650, openedOn: '2020-01-01' })]))
    mocks.fetchFoods.mockResolvedValue(ok([byPack, fruit]))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.fetchFoodPresence.mockResolvedValue(presence(true))
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    mocks.setFoodPresence.mockResolvedValue(ok(null))
  })

  it('una recarga antigua no pisa a la más nueva', async () => {
    const second = { ...fruit, id: 'f-nueces', name: 'Nueces' }
    mocks.fetchFoods.mockResolvedValue(ok([fruit, second]))
    mocks.fetchStock.mockResolvedValue(ok([]))
    const both = (a: boolean, b: boolean) =>
      ok(new Map([
        [fruit.id, { foodId: fruit.id, inStock: a, listWeek: null }],
        [second.id, { foodId: second.id, inStock: b, listWeek: null }],
      ]))
    mocks.fetchFoodPresence.mockResolvedValue(both(true, true))
    setup()
    await screen.findByText('Nueces')
    let releaseOld!: (value: ReturnType<typeof both>) => void
    mocks.fetchFoodPresence
      .mockReturnValueOnce(new Promise((resolve) => (releaseOld = resolve)))
      .mockResolvedValue(both(false, false))

    await userEvent.click(screen.getByRole('button', { name: 'Se acabó: Fruta' }))
    await userEvent.click(screen.getByRole('button', { name: 'Se acabó: Nueces' }))
    await screen.findByText('Nueces: apuntado que no queda.')
    await act(async () => releaseOld(both(false, true)))

    expect(screen.queryByRole('button', { name: 'Se acabó: Nueces' })).not.toBeInTheDocument()
  })

  it('sin envases pero con cosas que hay, tampoco hay subtítulo de resumen', async () => {
    mocks.fetchStock.mockResolvedValue(ok([]))
    setup()

    expect(await screen.findByText('Fruta')).toBeInTheDocument()
    expect(screen.queryByText('Sin envases en casa')).not.toBeInTheDocument()
  })

  it('lo de «hay / no hay» sale en su sección y «Se acabó» apunta que no queda', async () => {
    setup()
    const section = (await screen.findByRole('heading', { name: 'A ojo (hay o no hay)' })).closest('section') as HTMLElement
    expect(within(section).getByText('Hay')).toBeInTheDocument()
    mocks.fetchFoodPresence.mockResolvedValue(presence(false))

    await userEvent.click(within(section).getByRole('button', { name: 'Se acabó: Fruta' }))

    expect(mocks.setFoodPresence).toHaveBeenCalledWith('h1', fruit.id, false)
    expect(await screen.findByText('Fruta: apuntado que no queda.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'A ojo (hay o no hay)' })).not.toBeInTheDocument()
  })

  it('pasado de «Dura en casa», avisa; «He comprado más» renueva y «Deshacer» devuelve la fecha', async () => {
    mocks.fetchFoods.mockResolvedValue(ok([{ ...fruit, openDays: 4 }]))
    const changedAt = '2020-01-01T10:00:00Z'
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map([[fruit.id, { foodId: fruit.id, inStock: true, listWeek: null, changedAt }]])))
    setup()
    expect(await screen.findByText(/sin renovarse, revísalo/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sigue habiendo: Fruta' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'He comprado más: Fruta' }))
    expect(mocks.setFoodPresence).toHaveBeenLastCalledWith('h1', fruit.id, true, null)

    await userEvent.click(await screen.findByRole('button', { name: 'Deshacer' }))
    expect(mocks.setFoodPresence).toHaveBeenLastCalledWith('h1', fruit.id, true, null, changedAt)
  })

  it('«hay / no hay» se puede deshacer y vuelve con la semana de compra que tenía', async () => {
    mocks.fetchFoodPresence.mockResolvedValue(
      ok(new Map([[fruit.id, { foodId: fruit.id, inStock: true, listWeek: '2026-11-23' }]])),
    )
    setup()
    const button = await screen.findByRole('button', { name: 'Se acabó: Fruta' })
    mocks.fetchFoodPresence.mockResolvedValue(presence(false))
    await userEvent.click(button)
    const undo = await screen.findByRole('button', { name: 'Deshacer' })
    mocks.fetchFoodPresence.mockResolvedValue(presence(true))

    await userEvent.click(undo)

    expect(mocks.setFoodPresence).toHaveBeenLastCalledWith('h1', fruit.id, true, '2026-11-23', null)
    expect(await screen.findByText('Fruta: vuelve a «hay».')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Se acabó: Fruta' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  it('un fallo se avisa y la fila sigue', async () => {
    mocks.setFoodPresence.mockResolvedValue({ data: null, error: { message: 'No se ha podido marcar.' } })
    setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Se acabó: Fruta' }))

    expect(await screen.findByText('No se ha podido marcar.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Se acabó: Fruta' })).toBeEnabled()
  })

  it('si guarda pero no recarga, pide recargar', async () => {
    setup()
    const button = await screen.findByRole('button', { name: 'Se acabó: Fruta' })
    mocks.fetchStock.mockResolvedValue({ data: null, error: { message: 'boom' } })

    await userEvent.click(button)

    expect(await screen.findByText(/no se ha podido recargar la lista/)).toBeInTheDocument()
  })

  it('una nevera solo con cosas de «hay / no hay» no se da por vacía', async () => {
    mocks.fetchStock.mockResolvedValue(ok([]))
    setup()

    expect(await screen.findByText('Fruta')).toBeInTheDocument()
    expect(screen.queryByText('No hay nada en la nevera.')).not.toBeInTheDocument()
  })

  it('lo que no hay o se guarda en otro sitio no sale', async () => {
    mocks.fetchFoodPresence.mockResolvedValue(presence(false))
    setup()

    await screen.findByText(byPack.name)

    expect(screen.queryByText('Fruta')).not.toBeInTheDocument()
  })
})
