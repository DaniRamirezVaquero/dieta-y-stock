import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { OwnOption } from '@/lib/ownOption'
import { OwnOptionEditPage } from './OwnOptionEditPage'
import { OwnOptionsPage } from './OwnOptionsPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchOwnOptions: vi.fn(),
  deleteOwnOption: vi.fn(),
  createOwnOption: vi.fn(),
  updateOwnOption: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/ownOption', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ownOption')>()),
  fetchOwnOptions: mocks.fetchOwnOptions,
  deleteOwnOption: mocks.deleteOwnOption,
  createOwnOption: mocks.createOwnOption,
  updateOwnOption: mocks.updateOwnOption,
}))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFoods: mocks.fetchFoods,
}))
vi.mock('@/lib/dishes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dishes')>()),
  fetchDishes: mocks.fetchDishes,
}))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: vi.fn().mockResolvedValue({ data: [], error: null }), fetchProductEan: vi.fn() }))

const own = (id: string, meal: OwnOption['meal'], name: string, items: OwnOption['items'] = []): OwnOption => ({
  id,
  meal,
  name,
  description: null,
  createdAt: '',
  updatedAt: '',
  items,
})
const dishItem = { id: 'i1', dishId: 'd1', foodId: null, name: 'Tortilla francesa', amount: null, unitId: null, unitName: null, unitGrams: null }
const foodItem = { id: 'i2', dishId: null, foodId: 'f1', name: 'Pan', amount: 40, unitId: null, unitName: null, unitGrams: null }
const OPTIONS = [
  own('o1', 'breakfast', 'Porridge de avena con plátano'),
  own('o2', 'dinner', 'Tortilla francesa con pan', [dishItem, foodItem]),
  own('o3', 'dinner', 'Pizza casera de masa fina con verduras asadas y mozzarella fresca'),
]

