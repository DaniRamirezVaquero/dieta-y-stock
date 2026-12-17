import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { BottomNav } from './BottomNav'

function renderAt(path: string) {
  const router = createMemoryRouter([{ path: '*', element: <BottomNav /> }], { initialEntries: [path] })
  render(<RouterProvider router={router} />)
}

describe('BottomNav', () => {
  it('muestra los cinco destinos', () => {
    renderAt('/stock')

    const links = within(screen.getByRole('navigation', { name: 'Principal' })).getAllByRole('link')

    expect(links.map((link) => link.textContent)).toEqual(['Hoy', 'Plan', 'Stock', 'Compra', 'Más'])
  })

  it('marca solo la pestaña actual con aria-current', () => {
    renderAt('/stock')

    expect(screen.getByRole('link', { name: 'Stock' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Hoy' })).not.toHaveAttribute('aria-current')
  })

  it('marca Hoy solo en la raíz', () => {
    renderAt('/')

    expect(screen.getByRole('link', { name: 'Hoy' })).toHaveAttribute('aria-current', 'page')
  })

  it('mantiene Más activa en el perfil de una persona', () => {
    renderAt('/mas/perfil/u1')

    expect(screen.getByRole('link', { name: 'Más' })).toHaveAttribute('aria-current', 'page')
  })
})
