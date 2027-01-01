import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Compensation } from '@/lib/compensation'
import type { DayWarning } from '@/lib/dayWarnings'
import type { MissingItem, MissingShopping } from '@/lib/missingShopping'
import type { PendingMeal } from '@/lib/pendingMeals'
import type { ThawReminder } from '@/lib/thawReminders'
import { PendingSummary } from './PendingSummary'
import { useMissingShopping } from './useMissingShopping'
import { usePendingMeals } from './usePendingMeals'

const mocks = vi.hoisted(() => ({ fetchPendingMeals: vi.fn(), fetchMissingShopping: vi.fn() }))
vi.mock('@/lib/pendingMeals', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pendingMeals')>()),
  fetchPendingMeals: mocks.fetchPendingMeals,
}))
vi.mock('@/lib/missingShopping', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/missingShopping')>()),
  fetchMissingShopping: mocks.fetchMissingShopping,
}))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const meal = (date: string, ...userIds: string[]): PendingMeal => ({ date, meal: 'lunch', userIds })
const thawOf = (...names: string[]): ThawReminder[] =>
  names.map((name) => ({ kind: 'dish', id: name, name, date: '2026-11-13', meal: 'lunch', freezerItems: [], missingGrams: null, pack: null, cuts: [], packs: [] }))

const missingItem = (name: string): MissingItem => ({ name, meal: 'lunch', mode: 'weighed', haveGrams: 0, needGrams: 500 })
const missingOf = (today: string[], tomorrow: string[]): MissingShopping => ({
  today: today.map(missingItem),
  tomorrow: tomorrow.map(missingItem),
})

const shortfall = (name: string): DayWarning => ({
  key: `${name}-protein`, userId: name, name, kind: 'shortfall', grams: 41, reason: 'at_max', hasShake: false,
})
const shake = (name: string): DayWarning => ({ key: `${name}-shake`, userId: name, name, kind: 'shake', meal: 'snack', reason: 'free' })

const offer = { forecastKcal: 2510, targetKcal: 2200, afterKcal: 2200, meals: [] } as unknown as Compensation
const protein = (userId: string, name: string): DayWarning => ({
  key: `${userId}-low`, userId, name, kind: 'protein_low', meal: 'snack', forecastG: 96, targetG: 140,
})

type Extra = {
  warnings?: DayWarning[]
  who?: { scope: 'mine' | 'house'; userId: string | null }
  missing?: MissingShopping
  offer?: Compensation | null
  today?: string
}

// Como en «Hoy»: la página carga las comidas pendientes y lo que falta comprar y se las da a la lista.
function Loaded({ reloadKey, today, userId, ...rest }: Omit<ComponentProps<typeof PendingSummary>, 'meals' | 'missing'> & { reloadKey: number }) {
  const meals = usePendingMeals('h1', today, reloadKey)
  const { missing } = useMissingShopping('h1', today, userId, reloadKey)
  return <PendingSummary {...rest} today={today} userId={userId} meals={meals} missing={missing} />
}

const onLighten = vi.fn()
const onMeal = vi.fn()

function setup(pending: PendingMeal[] | null, thaw: ThawReminder[], extra: Extra = {}) {
  const { warnings = [], who = { scope: 'mine', userId: null }, missing = missingOf([], []), offer = null, today = '2026-11-13' } = extra
  mocks.fetchPendingMeals.mockResolvedValue(pending ? { data: pending, error: null } : { data: null, error: { message: 'x' } })
  mocks.fetchMissingShopping.mockResolvedValue({ data: missing, error: null })
  const ui = (key: number) => (
    <MemoryRouter>
      <Loaded
        today={today}
        thaw={thaw}
        warnings={warnings}
        offer={offer}
        onLighten={onLighten}
        onMeal={onMeal}
        reloadKey={key}
        selfId="u1"
        {...who}
      />
    </MemoryRouter>
  )
  const view = render(ui(0))
  return { rerender: (key: number) => view.rerender(ui(key)) }
}

const list = () => screen.findByRole('region', { name: 'Avisos de hoy' })
const rows = async () => within(await list()).getAllByRole('listitem').map((item) => item.textContent)

// La línea fija depende de IntersectionObserver: se maneja a mano.
let intersect: (past: boolean) => void = () => {}
class FakeObserver {
  constructor(callback: IntersectionObserverCallback) {
    intersect = (past) =>
      act(() => callback([{ isIntersecting: !past, boundingClientRect: { top: past ? -300 : 100 } } as IntersectionObserverEntry], this as never))
  }
  observe() {}
  disconnect() {}
}

