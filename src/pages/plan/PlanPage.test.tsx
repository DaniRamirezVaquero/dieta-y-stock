import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { food } from '@/lib/dietTestKit'
import { dayData } from '@/test/dayData'
import { dishItem, FOODS, foodItem, LENTEJAS_CON_POLLO, makeDiet, option as realOption, slot as realSlot } from '@/test/dayFixtures'
import { diet, DISHES, option, slot, weekDiet } from '@/lib/planTestKit'
import { resolveWeek, type PlanRecords } from '@/lib/planResolve'
import type { Diet } from '@/lib/diets'
import type { PlanWeek } from '@/lib/planWeek'
import { PlanPage } from './PlanPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  loadPlanWeek: vi.fn(),
  savePlan: vi.fn(),
  setAway: vi.fn(),
  setAwayRange: vi.fn(),
  createBatch: vi.fn(),
  deleteBatch: vi.fn(),
  setDietWeek: vi.fn(),
  addOwnOption: vi.fn(),
  setPersonChoices: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
  fetchDayData: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/plan', () => ({
  savePlan: mocks.savePlan,
  setPersonChoices: mocks.setPersonChoices,
  setAway: mocks.setAway,
  setAwayRange: mocks.setAwayRange,
  createBatch: mocks.createBatch,
  deleteBatch: mocks.deleteBatch,
}))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  setDietWeek: mocks.setDietWeek,
}))
vi.mock('@/lib/ownOption', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ownOption')>()),
  addOwnOption: mocks.addOwnOption,
}))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFoods: mocks.fetchFoods,
}))
vi.mock('@/lib/dishes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dishes')>()),
  fetchDishes: mocks.fetchDishes,
}))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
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

let records: PlanRecords
let diets: Diet[]

function setup(url = `/plan?semana=${MONDAY}`) {
  const router = createMemoryRouter([{ path: '/plan', element: <PlanPage /> }, { path: '/mas/dietas/importar', element: <p>Importar</p> }], {
    initialEntries: [url],
  })
  render(<RouterProvider router={router} />)
  return { user: userEvent.setup(), router }
}

// «Hoy» es un lunes fijo: la página abre el día de hoy y marca «hoy» en la tira.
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
  mocks.setAway.mockResolvedValue(ok(null))
  mocks.createBatch.mockResolvedValue(ok('b1'))
  mocks.deleteBatch.mockResolvedValue(ok(null))
  mocks.setDietWeek.mockResolvedValue(ok(null))
  mocks.addOwnOption.mockResolvedValue(ok('o-propia'))
  mocks.setPersonChoices.mockResolvedValue(ok(null))
  mocks.fetchFoods.mockResolvedValue(ok([food('f-jamon', 'Jamón')]))
  mocks.fetchDishes.mockResolvedValue(ok([]))
  mocks.fetchDayData.mockResolvedValue(failed('sin datos'))
  window.scrollTo = vi.fn()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('PlanPage carga', () => {
  it('muestra la semana, la dieta y las comidas del día', async () => {
    setup()
    expect(await screen.findByText('Dieta dA · semana 1 de 1 · desde el 2 nov')).toBeInTheDocument()
    expect(screen.getByText('2–8 nov')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Lunes 2 nov' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Tostada' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Yogur' })).not.toBeChecked()
    expect(screen.getAllByRole('checkbox', { name: 'Daniel fuera' })).toHaveLength(3)
    expect(screen.getAllByRole('checkbox', { name: 'Ana fuera' })).toHaveLength(3)
  })
  it('«Para la nevera» lleva a la hoja de la semana que se está viendo', async () => {
    const { user } = setup()
    await screen.findByText('Dieta dA · semana 1 de 1 · desde el 2 nov')
    expect(screen.getByRole('link', { name: 'Para la nevera' })).toHaveAttribute('href', `/plan/imprimir?semana=${MONDAY}`)
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    expect(screen.getByRole('link', { name: 'Para la nevera' })).toHaveAttribute('href', '/plan/imprimir?semana=2026-11-09')
  })
  it('sin dieta ofrece importarla', async () => {
    diets = []
    setup()
    expect(await screen.findByText('No hay dieta para esta semana')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Importar dieta' })).toHaveAttribute('href', '/mas/dietas/importar')
  })
  it('avisa si no se puede cargar y deja reintentar', async () => {
    mocks.loadPlanWeek.mockResolvedValueOnce(failed('No se han podido cargar. Inténtalo de nuevo.'))
    const { user } = setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar')
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('radio', { name: 'Tostada' })).toBeInTheDocument()
  })
  it('un día antes del inicio de la dieta no tiene comidas', async () => {
    diets = [weekDiet('2026-11-04')]
    setup()
    expect(await screen.findByText('Sin dieta este día.')).toBeInTheDocument()
  })
  it('no pinta nada sin casa', () => {
    mocks.useAuth.mockReturnValue({ status: 'signedOut' })
    setup()
    expect(mocks.loadPlanWeek).not.toHaveBeenCalled()
  })
  it('marca la comida de la dieta anterior y la comida libre', async () => {
    diets = [
      diet('old', '2026-10-26', [slot('s-old', 'lunch', null, null, [option('o-old', 'Antiguo')])]),
      weekDiet(),
    ]
    diets[1].firstMeal = 'dinner'
    const { user } = setup()
    expect(await screen.findByText('Dieta anterior')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Sábado 7 nov/ }))
    expect(screen.getAllByText('Comida libre').length).toBeGreaterThan(0)
  })
})

