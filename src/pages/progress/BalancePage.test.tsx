import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays, todayISO } from '@/lib/dates'
import { buildDayView } from '@/lib/dayView'
import { DANIEL, DANIEL_PROFILE, dayData, LAURA, measurement } from '@/test/dayData'
import { standardDiet } from '@/test/dayFixtures'
import { BalancePage } from './BalancePage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  loadFoodRange: vi.fn(),
  fetchExtraMeals: vi.fn(),
  fetchProgressReviews: vi.fn(),
  saveProgressReview: vi.fn(),
  skipProgressReview: vi.fn(),
  useProgressData: vi.fn(),
  useKcalProposal: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/foodProgressData', () => ({ loadFoodRange: mocks.loadFoodRange }))
vi.mock('@/lib/extraMealsApi', () => ({ fetchExtraMeals: mocks.fetchExtraMeals }))
vi.mock('@/lib/progressReviews', async (original) => ({
  ...(await original<object>()),
  fetchProgressReviews: mocks.fetchProgressReviews,
  saveProgressReview: mocks.saveProgressReview,
  skipProgressReview: mocks.skipProgressReview,
}))
vi.mock('./useProgressData', () => ({ useProgressData: mocks.useProgressData }))
vi.mock('./useKcalProposal', () => ({ useKcalProposal: mocks.useKcalProposal }))

const TODAY = todayISO()
const PROPOSAL = { intakeKcal: 2050, rateKcal: 88, spendKcal: 2138, currentKcal: 1780, proposedKcal: 1710, deltaKcal: -70, correctionKcal: -70, loggedDays: 20 }
const accept = vi.fn()
const decline = vi.fn()
const kcal = (state: object) => ({ state, pending: false, saving: false, error: null, accept, decline })

// Cuatro semanas con todo según el plan y un pesaje cada mañana.
function meals() {
  const diet = { ...standardDiet(), startsOn: addDays(TODAY, -40) }
  const data = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })
  const views = Array.from({ length: 28 }, (_, index) => addDays(TODAY, index - 28)).map((date) => ({ date, view: buildDayView(data, date) }))
  const confirmations = views.flatMap(({ date, view }) =>
    view.menu.map((entry) => ({ date, meal: entry.meal, missing: [], logs: [{ userId: 'u1', status: 'eaten' as const, awaySize: null, macros: { kcal: 600, protein: 40, carbs: 60, fat: 20 } }] })),
  )
  return { views, confirmations }
}
const weights = Array.from({ length: 30 }, (_, index) => ({ ...measurement('u1', 80 - index * 0.04, 22), id: `w${index}`, measuredOn: addDays(TODAY, index - 29), source: 'renpho' as const }))

function setup(route = '/mas/progreso/como-ha-ido') {
  mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1', role: 'admin' } })
  const router = createMemoryRouter(
    [
      { path: '/mas/progreso', element: <p>Pantalla Progreso</p> },
      { path: '/mas/progreso/como-ha-ido', element: <BalancePage /> },
    ],
    { initialEntries: [route] },
  )
  render(<RouterProvider router={router} />)
}
const next = () => userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
const title = () => screen.getByRole('heading', { name: 'Cómo ha ido' })

