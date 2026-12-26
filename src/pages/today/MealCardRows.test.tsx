import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { DROPPED_OPTION_ID } from '@/lib/compensationApply'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import type { MealLog } from '@/lib/mealLogs'
import { DAY, dayData } from '@/test/dayData'
import { MealCard } from './MealCard'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

// Antes de la hora de la merienda del 03/11 no se confirma nada: se mira a las 22:00.
const NOW = new Date(`${DAY}T22:00:00`)
const macros = { kcal: 253, protein: 10, carbs: 20, fat: 8 }
const log = (userId: string, status: MealLog['status']): MealLog => ({ userId, status, awaySize: null, macros, fromPot: false })

type Setup = { logs?: MealLog[]; droppedForFirst?: boolean; open?: boolean; lightened?: boolean; meal?: string }

function show({ logs = [], droppedForFirst = false, open = false, lightened = false, meal = 'snack' }: Setup = {}) {
  const view = buildDayView(dayData(), DAY)
  const entry = view.menu.find((item) => item.meal === meal)!
  const [first, second] = view.people
  // La compensación deja su merienda en la opción «quitada».
  const dropped = { ...entry, option: { ...entry.option!, id: DROPPED_OPTION_ID, items: [] } }
  const people = [
    {
      ...first,
      ...(droppedForFirst && { menu: first.menu.map((item) => (item.meal === meal ? dropped : item)) }),
      ...(lightened && { lightened: [entry.meal] }),
    },
    second,
  ]
  const confirmation = logs.length > 0 ? { date: DAY, meal: entry.meal, missing: [], logs } : undefined
  const card = (
    <MealCard
      entry={entry}
      menu={view.menu}
      people={people}
      mine={false}
      scope="house"
      catalog={view.catalog}
      isNow={false}
      date={DAY}
      notices={[]}
      finishPack={{ busy: new Set(), error: null, onFinish: vi.fn() }}
      times={DEFAULT_MEAL_TIMES}
      householdId="h1"
      now={NOW}
      confirmation={confirmation}
      onChanged={vi.fn()}
      open={open}
      onToggle={vi.fn()}
      view={{ ...view, people }}
      dayConfirmations={confirmation ? [confirmation] : []}
      onNotice={vi.fn()}
    />
  )
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: card }])} />)
  return { entry }
}

const rows = () => screen.queryAllByRole('listitem').map((row) => row.textContent?.replaceAll('\u00a0', ' '))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

describe('MealCard · filas de la tarjeta plegada', () => {
  it('pendiente sin nada que decir: ni círculos', () => {
    show()
    expect(rows()).toEqual([])
  })

  it('aligerada: círculos de todos, con la pluma en quien la tiene', () => {
    show({ lightened: true })
    expect(rows()).toEqual(['Daniel · aligerada', 'Laura · pendiente'])
    expect(document.querySelector('[data-choice="light"] .lucide-feather')).not.toBeNull()
  })

  it('confirmó uno: su círculo y el pendiente del otro, sin «ya ha confirmado»', () => {
    show({ logs: [log('u1', 'eaten')] })
    expect(rows()).toEqual(['Daniel · comió · 253 kcal', 'Laura · pendiente'])
    expect(screen.queryByText(/ha confirmado/)).not.toBeInTheDocument()
    expect(screen.getByRole('heading')).not.toHaveClass('line-through')
  })

  it('con uno que comió el plato no se tacha; si nadie, sí', () => {
    show({ logs: [log('u1', 'other'), log('u2', 'eaten')] })
    expect(screen.getByRole('heading')).not.toHaveClass('line-through')
  })

  it('nadie lo comió: tachado', () => {
    show({ logs: [log('u1', 'other'), log('u2', 'skipped')] })
    expect(screen.getByRole('heading')).toHaveClass('line-through')
  })
})

describe('MealCard · merienda quitada a una persona en «Casa»', () => {
  it('confirmar va solo a quien la tiene: nada de «Hemos comido esto»', () => {
    show({ droppedForFirst: true, open: true })
    expect(screen.queryByRole('link', { name: 'Hemos comido esto' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Confirmar lo de Laura' })).toHaveAttribute('href', `/comida/${DAY}/snack?para=u2`)
    expect(screen.getByRole('link', { name: 'Fuera · Laura' })).toHaveAttribute('href', `/comida/${DAY}/snack?como=fuera&para=u2`)
    expect(within(screen.getByRole('group', { name: 'Daniel' })).getByText('Hoy no te hace falta')).toBeInTheDocument()
  })

  it('plegada, se ve que no merienda', () => {
    show({ droppedForFirst: true })
    expect(rows()).toEqual(['Daniel · quitada', 'Laura · pendiente'])
    // Su plato quitado no convierte la tarjeta en «platos distintos».
    expect(screen.getByRole('heading', { name: 'Yogur' })).toBeInTheDocument()
  })

  it('confirmada la otra persona, la tarjeta queda terminada', () => {
    show({ droppedForFirst: true, logs: [log('u2', 'eaten')] })
    expect(document.querySelector('article')).toHaveClass('bg-secondary')
  })

})
