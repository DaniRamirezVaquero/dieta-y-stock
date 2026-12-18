import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AmountWithUnit } from './AmountWithUnit'

const units = [{ key: 'g', label: 'g', grams: 1 }, { key: 'glass', label: 'Vaso', grams: 480 }]

describe('AmountWithUnit', () => {
  it('muestra la equivalencia y el chip de unidad', () => {
    render(<AmountWithUnit label="Cantidad" value="3" onChange={() => {}} unit={units[1]} units={units} onUnitChange={() => {}} />)
    expect(screen.getByRole('button', { name: 'Unidad: Vaso, 480 g. Cambiar unidad' })).toBeInTheDocument()
    expect(screen.getByLabelText('Cantidad')).toHaveValue('3')
    expect(screen.getByText('= 1.440 g')).toBeInTheDocument()
  })

  it('la hoja enseña cada unidad con sus gramos y al elegir avisa y se cierra', async () => {
    const onUnitChange = vi.fn()
    render(<AmountWithUnit label="Cantidad" value="3" onChange={() => {}} unit={units[1]} units={units} onUnitChange={onUnitChange} />)
    await userEvent.click(screen.getByRole('button', { name: /Cambiar unidad/ }))
    expect(screen.getByRole('option', { name: /^Vaso/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('option', { name: /^Vaso/ })).toHaveTextContent('480 g')
    await userEvent.click(screen.getByRole('option', { name: /^Gramos/ }))
    expect(onUnitChange).toHaveBeenCalledWith('g')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('sin opciones para cambiar incorpora la unidad al nombre del campo y no hay chip que abra nada', () => {
    render(<AmountWithUnit label="Usar" value="50" onChange={() => {}} unit={units[0]} units={[units[0]]} />)
    expect(screen.getByLabelText('Usar (g)')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cambiar unidad/ })).not.toBeInTheDocument()
  })

  it('con el error de fuera marca el campo inválido y lo enlaza', () => {
    render(<p id="e">Mal</p>)
    render(<AmountWithUnit label="Cantidad" value="x" onChange={() => {}} unit={units[0]} units={units} errorId="e" />)
    const field = screen.getByLabelText('Cantidad')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field.getAttribute('aria-describedby')).toContain('e')
  })
})
