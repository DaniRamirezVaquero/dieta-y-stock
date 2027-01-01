import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtraMeal, ExtraMealInput } from '@/lib/extraMeals'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { DAY, dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { ExtraMealPage } from './ExtraMealPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDayData: vi.fn(),
  fetchMealTimes: vi.fn(),
  saveExtraMeal: vi.fn(),
  estimateMeal: vi.fn(),
  searchMercadonaProducts: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: mocks.searchMercadonaProducts }))
vi.mock('@/lib/profiles', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/profiles')>()), fetchMealTimes: mocks.fetchMealTimes }))
vi.mock('@/lib/today', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/today')>()), fetchDayData: mocks.fetchDayData }))
vi.mock('@/lib/extraMealsApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/extraMealsApi')>()), saveExtraMeal: mocks.saveExtraMeal }))
vi.mock('@/lib/mealEstimate', async (importOriginal) => ({ ...(await importOriginal<object>()), estimateMeal: mocks.estimateMeal }))

// «Hoy» es el 4 de noviembre; DAY (el 3) es pasado y el 5, futuro.
const TODAY = '2026-11-04'
const FUTURE = '2026-11-05'

const as = (userId: 'u1' | 'u2') =>
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: userId } },
    membership: { householdId: 'h1', householdName: 'Casa', role: 'viewer', displayName: 'x' },
  })

