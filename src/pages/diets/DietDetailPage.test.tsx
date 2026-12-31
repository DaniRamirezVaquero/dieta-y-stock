import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DietDetailPage } from './DietDetailPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDiet: vi.fn(),
  fetchDiets: vi.fn(),
  deleteDiet: vi.fn(),
  copyDietDays: vi.fn(),
  fetchDishes: vi.fn(),
}))

vi.mock('./DietSavedCard', () => ({ DietSavedCard: () => <p>Dieta guardada</p> }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  fetchDiet: mocks.fetchDiet,
  fetchDiets: mocks.fetchDiets,
  deleteDiet: mocks.deleteDiet,
  copyDietDays: mocks.copyDietDays,
}))

vi.mock('@/lib/dishes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dishes')>()),
  fetchDishes: mocks.fetchDishes,
}))

const item = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  dishId: null,
  foodId: 'f',
  name,
  amount: null,
  unitName: null,
  unitGrams: null,
  ...over,
})
const option = (id: string, name: string, items: unknown[]) => ({ id, name, description: null, items, itemGroups: [] })
// En estos tests todo está marcado salvo que se diga: allOptions = options.
const marked = <S extends { options: unknown[] }, D extends { slots: S[] }>(diet: D) => ({
  ...diet,
  slots: diet.slots.map((slot) => ({ allOptions: slot.options, ...slot })),
})

const DIET = {
  id: 'd1',
  name: 'Dieta de ejemplo',
  startsOn: '2026-11-03',
  firstMeal: 'dinner',
  rotationWeeks: 2,
  weekShifts: [],
  slots: [
    {
      id: 's1',
      meal: 'breakfast',
      week: null,
      weekday: null,
      isFree: false,
      options: [option('o1', 'Tostada', [item('i1', 'Pan integral', { amount: 1, unitName: 'tostada' })])],
    },
    {
      id: 's2',
      meal: 'lunch',
      week: 1,
      weekday: 1,
      isFree: false,
      options: [
        option('o2', 'Lentejas', [item('i2', 'Lentejas con verduras', { dishId: 'p1', foodId: null })]),
        option('o3', 'Salmón', [item('i3', 'Salmón con patatas', { dishId: 'p2', foodId: null })]),
      ],
    },
    { id: 's3', meal: 'lunch', week: 2, weekday: 6, isFree: true, options: [] },
  ],
}

function setup(search = '', state?: unknown) {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    membership: { householdId: 'h1', householdName: 'Casa', role: 'viewer', displayName: 'x' },
  })
  const router = createMemoryRouter(
    [
      { path: '/mas/dietas/:dietId', element: <DietDetailPage /> },
      { path: '/mas/dietas', element: <p>Lista de dietas</p> },
    ],
    { initialEntries: [{ pathname: '/mas/dietas/d1', search, state }] },
  )
  render(<RouterProvider router={router} />)
  return router
}

