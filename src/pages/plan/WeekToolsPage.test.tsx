import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DISHES, weekDiet } from '@/lib/planTestKit'
import { resolveWeek, type PlanRecords } from '@/lib/planResolve'
import type { Diet } from '@/lib/diets'
import type { PlanWeek } from '@/lib/planWeek'
import { WeekToolsPage } from './WeekToolsPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  loadPlanWeek: vi.fn(),
  savePlan: vi.fn(),
  setAwayRange: vi.fn(),
  fetchAwayRules: vi.fn(),
  addAwayEntries: vi.fn(),
  removeAwayEntries: vi.fn(),
  setDietWeek: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/plan', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/plan')>()),
  savePlan: mocks.savePlan,
  setAwayRange: mocks.setAwayRange,
  fetchAwayRules: mocks.fetchAwayRules,
  addAwayEntries: mocks.addAwayEntries,
  removeAwayEntries: mocks.removeAwayEntries,
}))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  setDietWeek: mocks.setDietWeek,
}))
vi.mock('@/lib/planWeek', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/planWeek')>()),
  loadPlanWeek: mocks.loadPlanWeek,
}))

const MONDAY = '2026-11-02'
const EMPTY: PlanRecords = { choices: [], personChoices: [], away: [], batches: [] }
const PEOPLE = [
  { userId: 'u1', name: 'Daniel', person: 1 as const },
  { userId: 'u2', name: 'Ana', person: 2 as const },
]

function planWeek(monday: string, diets: Diet[], records: PlanRecords = EMPTY): PlanWeek {
  return { monday, days: resolveWeek(monday, diets, records), diets, records, people: PEOPLE, dishes: DISHES }
}

const ok = <T,>(data: T) => ({ data, error: null })
const failed = (message: string) => ({ data: null, error: { message } })
const twoWeeks = (weekShifts: Diet['weekShifts'] = []): Diet => ({ ...weekDiet(), rotationWeeks: 2, weekShifts })

let records: PlanRecords
let diets: Diet[]

function setup(url = `/plan/semana?semana=${MONDAY}`) {
  const router = createMemoryRouter(
    [
      { path: '/plan/semana', element: <WeekToolsPage /> },
      { path: '/plan', element: <p>Plan</p> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
  return { user: userEvent.setup(), router }
}
const fold = (name: string) => screen.getByRole('button', { name })
const expanded = (name: string) => fold(name).getAttribute('aria-expanded')

// «Hoy» es un lunes fijo: la semana en curso es la de la URL.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 2, 12))
  Object.values(mocks).forEach((mock) => mock.mockReset())
  records = EMPTY
  diets = [weekDiet()]
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: 'u1' } },
    membership: { householdId: 'h1', role: 'admin' },
  })
  mocks.loadPlanWeek.mockImplementation(async (_hid: string, monday: string) => ok(planWeek(monday, diets, records)))
  mocks.savePlan.mockResolvedValue(ok(null))
  mocks.setAwayRange.mockResolvedValue(ok([]))
  mocks.addAwayEntries.mockResolvedValue(ok(null))
  mocks.removeAwayEntries.mockResolvedValue(ok(null))
  mocks.fetchAwayRules.mockResolvedValue(ok([]))
  mocks.setDietWeek.mockResolvedValue(ok(null))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('WeekToolsPage cabecera y carga', () => {
  it('lleva atrás a Plan en esa semana y dice la semana y la dieta', async () => {
    const { user, router } = setup()
    expect(await screen.findByRole('heading', { name: 'Semana' })).toBeInTheDocument()
    expect(screen.getByText('2–8 nov')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Plan' })).toHaveAttribute('href', `/plan?semana=${MONDAY}`)
    await user.click(screen.getByRole('link', { name: 'Plan' }))
    expect(router.state.location.pathname).toBe('/plan')
  })

  it('sin abrir nada, todo está plegado y sin recordar nada', async () => {
    setup()
    await screen.findByRole('heading', { name: 'Semana' })
    for (const name of ['Fuera varios días', 'Fuera cada semana', 'Copiar de otra semana']) expect(expanded(name)).toBe('false')
    expect(mocks.fetchAwayRules).not.toHaveBeenCalled()
  })

  it('abre solo la herramienta que indica ?abrir=', async () => {
    setup(`/plan/semana?semana=${MONDAY}&abrir=copiar`)
    await screen.findByRole('heading', { name: 'Semana' })
    expect(expanded('Copiar de otra semana')).toBe('true')
    expect(expanded('Fuera varios días')).toBe('false')
    expect(expanded('Fuera cada semana')).toBe('false')
  })

  it('un ?abrir= que no existe no abre nada', async () => {
    setup(`/plan/semana?semana=${MONDAY}&abrir=nada`)
    await screen.findByRole('heading', { name: 'Semana' })
    expect(expanded('Copiar de otra semana')).toBe('false')
  })

  it('las reglas semanales se piden al abrirlas', async () => {
    const { user } = setup(`/plan/semana?semana=${MONDAY}&abrir=reglas`)
    expect(await screen.findByText('Aún no hay reglas.')).toBeInTheDocument()
    expect(mocks.fetchAwayRules).toHaveBeenCalledWith('h1')
    await user.click(fold('Fuera varios días'))
    expect(expanded('Fuera varios días')).toBe('true')
  })

  it('avisa si no se puede cargar y deja reintentar', async () => {
    mocks.loadPlanWeek.mockResolvedValueOnce(failed('No se han podido cargar. Inténtalo de nuevo.'))
    const { user } = setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar')
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('button', { name: 'Fuera varios días' })).toBeInTheDocument()
  })

  it('no pide nada sin casa', () => {
    mocks.useAuth.mockReturnValue({ status: 'signedOut' })
    setup()
    expect(mocks.loadPlanWeek).not.toHaveBeenCalled()
  })

  it('una semana que no es lunes cae en la de hoy', async () => {
    setup('/plan/semana?semana=2026-11-03')
    await waitFor(() => expect(mocks.loadPlanWeek).toHaveBeenCalled())
    expect(mocks.loadPlanWeek.mock.calls[0][1]).toBe(MONDAY)
  })
})

