import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DayView } from '@/lib/dayView'
import { AddShakeButton } from './AddedRows'
import type { AdditionApi } from './useAdditions'
import type { DayPerson } from './useDayPortions'

const mocks = vi.hoisted(() => ({ low: vi.fn(), expected: vi.fn(), choices: vi.fn() }))
vi.mock('@/lib/proteinForecast', () => ({ proteinLow: mocks.low, expectedProtein: mocks.expected }))
vi.mock('@/lib/shakeChoices', () => ({ shakeChoices: mocks.choices }))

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

const api = (): AdditionApi => ({ busy: false, error: null, add: vi.fn(), switchShake: vi.fn(), raiseShake: vi.fn(), resize: vi.fn(), remove: vi.fn(), move: vi.fn() })
const setup = (additions = api()) =>
  render(
    <AddShakeButton view={view} person={person} meal="snack" confirmations={[]} date={TODAY} now={new Date(`${TODAY}T18:00:00`)} additions={additions} />,
  )

beforeEach(() => {
  mocks.low.mockReset().mockReturnValue(null)
  mocks.expected.mockReset().mockReturnValue(80)
  mocks.choices.mockReset().mockReturnValue({ add: { foodId: 'f-whey', grams: 30 }, swap: null })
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

  it('si sustituir también vale, salen los dos botones y cada uno guarda su elección', async () => {
    mocks.choices.mockReturnValue({ add: { foodId: 'f-whey', grams: 15 }, swap: { foodId: 'f-whey', grams: 30 } })
    const additions = api()
    setup(additions)
    await userEvent.click(screen.getByRole('button', { name: 'Añadir batido de 15 g, con la merienda' }))
    expect(additions.add).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ grams: 15, replacesMeal: false }), 'Batido')
    await userEvent.click(screen.getByRole('button', { name: 'Sustituir por batido de 30 g, sin la merienda' }))
    expect(additions.add).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ grams: 30, replacesMeal: true }), 'Batido')
  })

  it('con la preferencia de sustituir, esa opción va primero', () => {
    mocks.choices.mockReturnValue({ add: { foodId: 'f-whey', grams: 15 }, swap: { foodId: 'f-whey', grams: 30 } })
    const swapper = { ...person, profile: { ...person.profile, shakeReplacesMeal: true } } as DayPerson
    render(<AddShakeButton view={view} person={swapper} meal="snack" confirmations={[]} date={TODAY} now={new Date(`${TODAY}T18:00:00`)} additions={api()} />)
    expect(screen.getAllByRole('button')[0]).toHaveAccessibleName(/^Sustituir/)
  })

  it('si ni la dosis propuesta llega, lo dice antes de pulsar', () => {
    mocks.choices.mockReturnValue({ add: { foodId: 'f-whey', grams: 50, protein: 28 }, swap: null })
    setup()
    expect(screen.getByText('Aun así faltarán 12 g de proteína')).toBeInTheDocument()
  })

  it('si la dosis llega, no dice nada', () => {
    mocks.choices.mockReturnValue({ add: { foodId: 'f-whey', grams: 50, protein: 40 }, swap: null })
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
