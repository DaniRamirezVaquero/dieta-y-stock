import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { choose, expandStock, rowAction } from '@/test/confirmChoice'
import { DAY, dayData } from '@/test/dayData'
import { ConfirmMealPage } from './ConfirmMealPage'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchDayData: vi.fn(), confirmMeal: vi.fn() }))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/today', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/today')>()),
  fetchDayData: mocks.fetchDayData,
}))
vi.mock('@/lib/mealLogs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealLogs')>()),
  confirmMeal: mocks.confirmMeal,
}))

function setup(query = '') {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Pantalla Hoy</p> },
      { path: '/comida/:date/:meal', element: <ConfirmMealPage /> },
    ],
    { initialEntries: [`/comida/${DAY}/lunch${query}`] },
  )
  render(<RouterProvider router={router} />)
}

const card = (name: string) => screen.getByRole('group', { name })
const header = (name: string) => within(card(name)).getByRole('button', { name })
const open = (name: string) => header(name).getAttribute('aria-expanded') === 'true'
const ready = () => screen.findByRole('group', { name: 'Daniel' })
// El campo está aunque su tarjeta esté plegada (sigue montado, fuera del árbol de accesibilidad).
const pollo = (name: string) => screen.getByLabelText(`Pechuga de pollo · ${name}`, { selector: 'input' })
const retype = async (user: UserEvent, field: HTMLElement, text: string) => {
  await user.clear(field)
  await user.type(field, text)
}
const confirm = (user: UserEvent) => user.click(screen.getByRole('button', { name: /^Confirmar/ }))

describe('ConfirmMealPage · tarjetas plegables (#361)', () => {
  afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.useRealTimers()
  })
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-04T10:00:00'))
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u1' } }, membership: { householdId: 'h1' } })
    mocks.fetchDayData.mockResolvedValue({ data: dayData(), error: null })
    mocks.confirmMeal.mockResolvedValue({ data: [], error: null })
  })

  it('abre la de quien mira y pliega las demás con su resumen', async () => {
    setup()
    await ready()
    expect(open('Daniel')).toBe(true)
    expect(open('Laura')).toBe(false)
    expect(card('Laura')).toHaveTextContent('Comió lo del plan')
    expect(card('Laura')).toHaveTextContent(/Pechuga de pollo \d+\sg/)
  })

  it('si quien mira no está entre las preguntadas abre la primera', async () => {
    mocks.useAuth.mockReturnValue({ status: 'signedIn', session: { user: { id: 'u9' } }, membership: { householdId: 'h1' } })
    setup()
    await ready()
    expect(open('Daniel')).toBe(true)
    expect(open('Laura')).toBe(false)
  })

  it('con una sola persona no hay pliegue', async () => {
    setup('?para=yo')
    await ready()
    expect(within(card('Daniel')).queryByRole('button', { name: 'Daniel' })).not.toBeInTheDocument()
  })

  it('el resumen cuenta los cambios y sigue lo que se edita', async () => {
    const user = userEvent.setup()
    setup()
    await ready()
    await user.click(header('Laura'))
    await retype(user, pollo('Laura'), '333')
    await user.click(header('Laura'))
    expect(card('Laura')).toHaveTextContent('Comió · 1 cambio')
    expect(card('Laura')).toHaveTextContent(/Pechuga de pollo 333\sg/)

    await user.click(header('Laura'))
    await rowAction(user, 'Pechuga de pollo · Laura', 'Quitar')
    await user.click(header('Laura'))
    expect(card('Laura')).toHaveTextContent('Comió · 1 cambio')
    expect(card('Laura')).not.toHaveTextContent('Pechuga de pollo 333')
  })

  it.each([
    ['away', 'Fuera · normal'],
    ['skipped', 'Se la saltó'],
    ['other', 'Falta decir qué comió.'],
  ] as const)('plegada con %s lo dice', async (choice, text) => {
    const user = userEvent.setup()
    setup()
    await ready()
    await choose(user, 'Laura', choice)
    await user.click(header('Laura'))
    expect(card('Laura')).toHaveTextContent(text)
  })

  it('«Otra cosa» para todas abre las que no tienen nada apuntado', async () => {
    const user = userEvent.setup()
    setup()
    await ready()
    await user.click(within(screen.getByRole('group', { name: '¿Cómo fue?' })).getByRole('button', { name: 'Otra cosa' }))
    expect(open('Laura')).toBe(true)
  })

  it('un error en una tarjeta plegada se ve en la cabecera y al confirmar se despliega y recibe el foco', async () => {
    const user = userEvent.setup()
    setup()
    await ready()
    await user.click(header('Laura'))
    await retype(user, pollo('Laura'), 'abc')
    await user.click(header('Laura'))
    expect(card('Laura')).toHaveTextContent('Revisa la cantidad de Pechuga de pollo.')

    await confirm(user)

    expect(open('Laura')).toBe(true)
    expect(pollo('Laura')).toHaveFocus()
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
  })

  it('«Otra cosa» vacía en una tarjeta plegada se despliega al confirmar', async () => {
    const user = userEvent.setup()
    setup()
    await ready()
    await choose(user, 'Laura', 'other')
    await user.click(header('Laura'))

    await confirm(user)

    expect(open('Laura')).toBe(true)
    expect(mocks.confirmMeal).not.toHaveBeenCalled()
  })

  it('el panel de «también» sale plegado y un error lo despliega', async () => {
    const user = userEvent.setup()
    setup('?para=yo')
    await ready()
    await user.click(screen.getByRole('checkbox', { name: /^Laura también/ }))
    const toggle = screen.getByRole('button', { name: 'Lo que comió Laura' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await user.click(toggle)
    await retype(user, pollo('Laura'), 'abc')
    await user.click(toggle)
    expect(toggle).toHaveTextContent('Revisa la cantidad de Pechuga de pollo.')

    await confirm(user)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(pollo('Laura')).toHaveFocus()
  })

  it('«Cambiar arriba» despliega la tarjeta antes de llevar el foco', async () => {
    const user = userEvent.setup()
    setup()
    await ready()
    await expandStock(user)
    await user.click(screen.getByRole('button', { name: 'Cambiar arriba lo principal de Laura' }))
    expect(open('Laura')).toBe(true)
    expect(pollo('Laura')).toHaveFocus()
  })

  it('plegar y desplegar no cambia lo que se envía', async () => {
    const user = userEvent.setup()
    setup()
    await ready()
    await confirm(user)
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(1))
    const untouched = mocks.confirmMeal.mock.calls[0][1]
    cleanup()

    setup()
    await ready()
    await user.click(header('Daniel'))
    await user.click(header('Laura'))
    await user.click(header('Daniel'))
    await confirm(user)
    await waitFor(() => expect(mocks.confirmMeal).toHaveBeenCalledTimes(2))
    expect(mocks.confirmMeal.mock.calls[1][1]).toEqual(untouched)
  })
})
