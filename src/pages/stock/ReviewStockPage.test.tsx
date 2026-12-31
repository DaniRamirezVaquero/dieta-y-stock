import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DISHES, FOODS } from '@/test/dayFixtures'
import type { StockItem } from '@/lib/stock'
import { ReviewStockPage } from './ReviewStockPage'

const mocks = vi.hoisted(() => ({
  fetchFoodPresence: vi.fn(),
  setFoodPresence: vi.fn(),
  useAuth: vi.fn(),
  fetchStock: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
  setStockQuantity: vi.fn(),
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
    quantity: 500,
    ...extra,
  }
}

const STOCK: StockItem[] = [
  item({ id: 'pollo', quantity: 500 }),
  item({ id: 'huevos', foodId: FOODS.huevo.id, quantity: 480 }),
  item({ id: 'plato', foodId: null, dishId: 'd-lentejas', quantity: 3 }),
  item({ id: 'arroz', foodId: FOODS.arroz.id, location: 'pantry', quantity: 1000 }),
  item({ id: 'huerfano', foodId: 'borrado', quantity: 100 }),
]

function setup(url = '/stock/revisar') {
  const router = createMemoryRouter(
    [
      { path: '/stock', element: <p>Pantalla stock</p> },
      { path: '/stock/nuevo', element: <p>Pantalla añadir</p> },
      { path: '/stock/revisar', element: <ReviewStockPage /> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const rowOf = (name: string) => screen.getByText(name).closest('li') as HTMLElement

describe('ReviewStockPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchFoodPresence.mockResolvedValue({ data: new Map(), error: null })
    mocks.setFoodPresence.mockResolvedValue({ data: null, error: null })
    mocks.fetchStock.mockResolvedValue(ok(STOCK))
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.fetchDishes.mockResolvedValue(ok([...DISHES.values()]))
    mocks.setStockQuantity.mockResolvedValue(ok(null))
  })

  it('lista todos los sitios con su ubicación y sin barra de guardado', async () => {
    setup()

    expect(await screen.findByText('Pechuga de pollo')).toBeInTheDocument()
    expect(screen.getByText('Arroz')).toBeInTheDocument()
    expect(within(rowOf('Arroz')).getByText('Despensa')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Todo' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /^Guardar/ })).not.toBeInTheDocument()
  })

  it('el filtro deja solo un sitio', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')

    await userEvent.click(screen.getByRole('button', { name: 'Despensa' }))

    expect(screen.getByText('Arroz')).toBeInTheDocument()
    expect(screen.queryByText('Pechuga de pollo')).not.toBeInTheDocument()
  })

  it('el buscador encuentra en todos los sitios aunque haya un filtro puesto', async () => {
    setup('/stock/revisar?sitio=fridge')
    await screen.findByText('Pechuga de pollo')

    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar para repasar' }), 'arro')

    expect(screen.getByText('Arroz')).toBeInTheDocument()
    expect(screen.queryByText('Pechuga de pollo')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Despensa' })).not.toBeInTheDocument()
  })

  it('el buscador sin resultados lo dice y no toca lo cambiado', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')
    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Quitar 50 g/ }))

    await userEvent.type(screen.getByRole('searchbox', { name: 'Buscar para repasar' }), 'kiwi')

    expect(screen.getByText('No tienes «kiwi».')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar 1 cambio' })).toBeInTheDocument()
  })

  it('− y + cambian el borrador y enseñan lo de antes, sin guardar nada', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')

    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Quitar 50 g/ }))

    expect(within(rowOf('Pechuga de pollo')).getByText('450 g')).toBeInTheDocument()
    expect(within(rowOf('Pechuga de pollo')).getByText('antes 500 g')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar 1 cambio' })).toBeInTheDocument()
    expect(mocks.setStockQuantity).not.toHaveBeenCalled()
  })

  it('con unidad mueve de una unidad en una unidad y un plato de ración en ración', async () => {
    setup()
    await screen.findByText('Huevo')

    await userEvent.click(within(rowOf('Huevo')).getByRole('button', { name: /^Quitar 1 ud/ }))
    expect(within(rowOf('Huevo')).getByText('7 ud')).toBeInTheDocument()

    await userEvent.click(within(rowOf('Lentejas con pollo')).getByRole('button', { name: /^Añadir 1 ración/ }))
    expect(within(rowOf('Lentejas con pollo')).getByText('4 rac.')).toBeInTheDocument()
  })

  it('«Se acabó» tacha la fila, se puede deshacer y quita el cambio', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')

    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Se acabó: / }))
    expect(within(rowOf('Pechuga de pollo')).getByText('Se acabó')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar 1 cambio' })).toBeInTheDocument()

    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Deshacer: / }))
    expect(within(rowOf('Pechuga de pollo')).getByText('500 g')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Guardar/ })).not.toBeInTheDocument()
  })

  it('guarda lo que baja como consumo y lo que sube como ajuste, y recarga', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')
    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Quitar 50 g/ }))
    await userEvent.click(within(rowOf('Arroz')).getByRole('button', { name: /^Añadir 50 g/ }))
    await userEvent.click(within(rowOf('Huevo')).getByRole('button', { name: /^Se acabó: / }))
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'pollo', quantity: 450 })]))

    await userEvent.click(screen.getByRole('button', { name: 'Guardar 3 cambios' }))

    await waitFor(() => expect(mocks.setStockQuantity).toHaveBeenCalledTimes(3))
    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 'pollo', 450, 'consume')
    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 'huevos', 0, 'consume')
    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 'arroz', 1050, 'adjust')
    expect(await screen.findByText('Guardado.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Guardar/ })).not.toBeInTheDocument()
  })

  it('si un cambio falla se queda en el borrador y avisa', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')
    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Quitar 50 g/ }))
    await userEvent.click(within(rowOf('Arroz')).getByRole('button', { name: /^Quitar 50 g/ }))
    mocks.setStockQuantity.mockImplementation(async (_h: string, id: string) =>
      id === 'arroz' ? { data: null, error: { message: 'boom' } } : ok(null),
    )

    await userEvent.click(screen.getByRole('button', { name: 'Guardar 2 cambios' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido guardar 1 cambio. Vuelve a intentarlo.'))
    expect(screen.getByRole('button', { name: 'Guardar 1 cambio' })).toBeInTheDocument()
    expect(within(rowOf('Arroz')).getByText('950 g')).toBeInTheDocument()
  })

  it('si la recarga falla tras guardar, no dice «Guardado.»', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')
    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Quitar 50 g/ }))
    mocks.fetchStock.mockResolvedValue({ data: null, error: { message: 'boom' } })

    await userEvent.click(screen.getByRole('button', { name: 'Guardar 1 cambio' }))

    expect(await screen.findByText(/no se ha podido recargar la lista/)).toBeInTheDocument()
    expect(screen.queryByText('Guardado.')).not.toBeInTheDocument()
  })

  it('un cambio pendiente se descarta si el stock cambió por debajo (otra persona)', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')
    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Quitar 50 g/ }))
    await userEvent.click(within(rowOf('Arroz')).getByRole('button', { name: /^Quitar 50 g/ }))
    // Ana deja el pollo en 200 g mientras tanto; el arroz falla al guardar.
    mocks.fetchStock.mockResolvedValue(ok(STOCK.map((stock) => (stock.id === 'pollo' ? { ...stock, quantity: 200 } : stock))))
    mocks.setStockQuantity.mockImplementation(async (_h: string, id: string) =>
      id === 'arroz' ? { data: null, error: { message: 'boom' } } : ok(null),
    )

    await userEvent.click(screen.getByRole('button', { name: 'Guardar 2 cambios' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido guardar 1 cambio'))
    expect(screen.getByRole('button', { name: 'Guardar 1 cambio' })).toBeInTheDocument()
    expect(within(rowOf('Pechuga de pollo')).getByText('200 g')).toBeInTheDocument()
    expect(mocks.setStockQuantity).not.toHaveBeenCalledWith('h1', 'pollo', 450, 'adjust')
  })

  it('«Descartar» tira el borrador', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')
    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Quitar 50 g/ }))

    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }))

    expect(within(rowOf('Pechuga de pollo')).getByText('500 g')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Guardar/ })).not.toBeInTheDocument()
  })

  it('un alimento que ya no existe solo tiene «Se acabó»', async () => {
    setup()
    await screen.findByText('Ya no existe')

    const row = rowOf('Ya no existe')
    expect(within(row).queryByRole('button', { name: /^Quitar/ })).not.toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: /^Añadir/ })).not.toBeInTheDocument()
    expect(within(row).getByRole('button', { name: /^Se acabó: / })).toBeInTheDocument()
  })

  it('sin nada en el sitio ofrece añadir', async () => {
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'pollo' })]))
    setup('/stock/revisar?sitio=freezer')

    expect(await screen.findByText('No hay nada en el congelador.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Añadir' })).toHaveAttribute('href', '/stock/nuevo')
  })

  it('«Deshacer» aparece con cualquier cambio y devuelve la cantidad original', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')
    const row = rowOf('Pechuga de pollo')
    await userEvent.click(within(row).getByRole('button', { name: /^Quitar 50 g/ }))
    await userEvent.click(within(row).getByRole('button', { name: /^Quitar 50 g/ }))
    expect(within(row).getByText('400 g')).toBeInTheDocument()

    await userEvent.click(within(row).getByRole('button', { name: /^Deshacer: / }))

    expect(within(row).getByText('500 g')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Guardar/ })).not.toBeInTheDocument()
  })

  it('«Se acabó» y «Deshacer» llevan el nombre del producto', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')

    expect(within(rowOf('Arroz')).getByRole('button', { name: 'Se acabó: Arroz' })).toBeInTheDocument()
    await userEvent.click(within(rowOf('Arroz')).getByRole('button', { name: 'Se acabó: Arroz' }))
    expect(within(rowOf('Arroz')).getByRole('button', { name: 'Deshacer: Arroz' })).toBeInTheDocument()
  })

  it('la fila cambiada anuncia el valor nuevo en una región viva', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')

    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Quitar 50 g/ }))

    expect(within(rowOf('Pechuga de pollo')).getByText('Pechuga de pollo: 450 g, antes 500 g')).toBeInTheDocument()
  })

  it('«Descartar» con varias filas cambiadas pide confirmación', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')
    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Quitar 50 g/ }))
    await userEvent.click(within(rowOf('Arroz')).getByRole('button', { name: /^Quitar 50 g/ }))

    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(screen.getByText('¿Descartar 2 cambios?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Seguir' }))
    expect(screen.getByRole('button', { name: 'Guardar 2 cambios' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sí, descartar' }))
    expect(screen.queryByRole('button', { name: /^Guardar/ })).not.toBeInTheDocument()
    expect(within(rowOf('Arroz')).getByText('1 kg')).toBeInTheDocument()
  })

  it('la barra dice dónde están los cambios y cuántos quedan fuera del filtro', async () => {
    setup('/stock/revisar?sitio=pantry')
    await screen.findByText('Arroz')
    await userEvent.click(within(rowOf('Arroz')).getByRole('button', { name: /^Quitar 50 g/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Nevera' }))
    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Quitar 50 g/ }))

    expect(screen.getByRole('button', { name: 'Guardar 2 cambios' })).toBeInTheDocument()
    expect(screen.getByText('1 en la nevera · 1 en la despensa')).toBeInTheDocument()
  })

  it('salir con cambios sin guardar pide confirmación y se puede seguir', async () => {
    const router = setup()
    await screen.findByText('Pechuga de pollo')
    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Quitar 50 g/ }))

    await router.navigate('/stock')

    expect(await screen.findByText('¿Salir sin guardar 1 cambio?')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/stock/revisar')
    await userEvent.click(screen.getByRole('button', { name: 'Seguir aquí' }))
    expect(screen.getByRole('button', { name: 'Guardar 1 cambio' })).toBeInTheDocument()

    await router.navigate('/stock')
    await userEvent.click(await screen.findByRole('button', { name: 'Salir' }))
    expect(await screen.findByText('Pantalla stock')).toBeInTheDocument()
  })

  it('cambiar el filtro no cuenta como salir', async () => {
    setup()
    await screen.findByText('Pechuga de pollo')
    await userEvent.click(within(rowOf('Pechuga de pollo')).getByRole('button', { name: /^Quitar 50 g/ }))

    await userEvent.click(screen.getByRole('button', { name: 'Nevera' }))

    expect(screen.queryByText(/¿Salir sin guardar/)).not.toBeInTheDocument()
  })

  it('un alimento sin ficha lo explica', async () => {
    setup()
    await screen.findByText('Ya no existe')

    expect(screen.getByText('Sin ficha en el catálogo: solo puedes marcarlo como acabado.')).toBeInTheDocument()
  })
})

