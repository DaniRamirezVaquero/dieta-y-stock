import { describe, expect, it } from 'vitest'
import type { Measurement, Profile } from '@/lib/profiles'
import { targetFor } from '@/lib/targets'
import {
  activePeriodOn,
  coversDay,
  groupPeriods,
  overlappingPeriod,
  profileWithPeriod,
  validatePeriod,
  type TargetPeriod,
} from './targetPeriods'

const PROFILE: Profile = {
  userId: 'dani',
  sex: 'male',
  birthDate: '1992-04-12',
  heightCm: 178,
  activityLevel: 'moderate',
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
const MEASUREMENT = {
  id: 'm1',
  userId: 'dani',
  measuredOn: '2026-12-16',
  source: 'tanita',
  weightKg: 83,
  bodyFatPct: 21,
} as Measurement

const period = (over: Partial<TargetPeriod> = {}): TargetPeriod => ({
  id: 'p1',
  userId: 'dani',
  name: 'Navidad conservadora',
  startsOn: '2026-12-20',
  endsOn: '2027-01-04',
  goalAdjustmentPct: -25,
  proteinGPerKg: null,
  fatGPerKg: null,
  ...over,
})

describe('coversDay / activePeriodOn', () => {
  it('incluye el primer y el último día y excluye los vecinos', () => {
    const p = period()
    expect(coversDay(p, '2026-12-19')).toBe(false)
    expect(coversDay(p, '2026-12-20')).toBe(true)
    expect(coversDay(p, '2027-01-04')).toBe(true)
    expect(coversDay(p, '2027-01-05')).toBe(false)
  })

  it('una etapa sin fin cubre todo lo posterior', () => {
    expect(coversDay(period({ endsOn: null }), '2030-01-01')).toBe(true)
  })

  it('solo mira las etapas de esa persona', () => {
    const periods = [period({ userId: 'ana' })]
    expect(activePeriodOn(periods, 'dani', '2026-12-25')).toBeNull()
    expect(activePeriodOn(periods, 'ana', '2026-12-25')).toBe(periods[0])
  })
})

describe('profileWithPeriod', () => {
  it('sin etapa devuelve el mismo perfil', () => {
    expect(profileWithPeriod(PROFILE, null)).toBe(PROFILE)
  })

  it('sustituye el ajuste y hereda proteína y grasa si van a null', () => {
    const result = profileWithPeriod(PROFILE, period())
    expect(result.goalAdjustmentPct).toBe(-25)
    expect(result.proteinGPerKg).toBe(2)
    expect(result.fatGPerKg).toBe(0.8)
  })

  it('usa proteína y grasa propias y recorta el mínimo al objetivo de la etapa', () => {
    const result = profileWithPeriod(PROFILE, period({ proteinGPerKg: 1.4, fatGPerKg: 0.6 }))
    expect(result.proteinGPerKg).toBe(1.4)
    expect(result.proteinMinGPerKg).toBe(1.4)
    expect(result.fatGPerKg).toBe(0.6)
  })
})

describe('targetFor con etapas', () => {
  const at = (month: number, day: number, periods: TargetPeriod[]) =>
    targetFor(PROFILE, [MEASUREMENT], new Date(2026 + (month < 6 ? 1 : 0), month, day, 12), [], periods)

  it('en la etapa baja las kcal y los hidratos y deja proteína y grasa', () => {
    const before = at(11, 19, [period()])
    const during = at(11, 25, [period()])
    if (before.status !== 'ready' || during.status !== 'ready') throw new Error('no ready')
    expect(before.period).toBeNull()
    expect(during.period?.name).toBe('Navidad conservadora')
    expect(during.target.kcal).toBeLessThan(before.target.kcal)
    expect(during.target.proteinG).toBe(before.target.proteinG)
    expect(during.target.fatG).toBe(before.target.fatG)
    expect(during.target.carbsG).toBeLessThan(before.target.carbsG)
  })

  it('el día siguiente al último vuelve solo al perfil', () => {
    const last = at(0, 4, [period()])
    const after = at(0, 5, [period()])
    const none = at(0, 5, [])
    if (last.status !== 'ready' || after.status !== 'ready' || none.status !== 'ready') throw new Error('no ready')
    expect(last.period).not.toBeNull()
    expect(after.period).toBeNull()
    expect(after.target.kcal).toBe(none.target.kcal)
  })

  it('un objetivo pasado cambia si se editan las fechas de la etapa', () => {
    const wide = at(11, 25, [period()])
    const moved = at(11, 25, [period({ startsOn: '2027-01-01', endsOn: '2027-01-10' })])
    if (wide.status !== 'ready' || moved.status !== 'ready') throw new Error('no ready')
    expect(moved.target.kcal).toBeGreaterThan(wide.target.kcal)
  })
})

describe('groupPeriods', () => {
  it('separa activa, próximas y pasadas y las ordena', () => {
    const active = period({ id: 'a', startsOn: '2026-12-10', endsOn: '2026-12-31' })
    const next1 = period({ id: 'n1', startsOn: '2027-02-01', endsOn: '2027-02-07' })
    const next2 = period({ id: 'n2', startsOn: '2027-01-10', endsOn: null })
    const old1 = period({ id: 'o1', startsOn: '2026-10-01', endsOn: '2026-10-10' })
    const old2 = period({ id: 'o2', startsOn: '2026-11-01', endsOn: '2026-11-10' })
    const groups = groupPeriods([next1, old1, active, next2, old2], '2026-12-17')
    expect(groups.active?.id).toBe('a')
    expect(groups.upcoming.map((p) => p.id)).toEqual(['n2', 'n1'])
    expect(groups.past.map((p) => p.id)).toEqual(['o2', 'o1'])
  })
})

describe('validatePeriod', () => {
  const draft = { name: ' Limpieza ', startsOn: '2027-01-05', endsOn: '2027-01-11', goalAdjustmentPct: -30, proteinGPerKg: null, fatGPerKg: null }

  it('acepta y recorta el nombre', () => {
    const result = validatePeriod(draft, [])
    expect(result.error).toBeNull()
    expect(result.data?.name).toBe('Limpieza')
  })

  it('rechaza nombre vacío, fin anterior al inicio y ajuste fuera de rango, con su campo', () => {
    expect(validatePeriod({ ...draft, name: '  ' }, []).error?.field).toBe('name')
    expect(validatePeriod({ ...draft, endsOn: '2027-01-01' }, []).error?.field).toBe('endsOn')
    expect(validatePeriod({ ...draft, goalAdjustmentPct: -50 }, []).error?.field).toBe('goalAdjustmentPct')
    expect(validatePeriod({ ...draft, proteinGPerKg: 5 }, []).error?.field).toBe('proteinGPerKg')
    expect(validatePeriod({ ...draft, fatGPerKg: 0.1 }, []).error?.field).toBe('fatGPerKg')
  })

  it('avisa del solape nombrando la otra etapa, salvo si es la que se edita', () => {
    const other = period({ startsOn: '2027-01-04', endsOn: '2027-01-06' })
    const clash = validatePeriod(draft, [other])
    expect(clash.error?.message).toContain('Navidad conservadora')
    expect(clash.error?.field).toBe('startsOn')
    expect(validatePeriod(draft, [other], other.id).error).toBeNull()
  })

  it('una etapa abierta se solapa con todo lo posterior', () => {
    expect(overlappingPeriod({ startsOn: '2027-01-01', endsOn: null }, [period({ startsOn: '2027-03-01', endsOn: '2027-03-05' })])).not.toBeNull()
    expect(overlappingPeriod({ startsOn: '2027-01-05', endsOn: '2027-01-31' }, [period()])).toBeNull()
  })
})
