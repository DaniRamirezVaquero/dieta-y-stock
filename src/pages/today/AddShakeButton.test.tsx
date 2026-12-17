import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DayView } from '@/lib/dayView'
import { AddShakeButton } from './AddedRows'
import type { AdditionApi } from './useAdditions'
import type { DayPerson } from './useDayPortions'

const mocks = vi.hoisted(() => ({ low: vi.fn(), expected: vi.fn(), dose: vi.fn() }))
vi.mock('@/lib/proteinForecast', () => ({ proteinLow: mocks.low, expectedProtein: mocks.expected }))
vi.mock('@/lib/shakeDose', () => ({ shakeDoseFor: mocks.dose }))

const TODAY = '2026-12-10'
const view = { catalog: { foods: new Map([['f-whey', { id: 'f-whey', units: [] }]]) } } as unknown as DayView
const person = {
  member: { userId: 'u1', displayName: 'Daniel' },
  profile: { shakeEnabled: true, shakeFoodId: 'f-whey' },
  status: { status: 'ready', target: { proteinG: 120 } },
  menu: [{ meal: 'snack', isFree: false, option: { id: 'o1' } }],
  awayMeals: [],
  additions: [],
  portions: { meals: { snack: {} }, shake: null },
} as unknown as DayPerson

const api = (): AdditionApi => ({ busy: false, error: null, add: vi.fn(), raiseShake: vi.fn(), resize: vi.fn(), remove: vi.fn(), move: vi.fn() })
const setup = (additions = api()) =>
  render(
    <AddShakeButton view={view} person={person} meal="snack" confirmations={[]} date={TODAY} now={new Date(`${TODAY}T18:00:00`)} additions={additions} />,
  )

beforeEach(() => {
  mocks.low.mockReset().mockReturnValue(null)
  mocks.expected.mockReset().mockReturnValue(80)
  mocks.dose.mockReset().mockReturnValue({ foodId: 'f-whey', grams: 30 })
})

describe('AddShakeButton', () => {
  it('enseña un texto corto que cabe en media pantalla y conserva el nombre completo para el lector', async () => {
    const additions = api()
    setup(additions)
    const button = screen.getByRole('button', { name: 'Añadir batido · 30 g' })
    expect(button).toHaveTextContent(/^Batido · 30 g$/)
    await userEvent.click(button)
    expect(additions.add).toHaveBeenCalled()
  })

  it.each(['breakfast', 'lunch', 'dinner'] as const)('no se ofrece en %s: solo a media mañana y en la merienda (fase 46)', (meal) => {
    const there = { ...person, menu: [{ meal, isFree: false, option: { id: 'o1' } }], portions: { meals: { [meal]: {} }, shake: null } } as unknown as DayPerson
    render(<AddShakeButton view={view} person={there} meal={meal} confirmations={[]} date={TODAY} now={new Date(`${TODAY}T18:00:00`)} additions={api()} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it.each([120, 119.6, 150])('no se ofrece si el día ya llega al objetivo de proteína (%s de 120 g)', (grams) => {
    mocks.expected.mockReturnValue(grams)
    setup()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('con el día corto, la dosis se pide para lo que falta', () => {
    setup()
    expect(screen.getByRole('button', { name: /Añadir batido/ })).toBeInTheDocument()
    expect(mocks.dose).toHaveBeenCalledWith(person.profile, expect.anything(), 40)
  })

  it('si ni la dosis propuesta llega, lo dice antes de pulsar', () => {
    mocks.dose.mockReturnValue({ foodId: 'f-whey', grams: 50, protein: 28 })
    setup()
    expect(screen.getByText('Aun así faltarán 12 g de proteína')).toBeInTheDocument()
  })

  it('si la dosis llega, no dice nada', () => {
    mocks.dose.mockReturnValue({ foodId: 'f-whey', grams: 50, protein: 40 })
    setup()
    expect(screen.queryByText(/Aun así faltarán/)).not.toBeInTheDocument()
  })

  it('no repite el batido que ya ofrece el aviso de proteína baja de esa comida', () => {
    mocks.low.mockReturnValue({ meal: 'snack', dose: { grams: 60 } })
    setup()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it.each([
    ['el aviso está en otra comida', { meal: 'breakfast', dose: { grams: 60 } }],
    ['el aviso no ofrece batido', { meal: 'snack', dose: null }],
  ])('sigue ofreciéndolo si %s', (_, low) => {
    mocks.low.mockReturnValue(low)
    setup()
    expect(screen.getByRole('button', { name: /Añadir batido/ })).toBeInTheDocument()
  })
})
