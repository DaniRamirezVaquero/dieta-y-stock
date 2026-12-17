import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DishesPage } from './DishesPage'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchDishes: vi.fn() }))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/dishes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dishes')>()),
  fetchDishes: mocks.fetchDishes,
}))

const ingredient = (foodName: string, role: string) => ({
  id: foodName,
  foodId: foodName,
  foodName,
  role,
  amount: null,
  unitId: null,
  unitName: null,
  unitGrams: null,
  basis: null,
  countsKcal: false,
})

const DISHES = [
  {
    id: 'd1',
    name: 'Lentejas con verduras y pollo',
    batchFriendly: true,
    fridgeDays: 3,
    ingredients: [
      ingredient('Pechuga de pollo', 'main_protein'),
      ingredient('Lentejas', 'main_carb'),
      ingredient('Zanahoria', 'peripheral'),
    ],
  },
  { id: 'd2', name: 'Faji-pizza integral', batchFriendly: false, fridgeDays: 3, ingredients: [] },
]

function setup(role: 'admin' | 'viewer') {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    membership: { householdId: 'h1', householdName: 'Casa', role, displayName: 'x' },
  })
  render(
    <MemoryRouter>
      <DishesPage />
    </MemoryRouter>,
  )
}

describe('DishesPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchDishes.mockResolvedValue({ data: DISHES, error: null })
  })

  it.each(['admin', 'viewer'] as const)('%s ve platos, badge de tanda y botón añadir', async (role) => {
    setup(role)

    expect(await screen.findByText('Lentejas con verduras y pollo')).toBeInTheDocument()
    expect(screen.getByText('Tanda · 3 días en nevera')).toBeInTheDocument()
    expect(screen.getByText('Pechuga de pollo · Lentejas · 1 más')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Lentejas con verduras/ })).toHaveAttribute('href', '/mas/platos/d1')
    expect(screen.getByRole('link', { name: 'Añadir plato' })).toHaveAttribute('href', '/mas/platos/nuevo')
  })

  it('filtra por nombre sin acentos', async () => {
    setup('admin')
    await screen.findByText('Faji-pizza integral')

    await userEvent.type(screen.getByLabelText('Buscar'), 'LENTEJAS')

    expect(screen.queryByText('Faji-pizza integral')).not.toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Buscar'))
    await userEvent.type(screen.getByLabelText('Buscar'), 'zzz')
    expect(screen.getByText('No hay platos con «zzz».')).toBeInTheDocument()
  })

  it('invita a crear el primer plato', async () => {
    mocks.fetchDishes.mockResolvedValue({ data: [], error: null })
    setup('viewer')

    expect(await screen.findByText('Aún no tienes platos')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Nuevo plato' })).toHaveAttribute('href', '/mas/platos/nuevo')
  })

  it('muestra el error de carga', async () => {
    mocks.fetchDishes.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup('admin')

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar los platos')
  })
})
