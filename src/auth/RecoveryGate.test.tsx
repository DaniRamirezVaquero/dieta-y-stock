import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RecoveryGate } from './RecoveryGate'

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), recoveryLink: vi.fn() }))

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: mocks.getSession } } }))
vi.mock('@/lib/recoveryLink', () => ({ recoveryLink: mocks.recoveryLink }))

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      {
        element: <RecoveryGate />,
        children: [
          { path: '/', element: <p>Página de inicio</p> },
          { path: '/recuperar/nueva', element: <p>Contraseña nueva aquí</p> },
        ],
      },
    ],
    { initialEntries: [path] },
  )
  render(<RouterProvider router={router} />)
  return router
}

describe('RecoveryGate', () => {
  beforeEach(() => {
    mocks.getSession.mockReset().mockResolvedValue({ data: { session: null } })
    mocks.recoveryLink.mockReset().mockReturnValue(null)
  })

  it('sin enlace de recuperación no hace nada', () => {
    renderAt('/')
    expect(screen.getByText('Página de inicio')).toBeInTheDocument()
    expect(mocks.getSession).not.toHaveBeenCalled()
  })

  it.each(['recovery', 'expired'])('con un enlace «%s» en otra ruta lleva a la contraseña nueva', async (link) => {
    mocks.recoveryLink.mockReturnValue(link)
    const router = renderAt('/')
    expect(await screen.findByText('Contraseña nueva aquí')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/recuperar/nueva')
  })

  it('espera a que supabase haya leído el enlace antes de cambiar de ruta', () => {
    mocks.recoveryLink.mockReturnValue('recovery')
    mocks.getSession.mockReturnValue(new Promise(() => {}))
    const router = renderAt('/')
    expect(screen.queryByText('Página de inicio')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Cargando…')
    expect(router.state.location.pathname).toBe('/')
  })
})
