import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SignInPage } from './SignInPage'
import { SignUpPage } from './SignUpPage'
import { WelcomePage } from './WelcomePage'

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  resend: vi.fn(),
  createHousehold: vi.fn(),
  joinHousehold: vi.fn(),
  refreshMembership: vi.fn(),
  useAuth: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: mocks.signInWithPassword, signUp: mocks.signUp, resend: mocks.resend } },
}))
vi.mock('@/lib/household', () => ({
  createHousehold: mocks.createHousehold,
  joinHousehold: mocks.joinHousehold,
}))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))

function renderPage(element: React.ReactNode, path = '/') {
  const router = createMemoryRouter(
    [
      { path, element },
      { path: '/', element: <p>Página de inicio</p> },
      { path: '/bienvenida', element: <p>Página de bienvenida</p> },
    ],
    { initialEntries: [path] },
  )
  render(<RouterProvider router={router} />)
}

describe('SignInPage', () => {
  beforeEach(() => Object.values(mocks).forEach((mock) => mock.mockReset()))

  it('entra con los valores del formulario y navega al inicio', async () => {
    mocks.signInWithPassword.mockResolvedValue({ error: null })
    renderPage(<SignInPage />, '/entrar')

    await userEvent.type(screen.getByLabelText('Email'), 'a@b.com')
    await userEvent.type(screen.getByLabelText('Contraseña'), 'secreto1')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(mocks.signInWithPassword).toHaveBeenCalledWith({ email: 'a@b.com', password: 'secreto1' })
    expect(await screen.findByText('Página de inicio')).toBeInTheDocument()
  })

  it('vuelve al enlace que trajo aquí con su consulta', async () => {
    mocks.signInWithPassword.mockResolvedValue({ error: null })
    const router = createMemoryRouter(
      [
        { path: '/entrar', element: <SignInPage /> },
        { path: '/', element: <p>Página de inicio</p> },
      ],
      { initialEntries: [{ pathname: '/entrar', state: { from: { pathname: '/', search: '?vista=mia', hash: '' } } }] },
    )
    render(<RouterProvider router={router} />)

    await userEvent.type(screen.getByLabelText('Email'), 'a@b.com')
    await userEvent.type(screen.getByLabelText('Contraseña'), 'secreto1')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('Página de inicio')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?vista=mia')
  })

  it('muestra el error traducido', async () => {
    mocks.signInWithPassword.mockResolvedValue({ error: { code: 'invalid_credentials' } })
    renderPage(<SignInPage />, '/entrar')

    await userEvent.type(screen.getByLabelText('Email'), 'a@b.com')
    await userEvent.type(screen.getByLabelText('Contraseña'), 'mala')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('El email o la contraseña no coinciden.')
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled()
  })

  it('deshabilita el botón mientras envía', async () => {
    mocks.signInWithPassword.mockReturnValue(new Promise(() => {}))
    renderPage(<SignInPage />, '/entrar')

    await userEvent.type(screen.getByLabelText('Email'), 'a@b.com')
    await userEvent.type(screen.getByLabelText('Contraseña'), 'secreto1')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByRole('button', { name: 'Entrando…' })).toBeDisabled()
  })
})

describe('SignInPage: contraseña olvidada', () => {
  it('lleva a recuperarla con el email ya escrito', async () => {
    const router = createMemoryRouter(
      [
        { path: '/entrar', element: <SignInPage /> },
        { path: '/recuperar', element: <p>Recuperar</p> },
      ],
      { initialEntries: ['/entrar'] },
    )
    render(<RouterProvider router={router} />)

    await userEvent.type(screen.getByLabelText('Email'), ' a@b.com ')
    await userEvent.click(screen.getByRole('button', { name: 'He olvidado la contraseña' }))

    expect(screen.getByText('Recuperar')).toBeInTheDocument()
    expect(router.state.location.state).toEqual({ email: 'a@b.com' })
  })

  it('no aparece al crear la cuenta', () => {
    renderPage(<SignUpPage />, '/crear-cuenta')
    expect(screen.queryByRole('button', { name: 'He olvidado la contraseña' })).not.toBeInTheDocument()
  })
})

