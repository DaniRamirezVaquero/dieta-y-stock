import { Ban, Check } from 'lucide-react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Pills } from './Pills'

describe('Pills', () => {
  it('marca la elegida y avisa al elegir otra', async () => {
    const onChange = vi.fn()
    render(
      <Pills
        label="Cómo comió"
        value="a"
        onChange={onChange}
        options={[
          { value: 'a', label: 'Comió' },
          { value: 'b', label: 'Fuera' },
        ]}
      />,
    )
    expect(screen.getByRole('button', { name: 'Comió' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Fuera' }))
    expect(onChange).toHaveBeenCalledWith('b')
  })

  it('en barra, las opciones llevan icono y avisan igual', async () => {
    const onChange = vi.fn()
    render(
      <Pills
        variant="bar"
        label="¿Cómo fue?"
        value="a"
        onChange={onChange}
        options={[
          { value: 'a', label: 'La comimos', icon: Check },
          { value: 'b', label: 'Saltada', icon: Ban },
        ]}
      />,
    )
    expect(screen.getByRole('button', { name: 'La comimos' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Saltada' }))
    expect(onChange).toHaveBeenCalledWith('b')
  })
})
