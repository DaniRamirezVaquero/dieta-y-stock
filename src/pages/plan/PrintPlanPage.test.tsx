import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DISHES, weekDiet } from '@/lib/planTestKit'
import { resolveWeek, type PlanRecords } from '@/lib/planResolve'
import type { Diet } from '@/lib/diets'
import { PrintPlanPage } from './PrintPlanPage'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), loadPlanWeek: vi.fn(), printSupport: vi.fn(), printPage: vi.fn() }))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/platform/print', () => ({ printSupport: mocks.printSupport, printPage: mocks.printPage }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/planWeek', () => ({ loadPlanWeek: mocks.loadPlanWeek }))

const MONDAY = '2026-11-02'
const EMPTY: PlanRecords = { choices: [], personChoices: [], away: [], batches: [] }
let diets: Diet[]

const loaded = (monday: string) => ({
  data: { monday, days: resolveWeek(monday, diets, EMPTY), diets, records: EMPTY, people: [], dishes: DISHES },
  error: null,
})

function setup(url = `/plan/imprimir?semana=${MONDAY}`) {
  const router = createMemoryRouter([{ path: '/plan/imprimir', element: <PrintPlanPage /> }], { initialEntries: [url] })
  render(<RouterProvider router={router} />)
  return { user: userEvent.setup(), router }
}

const printButton = () => screen.getByRole('button', { name: 'Imprimir o guardar en PDF' })
// La tabla de la pantalla; la de la hoja impresa está oculta fuera de la impresión.
const screenTable = async () => (await screen.findAllByRole('table'))[0]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 2, 12))
  diets = [weekDiet()]
  mocks.useAuth.mockReset().mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
  mocks.loadPlanWeek.mockReset().mockImplementation(async (_hid: string, monday: string) => loaded(monday))
  mocks.printSupport.mockReset().mockReturnValue('browser')
  mocks.printPage.mockReset().mockResolvedValue({ data: null, error: null })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('PrintPlanPage', () => {
  it('marca el día de hoy con algo más que el color', async () => {
    setup()
    const today = (await screenTable()).querySelector('tr[aria-current="date"] th')!
    expect(today).toHaveTextContent('hoy')
    expect(today.querySelector('.rounded-full')).not.toBeNull()
  })

  it('pinta el almuerzo y la cena de cada día con el nombre de la dieta', async () => {
    setup()
    const table = await screenTable()
    expect(screen.getByText('Semana del 2 al 8 de noviembre')).toBeInTheDocument()
    expect(screen.getByText('Dieta dA · lo que dice la dieta para almuerzo y cena')).toBeInTheDocument()
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(7)
    expect(rows[0]).toHaveTextContent('Lun2, hoyCurryCurry')
    expect(rows[0]).toHaveAttribute('aria-current', 'date')
    expect(rows[5]).toHaveTextContent('Comida libre')
    expect(within(table).queryByText('Tostada')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a Plan' })).toHaveAttribute('href', `/plan?semana=${MONDAY}`)
  })

  it('prepara la hoja impresa con la semana', async () => {
    setup()
    expect(await screen.findByText('Del lunes 2 al domingo 8 de noviembre')).toBeInTheDocument()
    expect(screen.getByText('Las cantidades de cada día están en la app.')).toBeInTheDocument()
  })

  it.each(['browser', 'native'] as const)('el botón abre el diálogo de impresión (%s)', async (support) => {
    mocks.printSupport.mockReturnValue(support)
    const { user } = setup()
    await screenTable()
    expect(printButton()).not.toHaveAccessibleDescription()
    await user.click(printButton())
    expect(mocks.printPage).toHaveBeenCalledExactlyOnceWith('Para la nevera, semana del 2 al 8 de noviembre')
  })

  it('si no se abre el diálogo, lo dice, y el aviso se va al volver a intentarlo', async () => {
    mocks.printSupport.mockReturnValue('native')
    mocks.printPage.mockResolvedValueOnce({ data: null, error: { message: 'No se ha podido abrir.' } })
    const { user } = setup()
    await screenTable()
    await user.click(printButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido abrir.')
    await user.click(printButton())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('el aviso de que no se pudo imprimir no sigue en otra semana', async () => {
    mocks.printPage.mockResolvedValueOnce({ data: null, error: { message: 'No se ha podido abrir.' } })
    const { user } = setup()
    await screenTable()
    await user.click(printButton())
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('una semana sin dieta lo dice, ofrece importarla y no deja imprimir', async () => {
    diets = []
    setup()
    expect(await screen.findByRole('heading', { name: 'Esta semana no tiene dieta' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Importar dieta' })).toHaveAttribute('href', '/mas/dietas/importar')
    expect(printButton()).toBeDisabled()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('en un APK anterior, que no puede imprimir, pide actualizar y desactiva el botón', async () => {
    mocks.printSupport.mockReturnValue('outdated')
    setup()
    await screenTable()
    expect(printButton()).toBeDisabled()
    expect(printButton()).toHaveAccessibleDescription('Para imprimir, actualiza la app o ábrela en el navegador del móvil.')
  })

  it('sin hoja que imprimir, el navegador imprime la pantalla en vez de una página en blanco', async () => {
    diets = []
    setup()
    const heading = await screen.findByRole('heading', { name: 'Esta semana no tiene dieta' })
    expect(heading.closest('.print\\:hidden')).toBeNull()
  })

  it('cambia de semana con las flechas', async () => {
    const { user, router } = setup()
    await screenTable()
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    expect(router.state.location.search).toBe('?semana=2026-11-09')
    expect(await screen.findByText('Semana del 9 al 15 de noviembre')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Semana anterior' }))
    expect(router.state.location.search).toBe(`?semana=${MONDAY}`)
  })

  it('con una semana inválida en la URL enseña la de hoy', async () => {
    setup('/plan/imprimir?semana=2026-11-04')
    expect(await screen.findByText('Semana del 2 al 8 de noviembre')).toBeInTheDocument()
  })

  it('avisa si no se puede cargar, no deja imprimir y deja reintentar', async () => {
    mocks.loadPlanWeek.mockResolvedValueOnce({ data: null, error: { message: 'No se han podido cargar.' } })
    const { user } = setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar.')
    expect(printButton()).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screenTable()).toBeInTheDocument()
  })

  it('no pinta nada sin casa', () => {
    mocks.useAuth.mockReturnValue({ status: 'signedOut' })
    setup()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })
})
