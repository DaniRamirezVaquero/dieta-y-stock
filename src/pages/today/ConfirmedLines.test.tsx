import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { MealLog } from '@/lib/mealLogs'
import { ConfirmedLines } from './ConfirmedMeal'
import type { DayPerson } from './useDayPortions'

const DANI = { member: { userId: 'u1', displayName: 'Dani' }, person: 1 } as unknown as DayPerson
const NOTE = 'Fuera de casa: menú del día con ensalada, filete con patatas (dejé un tercio), un refresco y un café con leche'

describe('ConfirmedLines', () => {
  it('lo que se comió fuera se lee entero: la nota no se corta con «…»', () => {
    const log = { userId: 'u1', status: 'away', awaySize: null, macros: { kcal: 1300, protein: 0, carbs: 0, fat: 0 }, estimate: { text: NOTE } } as unknown as MealLog
    render(<ConfirmedLines people={[DANI]} logs={[log]} />)
    const note = screen.queryByText(NOTE)
    // Si el modelo de la nota cambia y no aparece, el test debe fallar y no pasar en falso.
    expect(note).toBeInTheDocument()
    expect(note?.className).not.toMatch(/line-clamp/)
  })

  it('con `named: false` no repite el nombre que ya dice la cabecera y deja el resto', () => {
    const log = { userId: 'u1', status: 'away', awaySize: null, macros: { kcal: 1300, protein: 0, carbs: 0, fat: 0 }, estimate: { text: NOTE } } as unknown as MealLog
    render(<ConfirmedLines people={[DANI]} logs={[log]} named={false} />)
    expect(screen.queryByText('Dani')).not.toBeInTheDocument()
    expect(screen.getByText(/1\.300 kcal estimadas/)).toBeInTheDocument()
    expect(screen.getByText(NOTE)).toBeInTheDocument()
  })

  it('con `named: false` tampoco repite «fuera de casa» a secas, pero sí el tamaño', () => {
    const estimated = { userId: 'u1', status: 'away', awaySize: null, macros: { kcal: 900, protein: 0, carbs: 0, fat: 0 }, estimate: { text: 'menú' } } as unknown as MealLog
    const sized = { userId: 'u1', status: 'away', awaySize: 'normal', macros: { kcal: 700, protein: 0, carbs: 0, fat: 0 } } as unknown as MealLog
    const { rerender } = render(<ConfirmedLines people={[DANI]} logs={[estimated]} named={false} />)
    expect(screen.queryByText('fuera de casa')).not.toBeInTheDocument()
    rerender(<ConfirmedLines people={[DANI]} logs={[sized]} named={false} />)
    expect(screen.getByText(/fuera de casa \(/)).toBeInTheDocument()
  })

  it('con `named: false` pero líneas distintas, sí nombra a cada uno para saber de quién es cada cifra', () => {
    const ANA = { member: { userId: 'u2', displayName: 'Ana' }, person: 2 } as unknown as DayPerson
    const mk = (userId: string, kcal: number) => ({ userId, status: 'away', awaySize: null, macros: { kcal, protein: 40, carbs: 50, fat: 20 }, estimate: { text: `Menú ${kcal}` } }) as unknown as MealLog
    render(<ConfirmedLines people={[DANI, ANA]} logs={[mk('u1', 1300), mk('u2', 900)]} named={false} />)
    expect(screen.getByText('Dani')).toBeInTheDocument()
    expect(screen.getByText('Ana')).toBeInTheDocument()
  })

  it('el desglose P/H/G va junto a las kcal estimadas', () => {
    const log = { userId: 'u1', status: 'away', awaySize: null, macros: { kcal: 1300, protein: 60, carbs: 95, fat: 75 }, estimate: { text: NOTE } } as unknown as MealLog
    render(<ConfirmedLines people={[DANI]} logs={[log]} />)
    expect(screen.getByText(/P 60/).closest('p')).toHaveTextContent('1.300 kcal estimadas P 60 · H 95 · G 75')
    expect(screen.getByText(/P 60/).closest('p')).not.toHaveTextContent('estimadas ·')
  })

  it('con `named: false`, lo que estaba planificado no repite «fuera de casa»', () => {
    const log = { userId: 'u1', status: 'away', auto: true, awaySize: null, macros: null } as unknown as MealLog
    render(<ConfirmedLines people={[DANI]} logs={[log]} named={false} />)
    expect(screen.getByText('estaba planificado')).toBeInTheDocument()
    expect(screen.queryByText(/fuera de casa/i)).not.toBeInTheDocument()
  })
})
