import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { NativeSelect } from './NativeSelect'

const OPTIONS = [
  { value: 'a', label: 'Uno' },
  { value: 'b', label: 'Dos' },
] as const

describe('NativeSelect', () => {
  it('cambia el valor al elegir una opción', async () => {
    const onChange = vi.fn()
    render(<NativeSelect label="Número" value="a" onChange={onChange} options={OPTIONS} />)

    await userEvent.selectOptions(screen.getByLabelText('Número'), 'Dos')

    expect(onChange).toHaveBeenCalledWith('b')
  })

  it('agrupa opciones y muestra la ayuda', () => {
    render(
      <NativeSelect
        label="Alimento"
        value="a"
        onChange={() => {}}
        groups={[{ label: 'Proteína', options: OPTIONS }]}
        hint="Elige uno"
      />,
    )

    expect(screen.getByRole('group', { name: 'Proteína' })).toBeInTheDocument()
    expect(screen.getByLabelText('Alimento')).toHaveAccessibleDescription('Elige uno')
  })
})
