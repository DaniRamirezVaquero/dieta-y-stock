import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthState } from '@/auth/authContext'
import { readerReport } from '@/test/readerFixtures'
import { ReaderPage } from './ReaderPage'

const mocks = vi.hoisted(() => ({ auth: vi.fn(), report: vi.fn(), photos: vi.fn() }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.auth }))
vi.mock('@/lib/reader', () => ({ READER_NO_ACCESS: 'Ya no tienes acceso.', fetchReaderReport: mocks.report, fetchReaderPhotos: mocks.photos }))

const width = window.innerWidth
const signOut = vi.fn()
const access = { linkId: 'link-1', personName: 'Usuario 1', active: true }

function signIn(extra: Record<string, unknown> = {}) {
  mocks.auth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: 'reader-1', email: 'nutricionista@demo.test' } },
    membership: null,
    reader: access,
    signOut,
    refreshMembership: vi.fn(),
    ...extra,
  } as unknown as AuthState)
}

function Where() {
  const { pathname, search } = useLocation()
  return <output aria-label="Dirección">{pathname + search}</output>
}

const show = (path = '/lector') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <Routes>
        <Route path="/lector" element={<ReaderPage />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  )
const where = () => screen.getByLabelText('Dirección').textContent

beforeEach(() => {
  signIn()
  mocks.report.mockResolvedValue({ data: readerReport(), error: null })
  mocks.photos.mockResolvedValue({ data: [], error: null })
})
afterEach(() => {
  vi.clearAllMocks()
  window.innerWidth = width
})

describe('ReaderPage', () => {
  it('en tablet horizontal, tocar un día del resumen lo abre en Días', async () => {
    window.innerWidth = 1194
    show()
    const days = await screen.findAllByRole('button', { name: /Ver ese día|Ver qué comió|diciembre/ })
    await userEvent.click(days[0])
    expect(where()).toMatch(/ver=dias&dia=\d{4}-\d{2}-\d{2}/)
  })

  it('en el móvil cambia de apartado y lo deja en la dirección', async () => {
    window.innerWidth = 390
    show()
    await screen.findByRole('heading', { level: 1 })
    await userEvent.click(screen.getByRole('button', { name: 'Evolución' }))
    expect(where()).toBe('/lector?ver=evolucion')
  })

  it.each([390, 834, 1194, 1440])('a %i px elige una dieta anterior, la conserva al cambiar de apartado y no la pide dos veces', async (size) => {
    window.innerWidth = size
    mocks.report.mockImplementation((_link: string, dietId: string | null) => Promise.resolve({ data: readerReport({ dietId }), error: null }))
    show()
    await userEvent.selectOptions(await screen.findByLabelText('Dieta que ver'), 'd5')
    expect(where()).toBe('/lector?dieta=d5')
    expect(mocks.report).toHaveBeenLastCalledWith('link-1', 'd5')
    expect(await screen.findByLabelText('Dieta que ver')).toHaveValue('d5')
    await userEvent.click(screen.getByRole('button', { name: 'Dieta' }))
    expect(where()).toBe('/lector?ver=dieta&dieta=d5')
    await userEvent.selectOptions(screen.getByLabelText('Dieta que ver'), '')
    expect(where()).toBe('/lector?ver=dieta')
    await userEvent.selectOptions(await screen.findByLabelText('Dieta que ver'), 'd5')
    expect(screen.getByLabelText('Dieta que ver')).toHaveValue('d5')
    expect(mocks.report).toHaveBeenCalledTimes(2)
  })

  it('con una sola dieta y sin visita no hay nada que elegir', async () => {
    mocks.report.mockResolvedValue({ data: readerReport({ visitFrom: null, diets: readerReport().diets.slice(-1) }), error: null })
    show()
    await screen.findAllByRole('heading', { level: 1 })
    expect(screen.queryByLabelText('Dieta que ver')).toBeNull()
  })

  it('solo pide las fotos al abrir su apartado', async () => {
    window.innerWidth = 390
    show()
    await screen.findByRole('heading', { level: 1 })
    await userEvent.click(screen.getByRole('button', { name: 'Días' }))
    expect(mocks.photos).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Fotos' }))
    expect(mocks.photos).toHaveBeenCalledWith('link-1')
  })

  it('si le quitan el acceso mientras entra, lo dice', async () => {
    mocks.report.mockResolvedValue({ data: null, error: new Error('Ya no tienes acceso.') })
    show()
    expect(await screen.findByRole('heading', { name: 'Ya no tienes acceso' })).toBeInTheDocument()
  })

  it('con el acceso ya retirado no pide nada', async () => {
    signIn({ reader: { ...access, active: false } })
    show()
    expect(screen.getByRole('heading', { name: 'Ya no tienes acceso' })).toBeInTheDocument()
    expect(mocks.report).not.toHaveBeenCalled()
  })

  it('un fallo se puede reintentar', async () => {
    mocks.report.mockResolvedValueOnce({ data: null, error: new Error('No hay conexión.') })
    show()
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión.')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
  })

  it('quien tiene casa va a Hoy y quien no es lector, a la bienvenida', () => {
    signIn({ membership: { householdId: 'h' } })
    const { unmount } = show()
    expect(where()).not.toContain('/lector')
    unmount()
    signIn({ reader: null })
    show()
    expect(where()).not.toContain('/lector')
  })
})
