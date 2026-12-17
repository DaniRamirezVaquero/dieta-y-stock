import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { dayData } from '@/test/dayData'
import { ResolveRangePage } from './ResolveRangePage'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), loadRange: vi.fn(), resolveMeals: vi.fn() }))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/mealRangeLoad', () => ({ loadRange: mocks.loadRange }))
vi.mock('@/lib/mealLogs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealLogs')>()),
  resolveMeals: mocks.resolveMeals,
}))

const MEALS_PER_DAY = 4

// Devuelve la vista de cada fecha pedida con la dieta tipo, y las confirmaciones dadas.
function loadWith(confirmations: unknown[] = []) {
  mocks.loadRange.mockImplementation((_: string, dates: string[]) => {
    const data = dayData()
    return Promise.resolve({
      data: { views: dates.map((date) => ({ date, view: buildDayView(data, date) })), confirmations },
      error: null,
    })
  })
}

function PendingStub() {
  const { state } = useLocation()
  return <p>Pendientes: {(state as { notice?: string } | null)?.notice}</p>
}

function setup(search = '?desde=2026-11-01&hasta=2026-11-03') {
  render(
    <MemoryRouter initialEntries={[`/pendientes/varios-dias${search}`]}>
      <Routes>
        <Route path="/pendientes/varios-dias" element={<ResolveRangePage />} />
        <Route path="/pendientes" element={<PendingStub />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ResolveRangePage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 12, 9, 0))
    mocks.useAuth.mockReturnValue({
      status: 'signedIn',
      session: { user: { id: 'u1' } },
      membership: { householdId: 'h1', householdName: 'Casa', role: 'admin', displayName: 'x' },
    })
    loadWith()
    mocks.resolveMeals.mockResolvedValue({ data: { resolved: 12, already: 0 }, error: null })
  })
  afterEach(() => vi.useRealTimers())

  it('lee las fechas de la URL y resume las comidas', async () => {
    setup()

    expect(await screen.findByText(`${3 * MEALS_PER_DAY} comidas del 1 al 3 nov (3 días)`)).toBeInTheDocument()
    expect(screen.getByLabelText('Desde')).toHaveValue('2026-11-01')
    expect(screen.getByLabelText('Hasta')).toHaveValue('2026-11-03')
    expect(mocks.loadRange).toHaveBeenCalledWith('h1', ['2026-11-01', '2026-11-02', '2026-11-03'])
    expect(screen.getByRole('button', { name: 'Marcar 12 comidas como fuera' })).toBeEnabled()
  })

  it('sin parámetros, del día 7 atrás hasta ayer', async () => {
    setup('')

    expect(await screen.findByText(/comidas del 5 al 11 nov \(7 días\)/)).toBeInTheDocument()
    expect(screen.getByLabelText('Desde')).toHaveValue('2026-11-05')
    expect(screen.getByLabelText('Hasta')).toHaveValue('2026-11-11')
  })

  const people = () => within(screen.getByRole('group', { name: 'Quién' }))
  const sentUsers = () => {
    const meals: Array<{ logs: Array<{ userId: string }> }> = mocks.resolveMeals.mock.calls[0][1]
    return [...new Set(meals.flatMap((meal) => meal.logs.map((log) => log.userId)))]
  }

  it('desde «Mi día» empieza solo conmigo y vuelve a «Mi día»', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    setup('?desde=2026-11-01&hasta=2026-11-01&quien=yo')

    await screen.findByText(`${MEALS_PER_DAY} comidas del 1 nov`)
    expect(people().getByRole('checkbox', { name: 'Daniel' })).toBeChecked()
    expect(people().getByRole('checkbox', { name: 'Laura' })).not.toBeChecked()
    expect(screen.getByRole('link', { name: 'Pendientes' })).toHaveAttribute('href', '/pendientes')
    await user.click(screen.getByRole('button', { name: `Marcar ${MEALS_PER_DAY} comidas como fuera` }))

    expect(sentUsers()).toEqual(['u1'])
  })

  it('desde «Mi día» se puede añadir a la otra persona', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    setup('?desde=2026-11-01&hasta=2026-11-01&quien=yo')
    await screen.findByText(`${MEALS_PER_DAY} comidas del 1 nov`)

    await user.click(people().getByRole('checkbox', { name: 'Laura' }))
    await user.click(screen.getByRole('button', { name: `Marcar ${MEALS_PER_DAY} comidas como fuera` }))

    expect(sentUsers()).toEqual(['u1', 'u2'])
  })

  it('desde «Casa» empiezan los dos y vuelve a «Casa»', async () => {
    setup('?desde=2026-11-01&hasta=2026-11-01&vista=casa')
    await screen.findByText(`${MEALS_PER_DAY} comidas del 1 nov`)

    expect(people().getByRole('checkbox', { name: 'Daniel' })).toBeChecked()
    expect(people().getByRole('checkbox', { name: 'Laura' })).toBeChecked()
    expect(screen.getByRole('link', { name: 'Pendientes' })).toHaveAttribute('href', '/pendientes?vista=casa')
  })

  it('cuenta las ya confirmadas', async () => {
    const logs = ['u1', 'u2'].map((userId) => ({ userId, status: 'eaten' as const, awaySize: null, macros: null }))
    loadWith([{ date: '2026-11-02', meal: 'lunch', missing: [], logs }])
    setup()

    expect(await screen.findByText('11 comidas del 1 al 3 nov (3 días) · 1 ya estaba confirmada')).toBeInTheDocument()
  })

  it('un rango de más de 31 días se rechaza con el texto y no carga', async () => {
    setup('?desde=2026-09-01&hasta=2026-11-03')

    expect(await screen.findByText('Como mucho 31 días.')).toBeInTheDocument()
    expect(mocks.loadRange).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Marcar comidas' })).toBeDisabled()
  })

  it('una fecha futura en la URL se rechaza', async () => {
    setup('?desde=2026-11-10&hasta=2026-11-20')

    expect(await screen.findByRole('alert')).toHaveTextContent('No puede incluir días futuros.')
  })

  it('«Desde» después de «Hasta» lo dice y «Hasta» no admite fechas anteriores', async () => {
    setup('?desde=2026-11-05&hasta=2026-11-03')

    expect(await screen.findByRole('alert')).toHaveTextContent('«Desde» va después de «Hasta».')
    expect(screen.getByLabelText('Hasta')).toHaveAttribute('min', '2026-11-05')
  })

  it('al vaciar «Desde» pide las dos fechas, sin cargar ni quedarse calculando', async () => {
    const user = userEvent.setup({ advanceTimers: () => undefined })
    setup()
    await screen.findByText(/comidas del 1 al 3 nov/)
    mocks.loadRange.mockClear()

    await user.clear(screen.getByLabelText('Desde'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Elige las dos fechas.')
    expect(screen.queryByText('Calculando las comidas…')).not.toBeInTheDocument()
    expect(mocks.loadRange).not.toHaveBeenCalled()
  })

  it('con un solo día el título nombra el día', async () => {
    setup('?desde=2026-11-02&hasta=2026-11-02')

    expect(await screen.findByRole('heading', { name: 'Resolver el lunes 2 nov' })).toBeInTheDocument()
  })

  it('usa el día de Madrid como «hoy»: a las 00:30 de Madrid ya se puede marcar ese día', async () => {
    vi.setSystemTime(new Date('2026-11-12T23:30:00Z')) // en UTC aún es el 12; en Madrid, el 13
    setup('?desde=2026-11-12&hasta=2026-11-13')

    expect(await screen.findByText(/comidas del 12 al 13 nov/)).toBeInTheDocument()
    expect(screen.getByLabelText('Hasta')).toHaveAttribute('max', '2026-11-13')
  })

  it('sin comidas por marcar, el botón queda deshabilitado', async () => {
    setup('?desde=2026-10-01&hasta=2026-10-02') // antes de que empiece la dieta tipo

    expect(await screen.findByText('No hay comidas por marcar en esas fechas.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marcar comidas' })).toBeDisabled()
  })

  it('guarda con el estado y las personas elegidas y vuelve a Pendientes con el aviso', async () => {
    const user = userEvent.setup({ advanceTimers: () => undefined })
    setup('?desde=2026-11-02&hasta=2026-11-02')
    await screen.findByText(`${MEALS_PER_DAY} comidas del 2 nov`)

    await user.click(screen.getByRole('button', { name: 'Saltadas' }))
    await user.click(screen.getByRole('checkbox', { name: 'Laura' }))
    await user.click(screen.getByRole('button', { name: 'Marcar 4 comidas como saltadas' }))

    expect(mocks.resolveMeals).toHaveBeenCalledTimes(1)
    const [householdId, meals] = mocks.resolveMeals.mock.calls[0]
    expect(householdId).toBe('h1')
    expect(meals).toHaveLength(MEALS_PER_DAY)
    expect(meals[0].logs).toEqual([
      { userId: 'u1', status: 'skipped', awaySize: null, macros: { kcal: 0, protein: 0, carbs: 0, fat: 0 } },
    ])
    expect(await screen.findByText('Pendientes: 12 comidas marcadas como saltadas.')).toBeInTheDocument()
  })

  it('«Sin registrar» guarda sin macros', async () => {
    const user = userEvent.setup({ advanceTimers: () => undefined })
    setup('?desde=2026-11-02&hasta=2026-11-02')
    await screen.findByText(`${MEALS_PER_DAY} comidas del 2 nov`)

    await user.click(screen.getByRole('button', { name: 'Sin registrar' }))
    expect(screen.getByText('Sin registrar: no sabéis qué comisteis; no cuenta.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Marcar 4 comidas como sin registrar' }))

    const meals = mocks.resolveMeals.mock.calls[0][1]
    expect(meals[0].logs.map((log: { macros: unknown }) => log.macros)).toEqual([null, null])
  })

  it('con 0 personas elegidas avisa y deshabilita el botón', async () => {
    const user = userEvent.setup({ advanceTimers: () => undefined })
    setup('?desde=2026-11-02&hasta=2026-11-02')
    await screen.findByText(`${MEALS_PER_DAY} comidas del 2 nov`)

    await user.click(screen.getByRole('checkbox', { name: 'Daniel' }))
    await user.click(screen.getByRole('checkbox', { name: 'Laura' }))

    expect(screen.getByText('Elige al menos a una persona.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marcar comidas' })).toBeDisabled()
  })

  it('un doble toque envía una sola llamada', async () => {
    mocks.resolveMeals.mockReturnValue(new Promise(() => undefined))
    const user = userEvent.setup({ advanceTimers: () => undefined })
    setup('?desde=2026-11-02&hasta=2026-11-02')
    const button = await screen.findByRole('button', { name: 'Marcar 4 comidas como fuera' })

    await user.dblClick(button)

    expect(mocks.resolveMeals).toHaveBeenCalledTimes(1)
  })

  it('si falla, muestra el error y no navega', async () => {
    mocks.resolveMeals.mockResolvedValue({ data: null, error: { message: 'No se ha podido marcar ese rango.' } })
    const user = userEvent.setup({ advanceTimers: () => undefined })
    setup('?desde=2026-11-02&hasta=2026-11-02')
    await user.click(await screen.findByRole('button', { name: /Marcar \d+ comidas/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido marcar ese rango.')
    expect(screen.queryByText(/^Pendientes:/)).not.toBeInTheDocument()
  })

  it('si no cargan las comidas, lo dice', async () => {
    mocks.loadRange.mockResolvedValue({ data: null, error: { message: 'x' } })
    setup()

    expect(await screen.findByText(/No se han podido cargar las comidas/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marcar comidas' })).toBeDisabled()
  })

  it('si loadRange rechaza, lo dice y «Reintentar» vuelve a cargar', async () => {
    mocks.loadRange.mockRejectedValueOnce(new Error('red'))
    const user = userEvent.setup({ advanceTimers: () => undefined })
    setup()

    expect(await screen.findByText(/No se han podido cargar las comidas/)).toBeInTheDocument()
    expect(screen.queryByText('Calculando las comidas…')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByText(/comidas del 1 al 3 nov/)).toBeInTheDocument()
    expect(mocks.loadRange).toHaveBeenCalledTimes(2)
  })

  it('avisa de que no cambia el stock', async () => {
    setup()

    expect(await screen.findByText('No cambia el stock.')).toBeInTheDocument()
    expect(screen.getByText('Fuera: cuenta lo planificado.')).toBeInTheDocument()
  })
})
