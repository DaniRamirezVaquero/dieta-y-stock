import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { weekDiet } from '@/lib/planTestKit'
import type { OptionInfo } from '@/lib/planOptionInfo'
import { resolveWeek, type PlanRecords } from '@/lib/planResolve'
import { DayStrip } from './DayStrip'
import { OptionInfoLine } from './OptionInfoLine'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const MONDAY = '2026-11-02'
const PEOPLE = [
  { userId: 'u1', name: 'Dani' },
  { userId: 'u2', name: 'Ana' },
]
const EMPTY: PlanRecords = { choices: [], personChoices: [], away: [], batches: [] }
const days = (records: PlanRecords = EMPTY) => resolveWeek(MONDAY, [weekDiet()], records)

describe('OptionInfoLine', () => {
  const macros = (extra = {}) => new Map([['u1', { protein: 32.4, kcal: 410, lowProtein: false, lowKcal: false, ...extra }]])

  it('enseña proteína y kcal de la persona y que hay en casa', () => {
    const info: OptionInfo = { macros: macros(), stock: { state: 'ok' } }
    render(<OptionInfoLine info={info} userId="u1" />)
    expect(screen.getByText('32 g proteína · 410 kcal')).toBeInTheDocument()
    expect(screen.getByText(/Hay en casa/)).toBeInTheDocument()
  })

  it('dice qué falta', () => {
    const info: OptionInfo = { macros: macros(), stock: { state: 'missing', names: ['Pollo', 'Zanahoria'], main: true } }
    render(<OptionInfoLine info={info} userId="u1" />)
    expect(screen.getByText(/Falta Pollo y 1 más/)).toBeInTheDocument()
  })

  it('dice de quien falta que es cada semana', () => {
    const info: OptionInfo = { macros: macros(), stock: null }
    render(
      <OptionInfoLine
        info={info}
        people={[{ userId: 'u1', name: 'Dani', person: 1 }, { userId: 'u2', name: 'Ana', person: 2 }]}
        awayUserIds={['u1', 'u2']}
        awayTexts={{ u1: 'Fuera cada viernes' }}
      />,
    )
    expect(screen.getByText('Fuera cada viernes')).toBeInTheDocument()
    expect(screen.getByText('Fuera en esta comida')).toBeInTheDocument()
  })

  it('avisa de una opción muy baja sin ocultar sus datos', () => {
    const info: OptionInfo = { macros: macros({ protein: 0, kcal: 16, lowProtein: true, lowKcal: true }), stock: null }
    render(<OptionInfoLine info={info} userId="u1" />)
    expect(screen.getByText('0 g proteína · 16 kcal')).toBeInTheDocument()
    expect(screen.getByText(/Muy baja en proteína y kcal/)).toBeInTheDocument()
  })

  it('cada persona ve lo suyo y sin datos reserva el alto de la línea', () => {
    const info: OptionInfo = {
      macros: new Map([
        ['u1', { protein: 30, kcal: 400, lowProtein: false, lowKcal: false }],
        ['u2', { protein: 20, kcal: 300, lowProtein: false, lowKcal: false }],
      ]),
      stock: null,
    }
    const { container, rerender } = render(<OptionInfoLine info={info} userId="u2" />)
    expect(screen.getByText('20 g proteína · 300 kcal')).toBeInTheDocument()
    rerender(<OptionInfoLine info={undefined} userId="u2" />)
    expect(container.querySelector('[data-option-info-pending]')).not.toBeNull()
    expect(screen.queryByText(/proteína/)).not.toBeInTheDocument()
  })
})

describe('DayStrip', () => {
  const away: PlanRecords = { ...EMPTY, away: [{ date: '2026-11-06', meal: 'lunch', userId: 'u2' }] }

  it('dice en claro lo que tiene de especial cada día', () => {
    render(<DayStrip days={days(away)} selected={MONDAY} onSelect={() => {}} people={PEOPLE} />)
    expect(screen.getByRole('button', { name: 'Viernes 6 nov, Ana fuera' })).toHaveAttribute('title', 'Ana fuera')
    expect(screen.getByRole('button', { name: 'Sábado 7 nov, comida libre' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lunes 2 nov' })).not.toHaveAttribute('title')
  })

  it('marca el día sin dieta', () => {
    render(<DayStrip days={resolveWeek('2026-10-26', [weekDiet()], EMPTY)} selected="2026-10-26" onSelect={() => {}} people={PEOPLE} />)
    expect(screen.getByRole('button', { name: 'Lunes 26 oct, sin dieta' })).toBeInTheDocument()
  })

  const icons = (name: string | RegExp) => screen.getByRole('button', { name }).querySelectorAll('svg')

  it('lleva como mucho un icono por día: fuera gana a libre', () => {
    // El sábado es libre y además Ana está fuera: solo el avión.
    const both: PlanRecords = { ...EMPTY, away: [{ date: '2026-11-07', meal: 'dinner', userId: 'u2' }] }
    render(<DayStrip days={days(both)} selected={MONDAY} onSelect={() => {}} people={PEOPLE} />)
    expect(icons(/^Sábado 7 nov/)).toHaveLength(1)
    expect(icons(/^Lunes 2 nov/)).toHaveLength(0)
    // Sigue diciéndolo todo para el lector de pantalla.
    expect(screen.getByRole('button', { name: /^Sábado 7 nov.*Ana fuera.*comida libre/ })).toBeInTheDocument()
  })

  it('un día cambiado respecto al turno no lleva icono', () => {
    const changed: PlanRecords = { ...EMPTY, choices: [{ date: MONDAY, meal: 'breakfast', optionId: 'o-yogur' }] }
    render(<DayStrip days={days(changed)} selected={MONDAY} onSelect={() => {}} people={PEOPLE} />)
    expect(icons(/^Lunes 2 nov/)).toHaveLength(0)
  })

  it('sin dieta gana a todo lo demás', () => {
    render(<DayStrip days={resolveWeek('2026-10-26', [weekDiet()], EMPTY)} selected="2026-10-26" onSelect={() => {}} people={PEOPLE} />)
    expect(icons(/^Lunes 26 oct/)).toHaveLength(1)
  })
})
