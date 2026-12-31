import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { makeFood } from '@/test/dayFixtures'
import type { StockItem } from '@/lib/stock'
import { partSetup } from '@/lib/stockPart'
import { MovePart } from './MovePart'
import { chooseUnit } from '@/test/chooseUnit'

const item: StockItem = { id: 's', foodId: 'f', dishId: null, location: 'pantry', openedOn: null, listWeek: null, createdAt: '2026-01-01', quantity: 1200 }
const food = makeFood('f', 'Leche', 60, 3, 5, 3, { units: [{ id: 'brik', name: 'Brik', grams: 400 }], purchaseUnitId: 'brik' })

describe('MovePart', () => {
  it('al pedir todos los paquetes mueve el recipiente completo', async () => {
    const onMove = vi.fn()
    render(<MovePart item={item} setup={partSetup(item, food)!} busy={false} onMove={onMove} />)
    await userEvent.click(screen.getByRole('button', { name: 'Mover una parte' }))
    await userEvent.click(screen.getByRole('button', { name: 'Más' }))
    await userEvent.click(screen.getByRole('button', { name: 'Más' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mover' }))
    expect(onMove).toHaveBeenCalledWith(1200, 'fridge')
  })

  it('cambia entre paquetes y gramos y limita el movimiento a lo que queda', async () => {
    const onMove = vi.fn()
    render(<MovePart item={item} setup={partSetup(item, food)!} busy={false} onMove={onMove} />)
    await userEvent.click(screen.getByRole('button', { name: 'Mover una parte' }))
    expect(screen.getByLabelText('Cantidad')).toHaveValue('1')
    await chooseUnit(userEvent.setup(), 'g')
    expect(screen.getByLabelText('Cantidad')).toHaveValue('400')
    await userEvent.clear(screen.getByLabelText('Cantidad'))
    await userEvent.type(screen.getByLabelText('Cantidad'), '2000')
    await userEvent.click(screen.getByRole('button', { name: 'Mover' }))
    expect(onMove).not.toHaveBeenCalled()
    await userEvent.clear(screen.getByLabelText('Cantidad'))
    await userEvent.type(screen.getByLabelText('Cantidad'), '1200')
    await userEvent.click(screen.getByRole('button', { name: 'Mover' }))
    expect(onMove).toHaveBeenCalledWith(1200, 'fridge')
  })

  it('al pasar a gramos todos los paquetes no se sale de lo que queda', async () => {
    const onMove = vi.fn()
    const almost = { ...item, quantity: 1199.6 }
    render(<MovePart item={almost} setup={partSetup(almost, food)!} busy={false} onMove={onMove} />)
    await userEvent.click(screen.getByRole('button', { name: 'Mover una parte' }))
    await userEvent.click(screen.getByRole('button', { name: 'Más' }))
    await userEvent.click(screen.getByRole('button', { name: 'Más' }))
    await chooseUnit(userEvent.setup(), 'g')
    await userEvent.click(screen.getByRole('button', { name: 'Mover' }))
    expect(onMove).toHaveBeenCalledWith(1199.6, 'fridge')
  })

  it('si al sacar del congelador quedaría un resto, pregunta antes (issue 420)', async () => {
    const onMove = vi.fn()
    const frozen = { ...item, location: 'freezer' as const, quantity: 360 }
    render(<MovePart item={frozen} setup={{ pack: null, initial: 300, max: 360 }} busy={false} onMove={onMove} />)
    await userEvent.click(screen.getByRole('button', { name: 'Mover una parte' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mover' }))

    expect(screen.getByText(/Quedarían 60 g en el congelador\./)).toBeInTheDocument()
    expect(onMove).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Dejar 60 g' }))
    expect(onMove).toHaveBeenLastCalledWith(300, 'fridge', true)
    await userEvent.click(screen.getByRole('button', { name: 'Sacar los 360 g' }))
    expect(onMove).toHaveBeenLastCalledWith(360, 'fridge')
  })
})