function setup(url = '/mas/opciones-propias') {
  mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
  const router = createMemoryRouter(
    [
      { path: '/mas', element: <p>Más</p> },
      { path: '/mas/opciones-propias', element: <OwnOptionsPage /> },
      { path: '/mas/opciones-propias/nueva', element: <OwnOptionEditPage /> },
      { path: '/mas/opciones-propias/:ownId', element: <OwnOptionEditPage /> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
  return { router, user: userEvent.setup() }
}

beforeEach(() => {
  vi.clearAllMocks()
  window.scrollTo = vi.fn()
  mocks.fetchOwnOptions.mockResolvedValue({ data: OPTIONS, error: null })
  mocks.deleteOwnOption.mockResolvedValue({ data: null, error: null })
  mocks.createOwnOption.mockResolvedValue({ data: { id: 'new', optionId: null }, error: null })
  mocks.updateOwnOption.mockResolvedValue({ data: null, error: null })
  mocks.fetchFoods.mockResolvedValue({ data: [{ id: 'f1', name: 'Pan', units: [], store: 'mercadona' }], error: null })
  mocks.fetchDishes.mockResolvedValue({
    data: [{ id: 'd1', name: 'Tortilla francesa', batchFriendly: false, fridgeDays: 3, steps: [], ingredients: [{ role: 'main_protein', foodName: 'Huevo' }, { role: 'main_carb', foodName: 'Pan' }] }],
    error: null,
  })
})

describe('Opciones propias', () => {
  it('agrupa por comida, con su composición y el número de cada una', async () => {
    setup()

    const dinner = await screen.findByRole('region', { name: 'Cena' })
    expect(within(dinner).getByRole('heading', { name: /Cena\s+· 2/ })).toBeInTheDocument()
    expect(within(dinner).getByText('Tortilla francesa, Pan 40 g')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Desayuno' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Comida' })).not.toBeInTheDocument()
  })

  it('cada fila tiene «⋯» con Editar y Borrar', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Más acciones de Tortilla francesa con pan' }))

    expect(screen.getByRole('menuitem', { name: /Editar/ })).toHaveAttribute('href', '/mas/opciones-propias/o2')
    expect(screen.getByRole('menuitem', { name: /Borrar/ })).toBeInTheDocument()
  })

  it('borra con confirmación en el sitio y sin decir un número de comidas', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Más acciones de Tortilla francesa con pan' }))
    await user.click(screen.getByRole('menuitem', { name: /Borrar/ }))

    const ask = await screen.findByRole('group', { name: 'Borrar opción' })
    expect(ask).toHaveTextContent('¿Borrar «Tortilla francesa con pan» de las cenas?')
    expect(ask).toHaveTextContent('Lo ya comido y las comidas confirmadas con ella no cambian')
    expect(mocks.deleteOwnOption).not.toHaveBeenCalled()

    await user.click(within(ask).getByRole('button', { name: 'Borrar opción' }))

    await waitFor(() => expect(screen.queryByText('Tortilla francesa con pan')).not.toBeInTheDocument())
    expect(mocks.deleteOwnOption).toHaveBeenCalledWith('h1', 'o2')
  })

  it('cancelar no borra y un fallo se queda a la vista', async () => {
    mocks.deleteOwnOption.mockResolvedValue({ data: null, error: { message: 'No se ha podido borrar.' } })
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Más acciones de Tortilla francesa con pan' }))
    await user.click(screen.getByRole('menuitem', { name: /Borrar/ }))
    await user.click(within(await screen.findByRole('group', { name: 'Borrar opción' })).getByRole('button', { name: 'Borrar opción' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido borrar.')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('group', { name: 'Borrar opción' })).not.toBeInTheDocument()
    expect(screen.getByText('Tortilla francesa con pan')).toBeInTheDocument()
  })

  it('sin ninguna, lo dice y deja crear', async () => {
    mocks.fetchOwnOptions.mockResolvedValue({ data: [], error: null })
    setup()

    expect(await screen.findByText('Aún no tenéis opciones propias')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Nueva opción propia' })).toHaveAttribute('href', '/mas/opciones-propias/nueva')
  })

  it('dice si no cargan', async () => {
    mocks.fetchOwnOptions.mockResolvedValue({ data: null, error: { message: 'x' } })
    setup()

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar las opciones propias')
  })
})

describe('Editar opción propia', () => {
  it('abre el mismo formulario con lo que lleva y avisa de que vale en todas las dietas', async () => {
    setup('/mas/opciones-propias/o2')

    expect(await screen.findByRole('heading', { level: 1, name: 'Editar opción' })).toBeInTheDocument()
    expect(screen.getByText(/Los cambios valen en todas las dietas donde sale/)).toBeInTheDocument()
    expect(await screen.findByRole('textbox', { name: 'Nombre' })).toHaveValue('Tortilla francesa con pan')
    expect(screen.getByText('Plato · se ajusta a cada persona')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Comida' })).not.toBeInTheDocument()
  })

  it('guarda con updateOwnOption y vuelve a la lista', async () => {
    const { user, router } = setup('/mas/opciones-propias/o2')
    const name = await screen.findByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Tortilla con pan')

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/mas/opciones-propias'))
    expect(mocks.updateOwnOption).toHaveBeenCalledWith(
      'h1',
      'o2',
      expect.objectContaining({
        name: 'Tortilla con pan',
        items: [{ dishId: 'd1' }, { foodId: 'f1', amount: 40, unitId: null }],
      }),
    )
  })

  it('al guardar conserva la descripción que ya tenía', async () => {
    const withDescription = { ...OPTIONS[1], description: 'con mucho queso' }
    mocks.fetchOwnOptions.mockResolvedValue({ data: [OPTIONS[0], withDescription, OPTIONS[2]], error: null })
    const { user } = setup('/mas/opciones-propias/o2')
    await screen.findByRole('textbox', { name: 'Nombre' })

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(mocks.updateOwnOption).toHaveBeenCalled())
    expect(mocks.updateOwnOption).toHaveBeenCalledWith('h1', 'o2', expect.objectContaining({ description: 'con mucho queso' }))
  })

  it('«Borrar opción» pide confirmación', async () => {
    const { user, router } = setup('/mas/opciones-propias/o2')
    await screen.findByRole('textbox', { name: 'Nombre' })

    await user.click(screen.getByRole('button', { name: 'Borrar opción' }))
    await user.click(within(await screen.findByRole('group', { name: 'Borrar opción' })).getByRole('button', { name: 'Borrar opción' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/mas/opciones-propias'))
    expect(mocks.deleteOwnOption).toHaveBeenCalledWith('h1', 'o2')
  })

  it('una que ya no existe, lo dice', async () => {
    setup('/mas/opciones-propias/nada')

    expect(await screen.findByRole('alert')).toHaveTextContent('Esta opción ya no existe.')
  })

  it('una nueva elige la comida y la crea sin llevarla a ninguna dieta concreta', async () => {
    mocks.fetchDishes.mockResolvedValue({ data: [{ id: 'd1', name: 'Lentejas', batchFriendly: false, fridgeDays: 3, steps: [], ingredients: [{ role: 'main_protein', foodName: 'Pollo' }, { role: 'main_carb', foodName: 'Lentejas' }] }], error: null })
    const { user, router } = setup('/mas/opciones-propias/nueva')
    await user.type(await screen.findByRole('textbox', { name: 'Nombre' }), 'Mi cena')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Comida' }), 'Cena')
    await user.click(screen.getByRole('button', { name: 'Elegir plato de la biblioteca' }))
    await user.click(screen.getByRole('button', { name: /^Plato 1 / }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Lentejas' }))

    await user.click(screen.getByRole('button', { name: 'Añadir opción' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/mas/opciones-propias'))
    expect(mocks.createOwnOption).toHaveBeenCalledWith('h1', 'dinner', expect.objectContaining({ name: 'Mi cena', items: [{ dishId: 'd1' }] }))
  })

  it('un nombre repetido no deja usar la existente aquí, solo editarla o cambiar el nombre', async () => {
    const { user, router } = setup('/mas/opciones-propias/nueva')
    await user.type(await screen.findByRole('textbox', { name: 'Nombre' }), 'tortilla FRANCESA con pan')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Comida' }), 'Cena')
    await user.tab()

    const warning = await screen.findByRole('status', { name: 'Nombre repetido' })
    expect(within(warning).queryByRole('button', { name: 'Usar la existente' })).not.toBeInTheDocument()
    await user.click(within(warning).getByRole('button', { name: 'Editar la existente' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/mas/opciones-propias/o2'))
  })
})