describe('DietDetailPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchDiets.mockResolvedValue({ data: [], error: null })
    mocks.fetchDishes.mockResolvedValue({ data: [], error: null })
  })

  it('recién guardada, enseña «Dieta guardada» y «Elegir opciones» deja de repetirse arriba', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: marked(DIET), error: null })
    setup('', { dietSaved: true })

    expect(await screen.findByText('Dieta guardada')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Elegir opciones' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar vigencia' })).toBeInTheDocument()
  })

  it('en una visita normal no sale la tarjeta', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: marked(DIET), error: null })
    setup()

    expect(await screen.findByRole('link', { name: 'Elegir opciones' })).toBeInTheDocument()
    expect(screen.queryByText('Dieta guardada')).not.toBeInTheDocument()
  })

  it('el café con leche no quita el enlace al plato de un desayuno de un solo plato', async () => {
    const items = [
      item('i1', 'Tortilla de claras', { dishId: 'p9', foodId: null }),
      item('drink-coffee:o9', 'Café'),
      item('drink-milk:o9', 'Leche', { amount: 150 }),
    ]
    const slots = [{ ...DIET.slots[0], options: [option('o9', 'Tortilla del domingo', items)] }]
    mocks.fetchDiet.mockResolvedValue({ data: marked({ ...DIET, slots }), error: null })
    setup()

    expect(await screen.findByRole('link', { name: 'Tortilla del domingo' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Tortilla de claras' })).not.toBeInTheDocument()
    expect(screen.getByText('Leche · 150 g')).toBeInTheDocument()
  })

  const NOTE = 'Las cantidades fijas son iguales para todos; la diferencia se ajusta en almuerzo y cena.'
  const breakfastWith = (items: unknown[]) =>
    marked({ ...DIET, slots: [{ ...DIET.slots[0], options: [option('o9', 'Desayuno de casa', items)] }] })

  it('con cantidades fijas en el desayuno, explica por qué es igual para todos', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: breakfastWith([item('i1', 'Pan', { amount: 60 })]), error: null })
    setup()

    expect(await screen.findByText(NOTE)).toBeInTheDocument()
  })

  it('sin cantidades fijas propias no sale la explicación', async () => {
    const items = [
      item('i1', 'Tortilla', { dishId: 'p9', foodId: null }),
      item('i2', 'Pan', { amount: 60, mainRole: 'carb' }),
      item('i3', 'Café'),
      item('drink-milk:o9', 'Leche', { amount: 150 }),
    ]
    mocks.fetchDiet.mockResolvedValue({ data: breakfastWith(items), error: null })
    setup()

    expect(await screen.findByRole('heading', { name: 'Desayuno' })).toBeInTheDocument()
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument()
  })

  it('marca «Sin elegir» el almuerzo o cena con varias opciones', async () => {
    const lunch = DIET.slots[1]
    mocks.fetchDiet.mockResolvedValue({ data: marked({ ...DIET, slots: [lunch] }), error: null })
    setup()

    expect(await screen.findByText('Sin elegir')).toBeInTheDocument()
    expect(screen.queryByText(/descartada/)).not.toBeInTheDocument()
  })

  it('las opciones propias marcadas no dejan la comida «Sin elegir»', async () => {
    const lunch = DIET.slots[1]
    const slots = [{ ...lunch, options: [lunch.options[0], { ...lunch.options[1], own: true }] }]
    mocks.fetchDiet.mockResolvedValue({ data: marked({ ...DIET, slots }), error: null })
    setup()

    expect(await screen.findByRole('link', { name: 'Salmón' })).toBeInTheDocument()
    expect(screen.queryByText('Sin elegir')).not.toBeInTheDocument()
  })

  it('ofrece elegir las opciones y dice cuántas están descartadas, sin darlas por pendientes', async () => {
    const lunch = DIET.slots[1]
    const slots = [{ ...lunch, options: lunch.options.slice(0, 1), allOptions: lunch.options }]
    mocks.fetchDiet.mockResolvedValue({ data: { ...DIET, slots }, error: null })
    setup()

    expect(await screen.findByRole('link', { name: 'Elegir opciones' })).toHaveAttribute('href', '/mas/dietas/d1/opciones')
    expect(screen.getByText('1 descartada')).toBeInTheDocument()
    expect(screen.queryByText('Sin elegir')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Salmón' })).not.toBeInTheDocument()
  })

  it('muestra la dieta con semanas, alternativas, comida libre y enlaces a los platos', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: marked(DIET), error: null })
    setup()

    expect(await screen.findByRole('heading', { name: 'Dieta de ejemplo' })).toBeInTheDocument()
    expect(screen.getByText('Desde 3 nov 2026 (cena) · 2 semanas')).toBeInTheDocument()
    expect(screen.getByText('Todos los días')).toBeInTheDocument()
    expect(screen.getByText('Pan integral · 1 tostada')).toBeInTheDocument()
    expect(screen.getByText('Semana 1')).toBeInTheDocument()
    expect(screen.getByText('Semana 2')).toBeInTheDocument()
    expect(screen.getByText('Comida libre')).toBeInTheDocument()
    expect(screen.getByText('o')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Lentejas' })).toHaveAttribute('href', '/mas/platos/p1')
    expect(screen.getByRole('link', { name: 'Salmón' })).toHaveAttribute('href', '/mas/platos/p2')
  })

  it('con un solo plato, el nombre de la opción es el enlace y no se repite debajo', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: marked(DIET), error: null })
    setup()
    await screen.findByRole('heading', { name: 'Dieta de ejemplo' })
    expect(screen.queryByText('Lentejas con verduras')).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Lentejas' })).toHaveLength(1)
  })

  it('una dieta de 3 semanas muestra las 3', async () => {
    const week = (n: number) => ({
      id: `w${n}`,
      meal: 'lunch',
      week: n,
      weekday: 1,
      isFree: false,
      options: [option(`ow${n}`, `Plato ${n}`, [item(`iw${n}`, `Plato ${n}`, { dishId: `p${n}`, foodId: null })])],
    })
    mocks.fetchDiet.mockResolvedValue({ data: marked({ ...DIET, rotationWeeks: 3, slots: [week(1), week(2), week(3)] }), error: null })
    setup()
    expect(await screen.findByText('Desde 3 nov 2026 (cena) · 3 semanas')).toBeInTheDocument()
    for (const n of [1, 2, 3]) expect(screen.getByRole('heading', { level: 3, name: `Semana ${n}` })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Plato 3' })).toHaveAttribute('href', '/mas/platos/p3')
  })

  it('si la opción empieza por un plato con su mismo nombre, no lo repite y deja el resto', async () => {
    const lead = option('o9', 'Pollo al curry', [
      item('i9', 'Pollo al curry', { dishId: 'p9', foodId: null }),
      item('i10', 'Manzana', { amount: 1, unitName: 'ud' }),
    ])
    const diet = { ...DIET, slots: [{ id: 's9', meal: 'dinner', week: null, weekday: null, isFree: false, options: [lead] }] }
    mocks.fetchDiet.mockResolvedValue({ data: marked(diet), error: null })
    setup()
    await screen.findByRole('heading', { name: 'Dieta de ejemplo' })
    expect(screen.getAllByText('Pollo al curry')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Pollo al curry' })).toHaveAttribute('href', '/mas/platos/p9')
    expect(screen.getByText('Manzana · 1 ud')).toBeInTheDocument()
  })

  it('usa días abreviados con el nombre completo para lectores de pantalla', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: marked(DIET), error: null })
    setup()
    await screen.findByRole('heading', { name: 'Dieta de ejemplo' })
    // Hay una fila «Lun» en la semana 1 y otra, sin almuerzo, en la 2.
    expect(screen.getAllByText('Lun')[0]).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getAllByText('Lunes')[0]).toHaveClass('sr-only')
  })

  it('títulos: comida en h2 y «Todos los días» o «Semana N» en h3', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: marked(DIET), error: null })
    setup()
    await screen.findByRole('heading', { name: 'Dieta de ejemplo' })
    expect(screen.getByRole('heading', { level: 2, name: 'Desayuno' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Todos los días' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Semana 1' })).toBeInTheDocument()
  })

  it('marca «Esta semana» solo en la dieta vigente', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-10T10:00:00'))
    try {
      mocks.fetchDiet.mockResolvedValue({ data: marked(DIET), error: null })
      mocks.fetchDiets.mockResolvedValue({ data: [{ ...DIET, slots: undefined }], error: null })
      setup()
      // La semana 1 empieza el lunes 2 de noviembre: el 10 ya es la semana 2.
      expect(await screen.findByText('Esta semana')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 3, name: /Semana 2/ })).toHaveTextContent('Esta semana')
      expect(screen.getByRole('heading', { level: 3, name: /Semana 1/ })).not.toHaveTextContent('Esta semana')
    } finally {
      vi.useRealTimers()
    }
  })

  it('si no es la vigente no marca ninguna semana', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: marked(DIET), error: null })
    mocks.fetchDiets.mockResolvedValue({
      data: [{ ...DIET, id: 'otra', startsOn: '2026-01-01' }, { ...DIET, startsOn: '2999-01-01' }],
      error: null,
    })
    setup()
    await screen.findByRole('heading', { name: 'Dieta de ejemplo' })
    expect(screen.queryByText('Esta semana')).not.toBeInTheDocument()
  })

  it('dice si la dieta ya no existe o no carga', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: null, error: null })
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta dieta ya no existe.')
  })

  it('avisa si falla la carga', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar la dieta')
  })

  it('borra y vuelve a la lista', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: marked(DIET), error: null })
    mocks.deleteDiet.mockResolvedValue({ data: null, error: null })
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Borrar dieta' }))
    await userEvent.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByText('Lista de dietas')).toBeInTheDocument()
    expect(mocks.deleteDiet).toHaveBeenCalledWith('d1')
  })

  it('muestra el error si no se puede borrar', async () => {
    mocks.fetchDiet.mockResolvedValue({ data: marked(DIET), error: null })
    mocks.deleteDiet.mockResolvedValue({ data: null, error: { message: 'No se ha podido borrar. Inténtalo de nuevo.' } })
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Borrar dieta' }))
    await userEvent.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido borrar')
  })
})

