import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { WantedEditor } from './WantedEditor'

const props = { id: 'w', name: 'Agua', unit: 'pack', busy: false }

describe('WantedEditor', () => {
  it('guarda la cantidad escrita con coma decimal', async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    render(<WantedEditor {...props} wanted={{ quantity: 2, unit: 'pack' }} onSave={onSave} />)

    const field = screen.getByLabelText('Cuánto comprar (packs)')
    expect(field).toHaveValue('2')
    await userEvent.clear(field)
    await userEvent.type(field, '1,5')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cantidad' }))

    expect(onSave).toHaveBeenCalledWith(1.5)
  })

  it('rechaza cero y enseña el error del guardado', async () => {
    const onSave = vi.fn().mockResolvedValue('No se ha podido guardar.')
    render(<WantedEditor {...props} wanted={null} onSave={onSave} />)

    await userEvent.clear(screen.getByLabelText(/Cuánto comprar/))
    await userEvent.type(screen.getByLabelText(/Cuánto comprar/), '0')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cantidad' }))
    expect(screen.getByRole('alert')).toHaveTextContent('mayor que 0')
    expect(onSave).not.toHaveBeenCalled()

    await userEvent.clear(screen.getByLabelText(/Cuánto comprar/))
    await userEvent.type(screen.getByLabelText(/Cuánto comprar/), '3')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cantidad' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar.')
  })

  it('con cantidad ofrece quitarla', async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    render(<WantedEditor {...props} wanted={{ quantity: 2, unit: 'pack' }} onSave={onSave} />)

    await userEvent.click(screen.getByRole('button', { name: 'Quitar la cantidad' }))

    expect(onSave).toHaveBeenCalledWith(null)
  })
})
