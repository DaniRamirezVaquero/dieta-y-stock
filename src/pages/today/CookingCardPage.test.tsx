import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DAY, dayData, measurement } from '@/test/dayData'
import { LENTEJAS_CON_POLLO, SALMON_CON_PATATA, dishItem, option } from '@/test/dayFixtures'
import { CookingCardPage } from './CookingCardPage'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchDayData: vi.fn() }))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
}))

function setup(url: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Pantalla Hoy</p> },
      { path: '/ficha/:date/:meal', element: <CookingCardPage /> },
      { path: '/mas/alimentos/:foodId', element: <p>Ficha del alimento</p> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
  return router
}

// Almuerzo con dos opciones: la de la casa (lentejas) y un salmón que Laura elige para sí.
function withOwnLunch() {
  const base = dayData()
  const diet = base.dietsById.get('d1')!
  const lunch = diet.slots.find((item) => item.meal === 'lunch')!
  const salmon = option('Salmón para una', [dishItem(SALMON_CON_PATATA)])
  const options = [lunch.options[0], salmon]
  const withTwo = { ...diet, slots: diet.slots.map((item) => (item === lunch ? { ...lunch, options, allOptions: options } : item)) }
  return dayData({
    diets: [withTwo],
    dietsById: new Map([[withTwo.id, withTwo]]),
    plan: { choices: [], personChoices: [{ date: DAY, meal: 'lunch', userId: 'u2', optionId: salmon.id }], away: [], batches: [] },
  })
}

