import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { ImportDraft, SlotDraft } from '@/lib/dietImport'
import type { MealType, RotationWeek, Weekday } from '@/lib/dietLabels'
import { RepeatGapsReview } from './RepeatGapsReview'

const slot = (meal: MealType, week: RotationWeek, weekday: Weekday): SlotDraft => ({
  key: `${meal}-${week}-${weekday}`,
  meal,
  week,
  weekday,
  isFree: true,
  options: [],
})
const mains = (week: RotationWeek, ...weekdays: Weekday[]) =>
  weekdays.flatMap((day) => [slot('lunch', week, day), slot('dinner', week, day)])

const draftOf = (slots: SlotDraft[], rotationWeeks: RotationWeek = 2) =>
  ({ rotationWeeks, slots, newFoods: [], newDishes: [] }) as unknown as ImportDraft

function Harness({ initial, onChange }: { initial: ImportDraft; onChange: (draft: ImportDraft) => void }) {
  const [draft, setDraft] = useState(initial)
  return (
    <RepeatGapsReview
      draft={draft}
      onChange={(next) => {
        onChange(next)
        setDraft(next)
      }}
    />
  )
}

describe('RepeatGapsReview', () => {
  it('avisa de los días que le faltan a una semana y los copia con un toque', async () => {
    const onChange = vi.fn()
    render(<Harness initial={draftOf([...mains(1, 1, 6, 7), ...mains(2, 1)])} onChange={onChange} />)
    expect(screen.getByText('La semana 2 no trae sábado ni domingo.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Copiar de la semana 1 a la semana 2' }))

    const next = onChange.mock.calls[0][0] as ImportDraft
    expect(next.slots.filter((item) => item.week === 2)).toHaveLength(6)
    expect(screen.queryByText(/no trae/)).not.toBeInTheDocument()
    expect(screen.getByText('Copiados sábado y domingo de la semana 1 a la semana 2.')).toHaveFocus()
  })

  it('si solo falta una comida, la nombra con su día', async () => {
    render(<Harness initial={draftOf([...mains(1, 1, 6), ...mains(2, 1), slot('lunch', 2, 6)])} onChange={vi.fn()} />)
    expect(screen.getByText('La semana 2 no trae cena el sábado.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Copiar de la semana 1/ }))
    expect(screen.getByText('Copiado el sábado de la semana 1 a la semana 2.')).toBeInTheDocument()
  })

  it('un botón por cada semana de la que haya que copiar', async () => {
    const onChange = vi.fn()
    const slots = [...mains(1, 1, 6), ...mains(2, 1), ...mains(3, 1, 7)]
    render(<Harness initial={draftOf(slots, 3)} onChange={onChange} />)
    expect(screen.getByRole('button', { name: 'Copiar de la semana 3 a la semana 2' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Copiar de la semana 1 a la semana 2' }))
    const next = onChange.mock.calls[0][0] as ImportDraft
    expect(next.slots.filter((item) => item.week === 2).map((item) => item.weekday)).toEqual([1, 1, 6, 6])
  })

  it('deshace la última copia y devuelve el borrador de antes', async () => {
    const onChange = vi.fn()
    const initial = draftOf([...mains(1, 1, 6, 7), ...mains(2, 1)])
    render(<Harness initial={initial} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Copiar de la semana 1 a la semana 2' }))

    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))

    expect(onChange).toHaveBeenLastCalledWith(initial)
    expect(screen.getByText('La semana 2 no trae sábado ni domingo.')).toBeInTheDocument()
    expect(screen.getByText('Copia deshecha.')).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  it('no ofrece deshacer si el borrador cambió por otro lado después de copiar', async () => {
    const initial = draftOf([...mains(1, 1, 6, 7), ...mains(2, 1)])
    const { rerender } = render(<RepeatGapsReview draft={initial} onChange={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Copiar de la semana 1 a la semana 2' }))
    rerender(<RepeatGapsReview draft={{ ...initial }} onChange={vi.fn()} />)

    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  it('una semana sin ningún día viene vacía en vez de listar los siete', () => {
    render(<Harness initial={draftOf(mains(1, 1, 2, 3, 4, 5, 6, 7))} onChange={vi.fn()} />)
    expect(screen.getByText('La semana 2 viene vacía.')).toBeInTheDocument()
  })

  it('sin huecos no pinta nada', () => {
    const { container } = render(<RepeatGapsReview draft={draftOf([...mains(1, 1), ...mains(2, 1)])} onChange={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
