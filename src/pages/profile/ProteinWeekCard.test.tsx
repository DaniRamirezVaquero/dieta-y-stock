import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DANIEL_PROFILE } from '@/test/dayData'
import { makeTarget } from '@/test/dayFixtures'

const mocks = vi.hoisted(() => ({ loadData: vi.fn(), fetchShakeDays: vi.fn(), week: vi.fn() }))
vi.mock('@/lib/proteinWeekData', () => ({
  loadProteinWeekData: mocks.loadData,
  fetchShakeDays: mocks.fetchShakeDays,
}))
vi.mock('@/lib/proteinWeek', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/proteinWeek')>()),
  proteinWeek: mocks.week,
}))

import { ProteinWeekCard } from './ProteinWeekCard'

const TARGET = { ...makeTarget(2000, 140, 70, 200), proteinMinG: 125 }
const PROFILE = { ...DANIEL_PROFILE, shakeFoodId: 'whey' }
const ok = (data: unknown) => ({ data, error: null })

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
  mocks.loadData.mockResolvedValue(ok({ confirmations: [], completeDays: [] }))
  mocks.fetchShakeDays.mockResolvedValue(ok([]))
})

const setup = () => render(
    <MemoryRouter>
      <ProteinWeekCard householdId="h1" profile={PROFILE} target={TARGET} />
    </MemoryRouter>,
  )

describe('ProteinWeekCard', () => {
  const figure = (label: string) => screen.getByText(label).nextElementSibling

  it('enseña la media en grande y, en columnas, el objetivo, el mínimo y los batidos, con los días completos', async () => {
    mocks.week.mockReturnValue({ days: 5, averageG: 130.6, shakes: 2 })
    setup()

    expect(await screen.findByText('131')).toHaveTextContent('131 g de media')
    expect(screen.getByRole('heading', { name: 'Proteína · últimos 7 días' })).toBeInTheDocument()
    expect(figure('Objetivo')).toHaveTextContent('140 g')
    expect(figure('Mínimo')).toHaveTextContent('125 g')
    expect(figure('Batidos')).toHaveTextContent('2')
    expect(screen.getByText('En 5 de 7 días con todas las comidas registradas.')).toBeInTheDocument()
  })

  it.each([
    [140, 'Cumple'],
    // Redondeada llega al mínimo: lo que se lee y la insignia no se contradicen.
    [124.6, 'Cumple'],
    [124.4, 'Por debajo del mínimo'],
  ])('con %s g de media y mínimo 125 dice «%s»', async (averageG, text) => {
    mocks.week.mockReturnValue({ days: 7, averageG, shakes: 0 })
    setup()

    const badge = await screen.findByText(text)
    expect(badge).toHaveAttribute('data-variant', text === 'Cumple' ? 'default' : 'warning')
    expect(badge.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('enlaza a «Progreso › Comida» de esa persona', async () => {
    mocks.week.mockReturnValue({ days: 5, averageG: 130, shakes: 0 })
    setup()

    expect(await screen.findByRole('link', { name: 'Ver semana y mes en Progreso' })).toHaveAttribute('href', `/mas/progreso?persona=${PROFILE.userId}&vista=comida`)
  })

  it('sin días completos no hay media', async () => {
    mocks.week.mockReturnValue({ days: 0, averageG: null, shakes: 1 })
    setup()

    expect(await screen.findByText('Aún no hay días completos en la última semana.')).toBeInTheDocument()
    expect(screen.queryByText(/de media/)).not.toBeInTheDocument()
  })

  it('si falla lo del stock, sale sin el número de batidos', async () => {
    mocks.week.mockReturnValue({ days: 7, averageG: 140, shakes: 0 })
    mocks.fetchShakeDays.mockResolvedValue({ data: null, error: { message: 'x' } })
    setup()

    expect(await screen.findByText('Mínimo')).toBeInTheDocument()
    expect(screen.queryByText('Batidos')).not.toBeInTheDocument()
  })

  it('si falla la carga avisa y deja reintentar', async () => {
    const user = userEvent.setup()
    mocks.loadData.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    mocks.week.mockReturnValue({ days: 7, averageG: 140, shakes: 0 })
    setup()

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido calcular la media de la semana.')
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByText(/de media/)).toBeInTheDocument()
  })
})