describe('WeekToolsPage copiar', () => {
  const SOURCE = '2026-11-02'
  const TARGET = '2026-11-09'
  const withSource = (sourceRecords: PlanRecords) =>
    mocks.loadPlanWeek.mockImplementation(async (_hid: string, monday: string) =>
      ok(planWeek(monday, diets, monday === SOURCE ? sourceRecords : EMPTY)),
    )
  const setupCopy = async () => {
    const started = setup(`/plan/semana?semana=${TARGET}&abrir=copiar`)
    await screen.findByRole('button', { name: 'Copiar elecciones' })
    return started
  }

  it('explica qué hace «Copiar elecciones»', async () => {
    await setupCopy()
    expect(screen.getByText('Cambia las opciones elegidas de hoy en adelante; lo marcado fuera no se toca.')).toBeInTheDocument()
  })

  it('copia las elecciones de la semana elegida y recarga', async () => {
    withSource({ ...EMPTY, choices: [{ date: SOURCE, meal: 'breakfast', optionId: 'o-tostada' }] })
    const { user } = await setupCopy()
    mocks.loadPlanWeek.mockClear()
    await user.click(screen.getByRole('button', { name: 'Copiar elecciones' }))
    const done = await screen.findByText('Copiada 1 elección.')
    // El «hecho» sale en el aviso flotante, no dentro de la herramienta.
    expect(done).toHaveAttribute('role', 'status')
    expect(done.closest('#week-copiar, [id^="week-"]')).toBeNull()
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: TARGET, meal: 'breakfast', optionId: 'o-tostada' }], [])
    // La de origen y, tras guardar, la de esta semana.
    await waitFor(() => expect(mocks.loadPlanWeek).toHaveBeenCalledWith('h1', TARGET))
  })

  it('«Deshacer» devuelve las elecciones a como estaban', async () => {
    withSource({ ...EMPTY, choices: [{ date: SOURCE, meal: 'breakfast', optionId: 'o-tostada' }] })
    const { user } = await setupCopy()
    await user.click(screen.getByRole('button', { name: 'Copiar elecciones' }))

    await user.click(await screen.findByRole('button', { name: 'Deshacer' }))

    await waitFor(() => expect(mocks.savePlan).toHaveBeenLastCalledWith('h1', [{ date: TARGET, meal: 'breakfast', optionId: null }], []))
    expect(await screen.findByText('Vuelve a como estaba.')).toBeInTheDocument()
  })

  it('cuenta varias elecciones', async () => {
    withSource({
      ...EMPTY,
      choices: [
        { date: SOURCE, meal: 'breakfast', optionId: 'o-tostada' },
        { date: SOURCE, meal: 'lunch', optionId: 'o-ensalada' },
      ],
    })
    const { user } = await setupCopy()
    await user.click(screen.getByRole('button', { name: 'Copiar elecciones' }))
    expect(await screen.findByText('Copiadas 2 elecciones.')).toBeInTheDocument()
  })

  it('no cambia la comida de hoy ya confirmada y lo dice (issue 430)', async () => {
    const previous = '2026-10-26'
    diets = [weekDiet(previous)]
    const source: PlanRecords = {
      ...EMPTY,
      choices: [
        { date: previous, meal: 'breakfast', optionId: 'o-tostada' },
        { date: '2026-10-27', meal: 'lunch', optionId: 'o-ensalada' },
      ],
    }
    const log = (userId: string) => ({ userId, status: 'eaten' as const, awaySize: null, macros: { kcal: 1, protein: 1, carbs: 1, fat: 1 } })
    mocks.loadPlanWeek.mockImplementation(async (_hid: string, monday: string) =>
      ok({
        ...planWeek(monday, diets, monday === previous ? source : EMPTY),
        confirmations: monday === MONDAY ? [{ date: MONDAY, meal: 'breakfast', missing: [], logs: [log('u1'), log('u2')] }] : [],
      }),
    )
    const { user } = setup(`/plan/semana?semana=${MONDAY}&abrir=copiar`)
    await user.click(await screen.findByRole('button', { name: 'Copiar elecciones' }))
    expect(await screen.findByText('Copiada 1 elección. Lo de hoy ya confirmado no cambia.')).toBeInTheDocument()
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: '2026-11-03', meal: 'lunch', optionId: 'o-ensalada' }], [])
  })

  it('avisa si no había nada que copiar', async () => {
    const { user } = await setupCopy()
    await user.click(screen.getByRole('button', { name: 'Copiar elecciones' }))
    expect(await screen.findByText('No había nada que copiar.')).toBeInTheDocument()
    expect(mocks.savePlan).not.toHaveBeenCalled()
  })

  it('avisa si no se puede cargar la semana de origen', async () => {
    const { user } = await setupCopy()
    mocks.loadPlanWeek.mockResolvedValueOnce(failed('No se han podido cargar. Inténtalo de nuevo.'))
    await user.click(screen.getByRole('button', { name: 'Copiar elecciones' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar')
  })

  it('avisa si no se puede guardar la copia', async () => {
    withSource({ ...EMPTY, choices: [{ date: SOURCE, meal: 'breakfast', optionId: 'o-tostada' }] })
    mocks.savePlan.mockResolvedValue(failed('No se ha podido guardar. Inténtalo de nuevo.'))
    const { user } = await setupCopy()
    await user.click(screen.getByRole('button', { name: 'Copiar elecciones' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar')
  })

  it('permite elegir otra semana de origen', async () => {
    const { user } = await setupCopy()
    const select = screen.getByRole('combobox', { name: 'Semana' })
    expect(within(select).getAllByRole('option')).toHaveLength(4)
    await user.selectOptions(select, '2026-10-26')
    expect(select).toHaveValue('2026-10-26')
    await user.click(screen.getByRole('button', { name: 'Copiar elecciones' }))
    await waitFor(() => expect(mocks.loadPlanWeek).toHaveBeenCalledWith('h1', '2026-10-26'))
  })
})

describe('WeekToolsPage semana de la dieta', () => {
  const picker = () => screen.getByRole('combobox', { name: 'Semana de la dieta' })

  it('con una dieta de una semana no sale la herramienta', async () => {
    setup()
    await screen.findByRole('button', { name: 'Fuera varios días' })
    expect(screen.queryByRole('button', { name: 'Semana de la dieta' })).not.toBeInTheDocument()
  })

  it('en una semana pasada tampoco', async () => {
    diets = [twoWeeks()]
    setup('/plan/semana?semana=2026-10-26')
    await screen.findByRole('button', { name: 'Fuera varios días' })
    expect(screen.queryByRole('button', { name: 'Semana de la dieta' })).not.toBeInTheDocument()
  })

  it('resume a qué semana va la rotación, con la tarjeta plegada', async () => {
    diets = [twoWeeks()]
    setup()
    const toggle = await screen.findByRole('button', { name: 'Semana de la dieta' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('Va por la 1 de 2')).toBeInTheDocument()
  })

  it('al elegir semana guarda para ese lunes, anuncia el resultado y recarga la semana', async () => {
    diets = [twoWeeks()]
    const { user } = setup(`/plan/semana?semana=${MONDAY}&abrir=rotacion`)
    await screen.findByRole('combobox', { name: 'Semana de la dieta' })
    mocks.loadPlanWeek.mockClear()
    await user.selectOptions(picker(), '2')
    expect(mocks.setDietWeek).toHaveBeenCalledWith('h1', 'dA', MONDAY, 2)
    expect(await screen.findByText('A partir de la semana del 2–8 nov, «Dieta dA» va por la semana 2.')).toBeInTheDocument()
    await waitFor(() => expect(mocks.loadPlanWeek).toHaveBeenCalledTimes(1))
  })

  it('«Volver al orden normal» quita el cambio de este lunes', async () => {
    diets = [twoWeeks([{ fromMonday: MONDAY, week: 2 }])]
    const { user } = setup(`/plan/semana?semana=${MONDAY}&abrir=rotacion`)
    await user.click(await screen.findByRole('button', { name: 'Volver al orden normal' }))
    expect(mocks.setDietWeek).toHaveBeenCalledWith('h1', 'dA', MONDAY, null)
    expect(await screen.findByText('«Dieta dA» vuelve a su orden normal.')).toBeInTheDocument()
  })

  it('si no se guarda, el error sale en una alerta y no se anuncia nada', async () => {
    diets = [twoWeeks()]
    mocks.setDietWeek.mockResolvedValue(failed('Esa semana no vale para esta dieta. Recarga el plan e inténtalo de nuevo.'))
    const { user } = setup(`/plan/semana?semana=${MONDAY}&abrir=rotacion`)
    await screen.findByRole('combobox', { name: 'Semana de la dieta' })
    await user.selectOptions(picker(), '2')
    expect(await screen.findByRole('alert')).toHaveTextContent('Esa semana no vale')
    expect(screen.queryByText(/A partir de la semana del/)).not.toBeInTheDocument()
  })

  it('mientras recarga la semana nueva sigue ocupado: no se puede enviar dos veces y luego muestra la nueva', async () => {
    diets = [twoWeeks()]
    const { user } = setup(`/plan/semana?semana=${MONDAY}&abrir=rotacion`)
    await screen.findByRole('combobox', { name: 'Semana de la dieta' })
    let finish: (value: ReturnType<typeof ok<PlanWeek>>) => void = () => {}
    mocks.loadPlanWeek.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    await user.selectOptions(picker(), '2')
    await waitFor(() => expect(picker()).toHaveAttribute('aria-disabled', 'true'))
    await user.selectOptions(picker(), '1')
    expect(mocks.setDietWeek).toHaveBeenCalledTimes(1)
    diets = [twoWeeks([{ fromMonday: MONDAY, week: 2 }])]
    await act(async () => finish(ok(planWeek(MONDAY, diets, records))))
    await waitFor(() => expect(picker()).not.toHaveAttribute('aria-disabled'))
    expect(picker()).toHaveValue('2')
    expect(screen.getByText('Va por la 2 de 2')).toBeInTheDocument()
  })

  it('avisa antes de guardar si la semana tiene elecciones guardadas', async () => {
    diets = [twoWeeks()]
    records = { ...EMPTY, choices: [{ date: '2026-11-03', meal: 'lunch', optionId: 'o-ensalada' }] }
    setup(`/plan/semana?semana=${MONDAY}&abrir=rotacion`)
    expect(await screen.findByText(/Las elecciones y tandas de esta semana son de la semana 1/)).toHaveTextContent('dejarán de verse')
  })

  it('sin elecciones ni tandas no avisa', async () => {
    diets = [twoWeeks()]
    setup(`/plan/semana?semana=${MONDAY}&abrir=rotacion`)
    await screen.findByRole('combobox', { name: 'Semana de la dieta' })
    expect(screen.queryByText(/dejarán de verse/)).not.toBeInTheDocument()
  })
})

describe('WeekToolsPage fuera varios días', () => {
  const day = (date: string, userId: string) =>
    (['breakfast', 'mid_morning', 'lunch', 'snack', 'dinner'] as const).map((meal) => ({ date, meal, userId }))
  const withAway = (manualAway: ReturnType<typeof day>) =>
    mocks.loadPlanWeek.mockImplementation(async (_hid: string, monday: string) =>
      ok({ ...planWeek(monday, diets, records), manualAway }),
    )
  const open = () => setup(`/plan/semana?semana=${MONDAY}&abrir=fuera`)

  it('al marcar vuelve al plan, al primer día marcado, con lo marcado', async () => {
    const added = [{ date: MONDAY, meal: 'lunch' as const, userId: 'u1' }]
    mocks.setAwayRange.mockResolvedValue(ok(added))
    const { user, router } = open()
    await screen.findByLabelText('Desde')
    await user.click(screen.getByRole('button', { name: 'Marcar fuera' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/plan'))
    expect(router.state.location.search).toBe(`?semana=${MONDAY}`)
    expect(router.state.location.state).toEqual({ marked: { from: MONDAY, to: MONDAY, names: ['Daniel', 'Ana'], added } })
  })

  it('sin nada marcado no hay «Ya marcadas»', async () => {
    open()
    await screen.findByLabelText('Desde')
    expect(screen.queryByRole('heading', { name: 'Ya marcadas' })).not.toBeInTheDocument()
  })

  it('lista los tramos, también de otras semanas, y «Quitar» se puede deshacer', async () => {
    const run = [...day('2026-11-20', 'u2'), ...day('2026-11-21', 'u2')]
    withAway([...run, ...day('2026-11-07', 'u1')])
    const { user } = open()
    await screen.findByRole('heading', { name: 'Ya marcadas' })
    expect(screen.getByText('Sáb 7 nov · 1 día')).toBeInTheDocument()
    expect(screen.getByText('Del vie 20 al sáb 21 nov · 2 días')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Quitar la ausencia de Ana: Del vie 20 al sáb 21 nov · 2 días' }))
    expect(mocks.removeAwayEntries).toHaveBeenCalledWith('h1', run)
    expect(await screen.findByText('Ana come en casa del viernes 20 al sábado 21.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(mocks.addAwayEntries).toHaveBeenCalledWith('h1', run)
    expect(await screen.findByText('Vuelve a como estaba.')).toBeInTheDocument()
  })

  it('de un tramo empezado solo quita los días que quedan', async () => {
    withAway([...day('2026-11-01', 'u1'), ...day(MONDAY, 'u1'), ...day('2026-11-03', 'u1')])
    const { user } = open()
    const button = await screen.findByRole('button', { name: /quedan 2 días$/ })
    await user.click(button)
    expect(mocks.removeAwayEntries).toHaveBeenCalledWith('h1', [...day(MONDAY, 'u1'), ...day('2026-11-03', 'u1')])
  })

  it('si falla al quitar lo dice', async () => {
    withAway(day('2026-11-07', 'u1'))
    mocks.removeAwayEntries.mockResolvedValue(failed('No se ha podido guardar.'))
    const { user } = open()
    await user.click(await screen.findByRole('button', { name: /^Quitar la ausencia/ }))
    expect(await screen.findByText('No se ha podido guardar.')).toHaveAttribute('role', 'alert')
  })
})
