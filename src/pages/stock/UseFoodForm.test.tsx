import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeFood } from '@/test/dayFixtures'

const spend = vi.hoisted(() => vi.fn())
vi.mock('@/lib/stock', () => ({ spendFoodStock: spend }))

import { UseFoodForm } from './UseFoodForm'
import { chooseUnit } from '@/test/chooseUnit'

describe('UseFoodForm', () => {
  beforeEach(() => spend.mockReset().mockResolvedValue({ data: 200, error: null }))

  it('en la unidad avanza de ¼ en ¼ y gasta sus gramos', async () => {
    const food = makeFood('milk', 'Leche', 60, 3, 5, 3, { units: [{ id: 'glass', name: 'Vaso', grams: 200 }], portionUnitId: 'glass' })
    render(<UseFoodForm householdId="h" food={food} onDone={vi.fn()} />)
    const field = screen.getByLabelText('Usar')
    expect(field).toHaveValue('1')
    await userEvent.click(screen.getByRole('button', { name: 'Más Vaso' }))
    expect(field).toHaveValue('1¼')
    await userEvent.click(screen.getByRole('button', { name: 'Usar' }))
    await waitFor(() => expect(spend).toHaveBeenCalledWith('h', 'milk', 250))
  })

  it('cambia a gramos, reinicia el valor y avanza según el paso en gramos', async () => {
    const food = makeFood('milk', 'Leche', 60, 3, 5, 3, { units: [{ id: 'glass', name: 'Vaso', grams: 200 }], portionUnitId: 'glass' })
    render(<UseFoodForm householdId="h" food={food} onDone={vi.fn()} />)
    await chooseUnit(userEvent.setup(), 'g')
    const field = screen.getByLabelText('Usar')
    expect(field).toHaveValue('50')
    fireEvent.click(screen.getByRole('button', { name: 'Más g' }))
    expect(field).toHaveValue('100')
    await userEvent.click(screen.getByRole('button', { name: 'Usar' }))
    await waitFor(() => expect(spend).toHaveBeenCalledWith('h', 'milk', 100))
  })
})
