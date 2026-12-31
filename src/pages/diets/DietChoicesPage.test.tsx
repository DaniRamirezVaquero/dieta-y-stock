import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Link, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_DRINK } from '@/lib/dietOptions'
import type { DietItem, DietOption } from '@/lib/diets'
import { food } from '@/lib/dietTestKit'
import { resolveWeek } from '@/lib/planResolve'
import { CURRY, DISHES, diet, option, slot, weekDiet } from '@/lib/planTestKit'
import { DietChoicesPage } from './DietChoicesPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDiet: vi.fn(),
  fetchDiets: vi.fn(),
  fetchLatestDrink: vi.fn(),
  setDietChoices: vi.fn(),
  fetchFoods: vi.fn(),
  loadPlanWeek: vi.fn(),
  fetchOwnOptions: vi.fn(),
  fetchUpcomingChoices: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  fetchDiet: mocks.fetchDiet,
  fetchDiets: mocks.fetchDiets,
  fetchLatestDrink: mocks.fetchLatestDrink,
  setDietChoices: mocks.setDietChoices,
}))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFoods: mocks.fetchFoods,
}))
vi.mock('@/lib/ownOption', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ownOption')>()),
  fetchOwnOptions: mocks.fetchOwnOptions,
}))
vi.mock('@/lib/plan', () => ({ fetchUpcomingChoices: mocks.fetchUpcomingChoices }))
vi.mock('@/lib/planWeek', () => ({ loadPlanWeek: mocks.loadPlanWeek }))

const item = (id: string, name: string): DietItem => ({
  id,
  dishId: null,
  foodId: `f-${id}`,
  name,
  amount: 1,
  unitName: 'tostada',
  unitGrams: 30,
})
const TOAST: DietOption = {
  ...option('o-tostada', 'Tostada'),
  description: 'Con tomate',
  itemGroups: [
    { group: 1, alternatives: [item('i-integral', 'Pan integral'), item('i-centeno', 'Pan de centeno')], selectedId: 'i-integral' },
  ],
}
const SLOTS = [
  slot('s-bk', 'breakfast', null, null, [TOAST, option('o-yogur', 'Yogur')]),
  slot('s-lunch', 'lunch', 1, 1, [option('o-lentejas', 'Lentejas'), option('o-salmon', 'Salmón')]),
]
const DIET = {
  ...diet('d1', '2026-11-02', SLOTS, { name: 'Plan semanal' }),
  breakfastDrink: { ...NO_DRINK, milkFoodId: 'f-leche', milkName: 'Leche Puleva Omega 3', chosen: true },
}
const FOODS = [food('f-leche', 'Leche Puleva Omega 3'), food('f-cafe', 'Café'), food('f-avena', 'Bebida de avena')]

function setup(state?: unknown) {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    membership: { householdId: 'h1', householdName: 'Casa', role: 'viewer', displayName: 'x' },
  })
  const router = createMemoryRouter(
    [
      {
        path: '/mas/dietas/:dietId/opciones',
        element: (
          <>
            <Link to="/mas">Salir de aquí</Link>
            <DietChoicesPage />
          </>
        ),
      },
      { path: '/mas', element: <p>Más</p> },
      { path: '/mas/dietas/:dietId', element: <p>Ficha de la dieta</p> },
    ],
    { initialEntries: [{ pathname: '/mas/dietas/d1/opciones', state }] },
  )
  render(<RouterProvider router={router} />)
  return { router }
}

const saveButton = () => screen.getByRole('button', { name: 'Guardar opciones' })
const loaded = () => screen.findByRole('heading', { name: 'Elige tus opciones' })

