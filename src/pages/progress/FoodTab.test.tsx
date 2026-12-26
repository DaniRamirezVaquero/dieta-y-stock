import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays } from '@/lib/dates'
import type { DayView } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'

const mocks = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('@/lib/foodProgressData', () => ({ loadFoodRange: mocks.load }))
vi.mock('@/lib/proteinWeekData', async (original) => ({
  ...(await original<object>()),
  fetchShakeDays: async () => ({ data: ['2026-12-15'], error: null }),
}))

import { FoodTab } from './FoodTab'

const TODAY = '2026-12-17'
const TARGET = { kcal: 2050, proteinG: 140, proteinMinG: 120, carbsG: 205, fatG: 66 }
const view = (): DayView =>
  ({
    menu: (['lunch', 'dinner'] as const).map((meal) => ({ meal, isFree: false, option: {} })),
    people: [
      {
        member: { userId: 'u1' },
        status: { status: 'ready', target: TARGET },
        portions: { planned: { kcal: 2050, protein: 140, carbs: 205, fat: 66 } },
        awayMeals: [],
        addedMacros: {},
        additions: [],
        mealTimes: {},
        profile: null,
      },
    ],
    catalog: { foods: new Map(), dishes: new Map() },
  }) as unknown as DayView
const log = (date: string, meal: 'lunch' | 'dinner', protein: number): MealConfirmation => ({
  date,
  meal,
  missing: [],
  logs: [{ userId: 'u1', status: meal === 'dinner' && protein < 60 ? 'away' : 'eaten', awaySize: null, macros: { kcal: protein * 14, protein, carbs: protein * 1.4, fat: protein * 0.47 } }],
})
const range = () => ({
  data: {
    views: Array.from({ length: 28 }, (_, i) => ({ date: addDays(TODAY, i - 28), view: view() })),
    confirmations: [
      log('2026-12-14', 'lunch', 80), log('2026-12-14', 'dinner', 50),
      log('2026-12-15', 'lunch', 90), log('2026-12-15', 'dinner', 60),
      log('2026-12-16', 'lunch', 80), log('2026-12-16', 'dinner', 60),
      log('2026-12-13', 'lunch', 70),
    ],
  },
  error: null,
})

const setup = () => render(<FoodTab householdId="h1" userId="u1" name="Daniel" person={1} today={TODAY} activity={null} />)

beforeEach(() => {
  mocks.load.mockReset()
  mocks.load.mockResolvedValue(range())
})

describe('FoodTab', () => {
  it('enseña la media de proteína, la gráfica con su resumen y la leyenda', async () => {
    setup()

    expect(await screen.findByRole('heading', { name: 'Proteína' })).toBeInTheDocument()
    expect(screen.getByText('10–16 dic · 3 días completos')).toBeInTheDocument()
    expect(screen.getByText(/g de media/).parentElement).toHaveTextContent('140 g de media')
    expect(screen.getByRole('img', { name: /Proteína de Daniel, 10–16 dic, frente a un objetivo de 140 g y un mínimo de 120 g; 0 días por debajo del objetivo/ })).toBeInTheDocument()
    expect(screen.getByText('Objetivo 140 g')).toBeInTheDocument()
    expect(screen.getByText('Mínimo 120 g')).toBeInTheDocument()
    expect(screen.getByText('Incompleto (fuera de la media)')).toBeInTheDocument()
  })

  it('kcal, hidratos y grasa con su media frente al objetivo, y la proteína por comida', async () => {
    setup()

    await screen.findByRole('heading', { name: 'Kcal, hidratos y grasa' })
    expect(screen.getByText('/ 2.050 kcal')).toBeInTheDocument()
    expect(screen.getByText('/ 205 g')).toBeInTheDocument()
    const meals = screen.getByRole('heading', { name: 'De dónde sale la proteína' }).closest('[data-slot=card]') as HTMLElement
    expect(within(meals).getByText('Almuerzo')).toBeInTheDocument()
    expect(within(meals).getByText('83 g')).toBeInTheDocument()
  })

  it('los días con comidas sin apuntar salen aparte', async () => {
    setup()

    expect(await screen.findByText(/tienen comidas sin apuntar/)).toBeInTheDocument()
  })

  it('cambia a 4 semanas sin volver a cargar', async () => {
    setup()
    await screen.findByRole('heading', { name: 'Proteína' })

    await userEvent.click(screen.getByRole('button', { name: '4 semanas' }))

    expect(screen.getByText('19 nov – 16 dic · 3 días completos')).toBeInTheDocument()
    expect(mocks.load).toHaveBeenCalledTimes(1)
  })

  it('sin días completos lo explica en vez de dibujar una media', async () => {
    mocks.load.mockResolvedValue({ data: { views: range().data.views, confirmations: [] }, error: null })
    setup()

    expect(await screen.findByText(/Aún no hay días completos/)).toBeInTheDocument()
    expect(screen.queryByText(/de media/)).not.toBeInTheDocument()
  })

  it('si falla la carga avisa y deja reintentar', async () => {
    mocks.load.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup()

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar lo comido')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByRole('heading', { name: 'Proteína' })).toBeInTheDocument()
  })
})
