import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DietSummary } from '@/lib/diets'
import { DietValidityForm } from './DietValidityForm'

const mocks = vi.hoisted(() => ({ update: vi.fn(), count: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/dietValidity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dietValidity')>()),
  updateDietValidity: mocks.update,
  countChoicesInRange: mocks.count,
}))

const mk = (id: string, startsOn: string): DietSummary => ({ id, name: `Dieta ${id}`, startsOn, firstMeal: 'breakfast', rotationWeeks: 1, weekShifts: [] })
const A = mk('a', '2026-11-02')
const B = mk('b', '2026-11-16')

function setup(diet = B) {
  const onSaved = vi.fn()
  render(<DietValidityForm diet={diet} householdId="h1" diets={[A, B]} onSaved={onSaved} onCancel={vi.fn()} />)
  return { onSaved, user: userEvent.setup() }
}

describe('DietValidityForm', () => {
  beforeEach(() => {
    mocks.update.mockReset().mockResolvedValue({ data: null, error: null })
    mocks.count.mockReset().mockResolvedValue({ data: 0, error: null })
  })

  it('guarda sin avisos si el cambio no pisa nada', async () => {
    const { user, onSaved } = setup()
    const date = screen.getByLabelText('Empieza el')
    await user.clear(date)
    await user.type(date, '2026-11-20')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(mocks.update).toHaveBeenCalledWith('b', { name: 'Dieta b', startsOn: '2026-11-20', firstMeal: 'breakfast' })
  })

  it('avisa en línea de una fecha duplicada y no deja guardar', async () => {
    const { user } = setup()
    const date = screen.getByLabelText('Empieza el')
    await user.clear(date)
    await user.type(date, '2026-11-02')
    expect(screen.getByRole('alert')).toHaveTextContent('otra dieta')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  })

  it('pide confirmar si hay comidas ya elegidas en el tramo', async () => {
    mocks.count.mockResolvedValue({ data: 3, error: null })
    const { user, onSaved } = setup()
    const date = screen.getByLabelText('Empieza el')
    await user.clear(date)
    await user.type(date, '2026-11-18')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/3 comidas ya elegidas/)).toBeInTheDocument()
    expect(mocks.update).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Guardar de todos modos' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })

  it('avisa de días sin dieta al retrasar la primera dieta', async () => {
    const { user } = setup(A)
    const date = screen.getByLabelText('Empieza el')
    await user.clear(date)
    await user.type(date, '2026-11-05')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/no habrá ninguna dieta/)).toBeInTheDocument()
  })
})