describe('DietChoicesPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-02T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchUpcomingChoices.mockResolvedValue({ data: [], error: null })
    mocks.fetchDiet.mockResolvedValue({ data: DIET, error: null })
    mocks.fetchFoods.mockResolvedValue({ data: FOODS, error: null })
    mocks.fetchDiets.mockResolvedValue({ data: [], error: null })
    localStorage.clear()
    mocks.fetchLatestDrink.mockResolvedValue({ data: null, error: null })
    mocks.fetchOwnOptions.mockResolvedValue({ data: [], error: null })
    mocks.setDietChoices.mockResolvedValue({ data: null, error: null })
    mocks.loadPlanWeek.mockResolvedValue({ data: { days: [], dishes: new Map(), people: [] }, error: null })
  })
  afterEach(() => vi.useRealTimers())

  it('parte de lo elegido en Plan y avisa si al guardar cambiaría ese día', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: DIET, error: null })
    mocks.fetchUpcomingChoices.mockResolvedValue({
      data: [{ date: '2026-11-02', optionId: 'o-salmon', personal: false }],
      error: null,
    })
    setup()
    await loaded()
    const lunch = await screen.findByRole('radio', { name: /Salmón/ })

    expect((lunch as HTMLInputElement).checked).toBe(true)
    expect(screen.getByText('Como en Plan')).toBeTruthy()
    expect(screen.queryByText(/En Plan tienes/)).toBeNull()

    act(() => screen.getByRole('radio', { name: /Lentejas/ }).click())

    expect(screen.queryByText('Como en Plan')).toBeNull()
    expect(screen.getByText(/En Plan tienes «Salmón»/).textContent).toContain('Al guardar, ese día cambiará.')
  })

  it('muestra las secciones con lo guardado marcado', async () => {
    setup()
    await loaded()

    expect(screen.getByRole('link', { name: 'Plan semanal' })).toHaveAttribute('href', '/mas/dietas/d1')
    expect(screen.getByRole('checkbox', { name: /Tostada/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Yogur' })).toBeChecked()
    const lunch = screen.getByRole('group', { name: 'Semana 1 · lunes · Almuerzo' })
    expect(within(lunch).getByRole('radio', { name: 'Lentejas' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Pan integral · 1 tostada' })).toBeChecked()
    expect(screen.getByRole('button', { name: /Leche Puleva Omega 3/ })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Por persona (g)' })).toHaveValue('150')
    expect(screen.queryByText(/Es una propuesta/)).not.toBeInTheDocument()
    expect(mocks.fetchLatestDrink).not.toHaveBeenCalled()
  })

  it('guarda lo elegido de una vez y lo confirma', async () => {
    setup()
    await loaded()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Yogur' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Salmón' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Pan de centeno · 1 tostada' }))
    await userEvent.click(saveButton())

    expect(await screen.findByText('Opciones guardadas.')).toHaveAttribute('role', 'status')
    expect(screen.getByText('Opciones guardadas.')).toHaveFocus()
    expect(mocks.setDietChoices).toHaveBeenCalledWith('h1', 'd1', {
      options: [
        { id: 'o-tostada', selected: true },
        { id: 'o-yogur', selected: false },
        { id: 'o-lentejas', selected: false },
        { id: 'o-salmon', selected: true },
      ],
      items: [
        { id: 'i-integral', selected: false },
        { id: 'i-centeno', selected: true },
      ],
      drink: { coffeeFoodId: null, milkFoodId: 'f-leche', milkGrams: 150 },
    })
    expect(mocks.fetchDiet).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: 'Guardar opciones' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir al plan' })).toHaveAttribute('href', '/plan?semana=2026-11-02')
    expect(screen.getByRole('link', { name: 'Volver a la dieta' })).toHaveAttribute('href', '/mas/dietas/d1')
  })

  it('viniendo de importar, al guardar pasa a la ficha con «Dieta guardada»', async () => {
    const { router } = setup({ fromImport: true })
    await loaded()
    await userEvent.click(saveButton())

    expect(await screen.findByText('Ficha de la dieta')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/mas/dietas/d1')
    expect(router.state.location.state).toEqual({ dietSaved: true })
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('al volver a tocar algo reaparece «Guardar opciones»', async () => {
    setup()
    await loaded()
    await userEvent.click(saveButton())
    await screen.findByText('Opciones guardadas.')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Yogur' }))

    expect(saveButton()).toBeInTheDocument()
    expect(screen.queryByText('Opciones guardadas.')).not.toBeInTheDocument()
  })

  it('si no se puede guardar, avisa y conserva lo marcado', async () => {
    mocks.setDietChoices.mockResolvedValue({ data: null, error: { message: 'Cada comida necesita al menos una opción.' } })
    setup()
    await loaded()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Yogur' }))
    await userEvent.click(saveButton())

    expect(await screen.findByRole('alert')).toHaveTextContent('Cada comida necesita al menos una opción.')
    expect(screen.getByRole('checkbox', { name: 'Yogur' })).not.toBeChecked()
    expect(screen.queryByText('Opciones guardadas.')).not.toBeInTheDocument()
  })

  it('sin ninguna opción en un desayuno, avisa en su bloque y lleva allí el foco', async () => {
    setup()
    await loaded()
    await userEvent.click(screen.getByRole('checkbox', { name: /Tostada/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Yogur' }))
    await userEvent.click(saveButton())

    expect(screen.getByRole('alert')).toHaveTextContent('Marca al menos una opción.')
    expect(screen.getByRole('group', { name: /Desayuno/ })).toHaveAccessibleDescription('Marca al menos una opción.')
    expect(screen.getByRole('checkbox', { name: /Tostada/ })).toHaveFocus()
    expect(mocks.setDietChoices).not.toHaveBeenCalled()
  })

  it('con unos gramos de leche imposibles, avisa en el campo', async () => {
    setup()
    await loaded()
    const grams = screen.getByRole('textbox', { name: 'Por persona (g)' })
    await userEvent.clear(grams)
    await userEvent.type(grams, '0')
    await userEvent.click(saveButton())

    expect(screen.getByRole('alert')).toHaveTextContent('De 1 a 1000 g.')
    expect(grams).toHaveAttribute('aria-invalid', 'true')
    expect(grams).toHaveFocus()
    expect(mocks.setDietChoices).not.toHaveBeenCalled()
  })

  it('«Sin leche» quita el campo de gramos y se guarda así', async () => {
    setup()
    await loaded()
    await userEvent.click(screen.getByRole('button', { name: /Leche Puleva Omega 3/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Sin leche' }))
    expect(screen.queryByRole('textbox', { name: 'Por persona (g)' })).not.toBeInTheDocument()
    await userEvent.click(saveButton())

    await screen.findByText('Opciones guardadas.')
    expect(mocks.setDietChoices.mock.calls[0][2].drink).toEqual({ coffeeFoodId: null, milkFoodId: null, milkGrams: 150 })
  })

  it('guardada «Sin café» y «Sin leche», al volver no se propone el café con leche', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: { ...DIET, breakfastDrink: { ...NO_DRINK, chosen: true } }, error: null })
    mocks.fetchLatestDrink.mockResolvedValue({
      data: { coffeeFoodId: 'f-cafe', milkFoodId: 'f-leche', milkGrams: 150 },
      error: null,
    })
    setup()
    await loaded()

    expect(screen.getByRole('button', { name: /Sin leche/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sin café/ })).toBeInTheDocument()
    expect(screen.queryByText(/Es una propuesta/)).not.toBeInTheDocument()
    expect(mocks.fetchLatestDrink).not.toHaveBeenCalled()
  })

  it('a una dieta sin leche le propone la de la última y se puede salir sin tocar nada', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: { ...DIET, breakfastDrink: NO_DRINK }, error: null })
    mocks.fetchLatestDrink.mockResolvedValue({
      data: { coffeeFoodId: 'f-cafe', milkFoodId: 'f-avena', milkGrams: 200 },
      error: null,
    })
    const { router } = setup()
    await loaded()

    expect(screen.getByRole('button', { name: /Bebida de avena/ })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Por persona (g)' })).toHaveValue('200')
    expect(screen.getByText(/Es una propuesta/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Salir de aquí' }))
    expect(router.state.location.pathname).toBe('/mas')
  })

  it('con cambios sin guardar pide confirmación antes de salir', async () => {
    const { router } = setup()
    await loaded()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Yogur' }))
    await userEvent.click(screen.getByRole('link', { name: 'Salir de aquí' }))

    expect(screen.getByRole('alert')).toHaveTextContent('¿Salir sin guardar los cambios?')
    await userEvent.click(screen.getByRole('button', { name: 'Seguir aquí' }))
    expect(router.state.location.pathname).toBe('/mas/dietas/d1/opciones')
    await userEvent.click(screen.getByRole('link', { name: 'Salir de aquí' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))
    expect(router.state.location.pathname).toBe('/mas')
  })

  it('la pregunta de salida lleva el foco; Escape se queda y lo devuelve', async () => {
    const { router } = setup()
    await loaded()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Yogur' }))
    const leave = screen.getByRole('link', { name: 'Salir de aquí' })
    await userEvent.click(leave)
    expect(screen.getByRole('button', { name: 'Seguir aquí' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')

    expect(screen.queryByText('¿Salir sin guardar los cambios?')).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/mas/dietas/d1/opciones')
    expect(leave).toHaveFocus()
  })

  it('mientras guarda lo dice y no admite cambios', async () => {
    mocks.setDietChoices.mockReturnValue(new Promise(() => {}))
    setup()
    await loaded()
    await userEvent.click(saveButton())
    const busy = screen.getByRole('button', { name: 'Guardando…' })
    expect(busy).toHaveAttribute('aria-busy', 'true')
    await userEvent.click(busy)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Yogur' }))

    expect(screen.getByRole('checkbox', { name: 'Yogur' })).toBeChecked()
    expect(mocks.setDietChoices).toHaveBeenCalledTimes(1)
  })

  it('si se intenta salir mientras se guarda, sale al terminar', async () => {
    let finish = () => {}
    mocks.setDietChoices.mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve({ data: null, error: null })
      }),
    )
    const { router } = setup()
    await loaded()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Yogur' }))
    await userEvent.click(saveButton())
    await userEvent.click(screen.getByRole('link', { name: 'Salir de aquí' }))
    expect(router.state.location.pathname).toBe('/mas/dietas/d1/opciones')
    await act(async () => finish())

    expect(await screen.findByText('Más')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/mas')
  })

  it('tras guardar propone las tandas con su enlace a la revisión', async () => {
    const week = weekDiet()
    const days = resolveWeek('2026-11-02', [week], { choices: [], personChoices: [], away: [], batches: [] })
    mocks.loadPlanWeek.mockResolvedValue({ data: { days, dishes: DISHES, people: [{ userId: 'u1' }] }, error: null })
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {})
    setup()
    await loaded()
    await userEvent.click(saveButton())

    const link = await screen.findByRole('link', { name: /Pollo al curry · \d+ comidas/ })
    // Las tandas llegan después del aviso: se vuelven a traer a la vista con los botones que las siguen.
    expect(scroll.mock.contexts.at(-1)).toContainElement(link)
    scroll.mockRestore()
    expect(link).toHaveAttribute('href', `/plan?semana=2026-11-02&tanda=${CURRY.id}`)
    expect(mocks.loadPlanWeek).toHaveBeenCalledWith('h1', '2026-11-02')
  })

  it('si la dieta aún no ha empezado, mira las tandas de su primera semana', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: { ...DIET, startsOn: '2026-11-17' }, error: null })
    mocks.loadPlanWeek.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup()
    await loaded()
    await userEvent.click(saveButton())

    expect(await screen.findByText(/No hemos podido mirar las tandas/)).toHaveAttribute('role', 'status')
    expect(mocks.loadPlanWeek).toHaveBeenCalledWith('h1', '2026-11-16')
  })

  it('la región de las tandas está antes de saber si fallan, para que el aviso se anuncie', async () => {
    mocks.loadPlanWeek.mockReturnValue(new Promise(() => {}))
    setup()
    await loaded()
    await userEvent.click(saveButton())
    await screen.findByText('Opciones guardadas.')

    expect(screen.getAllByRole('status')).toHaveLength(2)
  })

  describe('con varias semanas', () => {
    const lunch = (id: string, week: 1 | 2, chosen = false) =>
      slot(id, 'lunch', week, 1, [
        option(`${id}-a`, `Lentejas ${id}`),
        { ...option(`${id}-b`, `Salmón ${id}`), selected: !chosen },
      ])
    const twoWeeks = (first: boolean) => ({
      ...diet('d1', '2026-11-02', [lunch('w1', 1, first), lunch('w2', 2)], { name: 'Plan semanal', rotationWeeks: 2 }),
      breakfastDrink: NO_DRINK,
    })
    const fold = (week: number) => screen.getByRole('button', { name: `Semana ${week}` })

    it('pliega las semanas y abre la primera con comidas sin elegir', async () => {
      mocks.fetchDiet.mockResolvedValue({ data: twoWeeks(false), error: null })
      setup()
      await loaded()

      expect(fold(1)).toHaveAttribute('aria-expanded', 'true')
      expect(fold(2)).toHaveAttribute('aria-expanded', 'false')
      expect(fold(2)).toHaveAccessibleDescription('1 sin guardar')
      expect(screen.getByText('2 comidas sin guardar.')).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: 'Lentejas w1' })).toBeInTheDocument()
      expect(screen.queryByRole('radio', { name: 'Lentejas w2' })).not.toBeInTheDocument()
    })

    it('si la primera ya está elegida, abre la segunda', async () => {
      mocks.fetchDiet.mockResolvedValue({ data: twoWeeks(true), error: null })
      setup()
      await loaded()

      expect(fold(1)).toHaveAttribute('aria-expanded', 'false')
      expect(fold(1)).not.toHaveAccessibleDescription()
      expect(fold(2)).toHaveAttribute('aria-expanded', 'true')
    })

    it('al guardar quita el aviso de propuestas', async () => {
      mocks.fetchDiet.mockResolvedValueOnce({ data: twoWeeks(false), error: null })
      const chosen = diet('d1', '2026-11-02', [lunch('w1', 1, true)], { name: 'Plan semanal', rotationWeeks: 2 })
      mocks.fetchDiet.mockResolvedValue({ data: { ...chosen, breakfastDrink: NO_DRINK }, error: null })
      setup()
      await loaded()
      expect(screen.getByText(/sin guardar\./)).toBeInTheDocument()
      await userEvent.click(saveButton())
      await screen.findByText('Opciones guardadas.')

      expect(screen.queryByText(/sin guardar\./)).not.toBeInTheDocument()
    })

    it('se abren y cierran a mano, y lo elegido en las dos se guarda', async () => {
      mocks.fetchDiet.mockResolvedValue({ data: twoWeeks(false), error: null })
      setup()
      await loaded()
      await userEvent.click(fold(2))
      await userEvent.click(screen.getByRole('radio', { name: 'Salmón w2' }))
      await userEvent.click(fold(2))
      await userEvent.click(saveButton())
      await screen.findByText('Opciones guardadas.')

      expect(mocks.setDietChoices.mock.calls[0][2].options).toEqual([
        { id: 'w1-a', selected: true },
        { id: 'w1-b', selected: false },
        { id: 'w2-a', selected: false },
        { id: 'w2-b', selected: true },
      ])
    })

    it('dice que se elige una por comida', async () => {
      mocks.fetchDiet.mockResolvedValue({ data: twoWeeks(false), error: null })
      setup()
      await loaded()

      expect(screen.getByText('Elige una por comida; las demás no saldrán en el plan.')).toBeInTheDocument()
    })
  })

  it('con una sola semana no hay plegables', async () => {
    setup()
    await loaded()

    expect(screen.queryByRole('button', { name: /^Semana/ })).not.toBeInTheDocument()
  })

  it('dice si la dieta ya no existe', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: null, error: null })
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta dieta ya no existe.')
  })

  it('avisa si no cargan los alimentos', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar la dieta')
  })

  describe('opciones propias de la casa', () => {
    const own = (id: string, name: string, ownOptionId: string | undefined, selected = true): DietOption => ({
      ...option(id, name),
      own: true,
      selected,
      ...(ownOptionId ? { ownOptionId } : { archived: true as const }),
      items: [item(`${id}-i`, 'Copos de avena')],
    })
    const houseOwn = (id: string, meal: 'mid_morning' | 'breakfast', name: string) => ({
      id,
      meal,
      name,
      description: null,
      items: [],
      createdAt: '',
      updatedAt: '',
    })
    const withOwn = (extra: DietOption[], dinnerOwn: DietOption[] = []) => ({
      ...DIET,
      slots: [
        slot('s-bk', 'breakfast', null, null, [TOAST, option('o-yogur', 'Yogur'), ...extra]),
        slot('s-dinner', 'dinner', null, null, [option('o-merluza', 'Merluza'), option('o-pollo', 'Pollo'), ...dinnerOwn]),
      ],
    })

    beforeEach(() => localStorage.clear())

    it('las propias llevan «Propia», su composición y se desmarcan como las demás', async () => {
      mocks.fetchDiet.mockResolvedValue({ data: withOwn([own('o-porridge', 'Porridge de avena', 'ow1')]), error: null })
      setup()
      await loaded()

      const row = screen.getByRole('checkbox', { name: /Porridge de avena/ })
      expect(row).toBeChecked()
      expect(within(row.closest('label')!).getByText('Propia')).toBeInTheDocument()
      expect(within(row.closest('label')!).getByText('Copos de avena')).toBeInTheDocument()
      await userEvent.click(row)
      expect(row).not.toBeChecked()
    })

    it('dice una vez cuántas han venido y no lo repite tras guardar', async () => {
      mocks.fetchDiet.mockResolvedValue({
        data: withOwn([own('o-a', 'Porridge', 'ow1'), own('o-b', 'Tostada con pavo', 'ow2')]),
        error: null,
      })
      setup()
      await loaded()
      expect(screen.getByText('Han venido vuestras 2 opciones propias.')).toBeInTheDocument()

      await userEvent.click(saveButton())
      await screen.findByText('Opciones guardadas.')
      cleanup()
      setup()
      await loaded()
      expect(screen.queryByText(/Han venido vuestras/)).not.toBeInTheDocument()
    })

    it('no ofrece las archivadas ni las manda al guardar', async () => {
      mocks.fetchDiet.mockResolvedValue({
        data: withOwn([own('o-vieja', 'Vieja', undefined, false), own('o-viva', 'Viva', 'ow1')]),
        error: null,
      })
      setup()
      await loaded()
      expect(screen.queryByRole('checkbox', { name: /Vieja/ })).not.toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: /Viva/ })).toBeInTheDocument()

      await userEvent.click(saveButton())
      await screen.findByText('Opciones guardadas.')
      const sent = mocks.setDietChoices.mock.calls[0][2].options.map((o: { id: string }) => o.id)
      expect(sent).not.toContain('o-vieja')
      expect(sent).toContain('o-viva')
    })

    it('en la cena van debajo del radio, con casillas, y no desplazan a la elegida', async () => {
      mocks.fetchDiet.mockResolvedValue({
        data: withOwn([], [own('o-pizza', 'Pizza casera', 'ow3'), own('o-sopa', 'Sopa', 'ow4', false)]),
        error: null,
      })
      setup()
      await loaded()

      expect(screen.getByRole('radio', { name: 'Merluza' })).toBeChecked()
      expect(screen.getByText('Propias para elegir en el plan (1 de 2)')).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: /Pizza casera/ })).toBeChecked()
      await userEvent.click(screen.getByRole('radio', { name: 'Pollo' }))
      expect(screen.getByRole('checkbox', { name: /Pizza casera/ })).toBeChecked()
      await userEvent.click(screen.getByRole('checkbox', { name: /Sopa/ }))
      expect(screen.getByText('Propias para elegir en el plan (2 de 2)')).toBeInTheDocument()
    })

    it('un nombre repetido con el del nutricionista convive', async () => {
      mocks.fetchDiet.mockResolvedValue({ data: withOwn([own('o-y', 'Yogur', 'ow5')]), error: null })
      setup()
      await loaded()

      expect(screen.getAllByRole('checkbox', { name: /^Yogur/ })).toHaveLength(2)
    })

    it('si la dieta no tiene esa comida, dice que las suyas esperan', async () => {
      mocks.fetchOwnOptions.mockResolvedValue({
        data: [houseOwn('w1', 'mid_morning', 'Manzana'), houseOwn('w2', 'mid_morning', 'Café con tostada')],
        error: null,
      })
      setup()
      await loaded()

      expect(
        await screen.findByText(/Esta dieta no tiene media mañana: vuestras 2 opciones propias de media mañana esperan/),
      ).toBeInTheDocument()
      expect(screen.queryByText(/no tiene desayuno/)).not.toBeInTheDocument()
    })
  })

  describe('con la dieta anterior de referencia', () => {
    const slotsOf = (prefix: string, selected: { bk: string; lunch: string }) => [
      slot(`${prefix}-bk`, 'breakfast', null, null, ['Tostada', 'Yogur'].map((name) => ({ ...option(`${prefix}-${name}`, name), selected: name === selected.bk }))),
      slot(`${prefix}-lunch`, 'lunch', 1, 1, ['Lentejas', 'Salmón'].map((name) => ({ ...option(`${prefix}-${name}`, name), selected: name === selected.lunch }))),
    ]
    const PREVIOUS = diet('p', '2026-10-19', slotsOf('p', { bk: 'Yogur', lunch: 'Salmón' }))
    const NEXT = {
      ...diet('d1', '2026-11-02', [
        ...slotsOf('n', { bk: 'Tostada', lunch: 'Lentejas' }).map((s) => ({ ...s, options: s.options.map((o) => ({ ...o, selected: true })), allOptions: s.options.map((o) => ({ ...o, selected: true })) })),
        slot('n-dinner', 'dinner', 1, 1, [option('n-merluza', 'Merluza'), option('n-pizza', 'Faji-pizza')]),
      ]),
      breakfastDrink: { ...NO_DRINK, milkFoodId: 'f-leche', milkName: 'Leche Puleva Omega 3', chosen: true },
    }

    function withPrevious() {
      mocks.fetchDiets.mockResolvedValue({ data: [{ id: 'p', name: 'Anterior', startsOn: '2026-10-19', firstMeal: 'breakfast', rotationWeeks: 1, weekShifts: [] }], error: null })
      mocks.fetchDiet.mockImplementation(async (id: string) => ({ data: id === 'p' ? PREVIOUS : NEXT, error: null }))
    }

    it('pre-marca lo que coincide, etiqueta lo nuevo y lo resume arriba', async () => {
      withPrevious()
      setup()
      await loaded()

      expect(screen.getByText(/comidas ya están marcadas como en la dieta anterior/)).toHaveTextContent('2 de 3')
      expect(screen.getByText(/Lo que no elijas se queda con la primera opción/)).toBeInTheDocument()
      expect(screen.getAllByText('Como en la dieta anterior')).toHaveLength(2)
      expect(screen.getAllByText('Nueva · elige')).toHaveLength(1)
      expect(screen.getByRole('checkbox', { name: 'Yogur' })).toBeChecked()
      expect(screen.getByRole('checkbox', { name: 'Tostada' })).not.toBeChecked()
      expect(screen.getByRole('radio', { name: 'Salmón' })).toBeChecked()
      expect(screen.getByRole('radio', { name: 'Merluza' })).not.toBeChecked()
      expect(screen.getByRole('radio', { name: 'Faji-pizza' })).not.toBeChecked()
    })

    it('al elegir una comida nueva baja el aviso y su etiqueta desaparece; lo no elegido se guarda con la primera', async () => {
      withPrevious()
      setup()
      await loaded()
      await userEvent.click(saveButton())
      await screen.findByText('Opciones guardadas.')
      const options = mocks.setDietChoices.mock.calls[0][2].options as Array<{ id: string; selected: boolean }>
      expect(options.find((o) => o.id === 'n-merluza')?.selected).toBe(true)
      expect(options.find((o) => o.id === 'n-pizza')?.selected).toBe(false)
      expect(options.find((o) => o.id === 'n-Salmón')?.selected).toBe(true)
      expect(screen.queryByText('Nueva · elige')).not.toBeInTheDocument()
      expect(localStorage.getItem('diets:choices:d1:confirmed')).toBe('1')
    })

    it('elegir lo nuevo quita su etiqueta', async () => {
      withPrevious()
      setup()
      await loaded()
      await userEvent.click(screen.getByRole('radio', { name: 'Faji-pizza' }))
      expect(screen.queryByText('Nueva · elige')).not.toBeInTheDocument()
      expect(screen.getByText(/Ya has elegido las nuevas/)).toBeInTheDocument()
    })

    it('si las opciones ya se confirmaron no se vuelve a proponer', async () => {
      withPrevious()
      localStorage.setItem('diets:choices:d1:confirmed', '1')
      setup()
      await loaded()
      expect(screen.queryByText(/ya están marcadas como en la dieta anterior/)).not.toBeInTheDocument()
      expect(screen.queryByText('Como en la dieta anterior')).not.toBeInTheDocument()
    })

    it('sin dieta anterior todo queda como hasta ahora', async () => {
      mocks.fetchDiet.mockResolvedValue({ data: NEXT, error: null })
      setup()
      await loaded()
      expect(screen.queryByText('Nueva · elige')).not.toBeInTheDocument()
      expect(screen.getByRole('radio', { name: 'Merluza' })).toBeChecked()
    })
  })
})
