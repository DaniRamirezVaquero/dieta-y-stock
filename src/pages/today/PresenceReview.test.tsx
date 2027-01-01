import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Food } from '@/lib/foods'
import { PresenceReview } from './PresenceReview'

const { setFoodPresence } = vi.hoisted(() => ({ setFoodPresence: vi.fn() }))
vi.mock('@/lib/foodPresence', () => ({ setFoodPresence }))

const food = { id: 'f1', name: 'Lechuga' } as Food
const presence = new Map([['f1', { foodId: 'f1', inStock: true, listWeek: null, changedAt: '2027-01-01T10:00:00Z' }]])
const onChanged = vi.fn()
const view = (stale = [{ food, days: 6 }]) =>
  render(<PresenceReview householdId="h1" stale={stale} presence={presence} titleClassName="" onChanged={onChanged} />)

beforeEach(() => {
  setFoodPresence.mockReset().mockResolvedValue({ data: null, error: null })
  onChanged.mockReset()
})

describe('PresenceReview', () => {
  it('«Sigue habiendo» renueva y «Deshacer» devuelve la fecha anterior', async () => {
    view()
    expect(screen.getByText('Lleva 6 días sin renovarse, revísalo')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Sigue habiendo: Lechuga' }))
    expect(setFoodPresence).toHaveBeenLastCalledWith('h1', 'f1', true, null)
    expect(onChanged).toHaveBeenCalled()

    await userEvent.click(await screen.findByRole('button', { name: 'Deshacer' }))
    expect(setFoodPresence).toHaveBeenLastCalledWith('h1', 'f1', true, null, '2027-01-01T10:00:00Z')
  })

  it('«No queda» apaga el «hay»', async () => {
    view()
    await userEvent.click(screen.getByRole('button', { name: 'No queda: Lechuga' }))
    expect(setFoodPresence).toHaveBeenLastCalledWith('h1', 'f1', false, null)
  })

  it('un fallo se dice', async () => {
    setFoodPresence.mockResolvedValue({ data: null, error: { message: 'No se ha podido marcar.' } })
    view()
    await userEvent.click(screen.getByRole('button', { name: 'Sigue habiendo: Lechuga' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido marcar.')
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('sin nada que revisar no pinta la sección', () => {
    view([])
    expect(screen.queryByRole('heading', { name: 'Revisar en casa' })).not.toBeInTheDocument()
  })
})
