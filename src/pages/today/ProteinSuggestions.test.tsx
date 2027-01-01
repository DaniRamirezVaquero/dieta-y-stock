import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ProteinSuggestion } from '@/lib/proteinSuggestions'
import { ProteinSuggestions, suggestionText } from './ProteinSuggestions'
import type { AdditionApi } from './useAdditions'
import type { DayPerson } from './useDayPortions'

const egg: ProteinSuggestion = { meal: 'breakfast', foodId: 'f-egg', foodName: 'Huevo', grams: 60, units: 1, unitName: 'huevo', proteinG: 7 } as ProteinSuggestion
const ham: ProteinSuggestion = { meal: 'snack', foodId: 'f-ham', foodName: 'Pavo', grams: 40, units: null, unitName: null, proteinG: 8 } as ProteinSuggestion
const person = { member: { userId: 'u1', displayName: 'Daniel' } } as unknown as DayPerson
const api = (): AdditionApi => ({ busy: false, error: null, add: vi.fn(), switchShake: vi.fn(), raiseShake: vi.fn(), resize: vi.fn(), remove: vi.fn(), move: vi.fn() })

describe('suggestionText', () => {
  it('usa la unidad si la hay y los gramos si no', () => {
    expect(suggestionText(egg)).toBe('+ 1 huevo en el desayuno')
    expect(suggestionText({ ...egg, units: 2 })).toBe('+ 2 huevos en el desayuno')
    expect(suggestionText(ham)).toBe('+ 40 g de pavo en la merienda')
    expect(suggestionText({ ...egg, foodName: 'Clara', unitName: 'bote', units: 1 })).toBe('+ 1 bote de clara en el desayuno')
  })
})

describe('ProteinSuggestions', () => {
  it('sin comida a la que añadir o sin sugerencias no pinta nada', () => {
    const { container, rerender } = render(<ProteinSuggestions result={{ kind: 'no_meal' }} person={person} date="2026-12-05" additions={api()} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<ProteinSuggestions result={{ kind: 'ok', suggestions: [] }} person={person} date="2026-12-05" additions={api()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('sin alimentos ricos en casa lo dice', () => {
    render(<ProteinSuggestions result={{ kind: 'no_food' }} person={person} date="2026-12-05" additions={api()} />)
    expect(screen.getByText('No hay en casa nada rico en proteína para añadir.')).toBeInTheDocument()
  })

  it('un toque apunta lo sugerido a su comida como proteína', async () => {
    const additions = api()
    render(<ProteinSuggestions result={{ kind: 'ok', suggestions: [egg, ham] }} person={person} date="2026-12-05" additions={additions} />)
    await userEvent.click(screen.getByRole('button', { name: /1 huevo en el desayuno/ }))
    expect(additions.add).toHaveBeenCalledWith(
      { name: 'Daniel', meal: 'breakfast' },
      { date: '2026-12-05', meal: 'breakfast', userId: 'u1', foodId: 'f-egg', grams: 60, kind: 'protein' },
      'Huevo',
    )
  })
})
