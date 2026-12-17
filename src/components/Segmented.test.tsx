import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Segmented } from './Segmented'

const OPTIONS = [
  { value: 'create', label: 'Crear casa' },
  { value: 'join', label: 'Tengo un código' },
] as const

describe('Segmented', () => {
  it('marca solo la opción elegida con aria-pressed', () => {
    render(<Segmented label="Acción" options={OPTIONS} value="create" onChange={() => {}} />)

    expect(screen.getByRole('button', { name: 'Crear casa' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Tengo un código' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('avisa de la opción pulsada', async () => {
    const onChange = vi.fn()
    render(<Segmented label="Acción" options={OPTIONS} value="create" onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'Tengo un código' }))

    expect(onChange).toHaveBeenCalledWith('join')
  })

  it('con twoColumns pinta las opciones en una cuadrícula de dos columnas', () => {
    render(<Segmented label="Acción" options={OPTIONS} value="create" onChange={() => {}} twoColumns />)

    expect(screen.getByRole('group', { name: 'Acción' })).toHaveClass('grid', 'grid-cols-2')
  })
})
