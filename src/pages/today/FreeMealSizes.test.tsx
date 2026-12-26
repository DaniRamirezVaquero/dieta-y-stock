import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { formatDecimal } from '@/lib/decimal'
import { freeMealMacros } from '@/lib/freeMeal'
import type { MealConfirmation, MealLog } from '@/lib/mealLogs'
import { DANIEL_PROFILE, DAY, dayData } from '@/test/dayData'
import { FOODS, foodItem, makeDiet, option, slot } from '@/test/dayFixtures'
import { FreeMealSizes } from './FreeMealSizes'

const mocks = vi.hoisted(() => ({
  confirmMeal: vi.fn(),
  replaceMealConfirmation: vi.fn(),
  undoMealConfirmation: vi.fn(),
  estimateMeal: vi.fn(),
}))
vi.mock('@/lib/mealEstimate', async (importOriginal) => ({ ...(await importOriginal<object>()), estimateMeal: mocks.estimateMeal }))
vi.mock('@/lib/mealLogs', async (importOriginal) => ({ ...(await importOriginal<object>()), ...mocks }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const diet = makeDiet('d1', '2026-10-26', [
  slot('breakfast', [option('Tostadas', [foodItem(FOODS.pan, 2, { name: 'tostada', grams: 30 })])]),
  slot('dinner', [], { isFree: true }),
])
const build = (extra = {}) => buildDayView(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), ...extra }), DAY)
const day = build()
const EVENING = new Date(`${DAY}T22:00:00`)

const logOf = (userId: string, status: MealLog['status'], awaySize: MealLog['awaySize'] = null): MealLog => ({
  userId,
  status,
  awaySize,
  macros: { kcal: 900, protein: 40, carbs: 90, fat: 35 },
})
const confirmationOf = (...logs: MealLog[]): MealConfirmation => ({ date: DAY, meal: 'dinner', missing: [], logs })

function show(options: { view?: typeof day; mine?: boolean; confirmation?: MealConfirmation; now?: Date; onChanged?: () => void } = {}) {
  const view = options.view ?? day
  const mine = options.mine ?? true
  return render(
    <FreeMealSizes
      entry={view.menu.find((item) => item.meal === 'dinner')!}
      menu={view.menu}
      people={mine ? view.people.slice(0, 1) : view.people}
      mine={mine}
      confirmation={options.confirmation}
      date={DAY}
      now={options.now ?? EVENING}
      times={DEFAULT_MEAL_TIMES}
      householdId="h1"
      onChanged={options.onChanged ?? vi.fn()}
    />,
  )
}

const ok = { data: [], error: null }
const ESTIMATED = { kcal: 1120, protein: 44, carbs: 150, fat: 38 }

// Las píldoras de tamaño; el panel de cada persona también es un grupo, con su nombre.
const PILLS = /^Cómo fue/