describe('CookingCardPage', () => {
  beforeEach(() => {
    localStorage.clear()
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchDayData.mockResolvedValue({ data: dayData(), error: null })
  })

  it('muestra el plato, los ingredientes sumados para los dos y los pasos', async () => {
    setup(`/ficha/${DAY}/lunch`)

    expect(await screen.findByRole('heading', { level: 1, name: 'Lentejas con pollo' })).toBeInTheDocument()
    expect(screen.getByText('Almuerzo · martes 3 nov · para los 2')).toBeInTheDocument()
    const ingredients = screen.getByRole('heading', { name: 'Ingredientes' }).closest('div') as HTMLElement
    expect(within(ingredients).getByText('Pechuga de pollo')).toBeInTheDocument()
    // Mejora 129 revisada: se ve solo la unidad; los gramos salen al tocarla, no junto a ella.
    expect(within(ingredients).queryByText(/160 g/)).not.toBeInTheDocument()
    await userEvent.click(within(ingredients).getByRole('button', { name: 'Ver gramos equivalentes: 2 ud' }))
    expect(within(ingredients).getByRole('tooltip')).toHaveTextContent('2 ud = 160 g')
    expect(within(ingredients).getByText('AOVE')).toBeInTheDocument()
    expect(screen.getByText('Sofríe la cebolla.')).toBeInTheDocument()
    expect(screen.getByText('Es una orientación: manda la pauta de tu nutricionista.')).toBeInTheDocument()
  })

  it('cada ingrediente enlaza a la ficha de su alimento y esta vuelve a la ficha del plato', async () => {
    const router = setup(`/ficha/${DAY}/lunch`)
    const ingredients = (await screen.findByRole('heading', { name: 'Ingredientes' })).closest('div') as HTMLElement

    await userEvent.click(within(ingredients).getByRole('link', { name: 'Pechuga de pollo' }))

    expect(router.state.location.pathname).toMatch(/^\/mas\/alimentos\/.+/)
    expect(router.state.location.state).toEqual({ back: { to: `/ficha/${DAY}/lunch`, label: 'Ficha' } })
  })

  it('la ficha avisa del envase abierto de un ingrediente', async () => {
    const opened = { id: 's1', foodId: 'f-pollo', dishId: null, location: 'fridge' as const, openedOn: '2026-01-01', listWeek: null, createdAt: '2026-01-01T10:00:00Z', quantity: 200 }
    const foods = dayData().foods.map((food) => (food.id === 'f-pollo' ? { ...food, openDays: 3 } : food))
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [opened], foods }), error: null })
    setup(`/ficha/${DAY}/lunch`)

    await screen.findByRole('heading', { level: 1, name: 'Lentejas con pollo' })
    expect(screen.getByText('Envase abierto de pechuga de pollo')).toBeInTheDocument()
    expect(screen.getByText(/^En la nevera · /)).toBeInTheDocument()
  })

  it('sin stock la ficha no lleva avisos', async () => {
    setup(`/ficha/${DAY}/lunch`)
    await screen.findByRole('heading', { level: 1, name: 'Lentejas con pollo' })
    expect(screen.queryByText(/Envase abierto/)).not.toBeInTheDocument()
  })

  const cooked = (quantity: number) => ({ id: 'p1', foodId: null, dishId: LENTEJAS_CON_POLLO.id, location: 'fridge' as const, openedOn: null, listWeek: null, createdAt: '2026-11-01T10:00:00Z', quantity })

  it('con raciones para todos dice que ya está hecho y la receta nace plegada', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [cooked(2)] }), error: null })
    setup(`/ficha/${DAY}/lunch`)

    expect(await screen.findByRole('link', { name: 'Ya está hecho: 2 raciones en la nevera' })).toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: 'Receta, por si lo cocinas de nuevo' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(toggle)
    expect(screen.getByText('Sofríe la cebolla.')).toBeInTheDocument()
  })

  it('si no llegan para todos lo dice y la receta sigue abierta', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [cooked(1)] }), error: null })
    setup(`/ficha/${DAY}/lunch`)

    expect(await screen.findByText('Hay 1 ración y coméis 2: no llega para todos')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Receta, por si lo cocinas de nuevo' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Ingredientes' })).toBeInTheDocument()
  })

  it('con la comida ya confirmada por todos no avisa de raciones', async () => {
    const logged = (userId: string) => ({ userId, status: 'eaten' as const, awaySize: null, macros: null })
    const confirmations = [{ date: DAY, meal: 'lunch' as const, missing: [], logs: [logged('u1'), logged('u2')] }]
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ stock: [cooked(2)], confirmations }), error: null })
    setup(`/ficha/${DAY}/lunch`)

    await screen.findByRole('heading', { name: 'Ingredientes' })
    expect(screen.queryByText(/Ya está hecho/)).not.toBeInTheDocument()
  })

  it('con opciones distintas enseña una ficha por opción, con quien la come', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: withOwnLunch(), error: null })
    setup(`/ficha/${DAY}/lunch`)

    expect(await screen.findByRole('heading', { level: 1, name: 'Almuerzo' })).toBeInTheDocument()
    expect(screen.getByText('martes 3 nov · para los 2')).toBeInTheDocument()
    const lentils = screen.getByRole('region', { name: 'Lentejas con pollo' })
    expect(within(lentils).getByText('Lentejas')).toBeInTheDocument()
    expect(within(lentils).queryByText('Salmón')).not.toBeInTheDocument()
    expect(within(lentils).queryByText('Laura')).not.toBeInTheDocument()
    const salmon = screen.getByRole('region', { name: 'Salmón para una' })
    expect(within(salmon).getByText('Salmón')).toBeInTheDocument()
    expect(within(salmon).queryByText('Daniel')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Cómo repartirlo' })).not.toBeInTheDocument()
  })

  it('si quien come en casa eligió algo sin receta, lo dice', async () => {
    const data = withOwnLunch()
    const diet = data.dietsById.get('d1')!
    const slots = diet.slots.map((item) => ({
      ...item,
      options: item.options.map((own) => (own.name === 'Salmón para una' ? { ...own, items: [] } : own)),
    }))
    const plain = { ...diet, slots }
    const away = [{ date: DAY, meal: 'lunch' as const, userId: 'u1' }]
    mocks.fetchDayData.mockResolvedValue({
      data: { ...data, diets: [plain], dietsById: new Map([[plain.id, plain]]), plan: { ...data.plan, away } },
      error: null,
    })
    setup(`/ficha/${DAY}/lunch`)

    expect(await screen.findByText('Esta comida no tiene receta.')).toBeInTheDocument()
  })

  it('quien come fuera en esa comida no cuenta para la ficha', async () => {
    const away = { date: DAY, meal: 'lunch' as const, userId: 'u2' }
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ plan: { personChoices: [], choices: [],away: [away], batches: [] } }), error: null })
    setup(`/ficha/${DAY}/lunch`)

    expect(await screen.findByText('Almuerzo · martes 3 nov · para 1')).toBeInTheDocument()
  })

  const unfold = async () => userEvent.click(await screen.findByRole('button', { name: 'Cómo repartirlo' }))
  const view = (name: 'Platos' | 'Cucharones') => screen.getByRole('button', { name })

  it('«Cómo repartirlo» llega plegado y sin dibujar nada hasta abrirlo', async () => {
    setup(`/ficha/${DAY}/dinner`)

    const toggle = await screen.findByRole('button', { name: 'Cómo repartirlo' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('img', { hidden: true, name: /^Plato de/ })).not.toBeInTheDocument()

    await userEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(view('Platos')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Sirve los platos a la vez y compáralos.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /^Plato de Daniel: \d+ % de salmón, \d+ % de patata/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /^Plato de Laura: / })).toBeInTheDocument()
  })

  it('un plato de cuchara abre en cucharones y el cambio de vista se recuerda', async () => {
    setup(`/ficha/${DAY}/lunch`)
    await unfold()

    expect(view('Cucharones')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Repite hasta terminar de servir.')).toBeInTheDocument()
    expect(screen.getAllByText(/^cucharón|cucharones$/).length).toBeGreaterThan(0)

    await userEvent.click(view('Platos'))

    expect(screen.getByRole('img', { name: /^Plato de Daniel/ })).toBeInTheDocument()
    expect(screen.queryByText('Repite hasta terminar de servir.')).not.toBeInTheDocument()
    expect(localStorage.getItem('taper:reparto:o-Lentejas con pollo')).toBe('plates')
  })

  it('el peso de la olla es opcional y, al escribirlo, da los gramos de cada uno', async () => {
    setup(`/ficha/${DAY}/dinner`)
    await unfold()
    await userEvent.click(view('Cucharones'))

    expect(screen.getByText('Opcional: si la pesas, te digo los gramos.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Gramos para cada uno' })).not.toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Peso de la comida cocinada, sin la olla (g)'), '1850')

    const rows = within(screen.getByRole('list', { name: 'Gramos para cada uno' })).getAllByRole('listitem')
    const grams = rows.map((row) => Number.parseInt((row.textContent ?? '').replace(/^\D+|\./g, ''), 10))
    expect(grams.reduce((sum, value) => sum + value, 0)).toBe(1850)
  })

  it('la ficha ordena ingredientes, pasos y reparto', async () => {
    setup(`/ficha/${DAY}/dinner`)

    await screen.findByRole('heading', { name: 'Cómo repartirlo' })
    const titles = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    expect(titles).toEqual(['Ingredientes', 'Pasos', 'Cómo repartirlo'])
  })

  it('con un solo comensal no hay reparto de la olla', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ measurements: [measurement('u1', 83, 22)] }), error: null })
    setup(`/ficha/${DAY}/dinner`)

    expect(await screen.findByText('Salmón con patata')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Cómo repartirlo' })).not.toBeInTheDocument()
    expect(screen.getByText(/para 1$/)).toBeInTheDocument()
  })

  it('un plato sin pasos lo dice', async () => {
    setup(`/ficha/${DAY}/dinner`)

    expect(await screen.findByText(/Este plato no tiene pasos./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Añadir pasos al plato' })).toHaveAttribute('href', '/mas/platos/d-salmon/editar')
  })

  it.each([
    ['/ficha/2026-02-30/lunch'],
    [`/ficha/${DAY}/brunch`],
  ])('los parámetros inválidos (%s) llevan a Hoy', async (url) => {
    setup(url)

    expect(await screen.findByText('Pantalla Hoy')).toBeInTheDocument()
    expect(mocks.fetchDayData).not.toHaveBeenCalled()
  })

  it('una comida sin plato no tiene receta', async () => {
    setup(`/ficha/${DAY}/breakfast`)

    expect(await screen.findByText('Esta comida no tiene receta.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Hoy/ })).toHaveAttribute('href', `/?dia=${DAY}`)
  })

  it('una comida que no está en el menú tampoco tiene receta', async () => {
    setup(`/ficha/${DAY}/mid_morning`)

    expect(await screen.findByText('Esta comida no tiene receta.')).toBeInTheDocument()
  })

  it('si nadie tiene objetivo lo explica', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ measurements: [] }), error: null })
    setup(`/ficha/${DAY}/lunch`)

    expect(await screen.findByText(/Falta el perfil o una medida/)).toBeInTheDocument()
  })

  it('si falla la carga muestra el error y permite reintentar', async () => {
    mocks.fetchDayData.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup(`/ficha/${DAY}/lunch`)

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido cargar la ficha.')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Lentejas con pollo' })).toBeInTheDocument()
  })
})