describe('PendingSummary', () => {
  beforeEach(() => {
    mocks.fetchPendingMeals.mockReset()
    mocks.fetchMissingShopping.mockReset()
    onLighten.mockReset()
    onMeal.mockReset()
    vi.stubGlobal('IntersectionObserver', FakeObserver)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('un aviso por fila, por urgencia, con tres a la vista y el resto en «Ver los N avisos»', async () => {
    setup([meal('2026-11-12')], thawOf('Salmón'), { offer, warnings: [protein('u1', 'Dani')], missing: missingOf(['Leche'], []) })
    await screen.findByRole('link', { name: 'Ver los 5 avisos' })
    expect(await rows()).toEqual([
      'Descongela salmón Para el almuerzo de hoy',
      'Falta 1 cosa para hoy Leche',
      'Hoy vas a pasarte ~310 kcal Puedes aligerar lo que queda',
    ])
    expect(screen.getByRole('link', { name: 'Ver los 5 avisos' })).toHaveAttribute('href', '/pendientes')
  })

  it('con tres o menos salen todos, sin «Ver los N»', async () => {
    setup([meal('2026-11-12'), meal('2026-11-11')], thawOf('Salmón'))
    expect(await screen.findByRole('link', { name: '2 comidas por confirmar De días anteriores' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^Ver los/ })).not.toBeInTheDocument()
  })

  it('dice cuánto sacar de cada cosa, y sin repetir el nombre si es una (#314)', async () => {
    const food = (name: string, grams: number): ThawReminder => ({
      ...thawOf(name)[0], kind: 'food', missingGrams: grams,
      freezerItems: [{ id: name, foodId: name, dishId: null, location: 'freezer', openedOn: null, listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity: 900 }],
    })
    setup(null, [food('Pechuga', 300), food('Merluza', 150), food('Lomo', 200)])
    expect(await rows()).toEqual(['Descongela pechuga y 2 más Pechuga 300 g, merluza 150 g y 1 más · para el almuerzo de hoy'])
    cleanup()
    setup(null, [food('Pechuga', 300)])
    expect(await rows()).toEqual(['Descongela pechuga 300 g · para el almuerzo de hoy'])
  })

  it('cada fila lleva a su arreglo', async () => {
    setup([meal('2026-11-12')], thawOf('Salmón'), { missing: missingOf(['Leche'], []) })
    expect(await screen.findByRole('link', { name: /Descongela salmón/ })).toHaveAttribute('href', '/pendientes#pending-thaw')
    expect(await screen.findByRole('link', { name: /Falta 1 cosa/ })).toHaveAttribute('href', '/compra?semana=2026-11-09&alcance=dieta')
    expect(await screen.findByRole('link', { name: /por confirmar/ })).toHaveAttribute('href', '/pendientes#pending-meals')
  })

  it('el exceso y la proteína se arreglan en la misma pantalla, también al segundo toque', async () => {
    setup([], [], { offer, warnings: [protein('u1', 'Dani')] })
    await userEvent.click(await screen.findByRole('button', { name: /pasarte ~310 kcal/ }))
    expect(onLighten).toHaveBeenCalledTimes(1)
    const row = screen.getByRole('button', { name: 'Te falta proteína Vas a quedarte en ~96 g de 140' })
    await userEvent.click(row)
    await userEvent.click(row)
    expect(onMeal).toHaveBeenNthCalledWith(2, 'snack')
  })

  it('de otra persona, en tercera persona', async () => {
    setup([], [], { warnings: [protein('u2', 'Ana')], who: { scope: 'house', userId: null } })
    expect(await screen.findByRole('button', { name: 'Falta proteína a Ana Va a quedarse en ~96 g de 140' })).toBeInTheDocument()
  })

  it('lo que falta sin cubrir y el batido llevan a sus avisos de «Pendientes», sin repetir persona', async () => {
    setup([], [], { warnings: [shortfall('Dani'), shake('Dani'), shake('Ana')] })
    expect(await screen.findByRole('link', { name: 'Falta proteína a Dani Le faltan 41 g hoy' })).toHaveAttribute('href', '/pendientes#pending-warnings')
    expect(screen.getByRole('link', { name: /Batido sin añadir a Ana La merienda de hoy es libre/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Batido sin añadir a Dani/ })).not.toBeInTheDocument()
  })

  it('hoy y mañana van en una sola fila, con dos nombres como mucho', async () => {
    setup([], [], { missing: missingOf(['Pimiento rojo', 'Leche', 'Huevos'], ['Pan']) })
    expect(await rows()).toEqual(['Faltan 3 cosas para hoy Pimiento rojo, leche y 1 más · mañana, 1 cosa'])
  })

  it('solo mañana, en la semana de mañana', async () => {
    // Domingo: mañana ya es la semana siguiente.
    setup([], [], { today: '2026-11-15', missing: missingOf([], ['Pechuga', 'Huevos']), who: { scope: 'house', userId: null } })
    const row = await screen.findByRole('link', { name: 'Faltan 2 cosas para mañana Pechuga y huevos' })
    expect(row).toHaveAttribute('href', '/compra?semana=2026-11-16&alcance=dieta')
    expect(mocks.fetchMissingShopping).toHaveBeenCalledWith('h1', '2026-11-15', null)
  })

  it('en «Mi día» cuenta solo las comidas de quien mira', async () => {
    setup([meal('2026-11-11', 'u1'), meal('2026-11-12', 'u2')], [], { who: { scope: 'mine', userId: 'u1' } })
    expect(await screen.findByRole('link', { name: /^1 comida por confirmar/ })).toBeInTheDocument()
  })

  it('en «Casa» cuenta todas y conserva la vista', async () => {
    setup([meal('2026-11-11', 'u1'), meal('2026-11-12', 'u2')], [], { who: { scope: 'house', userId: null } })
    expect(await screen.findByRole('link', { name: /^2 comidas por confirmar/ })).toHaveAttribute('href', '/pendientes?vista=casa#pending-meals')
  })

  it('sin pendientes no sale nada', async () => {
    setup([], [])
    await vi.waitFor(() => expect(mocks.fetchPendingMeals).toHaveBeenCalled())
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('si no se pueden cargar las comidas o la compra, sale lo demás', async () => {
    setup(null, thawOf('Salmón'))
    mocks.fetchMissingShopping.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect(await rows()).toEqual(['Descongela salmón Para el almuerzo de hoy'])
  })

  it('recuenta al cambiar reloadKey', async () => {
    const { rerender } = setup([meal('2026-11-12')], [], { missing: missingOf([], ['Pechuga']) })
    await screen.findByRole('link', { name: /por confirmar/ })
    mocks.fetchPendingMeals.mockResolvedValue({ data: [], error: null })
    mocks.fetchMissingShopping.mockResolvedValue({ data: missingOf([], []), error: null })
    rerender(1)
    await vi.waitFor(() => expect(screen.queryByRole('region')).not.toBeInTheDocument())
  })

  describe('línea fija', () => {
    it('está inerte y vacía mientras la lista se ve', async () => {
      setup([], thawOf('Salmón'))
      const section = await list()
      // La sección va envuelta para plegarse (issue 461): la línea es hermana del envoltorio.
      const line = section.parentElement!.parentElement!.parentElement!.previousElementSibling as HTMLElement
      expect(line).toHaveAttribute('inert')
      expect(line).toBeEmptyDOMElement()
    })

    it('al salir la lista por arriba resume el más urgente y al tocarla sube y enfoca la primera fila', async () => {
      const scroll = vi.fn()
      Element.prototype.scrollIntoView = scroll
      setup([meal('2026-11-12')], thawOf('Salmón'))
      await screen.findByRole('link', { name: /por confirmar/ })
      intersect(true)
      const line = screen.getByRole('button', { name: /^Descongela salmón y 1 aviso más ?\. Subir a los avisos$/ })
      expect(line.parentElement).not.toHaveAttribute('inert')
      await userEvent.click(line)
      expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' })
      expect(screen.getByRole('link', { name: /^Descongela salmón Para/ })).toHaveFocus()
      intersect(false)
      expect(screen.queryByRole('button', { name: /Subir a los avisos/ })).not.toBeInTheDocument()
    })

    it('con un solo aviso no lleva «+N»', async () => {
      setup([], thawOf('Salmón'))
      await list()
      intersect(true)
      expect(screen.getByRole('button', { name: /^Descongela salmón ?\. Subir a los avisos$/ })).not.toHaveTextContent('+')
    })
  })
})
