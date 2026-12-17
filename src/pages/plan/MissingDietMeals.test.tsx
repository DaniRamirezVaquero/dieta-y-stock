import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { Diet, DietSlot } from '@/lib/diets'
import type { MealType, RotationWeek, Weekday } from '@/lib/dietLabels'
import { MissingDietMeals } from './MissingDietMeals'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const slot = (meal: MealType, week: RotationWeek | null, weekday: Weekday | null) =>
  ({ id: `${meal}-${week}-${weekday}`, meal, week, weekday, isFree: true, options: [], allOptions: [] }) as DietSlot

// Empieza el lunes 2-11-2026: el sábado 14 cae en la semana 2 de la rotación.
const DIET = {
  id: 'd1',
  name: 'Dieta',
  startsOn: '2026-11-02',
  firstMeal: 'breakfast',
  rotationWeeks: 2,
  weekShifts: [],
  slots: [slot('breakfast', null, null), slot('lunch', 1, 6), slot('dinner', 1, 6), slot('lunch', 2, 1)],
} as unknown as Diet

const show = (date: string, diets: Diet[] = [DIET]) =>
  render(
    <MemoryRouter>
      <MissingDietMeals date={date} diets={diets} />
    </MemoryRouter>,
  )

describe('MissingDietMeals', () => {
  it('dice qué falta ese día y enlaza a la ficha con el día', () => {
    show('2026-11-14')
    expect(screen.getByText('La dieta no trae almuerzo ni cena este día.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Copiar de otro día' })).toHaveAttribute('href', '/mas/dietas/d1?copiar=2-6')
  })

  it('nombra solo la comida que falta', () => {
    show('2026-11-09')
    expect(screen.getByText('La dieta no trae cena este día.')).toBeInTheDocument()
  })

  it('no sale con el día completo, sin dieta o antes de que empiece', () => {
    expect(show('2026-11-07').container).toBeEmptyDOMElement()
    expect(show('2026-11-14', []).container).toBeEmptyDOMElement()
    expect(show('2026-10-31').container).toBeEmptyDOMElement()
  })

  it('en un día sin comidas lo dice solo si no hay nada más concreto', () => {
    const empty = (date: string, diets: Diet[]) =>
      render(
        <MemoryRouter>
          <MissingDietMeals date={date} diets={diets} emptyDay />
        </MemoryRouter>,
      )
    empty('2026-11-14', []).getByText('Sin dieta este día.')
    cleanup()
    empty('2026-11-14', [DIET])
    expect(screen.queryByText('Sin dieta este día.')).not.toBeInTheDocument()
    expect(screen.getByText('La dieta no trae almuerzo ni cena este día.')).toBeInTheDocument()
  })

  it('no cuenta una comida que la dieta pone todos los días o no tiene', () => {
    const daily = { ...DIET, slots: [slot('lunch', null, null)] } as Diet
    expect(show('2026-11-14', [daily]).container).toBeEmptyDOMElement()
  })
})
