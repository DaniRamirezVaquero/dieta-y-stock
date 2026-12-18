import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { FOODS, foodItem, makeDiet, option, slot, standardDiet } from '@/test/dayFixtures'
import { MoveShakeButton, UnmarkedShakes } from './ShakeActions'
import type { AdditionApi } from './useAdditions'

const base = standardDiet()
const diet = makeDiet('dm', '2026-10-26', [...base.slots, slot('mid_morning', [option('Fruta', [foodItem(FOODS.yogur, 125)])])])
// Con tanta proteína por cubrir, el día pide batido en la media mañana de Daniel.
const profile = { ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeMeal: 'mid_morning' as const }
const view = buildDayView(
  dayData({ profiles: [profile, LAURA_PROFILE], diets: [diet], dietsById: new Map([[diet.id, diet]]) }),
  DAY,
)
const daniel = view.people[0]
const grams = Math.round(daniel.portions!.shake!.grams)
const NOW = new Date(`${DAY}T20:00:00`)
const auto: MealConfirmation = {
  date: DAY,
  meal: 'mid_morning',
  missing: [],
  logs: [{ userId: 'u1', status: 'eaten', awaySize: null, macros: null, autoConfirmed: true }],
}

const api = (extra: Partial<AdditionApi> = {}): AdditionApi => ({
  busy: false,
  error: null,
  add: vi.fn(),
  raiseShake: vi.fn(),
  resize: vi.fn(),
  remove: vi.fn(),
  move: vi.fn(),
  ...extra,
})

describe('MoveShakeButton', () => {
  it('nombra a la persona y mueve el batido del plan a la merienda', async () => {
    const additions = api()
    render(<MoveShakeButton view={view} person={daniel} meal="mid_morning" confirmations={[]} date={DAY} now={NOW} additions={additions} />)
    const button = screen.getByRole('button', { name: 'Mover el batido de Daniel a la merienda' })
    expect(button).toHaveTextContent('Mover a la merienda')
    await userEvent.click(button)
    expect(additions.move).toHaveBeenCalledWith(
      { name: 'Daniel', meal: 'snack' },
      expect.objectContaining({ from: 'mid_morning', to: 'snack', addition: null }),
      DAY,
      'u1',
    )
  })

  it('no sale en la comida que no lleva el batido', () => {
    const { container } = render(
      <MoveShakeButton view={view} person={daniel} meal="snack" confirmations={[]} date={DAY} now={NOW} additions={api()} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('el fallo lo enseña solo tras intentarlo', async () => {
    render(
      <MoveShakeButton view={view} person={daniel} meal="mid_morning" confirmations={[]} date={DAY} now={NOW} additions={api({ error: 'No se ha podido guardar.' })} />,
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido guardar.')
  })
})

describe('UnmarkedShakes', () => {
  const show = (confirmations: MealConfirmation[], mine = true, now = NOW, people = [daniel], additions = api()) =>
    render(
      <MemoryRouter>
        <UnmarkedShakes view={view} people={people} mine={mine} tinted meal="mid_morning" confirmations={confirmations} date={DAY} now={now} additions={additions} />
      </MemoryRouter>,
    )
  const house = [daniel, { ...daniel, member: { ...daniel.member, userId: 'u2', displayName: 'Laura' } }]

  it('con la comida apuntada sola, el batido sigue a la vista con «Mover» y «Lo he tomado»', () => {
    const { container } = show([auto])
    expect(container).toHaveTextContent(new RegExp(`Batido · ${grams} g · sin marcar`))
    expect(screen.getByRole('button', { name: 'Mover el batido de Daniel a la merienda' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Lo he tomado: batido de Daniel' })).toHaveAttribute(
      'href',
      `/comida/${DAY}/mid_morning?para=yo&editar=1&batido=1`,
    )
  })

  it('en «Casa» dice de quién es y habla de esa persona', () => {
    const { container } = show([auto], false, NOW, house)
    expect(container).toHaveTextContent('Batido de Daniel')
    const link = screen.getByRole('link', { name: 'Lo ha tomado: batido de Daniel' })
    expect(link).toHaveTextContent('Lo ha tomado')
    expect(link).toHaveAttribute('href', `/comida/${DAY}/mid_morning?para=u1&editar=1&batido=1`)
  })

  it('en una casa de una persona habla en primera', () => {
    show([auto], false)
    expect(screen.getByRole('link')).toHaveTextContent('Lo he tomado')
  })

  it('el fallo de «Mover» va debajo de los dos botones, no entre ellos', async () => {
    show([auto], true, NOW, [daniel], api({ error: 'No se ha podido guardar.' }))
    await userEvent.click(screen.getByRole('button', { name: /^Mover el batido/ }))
    const row = screen.getByRole('alert').parentElement!
    expect(row.className).toContain('[&_[role=alert]]:order-last')
    expect(row.className).toContain('[&_[role=alert]]:w-full')
  })

  it('no sale con la comida sin apuntar', () => {
    expect(show([]).container).toBeEmptyDOMElement()
  })

  it('ni cuando ya no se puede editar', () => {
    expect(show([auto], true, new Date('2026-11-20T10:00:00')).container).toBeEmptyDOMElement()
  })
})
