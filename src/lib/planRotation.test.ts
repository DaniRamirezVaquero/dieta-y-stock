import { describe, expect, it } from 'vitest'
import type { DietOption, DietSlot } from '@/lib/diets'
import { rotates, rotationOption } from './planRotation'

const startsOn = '2026-12-07'
const option = (id: string) => ({ id, name: id, description: null, selected: true, own: false, items: [], itemGroups: [] }) as DietOption
const slot = (meal: DietSlot['meal'], options: DietOption[], isFree = false) =>
  ({ meal, options, isFree } as DietSlot)
const idAt = (meal: DietSlot['meal'], options: DietOption[], date: string, isFree = false) =>
  rotationOption(slot(meal, options, isFree), startsOn, date)?.id ?? null

describe('rotación de opciones', () => {
  const [a, b, c] = [option('A'), option('B'), option('C')]

  it.each([
    ['desayuno día 0', 'breakfast', [a, b], '2026-12-07', 'A'],
    ['desayuno día 1', 'breakfast', [a, b], '2026-12-08', 'B'],
    ['desayuno día 2', 'breakfast', [a, b], '2026-12-09', 'A'],
    ['domingo día 6', 'breakfast', [a, b], '2026-12-13', 'A'],
    ['lunes día 7', 'breakfast', [a, b], '2026-12-14', 'B'],
    ['media mañana', 'mid_morning', [a, b], '2026-12-08', 'B'],
    ['merienda día 0', 'snack', [a, b, c], '2026-12-07', 'A'],
    ['merienda día 1', 'snack', [a, b, c], '2026-12-08', 'B'],
    ['merienda día 2', 'snack', [a, b, c], '2026-12-09', 'C'],
    ['merienda día 3', 'snack', [a, b, c], '2026-12-10', 'A'],
    ['una opción', 'breakfast', [a], '2026-12-08', 'A'],
    ['comida principal', 'lunch', [a, b], '2026-12-08', 'A'],
    ['fecha anterior', 'breakfast', [a, b], '2026-12-06', 'B'],
  ] as const)('%s', (_label, meal, options, date, expected) => {
    expect(idAt(meal, [...options], date)).toBe(expected)
  })

  it('reparte catorce días en siete de cada opción', () => {
    const days = Array.from({ length: 14 }, (_, day) => idAt('breakfast', [a, b], `2026-12-${String(7 + day).padStart(2, '0')}`))
    expect(days.filter((id) => id === 'A')).toHaveLength(7)
    expect(days.filter((id) => id === 'B')).toHaveLength(7)
  })

  it('no rota desayuno con una opción ni almuerzo', () => {
    expect(rotates(slot('breakfast', [a]))).toBe(false)
    expect(rotates(slot('lunch', [a, b]))).toBe(false)
  })

  it('devuelve null para una comida libre o sin opciones', () => {
    expect(idAt('breakfast', [a, b], '2026-12-08', true)).toBeNull()
    expect(idAt('breakfast', [], '2026-12-08')).toBeNull()
    expect(rotates(slot('breakfast', [a, b], true))).toBe(false)
  })
})