describe('PlanPage navegación', () => {
  it('una semana inválida en la URL cae en la semana de hoy', async () => {
    setup('/plan?semana=nada')
    await screen.findByText(/semana 1|semana 2/, { exact: false }).catch(() => null)
    expect(mocks.loadPlanWeek).toHaveBeenCalled()
    expect(mocks.loadPlanWeek.mock.calls[0][1]).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const date = new Date(`${mocks.loadPlanWeek.mock.calls[0][1]}T00:00:00Z`)
    expect(date.getUTCDay()).toBe(1)
  })
  it('una fecha que no es lunes también', async () => {
    setup('/plan?semana=2026-11-03')
    await waitFor(() => expect(mocks.loadPlanWeek).toHaveBeenCalled())
    expect(mocks.loadPlanWeek.mock.calls[0][1]).not.toBe('2026-11-03')
  })
  it('las flechas cambian de semana', async () => {
    const { user, router } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    await waitFor(() => expect(router.state.location.search).toBe('?semana=2026-11-09'))
    expect(await screen.findByText(/9–15 nov/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Semana anterior' }))
    await waitFor(() => expect(router.state.location.search).toBe('?semana=2026-11-02'))
  })
  it('al cambiar de semana se queda en el mismo día de la semana', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Viernes 6 nov' }))
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    expect(await screen.findByRole('heading', { name: 'Viernes 13 nov' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Semana anterior' }))
    expect(await screen.findByRole('heading', { name: 'Viernes 6 nov' })).toBeInTheDocument()
  })
})

describe('PlanPage elegir opción y fuera', () => {
  it('guarda la elección y deja la primera como null', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('radio', { name: 'Yogur' }))
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: MONDAY, meal: 'breakfast', optionId: 'o-yogur' }], [])
    expect(screen.getByRole('radio', { name: 'Yogur' })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: 'Tostada' }))
    await waitFor(() =>
      expect(mocks.savePlan).toHaveBeenLastCalledWith('h1', [{ date: MONDAY, meal: 'breakfast', optionId: null }], []),
    )
  })
  it('si falla vuelve a la opción anterior y lo dice', async () => {
    mocks.savePlan.mockResolvedValue(failed('No se ha podido guardar. Inténtalo de nuevo.'))
    const { user } = setup()
    await user.click(await screen.findByRole('radio', { name: 'Yogur' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    expect(screen.getByRole('radio', { name: 'Tostada' })).toBeChecked()
  })
  it('marca y desmarca a una persona fuera', async () => {
    const { user } = setup()
    await user.click((await screen.findAllByRole('checkbox', { name: 'Daniel fuera' }))[0])
    expect(mocks.setAway).toHaveBeenCalledWith('h1', { date: MONDAY, meal: 'breakfast', userId: 'u1' }, true)
    await waitFor(() => expect(screen.getAllByRole('checkbox', { name: 'Daniel fuera' })[0]).toBeChecked())
    await user.click(screen.getAllByRole('checkbox', { name: 'Daniel fuera' })[0])
    await waitFor(() =>
      expect(mocks.setAway).toHaveBeenLastCalledWith('h1', { date: MONDAY, meal: 'breakfast', userId: 'u1' }, false),
    )
  })
  it('si falla marcar fuera, lo deshace', async () => {
    mocks.setAway.mockResolvedValue(failed('Esa persona ya no está en la casa.'))
    const { user } = setup()
    await user.click((await screen.findAllByRole('checkbox', { name: 'Ana fuera' }))[0])
    expect(await screen.findByRole('alert')).toHaveTextContent('ya no está')
    expect(screen.getAllByRole('checkbox', { name: 'Ana fuera' })[0]).not.toBeChecked()
  })
  it('ofrece las reglas semanales debajo de «Fuera varios días»', async () => {
    setup()
    const range = await screen.findByRole('button', { name: 'Fuera varios días' })
    const weekly = screen.getByRole('button', { name: 'Fuera cada semana' })
    expect(range.compareDocumentPosition(weekly)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })
  it('cambiar una comida de una tanda la saca de ella', async () => {
    records = {
      ...EMPTY,
      batches: [
        {
          id: 'b1',
          dishId: 'd-curry',
          cookOn: MONDAY,
          meals: [
            { date: MONDAY, meal: 'lunch' },
            { date: '2026-11-03', meal: 'lunch' },
          ],
        },
      ],
    }
    const { user } = setup()
    const lunch = await screen.findByRole('group', { name: 'Almuerzo del Lunes 2 nov' })
    await user.click(within(lunch).getByRole('radio', { name: 'Ensalada' }))
    expect(mocks.savePlan).toHaveBeenCalledWith(
      'h1',
      [{ date: MONDAY, meal: 'lunch', optionId: 'o-ensalada' }],
      [{ date: MONDAY, meal: 'lunch' }],
    )
  })
})

describe('PlanPage opción por persona', () => {
  const lunchCard = async () => cardOf(await screen.findByRole('group', { name: 'Almuerzo del Lunes 2 nov' }))
  const splitButton = (card: HTMLElement) => within(card).queryByRole('button', { name: 'Distinta para cada uno' })
  const optionsOf = (card: HTMLElement, name: string) => within(card).getByRole('group', { name: new RegExp(`^Opción de ${name}`) })
  const own = { date: MONDAY, meal: 'lunch' as const, userId: 'u2', optionId: 'o-ensalada' }

  it('abre una elección por persona, con la de la casa marcada', async () => {
    const { user } = setup()
    const card = await lunchCard()
    await user.click(splitButton(card)!)

    expect(within(card).getByText('Para la casa')).toBeInTheDocument()
    for (const name of ['Daniel', 'Ana']) {
      expect(within(optionsOf(card, name)).getByRole('radio', { name: 'Curry' })).toBeChecked()
    }
    expect(splitButton(card)).not.toBeInTheDocument()
    expect(mocks.setPersonChoices).not.toHaveBeenCalled()
    // El botón desaparece: el foco pasa a lo que come la primera persona.
    expect(within(optionsOf(card, 'Daniel')).getByRole('radio', { name: 'Curry' })).toHaveFocus()
  })

  it('elegir para una persona guarda su fila y volver a la de la casa manda null', async () => {
    const { user } = setup()
    const card = await lunchCard()
    await user.click(splitButton(card)!)
    await user.click(within(optionsOf(card, 'Ana')).getByRole('radio', { name: 'Ensalada' }))

    expect(mocks.setPersonChoices).toHaveBeenCalledWith('h1', [own])
    expect(within(optionsOf(card, 'Ana')).getByRole('radio', { name: 'Ensalada' })).toBeChecked()
    expect(within(optionsOf(card, 'Daniel')).getByRole('radio', { name: 'Curry' })).toBeChecked()
    expect(mocks.savePlan).not.toHaveBeenCalled()

    await user.click(within(optionsOf(card, 'Ana')).getByRole('radio', { name: 'Curry' }))
    await waitFor(() => expect(mocks.setPersonChoices).toHaveBeenLastCalledWith('h1', [{ ...own, optionId: null }]))
  })

  it('ya abierto si alguien come otra cosa; «Igual para los dos» borra las de ambos y devuelve el foco', async () => {
    records = { ...EMPTY, personChoices: [own] }
    const { user } = setup()
    const card = await lunchCard()
    expect(within(optionsOf(card, 'Ana')).getByRole('radio', { name: 'Ensalada' })).toBeChecked()

    await user.click(within(card).getByRole('button', { name: 'Igual para los dos' }))

    expect(mocks.setPersonChoices).toHaveBeenCalledWith('h1', [
      { date: MONDAY, meal: 'lunch', userId: 'u1', optionId: null },
      { date: MONDAY, meal: 'lunch', userId: 'u2', optionId: null },
    ])
    expect(within(card).queryByRole('group', { name: /^Opción de/ })).not.toBeInTheDocument()
    expect(splitButton(card)).toHaveFocus()
  })

  it('«Igual para los dos» se puede deshacer: vuelve a guardar lo que cada uno comía y reabre el desglose', async () => {
    records = { ...EMPTY, personChoices: [own] }
    const { user } = setup()
    const card = await lunchCard()
    await user.click(within(card).getByRole('button', { name: 'Igual para los dos' }))
    expect(await within(card).findByText(/^Igual para los dos\./)).toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Deshacer' }))

    await waitFor(() =>
      expect(mocks.setPersonChoices).toHaveBeenLastCalledWith('h1', [
        { date: MONDAY, meal: 'lunch', userId: 'u2', optionId: 'o-ensalada' },
      ]),
    )
    expect(await within(optionsOf(card, 'Ana')).findByRole('radio', { name: 'Ensalada' })).toBeChecked()
    expect(within(card).queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  it('si «Igual para los dos» no tenía nada propio que borrar, no ofrece deshacer', async () => {
    const { user } = setup()
    const card = await lunchCard()
    await user.click(splitButton(card)!)
    await user.click(within(card).getByRole('button', { name: 'Igual para los dos' }))

    expect(within(card).queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  it('devolver a la de la casa la última opción propia no cierra el desglose ni mueve el foco', async () => {
    records = { ...EMPTY, personChoices: [own] }
    const { user } = setup()
    const card = await lunchCard()
    const house = within(optionsOf(card, 'Ana')).getByRole('radio', { name: 'Curry' })
    await user.click(house)

    expect(house).toBeChecked()
    expect(house).toHaveFocus()
    expect(within(card).getByRole('button', { name: 'Igual para los dos' })).toBeInTheDocument()
  })

  it('si falla, la comida vuelve a como estaba y lo dice en su tarjeta', async () => {
    mocks.setPersonChoices.mockResolvedValue(failed('No se ha podido guardar. Inténtalo de nuevo.'))
    const { user } = setup()
    const card = await lunchCard()
    await user.click(splitButton(card)!)
    await user.click(within(optionsOf(card, 'Ana')).getByRole('radio', { name: 'Ensalada' }))

    expect(await within(card).findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    expect(within(optionsOf(card, 'Ana')).getByRole('radio', { name: 'Curry' })).toBeChecked()
  })

  it('cambiar de día cierra el desglose abierto sin elegir nada', async () => {
    const { user } = setup()
    await user.click(splitButton(await lunchCard())!)
    await user.click(screen.getByRole('button', { name: 'Martes 3 nov' }))
    expect(screen.queryByRole('group', { name: /^Opción de/ })).not.toBeInTheDocument()
  })

  it('sin nada que elegir o con una sola persona no se ofrece', async () => {
    diets = [diet('d', MONDAY, [slot('s-one', 'lunch', null, null, [option('o-solo', 'Solo')])])]
    setup()
    await screen.findAllByText('Solo')
    expect(screen.queryByRole('button', { name: 'Distinta para cada uno' })).not.toBeInTheDocument()
  })

  it('avisa de quién sale de la tanda ese día', async () => {
    records = { ...EMPTY, personChoices: [own], batches: [curryBatch(MONDAY, '2026-11-03')] }
    setup()
    const card = await lunchCard()
    expect(within(card).getByText('Ana no come de la tanda este día.')).toBeInTheDocument()
    expect(within(card).queryByText('Daniel no come de la tanda este día.')).not.toBeInTheDocument()
    expect(screen.getByText(/Se cocina el lunes 2 nov · 3 raciones/)).toBeInTheDocument()
  })
})

describe('PlanPage tandas', () => {
  it('propone la tanda, la revisa y la guarda', async () => {
    const { user } = setup()
    expect(await screen.findByText(/Sale 13 veces/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Preparar tanda de/ }))
    expect(screen.getByRole('heading', { name: 'Tanda de Pollo al curry' })).toBeInTheDocument()
    expect(screen.getByText('26 raciones')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar tanda' }))
    await waitFor(() => expect(mocks.createBatch).toHaveBeenCalled())
    const input = mocks.createBatch.mock.calls[0][1]
    expect(input.dishId).toBe('d-curry')
    expect(input.cookOn).toBe(MONDAY)
    expect(input.meals).toHaveLength(13)
    expect(await screen.findByRole('heading', { name: 'Lunes 2 nov' })).toBeInTheDocument()
  })
  it('exige al menos dos comidas marcadas', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: /^Preparar tanda de/ }))
    const boxes = screen.getAllByRole('checkbox')
    for (const box of boxes.slice(0, boxes.length - 1)) await user.click(box)
    expect(screen.getByRole('button', { name: 'Guardar tanda' })).toBeDisabled()
    await user.click(boxes[0])
    expect(screen.getByRole('button', { name: 'Guardar tanda' })).toBeEnabled()
  })
  it('permite cambiar el día de cocinar y volver al plan', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: /^Preparar tanda de/ }))
    expect(screen.getByRole('combobox', { name: 'Cocinar el' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Volver al plan' }))
    expect(await screen.findByRole('button', { name: /^Preparar tanda de/ })).toBeInTheDocument()
  })
  it('muestra el error al guardar la tanda', async () => {
    mocks.createBatch.mockResolvedValue(failed('Alguna de esas comidas ya está en otra tanda.'))
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: /^Preparar tanda de/ }))
    await user.click(screen.getByRole('button', { name: 'Guardar tanda' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('otra tanda')
  })
  it('lista las tandas guardadas y permite deshacerlas', async () => {
    records = {
      ...EMPTY,
      batches: [
        {
          id: 'b1',
          dishId: 'd-curry',
          cookOn: MONDAY,
          meals: [
            { date: MONDAY, meal: 'lunch' },
            { date: '2026-11-03', meal: 'lunch' },
          ],
        },
      ],
    }
    const { user } = setup()
    expect(await screen.findByText(/Se cocina el lunes 2 nov · 4 raciones/)).toBeInTheDocument()
    expect(screen.getByText('Tanda')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Deshacer tanda de/ }))
    expect(mocks.deleteBatch).toHaveBeenCalledWith('b1')
    await waitFor(() => expect(mocks.loadPlanWeek).toHaveBeenCalledTimes(2))
  })
  it('una tanda que ya no cuadra lo dice', async () => {
    records = {
      choices: [{ date: MONDAY, meal: 'lunch', optionId: 'o-ensalada' }],
      personChoices: [],
      away: [],
      batches: [
        {
          id: 'b1',
          dishId: 'd-curry',
          cookOn: MONDAY,
          meals: [
            { date: MONDAY, meal: 'lunch' },
            { date: '2026-11-03', meal: 'lunch' },
          ],
        },
      ],
    }
    mocks.loadPlanWeek.mockImplementation(async (_hid: string, monday: string) =>
      ok(planWeek(monday, diets, { ...records, choices: [...records.choices, { date: '2026-11-03', meal: 'lunch', optionId: 'o-ensalada' }] })),
    )
    setup()
    expect(await screen.findByText('Cambió el plan')).toBeInTheDocument()
    expect(screen.getByText('Deshaz la tanda y vuelve a prepararla.')).toBeInTheDocument()
  })
  it('avisa si no se puede deshacer', async () => {
    records = {
      ...EMPTY,
      batches: [
        {
          id: 'b1',
          dishId: 'd-curry',
          cookOn: MONDAY,
          meals: [
            { date: MONDAY, meal: 'lunch' },
            { date: '2026-11-03', meal: 'lunch' },
          ],
        },
      ],
    }
    mocks.deleteBatch.mockResolvedValue(failed('Ya no existe. Vuelve al plan y recarga.'))
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: /^Deshacer tanda de/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya no existe')
  })
})

describe('PlanPage copiar', () => {
  const SOURCE = '2026-11-02'
  const TARGET = '2026-11-09'

  const setupCopy = async () => {
    const started = setup(`/plan?semana=${TARGET}`)
    await screen.findByRole('radio', { name: 'Tostada' })
    await started.user.click(screen.getByRole('button', { name: 'Copiar de otra semana' }))
    return started
  }

  it('copia las elecciones de la semana elegida', async () => {
    mocks.loadPlanWeek.mockImplementation(async (_hid: string, monday: string) =>
      ok(
        planWeek(
          monday,
          diets,
          monday === SOURCE ? { ...EMPTY, choices: [{ date: SOURCE, meal: 'breakfast', optionId: 'o-tostada' }] } : EMPTY,
        ),
      ),
    )
    const { user } = await setupCopy()
    await user.click(screen.getByRole('button', { name: 'Copiar elecciones' }))
    expect(await screen.findByText('Copiada 1 elección.')).toBeInTheDocument()
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: TARGET, meal: 'breakfast', optionId: 'o-tostada' }], [])
  })
  it('cuenta varias elecciones', async () => {
    mocks.loadPlanWeek.mockImplementation(async (_hid: string, monday: string) =>
      ok(
        planWeek(
          monday,
          diets,
          monday === SOURCE
            ? {
                ...EMPTY,
                choices: [
                  { date: SOURCE, meal: 'breakfast', optionId: 'o-tostada' },
                  { date: SOURCE, meal: 'lunch', optionId: 'o-ensalada' },
                ],
              }
            : EMPTY,
        ),
      ),
    )
    const { user } = await setupCopy()
    await user.click(screen.getByRole('button', { name: 'Copiar elecciones' }))
    expect(await screen.findByText('Copiadas 2 elecciones.')).toBeInTheDocument()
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
    mocks.loadPlanWeek.mockImplementation(async (_hid: string, monday: string) =>
      ok(
        planWeek(
          monday,
          diets,
          monday === SOURCE ? { ...EMPTY, choices: [{ date: SOURCE, meal: 'breakfast', optionId: 'o-tostada' }] } : EMPTY,
        ),
      ),
    )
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

const lunchOn = (date: string) => ({ date, meal: 'lunch' as const })
const curryBatch = (...dates: string[]) => ({
  id: 'b1',
  dishId: 'd-curry',
  cookOn: dates[0],
  meals: dates.map(lunchOn),
})
const cardOf = (group: HTMLElement) => group.closest<HTMLElement>('[data-slot=card]')!

describe('PlanPage guardado optimista (A2, A13, A20)', () => {
  it('un guardado que falla solo deshace esa comida y no pisa otros cambios', async () => {
    let finishSave!: (result: ReturnType<typeof failed>) => void
    mocks.savePlan.mockReturnValueOnce(new Promise((resolve) => (finishSave = resolve)))
    const { user } = setup()
    await user.click(await screen.findByRole('radio', { name: 'Yogur' }))
    // Mientras tanto, otra comida (el almuerzo) se marca fuera y se guarda bien.
    await user.click(screen.getAllByRole('checkbox', { name: 'Ana fuera' })[1])
    await waitFor(() => expect(mocks.setAway).toHaveBeenCalledTimes(1))

    finishSave(failed('No se ha podido guardar. Inténtalo de nuevo.'))

    await waitFor(() => expect(screen.getByRole('radio', { name: 'Tostada' })).toBeChecked())
    expect(screen.getAllByRole('checkbox', { name: 'Ana fuera' })[1]).toBeChecked()
  })
  it('si ya se ha cambiado de semana, un fallo no toca la semana nueva', async () => {
    let finishSave!: (result: ReturnType<typeof failed>) => void
    mocks.savePlan.mockReturnValueOnce(new Promise((resolve) => (finishSave = resolve)))
    const { user } = setup()
    await user.click(await screen.findByRole('radio', { name: 'Yogur' }))
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    expect(await screen.findByText('9–15 nov')).toBeInTheDocument()
    await screen.findByRole('radio', { name: 'Yogur' })

    finishSave(failed('No se ha podido guardar. Inténtalo de nuevo.'))

    await waitFor(() => expect(mocks.savePlan).toHaveBeenCalledTimes(1))
    expect(screen.getByText('9–15 nov')).toBeInTheDocument()
    // El lunes 9 toca el yogur por turno (siete días después del inicio).
    expect(screen.getByRole('radio', { name: 'Yogur' })).toBeChecked()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
  it('el error sale en la tarjeta de la comida que falló', async () => {
    mocks.savePlan.mockResolvedValue(failed('No se ha podido guardar. Inténtalo de nuevo.'))
    const { user } = setup()
    await user.click(await screen.findByRole('radio', { name: 'Yogur' }))
    const card = cardOf(screen.getByRole('group', { name: /^Desayuno del/ }))
    expect(await within(card).findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    const lunch = cardOf(screen.getByRole('group', { name: /^Almuerzo del/ }))
    expect(within(lunch).queryByRole('alert')).not.toBeInTheDocument()
  })
  it('mientras guarda no desactiva los controles, mantiene el foco y ignora un segundo toque', async () => {
    let finishSave!: (result: ReturnType<typeof ok>) => void
    mocks.savePlan.mockReturnValueOnce(new Promise((resolve) => (finishSave = resolve)))
    const { user } = setup()
    await user.click(await screen.findByRole('radio', { name: 'Yogur' }))

    const card = cardOf(screen.getByRole('group', { name: /^Desayuno del/ }))
    expect(card).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('radio', { name: 'Yogur' })).toBeEnabled()
    expect(screen.getByRole('radio', { name: 'Tostada' })).toBeEnabled()
    expect(screen.getByRole('radio', { name: 'Yogur' })).toHaveFocus()
    expect(screen.getByRole('group', { name: /^Desayuno del/ })).toBeEnabled()

    await user.click(screen.getByRole('radio', { name: 'Tostada' }))
    expect(mocks.savePlan).toHaveBeenCalledTimes(1)

    finishSave(ok(null))
    await waitFor(() => expect(card).toHaveAttribute('aria-busy', 'false'))
  })
})

describe('PlanPage aviso al sacar una comida de su tanda (A11)', () => {
  it('avisa de que la comida ha salido y de que la tanda se ha deshecho', async () => {
    records = { ...EMPTY, batches: [curryBatch(MONDAY, '2026-11-03')] }
    const { user } = setup()
    const lunch = await screen.findByRole('group', { name: 'Almuerzo del Lunes 2 nov' })
    await user.click(within(lunch).getByRole('radio', { name: 'Ensalada' }))
    expect(
      await screen.findByText(/^El almuerzo del lun 2 ha salido de la tanda de Pollo al curry, que se ha deshecho/),
    ).toBeInTheDocument()
  })
  it('si la tanda sigue con dos comidas, solo avisa de la que sale', async () => {
    records = { ...EMPTY, batches: [curryBatch(MONDAY, '2026-11-03', '2026-11-04')] }
    const { user } = setup()
    const lunch = await screen.findByRole('group', { name: 'Almuerzo del Lunes 2 nov' })
    await user.click(within(lunch).getByRole('radio', { name: 'Ensalada' }))
    const message = await screen.findByText('El almuerzo del lun 2 ha salido de la tanda de Pollo al curry.')
    expect(message.closest('[role=status]')).not.toBeNull()
  })
  it('no avisa si el cambio no saca nada de ninguna tanda', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('radio', { name: 'Yogur' }))
    await waitFor(() => expect(mocks.savePlan).toHaveBeenCalled())
    expect(screen.queryByText(/ha salido de la tanda/)).not.toBeInTheDocument()
  })
  it('no avisa si el guardado falla', async () => {
    records = { ...EMPTY, batches: [curryBatch(MONDAY, '2026-11-03')] }
    mocks.savePlan.mockResolvedValue(failed('No se ha podido guardar. Inténtalo de nuevo.'))
    const { user } = setup()
    const lunch = await screen.findByRole('group', { name: 'Almuerzo del Lunes 2 nov' })
    await user.click(within(lunch).getByRole('radio', { name: 'Ensalada' }))
    await screen.findAllByRole('alert')
    expect(screen.queryByText(/ha salido de la tanda/)).not.toBeInTheDocument()
  })
})

describe('PlanPage error de carga con la semana ya cargada (A3)', () => {
  it('muestra el error y deja reintentar sin perder la semana', async () => {
    records = { ...EMPTY, batches: [curryBatch(MONDAY, '2026-11-03')] }
    let calls = 0
    mocks.loadPlanWeek.mockImplementation(async (_hid: string, monday: string) =>
      ++calls === 2 ? failed('No se han podido cargar. Inténtalo de nuevo.') : ok(planWeek(monday, diets, records)),
    )
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: /^Deshacer tanda de/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar')
    expect(screen.getByRole('radio', { name: 'Tostada' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})

describe('PlanPage «Revisar tanda» como ruta (A4, A12, A22)', () => {
  const review = () => screen.findByRole('button', { name: 'Preparar tanda de Pollo al curry' })

  it('abre ?tanda=, lleva el foco al título y el atrás vuelve al botón de origen', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const { user, router } = setup()
    await user.click(await review())
    expect(router.state.location.search).toBe(`?semana=${MONDAY}&tanda=d-curry`)
    expect(screen.getByRole('heading', { name: 'Tanda de Pollo al curry' })).toHaveFocus()
    expect(scroll).toHaveBeenCalledWith(0, 0)

    await act(() => router.navigate(-1))
    expect(await review()).toHaveFocus()
    expect(router.state.location.search).toBe(`?semana=${MONDAY}`)
    scroll.mockRestore()
  })
  it('el botón «Volver al plan» hace lo mismo que el atrás', async () => {
    const { user, router } = setup()
    await user.click(await review())
    await user.click(screen.getByRole('button', { name: 'Volver al plan' }))
    expect(await review()).toHaveFocus()
    expect(router.state.location.search).toBe(`?semana=${MONDAY}`)
  })
  it('un enlace directo o un refresco conservan la pantalla', async () => {
    setup(`/plan?semana=${MONDAY}&tanda=d-curry`)
    expect(await screen.findByRole('heading', { name: 'Tanda de Pollo al curry' })).toBeInTheDocument()
  })
  it('si la propuesta ya no existe vuelve a la semana', async () => {
    const { router } = setup(`/plan?semana=${MONDAY}&tanda=d-ensalada`)
    expect(await screen.findByRole('heading', { name: 'Lunes 2 nov' })).toBeInTheDocument()
    expect(router.state.location.search).toBe(`?semana=${MONDAY}`)
  })
  it('al guardar la tanda sale de la pantalla y deja la URL del plan', async () => {
    const { user, router } = setup()
    await user.click(await review())
    await user.click(screen.getByRole('button', { name: 'Guardar tanda' }))
    expect(await screen.findByRole('heading', { name: 'Lunes 2 nov' })).toBeInTheDocument()
    expect(router.state.location.search).toBe(`?semana=${MONDAY}`)
  })
  it('si se llegó desde otra pantalla, al guardar la tanda se queda en el plan', async () => {
    const { user, router } = setup('/plan?semana=2026-10-26')
    await act(() => router.navigate(`/plan?semana=${MONDAY}&tanda=d-curry`))
    await user.click(await screen.findByRole('button', { name: 'Guardar tanda' }))
    expect(await screen.findByRole('heading', { name: 'Lunes 2 nov' })).toBeInTheDocument()
    expect(router.state.location.search).toBe(`?semana=${MONDAY}`)
  })
  it('los días de cocinar salen de la primera comida marcada y el elegido se ajusta', async () => {
    const { user } = setup()
    await user.click(await review())
    const cookOn = screen.getByRole('combobox', { name: 'Cocinar el' })
    expect(within(cookOn).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Sábado 31 oct',
      'Domingo 1 nov',
      'Lunes 2 nov',
    ])
    // Se desmarca todo hasta el miércoles: la primera marcada es el jueves.
    for (const day of ['Lun 2', 'Mar 3', 'Mié 4']) {
      for (const box of screen.getAllByRole('checkbox', { name: new RegExp(`^${day} · `) })) await user.click(box)
    }
    expect(within(cookOn).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Martes 3 nov',
      'Miércoles 4 nov',
      'Jueves 5 nov',
    ])
    expect(cookOn).toHaveValue('2026-11-03')

    await user.click(screen.getByRole('button', { name: 'Guardar tanda' }))
    await waitFor(() => expect(mocks.createBatch).toHaveBeenCalled())
    const input = mocks.createBatch.mock.calls[0][1]
    expect(input.cookOn).toBe('2026-11-03')
    expect(input.meals.every((meal: { date: string }) => meal.date >= '2026-11-05')).toBe(true)
  })
  it('explica por qué no se puede guardar y cómo se reparte la nevera', async () => {
    const { user } = setup()
    await user.click(await review())
    expect(screen.getByText('Aguanta 3 días en la nevera; lo demás va al congelador.')).toBeInTheDocument()
    expect(screen.queryByText('Marca al menos 2 comidas.')).not.toBeInTheDocument()
    const boxes = screen.getAllByRole('checkbox')
    for (const box of boxes.slice(0, boxes.length - 1)) await user.click(box)
    expect(screen.getByText('Marca al menos 2 comidas.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar tanda' })).toHaveAccessibleDescription('Marca al menos 2 comidas.')
  })
})

describe('PlanPage cabecera, tira de días y tandas (A14, A18, A19, A24)', () => {
  it('«Esta semana» solo aparece en otra semana y vuelve a ella', async () => {
    const { user, router } = setup('/plan?semana=2026-11-09')
    await user.click(await screen.findByRole('button', { name: 'Esta semana' }))
    await waitFor(() => expect(router.state.location.search).toBe(`?semana=${MONDAY}`))
    await screen.findByText('2–8 nov')
    expect(screen.queryByRole('button', { name: 'Esta semana' })).not.toBeInTheDocument()
  })
  it('marca el día de hoy con aria-current', async () => {
    setup()
    expect(await screen.findByRole('button', { name: 'Lunes 2 nov' })).toHaveAttribute('aria-current', 'date')
    expect(screen.getByRole('button', { name: 'Martes 3 nov' })).not.toHaveAttribute('aria-current')
  })
  it('lista las tandas propuestas en una sola tarjeta con los días en que salen', async () => {
    setup()
    const tandas = await screen.findByRole('region', { name: 'Tandas' })
    expect(within(tandas).getByText('Pollo al curry')).toBeInTheDocument()
    expect(within(tandas).getByText(/Sale 13 veces · lun, mar, mié, jue, vie, sáb, dom/)).toBeInTheDocument()
    expect(within(tandas).getByRole('button', { name: 'Preparar tanda de Pollo al curry' })).toHaveTextContent('Preparar')
  })
  it('explica qué hace «Copiar elecciones»', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Copiar de otra semana' }))
    expect(screen.getByText('Cambia las opciones elegidas de esta semana; lo marcado fuera no se toca.')).toBeInTheDocument()
  })
  it('el error de deshacer sale en la tarjeta de tandas', async () => {
    records = { ...EMPTY, batches: [curryBatch(MONDAY, '2026-11-03')] }
    mocks.deleteBatch.mockResolvedValue(failed('Ya no existe. Vuelve al plan y recarga.'))
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: /^Deshacer tanda de/ }))
    const tandas = screen.getByRole('region', { name: 'Tandas' })
    expect(await within(tandas).findByRole('alert')).toHaveTextContent('Ya no existe')
  })
})

