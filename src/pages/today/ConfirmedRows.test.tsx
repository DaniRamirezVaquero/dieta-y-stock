import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { MealLog } from '@/lib/mealLogs'
import { ConfirmedRows } from './ConfirmedMeal'
import type { DayPerson } from './useDayPortions'

const person = (userId: string, displayName: string, color: 1 | 2) =>
  ({ member: { userId, displayName }, person: color }) as unknown as DayPerson
const DANI = person('u1', 'Dani', 1)
const ANA = person('u2', 'Ana', 2)
const log = (userId: string, status: MealLog['status'], extra: Partial<MealLog> = {}) =>
  ({ userId, status, awaySize: null, macros: null, ...extra }) as MealLog
const kcal = (value: number) => ({ macros: { kcal: value, protein: 0, carbs: 0, fat: 0 } })
const DISHES = new Map([
  ['u1', 'Lentejas con verduras y pollo'],
  ['u2', 'Puchero con verduras, pollo y garbanzos'],
])

const icons = (container: HTMLElement) => [...container.querySelectorAll('[data-choice] svg')].map((svg) => svg.getAttribute('class') ?? '')
const rows = () => screen.getAllByRole('listitem').map((row) => row.textContent?.replace(/\s+/g, ' '))

describe('ConfirmedRows', () => {
  it.each([
    ['eaten', 'lucide-utensils'],
    ['adjusted', 'lucide-utensils'],
    ['other', 'lucide-shuffle'],
    ['away', 'lucide-map-pin'],
    ['skipped', 'lucide-ban'],
    ['unrecorded', 'lucide-circle-dashed'],
  ] as const)('con «%s» enseña su icono, no un tic', (status, icon) => {
    const { container } = render(<ConfirmedRows people={[DANI]} logs={[log('u1', status)]} expanded={false} />)
    expect(icons(container)).toEqual([expect.stringContaining(icon)])
    expect(screen.getByText('Confirmada')).toBeInTheDocument()
  })

  it('una fila por persona con su icono en el fondo suave de su color, aunque hicieran lo mismo', () => {
    const { container } = render(
      <ConfirmedRows people={[DANI, ANA]} logs={[log('u2', 'eaten', kcal(540)), log('u1', 'eaten', kcal(540))]} expanded={false} />,
    )
    expect(rows()).toEqual(['Dani · comió · 540 kcal', 'Ana · comió · 540 kcal'])
    const [dani, ana] = container.querySelectorAll('[data-choice]')
    expect(dani).toHaveClass('size-7', 'bg-person-1/15', 'text-person-1')
    expect(ana).toHaveClass('size-7', 'bg-person-2/15', 'text-person-2')
  })

  it('una apuntada sola lo dice', () => {
    render(<ConfirmedRows people={[DANI]} logs={[log('u1', 'eaten', { autoConfirmed: true })]} expanded={false} />)
    expect(rows()).toEqual(['Dani · comió · apuntada sola'])
  })

  it('con platos distintos, cada fila lleva el suyo en una línea recortada', () => {
    render(
      <ConfirmedRows
        people={[DANI, ANA]}
        logs={[log('u1', 'other', kcal(612)), log('u2', 'away', { awaySize: 'heavy', ...kcal(820) })]}
        dishes={DISHES}
        expanded={false}
      />,
    )
    expect(screen.getByText('Lentejas con verduras y pollo')).toHaveClass('truncate')
    expect(screen.getByText('Puchero con verduras, pollo y garbanzos')).toHaveClass('truncate')
    expect(rows()[0]).toContain('Dani · otra cosa · 612 kcal')
    expect(rows()[1]).toContain('Ana · fuera de casa (copiosa) · 820 kcal')
  })

  it('desplegada, los platos se leen enteros', () => {
    render(<ConfirmedRows people={[DANI, ANA]} logs={[log('u1', 'eaten'), log('u2', 'eaten')]} dishes={DISHES} expanded />)
    expect(screen.getByText('Puchero con verduras, pollo y garbanzos')).not.toHaveClass('truncate')
  })
})