describe('DietDetailPage: «Copiar de…»', () => {
  const free = (meal: string, week: number, weekday: number) => ({
    id: `${meal}-${week}-${weekday}`,
    meal,
    week,
    weekday,
    isFree: true,
    options: [],
  })
  // La semana 2 no trae ni almuerzo ni cena el sábado.
  const gappy = marked({
    ...DIET,
    slots: [free('lunch', 1, 6), free('dinner', 1, 6), free('lunch', 2, 1), free('dinner', 2, 1)],
  })
  const filled = marked({ ...DIET, slots: [...gappy.slots, free('lunch', 2, 6), free('dinner', 2, 6)] })
  const SATURDAY = 'Copiar de otro día al sábado de la semana 2'

  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchDiets.mockResolvedValue({ data: [], error: null })
    mocks.fetchDishes.mockResolvedValue({ data: [], error: null })
    mocks.fetchDiet.mockResolvedValue({ data: gappy, error: null })
  })

  const lunchRow = async () => (await screen.findAllByRole('button', { name: SATURDAY }))[0]

  it('enseña los días sin la comida en cada sección', async () => {
    setup()
    expect(await screen.findAllByRole('button', { name: SATURDAY })).toHaveLength(2)
    expect(screen.getAllByText('Sin almuerzo').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Sin cena').length).toBeGreaterThan(0)
  })

  it('copia las comidas del día, recarga la dieta y lo cuenta', async () => {
    mocks.copyDietDays.mockResolvedValue({ data: 2, error: null })
    setup()
    await userEvent.click(await lunchRow())
    mocks.fetchDiet.mockResolvedValue({ data: filled, error: null })
    await userEvent.click(screen.getByRole('button', { name: 'Copiar' }))

    expect(mocks.copyDietDays).toHaveBeenCalledWith('h1', 'd1', [
      { meal: 'lunch', fromWeek: 1, fromWeekday: 6, toWeek: 2, toWeekday: 6 },
      { meal: 'dinner', fromWeek: 1, fromWeekday: 6, toWeek: 2, toWeekday: 6 },
    ])
    const done = await screen.findByText('Copiado al sábado de la semana 2: almuerzo y cena.')
    expect(done).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('button', { name: SATURDAY })).not.toBeInTheDocument()
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
  })

  it('si falla, deja el panel abierto con el motivo', async () => {
    mocks.copyDietDays.mockResolvedValue({ data: null, error: { message: 'No se ha podido copiar.' } })
    setup()
    await userEvent.click(await lunchRow())
    await userEvent.click(screen.getByRole('button', { name: 'Copiar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido copiar.')
    expect(screen.getByRole('button', { name: 'Copiar' })).toBeEnabled()
  })

  it('antes de copiar dice qué lleva el día de origen', async () => {
    const dinner = { ...free('dinner', 1, 6), isFree: false, options: [option('a', 'Crema', []), option('b', 'Salmón', [])] }
    mocks.fetchDiet.mockResolvedValue({
      data: marked({ ...DIET, slots: [free('lunch', 1, 6), dinner, free('lunch', 2, 1), free('dinner', 2, 1)] }),
      error: null,
    })
    setup()
    await userEvent.click(await lunchRow())
    expect(screen.getByRole('checkbox', { name: /^Almuerzo/ })).toHaveAccessibleName('Almuerzo Comida libre')
    expect(screen.getByRole('checkbox', { name: /^Cena/ })).toHaveAccessibleName('Cena Crema o Salmón')
  })

  it('mientras copia, los demás «Copiar de…» quedan desactivados', async () => {
    mocks.copyDietDays.mockReturnValue(new Promise(() => {}))
    setup()
    await userEvent.click(await lunchRow())
    await userEvent.click(screen.getByRole('button', { name: 'Copiar' }))
    expect(screen.getByRole('button', { name: SATURDAY })).toBeDisabled()
  })

  it('si el fallo es que el día ya se rellenó, relee la dieta y lo dice', async () => {
    mocks.copyDietDays.mockResolvedValue({ data: null, error: { message: 'No se ha podido copiar.' } })
    setup()
    await userEvent.click(await lunchRow())
    mocks.fetchDiet.mockResolvedValue({ data: filled, error: null })
    await userEvent.click(screen.getByRole('button', { name: 'Copiar' }))
    expect(await screen.findByText('El sábado de la semana 2 ya tenía almuerzo: no se ha copiado nada.')).toBeInTheDocument()
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: SATURDAY })).not.toBeInTheDocument()
  })

  it('si se copia pero no recarga, lo dice', async () => {
    mocks.copyDietDays.mockResolvedValue({ data: 2, error: null })
    setup()
    await userEvent.click(await lunchRow())
    mocks.fetchDiet.mockResolvedValue({ data: null, error: { message: 'boom' } })
    await userEvent.click(screen.getByRole('button', { name: 'Copiar' }))
    expect(await screen.findByText(/Recarga la pantalla para verlo/)).toBeInTheDocument()
  })

  it('al cancelar, el foco vuelve al botón de la fila', async () => {
    setup()
    await userEvent.click(await lunchRow())
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await lunchRow()).toHaveFocus()
  })

  it('el enlace de «Plan» abre el panel de ese día y quita el parámetro', async () => {
    const router = setup('?copiar=2-6')
    expect(await screen.findByRole('group', { name: 'Copiar al sábado de la semana 2' })).toBeInTheDocument()
    expect(router.state.location.search).toBe('')
  })

  it('un día que ya está completo no abre nada', async () => {
    const router = setup('?copiar=1-6')
    await screen.findByRole('heading', { name: 'Dieta de ejemplo' })
    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
  })
})