describe('SignUpPage', () => {
  beforeEach(() => Object.values(mocks).forEach((mock) => mock.mockReset()))

  async function fill(password: string) {
    await userEvent.type(screen.getByLabelText('Email'), 'a@b.com')
    await userEvent.type(screen.getByLabelText('Contraseña'), password)
    await userEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }))
  }

  it('valida la longitud mínima sin llamar al cliente', async () => {
    renderPage(<SignUpPage />, '/crear-cuenta')

    await fill('123')

    expect(await screen.findByRole('alert')).toHaveTextContent('al menos 6 caracteres')
    expect(mocks.signUp).not.toHaveBeenCalled()
  })

  it('crea la cuenta y va a la bienvenida', async () => {
    mocks.signUp.mockResolvedValue({ data: { session: {} }, error: null })
    renderPage(<SignUpPage />, '/crear-cuenta')

    await fill('secreto1')

    expect(mocks.signUp).toHaveBeenCalledWith({ email: 'a@b.com', password: 'secreto1' })
    expect(await screen.findByText('Página de bienvenida')).toBeInTheDocument()
  })

  it('avisa si hay que confirmar el email', async () => {
    mocks.signUp.mockResolvedValue({ data: { session: null }, error: null })
    renderPage(<SignUpPage />, '/crear-cuenta')

    await fill('secreto1')

    expect(await screen.findByRole('status')).toHaveTextContent('confirmar la cuenta')
  })

  it('permite reenviar el email de confirmación', async () => {
    mocks.signUp.mockResolvedValue({ data: { session: null }, error: null })
    mocks.resend.mockResolvedValue({ error: null })
    renderPage(<SignUpPage />, '/crear-cuenta')
    await fill('secreto1')

    await userEvent.click(await screen.findByRole('button', { name: 'Reenviar email' }))

    expect(mocks.resend).toHaveBeenCalledWith({ type: 'signup', email: 'a@b.com' })
    expect(await screen.findByRole('button', { name: 'Email reenviado' })).toBeInTheDocument()
  })

  it('muestra la contraseña al pulsar el ojo', async () => {
    renderPage(<SignUpPage />, '/crear-cuenta')

    await userEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }))

    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'text')
    expect(screen.getByText('Mínimo 6 caracteres.')).toBeInTheDocument()
  })

  it('muestra el error traducido', async () => {
    mocks.signUp.mockResolvedValue({ data: {}, error: { code: 'user_already_exists' } })
    renderPage(<SignUpPage />, '/crear-cuenta')

    await fill('secreto1')

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay una cuenta')
  })
})

describe('WelcomePage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: null, refreshMembership: mocks.refreshMembership })
  })

  it('permite salir sin casa', async () => {
    const signOut = vi.fn()
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: null, refreshMembership: vi.fn(), signOut })
    renderPage(<WelcomePage />, '/bienvenida')

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(signOut).toHaveBeenCalled()
  })

  it('redirige al inicio si ya tiene casa', async () => {
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { role: 'admin' }, refreshMembership: vi.fn() })
    renderPage(<WelcomePage />, '/bienvenida')

    expect(await screen.findByText('Página de inicio')).toBeInTheDocument()
  })

  it('crea la casa y refresca la membresía', async () => {
    mocks.createHousehold.mockResolvedValue({ data: 'h1', error: null })
    renderPage(<WelcomePage />, '/bienvenida')

    await userEvent.click(screen.getByRole('button', { name: /Monto la casa/ }))
    await userEvent.type(screen.getByLabelText('Nombre de la casa'), 'Casa de Daniel')
    await userEvent.type(screen.getByLabelText('Tu nombre'), 'Daniel')
    await userEvent.click(screen.getByRole('button', { name: 'Crear mi casa' }))

    expect(mocks.createHousehold).toHaveBeenCalledWith('Casa de Daniel', 'Daniel')
    expect(mocks.refreshMembership).toHaveBeenCalled()
    expect(await screen.findByText('Página de inicio')).toBeInTheDocument()
  })

  it('se une con un código', async () => {
    mocks.joinHousehold.mockResolvedValue({ data: 'h1', error: null })
    renderPage(<WelcomePage />, '/bienvenida')

    await userEvent.click(screen.getByRole('button', { name: /Me invitan/ }))
    await userEvent.type(screen.getByLabelText('Código de la casa'), 'ABCD-1234')
    await userEvent.type(screen.getByLabelText('Tu nombre'), 'Pareja')
    await userEvent.click(screen.getByRole('button', { name: 'Unirme' }))

    expect(mocks.joinHousehold).toHaveBeenCalledWith('ABCD-1234', 'Pareja')
    expect(await screen.findByText('Página de inicio')).toBeInTheDocument()
  })

  it('permite volver a la elección inicial', async () => {
    renderPage(<WelcomePage />, '/bienvenida')

    await userEvent.click(screen.getByRole('button', { name: /Me invitan/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }))

    expect(screen.getByRole('button', { name: /Monto la casa/ })).toBeInTheDocument()
  })

  it('muestra el error traducido y no navega', async () => {
    mocks.joinHousehold.mockResolvedValue({ data: null, error: { message: 'invalid_code' } })
    renderPage(<WelcomePage />, '/bienvenida')

    await userEvent.click(screen.getByRole('button', { name: /Me invitan/ }))
    await userEvent.type(screen.getByLabelText('Código de la casa'), 'ZZZZ9999')
    await userEvent.type(screen.getByLabelText('Tu nombre'), 'Pareja')
    await userEvent.click(screen.getByRole('button', { name: 'Unirme' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Ese código no existe')
    expect(screen.getByLabelText('Código de la casa')).toBeInvalid()
    expect(mocks.refreshMembership).not.toHaveBeenCalled()
  })
})
