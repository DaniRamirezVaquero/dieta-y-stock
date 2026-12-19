import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { QuantityStepper } from './QuantityStepper'

describe('QuantityStepper', () => {
  it('suma y resta de uno en uno y escribe la unidad', async () => {
    const onChange = vi.fn()
    render(<QuantityStepper label="Cuánto" value={2} unit="packs" onChange={onChange} />)

    expect(screen.getByRole('group', { name: 'Cuánto' })).toHaveTextContent('2packs')
    await userEvent.click(screen.getByRole('button', { name: 'Uno más' }))
    await userEvent.click(screen.getByRole('button', { name: 'Uno menos' }))

    expect(onChange).toHaveBeenNthCalledWith(1, 3)
    expect(onChange).toHaveBeenNthCalledWith(2, 1)
  })

  it('no baja de cero y admite medios', async () => {
    const onChange = vi.fn()
    render(<QuantityStepper label="Cuánto" value={0.5} unit="kg" step={0.5} onChange={onChange} />)

    expect(screen.getByRole('button', { name: 'Uno menos' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Uno más' }))
    expect(onChange).toHaveBeenCalledWith(1)
  })
})
