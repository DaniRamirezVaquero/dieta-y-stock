import { render as baseRender, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { NeedUse } from '@/lib/shoppingNeeds'
import { describeUse, MAX_USES_SHOWN, sortUses } from '@/lib/needUses'
import { RowUses } from './RowUses'

const render = (ui: ReactElement) => baseRender(<MemoryRouter>{ui}</MemoryRouter>)
const use = (date: string, meal: NeedUse['meal'], dishName: string | null, grams: number): NeedUse => ({ date, meal, dishName, grams })

describe('RowUses', () => {
  it('escribe día, comida, plato y gramos', () => {
    expect(describeUse(use('2026-11-09', 'lunch', 'Lentejas', 200))).toEqual({ when: 'Lun 9 nov · Almuerzo', what: 'Lentejas', amount: '200 g' })
    expect(describeUse(use('2026-11-10', 'snack', null, 30))).toEqual({ when: 'Mar 10 nov · Merienda', what: 'Batido', amount: '30 g' })
  })

  it('no redondea a 0 g una cantidad pequeña', () => {
    expect(describeUse(use('2026-11-09', 'lunch', 'Salsa', 0.4)).amount).toBe('0,4 g')
  })

  it('ordena por día y por comida', () => {
    const sorted = sortUses([use('2026-11-10', 'lunch', 'B', 1), use('2026-11-09', 'dinner', 'C', 1), use('2026-11-09', 'lunch', 'A', 1)])
    expect(sorted.map((entry) => entry.dishName)).toEqual(['A', 'C', 'B'])
  })

  it('con más de ocho usos enseña ocho y «y N más»', () => {
    const uses = Array.from({ length: MAX_USES_SHOWN + 3 }, (_, index) => use(`2026-11-${String(index + 1).padStart(2, '0')}`, 'lunch', 'Plato', 10))
    render(<RowUses uses={uses} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(MAX_USES_SHOWN)
    expect(screen.getByText('y 3 más')).toBeInTheDocument()
  })

  it('solo enseña almuerzos y cenas; sin ninguno no pinta nada', () => {
    render(<RowUses uses={[use('2026-11-09', 'breakfast', null, 30), use('2026-11-09', 'lunch', 'Lentejas', 200), use('2026-11-09', 'snack', null, 30)]} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByText('Lentejas')).toBeInTheDocument()
  })

  it('cada línea lleva a la ficha de cocina de esa comida', () => {
    render(<RowUses uses={[use('2026-11-09', 'lunch', 'Lentejas con pollo', 200), use('2026-11-10', 'dinner', 'Ensalada de lentejas', 150)]} />)
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/ficha/2026-11-09/lunch', '/ficha/2026-11-10/dinner'])
    expect(screen.getByText('Ensalada de lentejas')).toBeInTheDocument()
  })

  it('un alimento suelto, sin plato, también lleva a la ficha con el nombre de su opción', () => {
    render(<RowUses uses={[use('2026-11-09', 'lunch', 'Opción de pescado', 200)]} />)
    expect(screen.getByRole('link')).toHaveAttribute('href', '/ficha/2026-11-09/lunch')
    expect(screen.getByText('Opción de pescado')).toBeInTheDocument()
  })

  it('un producto solo de desayuno o merienda no muestra el bloque', () => {
    const { container } = render(<RowUses uses={[use('2026-11-09', 'breakfast', null, 30), use('2026-11-09', 'snack', null, 30)]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('sin usos no pinta nada', () => {
    const { container } = render(<RowUses uses={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