function setup(search = `?fecha=${TODAY}`) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Pantalla Hoy</p> },
      { path: '/comida-puntual', element: <ExtraMealPage /> },
    ],
    { initialEntries: [`/comida-puntual${search}`] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const sent = (): ExtraMealInput => mocks.saveExtraMeal.mock.calls[0][1]
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Añadir comida' }))

// Elige un alimento de casa en el selector de una persona.
async function addFood(label: string, food: string) {
  await userEvent.click(screen.getByRole('button', { name: new RegExp(`^${label}`) }))
  await userEvent.click(await screen.findByRole('button', { name: food }))
}

const pending = (userId: string): ExtraMeal['people'][number] => ({
  userId,
  source: 'foods',
  items: [{ foodId: FOODS.pollo.id, grams: 150 }],
  macros: { kcal: 165, protein: 31, carbs: 0, fat: 3.6 },
  estimate: null,
  missing: [],
  confirmedAt: null,
})
const saved = (people = [pending('u1')], more: Partial<ExtraMeal> = {}): ExtraMeal => ({
  id: 'e1',
  date: TODAY,
  time: '16:30',
  name: 'Merienda de cumpleaños',
  away: false,
  createdBy: 'u1',
  people,
  ...more,
})

describe('ExtraMealForm', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => {
      mock.mockReset()
    })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${TODAY}T10:07:00`))
    as('u1')
    mocks.fetchDayData.mockResolvedValue({ data: dayData(), error: null })
    mocks.fetchMealTimes.mockResolvedValue({ data: DEFAULT_MEAL_TIMES, error: null })
    mocks.searchMercadonaProducts.mockResolvedValue({ data: [], error: null })
    mocks.saveExtraMeal.mockImplementation(async () => ({ data: { id: 'e1', missing: [], confirmed: false, confirmError: null }, error: null }))
    mocks.estimateMeal.mockResolvedValue({ data: { macros: { kcal: 410, protein: 5, carbs: 34, fat: 28 } }, error: null })
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  describe('vacío', () => {
    it('arranca en hoy, a la hora de ahora, «Solo yo», alimentos de casa y sin «Fuera»', async () => {
      setup()
      expect(await screen.findByRole('heading', { name: 'Nueva comida' })).toBeInTheDocument()
      expect(screen.getByLabelText('Fecha')).toHaveValue(TODAY)
      expect(screen.getByLabelText('Hora')).toHaveValue('10:05')
      expect(screen.getByRole('button', { name: 'Solo yo' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('switch', { name: 'Fuera de casa' })).toHaveAttribute('aria-checked', 'false')
      const dani = within(screen.getByRole('group', { name: 'Daniel' }))
      expect(dani.getByRole('button', { name: 'Alimentos de casa' })).toHaveAttribute('aria-pressed', 'true')
      expect(dani.getByText('Lo que añadas sale del stock al confirmar.')).toBeInTheDocument()
      expect(dani.getByText(/≈ 0 kcal/)).toBeInTheDocument()
      expect(dani.getByText(/Aún no hay nada/)).toBeInTheDocument()
    })

    it('dice entre qué comidas cae', async () => {
      setup()
      await screen.findByLabelText('Hora')
      fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '16:30' } })
      expect(screen.getByText('Va entre el almuerzo (14:30) y la merienda (18:00).')).toBeInTheDocument()
    })

    it('antes de la primera y después de la última, también lo dice', async () => {
      setup()
      await screen.findByLabelText('Hora')
      fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '06:00' } })
      expect(screen.getByText('Va antes del desayuno (8:00).')).toBeInTheDocument()
      fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '23:30' } })
      expect(screen.getByText('Va después de la cena (21:30).')).toBeInTheDocument()
    })

    it('guardar sin nada lo dice y no manda nada', async () => {
      setup()
      await screen.findByLabelText('Hora')
      await submit()
      expect(await screen.findByText('Añade al menos un alimento.')).toBeInTheDocument()
      expect(mocks.saveExtraMeal).not.toHaveBeenCalled()
    })

    it('el día que se ve manda: otra fecha, otro título y a mediodía', async () => {
      setup(`?fecha=${FUTURE}`)
      expect(await screen.findByLabelText('Fecha')).toHaveValue(FUTURE)
      expect(screen.getByLabelText('Hora')).toHaveValue('12:00')
      expect(screen.getByText('Jueves 5 de noviembre')).toBeInTheDocument()
    })
  })

  describe('con alimentos de casa', () => {
    it('añade, ajusta los gramos y guarda; vuelve a «Hoy»', async () => {
      setup()
      await screen.findByLabelText('Hora')
      await userEvent.type(screen.getByLabelText('Nombre (opcional)'), 'Merienda de cumpleaños')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      const grams = screen.getByRole('textbox', { name: 'Gramos de Pechuga de pollo' })
      await userEvent.clear(grams)
      await userEvent.type(grams, '150')
      expect(within(screen.getByRole('group', { name: 'Daniel' })).getByText(/≈ 165 kcal/)).toBeInTheDocument()

      await submit()
      await waitFor(() => expect(mocks.saveExtraMeal).toHaveBeenCalled())
      expect(sent()).toMatchObject({
        id: null,
        date: TODAY,
        name: 'Merienda de cumpleaños',
        away: false,
        people: [{ userId: 'u1', source: 'foods', items: [{ foodId: FOODS.pollo.id, grams: 150 }] }],
      })
      expect(await screen.findByText('Pantalla Hoy')).toBeInTheDocument()
    })

    it('«Quitar» saca la fila y un alimento ya puesto no se ofrece otra vez', async () => {
      setup()
      await screen.findByLabelText('Hora')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      await userEvent.click(screen.getByRole('button', { name: /^Añadir alimento/ }))
      expect(screen.queryByRole('button', { name: 'Pechuga de pollo' })).not.toBeInTheDocument()
      await userEvent.keyboard('{Escape}')
      await userEvent.click(screen.getByRole('button', { name: 'Quitar Pechuga de pollo' }))
      expect(screen.queryByRole('textbox', { name: 'Gramos de Pechuga de pollo' })).not.toBeInTheDocument()
    })

    it('unos gramos que no valen se marcan en su campo', async () => {
      setup()
      await screen.findByLabelText('Hora')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      const grams = screen.getByRole('textbox', { name: 'Gramos de Pechuga de pollo' })
      await userEvent.clear(grams)
      await userEvent.type(grams, 'mucho')
      await submit()
      expect(grams).toHaveAttribute('aria-invalid', 'true')
      expect(screen.getByRole('alert')).toHaveTextContent('Escribe unos gramos')
      expect(mocks.saveExtraMeal).not.toHaveBeenCalled()
    })

    it('enseña «Cómo queda tu día» y «Sale del stock» con lo que falta', async () => {
      setup()
      await screen.findByLabelText('Hora')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      expect(screen.getByRole('region', { name: 'Cómo queda tu día' })).toHaveTextContent('kcal')
      const stock = screen.getByRole('heading', { name: 'Sale del stock' }).closest('div')?.parentElement as HTMLElement
      expect(stock).toHaveTextContent('Falta 1')
      expect(stock).toHaveTextContent('Falta en casa: Pechuga de pollo.')
    })
  })

  describe('escribir qué comí', () => {
    async function toEstimate() {
      setup()
      await screen.findByLabelText('Hora')
      await userEvent.click(screen.getByRole('button', { name: 'Escribir qué comí' }))
    }

    it('enseña el bloque de la IA con «Normal» marcado y sin «Sale del stock»', async () => {
      await toEstimate()
      expect(screen.getByLabelText('¿Qué comiste?')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Calcular' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByText('Se estima: no sale nada del stock.')).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Sale del stock' })).not.toBeInTheDocument()
    })

    it('se puede guardar sin IA ni texto: el tamaño «a ojo» manda', async () => {
      await toEstimate()
      await submit()
      await waitFor(() => expect(mocks.saveExtraMeal).toHaveBeenCalled())
      expect(sent().people[0]).toMatchObject({ userId: 'u1', source: 'estimate', estimate: { text: null, source: 'sizes' } })
      expect(sent().people[0].macros?.kcal).toBeGreaterThan(0)
    })

    it('«Calcular» rellena las cifras y se guardan con lo escrito', async () => {
      await toEstimate()
      await userEvent.type(screen.getByLabelText('¿Qué comiste?'), 'Patatas fritas y chocolate')
      await userEvent.click(screen.getByRole('button', { name: 'Calcular' }))
      expect(await screen.findByRole('textbox', { name: 'Kcal de Daniel' })).toHaveValue('410')
      expect(screen.getByText('Estimado con Gemini · puedes corregirlo')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Volver a calcular' })).toBeInTheDocument()

      await submit()
      await waitFor(() => expect(mocks.saveExtraMeal).toHaveBeenCalled())
      expect(sent().people[0]).toMatchObject({
        source: 'estimate',
        estimate: { text: 'Patatas fritas y chocolate', source: 'google' },
        macros: { kcal: 410, protein: 5, carbs: 34, fat: 28 },
      })
    })

    it('sin cuota o sin respuesta: el aviso en rojo, «Copiar el prompt» y los tamaños siguen', async () => {
      mocks.estimateMeal.mockResolvedValue({ data: null, error: { message: 'Gemini no responde ahora.' } })
      await toEstimate()
      await userEvent.type(screen.getByLabelText('¿Qué comiste?'), 'Croquetas')
      await userEvent.click(screen.getByRole('button', { name: 'Calcular' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Gemini no responde ahora.')
      expect(screen.getByRole('button', { name: 'Copiar el prompt' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true')
      await submit()
      await waitFor(() => expect(mocks.saveExtraMeal).toHaveBeenCalled())
    })

    it('al volver a «Alimentos de casa» lo puesto allí se conserva', async () => {
      setup()
      await screen.findByLabelText('Hora')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      await userEvent.click(screen.getByRole('button', { name: 'Escribir qué comí' }))
      expect(screen.queryByRole('textbox', { name: 'Gramos de Pechuga de pollo' })).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Alimentos de casa' }))
      expect(screen.getByRole('textbox', { name: 'Gramos de Pechuga de pollo' })).toBeInTheDocument()
    })

    it('lo escrito sobrevive a un cierre de la app y vuelve en su persona', async () => {
      await toEstimate()
      await userEvent.type(screen.getByLabelText('¿Qué comiste?'), 'Menú del día')
      cleanup()
      setup()
      expect(await screen.findByLabelText('¿Qué comiste?')).toHaveValue('Menú del día')
    })
  })

  describe('para quién y fuera de casa', () => {
    it('«Daniel y Laura» pone una tarjeta por persona, cada una a su manera', async () => {
      setup()
      await screen.findByLabelText('Hora')
      await userEvent.click(screen.getByRole('button', { name: 'Daniel y Laura' }))
      const laura = screen.getByRole('group', { name: 'Laura' })
      await userEvent.click(within(laura).getByRole('button', { name: 'Escribir qué comió' }))
      expect(within(laura).getByLabelText('¿Qué comió Laura?')).toBeInTheDocument()
      await addFood('Añadir alimento', 'Pechuga de pollo')
      expect(screen.getByRole('group', { name: 'Daniel' })).toHaveTextContent('Pechuga de pollo')
      expect(screen.getByRole('heading', { name: 'Sale del stock' }).closest('div')?.parentElement).toHaveTextContent('Solo lo de Daniel')

      await submit()
      await waitFor(() => expect(mocks.saveExtraMeal).toHaveBeenCalled())
      expect(sent().people.map((person) => [person.userId, person.source])).toEqual([
        ['u1', 'foods'],
        ['u2', 'estimate'],
      ])
    })

    it('«Fuera de casa» quita el segmentado, deja solo escribir y guarda away', async () => {
      setup()
      await screen.findByLabelText('Hora')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      await userEvent.click(screen.getByRole('switch', { name: 'Fuera de casa' }))
      expect(screen.queryByRole('button', { name: 'Alimentos de casa' })).not.toBeInTheDocument()
      expect(screen.getByLabelText('¿Qué comiste?')).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Sale del stock' })).not.toBeInTheDocument()

      await submit()
      await waitFor(() => expect(mocks.saveExtraMeal).toHaveBeenCalled())
      expect(sent()).toMatchObject({ away: true, people: [{ source: 'estimate' }] })
    })

    it('«Tengo foto» abre los pasos de la app de Gemini y vuelve', async () => {
      setup()
      await screen.findByLabelText('Hora')
      await userEvent.click(screen.getByRole('switch', { name: 'Fuera de casa' }))
      await userEvent.click(screen.getByRole('button', { name: 'Tengo foto: usar la app de Gemini' }))
      expect(screen.getByText('1. Copia el prompt')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Volver' }))
      expect(screen.queryByText('1. Copia el prompt')).not.toBeInTheDocument()
    })
  })

  describe('fechas', () => {
    it('pasada con alimentos: avisa de que sale del stock ahora', async () => {
      setup(`?fecha=${DAY}`)
      await screen.findByLabelText('Hora')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      expect(screen.getByText('Es de un día pasado: se guarda como hecha y sale del stock ahora.')).toBeInTheDocument()
    })

    it('pasada con estimación: no sale nada del stock', async () => {
      setup(`?fecha=${DAY}`)
      await screen.findByLabelText('Hora')
      await userEvent.click(screen.getByRole('button', { name: 'Escribir qué comí' }))
      expect(screen.getByText('Es de un día pasado: se guarda como hecha y no sale nada del stock.')).toBeInTheDocument()
    })

    it('futura con alimentos: entra en la compra y no enseña «Sale del stock»', async () => {
      setup(`?fecha=${FUTURE}`)
      await screen.findByLabelText('Hora')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      expect(screen.getByText('Se apunta ese día y lo de casa entra en la lista de la compra.')).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Sale del stock' })).not.toBeInTheDocument()
    })

    it('hoy no lleva aviso', async () => {
      setup()
      await screen.findByLabelText('Hora')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      expect(screen.queryByText(/día pasado|Se apunta ese día/)).not.toBeInTheDocument()
    })

    it('una fecha que no vale se marca en su campo', async () => {
      setup()
      await screen.findByLabelText('Hora')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      await userEvent.clear(screen.getByLabelText('Fecha'))
      await submit()
      expect(await screen.findByText(/Esa fecha no vale/)).toBeInTheDocument()
      expect(screen.getByLabelText('Fecha')).toHaveAttribute('aria-invalid', 'true')
    })
  })

  describe('al guardar', () => {
    it('un fallo del servidor se dice y no se sale', async () => {
      mocks.saveExtraMeal.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar.' } })
      setup()
      await screen.findByLabelText('Hora')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      await submit()
      expect(await screen.findByText('No se ha podido guardar.')).toBeInTheDocument()
      expect(screen.queryByText('Pantalla Hoy')).not.toBeInTheDocument()
    })

    it('con fecha pasada y lo que faltaba en casa, lo dice y deja volver a «Hoy»', async () => {
      mocks.saveExtraMeal.mockResolvedValue({
        data: { id: 'e1', missing: [{ foodId: FOODS.pollo.id, quantity: 50, userId: 'u1' }], confirmed: true, confirmError: null },
        error: null,
      })
      setup(`?fecha=${DAY}`)
      await screen.findByLabelText('Hora')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      await submit()
      expect(await screen.findByText('Comida apuntada')).toBeInTheDocument()
      expect(screen.getByText(/Pechuga de pollo · 50 g/)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Volver a Hoy' })).toHaveAttribute('href', `/?dia=${DAY}`)
    })

    it('si se guardó pero no se pudo marcar como hecha, lo dice', async () => {
      mocks.saveExtraMeal.mockResolvedValue({
        data: { id: 'e1', missing: [], confirmed: false, confirmError: 'Se ha guardado, pero no se ha podido marcar como hecha. Confírmala desde «Hoy».' },
        error: null,
      })
      setup(`?fecha=${DAY}`)
      await screen.findByLabelText('Hora')
      await addFood('Añadir alimento', 'Pechuga de pollo')
      await submit()
      expect(await screen.findByText(/Se ha guardado, pero no se ha podido marcar como hecha/)).toBeInTheDocument()
    })

    it('«Cancelar» vuelve al día que se miraba, con su vista', async () => {
      setup(`?fecha=${DAY}&vista=casa`)
      await screen.findByLabelText('Hora')
      expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute('href', `/?dia=${DAY}&vista=casa`)
    })
  })

  describe('editar', () => {
    it('carga lo guardado y guarda con su id', async () => {
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ extraMeals: [saved()] }), error: null })
      setup(`?fecha=${TODAY}&editar=e1`)
      expect(await screen.findByRole('heading', { name: 'Editar comida' })).toBeInTheDocument()
      expect(screen.getByLabelText('Nombre (opcional)')).toHaveValue('Merienda de cumpleaños')
      expect(screen.getByLabelText('Hora')).toHaveValue('16:30')
      expect(screen.getByRole('textbox', { name: 'Gramos de Pechuga de pollo' })).toHaveValue('150')

      await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
      await waitFor(() => expect(mocks.saveExtraMeal).toHaveBeenCalled())
      expect(sent()).toMatchObject({ id: 'e1', name: 'Merienda de cumpleaños', time: '16:30' })
    })

    it('una estimada con cifras vuelve con sus cifras y su texto', async () => {
      const estimated = {
        ...pending('u1'),
        source: 'estimate' as const,
        items: [],
        estimate: { text: 'Cruasán y café', source: 'google' as const },
        macros: { kcal: 640, protein: 14, carbs: 62, fat: 36 },
      }
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ extraMeals: [saved([estimated])] }), error: null })
      setup(`?fecha=${TODAY}&editar=e1`)
      expect(await screen.findByLabelText('¿Qué comiste?')).toHaveValue('Cruasán y café')
      expect(screen.getByRole('textbox', { name: 'Kcal de Daniel' })).toHaveValue('640')
    })

    it('«Fuera» editada vuelve con el interruptor puesto', async () => {
      const estimated = { ...pending('u1'), source: 'estimate' as const, items: [], estimate: { text: 'Menú', source: 'sizes' as const }, macros: null }
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ extraMeals: [saved([estimated], { away: true })] }), error: null })
      setup(`?fecha=${TODAY}&editar=e1`)
      expect(await screen.findByRole('switch', { name: 'Fuera de casa' })).toHaveAttribute('aria-checked', 'true')
    })

    it('una ya confirmada no se edita: se dice y se vuelve', async () => {
      mocks.fetchDayData.mockResolvedValue({ data: dayData({ extraMeals: [saved([{ ...pending('u1'), confirmedAt: '2026-11-04T09:00:00Z' }])] }), error: null })
      setup(`?fecha=${TODAY}&editar=e1`)
      expect(await screen.findByText(/Alguien ya la ha confirmado/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument()
    })

    it('una que ya no existe se dice', async () => {
      setup(`?fecha=${TODAY}&editar=nada`)
      expect(await screen.findByText(/Esa comida ya no está/)).toBeInTheDocument()
    })
  })

  it('si el día no carga, se puede reintentar', async () => {
    mocks.fetchDayData.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { name: 'Nueva comida' })).toBeInTheDocument()
  })

  it('con una sola persona en la casa no se pregunta «Para quién»', async () => {
    mocks.fetchDayData.mockResolvedValue({ data: dayData({ members: [dayData().members[0]] }), error: null })
    setup()
    await screen.findByLabelText('Hora')
    expect(screen.queryByRole('heading', { name: 'Para quién' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Daniel' })).getByLabelText(/Añadir alimento/)).toBeInTheDocument()
  })

  it('a la hora de una comida pendiente avisa de que se suma y deja sustituirla (#324)', async () => {
    setup(`?fecha=${DAY}`)

    fireEvent.change(await screen.findByLabelText('Hora'), { target: { value: DEFAULT_MEAL_TIMES.workday.snack.slice(0, 5) } })

    expect(screen.getByText(/A esa hora tienes la merienda .*Esto se suma\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Es en lugar de la merienda' })).toHaveAttribute('href', `/comida/${DAY}/snack?como=otra&para=u1`)

    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '03:00' } })
    expect(screen.queryByText(/Esto se suma/)).not.toBeInTheDocument()
  })

  it('en una comida futura solo avisa, sin botón', async () => {
    setup(`?fecha=${FUTURE}`)

    fireEvent.change(await screen.findByLabelText('Hora'), { target: { value: DEFAULT_MEAL_TIMES.workday.snack.slice(0, 5) } })

    expect(await screen.findByText(/Esto se suma/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Es en lugar/ })).not.toBeInTheDocument()
  })
})
