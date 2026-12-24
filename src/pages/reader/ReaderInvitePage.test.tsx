import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccessRemoved } from './AccessRemoved'
import { ReaderInvitePage } from './ReaderInvitePage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  signUp: vi.fn(),
  fetchReaderInvite: vi.fn(),
  acceptReaderInvite: vi.fn(),
  refreshMembership: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { signUp: mocks.signUp } } }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/reader', () => ({
  fetchReaderInvite: mocks.fetchReaderInvite,
  acceptReaderInvite: mocks.acceptReaderInvite,
  READER_NAME_MAX: 40,
}))

const OPEN = { data: { status: 'open', person: 'Usuario 1' }, error: null }
const signedOut = { status: 'signedOut', refreshMembership: mocks.refreshMembership }
const signedIn = (extra: object = {}) => ({ status: 'signedIn', session: { user: { id: 'n1' } }, membership: null, reader: null, refreshMembership: mocks.refreshMembership, ...extra })

function show() {
  const router = createMemoryRouter(
    [
      { path: '/invitacion/:token', element: <ReaderInvitePage /> },
      { path: '/lector', element: <p>Vista del lector</p> },
      { path: '/entrar', element: <p>Pantalla Entrar</p> },
      { path: '/', element: <p>Pantalla Hoy</p> },
    ],
    { initialEntries: ['/invitacion/abc'] },
  )
  render(<RouterProvider router={router} />)
  return router
}

async function fill() {
  await userEvent.type(await screen.findByLabelText('Tu nombre'), 'El nutricionista')
  await userEvent.type(screen.getByLabelText('Email'), 'nutricionista@demo.test')
  await userEvent.type(screen.getByLabelText('Contraseña'), 'secreto-123')
}
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Crear cuenta y ver su evolución' }))

describe('ReaderInvitePage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue(signedOut)
    mocks.fetchReaderInvite.mockResolvedValue(OPEN)
    mocks.acceptReaderInvite.mockResolvedValue({ data: null, error: null })
    mocks.refreshMembership.mockResolvedValue(undefined)
    mocks.signUp.mockImplementation(async () => {
      mocks.useAuth.mockReturnValue(signedIn())
      return { data: { session: {} }, error: null }
    })
  })

  it('alta completa: crea la cuenta, acepta y entra en la vista', async () => {
    const router = show()
    expect(await screen.findByRole('heading', { name: 'Mira cómo va Usuario 1' })).toBeInTheDocument()
    await fill()
    await submit()

    await waitFor(() => expect(router.state.location.pathname).toBe('/lector'))
    expect(router.state.historyAction).toBe('REPLACE')
    expect(mocks.signUp).toHaveBeenCalledWith({
      email: 'nutricionista@demo.test',
      password: 'secreto-123',
      options: { emailRedirectTo: window.location.href },
    })
    expect(mocks.acceptReaderInvite).toHaveBeenCalledWith('abc', 'El nutricionista')
    expect(mocks.refreshMembership).toHaveBeenCalled()
  })

  it('si aceptar falla tras crear la cuenta, reintenta sin crearla otra vez', async () => {
    mocks.acceptReaderInvite.mockResolvedValueOnce({ data: null, error: { message: 'Algo ha fallado.' } })
    const router = show()
    await fill()
    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo ha fallado.')
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ver su evolución' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/lector'))
    expect(mocks.signUp).toHaveBeenCalledTimes(1)
  })

  it('con confirmación por email pide confirmar y no acepta todavía', async () => {
    mocks.signUp.mockResolvedValue({ data: { session: null }, error: null })
    show()
    await fill()
    await submit()

    expect(await screen.findByRole('status')).toHaveTextContent('vuelve a abrir este enlace')
    expect(mocks.acceptReaderInvite).not.toHaveBeenCalled()
  })

  it('un email ya registrado se explica y el enlace «Entra» vuelve luego aquí', async () => {
    mocks.signUp.mockResolvedValue({ data: {}, error: { code: 'user_already_exists' } })
    const router = show()
    await fill()
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay una cuenta con ese email')

    await userEvent.click(screen.getByRole('link', { name: 'Entra' }))
    expect(router.state.location.state.from.pathname).toBe('/invitacion/abc')
  })

  it('con sesión y sin casa solo pide el nombre', async () => {
    mocks.useAuth.mockReturnValue(signedIn())
    const router = show()
    await userEvent.type(await screen.findByLabelText('Tu nombre'), 'El nutricionista')
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ver su evolución' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/lector'))
    expect(mocks.signUp).not.toHaveBeenCalled()
  })

  it('con casa explica para quién es el enlace', async () => {
    mocks.useAuth.mockReturnValue(signedIn({ membership: { householdId: 'h1' } }))
    show()
    expect(await screen.findByRole('heading', { name: 'Este enlace es para tu nutricionista' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a Hoy' })).toHaveAttribute('href', '/')
  })

  it.each([
    ['used', 'Este enlace ya se ha usado'],
    ['invalid', 'Este enlace ya no vale'],
  ])('enlace %s', async (status, title) => {
    mocks.fetchReaderInvite.mockResolvedValue({ data: { status }, error: null })
    show()
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
    expect(screen.queryByLabelText('Tu nombre')).not.toBeInTheDocument()
  })

  it('quien ya es su lector entra directamente desde un enlace usado', async () => {
    mocks.useAuth.mockReturnValue(signedIn({ reader: { linkId: 'l1', personName: 'Usuario 1', active: true } }))
    mocks.fetchReaderInvite.mockResolvedValue({ data: { status: 'used' }, error: null })
    const router = show()
    await waitFor(() => expect(router.state.location.pathname).toBe('/lector'))
  })

  it('si no carga, se puede reintentar', async () => {
    mocks.fetchReaderInvite.mockResolvedValueOnce({ data: null, error: { message: 'No hemos podido abrir la invitación.' } })
    show()
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { name: 'Mira cómo va Usuario 1' })).toBeInTheDocument()
  })
})

describe('AccessRemoved', () => {
  it('dice de quién era el acceso y deja cerrar sesión', async () => {
    const onSignOut = vi.fn()
    render(<AccessRemoved personName="Usuario 1" onSignOut={onSignOut} />)
    expect(screen.getByRole('heading', { name: 'Ya no tienes acceso' })).toBeInTheDocument()
    expect(screen.getByText(/^Usuario 1 ha dejado de compartir/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(onSignOut).toHaveBeenCalled()
  })
})
