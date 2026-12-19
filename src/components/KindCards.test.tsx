import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { KindCards } from './KindCards'

describe('KindCards', () => {
  it('empieza sin ninguna elegida y avisa de la que se toca', async () => {
    const onChange = vi.fn()
    render(<KindCards value={null} onChange={onChange} />)

    expect(screen.getByRole('button', { name: /^Un alimento/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: /^Otra cosa de casa/ })).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(screen.getByRole('button', { name: /^Otra cosa de casa/ }))
    expect(onChange).toHaveBeenCalledWith('home')
  })

  it('con una elegida la marca y, en compacto, quita las explicaciones', () => {
    render(<KindCards value="food" onChange={vi.fn()} compact />)

    expect(screen.getByRole('button', { name: /^Un alimento/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText(/Con kcal y macros/)).not.toBeInTheDocument()
  })
})
