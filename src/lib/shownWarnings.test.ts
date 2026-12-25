import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { compensationState } from '@/lib/compensationState'
import type { CompensationRecord } from '@/lib/compensationRecord'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE, PROTEIN_SHORT_PROFILES } from '@/test/dayData'
import { todayWarnings } from './dayWarnings'
import { needsAttention, shownWarnings } from './shownWarnings'

const NOW = new Date(`${DAY}T10:00:00`)
const idsOf = (warnings: { userId: string }[]) => [...new Set(warnings.map((warning) => warning.userId))]

describe('shownWarnings', () => {
  const view = buildDayView(dayData({ profiles: PROTEIN_SHORT_PROFILES }), DAY)

  it('en «Mi día», solo los de quien mira; en «Casa», los de todos', () => {
    expect(idsOf(shownWarnings(view, [], DAY, NOW, { userId: 'u1', mine: true }))).toEqual(['u1'])
    expect(idsOf(shownWarnings(view, [], DAY, NOW, { userId: 'u1', mine: false }))).toEqual(['u1', 'u2'])
  })

  it('con la propuesta de aligerar delante, su proteína espera; tras «Hoy no», vuelve', () => {
    const breakfast: MealConfirmation = {
      date: DAY,
      meal: 'breakfast',
      missing: [],
      logs: [{ userId: 'u1', status: 'free', awaySize: null, macros: { kcal: 1600, protein: 0, carbs: 200, fat: 80 } }],
    }
    const profiles = [{ ...DANIEL_PROFILE, proteinGPerKg: 3.5 }, LAURA_PROFILE]
    const rejected: CompensationRecord = { userId: 'u1', date: DAY, shownAt: 'x', choice: 'rejected', compensation: null }
    const offered = buildDayView(dayData({ profiles, confirmations: [breakfast] }), DAY)
    const answered = buildDayView(dayData({ profiles, confirmations: [breakfast], records: [rejected] }), DAY)
    const viewer = { userId: 'u1', mine: true }

    expect(compensationState(offered, 'u1', DAY, NOW).offer).not.toBeNull()
    expect(idsOf(todayWarnings(offered, [breakfast], DAY, NOW))).toContain('u1')
    expect(shownWarnings(offered, [breakfast], DAY, NOW, viewer)).toEqual([])
    expect(idsOf(shownWarnings(answered, [breakfast], DAY, NOW, viewer))).toEqual(['u1'])
  })
})

describe('needsAttention', () => {
  const shortfall = { key: 'k', userId: 'u1', name: 'Dani', kind: 'shortfall' as const, grams: 30, hasShake: false }

  it('que la dieta traiga menos proteína a propósito no pide nada; que los platos no den más, sí', () => {
    expect(needsAttention({ ...shortfall, reason: 'capped' })).toBe(false)
    expect(needsAttention({ ...shortfall, reason: 'at_max' })).toBe(true)
  })
})
