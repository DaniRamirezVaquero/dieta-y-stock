import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { RowMenu } from './RowMenu'

function setup(onSelect = vi.fn()) {
  render(
    <MemoryRouter>
      <RowMenu
        name="Pechuga"
        items={[
          { label: 'Cambiar', to: '/cambiar' },
          { label: 'Quitar', onSelect, destructive: true },
        ]}
      />
    </MemoryRouter>,
  )
  return onSelect
}

describe('RowMenu', () => {
  it('empieza cerrado y se abre con el botón «⋯»', async () => {
    setup()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Más acciones de Pechuga' }))
    expect(screen.getByRole('menuitem', { name: 'Cambiar Pechuga' })).toHaveAttribute('href', '/cambiar')
    expect(screen.getByRole('menuitem', { name: 'Quitar Pechuga' })).toBeInTheDocument()
  })

  it('elegir una acción la ejecuta y cierra el menú', async () => {
    const onSelect = setup()
    await userEvent.click(screen.getByRole('button', { name: /Más acciones/ }))
    await userEvent.click(screen.getByRole('menuitem', { name: /^Quitar/ }))
    expect(onSelect).toHaveBeenCalledOnce()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('Escape cierra y devuelve el foco al botón', async () => {
    setup()
    const trigger = screen.getByRole('button', { name: /Más acciones/ })
    await userEvent.click(trigger)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})
