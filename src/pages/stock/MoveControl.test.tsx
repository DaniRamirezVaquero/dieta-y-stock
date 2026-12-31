import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeFood } from '@/test/dayFixtures'
import { chooseUnit } from '@/test/chooseUnit'
import type { StockItem } from '@/lib/stock'
import { MoveControl } from './MoveControl'

const item: StockItem = { id: 's', foodId: 'f', dishId: null, location: 'pantry', openedOn: null, listWeek: null, createdAt: '2026-01-01', quantity: 1200 }
const food = makeFood('f', 'Leche', 60, 3, 5, 3, { units: [{ id: 'brik', name: 'Brik', grams: 400 }], purchaseUnitId: 'brik' })
const onMove = vi.fn()

const show = (extra: Partial<StockItem> = {}, of = food) => render(<MoveControl item={{ ...item, ...extra }} food={of} busy={false} onMove={onMove} />)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

describe('MoveControl', () => {
  beforeEach(() => onMove.mockReset())

  it('mueve todo de un toque, con un botón por cada sitio al que puede ir', async () => {
    show()
    const group = screen.getByRole('group', { name: 'Mover' })
    expect(within(group).getByRole('button', { name: 'Todo' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /despensa/ })).not.toBeInTheDocument()
    await click('Mover todo al congelador')
    expect(onMove).toHaveBeenCalledWith('freezer', {})
  })

  it('«Una parte» propone un paquete, dice lo que se queda y al pedirlos todos mueve el envase', async () => {
    show()
    await click('Una parte')
    expect(screen.getByLabelText('Cantidad')).toHaveValue('1')
    expect(screen.getByText('Se quedan 2 briks en la despensa')).toBeInTheDocument()
    await click('Más')
    expect(screen.getByText('Se queda 1 brik en la despensa')).toBeInTheDocument()
    await click('Más')
    expect(screen.getByText('Se mueve todo')).toBeInTheDocument()
    await click('Mover 3 briks a la nevera')
    expect(onMove).toHaveBeenCalledWith('fridge', { grams: 1200 })
  })

  it('en gramos no deja mover más de lo que queda', async () => {
    show()
    await click('Una parte')
    await chooseUnit(userEvent.setup(), 'g')
    const field = screen.getByLabelText('Cantidad')
    expect(field).toHaveValue('400')
    await userEvent.clear(field)
    await userEvent.type(field, '2000')
    await userEvent.click(screen.getByRole('button', { name: /a la nevera$/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('Pon una cantidad de 1 a 1200 g.')
    expect(onMove).not.toHaveBeenCalled()
  })

  it('al pasar a gramos todos los paquetes no se sale de lo que queda', async () => {
    show({ quantity: 1199.6 })
    await click('Una parte')
    await click('Más')
    await click('Más')
    await chooseUnit(userEvent.setup(), 'g')
    await userEvent.click(screen.getByRole('button', { name: /a la nevera$/ }))
    expect(onMove).toHaveBeenCalledWith('fridge', { grams: 1199.6 })
  })

  it('un plato no se parte', () => {
    show({ foodId: null, dishId: 'd', quantity: 3 }, undefined)
    expect(screen.queryByRole('button', { name: 'Una parte' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mover todo al congelador' })).toBeInTheDocument()
  })

  it('pregunta si se ha descongelado en el sitio de los destinos, y al cancelar devuelve el foco', async () => {
    show({ location: 'fridge' }, { ...food, thawYield: 0.8 })
    await click('Mover todo al congelador')
    expect(screen.getByText('¿Se ha descongelado del todo?')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mover todo al congelador' })).not.toBeInTheDocument()
    await click('Cancelar')
    expect(screen.getByRole('button', { name: 'Mover todo al congelador' })).toHaveFocus()
    expect(onMove).not.toHaveBeenCalled()
    await click('Mover todo al congelador')
    await click('Sí, ya sin glaseado')
    expect(onMove).toHaveBeenCalledWith('freezer', { thawed: true })
  })

  it('avisa antes de dejar en la despensa algo del congelador, y cambiar de modo cierra el aviso', async () => {
    show({ location: 'freezer' })
    await click('Mover todo a la despensa')
    expect(screen.getByText(/En la despensa se estropea/)).toBeInTheDocument()
    await click('Una parte')
    expect(screen.queryByText(/En la despensa se estropea/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /a la despensa$/ }))
    await click('Mover a la despensa')
    expect(onMove).toHaveBeenCalledWith('pantry', { grams: 400 })
  })

  it('si en el congelador quedaría un resto, pregunta antes de sacar (issue 420)', async () => {
    show({ location: 'freezer', quantity: 360 }, { ...food, units: [], purchaseUnitId: null })
    const part = async () => {
      await click('Una parte')
      await userEvent.clear(screen.getByLabelText('Cantidad (g)'))
      await userEvent.type(screen.getByLabelText('Cantidad (g)'), '300')
      await click('Mover 300 g a la nevera')
    }
    await part()
    expect(screen.getByText(/Quedarían 60 g en el congelador\./)).toBeInTheDocument()
    expect(screen.queryByText(/^Se queda/)).not.toBeInTheDocument()
    expect(onMove).not.toHaveBeenCalled()

    await click('Dejar 60 g')
    expect(onMove).toHaveBeenLastCalledWith('fridge', { grams: 300, keep: true })
    await part()
    await click('Sacar los 360 g')
    expect(onMove).toHaveBeenLastCalledWith('fridge', {})
  })
})