describe('ReviewStockPage: lo que se usa a ojo', () => {
  const byPack = { ...FOODS.pollo, stockMode: 'by_pack' as const }
  const fruit = { ...FOODS.zanahoria, id: 'f-fruta', name: 'Fruta', stockMode: 'presence' as const, location: 'pantry' as const }

  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'pollo', foodId: byPack.id, quantity: 450 })]))
    mocks.fetchFoods.mockResolvedValue(ok([byPack, fruit]))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map([[fruit.id, { foodId: fruit.id, inStock: true, listWeek: null }]])))
    mocks.setStockQuantity.mockResolvedValue(ok(null))
    mocks.setFoodPresence.mockResolvedValue(ok(null))
  })

  it('un envase a ojo solo tiene «Se acabó»', async () => {
    setup()

    await screen.findByText('A ojo: márcalo solo cuando se acabe.')

    expect(screen.queryByRole('button', { name: new RegExp(`Quitar .* de ${byPack.name}`) })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: `Se acabó: ${byPack.name}` })).toBeEnabled()
  })

  it('de un lote a ojo, «Se acabó uno» gasta un envase y no el lote entero', async () => {
    const bricks = { ...FOODS.pollo, id: 'f-leche', name: 'Leche', stockMode: 'by_pack' as const, purchaseStepG: null, purchaseUnitId: 'brick', units: [{ id: 'brick', name: 'brick', grams: 1000 }] }
    mocks.fetchFoods.mockResolvedValue(ok([bricks]))
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'leche', foodId: bricks.id, quantity: 3000 })]))
    setup()

    await userEvent.click(await screen.findByRole('button', { name: 'Se acabó uno: Leche' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar 1 cambio' }))

    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 'leche', 2000, 'consume')
  })

  it('guarda a la vez los envases y lo de «hay / no hay» marcado como acabado', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Se acabó: Fruta' }))
    await userEvent.click(screen.getByRole('button', { name: `Se acabó: ${byPack.name}` }))
    expect(screen.getByText('1 en la nevera · 1 en la despensa')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Guardar 2 cambios' }))

    expect(mocks.setStockQuantity).toHaveBeenCalledWith('h1', 'pollo', 0, 'consume')
    expect(mocks.setFoodPresence).toHaveBeenCalledWith('h1', fruit.id, false)
    expect(await screen.findByText('Guardado.')).toBeInTheDocument()
  })

  it('«Deshacer» quita el cambio y «Descartar» tira el borrador', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Se acabó: Fruta' }))
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer: Fruta' }))
    expect(screen.queryByRole('button', { name: /^Guardar/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Se acabó: Fruta' }))
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }))

    expect(screen.getByRole('button', { name: 'Se acabó: Fruta' })).toBeInTheDocument()
    expect(mocks.setFoodPresence).not.toHaveBeenCalled()
  })

  it('si falla se queda en el borrador', async () => {
    mocks.setFoodPresence.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Se acabó: Fruta' }))

    await userEvent.click(screen.getByRole('button', { name: 'Guardar 1 cambio' }))

    expect(await screen.findByText('No se ha podido guardar 1 cambio. Vuelve a intentarlo.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar 1 cambio' })).toBeInTheDocument()
  })

  it('el filtro deja solo lo de «hay / no hay» de ese sitio', async () => {
    setup('/stock/revisar?sitio=fridge')

    await screen.findByText(byPack.name)

    expect(screen.queryByText('Fruta')).not.toBeInTheDocument()
  })

  it('por encima de 1 kg cada −/+ cambia la cifra que se ve (issue 396)', async () => {
    mocks.fetchStock.mockResolvedValue(ok([item({ id: 'arroz', foodId: FOODS.arroz.id, location: 'pantry', quantity: 1120 })]))
    mocks.fetchFoods.mockResolvedValue(ok([FOODS.arroz]))
    const user = userEvent.setup()
    setup()
    const row = () => within(rowOf('Arroz'))
    await screen.findByText('Arroz')
    expect(row().getByText('1,12 kg')).toBeInTheDocument()

    await user.click(row().getByRole('button', { name: /^Quitar/ }))

    expect(row().getByText('1,07 kg')).toBeInTheDocument()
    expect(row().getByText('antes 1,12 kg')).toBeInTheDocument()
  })
})
