import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dishItem, FOODS, foodItem, LENTEJAS_CON_POLLO, makeDiet, option, slot } from '@/test/dayFixtures'
import { FoodSearch } from './FoodSearch'

const mocks = vi.hoisted(() => ({ fetchDishes: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/dishes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dishes')>()),
  fetchDishes: mocks.fetchDishes,
}))

const diet = makeDiet(
  'd1',
  '2026-10-26',
  [
    slot('lunch', [option('Lentejas', [dishItem(LENTEJAS_CON_POLLO)])], { week: 1, weekday: 1 }),
    slot('snack', [option('Yogur', [foodItem(FOODS.yogur, 125)])], { week: 2, weekday: 4 }),
  ],
  { rotationWeeks: 2 },
)
const search = () => screen.getByRole('textbox', { name: 'Buscar un alimento' })

describe('FoodSearch', () => {
  beforeEach(() => {
    mocks.fetchDishes.mockReset()
    mocks.fetchDishes.mockResolvedValue({ data: [LENTEJAS_CON_POLLO], error: null })
  })

  it('lista los días, comidas y platos donde sale el alimento', async () => {
    render(<FoodSearch diet={diet} householdId="h1" />)
    await userEvent.type(search(), 'yogur')
    expect(await screen.findByText('Semana 2 · Jue')).toBeInTheDocument()
    expect(screen.getByText(/Merienda · Yogur/)).toBeInTheDocument()
  })

  it('encuentra un alimento que solo va dentro de un plato', async () => {
    render(<FoodSearch diet={diet} householdId="h1" />)
    await userEvent.type(search(), FOODS.pollo.name)
    expect(await screen.findByText('Semana 1 · Lun')).toBeInTheDocument()
    expect(screen.getByText(new RegExp(`Almuerzo · ${LENTEJAS_CON_POLLO.name}`))).toBeInTheDocument()
  })

  it('dice cuando el alimento no sale y recuerda lo escrito al volver', async () => {
    const { unmount } = render(<FoodSearch diet={diet} householdId="h1" />)
    await userEvent.type(search(), 'caviar')
    expect(await screen.findByText('Ese alimento no sale en la dieta.')).toBeInTheDocument()
    unmount()
    render(<FoodSearch diet={diet} householdId="h1" />)
    expect(search()).toHaveValue('caviar')
  })

  it('si los platos no cargan, avisa y sigue con los alimentos sueltos', async () => {
    mocks.fetchDishes.mockResolvedValue({ data: null, error: { message: 'boom' } })
    render(<FoodSearch diet={diet} householdId="h1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar los platos')
    await userEvent.type(search(), 'yogur')
    expect(await screen.findByText(/Merienda · Yogur/)).toBeInTheDocument()
  })
})
