import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FoodsPage } from './FoodsPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchFoods: vi.fn(),
  loadStarterCatalog: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFoods: mocks.fetchFoods,
  loadStarterCatalog: mocks.loadStarterCatalog,
}))

const food = (over: Record<string, unknown>) => ({
  id: 'f',
  name: 'Pan',
  category: 'carb',
  kcal: 240,
  protein: 9.5,
  carbs: 44,
  fat: 2,
  store: 'mercadona',
  location: 'pantry',
  isStaple: false,
  keeping: 'freezes',
  stockMode: 'weighed',
  maxServingG: null,
  mainKind: null,
  portionStepG: null,
  portionUnitId: null,
  purchaseStepG: null,
  purchaseUnitId: null,
  mercadonaProduct: null,
  units: [],
  ...over,
})

const FOODS = [
  food({ id: 'f1', name: 'Pechuga de pollo', category: 'protein', kcal: 110, protein: 23.1, carbs: 0, fat: 1.9, store: 'butcher' }),
  food({ id: 'f2', name: 'Plátano', category: 'other', kcal: 89, protein: 1.1, carbs: 20, fat: 0.3, store: 'greengrocer' }),
  food({ id: 'f3', name: 'Sal', category: 'other', kcal: 0, protein: 0, carbs: 0, fat: 0, isStaple: true }),
  food({ id: 'f4', name: 'Canónigos', category: 'other', kcal: 21, protein: 2, carbs: 2.5, fat: 0.4, keeping: 'weekly' }),
  food({ id: 'f5', name: 'Yogur natural', category: 'protein', kcal: 60, protein: 4, carbs: 5, fat: 3, keeping: 'keeps' }),
]

function StateProbe() {
  const { state } = useLocation()
  return <output data-testid="nav-state">{JSON.stringify(state)}</output>
}

function setup(role: 'admin' | 'viewer', entry: string | { pathname: string; state: unknown } = '/') {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    membership: { householdId: 'h1', householdName: 'Casa', role, displayName: 'x' },
  })
  render(
    <MemoryRouter initialEntries={[entry]}>
      <FoodsPage />
      <StateProbe />
    </MemoryRouter>,
  )
}

