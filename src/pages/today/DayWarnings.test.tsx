import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { DayWarning } from '@/lib/dayWarnings'
import { DayWarnings } from './DayWarnings'

const shortfall = (reason: 'capped' | 'at_max'): DayWarning => ({
  key: 'ana-protein', userId: 'ana', name: 'Ana', kind: 'shortfall', grams: 40, reason, hasShake: false,
})

describe('DayWarnings', () => {
  it('capped: dice que la dieta trae menos y no se fuerza, con calma', () => {
    render(<DayWarnings warnings={[shortfall('capped')]} />)
    const text = screen.getByRole('status').textContent ?? ''
    expect(text).toContain('le faltan 40 g de proteína hoy')
    expect(text).toContain('La dieta de hoy trae menos proteína que tu objetivo y no se fuerza.')
    expect(text).toContain('Si es cosa de la nutricionista, no hace falta hacer nada.')
    expect(text).not.toMatch(/error/i)
  })

  it('el enlace del aviso de proteína baja concuerda con la comida', () => {
    const low: DayWarning = {
      key: 'ana-low', userId: 'ana', name: 'Ana', kind: 'protein_low', meal: 'lunch', forecastG: 80, targetG: 96,
    } as DayWarning
    render(
      <MemoryRouter>
        <DayWarnings warnings={[low]} mealLink={() => '/'} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: 'Ver el almuerzo' })).toBeInTheDocument()
  })

  it('at_max sigue con su texto', () => {
    render(<DayWarnings warnings={[shortfall('at_max')]} />)
    expect(screen.getByRole('status').textContent).toContain('ración máxima')
    expect(screen.getByRole('status').textContent).toContain('añade proteína a mano')
  })
})
