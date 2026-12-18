import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DietsPage } from './DietsPage'

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), fetchDiets: vi.fn() }))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/dates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dates')>()),
  todayISO: () => '2026-11-10',
}))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  fetchDiets: mocks.fetchDiets,
}))

const diet = (id: string, name: string, startsOn: string, rotationWeeks = 2) => ({
  id,
  name,
  startsOn,
  firstMeal: 'dinner',
  rotationWeeks,
  weekShifts: [],
})

function setup() {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    membership: { householdId: 'h1', householdName: 'Casa', role: 'viewer', displayName: 'x' },
  })
  render(
    <MemoryRouter>
      <DietsPage />
    </MemoryRouter>,
  )
}

describe('DietsPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
  })

  it('muestra el vacío con la acción de importar', async () => {
    mocks.fetchDiets.mockResolvedValue({ data: [], error: null })
    setup()

    expect(await screen.findByText('Aún no tienes dietas')).toBeInTheDocument()
    const links = screen.getAllByRole('link', { name: 'Importar dieta' })
    expect(links).toHaveLength(2)
    links.forEach((link) => expect(link).toHaveAttribute('href', '/mas/dietas/importar'))
  })

  it('la cabecera tiene el botón con texto', async () => {
    mocks.fetchDiets.mockResolvedValue({ data: [], error: null })
    setup()
    await screen.findByText('Aún no tienes dietas')
    expect(screen.getAllByRole('link', { name: 'Importar dieta' })[0]).toHaveTextContent('Importar dieta')
  })

  it('avisa si no se pueden cargar', async () => {
    mocks.fetchDiets.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup()

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar las dietas')
  })

  it('deja reintentar la carga', async () => {
    mocks.fetchDiets.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    mocks.fetchDiets.mockResolvedValueOnce({ data: [diet('a', 'Dieta A', '2026-11-02')], error: null })
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByText('Dieta A')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(mocks.fetchDiets).toHaveBeenCalledTimes(2)
  })

  it('«Vigente» lleva el color de marca y «Próxima» el neutro', async () => {
    mocks.fetchDiets.mockResolvedValue({
      data: [diet('cur', 'Dieta actual', '2026-11-02'), diet('next', 'Dieta futura', '2026-11-23', 1)],
      error: null,
    })
    setup()
    await screen.findByText('Dieta actual')
    expect(screen.getByText('Vigente')).toHaveClass('bg-primary')
    expect(screen.getByText('Próxima')).not.toHaveClass('bg-primary')
  })

  it('ordena próxima, vigente y anteriores con su vigencia', async () => {
    mocks.fetchDiets.mockResolvedValue({
      data: [
        diet('old', 'Dieta vieja', '2026-10-05'),
        diet('cur', 'Dieta actual', '2026-11-02'),
        diet('next', 'Dieta futura', '2026-11-23', 1),
      ],
      error: null,
    })
    setup()

    expect(await screen.findByText('Dieta actual')).toBeInTheDocument()
    const names = screen.getAllByRole('link').map((link) => link.textContent)
    expect(names.findIndex((text) => text?.includes('Dieta futura'))).toBeLessThan(
      names.findIndex((text) => text?.includes('Dieta actual')),
    )
    expect(names.findIndex((text) => text?.includes('Dieta actual'))).toBeLessThan(
      names.findIndex((text) => text?.includes('Dieta vieja')),
    )
    expect(screen.getByText('Vigente')).toBeInTheDocument()
    expect(screen.getByText('Próxima')).toBeInTheDocument()
    expect(screen.getByText('Desde 2 nov 2026 (cena) · semana 2 de 2')).toBeInTheDocument()
    expect(screen.getByText('Empieza el 23 nov 2026')).toBeInTheDocument()
    expect(screen.getByText('5 oct 2026 – 1 nov 2026')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Anteriores' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Dieta actual/ })).toHaveAttribute('href', '/mas/dietas/cur')
    expect(screen.getByText('3 dietas')).toBeInTheDocument()
  })
})