describe('FoodsPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchFoods.mockResolvedValue({ data: FOODS, error: null })
  })

  it.each(['admin', 'viewer'] as const)('%s ve la lista, los enlaces y el botón añadir', async (role) => {
    setup(role)

    expect(await screen.findByText('Pechuga de pollo')).toBeInTheDocument()
    expect(screen.getByText('110 kcal · P 23,1 · H 0 · G 1,9')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Pechuga de pollo/ })).toHaveAttribute('href', '/mas/alimentos/f1')
    expect(screen.getByRole('link', { name: 'Añadir alimento' })).toHaveAttribute('href', '/mas/alimentos/nuevo')
    expect(screen.getByText('5 alimentos')).toBeInTheDocument()
    expect(screen.getByText('Básico')).toBeInTheDocument()
    expect(screen.getByText('En su semana')).toBeInTheDocument()
    expect(screen.getAllByText('No se congela')).toHaveLength(1)
  })

  it('busca sin acentos', async () => {
    setup('admin')
    await screen.findByText('Plátano')

    await userEvent.type(screen.getByLabelText('Buscar'), 'platano')

    expect(screen.getByText('Plátano')).toBeInTheDocument()
    expect(screen.queryByText('Pechuga de pollo')).not.toBeInTheDocument()
  })

  it('filtra por tipo', async () => {
    setup('admin')
    await screen.findByText('Plátano')

    await userEvent.click(screen.getByRole('button', { name: 'Proteína' }))

    expect(screen.getByText('Pechuga de pollo')).toBeInTheDocument()
    expect(screen.queryByText('Plátano')).not.toBeInTheDocument()
  })

  it('avisa si no hay resultados', async () => {
    setup('admin')
    await screen.findByText('Plátano')

    await userEvent.type(screen.getByLabelText('Buscar'), 'zzz')

    expect(screen.getByText('No hay alimentos con «zzz».')).toBeInTheDocument()
  })

  it.each(['admin', 'viewer'] as const)('%s carga el catálogo inicial si está vacío', async (role) => {
    mocks.fetchFoods.mockResolvedValueOnce({ data: [], error: null })
    mocks.loadStarterCatalog.mockResolvedValue({ data: 191, error: null })
    setup(role)

    await userEvent.click(await screen.findByRole('button', { name: 'Cargar alimentos y platos' }))

    expect(mocks.loadStarterCatalog).toHaveBeenCalledWith('h1')
    expect(await screen.findByText('Pechuga de pollo')).toBeInTheDocument()
  })

  it('muestra el error de la carga inicial', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: [], error: null })
    mocks.loadStarterCatalog.mockResolvedValue({ data: null, error: { message: 'No perteneces a esta casa.' } })
    setup('admin')

    await userEvent.click(await screen.findByRole('button', { name: 'Cargar alimentos y platos' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No perteneces')
  })

  it('muestra el error si no cargan los alimentos', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup('admin')

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar los alimentos')
  })

  describe('aviso al volver de la ficha', () => {
    const from = (kind: string, id = 'f2', name = 'Plátano') => ({
      pathname: '/mas/alimentos',
      state: { foodNotice: { kind, id, name } },
    })

    it('sin aviso, el hueco del estado está montado pero vacío', async () => {
      setup('admin')
      await screen.findByText('Plátano')

      expect(document.querySelector('[role="status"]:empty')).not.toBeNull()
      expect(screen.queryByText(/guardado/)).not.toBeInTheDocument()
    })

    it('tras crear confirma, ofrece «Añadir otro» y resalta la fila', async () => {
      setup('admin', from('created'))

      expect(await screen.findByText('Alimento «Plátano» guardado.')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Añadir otro' })).toHaveAttribute('href', '/mas/alimentos/nuevo')
      expect(screen.getByRole('link', { name: /Plátano/ }).closest('[data-slot="card"], div')).toHaveClass('ring-2')
    })

    it('tras editar confirma los cambios sin «Añadir otro»', async () => {
      setup('admin', from('edited'))

      expect(await screen.findByText('Cambios en «Plátano» guardados.')).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Añadir otro' })).not.toBeInTheDocument()
    })

    it('tras borrar confirma y no resalta nada', async () => {
      setup('admin', from('deleted'))

      expect(await screen.findByText('Alimento «Plátano» borrado.')).toBeInTheDocument()
      expect(document.querySelector('.ring-2')).toBeNull()
    })

    it('limpia el estado de la navegación para que recargar no repita el aviso', async () => {
      setup('admin', from('created'))
      await screen.findByText('Plátano')

      await waitFor(() => expect(screen.getByTestId('nav-state')).toHaveTextContent('null'))
      expect(screen.getByText('Alimento «Plátano» guardado.')).toBeInTheDocument()
    })

    it('el aviso sigue aunque la búsqueda oculte el alimento', async () => {
      setup('admin', from('created'))
      await screen.findByText('Plátano')

      await userEvent.type(screen.getByLabelText('Buscar'), 'pollo')

      expect(screen.queryByRole('link', { name: /Plátano/ })).not.toBeInTheDocument()
      expect(screen.getByText('Alimento «Plátano» guardado.')).toBeInTheDocument()
    })

    it('la resalta un momento y luego la suelta', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      try {
        setup('admin', from('created'))
        await screen.findByText('Plátano')
        expect(document.querySelector('.ring-2')).not.toBeNull()

        await act(async () => {
          await vi.advanceTimersByTimeAsync(3100)
        })

        expect(document.querySelector('.ring-2')).toBeNull()
      } finally {
        vi.useRealTimers()
      }
    })
  })

  it('el filtro de tipo se recuerda al volver, pero la búsqueda no', async () => {
    setup('admin')
    await screen.findByText('Plátano')
    await userEvent.click(screen.getByRole('button', { name: 'Proteína' }))
    expect(screen.queryByText('Plátano')).not.toBeInTheDocument()
    cleanup()

    setup('admin')
    await screen.findByText('Pechuga de pollo')
    expect(screen.queryByText('Plátano')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Proteína' })).toHaveAttribute('aria-pressed', 'true')
  })
})
