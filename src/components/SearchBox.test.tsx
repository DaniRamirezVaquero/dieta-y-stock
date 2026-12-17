import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SearchBox } from './SearchBox'

describe('SearchBox', () => {
  it('avisa de lo que se escribe', async () => {
    const onChange = vi.fn()
    render(<SearchBox label="¿Tengo…?" value="" onChange={onChange} />)
    await userEvent.type(screen.getByRole('searchbox', { name: '¿Tengo…?' }), 'a')
    expect(onChange).toHaveBeenCalledWith('a')
  })

  it('solo ofrece vaciar cuando hay texto', async () => {
    const onChange = vi.fn()
    const { rerender } = render(<SearchBox label="¿Tengo…?" value="" onChange={onChange} />)
    expect(screen.queryByRole('button', { name: 'Vaciar la búsqueda' })).toBeNull()
    rerender(<SearchBox label="¿Tengo…?" value="atún" onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Vaciar la búsqueda' }))
    expect(onChange).toHaveBeenCalledWith('')
  })
})
