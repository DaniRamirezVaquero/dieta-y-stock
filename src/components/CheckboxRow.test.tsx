import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CheckboxRow } from './CheckboxRow'

describe('CheckboxRow', () => {
  it('alterna al pulsar el texto', async () => {
    const onChange = vi.fn()
    render(<CheckboxRow label="Apto para tanda" checked={false} onChange={onChange} />)

    await userEvent.click(screen.getByText('Apto para tanda'))

    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('refleja el estado marcado', () => {
    render(<CheckboxRow label="Básico" checked onChange={() => {}} />)

    expect(screen.getByRole('checkbox', { name: 'Básico' })).toBeChecked()
  })
})
