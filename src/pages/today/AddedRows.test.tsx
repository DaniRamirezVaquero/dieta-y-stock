import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Catalog } from '@/lib/dayPortions'
import type { MealAddition } from '@/lib/mealAdditions'
import { AddedRows } from './AddedRows'
import type { AdditionApi } from './useAdditions'
import type { DayPerson } from './useDayPortions'

const egg = { id: 'f-egg', name: 'Huevo', portionUnitId: 'u-egg', units: [{ id: 'u-egg', name: 'huevo', grams: 60 }] }
const whey = { id: 'f-whey', name: 'Proteína whey', portionUnitId: '', units: [] }
const catalog = { foods: new Map([[egg.id, egg], [whey.id, whey]]) } as unknown as Catalog
const base = { date: '2026-12-05', meal: 'breakfast' as const, userId: 'u1' }
const food: MealAddition = { ...base, id: 'a1', foodId: 'f-egg', grams: 120, kind: 'protein' }
const shake: MealAddition = { ...base, id: 'a2', foodId: 'f-whey', grams: 45, kind: 'shake' }
const api = (): AdditionApi => ({ busy: false, error: null, add: vi.fn(), raiseShake: vi.fn(), resize: vi.fn(), remove: vi.fn(), move: vi.fn() })
const personWith = (additions: MealAddition[], plannedShake: boolean, replacedByShake = false) =>
  ({
    member: { userId: 'u1', displayName: 'Daniel' },
    additions,
    portions: {
      meals: { breakfast: { replacedByShake } },
      shake: plannedShake ? { meal: 'breakfast', foodId: 'f-whey', grams: 30, units: 1 } : null,
    },
  }) as unknown as DayPerson

describe('AddedRows', () => {
  it('pinta cada añadido con su cantidad y «Quitar» lo borra', async () => {
    const additions = api()
    render(<AddedRows person={personWith([food, shake], false)} meal="breakfast" catalog={catalog} additions={additions} />)
    expect(screen.getByText('+ Huevo')).toBeInTheDocument()
    expect(screen.getByText('+ Batido')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Opciones de Huevo' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /^Quitar/ }))
    expect(additions.remove).toHaveBeenCalledWith({ name: 'Daniel', meal: 'breakfast' }, food, 'Huevo')
  })

  it('el batido que sustituye al del plan se quita como «Volver a la dosis del plan, X g»', async () => {
    render(<AddedRows person={personWith([shake], true)} meal="breakfast" catalog={catalog} additions={api()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Opciones de Batido' }))
    expect(await screen.findByRole('menuitem', { name: /^Volver a la dosis del plan, 30 g/ })).toBeInTheDocument()
  })

  it('sin comodín al quitarlo se llama «Quitar batido añadido»', async () => {
    render(<AddedRows person={personWith([shake], false)} meal="breakfast" catalog={catalog} additions={api()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Opciones de Batido' }))
    expect(await screen.findByRole('menuitem', { name: /^Quitar batido añadido(?!,)/ })).toBeInTheDocument()
  })

  it('sin comodín y con el día corto, dice cuánto faltará', async () => {
    render(<AddedRows person={personWith([shake], false)} meal="breakfast" catalog={catalog} additions={api()} missingWithout={() => 18.4} />)
    await userEvent.click(screen.getByRole('button', { name: 'Opciones de Batido' }))
    expect(await screen.findByRole('menuitem', { name: /^Quitar batido añadido, faltarán 18 g de proteína/ })).toBeInTheDocument()
  })

  it('manda lo que pondría el motor sin el añadido (shakeWithoutAddition)', async () => {
    const person = personWith([shake], true)
    person.portions!.shakeWithoutAddition = null
    render(<AddedRows person={person} meal="breakfast" catalog={catalog} additions={api()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Opciones de Batido' }))
    expect(await screen.findByRole('menuitem', { name: /^Quitar batido añadido(?!,)/ })).toBeInTheDocument()
  })

  it('un batido movido de su comida se quita con la dosis del plan, y debajo va su acción', async () => {
    const moved = { ...personWith([shake], true), profile: { shakeMeal: 'snack' } } as unknown as DayPerson
    render(<AddedRows person={moved} meal="breakfast" catalog={catalog} additions={api()} shakeAction={<p>Acción del batido</p>} />)
    expect(screen.getByText('Acción del batido')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Opciones de Batido' }))
    expect(await screen.findByRole('menuitem', { name: /^Volver a la dosis del plan, 30 g/ })).toBeInTheDocument()
  })

  it('el batido que sustituye a la comida se pinta sin «+»', () => {
    render(<AddedRows person={personWith([shake], false, true)} meal="breakfast" catalog={catalog} additions={api()} />)
    expect(screen.getByText('Batido')).toBeInTheDocument()
    expect(screen.queryByText('+ Batido')).not.toBeInTheDocument()
  })

  // En «Casa» la fila vive en media pantalla: la cantidad y el «⋯» bajan de línea antes que partir «Batido» letra a letra.
  it('en un hueco estrecho baja la cantidad de línea en lugar de partir «+ Batido»', () => {
    render(<AddedRows person={personWith([shake], false)} meal="breakfast" catalog={catalog} additions={api()} />)
    const label = screen.getByText('+ Batido')
    expect(label).toHaveClass('whitespace-nowrap')
    const row = screen.getByRole('button', { name: 'Opciones de Batido' }).closest('div.flex-wrap')
    expect(row).toContainElement(label)
  })

  it('no pinta nada en una comida sin añadidos', () => {
    const { container } = render(<AddedRows person={personWith([food], false)} meal="dinner" catalog={catalog} additions={api()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('mejora 80: un batido propuesto ofrece «Recalcular a X g» y lo recalcula', async () => {
    const additions = api()
    const proposed: MealAddition = { ...shake, grams: 50, proposed: true }
    render(
      <AddedRows person={personWith([proposed], false)} meal="breakfast" catalog={catalog} additions={additions} recalculate={() => ({ grams: 30 })} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Opciones de Batido' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /^Recalcular a 30 g/ }))
    expect(additions.resize).toHaveBeenCalledWith({ name: 'Daniel', meal: 'breakfast' }, proposed, 30)
  })

  it('mejora 80: un batido manual nunca ofrece recalcular', async () => {
    render(<AddedRows person={personWith([shake], false)} meal="breakfast" catalog={catalog} additions={api()} recalculate={() => ({ grams: 30 })} />)
    await userEvent.click(screen.getByRole('button', { name: 'Opciones de Batido' }))
    await screen.findByRole('menuitem', { name: /^Quitar batido añadido/ })
    expect(screen.queryByRole('menuitem', { name: /Recalcular/ })).not.toBeInTheDocument()
  })

  it('mejora 80: si ya no hace falta batido, no se ofrece recalcular a nada', async () => {
    const proposed: MealAddition = { ...shake, proposed: true }
    render(<AddedRows person={personWith([proposed], false)} meal="breakfast" catalog={catalog} additions={api()} recalculate={() => ({ grams: null })} />)
    await userEvent.click(screen.getByRole('button', { name: 'Opciones de Batido' }))
    await screen.findByRole('menuitem', { name: /^Quitar batido añadido/ })
    expect(screen.queryByRole('menuitem', { name: /Recalcular/ })).not.toBeInTheDocument()
  })
})
