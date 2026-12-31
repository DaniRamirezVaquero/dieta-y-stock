import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { draftFromProposal, type DraftPack } from '@/lib/packDraft'
import type { ProposedPack } from '@/lib/packProposal'
import { PackRow } from './PackRow'

const row = (draft: DraftPack) =>
  render(
    <ul>
      <PackRow draft={draft} number={3} onGrams={vi.fn()} onReset={vi.fn()} onRemove={vi.fn()} />
    </ul>,
  )

const proposed = (patch: Partial<ProposedPack> = {}): DraftPack =>
  draftFromProposal([
    { mealDate: '2027-01-01', meal: 'lunch', cut: null, grams: 240, dishName: 'Lentejas con verduras y pollo', ...patch },
  ])[0]

describe('PackRow', () => {
  it('enseña el plato como texto principal y la comida con su fecha como secundario', () => {
    row(proposed())
    const dish = screen.getByText('Lentejas con verduras y pollo')
    const meal = screen.getByText('Almuerzo · vie 1')
    expect(dish.className).toContain('truncate')
    expect(meal.className).toContain('truncate')
    expect(meal.className).toContain('text-muted-foreground')
  })

  it('el corte va en la línea secundaria, tras la fecha', () => {
    row(proposed({ cut: 'en tiras', dishName: 'Fajitas de pollo' }))
    expect(screen.getByText('Fajitas de pollo')).toBeInTheDocument()
    expect(screen.getByText('Almuerzo · vie 1 · en tiras')).toBeInTheDocument()
  })

  it('un plato muy largo se trunca en una línea sin mover el peso', () => {
    row(proposed({ dishName: 'Arroz tres delicias con filetes de pollo y verduras de temporada' }))
    const dish = screen.getByText('Arroz tres delicias con filetes de pollo y verduras de temporada')
    expect(dish.className).toContain('truncate')
    expect(screen.getByLabelText('Peso del paquete 3, gramos')).toHaveValue('240')
  })

  it('sin nombre de plato se queda la comida con su fecha, y el corte debajo', () => {
    row(proposed({ dishName: null, cut: 'en filetes' }))
    expect(screen.getByText('Almuerzo · vie 1')).toBeInTheDocument()
    expect(screen.getByText('en filetes')).toBeInTheDocument()
  })

  it('el paquete de restos se lee «Restos», sin comida asignada, y se puede quitar', () => {
    row({ key: 'free-1', proposal: null, grams: '250', label: 'Restos' })
    expect(screen.getByText('Restos')).toBeInTheDocument()
    expect(screen.getByText('Sin comida asignada')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /Etiqueta/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Quitar' })).toBeInTheDocument()
  })
})
