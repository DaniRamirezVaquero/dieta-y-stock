import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { UnitChoice } from '@/lib/amountUnits'
import { QuantityField } from './QuantityField'

const G: UnitChoice = { key: 'g', label: 'g', grams: 1 }
const SLICE: UnitChoice = { key: 'slice', label: 'rebanada', grams: 30 }
const SPOON: UnitChoice = { key: 'spoon', label: 'cucharada sopera colmada', grams: 25 }
const EYE: UnitChoice = { key: 'eye', label: 'A ojo', grams: null }

function Harness({ initial = SLICE, units = [G, SLICE, SPOON, EYE], ...rest }: { initial?: UnitChoice; units?: UnitChoice[] } & Partial<React.ComponentProps<typeof QuantityField>>) {
  const [unit, setUnit] = useState(initial)
  const [value, setValue] = useState('3')
  return (
    <QuantityField
      foodName="Pan integral"
      value={value}
      onChange={setValue}
      unit={unit}
      units={units}
      onUnitChange={(key) => setUnit(units.find((option) => option.key === key)!)}
      {...rest}
    />
  )
}

describe('QuantityField', () => {
  it('pinta cifra, chip de unidad y la equivalencia en gramos con nombres accesibles', () => {
    render(<Harness />)
    expect(screen.getByRole('textbox', { name: 'Cantidad de Pan integral en rebanada' })).toHaveValue('3')
    const chip = screen.getByRole('button', { name: 'Unidad: rebanada, 30 g. Cambiar unidad' })
    expect(chip).toHaveAttribute('aria-haspopup', 'dialog')
    expect(chip).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('= 90 g')).toHaveAttribute('aria-live', 'polite')
    expect(screen.getByRole('textbox')).toHaveAccessibleDescription('= 90 g')
  })

  it('en gramos no repite la equivalencia', () => {
    render(<Harness initial={G} />)
    expect(screen.queryByText(/^= /)).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Cantidad de Pan integral en gramos' })).toBeInTheDocument()
  })

  it('la equivalencia sigue a lo escrito', async () => {
    render(<Harness />)
    await userEvent.clear(screen.getByRole('textbox'))
    await userEvent.type(screen.getByRole('textbox'), '2,5')
    expect(screen.getByText('= 75 g')).toBeInTheDocument()
  })

  it('abre una hoja con título, alimento, gramos de cada unidad, «A ojo» al final y el pie', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: /Cambiar unidad/ }))

    const sheet = screen.getByRole('dialog', { name: 'Unidad' })
    expect(sheet).toHaveAttribute('aria-modal', 'true')
    expect(within(sheet).getByText('Pan integral')).toBeInTheDocument()
    expect(within(sheet).getByText('Al cambiar de unidad se mantienen los gramos.')).toBeInTheDocument()
    const options = within(sheet).getAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual(['Gramos (g)', 'rebanada30 g', 'cucharada sopera colmada25 g', 'A ojosin pesar'])
    expect(options[1]).toHaveAttribute('aria-selected', 'true')
    expect(options[0]).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('button', { name: /Cambiar unidad/, hidden: true })).toHaveAttribute('aria-expanded', 'true')
  })

  it('elegir una unidad la cambia, cierra la hoja y devuelve el foco al chip', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: /Cambiar unidad/ }))
    await user.click(screen.getByRole('option', { name: /^cucharada sopera colmada/ }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const chip = screen.getByRole('button', { name: 'Unidad: cucharada sopera colmada, 25 g. Cambiar unidad' })
    expect(chip).toHaveFocus()
    expect(screen.getByText('= 75 g')).toBeInTheDocument()
  })

  it('el foco entra en la elegida y con flechas, Inicio, Fin y Enter se elige', async () => {
    const user = userEvent.setup()
    const onUnitChange = vi.fn()
    render(<Harness onUnitChange={onUnitChange} />)
    await user.click(screen.getByRole('button', { name: /Cambiar unidad/ }))
    expect(screen.getByRole('option', { name: /^rebanada/ })).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('option', { name: /^cucharada/ })).toHaveFocus()
    await user.keyboard('{End}')
    expect(screen.getByRole('option', { name: /^A ojo/ })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('option', { name: /^Gramos/ })).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('option', { name: /^A ojo/ })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(screen.getByRole('option', { name: /^Gramos/ })).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(onUnitChange).toHaveBeenCalledWith('g')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Espacio elige y Escape cierra sin cambiar y devuelve el foco', async () => {
    const user = userEvent.setup()
    const onUnitChange = vi.fn()
    render(<Harness onUnitChange={onUnitChange} />)
    await user.click(screen.getByRole('button', { name: /Cambiar unidad/ }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onUnitChange).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Cambiar unidad/ })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: /Cambiar unidad/ }))
    await user.keyboard('{ArrowUp}{ }')
    expect(onUnitChange).toHaveBeenCalledWith('g')
  })

  it('con una sola unidad no hay chip ni hoja: la unidad es texto fijo', () => {
    render(<Harness initial={G} units={[G]} />)
    expect(screen.queryByRole('button', { name: /Cambiar unidad/ })).not.toBeInTheDocument()
    expect(screen.getByTestId('quantity-unit-fixed')).toHaveTextContent('Gramos (g)')
    expect(screen.getByRole('textbox')).toBeInTheDocument()
  })

  it('«A ojo» sin gramos no tiene cifra y el chip sigue abriendo la hoja', async () => {
    const user = userEvent.setup()
    render(<Harness initial={EYE} />)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unidad: A ojo. Cambiar unidad' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Cambiar unidad/ }))
    expect(screen.getByRole('option', { name: /^A ojo/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('el error ocupa el sitio de la equivalencia, marca el campo inválido y lo describe', () => {
    render(<Harness error="De 0 a 5.000 g." />)
    const field = screen.getByRole('textbox')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('De 0 a 5.000 g.')).toHaveClass('text-destructive')
    expect(screen.queryByText('= 90 g')).not.toBeInTheDocument()
    expect(field).toHaveAccessibleDescription(/De 0 a 5.000 g./)
  })

  it('deshabilitado bloquea la cifra y el chip', () => {
    render(<Harness disabled />)
    expect(screen.getByRole('textbox')).toBeDisabled()
    expect(screen.getByRole('button', { name: /Cambiar unidad/ })).toBeDisabled()
  })

  it('la variante ancha lleva la etiqueta visible, la equivalencia en su línea y los botones − y +', () => {
    render(
      <Harness
        wide
        label="Cantidad"
        before={<button type="button">Menos</button>}
        after={<button type="button">Más</button>}
      />,
    )
    expect(screen.getByLabelText('Cantidad')).toHaveValue('3')
    expect(screen.getByText('= 90 g')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Menos' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Más' })).toBeInTheDocument()
    expect(screen.getByRole('textbox')).toHaveClass('text-center')
  })

  it('la ancha en «A ojo» no tiene campo de cifra', () => {
    render(<Harness wide initial={EYE} />)
    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Cambiar unidad/ })).toBeInTheDocument()
  })
})
