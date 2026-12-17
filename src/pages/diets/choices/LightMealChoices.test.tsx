import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { draftFromDiet, lightSlots } from '@/lib/dietChoices'
import { diet, option, slot } from '@/lib/planTestKit'
import { LightMealChoices } from './LightMealChoices'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const DIET = diet('d1', '2026-11-02', [
  slot('s-bk', 'breakfast', null, null, [option('a', 'Avena'), option('b', 'Tostadas')]),
  slot('s-sn', 'snack', null, null, [option('c', 'Fruta')]),
])

describe('LightMealChoices', () => {
  const show = (meal: 'breakfast' | 'snack') => {
    const slots = lightSlots(DIET).find((item) => item.meal === meal)?.slots ?? [{ slot: DIET.slots[1], label: 'Todos los días' }]
    render(<LightMealChoices meal={meal} slots={slots} draft={draftFromDiet(DIET)} error={null} onToggle={() => {}} />)
  }

  it('explica el turno cuando hay varias opciones', () => {
    show('breakfast')
    expect(screen.getByText('Las que marques se turnan: un día cada una, en este orden.')).toBeInTheDocument()
  })
  it('no lo dice con una sola opción', () => {
    show('snack')
    expect(screen.queryByText(/se turnan/)).not.toBeInTheDocument()
  })
})