describe('PlanPage semana de la dieta', () => {
  const twoWeeks = (weekShifts: Diet['weekShifts'] = []): Diet => ({ ...weekDiet(), rotationWeeks: 2, weekShifts })

  it('con una dieta de una semana no ofrece cambiarla', async () => {
    setup()
    await screen.findByText('Dieta dA · semana 1 de 1 · desde el 2 nov')
    expect(screen.queryByRole('button', { name: 'Cambiar semana de la dieta' })).not.toBeInTheDocument()
  })

  it('al elegir semana guarda para ese lunes, anuncia el resultado y recarga la semana', async () => {
    diets = [twoWeeks()]
    const { user } = setup()
    await screen.findByText('Dieta dA · semana 1 de 2 · desde el 2 nov')
    await user.click(screen.getByRole('button', { name: 'Cambiar semana de la dieta' }))
    mocks.loadPlanWeek.mockClear()
    await user.selectOptions(screen.getByLabelText('Semana de la dieta'), '2')
    expect(mocks.setDietWeek).toHaveBeenCalledWith('h1', 'dA', MONDAY, 2)
    expect(await screen.findByText('A partir de la semana del 2–8 nov, «Dieta dA» va por la semana 2.')).toBeInTheDocument()
    await waitFor(() => expect(mocks.loadPlanWeek).toHaveBeenCalledTimes(1))
  })

  it('«Volver al orden normal» quita el cambio de este lunes', async () => {
    diets = [twoWeeks([{ fromMonday: MONDAY, week: 2 }])]
    const { user } = setup()
    await screen.findByText('Dieta dA · semana 2 de 2 · desde el 2 nov')
    await user.click(screen.getByRole('button', { name: 'Cambiar semana de la dieta' }))
    await user.click(screen.getByRole('button', { name: 'Volver al orden normal' }))
    expect(mocks.setDietWeek).toHaveBeenCalledWith('h1', 'dA', MONDAY, null)
    expect(await screen.findByText('«Dieta dA» vuelve a su orden normal.')).toBeInTheDocument()
  })

  it('si no se guarda, el error sale en una alerta y no se anuncia nada', async () => {
    diets = [twoWeeks()]
    mocks.setDietWeek.mockResolvedValue(failed('Esa semana no vale para esta dieta. Recarga el plan e inténtalo de nuevo.'))
    const { user } = setup()
    await screen.findByText('Dieta dA · semana 1 de 2 · desde el 2 nov')
    await user.click(screen.getByRole('button', { name: 'Cambiar semana de la dieta' }))
    await user.selectOptions(screen.getByLabelText('Semana de la dieta'), '2')
    expect(await screen.findByRole('alert')).toHaveTextContent('Esa semana no vale')
    expect(screen.queryByText(/A partir de la semana del/)).not.toBeInTheDocument()
  })

  it('mientras recarga la semana nueva sigue ocupado: no se puede enviar dos veces y luego muestra la nueva', async () => {
    diets = [twoWeeks()]
    const { user } = setup()
    await screen.findByText('Dieta dA · semana 1 de 2 · desde el 2 nov')
    await user.click(screen.getByRole('button', { name: 'Cambiar semana de la dieta' }))
    let finish: (value: ReturnType<typeof ok<PlanWeek>>) => void = () => {}
    mocks.loadPlanWeek.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    const select = screen.getByLabelText('Semana de la dieta')
    await user.selectOptions(select, '2')
    await waitFor(() => expect(select).toHaveAttribute('aria-disabled', 'true'))
    await user.selectOptions(select, '1')
    expect(mocks.setDietWeek).toHaveBeenCalledTimes(1)
    diets = [twoWeeks([{ fromMonday: MONDAY, week: 2 }])]
    await act(async () => finish(ok(planWeek(MONDAY, diets, records))))
    await waitFor(() => expect(screen.getByLabelText('Semana de la dieta')).not.toHaveAttribute('aria-disabled'))
    expect(screen.getByLabelText('Semana de la dieta')).toHaveValue('2')
  })

  it('si se pasa de semana mientras se guarda, la semana visible se recarga con la rotación nueva', async () => {
    diets = [twoWeeks()]
    let finish: (value: ReturnType<typeof ok<null>>) => void = () => {}
    mocks.setDietWeek.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    const { user } = setup()
    await screen.findByText('Dieta dA · semana 1 de 2 · desde el 2 nov')
    await user.click(screen.getByRole('button', { name: 'Cambiar semana de la dieta' }))
    await user.selectOptions(screen.getByLabelText('Semana de la dieta'), '2')
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    await screen.findByText('Dieta dA · semana 2 de 2 · desde el 2 nov') // leída antes de guardar
    diets = [twoWeeks([{ fromMonday: MONDAY, week: 2 }])]
    await act(async () => finish(ok(null)))
    expect(await screen.findByText('Dieta dA · semana 1 de 2 · desde el 2 nov')).toBeInTheDocument()
  })

  it('si falla la recarga de una semana que ya no se ve, no sale el error sobre la visible', async () => {
    diets = [twoWeeks()]
    const { user } = setup()
    await screen.findByText('Dieta dA · semana 1 de 2 · desde el 2 nov')
    await user.click(screen.getByRole('button', { name: 'Cambiar semana de la dieta' }))
    let finish: (value: ReturnType<typeof failed>) => void = () => {}
    mocks.loadPlanWeek.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    await user.selectOptions(screen.getByLabelText('Semana de la dieta'), '2')
    await screen.findByText(/A partir de la semana del/)
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    await screen.findByText('Dieta dA · semana 2 de 2 · desde el 2 nov')
    await act(async () => finish(failed('No se han podido cargar. Inténtalo de nuevo.')))
    expect(screen.queryByText(/No se han podido cargar/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cambiar semana de la dieta' }))
    expect(screen.getByLabelText('Semana de la dieta')).not.toHaveAttribute('aria-disabled')
  })

  it('al cambiar de semana se borran el error del cambio anterior', async () => {
    diets = [twoWeeks()]
    mocks.setDietWeek.mockResolvedValue(failed('Esa semana no vale para esta dieta. Recarga el plan e inténtalo de nuevo.'))
    const { user } = setup()
    await screen.findByText('Dieta dA · semana 1 de 2 · desde el 2 nov')
    await user.click(screen.getByRole('button', { name: 'Cambiar semana de la dieta' }))
    await user.selectOptions(screen.getByLabelText('Semana de la dieta'), '2')
    expect(await screen.findByRole('alert')).toHaveTextContent('Esa semana no vale')
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    await screen.findByText('Dieta dA · semana 2 de 2 · desde el 2 nov')
    // El selector vuelve cerrado (los pliegues no se recuerdan) y, al abrirlo, sin el error de la semana anterior.
    await user.click(screen.getByRole('button', { name: 'Cambiar semana de la dieta' }))
    expect(screen.getByRole('alert')).toBeEmptyDOMElement()
  })

  it('al cambiar de semana se borra el mensaje del cambio anterior', async () => {
    diets = [twoWeeks()]
    const { user } = setup()
    await screen.findByText('Dieta dA · semana 1 de 2 · desde el 2 nov')
    await user.click(screen.getByRole('button', { name: 'Cambiar semana de la dieta' }))
    await user.selectOptions(screen.getByLabelText('Semana de la dieta'), '2')
    expect(await screen.findByText(/A partir de la semana del 2–8 nov/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    await screen.findByText('Dieta dA · semana 2 de 2 · desde el 2 nov')
    const toggle = screen.getByRole('button', { name: 'Cambiar semana de la dieta' })
    await user.click(toggle)
    expect(within(toggle.closest('section')!).getByRole('status')).toBeEmptyDOMElement()
  })

  it('en una semana pasada no se ofrece cambiar la semana de la dieta', async () => {
    diets = [twoWeeks()]
    const { user } = setup()
    await screen.findByText('Dieta dA · semana 1 de 2 · desde el 2 nov')
    await user.click(screen.getByRole('button', { name: 'Semana anterior' }))
    await waitFor(() => expect(mocks.loadPlanWeek).toHaveBeenLastCalledWith('h1', '2026-10-26'))
    await screen.findByText('26 oct – 1 nov')
    expect(screen.queryByRole('button', { name: 'Cambiar semana de la dieta' })).not.toBeInTheDocument()
  })

  it('avisa antes de guardar si la semana tiene elecciones guardadas', async () => {
    diets = [twoWeeks()]
    records = { ...EMPTY, choices: [{ date: '2026-11-03', meal: 'lunch', optionId: 'o-ensalada' }] }
    const { user } = setup()
    await screen.findByText('Dieta dA · semana 1 de 2 · desde el 2 nov')
    await user.click(screen.getByRole('button', { name: 'Cambiar semana de la dieta' }))
    expect(screen.getByText(/Las elecciones y tandas de esta semana son de la semana 1/)).toHaveTextContent('dejarán de verse')
  })

  it('sin elecciones ni tandas no avisa', async () => {
    diets = [twoWeeks()]
    const { user } = setup()
    await screen.findByText('Dieta dA · semana 1 de 2 · desde el 2 nov')
    await user.click(screen.getByRole('button', { name: 'Cambiar semana de la dieta' }))
    expect(screen.queryByText(/dejarán de verse/)).not.toBeInTheDocument()
  })
})

describe('PlanPage «fuera» por regla', () => {
  const entry = { date: MONDAY, meal: 'breakfast' as const, userId: 'u2' }
  const group = () => screen.getByRole('group', { name: 'Quién está fuera: desayuno del lunes 2 nov' })

  it('dice que el «fuera» viene de la regla y que desmarcar cambia solo ese día', async () => {
    records = { ...EMPTY, away: [entry], ruleAway: [entry] }
    setup()

    expect(await screen.findByText(/Ana: fuera por su regla semanal/)).toBeInTheDocument()
    expect(within(group()).getByRole('checkbox', { name: 'Ana fuera' })).toBeChecked()
  })

  it('con la regla anulada ese día, dice que la regla sigue', async () => {
    records = { ...EMPTY, ruleAway: [entry] }
    setup()

    expect(await screen.findByText(/Ana: este día come en casa; su regla semanal sigue/)).toBeInTheDocument()
  })

  it('sin regla no dice nada', async () => {
    records = { ...EMPTY, away: [entry] }
    setup()
    await screen.findByText('Dieta dA · semana 1 de 1 · desde el 2 nov')

    expect(screen.queryByText(/regla semanal/)).not.toBeInTheDocument()
  })
})

describe('PlanPage «Para toda la semana»', () => {
  const button = () => screen.queryByRole('button', { name: 'Para toda la semana: «Yogur»' })
  const chosenToday: PlanRecords = { ...EMPTY, choices: [{ date: MONDAY, meal: 'breakfast', optionId: 'o-yogur' }] }

  it('es la acción principal, a todo el ancho; «Distinta para cada uno» y «Añadir opción» comparten fila debajo', async () => {
    records = chosenToday
    setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    const main = button()!
    expect(main).toHaveAttribute('data-variant', 'secondary')
    expect(main).toHaveClass('w-full', 'h-11')

    const card = within(main.parentElement as HTMLElement)
    const add = card.getByRole('button', { name: /^Añadir opción: desayuno/ })
    const split = card.getByRole('button', { name: 'Distinta para cada uno' })
    expect(split.parentElement).toBe(add.parentElement)
    expect(main.compareDocumentPosition(split) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    for (const secondary of [split, add]) expect(secondary).toHaveClass('h-11', 'text-primary')
  })

  it('pone la opción en los demás días y lo dice en la tarjeta pulsada', async () => {
    records = chosenToday
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    await user.click(button()!)
    // Martes, jueves y sábado ya toca el yogur por turno: solo se guardan los demás días.
    const changes = [4, 6, 8].map((day) => ({ date: `2026-11-0${day}`, meal: 'breakfast', optionId: 'o-yogur' }))
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', changes, [])
    expect(await screen.findByText('«Yogur» en los 7 desayunos de la semana.')).toBeInTheDocument()
    await waitFor(() => expect(mocks.loadPlanWeek).toHaveBeenCalledTimes(2))
    const notice = screen.getByText('«Yogur» en los 7 desayunos de la semana.')
    expect(notice).toHaveAttribute('role', 'status')
    expect(button()!.parentElement).toContainElement(notice)
  })

  it('con la semana empezada cambia solo de hoy en adelante y lo dice', async () => {
    vi.setSystemTime(new Date(2026, 10, 5, 12))
    records = { ...EMPTY, choices: [{ date: '2026-11-05', meal: 'breakfast', optionId: 'o-yogur' }] }
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    await user.click(button()!)

    const changes = [6, 8].map((day) => ({ date: `2026-11-0${day}`, meal: 'breakfast', optionId: 'o-yogur' }))
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', changes, [])
    expect(await screen.findByText('«Yogur» en los 4 desayunos de hoy en adelante.')).toBeInTheDocument()
  })

  it('con la semana empezada y nada que cambiar lo dice sin guardar', async () => {
    vi.setSystemTime(new Date(2026, 10, 5, 12))
    records = {
      ...EMPTY,
      choices: ['2026-11-05', '2026-11-07'].map((date) => ({ date, meal: 'breakfast' as const, optionId: 'o-tostada' })),
    }
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Para toda la semana: «Tostada»' }))

    expect(screen.getByText('«Tostada» ya está en los 4 desayunos de hoy en adelante.')).toBeInTheDocument()
    expect(mocks.savePlan).not.toHaveBeenCalled()
  })

  it('en una semana pasada no sale el botón', async () => {
    vi.setSystemTime(new Date(2026, 10, 12, 12))
    setup()
    await screen.findByRole('radio', { name: 'Tostada' })

    expect(screen.queryByRole('button', { name: /Para toda la semana/ })).not.toBeInTheDocument()
  })

  it('si ya está toda la semana lo dice sin guardar', async () => {
    records = {
      ...EMPTY,
      choices: ['2026-11-03', '2026-11-05', '2026-11-07'].map((date) => ({
        date,
        meal: 'breakfast' as const,
        optionId: 'o-tostada',
      })),
    }
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Para toda la semana: «Tostada»' }))
    expect(screen.getByText('«Tostada» ya está toda la semana.')).toBeInTheDocument()
    expect(mocks.savePlan).not.toHaveBeenCalled()
  })

  it('al guardar, los demás días la enseñan sin esperar a la recarga', async () => {
    records = chosenToday
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    mocks.loadPlanWeek.mockImplementation(() => new Promise(() => {}))
    await user.click(button()!)
    await screen.findByText(/desayunos de la semana/)
    await user.click(screen.getByRole('button', { name: /^Miércoles 4 nov/ }))
    expect(screen.getByRole('radio', { name: 'Yogur' })).toBeChecked()
  })

  it('si solo se ofrece algunos días, dice en cuántos está', async () => {
    const options = () => [option('o-tostada', 'Tostada'), option('o-yogur', 'Yogur')]
    diets = [
      diet('d', MONDAY, [
        slot('s-mon', 'breakfast', 1, 1, options()),
        slot('s-tue', 'breakfast', 1, 2, options()),
        slot('s-rest', 'breakfast', null, null, [option('o-avena', 'Avena')]),
      ]),
    ]
    records = { ...EMPTY, choices: [{ date: '2026-11-03', meal: 'breakfast', optionId: 'o-tostada' }] }
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Para toda la semana: «Tostada»' }))
    expect(screen.getByText('«Tostada» ya está en los 2 desayunos de la semana que la ofrecen.')).toBeInTheDocument()
  })

  it('si falla lo dice en la comida', async () => {
    records = chosenToday
    mocks.savePlan.mockResolvedValue(failed('No se ha podido guardar. Inténtalo de nuevo.'))
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    await user.click(button()!)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    expect(screen.queryByText(/desayunos de la semana/)).not.toBeInTheDocument()
  })

  it('avisa de las comidas que salen de su tanda', async () => {
    records = { ...EMPTY, batches: [{ id: 'b1', dishId: 'd-curry', cookOn: MONDAY, meals: [{ date: MONDAY, meal: 'lunch' }, { date: '2026-11-03', meal: 'lunch' }] }] }
    records.choices = [{ date: '2026-11-04', meal: 'lunch', optionId: 'o-ensalada' }]
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    await user.click(screen.getByRole('button', { name: /^Miércoles 4 nov/ }))
    await user.click(screen.getByRole('button', { name: 'Para toda la semana: «Ensalada»' }))
    expect(await screen.findByText(/2 comidas han salido de sus tandas/)).toBeInTheDocument()
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', expect.any(Array), records.batches[0].meals)
  })

  it('sin al menos dos días que la ofrezcan no sale el botón', async () => {
    diets = [
      diet('d', MONDAY, [
        slot('s-mon', 'breakfast', 1, 1, [option('o-tostada', 'Tostada'), option('o-yogur', 'Yogur')]),
        slot('s-rest', 'breakfast', null, null, [option('o-avena', 'Avena')]),
      ]),
    ]
    setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    expect(screen.queryByRole('button', { name: /Para toda la semana/ })).not.toBeInTheDocument()
  })
})

describe('PlanPage opciones propias', () => {
  const addButton = () => screen.findByRole('button', { name: 'Añadir opción: desayuno del lunes 2 nov' })
  const own = { ...option('o-propia', 'Mi tostada'), own: true }
  // La semana que se carga tras guardar: el desayuno ya trae la opción nueva, elegida.
  const withOwn = () => {
    const base = weekDiet()
    const [breakfast, ...rest] = base.slots
    const options = [...breakfast.options, own]
    diets = [{ ...base, slots: [{ ...breakfast, options, allOptions: options }, ...rest] }]
    records = { ...EMPTY, choices: [{ date: MONDAY, meal: 'breakfast', optionId: 'o-propia' }] }
  }

  async function fill(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await addButton())
    await user.type(await screen.findByRole('textbox', { name: 'Nombre' }), 'Mi tostada')
    await user.click(screen.getByRole('button', { name: /^Plato o alimento 1 / }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Jamón' }))
  }
  const submit = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole('button', { name: 'Añadir opción' }))

  it('crea la opción, la deja elegida ese día y vuelve a la tarjeta', async () => {
    mocks.addOwnOption.mockImplementation(async () => {
      withOwn()
      return ok('o-propia')
    })
    const { user, router } = setup()
    await fill(user)

    await submit(user)

    expect(mocks.addOwnOption).toHaveBeenCalledWith('h1', 's-bk', {
      name: 'Mi tostada',
      allDays: true,
      items: [{ foodId: 'f-jamon', amount: null, unitId: null }],
    })
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: MONDAY, meal: 'breakfast', optionId: 'o-propia' }], [])
    expect(await screen.findByText('Opción «Mi tostada» añadida y elegida para el lunes 2 nov.')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Mi tostada/ })).toBeChecked()
    expect(screen.getByText('Propia')).toBeInTheDocument()
    await waitFor(async () => expect(await addButton()).toHaveFocus())
    expect(router.state.location.search).toBe(`?semana=${MONDAY}`)
  })

  it('saca la comida de su tanda si la opción nueva no lleva ese plato', async () => {
    records = {
      ...EMPTY,
      batches: [{ id: 'b1', dishId: 'd-curry', cookOn: MONDAY, meals: [
        { date: MONDAY, meal: 'lunch' },
        { date: '2026-11-03', meal: 'lunch' },
      ] }],
    }
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Añadir opción: almuerzo del lunes 2 nov' }))
    await user.type(await screen.findByRole('textbox', { name: 'Nombre' }), 'Otra')
    await user.click(screen.getByRole('button', { name: /^Plato o alimento 1 / }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Jamón' }))

    await submit(user)

    expect(mocks.savePlan).toHaveBeenCalledWith(
      'h1',
      [{ date: MONDAY, meal: 'lunch', optionId: 'o-propia' }],
      [{ date: MONDAY, meal: 'lunch' }],
    )
    expect(await screen.findByText(/ha salido de la tanda de Pollo al curry, que se ha deshecho/)).toBeInTheDocument()
  })

  it('si no se puede elegir ese día, dice que se ha añadido', async () => {
    mocks.savePlan.mockResolvedValue(failed('No se ha podido guardar.'))
    const { user } = setup()
    await fill(user)

    await submit(user)

    expect(await screen.findByText(/se ha añadido, pero no se ha podido elegir/)).toBeInTheDocument()
  })

  it('si no se puede crear, se queda en el formulario con el error', async () => {
    mocks.addOwnOption.mockResolvedValue(failed('Esa opción no encaja con la dieta.'))
    const { user } = setup()
    await fill(user)

    await submit(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('Esa opción no encaja')
    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Mi tostada')
    expect(mocks.savePlan).not.toHaveBeenCalled()
  })

  // Se vuelve atrás con el guardado en marcha y el fallo llega después.
  async function leaveWhileSaving() {
    let finish: (value: ReturnType<typeof failed>) => void = () => {}
    mocks.addOwnOption.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
    const { user } = setup()
    await fill(user)
    await submit(user)
    await user.click(screen.getByRole('button', { name: 'Volver al plan' }))
    await addButton()
    return { user, fail: () => act(async () => finish(failed('Esa opción no encaja con la dieta.'))) }
  }

  it('si falla después de volver atrás, lo dice en la tarjeta', async () => {
    const { fail } = await leaveWhileSaving()

    await fail()

    expect(screen.getByText('No se ha añadido «Mi tostada». Esa opción no encaja con la dieta.')).toBeInTheDocument()
  })

  it('el formulario de otra comida no hereda el guardado en marcha ni su error', async () => {
    const { user, fail } = await leaveWhileSaving()
    await user.click(screen.getByRole('button', { name: 'Añadir opción: almuerzo del lunes 2 nov' }))
    await screen.findByRole('textbox', { name: 'Nombre' })
    expect(screen.getByRole('button', { name: 'Añadir opción' })).not.toHaveAttribute('aria-disabled')

    await fail()

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Nueva opción' })).toBeInTheDocument()
  })

  it('al entrar directo en la sub-vista, vuelve al día de esa comida', async () => {
    const { user } = setup(`/plan?semana=${MONDAY}&opcion=2026-11-04.lunch`)
    await screen.findByRole('textbox', { name: 'Nombre' })

    await user.click(screen.getByRole('button', { name: 'Volver al plan' }))

    expect(
      await screen.findByRole('button', { name: 'Añadir opción: almuerzo del miércoles 4 nov' }),
    ).toBeInTheDocument()
  })

  it('volver sin guardar regresa al botón de la comida', async () => {
    const { user } = setup()
    await user.click(await addButton())

    await user.click(screen.getByRole('button', { name: 'Volver al plan' }))

    await waitFor(async () => expect(await addButton()).toHaveFocus())
  })

  it('una comida que no existe en la semana vuelve al plan', async () => {
    const { router } = setup(`/plan?semana=${MONDAY}&opcion=2027-01-01.lunch`)

    await addButton()

    expect(router.state.location.search).toBe(`?semana=${MONDAY}`)
  })

  it('una comida libre no ofrece añadir', async () => {
    const { user } = setup()
    await addButton()

    await user.click(screen.getByRole('button', { name: /^sáb/i }))

    expect(screen.queryByRole('button', { name: /Añadir opción: cena/ })).not.toBeInTheDocument()
  })
})

describe('PlanPage turno de desayunos (fase 33)', () => {
  it('sin elección explica el turno', async () => {
    setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    expect(screen.getByText('Por turno: hoy toca esta. Si eliges otra, cambia solo este día.')).toBeInTheDocument()
  })
  it('elegida a mano ofrece «Volver al turno» y guarda null', async () => {
    records = { ...EMPTY, choices: [{ date: MONDAY, meal: 'breakfast', optionId: 'o-yogur' }] }
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    expect(screen.getByText('Elegida para este día.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Volver al turno: «Tostada»' }))
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: MONDAY, meal: 'breakfast', optionId: null }], [])
  })
  it('el almuerzo no lleva turno', async () => {
    setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    expect(screen.getAllByText(/Por turno/)).toHaveLength(1)
  })
})