describe('FreeMealSizes', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    mocks.estimateMeal.mockResolvedValue({ data: { macros: ESTIMATED }, error: null })
    mocks.confirmMeal.mockResolvedValue(ok)
    mocks.replaceMealConfirmation.mockResolvedValue(ok)
    mocks.undoMealConfirmation.mockResolvedValue({ data: null, error: null })
  })

  it('sin registro, «Normal» está elegida y las kcal son su parte del objetivo', () => {
    show()
    expect(screen.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true')
    const kcal = freeMealMacros(day.people[0], 'dinner', day.menu, 'normal')!.kcal
    expect(screen.getByText(`≈ ${formatDecimal(kcal, 0)} kcal`)).toBeInTheDocument()
    expect(screen.getByText('Sin marcar cuenta como normal.')).toBeInTheDocument()
  })

  it('«Copiosa» guarda un registro free con los macros escalados y recarga', async () => {
    const onChanged = vi.fn()
    show({ onChanged })
    await userEvent.click(screen.getByRole('button', { name: 'Copiosa' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: 'Copiosa' })).toHaveAttribute('aria-pressed', 'true')
    expect(mocks.confirmMeal).toHaveBeenCalledWith('h1', {
      date: DAY,
      meal: 'dinner',
      logs: [
        {
          userId: 'u1',
          status: 'free',
          awaySize: 'heavy',
          macros: freeMealMacros(day.people[0], 'dinner', day.menu, 'heavy'),
          fromPot: false,
        },
      ],
      lines: [],
      cooked: null,
    })
  })

  it('con una marca, otro tamaño cambia el registro', async () => {
    show({ confirmation: confirmationOf(logOf('u1', 'free', 'heavy')) })
    expect(screen.getByRole('button', { name: 'Copiosa' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Ligera' }))
    await waitFor(() => expect(mocks.replaceMealConfirmation).toHaveBeenCalled())
    expect(mocks.replaceMealConfirmation.mock.calls[0][1].logs[0]).toMatchObject({ status: 'free', awaySize: 'light' })
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
  })

  it('con una marca, «Normal» la deshace', async () => {
    show({ confirmation: confirmationOf(logOf('u1', 'free', 'heavy')) })
    await userEvent.click(screen.getByRole('button', { name: 'Normal' }))
    await waitFor(() => expect(mocks.undoMealConfirmation).toHaveBeenCalledWith('h1', DAY, 'dinner', 'u1'))
  })

  it('si falla, enseña el error y vuelve «Normal»', async () => {
    mocks.confirmMeal.mockResolvedValue({ data: null, error: new Error('No se pudo guardar.') })
    show()
    await userEvent.click(screen.getByRole('button', { name: 'Copiosa' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar.')
    expect(screen.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('antes de su hora no hay píldoras', () => {
    show({ now: new Date(`${DAY}T20:00:00`) })
    expect(screen.queryByRole('group', { name: PILLS })).toBeNull()
  })

  it('con varias personas, un grupo por persona y cada uno guarda lo suyo', async () => {
    show({ mine: false })
    expect(screen.getAllByRole('group', { name: PILLS })).toHaveLength(2)
    expect(screen.getByRole('group', { name: 'Cómo fue la cena libre de Laura' })).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: 'Copiosa' })[1])
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(mocks.confirmMeal.mock.calls[0][1].logs).toHaveLength(1)
    expect(mocks.confirmMeal.mock.calls[0][1].logs[0].userId).toBe('u2')
  })

  it('quien tiene otro registro en la libre no tiene píldoras', () => {
    show({ mine: false, confirmation: confirmationOf(logOf('u1', 'eaten')) })
    expect(screen.getAllByRole('group', { name: PILLS })).toHaveLength(1)
    expect(screen.getByRole('group', { name: 'Cómo fue la cena libre de Laura' })).toBeInTheDocument()
  })

  it('sin objetivo dice «Sin objetivo» y guarda sin macros', async () => {
    const sinMedida = build({ profiles: [DANIEL_PROFILE] })
    show({ view: sinMedida, mine: false })
    expect(screen.getByText('Sin objetivo')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: 'Copiosa' })[1])
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(mocks.confirmMeal.mock.calls[0][1].logs[0]).toMatchObject({ userId: 'u2', macros: null })
  })

  it('pasados 7 días solo enseña lo marcado, sin píldoras', () => {
    show({ now: new Date('2026-11-12T10:00:00'), confirmation: confirmationOf(logOf('u1', 'free', 'heavy')) })
    expect(screen.queryByRole('group', { name: PILLS })).toBeNull()
    expect(screen.getByText(/libre \(copiosa\)/i)).toBeInTheDocument()
  })

  describe('con estimación escrita', () => {
    const estimated: MealLog = {
      userId: 'u1',
      status: 'free',
      awaySize: 'normal',
      macros: ESTIMATED,
      estimate: { text: 'Dos raciones de pizza', source: 'google' },
    }

    async function calculate() {
      await userEvent.type(screen.getByRole('textbox', { name: 'Qué comió Daniel' }), 'Dos raciones de pizza')
      await userEvent.click(screen.getByRole('button', { name: 'Calcular' }))
      await screen.findByRole('textbox', { name: 'Kcal de Daniel' })
    }

    it('calcular no guarda: sale «Confirmar» y las kcal de la cabecera son las estimadas', async () => {
      show()
      await calculate()
      expect(mocks.confirmMeal).not.toHaveBeenCalled()
      expect(screen.getByText('≈ 1.120 kcal')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Confirmar' })).toBeInTheDocument()
    })

    it('«Confirmar» confirma la libre con tamaño normal, las cifras y el texto', async () => {
      const onChanged = vi.fn()
      show({ onChanged })
      await calculate()
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
      await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
      expect(mocks.confirmMeal.mock.calls[0][1].logs).toEqual([
        {
          userId: 'u1',
          status: 'free',
          awaySize: 'normal',
          macros: ESTIMATED,
          fromPot: false,
          estimate: { text: 'Dos raciones de pizza', source: 'google' },
        },
      ])
      await waitFor(() => expect(onChanged).toHaveBeenCalled())
    })

    it('con una estimación guardada enseña sus cifras, sin «Confirmar» y con los tamaños sin elegir', () => {
      show({ confirmation: confirmationOf(estimated) })
      expect(screen.getByRole('textbox', { name: 'Kcal de Daniel' })).toHaveValue('1120')
      expect(screen.getByRole('textbox', { name: 'Qué comió Daniel' })).toHaveValue('Dos raciones de pizza')
      expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'false')
    })

    it('corregir una cifra guardada saca «Confirmar» y reemplaza con origen «a mano»', async () => {
      show({ confirmation: confirmationOf(estimated) })
      await userEvent.type(screen.getByRole('textbox', { name: 'Grasa en gramos de Daniel' }), '1')
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
      await waitFor(() => expect(mocks.replaceMealConfirmation).toHaveBeenCalled())
      expect(mocks.replaceMealConfirmation.mock.calls[0][1].logs[0]).toMatchObject({
        macros: { fat: 381 },
        estimate: { source: 'manual' },
      })
    })

    it('elegir «Normal» con una estimación guardada la deshace', async () => {
      show({ confirmation: confirmationOf(estimated) })
      await userEvent.click(screen.getByRole('button', { name: 'Normal' }))
      await waitFor(() => expect(mocks.undoMealConfirmation).toHaveBeenCalledWith('h1', DAY, 'dinner', 'u1'))
    })

    it('elegir «Copiosa» con una estimación guardada la cambia a tamaños y conserva el texto', async () => {
      show({ confirmation: confirmationOf(estimated) })
      await userEvent.click(screen.getByRole('button', { name: 'Copiosa' }))
      await waitFor(() => expect(mocks.replaceMealConfirmation).toHaveBeenCalled())
      expect(mocks.replaceMealConfirmation.mock.calls[0][1].logs[0]).toMatchObject({
        awaySize: 'heavy',
        estimate: { text: 'Dos raciones de pizza', source: 'sizes' },
      })
    })

    it('lo escrito sin guardar se restaura al volver, y se borra al guardar', async () => {
      const first = show()
      await userEvent.type(screen.getByRole('textbox', { name: 'Qué comió Daniel' }), 'Pizza')
      first.unmount()
      show()
      expect(screen.getByRole('textbox', { name: 'Qué comió Daniel' })).toHaveValue('Pizza')
      await userEvent.click(screen.getByRole('button', { name: 'Calcular' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Confirmar' }))
      await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
      expect(localStorage.length).toBe(0)
    })

    it('si guardar falla, enseña el error y no borra lo escrito', async () => {
      mocks.confirmMeal.mockResolvedValue({ data: null, error: new Error('No se pudo guardar.') })
      show()
      await calculate()
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
      expect(await screen.findByText('No se pudo guardar.')).toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: 'Kcal de Daniel' })).toHaveValue('1120')
    })

    it('pasados 7 días muestra lo apuntado como estimado, con lo escrito debajo', () => {
      show({ now: new Date('2026-11-12T10:00:00'), confirmation: confirmationOf(estimated) })
      expect(screen.getByText('Libre')).toBeInTheDocument()
      expect(screen.getByText('1.120 kcal estimadas')).toBeInTheDocument()
      expect(screen.getByText('Dos raciones de pizza')).toBeInTheDocument()
    })
  })
})
