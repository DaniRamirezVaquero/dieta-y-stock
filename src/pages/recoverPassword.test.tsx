import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NewPasswordPage } from './NewPasswordPage'
import { RecoverPasswordPage } from './RecoverPasswordPage'

const mocks = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
  getSession: vi.fn(),
  updateUser: vi.fn(),
  recoveryLink: vi.fn(),
  forgetRecoveryLink: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { resetPasswordForEmail: mocks.resetPasswordForEmail, getSession: mocks.getSession, updateUser: mocks.updateUser },
  },
}))
vi.mock('@/lib/recoveryLink', () => ({ recoveryLink: mocks.recoveryLink, forgetRecoveryLink: mocks.forgetRecoveryLink }))

function renderAt(path: string, state?: unknown) {
  const router = createMemoryRouter(
    [
      { path: '/recuperar', element: <RecoverPasswordPage /> },
      { path: '/recuperar/nueva', element: <NewPasswordPage /> },
      { path: '/entrar', element: <p>Página de entrar</p> },
      { path: '/', element: <p>Página de inicio</p> },
    ],
    { initialEntries: [{ pathname: path, state }] },
  )
  render(<RouterProvider router={router} />)
}

const redirectTo = `${window.location.origin}/recuperar/nueva`

describe('RecoverPasswordPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null })
  })
  afterEach(() => vi.useRealTimers())

  const send = () => fireEvent.click(screen.getByRole('button', { name: 'Enviar el enlace' }))

  it('llega con el email ya escrito, pide el enlace y no dice si la cuenta existe', async () => {
    renderAt('/recuperar', { email: 'a@demo.test' })
    expect(screen.getByLabelText('Email')).toHaveValue('a@demo.test')

    await userEvent.click(screen.getByRole('button', { name: 'Enviar el enlace' }))

    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith('a@demo.test', { redirectTo })
    expect(await screen.findByRole('heading', { name: 'Mira tu correo' })).toHaveFocus()
    expect(screen.getByText(/Si hay una cuenta con/)).toHaveTextContent('a@demo.test')
  })

  it('deja reenviar cuando acaba la cuenta atrás', async () => {
    vi.useFakeTimers()
    renderAt('/recuperar', { email: 'a@demo.test' })
    await act(async () => send())

    expect(screen.getByRole('button', { name: 'Enviar otro en 60 s' })).toBeDisabled()
    act(() => vi.advanceTimersByTime(15_000))
    expect(screen.getByRole('button', { name: 'Enviar otro en 45 s' })).toBeDisabled()
    act(() => vi.advanceTimersByTime(45_000))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Enviar otro enlace' })))

    expect(mocks.resetPasswordForEmail).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: 'Enviar otro en 60 s' })).toBeDisabled()
  })

  it('traduce el límite de envíos y se queda en el formulario', async () => {
    mocks.resetPasswordForEmail.mockResolvedValue({ error: { code: 'over_email_send_rate_limit' } })
    renderAt('/recuperar', { email: 'a@demo.test' })

    await userEvent.click(screen.getByRole('button', { name: 'Enviar el enlace' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Se han pedido demasiados correos')
    expect(screen.getByRole('button', { name: 'Enviar el enlace' })).toBeEnabled()
  })

  it('vuelve a entrar', async () => {
    renderAt('/recuperar')
    await userEvent.click(screen.getByRole('link', { name: 'Volver a entrar' }))
    expect(screen.getByText('Página de entrar')).toBeInTheDocument()
  })
})

describe('NewPasswordPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.recoveryLink.mockReturnValue(null)
    mocks.getSession.mockResolvedValue({ data: { session: { user: { email: 'a@demo.test' } } } })
    mocks.updateUser.mockResolvedValue({ error: null })
  })

  async function save(password: string) {
    await userEvent.type(await screen.findByLabelText('Contraseña nueva'), password)
    await userEvent.click(screen.getByRole('button', { name: 'Guardar la contraseña' }))
  }

  it('cambia la contraseña y entra sin pedirla otra vez', async () => {
    renderAt('/recuperar/nueva')
    expect(await screen.findByText('Para entrar con a@demo.test.')).toBeInTheDocument()

    await save('huerta-2027')

    expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'huerta-2027' })
    expect(await screen.findByRole('heading', { name: 'Contraseña cambiada' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Entrar en Táper' }))
    expect(screen.getByText('Página de inicio')).toBeInTheDocument()
  })

  it('valida la longitud mínima sin llamar al cliente', async () => {
    renderAt('/recuperar/nueva')
    await save('123')
    expect(await screen.findByRole('alert')).toHaveTextContent('al menos 6 caracteres')
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })

  it('traduce que la contraseña sea la de antes', async () => {
    mocks.updateUser.mockResolvedValue({ error: { code: 'same_password' } })
    renderAt('/recuperar/nueva')
    await save('huerta-2027')
    expect(await screen.findByRole('alert')).toHaveTextContent('distinta de la anterior')
  })

  it('si la sesión ya no existe al guardar, el enlace no vale', async () => {
    mocks.updateUser.mockResolvedValue({ error: { code: 'session_not_found' } })
    renderAt('/recuperar/nueva')
    await save('huerta-2027')
    expect(await screen.findByRole('heading', { name: 'Este enlace ya no vale' })).toBeInTheDocument()
  })

  it('sin sesión el enlace no vale y deja pedir otro', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } })
    renderAt('/recuperar/nueva')

    await userEvent.click(await screen.findByRole('link', { name: 'Pedir otro enlace' }))

    expect(screen.getByRole('button', { name: 'Enviar el enlace' })).toBeInTheDocument()
  })

  it('con un enlace caducado no enseña el formulario aunque haya sesión', async () => {
    mocks.recoveryLink.mockReturnValue('expired')
    renderAt('/recuperar/nueva')

    expect(await screen.findByRole('heading', { name: 'Este enlace ya no vale' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a entrar' })).toHaveAttribute('href', '/entrar')
    expect(mocks.forgetRecoveryLink).toHaveBeenCalled()
  })
})
