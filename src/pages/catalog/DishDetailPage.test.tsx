import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DishDetailPage } from './DishDetailPage'
import { DishesPage } from './DishesPage'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchDish: vi.fn(), fetchDishes: vi.fn() }))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/dishes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dishes')>()),
  fetchDish: mocks.fetchDish,
  fetchDishes: mocks.fetchDishes,
}))

const ingredient = (over: Record<string, unknown>) => ({
  id: String(over.foodName),
  foodId: String(over.foodName),
  role: 'peripheral',
  amount: null,
  unitId: null,
  unitName: null,
  unitGrams: null,
  basis: null,
  countsKcal: true,
  share: 100,
  minAmount: null,
  maxAmount: null,
  prep: null,
  ...over,
})

const LENTILS = {
  id: 'd1',
  name: 'Lentejas con verduras y pollo',
  batchFriendly: true,
  proportion: null,
  fridgeDays: 3,
  steps: ['Sofríe la cebolla.', 'Añade las lentejas y cubre de agua.'],
  ingredients: [
    ingredient({ foodName: 'Pechuga de pollo', role: 'main_protein', prep: 'en dados' }),
    ingredient({ foodName: 'Lentejas', role: 'main_carb', minAmount: 60, maxAmount: 90 }),
    ingredient({ foodName: 'Zanahoria', amount: 1, unitName: 'ud', unitGrams: 80, basis: 'serving' }),
    ingredient({ foodName: 'Patata', amount: 100, basis: 'serving' }),
  ],
}

function setup(initialPath = '/mas/platos/d1') {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    membership: { householdId: 'h1', householdName: 'Casa', role: 'admin', displayName: 'x' },
  })
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/mas/platos" element={<DishesPage />} />
        <Route path="/mas/platos/:dishId" element={<DishDetailPage />} />
        <Route path="/mas/platos/:dishId/editar" element={<h1>Editar plato</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('DishDetailPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchDish.mockResolvedValue({ data: LENTILS, error: null })
    mocks.fetchDishes.mockResolvedValue({ data: [LENTILS], error: null })
  })

  it('desde Platos abre la ficha con la receta base por persona y los pasos, sin pasar por el editor', async () => {
    setup('/mas/platos')

    await userEvent.click(await screen.findByRole('link', { name: /Lentejas con verduras/ }))

    expect(await screen.findByRole('heading', { name: 'Lentejas con verduras y pollo' })).toBeInTheDocument()
    expect(screen.getByText('Receta base por persona')).toBeInTheDocument()
    expect(screen.getByText('Tanda · 3 días en nevera')).toBeInTheDocument()
    // Principal con rango, principal sin cantidad fija (nada inventado) y periféricos con su cantidad.
    expect(screen.getByText('60–90 g')).toBeInTheDocument()
    expect(screen.getByText(/sin cantidad fija/)).toBeInTheDocument()
    // Mejora 129 revisada: la unidad se ve sola y los gramos salen al tocarla.
    expect(screen.queryByText(/80 g/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ver gramos equivalentes: 1 ud' }))
    expect(screen.getByRole('tooltip')).toHaveTextContent('1 ud = 80 g')
    expect(screen.getByText('100 g')).toBeInTheDocument()
    expect(screen.getByText(/en dados/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pasos' })).toBeInTheDocument()
    expect(screen.getByText('Sofríe la cebolla.')).toBeInTheDocument()
    // Es de lectura: ningún campo editable.
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('editar sigue accesible desde la ficha', async () => {
    setup()

    await userEvent.click(await screen.findByRole('link', { name: 'Editar plato' }))

    expect(await screen.findByRole('heading', { name: 'Editar plato' })).toBeInTheDocument()
  })

  it('plato de proporción fija sin pasos: gramos de referencia y ninguna sección vacía', async () => {
    mocks.fetchDish.mockResolvedValue({
      data: {
        ...LENTILS,
        id: 'd2',
        name: 'Crema de calabacín',
        batchFriendly: false,
        proportion: { referenceG: 300, minTotalG: 350, maxTotalG: 450 },
        steps: [],
        ingredients: [ingredient({ foodName: 'Calabacín', role: 'main_carb' })],
      },
      error: null,
    })
    setup('/mas/platos/d2')

    expect(await screen.findByText('300 g')).toBeInTheDocument()
    expect(screen.getByText(/gramos de referencia de la receta/)).toBeInTheDocument()
    expect(screen.getByText(/Ración total: 350–450 g por persona/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Pasos' })).not.toBeInTheDocument()
  })

  it('muestra el error si el plato ya no existe', async () => {
    mocks.fetchDish.mockResolvedValue({ data: null, error: null })
    setup()

    expect(await screen.findByRole('alert')).toHaveTextContent('Este plato ya no existe.')
  })
})
