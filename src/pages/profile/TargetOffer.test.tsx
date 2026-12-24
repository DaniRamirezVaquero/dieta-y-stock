import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { DailyTarget } from '@/lib/targets'
import { TargetOffer } from './TargetOffer'

const mocks = vi.hoisted(() => ({ saveTargetOffer: vi.fn() }))
vi.mock('@/lib/profiles', () => mocks)

const current = { kcal: 2356, proteinG: 164, fatG: 66, carbsG: 277, tdeeKcal: 2506, weightKg: 82 } as DailyTarget
const recommended = { ...current, kcal: 2006, proteinG: 148, fatG: 67, carbsG: 203 }

function setup(data: object) {
  mocks.saveTargetOffer.mockResolvedValue({ data, error: null })
  const onChange = vi.fn()
  render(<TargetOffer householdId="h1" userId="u1" current={current} recommended={recommended} onChange={onChange} />)
  return onChange
}

describe('TargetOffer', () => {
  it('compara y aplica el recomendado', async () => {
    const onChange = setup({ targetMode: 'recommended' })
    expect(screen.getByText('Táper recomienda 2.006 kcal')).toBeInTheDocument()
    expect(screen.getByText(/350 menos que ahora/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Usar recomendado' }))
    expect(mocks.saveTargetOffer).toHaveBeenCalledWith('h1', 'u1', { use: true })
    expect(onChange).toHaveBeenCalledWith({ targetMode: 'recommended' })
  })

  it('«Ahora no» recuerda las kcal ofrecidas', async () => {
    setup({ targetOfferKcal: 2006 })
    await userEvent.click(screen.getByRole('button', { name: 'Ahora no' }))
    expect(mocks.saveTargetOffer).toHaveBeenCalledWith('h1', 'u1', { use: false, kcal: 2006 })
  })
})
