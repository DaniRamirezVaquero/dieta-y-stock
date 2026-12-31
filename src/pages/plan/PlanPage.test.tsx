import { act, render, screen, waitFor, within, cleanup } from '@testing-library/react'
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
  addAwayEntries: vi.fn(),
  removeAwayEntries: vi.fn(),
  fetchAwayRules: vi.fn(),
  createBatch: vi.fn(),
  deleteBatch: vi.fn(),
  setDietWeek: vi.fn(),
  createOwnOption: vi.fn(),
  fetchOwnOptions: vi.fn(),
  setDietChoices: vi.fn(),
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
  addAwayEntries: mocks.addAwayEntries,
  removeAwayEntries: mocks.removeAwayEntries,
  fetchAwayRules: mocks.fetchAwayRules,
  createBatch: mocks.createBatch,
  deleteBatch: mocks.deleteBatch,
}))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  setDietWeek: mocks.setDietWeek,
  setDietChoices: mocks.setDietChoices,
}))
vi.mock('@/lib/ownOption', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ownOption')>()),
  createOwnOption: mocks.createOwnOption,
  fetchOwnOptions: mocks.fetchOwnOptions,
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
  const router = createMemoryRouter([{ path: '/', element: <p>Hoy</p> }, { path: '/plan', element: <PlanPage /> }, { path: '/mas/dietas/importar', element: <p>Importar</p> }, { path: '/mas/opciones-propias/:id', element: <p>Editar</p> }], {
    initialEntries: [url],
  })
  render(<RouterProvider router={router} />)
  return { user: userEvent.setup(), router }
}

type User = ReturnType<typeof userEvent.setup>
const cardFor = (meal: string) => screen.getByRole('heading', { name: meal }).closest<HTMLElement>('[data-slot=card]')!
// El chip de «fuera» de una comida (solo con alguien fuera) y el «⋯» de su tarjeta.
const awayChip = (meal: string) => within(cardFor(meal)).getByRole('button', { name: /(en casa|fuera)$/ })
// Marcar fuera: «⋯» › «<nombre> fuera».
const markAway = async (user: User, meal: string, name: string) => {
  await user.click(within(cardFor(meal)).getByRole('button', { name: /^Más acciones: / }))
  await user.click(screen.getByRole('menuitem', { name: `${name} fuera` }))
}
const menuButton = (name: RegExp | string) => screen.findByRole('button', { name })
async function pickFromMenu(user: User, name: RegExp | string, item: RegExp | string) {
  await user.click(await menuButton(name))
  await user.click(await screen.findByRole('menuitem', { name: item }))
}

