import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './useAuth'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  signOut: vi.fn(),
  unsubscribe: vi.fn(),
  fetchMyMembership: vi.fn(),
  releaseThisDevice: vi.fn(),
  fetchMyReaderAccess: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: mocks.onAuthStateChange,
      signOut: mocks.signOut,
    },
  },
}))
vi.mock('@/lib/household', () => ({ fetchMyMembership: mocks.fetchMyMembership }))
vi.mock('@/lib/reader', () => ({ fetchMyReaderAccess: mocks.fetchMyReaderAccess }))
vi.mock('@/lib/notifications', () => ({ releaseThisDevice: mocks.releaseThisDevice }))

const session = { user: { id: 'u1' } }
const membership = { householdId: 'h1', householdName: 'Casa', role: 'admin', displayName: 'Daniel' }

function Probe() {
  const auth = useAuth()
  return (
    <>
      <p>estado: {auth.status}</p>
      {auth.status === 'signedIn' && auth.reader && <p>lector de: {auth.reader.personName}</p>}
      {auth.status === 'signedIn' && <p>casa: {auth.membership?.householdName ?? 'ninguna'}</p>}
      <button onClick={() => void auth.signOut()}>salir</button>
    </>
  )
}

describe('AuthProvider', () => {
  beforeEach(() => {
    localStorage.clear()
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: mocks.unsubscribe } } })
    mocks.signOut.mockResolvedValue({ error: null })
    mocks.releaseThisDevice.mockResolvedValue(undefined)
    mocks.fetchMyReaderAccess.mockResolvedValue({ data: null, error: null })
  })

  it('useAuth lanza un error claro fuera del provider', () => {
    expect(() => renderHook(() => useAuth())).toThrow('useAuth debe usarse dentro de AuthProvider')
  })

  it('pasa a signedOut si no hay sesión', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } })

    render(<AuthProvider><Probe /></AuthProvider>)

    expect(await screen.findByText('estado: signedOut')).toBeInTheDocument()
  })

  it('quien no tiene casa puede ser el lector de alguien; a quien la tiene no se le pregunta', async () => {
    mocks.getSession.mockResolvedValue({ data: { session } })
    mocks.fetchMyMembership.mockResolvedValue({ data: null, error: null })
    mocks.fetchMyReaderAccess.mockResolvedValue({ data: { linkId: 'l1', personName: 'Usuario 1', active: true }, error: null })
    const { unmount } = render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('lector de: Usuario 1')).toBeInTheDocument()
    unmount()

    mocks.fetchMyReaderAccess.mockClear()
    mocks.fetchMyMembership.mockResolvedValue({ data: membership, error: null })
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('casa: Casa')).toBeInTheDocument()
    expect(mocks.fetchMyReaderAccess).not.toHaveBeenCalled()
  })

  it('carga la membresía cuando hay sesión', async () => {
    mocks.getSession.mockResolvedValue({ data: { session } })
    mocks.fetchMyMembership.mockResolvedValue({ data: membership, error: null })

    render(<AuthProvider><Probe /></AuthProvider>)

    expect(await screen.findByText('casa: Casa')).toBeInTheDocument()
    expect(mocks.fetchMyMembership).toHaveBeenCalledWith('u1')
  })

  it('no confunde un fallo al cargar la casa con no tener casa', async () => {
    mocks.getSession.mockResolvedValue({ data: { session } })
    mocks.fetchMyMembership.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } })

    render(<AuthProvider><Probe /></AuthProvider>)

    expect(await screen.findByText('estado: membershipError')).toBeInTheDocument()
  })

  it('al volver a abrir enseña la casa recordada sin esperar, y la corrige con la respuesta', async () => {
    mocks.getSession.mockResolvedValue({ data: { session } })
    mocks.fetchMyMembership.mockResolvedValue({ data: membership, error: null })
    const { unmount } = render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('casa: Casa')
    unmount()

    let answer: (value: unknown) => void = () => {}
    mocks.fetchMyMembership.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('casa: Casa')).toBeInTheDocument()

    await act(async () => answer({ data: { ...membership, householdName: 'Otra' }, error: null }))
    expect(await screen.findByText('casa: Otra')).toBeInTheDocument()
  })

  it('con la casa recordada, un fallo de red no saca la pantalla de error', async () => {
    localStorage.setItem('taper:casa', JSON.stringify({ userId: 'u1', membership }))
    mocks.getSession.mockResolvedValue({ data: { session } })
    mocks.fetchMyMembership.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } })
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(mocks.fetchMyMembership).toHaveBeenCalled())
    await act(async () => {})
    expect(screen.getByText('casa: Casa')).toBeInTheDocument()
  })

  it('no usa la casa recordada de otra persona ni una copia estropeada', async () => {
    mocks.getSession.mockResolvedValue({ data: { session } })
    mocks.fetchMyMembership.mockReturnValue(new Promise(() => {}))
    for (const stored of [JSON.stringify({ userId: 'u2', membership }), '{"userId":"u1","membership":{}}', '{']) {
      localStorage.setItem('taper:casa', stored)
      const { unmount } = render(<AuthProvider><Probe /></AuthProvider>)
      await act(async () => {})
      expect(screen.getByText('estado: loading')).toBeInTheDocument()
      unmount()
    }
  })

  it('olvida la casa si la persona ya no está en ella y al cerrarse la sesión', async () => {
    localStorage.setItem('taper:casa', JSON.stringify({ userId: 'u1', membership }))
    mocks.getSession.mockResolvedValue({ data: { session } })
    mocks.fetchMyMembership.mockResolvedValue({ data: null, error: null })
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('casa: ninguna')).toBeInTheDocument()
    expect(localStorage.getItem('taper:casa')).toBeNull()

    localStorage.setItem('taper:casa', JSON.stringify({ userId: 'u1', membership }))
    act(() => mocks.onAuthStateChange.mock.calls[0][0]('SIGNED_OUT', null))
    expect(localStorage.getItem('taper:casa')).toBeNull()
  })

  it('reacciona a los cambios de sesión', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } })
    mocks.fetchMyMembership.mockResolvedValue({ data: null, error: null })
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('estado: signedOut')

    const onChange = mocks.onAuthStateChange.mock.calls[0][0]
    act(() => onChange('SIGNED_IN', session))

    expect(await screen.findByText('casa: ninguna')).toBeInTheDocument()
  })

  it('cierra sesión con el cliente', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } })
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('estado: signedOut')

    await userEvent.click(screen.getByRole('button', { name: 'salir' }))

    expect(mocks.signOut).toHaveBeenCalled()
  })

  it('al cerrar sesión quita antes la suscripción de este móvil (con la sesión aún válida)', async () => {
    mocks.getSession.mockResolvedValue({ data: { session } })
    mocks.fetchMyMembership.mockResolvedValue({ data: membership, error: null })
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('casa: Casa')

    await userEvent.click(screen.getByRole('button', { name: 'salir' }))

    await waitFor(() => expect(mocks.signOut).toHaveBeenCalled())
    expect(mocks.releaseThisDevice).toHaveBeenCalled()
    expect(mocks.releaseThisDevice.mock.invocationCallOrder[0]).toBeLessThan(mocks.signOut.mock.invocationCallOrder[0])
  })

  it('cancela la suscripción al desmontar', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } })
    const { unmount } = render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(mocks.getSession).toHaveBeenCalled())

    unmount()

    expect(mocks.unsubscribe).toHaveBeenCalled()
  })
})
