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
    render(<DayWarnings userId="leo" isToday warnings={[shortfall('capped')]} />)
    const text = screen.getByRole('listitem').textContent ?? ''
    expect(text).toContain('le faltan 40 g de proteína hoy')
    expect(text).toContain('La dieta de hoy trae menos proteína que su objetivo y no se fuerza.')
    expect(text).toContain('Si es cosa de su nutricionista, no hace falta hacer nada.')
    expect(text).not.toMatch(/error/i)
  })

  it('el enlace del aviso de proteína baja concuerda con la comida', () => {
    const low: DayWarning = {
      key: 'ana-low', userId: 'ana', name: 'Ana', kind: 'protein_low', meal: 'lunch', forecastG: 80, targetG: 96,
    } as DayWarning
    render(
      <MemoryRouter>
        <DayWarnings userId="leo" isToday warnings={[low]} mealLink={() => '/'} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: 'Ver el almuerzo' })).toBeInTheDocument()
  })

  it('at_max sigue con su texto', () => {
    render(<DayWarnings userId="leo" isToday warnings={[shortfall('at_max')]} />)
    expect(screen.getByRole('listitem').textContent).toContain('ración máxima')
    expect(screen.getByRole('listitem').textContent).toContain('añade proteína a mano')
  })

  it('at_max dice que ya cuenta el batido cuando lo lleva', () => {
    render(<DayWarnings userId="leo" isToday warnings={[{ ...shortfall('at_max'), hasShake: true } as DayWarning]} />)
    expect(screen.getByRole('listitem').textContent).toContain('Los platos ya llevan la ración máxima y ya cuenta el batido.')
  })

  it('a quien mira le habla de tú y de los demás, por su nombre', () => {
    const low = (userId: string, name: string): DayWarning => ({ key: userId, userId, name, kind: 'protein_low', meal: 'lunch', forecastG: 80, targetG: 96 })
    render(<DayWarnings userId="ana" isToday warnings={[shortfall('capped'), low('ana', 'Ana'), low('leo', 'Leo')]} />)
    const [short, mine, other] = screen.getAllByRole('listitem').map((item) => item.textContent)
    expect(short).toContain('Te faltan 40 g de proteína hoy La dieta de hoy trae menos proteína que tu objetivo')
    expect(short).toContain('Si es cosa de tu nutricionista')
    expect(mine).toContain('Hoy vas a quedarte en ~80 g de proteína Tu objetivo es 96.')
    expect(other).toContain('Hoy Leo va a quedarse en ~80 g de proteína')
  })

  it('de otro día no dice «hoy»', () => {
    const shake: DayWarning = { key: 's', userId: 'ana', name: 'Ana', kind: 'shake', meal: 'lunch', reason: 'free' }
    render(<DayWarnings userId="leo" isToday={false} warnings={[shortfall('capped'), shake, { ...shake, key: 'm', reason: 'missing' }]} />)
    const texts = screen.getAllByRole('listitem').map((item) => item.textContent)
    expect(texts.join(' ')).not.toMatch(/hoy/i)
    expect(texts[1]).toBe('El batido de Ana no se ha añadido El almuerzo de ese día es libre.')
    expect(texts[2]).toBe('El batido de Ana no se ha añadido La dieta no tiene almuerzo ese día.')
  })
})
