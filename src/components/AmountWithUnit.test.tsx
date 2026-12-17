import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AmountWithUnit } from './AmountWithUnit'

const units = [{ key: 'g', label: 'g', grams: 1 }, { key: 'glass', label: 'Vaso', grams: 480 }]

describe('AmountWithUnit', () => {
  it('muestra la equivalencia y el selector', () => {
    render(<AmountWithUnit label="Cantidad" value="3" onChange={() => {}} unit={units[1]} units={units} onUnitChange={() => {}} />)
    expect(screen.getByLabelText('Unidad')).toBeInTheDocument()
    expect(screen.getByText('= 1.440 g')).toBeInTheDocument()
  })

  it('cerrado enseña solo el nombre de la unidad y en la lista, además, sus gramos', () => {
    render(<AmountWithUnit label="Cantidad" value="3" onChange={() => {}} unit={units[1]} units={units} onUnitChange={() => {}} />)
    expect(screen.getByTestId('select-shown')).toHaveTextContent(/^Vaso$/)
    expect(screen.getByRole('option', { name: 'Vaso (480 g)' })).toBeInTheDocument()
  })

  it('sin opciones para cambiar incorpora la unidad a la etiqueta', () => {
    render(<AmountWithUnit label="Usar" value="50" onChange={() => {}} unit={units[0]} units={[units[0]]} />)
    expect(screen.getByLabelText('Usar (g)')).toBeInTheDocument()
    expect(screen.queryByLabelText('Unidad')).not.toBeInTheDocument()
  })
})
