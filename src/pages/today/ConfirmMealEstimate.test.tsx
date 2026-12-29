import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_DRAFT } from '@/lib/mealEstimateDraft'
import { draftKey, loadDraft, saveDraft } from '@/lib/mealEstimateStore'
import type { MealLog } from '@/lib/mealLogs'
import { choose, chooseSize, chosen } from '@/test/confirmChoice'
import { DAY, dayData } from '@/test/dayData'
import { ConfirmMealPage } from './ConfirmMealPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchDayData: vi.fn(),
  confirmMeal: vi.fn(),
  replaceMealConfirmation: vi.fn(),
  fetchBatchPlan: vi.fn(),
  estimateMeal: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
}))
vi.mock('@/lib/mealLogs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealLogs')>()),
  confirmMeal: mocks.confirmMeal,
  replaceMealConfirmation: mocks.replaceMealConfirmation,
}))
vi.mock('@/lib/plan', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/plan')>()),
  fetchBatchPlan: mocks.fetchBatchPlan,
}))
vi.mock('@/lib/mealEstimate', async (importOriginal) => ({ ...(await importOriginal<object>()), estimateMeal: mocks.estimateMeal }))

function setup(url: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Pantalla Hoy</p> },
      { path: '/comida/:date/:meal', element: <ConfirmMealPage /> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const sentLogs = (mock = mocks.confirmMeal) => mock.mock.calls[0][1].logs as MealLog[]
const macros = { kcal: 1640, protein: 68, carbs: 142, fat: 86 }

// Daniel (u1) y Laura (u2) en el almuerzo; con ?para=u1 se pregunta solo por Daniel.
describe('ConfirmMealPage · comer fuera con estimación', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.fetchDayData.mockResolvedValue({ data: dayData(), error: null })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
    mocks.replaceMealConfirmation.mockResolvedValue({ data: [], error: null })
    mocks.estimateMeal.mockResolvedValue({ data: { macros }, error: null })
  })

  it('«Fuera» enseña «¿Qué comió Laura?» y confirmar con una estimación manda texto, origen y macros', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await choose(user, 'Laura', 'away')
    await user.type(await screen.findByRole('textbox', { name: '¿Qué comió Laura?' }), 'Menú del día')
    await user.click(screen.getByRole('button', { name: 'Calcular' }))
    expect(await screen.findByRole('textbox', { name: 'Kcal de Laura' })).toHaveValue('1640')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))

    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentLogs()[1]).toMatchObject({
      userId: 'u2',
      status: 'away',
      awaySize: 'normal',
      macros,
      estimate: { text: 'Menú del día', source: 'google' },
    })
    expect(sentLogs()[0]).not.toHaveProperty('estimate')
  })

  it('«Fuera» sin estimación sigue como hoy: tamaño y macros del plan, sin estimate', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await choose(user, 'Laura', 'away')
    await chooseSize(user, 'Laura', 'heavy')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentLogs()[1]).toMatchObject({ status: 'away', awaySize: 'heavy' })
    expect(sentLogs()[1]).not.toHaveProperty('estimate')
  })

  it('con texto pero sin cifras guarda los tamaños con el texto', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await choose(user, 'Laura', 'away')
    await user.type(await screen.findByRole('textbox', { name: '¿Qué comió Laura?' }), 'Picoteo')
    await chooseSize(user, 'Laura', 'light')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentLogs()[1]).toMatchObject({ awaySize: 'light', estimate: { text: 'Picoteo', source: 'sizes' } })
  })

  it('con solo las kcal a mano, los macros salen del plan y el origen es «manual»', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await choose(user, 'Laura', 'away')
    await user.click(await screen.findByRole('button', { name: 'Escribir las kcal' }))
    await user.type(screen.getByRole('textbox', { name: 'Kcal de Laura' }), '650')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    const log = sentLogs()[1]
    expect(log.macros?.kcal).toBe(650)
    expect(log.macros?.protein).toBeGreaterThan(0)
    expect(log.estimate).toEqual({ text: null, source: 'manual' })
  })

  it('si Gemini falla, confirmar sigue funcionando con los tamaños', async () => {
    mocks.estimateMeal.mockResolvedValue({ data: null, error: { message: 'Gemini no responde ahora.' } })
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch`)
    await choose(user, 'Laura', 'away')
    await user.type(await screen.findByRole('textbox', { name: '¿Qué comió Laura?' }), 'Ensalada')
    await user.click(screen.getByRole('button', { name: 'Calcular' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Gemini no responde')
    await user.click(screen.getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(sentLogs()[1]).toMatchObject({ status: 'away', awaySize: 'normal', estimate: { text: 'Ensalada', source: 'sizes' } })
  })

  it('las kcal de la cabecera siguen a la estimación', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch?para=u1`)
    await choose(user, 'Daniel', 'away')
    await user.type(await screen.findByRole('textbox', { name: '¿Qué comiste?' }), 'Menú')
    await user.click(screen.getByRole('button', { name: 'Calcular' }))
    expect(await screen.findByText('1.640')).toBeInTheDocument()
  })

  it('el borrador sobrevive a cerrar la pantalla: vuelve con «Fuera», el texto y las cifras', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch?para=u1`)
    await choose(user, 'Daniel', 'away')
    await user.type(await screen.findByRole('textbox', { name: '¿Qué comiste?' }), 'Menú')
    await user.click(screen.getByRole('button', { name: 'Calcular' }))
    await screen.findByRole('textbox', { name: 'Kcal de Daniel' })
    cleanup()

    setup(`/comida/${DAY}/lunch?para=u1`)
    expect(await chosen('Daniel')).toBe('away')
    expect(await screen.findByRole('textbox', { name: '¿Qué comiste?' })).toHaveValue('Menú')
    expect(screen.getByRole('textbox', { name: 'Kcal de Daniel' })).toHaveValue('1640')
  })

  it('quien deja «Fuera» sin confirmar no vuelve a «Fuera» al reabrir: su borrador se borra', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch?para=u1`)
    await choose(user, 'Daniel', 'away')
    await user.type(await screen.findByRole('textbox', { name: '¿Qué comiste?' }), 'Menú')
    expect(loadDraft(draftKey('u1', DAY, 'lunch'))?.text).toBe('Menú')
    await choose(user, 'Daniel', 'eaten')
    expect(loadDraft(draftKey('u1', DAY, 'lunch'))).toBeNull()
  })

  it('un borrador con el panel de la app de Gemini abierto lo restaura abierto', async () => {
    saveDraft(draftKey('u1', DAY, 'lunch'), { ...EMPTY_DRAFT, text: 'Arroz', panel: true })
    setup(`/comida/${DAY}/lunch?para=u1`)
    expect(await chosen('Daniel')).toBe('away')
    expect(await screen.findByText('3. Pega aquí su respuesta')).toBeInTheDocument()
  })

  it('el borrador se borra al confirmar', async () => {
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch?para=u1`)
    await choose(user, 'Daniel', 'away')
    await user.type(await screen.findByRole('textbox', { name: '¿Qué comiste?' }), 'Menú')
    expect(loadDraft(draftKey('u1', DAY, 'lunch'))?.text).toBe('Menú')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalled())
    expect(loadDraft(draftKey('u1', DAY, 'lunch'))).toBeNull()
  })

  it('un borrador de hace más de 2 días se ignora', async () => {
    saveDraft(draftKey('u1', DAY, 'lunch'), { ...EMPTY_DRAFT, text: 'Viejo' }, Date.now() - 3 * 24 * 60 * 60 * 1000)
    setup(`/comida/${DAY}/lunch?para=u1`)
    expect(await chosen('Daniel')).toBe('eaten')
    expect(loadDraft(draftKey('u1', DAY, 'lunch'))).toBeNull()
  })

  it('editar recupera el texto y las cifras guardadas y las manda de nuevo', async () => {
    const saved: MealLog = {
      userId: 'u1',
      status: 'away',
      awaySize: 'normal',
      macros: { kcal: 650, protein: 41, carbs: 72, fat: 21 },
      estimate: { text: 'Poke de salmón', source: 'manual' },
    }
    mocks.fetchDayData.mockResolvedValue({
      data: dayData({ confirmations: [{ date: DAY, meal: 'lunch', missing: [], logs: [saved] }] }),
      error: null,
    })
    const user = userEvent.setup()
    setup(`/comida/${DAY}/lunch?para=u1&editar=1`)
    expect(await screen.findByRole('textbox', { name: '¿Qué comiste?' })).toHaveValue('Poke de salmón')
    expect(screen.getByRole('textbox', { name: 'Kcal de Daniel' })).toHaveValue('650')
    expect(screen.getByRole('textbox', { name: 'Grasa en gramos de Daniel' })).toHaveValue('21')
    // Guardar sin tocar nada no manda nada (issue 298): se añade un apunte para ver lo que se manda.
    await user.type(screen.getByRole('textbox', { name: '¿Qué comiste?' }), ' sin arroz')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(mocks.replaceMealConfirmation).toHaveBeenCalled())
    expect(sentLogs(mocks.replaceMealConfirmation)[0]).toMatchObject({
      macros: saved.macros,
      estimate: { text: 'Poke de salmón sin arroz', source: 'manual' },
    })
  })
})
