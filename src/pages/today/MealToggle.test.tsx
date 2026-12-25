import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MealToggle } from './MealToggle'

const DISHES = [
  { userId: 'u1', name: 'Dani', person: 1 as const, dish: 'Lentejas con verduras y pollo' },
  { userId: 'u2', name: 'Ana', person: 2 as const, dish: 'Puchero con verduras, pollo y garbanzos' },
]
const setup = (extra: Partial<Parameters<typeof MealToggle>[0]> = {}) =>
  render(
    <MealToggle expanded={false} label="Almuerzo · 14:00" isNow={false} dish="Lentejas con verduras y pollo" missingBadge={null} controls="x" onToggle={vi.fn()} {...extra} />,
  )

describe('MealToggle', () => {
  it('con platos distintos, plegada pone uno por fila y recortado, sin juntarlos', () => {
    setup({ dishes: DISHES })
    expect(screen.getByText('Lentejas con verduras y pollo')).toHaveClass('truncate')
    expect(screen.getByText('Puchero con verduras, pollo y garbanzos')).toHaveClass('truncate')
    expect(screen.getByRole('button')).not.toHaveTextContent('pollo · Puchero')
    // El nombre no se parte para dejar sitio al plato: lo que se recorta es el plato.
    expect(screen.getByText('Ana').closest('.shrink-0')).not.toBeNull()
  })

  it('fuera: sello con el pin, el plato tachado y la etiqueta con a quiénes afecta', () => {
    const { container } = setup({ uneaten: { kind: 'away', text: 'Dani y Ana · no sale del stock' } })
    expect(container.querySelector('[data-seal="away"] .lucide-map-pin')).not.toBeNull()
    expect(screen.getByText('Lentejas con verduras y pollo')).toHaveClass('line-through', 'text-muted-foreground')
    expect(screen.getByText('Fuera')).toHaveAttribute('data-slot', 'badge')
    expect(screen.getByText('Dani y Ana · no sale del stock')).toBeInTheDocument()
  })

  it('sin registrar: sello de círculo discontinuo y su etiqueta', () => {
    const { container } = setup({ uneaten: { kind: 'unrecorded', text: 'Dani · no cuenta en el día' } })
    expect(container.querySelector('[data-seal="unrecorded"] .lucide-circle-dashed')).not.toBeNull()
    expect(screen.getByText('Sin registrar')).toHaveAttribute('data-slot', 'badge')
  })

  it('saltada: sello de prohibido, el plato tachado y su etiqueta', () => {
    const { container } = setup({ uneaten: { kind: 'skipped', text: 'Dani · no sale del stock' } })
    expect(container.querySelector('[data-seal="skipped"] .lucide-ban')).not.toBeNull()
    expect(screen.getByText('Lentejas con verduras y pollo')).toHaveClass('line-through', 'text-muted-foreground')
    expect(screen.getByText('Saltada')).toHaveAttribute('data-slot', 'badge')
    expect(screen.getByText('Dani · no sale del stock')).toBeInTheDocument()
  })

  it('sin comer y desplegada, el chevron va arriba, a la altura del «⋯»', () => {
    setup({ expanded: true, uneaten: { kind: 'away', text: 'Dani y Ana · no sale del stock' }, menu: <button type="button">Más</button> })
    expect(screen.getByRole('button', { name: /Almuerzo/ }).querySelector('svg.lucide-chevron-down')).toHaveClass('self-start')
  })

  it('sin comer y con platos distintos, cada plato va tachado en su fila: recortado plegada y entero desplegada', () => {
    const uneaten = { kind: 'away' as const, text: 'Dani y Ana · no sale del stock' }
    const folded = setup({ dishes: DISHES, uneaten })
    expect(screen.getByText('Puchero con verduras, pollo y garbanzos')).toHaveClass('line-through', 'truncate')
    folded.unmount()
    setup({ dishes: DISHES, expanded: true, uneaten })
    for (const { dish } of DISHES) {
      expect(screen.getByText(dish)).toHaveClass('line-through', 'break-words')
      expect(screen.getByText(dish)).not.toHaveClass('truncate')
    }
  })

  it('sin comer, plegada con «⋯» también lleva chevron, igual que sin menú o desplegada', () => {
    const uneaten = { kind: 'away' as const, text: 'Dani · no sale del stock' }
    const folded = setup({ uneaten, menu: <button type="button">⋯</button> })
    expect(folded.container.querySelector('.lucide-chevron-down')).not.toBeNull()
    folded.unmount()
    const open = setup({ uneaten, expanded: true, menu: <button type="button">⋯</button> })
    expect(open.container.querySelector('.lucide-chevron-down')).not.toBeNull()
    open.unmount()
    expect(setup({ uneaten }).container.querySelector('.lucide-chevron-down')).not.toBeNull()
  })

  it('confirmada con platos distintos, la cabecera es solo la comida y la hora', () => {
    setup({ dishes: DISHES, confirmed: true })
    expect(screen.getByRole('button')).toHaveTextContent(/^Almuerzo · 14:00$/)
  })

  it('confirmada con el mismo plato, el título se corta a dos líneas plegada y se lee entero desplegada', () => {
    const { unmount } = setup({ confirmed: true })
    expect(screen.getByText('Lentejas con verduras y pollo')).toHaveClass('line-clamp-2')
    unmount()
    setup({ confirmed: true, expanded: true })
    expect(screen.getByText('Lentejas con verduras y pollo')).not.toHaveClass('line-clamp-2')
  })

  it('confirmada con otra cosa o fuera con registro: el plato del plan va tachado, sin sello', () => {
    const { container } = setup({ confirmed: true, struck: true })
    expect(screen.getByText('Lentejas con verduras y pollo')).toHaveClass('line-through', 'text-muted-foreground')
    expect(container.querySelector('[data-seal]')).toBeNull()
  })

  it('confirmada según el plan: el plato sin tachar', () => {
    setup({ confirmed: true })
    expect(screen.getByText('Lentejas con verduras y pollo')).not.toHaveClass('line-through')
  })

  it('con platos por persona, solo se tacha el de quien no lo comió', () => {
    setup({ confirmed: false, dishes: [{ ...DISHES[0], struck: true }, DISHES[1]] })
    expect(screen.getByText(DISHES[0].dish)).toHaveClass('line-through')
    expect(screen.getByText(DISHES[1].dish)).not.toHaveClass('line-through')
  })
})
