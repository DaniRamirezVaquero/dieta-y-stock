import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Link, RouterProvider, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RequireAdmin, RequireAuth, RequireHousehold } from './guards'

const { useAuth } = vi.hoisted(() => ({ useAuth: vi.fn() }))
vi.mock('./useAuth', () => ({ useAuth }))

const actions = { refreshMembership: vi.fn(), signOut: vi.fn() }
const session = { user: { id: 'u1' } }
const member = (role: 'admin' | 'viewer') => ({
  householdId: 'h1',
  householdName: 'Casa',
  role,
  displayName: 'Daniel',
})

function renderGuard(guard: React.ReactNode) {
  const router = createMemoryRouter(
    [
      { path: '/entrar', element: <p>Pantalla de entrada</p> },
      { path: '/bienvenida', element: <p>Pantalla de bienvenida</p> },
      { path: '/mas', element: <p>Pantalla Más</p> },
      { element: guard, children: [{ path: '/privada', element: <p>Contenido privado</p> }] },
    ],
    { initialEntries: ['/privada'] },
  )
  render(<RouterProvider router={router} />)
}

describe('guardas de ruta', () => {
  beforeEach(() => useAuth.mockReset())

  describe('RequireAuth', () => {
    it('muestra el spinner mientras carga', () => {
      useAuth.mockReturnValue({ status: 'loading', ...actions })
      renderGuard(<RequireAuth />)

      expect(screen.getByText('Cargando…')).toBeInTheDocument()
    })

    it('redirige a /entrar sin sesión', async () => {
      useAuth.mockReturnValue({ status: 'signedOut', ...actions })
      renderGuard(<RequireAuth />)

      expect(await screen.findByText('Pantalla de entrada')).toBeInTheDocument()
    })

    it.each([
      ['abriendo un enlace sin sesión, lo guarda para volver', false, '/privada'],
      ['al cerrar sesión desde dentro, no guarda la pantalla', true, undefined],
    ])('%s', async (_name, startsSignedIn, expected) => {
      const signedOut = { status: 'signedOut', ...actions }
      useAuth.mockReturnValue(startsSignedIn ? { status: 'signedIn', session, membership: null, ...actions } : signedOut)
      const Entry = () => <p>Desde: {useLocation().state?.from?.pathname ?? 'ninguna'}</p>
      const routes = [
        { path: '/entrar', element: <Entry /> },
        { element: <RequireAuth />, children: [{ path: '/privada', element: <Link to="/privada?x=1">Recargar</Link> }] },
      ]
      render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/privada'] })} />)
      if (startsSignedIn) {
        useAuth.mockReturnValue(signedOut)
        await userEvent.click(screen.getByRole('link', { name: 'Recargar' }))
      }

      expect(await screen.findByText(`Desde: ${expected ?? 'ninguna'}`)).toBeInTheDocument()
    })

    it('ofrece reintentar si no se pudo cargar la casa', async () => {
      useAuth.mockReturnValue({ status: 'membershipError', session, ...actions })
      renderGuard(<RequireAuth />)

      expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar tus datos')
      await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
      expect(actions.refreshMembership).toHaveBeenCalled()
      expect(screen.queryByText('Pantalla de bienvenida')).not.toBeInTheDocument()
    })

    it('deja pasar con sesión', async () => {
      useAuth.mockReturnValue({ status: 'signedIn', session, membership: null, ...actions })
      renderGuard(<RequireAuth />)

      expect(await screen.findByText('Contenido privado')).toBeInTheDocument()
    })
  })

  describe('RequireHousehold', () => {
    it('redirige a /bienvenida sin hogar', async () => {
      useAuth.mockReturnValue({ status: 'signedIn', session, membership: null, ...actions })
      renderGuard(<RequireHousehold />)

      expect(await screen.findByText('Pantalla de bienvenida')).toBeInTheDocument()
    })

    it('deja pasar con hogar', async () => {
      useAuth.mockReturnValue({ status: 'signedIn', session, membership: member('viewer'), ...actions })
      renderGuard(<RequireHousehold />)

      expect(await screen.findByText('Contenido privado')).toBeInTheDocument()
    })
  })

  describe('RequireAdmin', () => {
    it('redirige a /mas si es viewer', async () => {
      useAuth.mockReturnValue({ status: 'signedIn', session, membership: member('viewer'), ...actions })
      renderGuard(<RequireAdmin />)

      expect(await screen.findByText('Pantalla Más')).toBeInTheDocument()
    })

    it('deja pasar al admin', async () => {
      useAuth.mockReturnValue({ status: 'signedIn', session, membership: member('admin'), ...actions })
      renderGuard(<RequireAdmin />)

      expect(await screen.findByText('Contenido privado')).toBeInTheDocument()
    })
  })
})
