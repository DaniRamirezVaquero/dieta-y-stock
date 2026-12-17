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
    expect(screen.getByText(/hay en casa/)).toBeInTheDocument()
  })

  it('dice qué falta', () => {
    const info: OptionInfo = { macros: macros(), stock: { state: 'missing', names: ['Pollo', 'Zanahoria'], main: true } }
    render(<OptionInfoLine info={info} userId="u1" />)
    expect(screen.getByText(/falta Pollo y 1 más/)).toBeInTheDocument()
  })

  it('avisa de una opción muy baja sin ocultar sus datos', () => {
    const info: OptionInfo = { macros: macros({ protein: 0, kcal: 16, lowProtein: true, lowKcal: true }), stock: null }
    render(<OptionInfoLine info={info} userId="u1" />)
    expect(screen.getByText('0 g proteína · 16 kcal')).toBeInTheDocument()
    expect(screen.getByText(/muy baja en proteína y kcal/)).toBeInTheDocument()
  })

  it('cada persona ve lo suyo y sin datos no pinta nada', () => {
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
    expect(container).toBeEmptyDOMElement()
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
})
