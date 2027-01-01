import { describe, expect, it } from 'vitest'
import type { FoodPresence } from '@/lib/foodPresence'
import type { Food } from '@/lib/foods'
import { coversNeed, presenceAge, renewedText, staleFoods, staleText } from './presenceAge'

const food = (over: Partial<Food> = {}) => ({ id: 'f1', name: 'Lechuga', stockMode: 'presence', openDays: 4, household: false, ...over }) as Food
const presence = (over: Partial<FoodPresence> = {}): FoodPresence => ({ foodId: 'f1', inStock: true, listWeek: null, changedAt: '2027-01-01T12:00:00', ...over })

describe('presenceAge', () => {
  it('pasa de días al día siguiente del límite, no el mismo día', () => {
    expect(presenceAge(food(), presence(), '2027-01-05')).toMatchObject({ days: 4, stale: false, deadline: '2027-01-05' })
    expect(presenceAge(food(), presence(), '2027-01-06')).toMatchObject({ days: 5, stale: true })
  })

  it('sin días, sin «hay», de casa o en otro modo no cuenta el tiempo', () => {
    for (const [f, p] of [
      [food({ openDays: null }), presence()],
      [food({ household: true }), presence()],
      [food({ stockMode: 'weighed' }), presence()],
      [food(), presence({ inStock: false })],
    ] as const) {
      expect(presenceAge(f, p, '2027-03-01')).toBeNull()
    }
  })

  it('lo pasado de días deja de cubrir; sin días sigue cubriendo', () => {
    expect(coversNeed(food(), presence(), '2027-01-20')).toBe(false)
    expect(coversNeed(food({ openDays: null }), presence(), '2027-01-20')).toBe(true)
    expect(coversNeed(food(), undefined, '2027-01-20')).toBe(false)
  })

  it('dice lo que lleva, sin hablar de caducidad', () => {
    expect(staleText(1)).toBe('Lleva 1 día sin renovarse, revísalo')
    expect(staleText(6)).toBe('Lleva 6 días sin renovarse, revísalo')
    expect([renewedText(0), renewedText(1), renewedText(3)]).toEqual(['Renovado hoy', 'Renovado ayer', 'Renovado hace 3 días'])
  })

  it('lista lo pasado, lo más viejo primero', () => {
    const foods = [food(), food({ id: 'f2', name: 'Tomate', openDays: 7 }), food({ id: 'f3', name: 'Cebolla', openDays: 30 })]
    const map = new Map(foods.map((f) => [f.id, presence({ foodId: f.id, changedAt: f.id === 'f2' ? '2026-12-01T12:00:00' : '2027-01-01T12:00:00' })]))
    expect(staleFoods(foods, map, '2027-01-10').map((s) => s.food.name)).toEqual(['Tomate', 'Lechuga'])
  })
})