// «Hoy» es un lunes fijo: la página abre el día de hoy y marca «hoy» en la tira.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 2, 12))
  Object.values(mocks).forEach((mock) => mock.mockReset())
  records = EMPTY
  diets = [weekDiet()]
  localStorage.clear()
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: 'u1' } },
    membership: { householdId: 'h1', role: 'admin' },
  })
  mocks.loadPlanWeek.mockImplementation(async (_hid: string, monday: string) => ok(planWeek(monday, diets, records)))
  mocks.savePlan.mockResolvedValue(ok(null))
  mocks.setAway.mockResolvedValue(ok(null))
  mocks.addAwayEntries.mockResolvedValue(ok(null))
  mocks.removeAwayEntries.mockResolvedValue(ok(null))
  mocks.fetchAwayRules.mockResolvedValue(ok([]))
  mocks.createBatch.mockResolvedValue(ok('b1'))
  mocks.deleteBatch.mockResolvedValue(ok(null))
  mocks.setDietWeek.mockResolvedValue(ok(null))
  mocks.createOwnOption.mockResolvedValue(ok({ id: 'ow1', optionId: 'o-propia' }))
  mocks.fetchOwnOptions.mockResolvedValue(ok([]))
  mocks.setDietChoices.mockResolvedValue(ok(null))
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
  it('con ?dia= abre ese día y con ?comida= baja hasta esa comida', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    setup(`/plan?semana=${MONDAY}&dia=2026-11-05&comida=lunch`)
    expect(await screen.findByRole('heading', { level: 2, name: /Jueves 5/ })).toBeInTheDocument()
    await waitFor(() => expect(scroll).toHaveBeenCalled())
  })

  it('muestra la semana, la dieta y las comidas del día', async () => {
    setup()
    expect(await screen.findByRole('radio', { name: 'Tostada' })).toBeInTheDocument()
    expect(screen.getByText('2–8 nov')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Lunes 2 nov' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Tostada' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Yogur' })).not.toBeChecked()
    expect(screen.getByText('hoy')).toBeInTheDocument()
    // Sin nadie fuera no hay chip ni interruptores: se abren desde el «⋯».
    expect(screen.queryByRole('button', { name: /(en casa|fuera)$/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Daniel fuera' })).not.toBeInTheDocument()
  })
  it('«Para la nevera» lleva a la hoja de la semana que se está viendo', async () => {
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    expect(screen.getByRole('link', { name: 'Nevera' })).toHaveAttribute('href', `/plan/imprimir?semana=${MONDAY}`)
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    expect(screen.getByRole('link', { name: 'Nevera' })).toHaveAttribute('href', '/plan/imprimir?semana=2026-11-09')
  })
  it('sin dieta ofrece importarla', async () => {
    diets = []
    setup()
    expect(await screen.findByText('No hay dieta para esta semana')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Importar dieta' })).toHaveAttribute('href', '/mas/dietas/importar')
    expect(screen.queryByRole('link', { name: 'Nevera' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ver la última dieta' })).not.toBeInTheDocument()
  })
  it('con dieta para rato no enseña «Importar dieta» y la línea lleva a la dieta actual', async () => {
    diets = [{ ...weekDiet('2026-11-02'), rotationWeeks: 2 }]
    setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    expect(screen.queryByRole('link', { name: 'Importar dieta' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Dieta actual.*semana 1, hasta el 15 de noviembre/ })).toHaveAttribute(
      'href',
      `/mas/dietas/${diets[0].id}`,
    )
  })
  it('en otra semana la línea dice su número y no el fin de la de hoy', async () => {
    diets = [{ ...weekDiet('2026-11-02'), rotationWeeks: 2 }]
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    expect(await screen.findByRole('link', { name: /Dieta actual.*semana 2, hasta el 15 de noviembre/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    expect(await screen.findByRole('link', { name: /Dieta actual.*semana 1$/ })).toBeInTheDocument()
  })
  it('con 3 días o menos ofrece importar la nueva', async () => {
    vi.setSystemTime(new Date(2026, 10, 5, 12))
    diets = [weekDiet('2026-11-02')]
    setup()
    expect(await screen.findByText('La dieta acaba el domingo 8 de noviembre')).toBeInTheDocument()
    expect(screen.getByText(/Quedan 3 días/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Importar dieta' })).toHaveAttribute('href', '/mas/dietas/importar')
  })
  it('el aviso cerrado no vuelve, queda «repitiéndose» y sale otra vez con una dieta nueva', async () => {
    vi.setSystemTime(new Date(2026, 10, 10, 12))
    const old = weekDiet('2026-11-02')
    diets = [old]
    const url = '/plan?semana=2026-11-09'
    const { user } = setup(url)
    await user.click(await screen.findByRole('button', { name: 'Cerrar aviso' }))
    expect(screen.queryByText(/La dieta acabó/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Dieta actual.*semana 1 · repitiéndose/ })).toBeInTheDocument()

    cleanup()
    setup(url)
    expect(await screen.findByRole('link', { name: /repitiéndose/ })).toBeInTheDocument()
    expect(screen.queryByText(/La dieta acabó/)).not.toBeInTheDocument()

    cleanup()
    diets = [{ ...old, id: 'otra-dieta' }]
    setup(url)
    expect(await screen.findByText(/La dieta acabó/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /repitiéndose/ })).not.toBeInTheDocument()
  })
  it('cerrar el aviso es de cada persona', async () => {
    vi.setSystemTime(new Date(2026, 10, 10, 12))
    localStorage.setItem('taper.dietNotice.u2', diets[0].id)
    setup('/plan?semana=2026-11-09')
    expect(await screen.findByText(/La dieta acabó/)).toBeInTheDocument()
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

describe('PlanPage cabecera', () => {
  const tools = () => screen.getByRole('button', { name: 'Más acciones del plan' })

  it('no lleva subtítulo de dieta, ni el bloque «Semana» ni el resumen de la semana', async () => {
    setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    expect(screen.queryByText(/semana \d de \d/)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Semana' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Ver lunes/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Semana lista')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fuera varios días' })).not.toBeInTheDocument()
  })

  it('el «⋯» de Plan enlaza a cada herramienta de esa semana', async () => {
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    await user.click(tools())
    const items = screen.getAllByRole('menuitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Buscar en el plan',
      'Fuera varios días',
      'Fuera cada semana',
      'Copiar de otra semana',
      'Elegir opciones',
      'Opciones propias',
      'Importar dieta',
    ])
    expect(items.map((item) => item.getAttribute('href'))).toEqual([
      `/plan?semana=${MONDAY}&buscar=`,
      `/plan/semana?semana=${MONDAY}&abrir=fuera`,
      `/plan/semana?semana=${MONDAY}&abrir=reglas`,
      `/plan/semana?semana=${MONDAY}&abrir=copiar`,
      `/mas/dietas/${diets[0].id}/opciones`,
      '/mas/opciones-propias',
      '/mas/dietas/importar',
    ])
  })

  it('«Semana de la dieta» solo sale con una dieta de rotación elegible', async () => {
    diets = [{ ...weekDiet(), rotationWeeks: 2 }]
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    await user.click(tools())
    expect(screen.getByRole('menuitem', { name: 'Semana de la dieta' })).toHaveAttribute('href', `/plan/semana?semana=${MONDAY}&abrir=rotacion`)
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
  it('la fila de semana enseña el rango entre las dos flechas', async () => {
    setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    expect(screen.getByText('2–8 nov')).toHaveClass('tabular-nums')
    expect(screen.queryByRole('button', { name: 'Volver a esta semana' })).not.toBeInTheDocument()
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
  it('marca fuera en dos toques y «come en casa» desde el chip, con «Deshacer»', async () => {
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    await markAway(user, 'Desayuno', 'Daniel')
    expect(mocks.setAway).toHaveBeenCalledWith('h1', { date: MONDAY, meal: 'breakfast', userId: 'u1' }, true)
    await waitFor(() => expect(awayChip('Desayuno')).toHaveTextContent('Daniel fuera'))
    await user.click(awayChip('Desayuno'))
    expect(screen.getByRole('menuitem', { name: /^Daniel come en casa/ })).toHaveTextContent('Solo este desayuno')
    expect(screen.getByRole('menuitem', { name: 'Ana también fuera' })).toBeInTheDocument()
    await user.click(screen.getByRole('menuitem', { name: /^Daniel come en casa/ }))
    expect(mocks.setAway).toHaveBeenLastCalledWith('h1', { date: MONDAY, meal: 'breakfast', userId: 'u1' }, false)
    expect(await screen.findByText('Daniel desayuna en casa el lunes 2.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /(en casa|fuera)$/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(mocks.setAway).toHaveBeenLastCalledWith('h1', { date: MONDAY, meal: 'breakfast', userId: 'u1' }, true)
    expect(mocks.addAwayEntries).toHaveBeenCalledWith('h1', [{ date: MONDAY, meal: 'breakfast', userId: 'u1' }])
    await waitFor(() => expect(awayChip('Desayuno')).toHaveTextContent('Daniel fuera'))
  })
  it('el chip resume quién está fuera: uno, los dos', async () => {
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    await markAway(user, 'Desayuno', 'Ana')
    await waitFor(() => expect(awayChip('Desayuno')).toHaveTextContent('Ana fuera'))
    await user.click(awayChip('Desayuno'))
    await user.click(screen.getByRole('menuitem', { name: 'Daniel también fuera' }))
    await waitFor(() => expect(awayChip('Desayuno')).toHaveTextContent('Los dos fuera'))
    expect(within(cardFor('Desayuno')).getByText('No se planifica ni se compra.')).toBeInTheDocument()
  })
  it('si falla marcar fuera, lo deshace', async () => {
    mocks.setAway.mockResolvedValue(failed('Esa persona ya no está en la casa.'))
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    await markAway(user, 'Desayuno', 'Ana')
    expect(await screen.findByRole('alert')).toHaveTextContent('ya no está')
    expect(screen.queryByRole('button', { name: /(en casa|fuera)$/ })).not.toBeInTheDocument()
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
  const splitButton = (card: HTMLElement) => within(card).queryByRole('button', { name: 'Elegir una para cada uno' })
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
    expect(screen.queryByRole('button', { name: 'Elegir una para cada uno' })).not.toBeInTheDocument()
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
    await markAway(user, 'Almuerzo', 'Ana')
    await waitFor(() => expect(mocks.setAway).toHaveBeenCalledTimes(1))

    finishSave(failed('No se ha podido guardar. Inténtalo de nuevo.'))

    await waitFor(() => expect(screen.getByRole('radio', { name: 'Tostada' })).toBeChecked())
    expect(awayChip('Almuerzo')).toHaveTextContent('Ana fuera')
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
      // Hoy es lunes 2: el sábado y el domingo ya pasaron.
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
  it('«Volver a esta semana» solo aparece en otra semana y vuelve a ella', async () => {
    const { user, router } = setup('/plan?semana=2026-11-09')
    await user.click(await screen.findByRole('button', { name: 'Volver a esta semana' }))
    await waitFor(() => expect(router.state.location.search).toBe(`?semana=${MONDAY}`))
    await screen.findByText('2–8 nov')
    expect(screen.queryByRole('button', { name: 'Volver a esta semana' })).not.toBeInTheDocument()
  })
  it('marca el día de hoy con aria-current', async () => {
    setup()
    expect(await screen.findByRole('button', { name: 'Lunes 2 nov' })).toHaveAttribute('aria-current', 'date')
    expect(screen.getByRole('button', { name: 'Martes 3 nov' })).not.toHaveAttribute('aria-current')
  })
  it('lista las tandas propuestas en una sola tarjeta con los días en que salen', async () => {
    setup()
    const tandas = await screen.findByRole('region', { name: 'Tandas de la semana' })
    expect(within(tandas).getByText('Pollo al curry')).toBeInTheDocument()
    expect(within(tandas).getByText(/Sale 13 veces · lun, mar, mié, jue, vie, sáb, dom/)).toBeInTheDocument()
    expect(within(tandas).getByRole('button', { name: 'Preparar tanda de Pollo al curry' })).toHaveTextContent('Preparar')
  })
  it('el error de deshacer sale en la tarjeta de tandas', async () => {
    records = { ...EMPTY, batches: [curryBatch(MONDAY, '2026-11-03')] }
    mocks.deleteBatch.mockResolvedValue(failed('Ya no existe. Vuelve al plan y recarga.'))
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: /^Deshacer tanda de/ }))
    const tandas = screen.getByRole('region', { name: 'Tandas de la semana' })
    expect(await within(tandas).findByRole('alert')).toHaveTextContent('Ya no existe')
  })
})

describe('PlanPage «fuera» por regla', () => {
  const entry = { date: MONDAY, meal: 'breakfast' as const, userId: 'u2' }

  it('dice «cada lunes», cambia solo ese día y enlaza a «Fuera cada semana»', async () => {
    records = { ...EMPTY, away: [entry], ruleAway: [entry] }
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    await user.click(awayChip('Desayuno'))
    expect(screen.getByRole('menuitem', { name: /^Ana come en casa/ })).toHaveTextContent(
      'Solo el lunes 2. Los demás lunes sigue fuera.',
    )
    expect(screen.getByRole('menuitem', { name: /^Cambiar «cada lunes»/ })).toHaveAttribute(
      'href',
      `/plan/semana?semana=${MONDAY}&abrir=reglas`,
    )
    // Sin nada marcado a mano no hay bloque de tramo.
    expect(screen.queryByRole('button', { name: /^Quitar este día/ })).not.toBeInTheDocument()
  })
})

describe('PlanPage quitar ausencias', () => {
  const day = (date: string, userId = 'u2') =>
    (['breakfast', 'mid_morning', 'lunch', 'snack', 'dinner'] as const).map((meal) => ({ date, meal, userId }))
  const manual = [...day(MONDAY), ...day('2026-11-03'), ...day('2026-11-04')]
  const withAway = (manualAway = manual, extra: Partial<PlanRecords> = {}) =>
    mocks.loadPlanWeek.mockImplementation(async (_hid: string, monday: string) =>
      ok({ ...planWeek(monday, diets, { ...EMPTY, away: manualAway, ...extra }), manualAway }),
    )

  it('dice quién falta y hasta cuándo, quita el día y se deshace', async () => {
    withAway()
    const { user } = setup()
    expect(await screen.findByText('Ana está fuera')).toBeInTheDocument()
    expect(screen.getByText('Del lunes 2 al miércoles 4')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Quitar los 3 días: Ana' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Quitar este día: Ana' }))
    expect(mocks.removeAwayEntries).toHaveBeenCalledWith('h1', day(MONDAY))
    expect(await screen.findByText('Ana come en casa el lunes 2.')).toBeInTheDocument()
    expect(screen.queryByText('Ana está fuera')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(mocks.addAwayEntries).toHaveBeenCalledWith('h1', day(MONDAY))
    expect(await screen.findByText('Ana está fuera')).toBeInTheDocument()
  })

  it('con una regla debajo, al quitar el tramo dice lo que sigue', async () => {
    const lunch = { date: MONDAY, meal: 'lunch' as const, userId: 'u2' }
    withAway(manual, { ruleAway: [lunch] })
    mocks.fetchAwayRules.mockResolvedValue(
      ok([{ id: 'r', userId: 'u2', meal: 'lunch', weekdays: [1], startsOn: MONDAY, endsOn: null }]),
    )
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar los 3 días: Ana' }))
    expect(mocks.removeAwayEntries).toHaveBeenCalledWith('h1', manual)
    expect(
      await screen.findByText('Quitados los 3 días. El almuerzo del lunes sigue: es de cada lunes.'),
    ).toBeInTheDocument()
    expect(awayChip('Almuerzo')).toHaveTextContent('Ana fuera')
  })

  it('de un tramo empezado, el botón cuenta los días que quedan', async () => {
    withAway([...day('2026-11-01'), ...manual])
    setup()
    expect(await screen.findByRole('button', { name: 'Quitar los 3 días que quedan: Ana' })).toBeInTheDocument()
  })

  it('dice qué comidas de ese día sí hace en casa', async () => {
    const home = manual.filter((entry) => !(entry.date === MONDAY && entry.meal === 'dinner'))
    withAway(home)
    setup()
    expect(await screen.findByText(/^Este día, menos /)).toBeInTheDocument()
  })

  it('una comida suelta no saca el bloque, y un día pasado tampoco', async () => {
    withAway([{ date: MONDAY, meal: 'lunch', userId: 'u2' }])
    setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    expect(screen.queryByText('Ana está fuera')).not.toBeInTheDocument()
  })

  it('si falla al quitar lo dice y recarga', async () => {
    withAway()
    mocks.removeAwayEntries.mockResolvedValue(failed('No se ha podido guardar.'))
    const { user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar este día: Ana' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
    expect(await screen.findByText('Ana está fuera')).toBeInTheDocument()
  })

  it('recién marcado: abre el primer día, avisa y «Deshacer» borra solo lo nuevo', async () => {
    const date = '2026-11-04'
    const added = day(date)
    withAway(added)
    const { user, router } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    await act(() =>
      router.navigate('/', { replace: true }),
    )
    await act(() =>
      router.navigate(`/plan?semana=${MONDAY}`, { state: { marked: { from: date, to: date, names: ['Ana'], added } } }),
    )
    expect(await screen.findByText('Ana, fuera el miércoles 4.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Miércoles 4 nov' })).toBeInTheDocument()
    expect(screen.getByText('Ana está fuera')).toBeInTheDocument()
    expect(router.state.location.state).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(mocks.removeAwayEntries).toHaveBeenCalledWith('h1', added)
  })
})

describe('PlanPage «Para toda la semana»', () => {
  const MENU = /^Más acciones: desayuno del lunes 2 nov/
  const WHOLE = /^Para toda la semana/
  const chosenToday: PlanRecords = { ...EMPTY, choices: [{ date: MONDAY, meal: 'breakfast', optionId: 'o-yogur' }] }
  const whole = (user: User) => pickFromMenu(user, MENU, WHOLE)

  it('está en el «⋯» de la tarjeta, junto a «Añadir opción»; no hay botones anchos y la fila inferior solo trae «Elegir una para cada uno»', async () => {
    records = chosenToday
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    expect(screen.queryByRole('button', { name: /^Para toda la semana/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Añadir opción/ })).not.toBeInTheDocument()
    const card = cardFor('Desayuno')
    await user.click(within(card).getByRole('button', { name: MENU }))
    const items = within(screen.getByRole('menu')).getAllByRole('menuitem')
    expect(items.map((item) => item.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Daniel fuera',
      'Ana fuera',
      'Para toda la semana «Yogur»',
      'Añadir opción',
    ])
    expect(within(card).getByRole('button', { name: 'Elegir una para cada uno' })).toBeInTheDocument()
  })

  it('pone la opción en los demás días y lo dice en un aviso flotante con Deshacer', async () => {
    records = chosenToday
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    await whole(user)
    // Martes, jueves y sábado ya toca el yogur por turno: solo se guardan los demás días.
    const changes = [4, 6, 8].map((day) => ({ date: `2026-11-0${day}`, meal: 'breakfast', optionId: 'o-yogur' }))
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', changes, [])
    const notice = await screen.findByText('«Yogur» en los 7 desayunos de la semana.')
    expect(notice).toHaveAttribute('role', 'status')
    expect(cardFor('Desayuno')).not.toContainElement(notice)
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeInTheDocument()
    await waitFor(() => expect(mocks.loadPlanWeek).toHaveBeenCalledTimes(2))
  })

  it('Deshacer devuelve las elecciones que había: la guardada de cada día o ninguna', async () => {
    records = { ...chosenToday, choices: [...chosenToday.choices, { date: '2026-11-04', meal: 'breakfast', optionId: 'o-tostada' }] }
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    await whole(user)
    await screen.findByText('«Yogur» en los 7 desayunos de la semana.')
    mocks.savePlan.mockClear()

    await user.click(screen.getByRole('button', { name: 'Deshacer' }))

    expect(mocks.savePlan).toHaveBeenCalledWith(
      'h1',
      [
        { date: '2026-11-04', meal: 'breakfast', optionId: 'o-tostada' },
        { date: '2026-11-06', meal: 'breakfast', optionId: null },
        { date: '2026-11-08', meal: 'breakfast', optionId: null },
      ],
      [],
    )
    expect(await screen.findByText('Vuelve a como estaba.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  it('si Deshacer falla lo dice en la comida', async () => {
    records = chosenToday
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    await whole(user)
    await screen.findByText('«Yogur» en los 7 desayunos de la semana.')
    mocks.savePlan.mockResolvedValue(failed('No se ha podido guardar. Inténtalo de nuevo.'))
    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(await within(cardFor('Desayuno')).findByRole('alert')).toHaveTextContent('No se ha podido guardar')
  })

  it('con la semana empezada cambia solo de hoy en adelante y lo dice', async () => {
    vi.setSystemTime(new Date(2026, 10, 5, 12))
    records = { ...EMPTY, choices: [{ date: '2026-11-05', meal: 'breakfast', optionId: 'o-yogur' }] }
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    await pickFromMenu(user, /^Más acciones: desayuno del jueves 5 nov/, WHOLE)

    const changes = [6, 8].map((day) => ({ date: `2026-11-0${day}`, meal: 'breakfast', optionId: 'o-yogur' }))
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', changes, [])
    expect(await screen.findByText('«Yogur» en los 4 desayunos de hoy en adelante.')).toBeInTheDocument()
  })

  it('con la semana empezada y nada que cambiar lo dice, sin Deshacer ni guardar', async () => {
    vi.setSystemTime(new Date(2026, 10, 5, 12))
    records = {
      ...EMPTY,
      choices: ['2026-11-05', '2026-11-07'].map((date) => ({ date, meal: 'breakfast' as const, optionId: 'o-tostada' })),
    }
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    await pickFromMenu(user, /^Más acciones: desayuno del jueves 5 nov/, WHOLE)

    expect(screen.getByText('«Tostada» ya está en los 4 desayunos de hoy en adelante.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
    expect(mocks.savePlan).not.toHaveBeenCalled()
  })

  it('en una semana pasada las comidas no llevan menú: solo se miran', async () => {
    vi.setSystemTime(new Date(2026, 10, 12, 12))
    setup()
    expect(await screen.findByText('Este día ya pasó: aquí solo se mira.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: MENU })).not.toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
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
    await screen.findByRole('radio', { name: 'Tostada' })
    await whole(user)
    expect(screen.getByText('«Tostada» ya está toda la semana.')).toBeInTheDocument()
    expect(mocks.savePlan).not.toHaveBeenCalled()
  })

  it('al guardar, los demás días la enseñan sin esperar a la recarga', async () => {
    records = chosenToday
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    mocks.loadPlanWeek.mockImplementation(() => new Promise(() => {}))
    await whole(user)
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
    await screen.findByRole('radio', { name: 'Tostada' })
    await whole(user)
    expect(screen.getByText('«Tostada» ya está en 2 de los 7 desayunos de la semana. Los del mié 4, jue 5, vie 6, sáb 7 y dom 8 no la tienen como opción.')).toBeInTheDocument()
  })

  it('si falla lo dice en la comida', async () => {
    records = chosenToday
    mocks.savePlan.mockResolvedValue(failed('No se ha podido guardar. Inténtalo de nuevo.'))
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    await whole(user)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    expect(screen.queryByText(/desayunos de la semana/)).not.toBeInTheDocument()
  })

  it('avisa de las comidas que salen de su tanda', async () => {
    records = { ...EMPTY, batches: [{ id: 'b1', dishId: 'd-curry', cookOn: MONDAY, meals: [{ date: MONDAY, meal: 'lunch' }, { date: '2026-11-03', meal: 'lunch' }] }] }
    records.choices = [{ date: '2026-11-04', meal: 'lunch', optionId: 'o-ensalada' }]
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Yogur' })
    await user.click(screen.getByRole('button', { name: /^Miércoles 4 nov/ }))
    await pickFromMenu(user, /^Más acciones: almuerzo del miércoles 4 nov/, WHOLE)
    expect(await screen.findByText(/2 comidas han salido de sus tandas/)).toBeInTheDocument()
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', expect.any(Array), records.batches[0].meals)
  })

  it('sin al menos dos días que la ofrezcan no sale en el menú', async () => {
    diets = [
      diet('d', MONDAY, [
        slot('s-mon', 'breakfast', 1, 1, [option('o-tostada', 'Tostada'), option('o-yogur', 'Yogur')]),
        slot('s-rest', 'breakfast', null, null, [option('o-avena', 'Avena')]),
      ]),
    ]
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    await user.click(await menuButton(MENU))
    expect(screen.queryByRole('menuitem', { name: WHOLE })).not.toBeInTheDocument()
  })
})

describe('PlanPage opciones propias', () => {
  // El «⋯» de la tarjeta, al que vuelve el foco, y «Añadir opción» dentro de su menú.
  const addButton = () => screen.findByRole('button', { name: 'Más acciones: desayuno del lunes 2 nov' })
  const openAdd = (user: User, meal = 'desayuno', day = 'lunes 2 nov') =>
    pickFromMenu(user, `Más acciones: ${meal} del ${day}`, 'Añadir opción')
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
    await openAdd(user)
    await user.type(await screen.findByRole('textbox', { name: 'Nombre' }), 'Mi tostada')
    await user.click(screen.getByRole('button', { name: 'Alimento suelto' }))
    await user.click(screen.getByRole('button', { name: /^Alimento 1 / }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Jamón' }))
    await user.click(screen.getByRole('button', { name: 'Los dos' }))
  }
  const submit = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole('button', { name: 'Añadir opción' }))

  it('crea la opción, la deja elegida ese día y vuelve a la tarjeta', async () => {
    mocks.createOwnOption.mockImplementation(async () => {
      withOwn()
      return ok({ id: 'ow1', optionId: 'o-propia' })
    })
    const { user, router } = setup()
    await fill(user)

    await submit(user)

    expect(mocks.createOwnOption).toHaveBeenCalledWith(
      'h1',
      'breakfast',
      { name: 'Mi tostada', description: undefined, items: [{ foodId: 'f-jamon', amount: null, unitId: null }] },
      { slotId: 's-bk', allDays: true },
    )
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: MONDAY, meal: 'breakfast', optionId: 'o-propia' }], [])
    expect(await screen.findByText('«Mi tostada» añadida y elegida hoy para los dos.')).toBeInTheDocument()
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
    mocks.fetchDishes.mockResolvedValue(ok([{
      id: 'd-otro', name: 'Merluza con arroz', batchFriendly: false, fridgeDays: 1, steps: [],
      ingredients: [{ role: 'main_protein', foodName: 'Merluza' }, { role: 'main_carb', foodName: 'Arroz' }],
    }]))
    const { user } = setup()
    await openAdd(user, 'almuerzo')
    await user.type(await screen.findByRole('textbox', { name: 'Nombre' }), 'Otra')
    await user.click(screen.getByRole('button', { name: 'Elegir plato de la biblioteca' }))
    await user.click(screen.getByRole('button', { name: /^Plato 1 / }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Merluza con arroz' }))
    await user.click(screen.getByRole('button', { name: 'Los dos' }))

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
    mocks.createOwnOption.mockResolvedValue(failed('Esa opción no encaja con la dieta.'))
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
    mocks.createOwnOption.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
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
    await openAdd(user, 'almuerzo')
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
      await screen.findByRole('button', { name: 'Más acciones: almuerzo del miércoles 4 nov' }),
    ).toBeInTheDocument()
  })

  describe('para quién y aviso de hoy', () => {
    // Desayuno con la opción nueva ya en la dieta al recargar.
    const created = () =>
      mocks.createOwnOption.mockImplementation(async () => {
        withOwn()
        records = EMPTY
        return ok({ id: 'ow1', optionId: 'o-propia' })
      })

    async function fillFor(user: User, who?: string) {
      await fill(user)
      await user.click(screen.getByRole('button', { name: who ?? 'Daniel' }))
      await submit(user)
    }

    it('solo para quien mira: fija lo que comía la casa y le pone la suya', async () => {
      created()
      const { user } = setup()

      await fillFor(user)

      expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: MONDAY, meal: 'breakfast', optionId: 'o-tostada' }], [])
      expect(mocks.setPersonChoices).toHaveBeenCalledWith('h1', [{ date: MONDAY, meal: 'breakfast', userId: 'u1', optionId: 'o-propia' }])
    })

    it('hoy: el aviso no se cierra solo y lleva a «Mi día», en esa comida', async () => {
      created()
      const { user, router } = setup()

      await fillFor(user)

      expect(await screen.findByText('«Mi tostada» añadida y elegida hoy para Daniel.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Cerrar aviso' })).toBeInTheDocument()
      await user.click(screen.getByRole('link', { name: 'Ver el desayuno en Hoy' }))
      expect(router.state.location.pathname).toBe('/')
      expect(router.state.location.search).toBe('?comida=breakfast&vista=mia')
    })

    it('«Los dos» quita también las propias que coincidían con la de la casa de antes', async () => {
      created()
      records = { ...EMPTY, personChoices: [{ date: MONDAY, meal: 'breakfast', userId: 'u2', optionId: 'o-tostada' }] }
      const { user } = setup()

      await fillFor(user, 'Los dos')

      expect(mocks.setPersonChoices).toHaveBeenCalledWith('h1', [{ date: MONDAY, meal: 'breakfast', userId: 'u2', optionId: null }])
    })

    it('con una elección de la casa ya guardada no la toca', async () => {
      created()
      mocks.createOwnOption.mockImplementation(async () => ok({ id: 'ow1', optionId: 'o-propia' }))
      records = { ...EMPTY, choices: [{ date: MONDAY, meal: 'breakfast', optionId: 'o-yogur' }] }
      const { user } = setup()

      await fillFor(user, 'Ana')

      expect(mocks.savePlan).not.toHaveBeenCalled()
      expect(mocks.setPersonChoices).toHaveBeenCalledWith('h1', [{ date: MONDAY, meal: 'breakfast', userId: 'u2', optionId: 'o-propia' }])
    })

    it.each([
      ['Los dos', 'para los dos'],
      ['Ana', 'para Ana'],
    ])('con «%s» lleva a «Casa»', async (who, text) => {
      created()
      const { user, router } = setup()

      await fillFor(user, who)

      expect(await screen.findByText(`«Mi tostada» añadida y elegida hoy ${text}.`)).toBeInTheDocument()
      await user.click(screen.getByRole('link', { name: 'Ver el desayuno en Hoy' }))
      expect(router.state.location.search).toBe('?comida=breakfast&vista=casa')
    })
  })

  describe('nombre repetido', () => {
    const house = (extra = {}) => ({
      id: 'ow1',
      meal: 'breakfast',
      name: 'Mi tostada',
      description: null,
      createdAt: '',
      updatedAt: '',
      items: [{ id: 'x', dishId: null, foodId: 'f-jamon', name: 'Jamón', amount: null, unitId: null, unitName: null, unitGrams: null }],
      ...extra,
    })
    const duplicate = () => ({ data: null, error: { message: 'Ya tienes una opción propia con ese nombre.', duplicateOf: 'ow1' } })

    it('no crea nada y ofrece usar la existente: la elige para ese día', async () => {
      mocks.fetchOwnOptions.mockResolvedValue(ok([house()]))
      const marked = { ...option('o-propia', 'Mi tostada'), own: true, ownOptionId: 'ow1' }
      const base = weekDiet()
      const [breakfast, ...rest] = base.slots
      const options = [...breakfast.options, { ...marked, selected: true }]
      diets = [{ ...base, slots: [{ ...breakfast, options, allOptions: options }, ...rest] }]
      const { user } = setup()
      await fill(user)

      await submit(user)
      await user.click(await screen.findByRole('button', { name: 'Usar la existente' }))

      expect(mocks.createOwnOption).not.toHaveBeenCalled()
      expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: MONDAY, meal: 'breakfast', optionId: 'o-propia' }], [])
      expect(mocks.setDietChoices).not.toHaveBeenCalled()
      expect(await screen.findByText(/«Mi tostada» añadida y elegida hoy/)).toBeInTheDocument()
    })

    it('si estaba desmarcada en esta dieta, la marca antes de elegirla', async () => {
      mocks.fetchOwnOptions.mockResolvedValue(ok([house()]))
      const base = weekDiet()
      const [breakfast, ...rest] = base.slots
      const options = [...breakfast.options, { ...option('o-propia', 'Mi tostada'), own: true, ownOptionId: 'ow1', selected: false }]
      diets = [{ ...base, slots: [{ ...breakfast, options, allOptions: options }, ...rest] }]
      const { user } = setup()
      await fill(user)

      await submit(user)
      await user.click(await screen.findByRole('button', { name: 'Usar la existente' }))

      expect(mocks.setDietChoices).toHaveBeenCalledWith(
        'h1',
        'dA',
        expect.objectContaining({ options: expect.arrayContaining([{ id: 'o-propia', selected: true }]) }),
      )
      expect(mocks.savePlan).toHaveBeenCalled()
    })

    it('si la base dice que ya existe, ofrece la existente en vez de un error', async () => {
      mocks.fetchOwnOptions.mockResolvedValue(ok([house()]))
      mocks.createOwnOption.mockResolvedValue(duplicate())
      const { user } = setup()
      await openAdd(user)
      await user.type(await screen.findByRole('textbox', { name: 'Nombre' }), 'Mi tostada')
      await user.click(screen.getByRole('button', { name: 'Alimento suelto' }))
      await user.click(screen.getByRole('button', { name: /^Alimento 1 / }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Jamón' }))
      // Antes de comprobar el nombre en pantalla, la base ya lo rechaza.
      mocks.fetchOwnOptions.mockResolvedValue(ok([]))
      await user.click(screen.getByRole('button', { name: 'Añadir opción' }))

      expect(await screen.findByRole('status', { name: 'Nombre repetido' })).toBeInTheDocument()
      expect(screen.queryByText('Ya tienes una opción propia con ese nombre.')).not.toBeInTheDocument()
    })

    it('«Editar la existente» lleva a su edición', async () => {
      mocks.fetchOwnOptions.mockResolvedValue(ok([house()]))
      const { user, router } = setup()
      await fill(user)

      await submit(user)
      await user.click(await screen.findByRole('button', { name: 'Editar la existente' }))

      expect(router.state.location.pathname).toBe('/mas/opciones-propias/ow1')
    })
  })

  it('volver sin guardar regresa al botón de la comida', async () => {
    const { user } = setup()
    await openAdd(user)

    await user.click(screen.getByRole('button', { name: 'Volver al plan' }))

    await waitFor(async () => expect(await addButton()).toHaveFocus())
  })

  it('una comida que no existe en la semana vuelve al plan', async () => {
    const { router } = setup(`/plan?semana=${MONDAY}&opcion=2027-01-01.lunch`)

    await addButton()

    expect(router.state.location.search).toBe(`?semana=${MONDAY}`)
  })

  it('una comida libre solo ofrece decir quién está fuera', async () => {
    const { user } = setup()
    await addButton()

    await user.click(screen.getByRole('button', { name: /^sáb/i }))

    expect(within(cardFor('Cena')).getByText('Comida libre')).toBeInTheDocument()
    await markAway(user, 'Cena', 'Ana')
    expect(mocks.setAway).toHaveBeenCalledWith('h1', { date: '2026-11-07', meal: 'dinner', userId: 'u2' }, true)
    await waitFor(() => expect(awayChip('Cena')).toHaveTextContent('Ana fuera'))
  })
})

describe('PlanPage turno de desayunos (fase 33)', () => {
  it('sin elección explica el turno', async () => {
    setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    expect(screen.getByText('Por turno: toca esta. Si eliges otra, cambia solo este día.')).toBeInTheDocument()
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
  it('«Volver a esta semana» vuelve a hoy', async () => {
    const { user } = setup(`/plan?semana=2026-11-09`)
    await user.click(await screen.findByRole('button', { name: 'Volver a esta semana' }))
    expect(await screen.findByRole('heading', { name: 'Lunes 2 nov' })).toBeInTheDocument()
  })
})

describe('PlanPage cantidades por opción', () => {
  // Dieta con datos de verdad (alimentos y platos del catálogo de los tests del motor).
  const realDiet = () =>
    makeDiet('dR', '2026-10-26', [
      realSlot('lunch', [realOption('Lentejas', [dishItem(LENTEJAS_CON_POLLO)])]),
      realSlot('snack', [realOption('Yogur', [foodItem(FOODS.yogur, 250)]), realOption('Zanahoria', [foodItem(FOODS.zanahoria, 20)])]),
    ])

  it('cada opción enseña la proteína y kcal de cada persona, el stock y avisa de la muy baja sin bloquearla', async () => {
    diets = [realDiet()]
    mocks.fetchDayData.mockResolvedValue(ok(dayData()))
    const { user } = setup()
    const snack = await screen.findByRole('group', { name: 'Merienda del Lunes 2 nov' })
    const yogur = within(snack).getByText('Yogur').closest('label')!
    const carrot = within(snack).getByText('Zanahoria').closest('label')!
    await waitFor(() => expect(yogur).toHaveTextContent(/\d+ g proteína · \d+ kcal/))
    expect(yogur).toHaveTextContent(/Falta yogur natural/)
    expect(yogur).not.toHaveTextContent('Muy baja')
    expect(carrot).toHaveTextContent('Muy baja en proteína')
    // La muy baja (la del turno de hoy) se puede dejar y la otra elegir, igual que sin avisos.
    expect(within(carrot).getByRole('radio')).toBeChecked()
    await user.click(within(yogur).getByRole('radio'))
    await waitFor(() => expect(mocks.savePlan).toHaveBeenCalledWith('h1', [{ date: MONDAY, meal: 'snack', optionId: 'o-Yogur' }], []))
  })
})

describe('PlanPage lo terminado (solo lectura)', () => {
  const log = (userId: string, kcal: number, status: 'eaten' | 'away' = 'eaten') => ({
    userId,
    status,
    awaySize: null,
    macros: { kcal, protein: 1, carbs: 1, fat: 1 },
  })
  const withConfirmations = (confirmations: PlanWeek['confirmations']) =>
    mocks.loadPlanWeek.mockImplementation(async (_hid: string, monday: string) =>
      ok({ ...planWeek(monday, diets, records), confirmations }),
    )

  it('una comida confirmada por todos se ve terminada y «Corregir» abre Hoy', async () => {
    withConfirmations([{ date: MONDAY, meal: 'breakfast', missing: [], logs: [log('u1', 420), log('u2', 310)] }])
    setup()
    expect(await screen.findByText('Confirmada')).toBeInTheDocument()
    const card = cardFor('Desayuno')
    expect(card).toHaveTextContent('comió · 420 kcal')
    expect(within(card).queryByRole('radio')).not.toBeInTheDocument()
    expect(within(card).getByRole('link', { name: /^Corregir lo que comimos/ })).toHaveAttribute('href', '/?comida=breakfast&vista=casa')
  })

  it('«Para toda la semana» desde otro día no cambia la comida de hoy ya confirmada (issue 414)', async () => {
    withConfirmations([{ date: MONDAY, meal: 'breakfast', missing: [], logs: [log('u1', 420), log('u2', 310)] }])
    const { user } = setup()
    await screen.findByText('Confirmada')
    await user.click(screen.getByRole('button', { name: /^Martes 3 nov/ }))
    await pickFromMenu(user, /^Más acciones: desayuno del martes 3 nov/, /^Para toda la semana/)

    const changes = [4, 6, 8].map((day) => ({ date: `2026-11-0${day}`, meal: 'breakfast', optionId: 'o-yogur' }))
    expect(mocks.savePlan).toHaveBeenCalledWith('h1', changes, [])
    expect(
      await screen.findByText('«Yogur» en los 6 desayunos de la semana. El de hoy no cambia: ya está confirmado.'),
    ).toBeInTheDocument()
  })

  it('con solo una persona confirmada la comida sigue abierta', async () => {
    withConfirmations([{ date: MONDAY, meal: 'breakfast', missing: [], logs: [log('u1', 420)] }])
    setup()
    expect(await screen.findByRole('radio', { name: 'Tostada' })).toBeInTheDocument()
    expect(screen.queryByText('Confirmada')).not.toBeInTheDocument()
  })

  it('si una persona la saltó, la comida abierta lo dice (issue 319)', async () => {
    withConfirmations([{ date: MONDAY, meal: 'breakfast', missing: [], logs: [{ ...log('u1', 0), status: 'skipped' }] }])
    const { user } = setup()
    await screen.findByRole('radio', { name: 'Tostada' })
    const card = cardFor('Desayuno')
    expect(card).toHaveTextContent('se la saltó · 0 kcal')
    // Ya no se le ofrece marcarse fuera de esa comida.
    await user.click(within(card).getByRole('button', { name: /^Más acciones/ }))
    expect(screen.getAllByRole('menuitem', { name: /fuera$/ })).toHaveLength(1)
  })

  it('un día pasado sin registrar ofrece apuntarlo en Hoy ese día', async () => {
    vi.setSystemTime(new Date(2026, 10, 3, 12))
    const { user } = setup()
    await screen.findByRole('heading', { name: 'Martes 3 nov' })
    await user.click(screen.getByRole('button', { name: /^Lunes 2 nov/ }))
    expect(screen.getAllByText('Sin registrar')).toHaveLength(3)
    expect(within(cardFor('Desayuno')).getByRole('link', { name: /^Apuntar lo que comimos/ })).toHaveAttribute(
      'href',
      `/?dia=${MONDAY}&comida=breakfast&vista=casa`,
    )
  })
})
