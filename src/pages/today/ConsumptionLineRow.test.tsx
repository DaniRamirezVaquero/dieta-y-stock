import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ProposalLine } from '@/lib/mealConsumption'
import type { OtherItem } from '@/lib/mealOther'
import { LineRow } from './ConsumptionLineRow'
import { OtherMealCard } from './OtherMealCard'
import type { DayPerson, DayView } from './useDayPortions'

const LONG_NAME = 'Arroz del abierto de la despensa'

const line: ProposalLine = {
  key: 'l1',
  target: { foodId: 'f1' },
  name: LONG_NAME,
  quantity: 100,
  unit: 'g',
  hint: null,
  diners: 1,
  owner: 'u1',
  role: 'main',
}

describe('LineRow', () => {
  // En «Sale del stock» conviven filas con «⋯» y sin él: sin `edit` se reserva su hueco para alinear cantidades,
  // y la cantidad baja de línea antes que partir el nombre (base mínima de 5rem en su columna).
  it('sin edit reserva el hueco de edición y puede bajar la cantidad de línea', () => {
    const { container } = render(<LineRow line={line} text="100" onChange={vi.fn()} stock={[]} invalid={false} />)
    const row = screen.getByText(LONG_NAME).closest('li')
    expect(row).toHaveClass('flex-wrap')
    expect(screen.getByText(LONG_NAME).parentElement).toHaveClass('flex-[1_1_5rem]')
    expect(container.querySelector('.w-11')).not.toBeNull()
  })

  // En «Otra cosa» el «Quitar» va fuera de la fila y la lista del plato ya lleva `pr-12`: reservar también el
  // hueco dentro dejaba el nombre en una columna de sílabas junto al campo de 150 px.
  it('en «Otra cosa» un plato cocinado ahora no reserva el hueco dos veces', () => {
    const item: OtherItem = {
      key: 'o1',
      kind: 'dish',
      dishId: 'd1',
      lines: [{ key: 'l1', foodId: 'f1', name: LONG_NAME, grams: 100, counts: true }],
    }
    const person = { member: { userId: 'u1', displayName: 'Usuario 1' }, person: 1 } as unknown as DayPerson
    const catalog = {
      foods: new Map(),
      dishes: new Map([['d1', { name: 'Arroz tres delicias con filetes de pollo' }]]),
    } as unknown as DayView['catalog']
    const { container } = render(
      <OtherMealCard
        person={person}
        single
        items={[item]}
        applied={[item]}
        texts={{}}
        kcal={0}
        error={null}
        removed={null}
        choices={{ foods: [], extraOptions: [] }}
        alsoLinked={[]}
        stock={[]}
        catalog={catalog}
        onAdd={vi.fn()}
        onCreateFood={vi.fn()}
        onRemove={vi.fn()}
        onUndo={vi.fn()}
        onText={vi.fn()}
      />,
    )
    const row = screen.getByText(LONG_NAME).closest('li')
    expect(row).toHaveClass('flex-wrap')
    expect(screen.getByText(LONG_NAME).parentElement).toHaveClass('flex-[1_1_5rem]')
    expect(container.querySelector('.w-11')).toBeNull()
  })
})
