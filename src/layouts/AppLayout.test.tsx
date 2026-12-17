import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { PlaceholderPage } from '@/pages/PlaceholderPage'

const mocks = vi.hoisted(() => ({ useAutoImport: vi.fn() }))
vi.mock('@/auth/useAuth', () => ({ useAuth: () => ({ status: 'signedOut' }) }))
vi.mock('@/import/useAutoImport', () => ({ useAutoImport: mocks.useAutoImport }))

import { AppLayout } from './AppLayout'

function renderLayout() {
  const router = createMemoryRouter(
    [
      {
        element: <AppLayout />,
        children: [{ path: '/plan', element: <PlaceholderPage title="Plan" description="Aquí armarás la semana." /> }],
      },
    ],
    { initialEntries: ['/plan'] },
  )
  render(<RouterProvider router={router} />)
}

describe('AppLayout', () => {
  it('muestra la página activa y la navegación inferior', () => {
    mocks.useAutoImport.mockReturnValue({ state: { phase: 'idle' } })
    renderLayout()

    expect(screen.getByRole('heading', { name: 'Plan' })).toBeInTheDocument()
    expect(screen.getByText('Aquí armarás la semana.')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
  })

  it('monta el proveedor de la importación y su franja de estado', () => {
    mocks.useAutoImport.mockReturnValue({ state: { phase: 'reading' } })
    renderLayout()

    expect(screen.getByText('Importando la dieta')).toBeInTheDocument()
  })
})
