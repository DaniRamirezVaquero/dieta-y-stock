import { describe, expect, it } from 'vitest'
import { addDays } from '@/lib/dates'
import type { Measurement, Profile } from '@/lib/profiles'
import { buildProgressView } from '@/lib/progressView'
import type { TargetPeriod } from '@/lib/targetPeriods'

const TODAY = '2026-12-17'
const NOW = new Date(`${TODAY}T12:00:00`)
const PROFILE: Profile = {
  userId: 'u1',
  sex: 'male',
  birthDate: '1990-05-10',
  heightCm: 178,
  activityLevel: 'light',
  useHealthActivity: false,
  goal: 'lose_fat',
  goalAdjustmentPct: -10,
  proteinGPerKg: 2,
  proteinMinGPerKg: 1.6,
  fatGPerKg: 0.8,
  lunchSharePct: 55,
  shakeEnabled: false,
  shakeMeal: 'snack',
  shakeFoodId: null,
  shakeReplacesMeal: false,
}
// 40 días bajando ~0,3 kg a la semana, como el −10 % de Dani.
const weights: Measurement[] = Array.from({ length: 41 }, (_, daysAgo) => ({
  id: `m${daysAgo}`,
  userId: 'u1',
  measuredOn: addDays(TODAY, -daysAgo),
  source: 'renpho',
  weightKg: 78 + 0.04 * daysAgo,
  bodyFatPct: null,
  muscleMassKg: null,
  boneMassKg: null,
  waterPct: null,
  visceralFat: null,
  deviceBmrKcal: null,
  waistCm: null,
  hipCm: null,
  chestCm: null,
  bicepsRightCm: null,
  bicepsLeftCm: null,
  quadRightCm: null,
  quadLeftCm: null,
  gluteCm: null,
  notes: null,
}))

describe('buildProgressView', () => {
  it('compara el ritmo con lo que espera el objetivo del perfil', () => {
    const view = buildProgressView(PROFILE, weights, [], [], TODAY, NOW)

    expect(view.rate.status).toBe('ok')
    expect(view.verdict.kind).toBe('onTrack')
    expect(view.verdict.detail).toMatch(/Tu objetivo \(−10 %\) espera unos −0,\d\d kg\/sem/)
  })

  it('con una etapa recién empezada el veredicto espera', () => {
    const period: TargetPeriod = {
      id: 'p1',
      userId: 'u1',
      name: 'Definición',
      startsOn: addDays(TODAY, -3),
      endsOn: null,
      goalAdjustmentPct: -15,
      proteinGPerKg: null,
      fatGPerKg: null,
    }

    const view = buildProgressView(PROFILE, weights, [], [period], TODAY, NOW)

    expect(view.verdict.kind).toBe('settling')
  })

  it('sin perfil enseña el ritmo pero no lo compara', () => {
    expect(buildProgressView(null, weights, [], [], TODAY, NOW).verdict.kind).toBe('noGoal')
  })

  it('sin pesajes no hay veredicto con cifras', () => {
    const view = buildProgressView(PROFILE, [], [], [], TODAY, NOW)

    expect(view.verdict.kind).toBe('noData')
    expect(view.series).toEqual([])
  })
})