describe('PlanPage semana de un vistazo', () => {
  it('pone el resumen y el bloque «Semana» arriba, antes de las comidas del día', async () => {
    setup()
    const summary = await screen.findByRole('button', { name: /^Ver lunes 2 nov/ })
    const block = screen.getByRole('heading', { name: 'Semana' })
    const day = screen.getByRole('heading', { name: 'Lunes 2 nov' })
    const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(follows(summary, block)).toBe(true)
    expect(follows(block, day)).toBe(true)
    for (const name of ['Fuera varios días', 'Copiar de otra semana']) {
      expect(follows(block, screen.getByRole('button', { name }))).toBe(true)
      expect(follows(screen.getByRole('button', { name }), day)).toBe(true)
    }
  })

  it('tocar un día del resumen lo abre en el editor y lleva el foco a su título', async () => {
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: /^Ver miércoles 4 nov/ }))
    const heading = screen.getByRole('heading', { name: 'Miércoles 4 nov' })
    expect(heading).toHaveFocus()
    expect(screen.getByRole('button', { name: /^Miércoles 4 nov/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('«Esta semana» vuelve a hoy', async () => {
    const { user } = setup(`/plan?semana=2026-11-09`)
    await user.click(await screen.findByRole('button', { name: 'Esta semana' }))
    expect(await screen.findByRole('heading', { name: 'Lunes 2 nov' })).toBeInTheDocument()
  })
})

describe('PlanPage «Semana lista»', () => {
  it('sin pendientes lo dice', async () => {
    setup()
    expect(await screen.findByText('Semana lista')).toBeInTheDocument()
  })

  // Dieta con datos de verdad (alimentos y platos del catálogo de los tests del motor).
  const realDiet = () =>
    makeDiet('dR', '2026-10-26', [
      realSlot('lunch', [realOption('Lentejas', [dishItem(LENTEJAS_CON_POLLO)])]),
      realSlot('snack', [realOption('Yogur', [foodItem(FOODS.yogur, 250)]), realOption('Zanahoria', [foodItem(FOODS.zanahoria, 20)])]),
    ])

  it('con una comida muy baja la lista y lleva al día', async () => {
    diets = [realDiet()]
    records = { ...EMPTY, choices: [{ date: MONDAY, meal: 'snack', optionId: 'o-Zanahoria' }] }
    mocks.fetchDayData.mockResolvedValue(ok(dayData()))
    const { user } = setup()
    const item = await screen.findByRole('button', { name: /^merienda del lunes 2 nov muy baja en proteína/ })
    await user.click(item)
    expect(screen.getByRole('heading', { name: 'Lunes 2 nov' })).toHaveFocus()
  })

  it('cada opción enseña la proteína y kcal de quien mira, el stock y avisa de la muy baja sin bloquearla', async () => {
    diets = [realDiet()]
    mocks.fetchDayData.mockResolvedValue(ok(dayData()))
    const { user } = setup()
    const snack = await screen.findByRole('group', { name: 'Merienda del Lunes 2 nov' })
    const yogur = within(snack).getByText('Yogur').closest('label')!
    const carrot = within(snack).getByText('Zanahoria').closest('label')!
    await waitFor(() => expect(yogur).toHaveTextContent(/\d+ g proteína · \d+ kcal/))
    expect(yogur).toHaveTextContent(/falta Yogur natural/)
    expect(yogur).not.toHaveTextContent('muy baja')
    expect(carrot).toHaveTextContent('muy baja en proteína')
    // La muy baja (la del turno de hoy) se puede dejar y la otra elegir, igual que sin avisos.
    expect(within(carrot).getByRole('radio')).toBeChecked()
    await user.click(within(yogur).getByRole('radio'))
    await waitFor(() => expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: MONDAY, meal: 'snack', optionId: 'o-Yogur' }], []))
  })
})