describe('BalancePage', () => {
  beforeEach(() => {
    localStorage.clear()
    Object.values(mocks).forEach((mock) => mock.mockReset())
    accept.mockReset().mockResolvedValue(true)
    decline.mockReset().mockResolvedValue(true)
    window.scrollTo = vi.fn()
    mocks.useProgressData.mockReturnValue({
      state: { status: 'ready', members: [DANIEL, LAURA], profile: { ...DANIEL_PROFILE, nextReviewOn: null }, measurements: weights, activity: [], periods: [] },
    })
    mocks.loadFoodRange.mockResolvedValue({ data: meals(), error: null })
    mocks.fetchExtraMeals.mockResolvedValue({ data: [], error: null })
    mocks.fetchProgressReviews.mockResolvedValue({ data: [{ reviewedOn: addDays(TODAY, -14), hunger: 3, energy: 2, digestion: null, note: 'Cenas flojas' }], error: null })
    mocks.saveProgressReview.mockResolvedValue({ data: null, error: null })
    mocks.skipProgressReview.mockResolvedValue({ data: null, error: null })
    mocks.useKcalProposal.mockReturnValue(kcal({ kind: 'fits' }))
  })

  it('sin propuesta son 5 pasos, con atrás y el foco en el título', async () => {
    setup()
    await screen.findByRole('img', { name: 'Paso 1 de 5' })
    expect(screen.getByRole('heading', { name: /Has bajado .* en 4 semanas/ })).toBeInTheDocument()
    await next()
    expect(screen.getByRole('heading', { name: /Has seguido el plan en/ })).toBeInTheDocument()
    expect(title()).toHaveFocus()
    await next()
    expect(screen.getByText('No hay nada que se repita de forma clara en estas 4 semanas.')).toBeInTheDocument()
    await next()
    expect(screen.getByRole('heading', { name: 'Semana a semana' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }))
    expect(screen.getByRole('img', { name: 'Paso 3 de 5' })).toBeInTheDocument()
  })

  it('al volver a entrar el mismo día sigue en el paso y con lo que se escribió', async () => {
    localStorage.setItem(
      'taper:balance-draft:' + DANIEL.userId,
      JSON.stringify({ day: TODAY, step: 4, answers: { hunger: 1, energy: null, digestion: null, note: 'A medias' } }),
    )
    setup()

    await screen.findByRole('img', { name: 'Paso 5 de 5' })
    expect(screen.getByRole('textbox', { name: /Nota/ })).toHaveValue('A medias')
  })

  it('en el primer paso, atrás sale a Progreso', async () => {
    setup()
    await screen.findByRole('img', { name: 'Paso 1 de 5' })
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }))
    expect(await screen.findByText('Pantalla Progreso')).toBeInTheDocument()
  })

  it('con propuesta lista hay un sexto paso y al responder avanza', async () => {
    mocks.useKcalProposal.mockReturnValue(kcal({ kind: 'ready', proposal: PROPOSAL }))
    setup()
    await screen.findByRole('img', { name: 'Paso 1 de 6' })
    for (let step = 0; step < 4; step++) await next()
    expect(screen.queryByRole('button', { name: 'Siguiente' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Usar 1\.710 kcal/ }))
    expect(accept).toHaveBeenCalledWith(PROPOSAL)
    expect(await screen.findByRole('heading', { name: '¿Cómo te has encontrado?' })).toBeInTheDocument()
  })

  async function toFeelings() {
    await screen.findByRole('img', { name: 'Paso 1 de 5' })
    for (let step = 0; step < 4; step++) await next()
  }

  it('enseña «la otra vez», no preselecciona, deja desmarcar y guarda', async () => {
    setup()
    await toFeelings()
    expect(screen.getByText('La otra vez: mucha')).toBeInTheDocument()
    expect(screen.getByText('La otra vez: normal')).toBeInTheDocument()
    expect(screen.queryByRole('button', { pressed: true })).not.toBeInTheDocument()
    const hunger = screen.getByRole('group', { name: 'Hambre' })
    const energy = screen.getByRole('group', { name: 'Energía' })
    await userEvent.click(hunger.querySelectorAll('button')[1])
    await userEvent.click(energy.querySelectorAll('button')[0])
    await userEvent.click(energy.querySelectorAll('button')[0])
    await userEvent.type(screen.getByRole('textbox', { name: 'Nota (opcional)' }), 'Bien')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y terminar' }))
    expect(mocks.saveProgressReview).toHaveBeenCalledWith('h1', 'u1', TODAY, { hunger: 2, energy: null, digestion: null, note: 'Bien' })
    expect(await screen.findByText('Pantalla Progreso')).toBeInTheDocument()
  })

  it('«Terminar sin contestar» deja constancia; si falla, lo dice y se puede reintentar', async () => {
    mocks.skipProgressReview.mockResolvedValueOnce({ data: null, error: { message: 'No hemos podido guardar. Vuelve a intentarlo.' } })
    setup()
    await toFeelings()
    await userEvent.click(screen.getByRole('button', { name: 'Terminar sin contestar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido guardar')
    await userEvent.click(screen.getByRole('button', { name: 'Terminar sin contestar' }))
    expect(await screen.findByText('Pantalla Progreso')).toBeInTheDocument()
    expect(mocks.saveProgressReview).not.toHaveBeenCalled()
  })

  it('sin pesajes ni días bastantes, el paso de la báscula lo dice y no dibuja nada', async () => {
    mocks.loadFoodRange.mockResolvedValue({ data: { views: [], confirmations: [] }, error: null })
    setup()
    await screen.findByRole('img', { name: 'Paso 1 de 5' })
    await next()
    expect(screen.getByRole('heading', { name: 'Aún no hay comidas apuntadas' })).toBeInTheDocument()
    await next()
    expect(screen.getByText('Aún no hay datos.')).toBeInTheDocument()
    await next()
    expect(screen.getByText(/sin datos suficientes/)).toBeInTheDocument()
    expect(screen.getByText('0/14')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /Peso de cada día/ })).not.toBeInTheDocument()
  })

  it('si la carga falla, se puede reintentar', async () => {
    mocks.loadFoodRange.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('img', { name: 'Paso 1 de 5' })).toBeInTheDocument()
  })

  it('la de otra persona no se abre, tampoco para el admin', async () => {
    setup('/mas/progreso/como-ha-ido?persona=u2')
    await waitFor(() => expect(screen.getByText('Pantalla Progreso')).toBeInTheDocument())
    expect(mocks.fetchProgressReviews).not.toHaveBeenCalled()
  })
})
