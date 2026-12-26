import { describe, expect, it } from 'vitest'
import type { Measurement, Profile } from '@/lib/profiles'
import { ageOn, computeDailyTarget, targetFor, type TargetInput } from './targets'

const TODAY = new Date(2026, 10, 1) // 1 nov 2026

const BASE: TargetInput = {
  sex: 'male',
  birthDate: '1990-05-10',
  heightCm: 180,
  activityLevel: 'light',
  goalAdjustmentPct: -20,
  proteinGPerKg: 2,
  proteinMinGPerKg: 1.6,
  fatGPerKg: 0.8,
  weightKg: 80,
  bodyFatPct: 20,
}

describe('computeDailyTarget', () => {
  it('usa Katch-McArdle cuando hay % de grasa', () => {
    const target = computeDailyTarget(BASE, TODAY)

    expect(target).toMatchObject({
      method: 'katch_mcardle',
      leanMassKg: 64,
      bmrKcal: 1752,
      tdeeKcal: 2410,
      kcal: 1928,
      proteinG: 160,
      proteinMinG: 128,
      fatG: 64,
      carbsG: 178,
      carbsClamped: false,
    })
  })

  it('usa Mifflin-St Jeor para una mujer sin % de grasa', () => {
    const target = computeDailyTarget(
      {
        ...BASE,
        sex: 'female',
        birthDate: '1996-06-01',
        heightCm: 165,
        weightKg: 60,
        bodyFatPct: null,
        activityLevel: 'moderate',
        goalAdjustmentPct: 0,
      },
      TODAY,
    )

    expect(target).toMatchObject({
      method: 'mifflin_st_jeor',
      leanMassKg: null,
      bmrKcal: 1320,
      kcal: 2046,
      proteinG: 120,
      proteinMinG: 96,
      fatG: 48,
      carbsG: 284,
    })
  })

  it('el nivel semisedentario queda entre sedentario y ligero (× 1,3)', () => {
    const input = { ...BASE, birthDate: '1986-01-01', bodyFatPct: null, goalAdjustmentPct: 0 }
    const kcal = (activityLevel: TargetInput['activityLevel']) => computeDailyTarget({ ...input, activityLevel }, TODAY).kcal

    expect(kcal('semisedentary')).toBe(Math.round(1730 * 1.3))
    expect(kcal('semisedentary')).toBeGreaterThan(kcal('sedentary'))
    expect(kcal('semisedentary')).toBeLessThan(kcal('light'))
  })

  it('usa Mifflin-St Jeor para un hombre sin % de grasa', () => {
    const target = computeDailyTarget(
      { ...BASE, birthDate: '1986-01-01', bodyFatPct: null, activityLevel: 'sedentary', goalAdjustmentPct: 0 },
      TODAY,
    )

    expect(target.bmrKcal).toBe(1730)
    expect(target.kcal).toBe(2076)
  })

  it('suma el ajuste al ganar músculo', () => {
    const target = computeDailyTarget(
      { ...BASE, weightKg: 70, bodyFatPct: 15, activityLevel: 'high', goalAdjustmentPct: 10 },
      TODAY,
    )

    expect(target.leanMassKg).toBeCloseTo(59.5)
    expect(target.kcal).toBe(3141)
  })

  it('recorta los hidratos a 0 g y lo avisa', () => {
    const target = computeDailyTarget(
      { ...BASE, weightKg: 120, bodyFatPct: 10, activityLevel: 'sedentary', goalAdjustmentPct: -40, proteinGPerKg: 3.5 },
      TODAY,
    )

    expect(target.carbsG).toBe(0)
    expect(target.carbsClamped).toBe(true)
  })
})

describe('ageOn', () => {
  it('cuenta años cumplidos alrededor del cumpleaños', () => {
    expect(ageOn('1990-11-02', new Date(2026, 10, 1))).toBe(35)
    expect(ageOn('1990-11-02', new Date(2026, 10, 2))).toBe(36)
    expect(ageOn('1990-05-10', new Date(2026, 10, 1))).toBe(36)
  })

  it('resuelve el 29 de febrero', () => {
    expect(ageOn('2000-02-29', new Date(2025, 1, 28))).toBe(24)
    expect(ageOn('2000-02-29', new Date(2025, 2, 1))).toBe(25)
  })
})

const PROFILE: Profile = {
  userId: 'u1',
  sex: 'male',
  birthDate: '1990-05-10',
  heightCm: 180,
  activityLevel: 'light',
  useHealthActivity: false,
  goal: 'lose_fat',
  goalAdjustmentPct: -20,
  proteinGPerKg: 2,
  proteinMinGPerKg: 1.6,
  fatGPerKg: 0.8,
  lunchSharePct: 55,
  shakeEnabled: false,
  shakeMeal: 'snack',
  shakeFoodId: null,
  shakeReplacesMeal: false,
}

const measurement = (measuredOn: string, weightKg: number): Measurement => ({
  id: measuredOn,
  userId: 'u1',
  measuredOn,
  source: 'manual',
  weightKg,
  bodyFatPct: 20,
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
})

describe('targetFor', () => {
  it('el mínimo de proteína sale del mismo peso que el objetivo', () => {
    const result = targetFor({ ...PROFILE, proteinGPerKg: 2, proteinMinGPerKg: 1.6 }, [measurement('2026-10-24', 78)], TODAY)

    expect(result.status === 'ready' && [result.target.proteinG, result.target.proteinMinG]).toEqual([156, 125])
  })

  it('avisa de que falta el perfil', () => {
    expect(targetFor(null, [measurement('2026-10-24', 80)], TODAY)).toEqual({ status: 'missingProfile' })
  })

  it('avisa de que falta una medida', () => {
    expect(targetFor(PROFILE, [], TODAY)).toEqual({ status: 'missingMeasurement' })
  })

  it('un día pasado no cambia con las medidas ni las correcciones de después', () => {
    const before = [measurement('2026-10-10', 80)]
    const then = targetFor(PROFILE, before, new Date(2026, 9, 20))
    const later = targetFor(
      { ...PROFILE, kcalCorrection: -150, kcalCorrectionOn: '2026-10-28' },
      [...before, measurement('2026-10-24', 70)],
      new Date(2026, 9, 20),
    )

    expect(later).toEqual(then)
  })

  it('usa la medida de fecha mayor aunque lleguen desordenadas', () => {
    const result = targetFor(
      PROFILE,
      [measurement('2026-10-10', 80), measurement('2026-10-24', 80), measurement('2026-10-01', 80)],
      TODAY,
    )

    expect(result.status).toBe('ready')
    if (result.status === 'ready') {
      expect(result.measuredOn).toBe('2026-10-24')
      expect(result.target.kcal).toBe(1928)
    }
  })
  describe('peso de tendencia y grasa fiable', () => {
    const at = (
      measuredOn: string,
      weightKg: number,
      source: Measurement['source'],
      bodyFatPct: number | null,
    ): Measurement => ({ ...measurement(measuredOn, weightKg), source, bodyFatPct })

    it('ignora la grasa de Health Connect más reciente en favor de la de la Tanita', () => {
      const result = targetFor(
        PROFILE,
        [at('2026-10-10', 80, 'tanita', 19.4), at('2026-10-24', 80, 'health_connect', 15.6)],
        TODAY,
      )

      expect(result.status).toBe('ready')
      if (result.status === 'ready') {
        expect(result.bodyFatOn).toBe('2026-10-10')
        expect(result.target.leanMassKg).toBeCloseTo(80 * (1 - 0.194), 5)
      }
    })

    it('cae a Mifflin si solo hay grasa de Health Connect', () => {
      const result = targetFor(PROFILE, [at('2026-10-24', 80, 'health_connect', 15.6)], TODAY)

      expect(result.status).toBe('ready')
      if (result.status === 'ready') {
        expect(result.target.method).toBe('mifflin_st_jeor')
        expect(result.bodyFatOn).toBeNull()
      }
    })

    it('usa el peso de tendencia (EWMA) que llega a la última medida, no la media de 7 días', () => {
      const result = targetFor(
        PROFILE,
        [
          at('2026-10-17', 100, 'manual', 20),
          at('2026-10-18', 82, 'health_connect', null),
          at('2026-10-21', 80, 'health_connect', null),
          at('2026-10-24', 78, 'health_connect', null),
        ],
        TODAY,
      )

      expect(result.status).toBe('ready')
      // 100 → 98,2 (α 0,1) → 93,27 (hueco de 3 días, α 0,271) → 89,13
      if (result.status === 'ready') expect(result.target.proteinG).toBe(178) // 2 g/kg × tendencia 89,1 kg
    })

    it('con una sola medida da lo mismo que su peso', () => {
      const single = targetFor(PROFILE, [measurement('2026-10-24', 80)], TODAY)

      expect(single.status === 'ready' && single.target.kcal).toBe(1928)
    })
  })
})

// #72: el caso de referencia del plan (hombre de 30 años, 178 cm, 82 kg, ligero).
describe('targetFor en Recomendado', () => {
  const profile: Profile = { ...PROFILE, birthDate: '1996-05-10', heightCm: 178, targetMode: 'recommended' }
  const medida = (bodyFatPct: number | null): Measurement => ({ ...measurement('2026-11-01', 82), bodyFatPct })
  const ready = (status: ReturnType<typeof targetFor>) => {
    if (status.status !== 'ready') throw new Error(status.status)
    return status
  }

  it('calcula en vivo y deja fuera los valores guardados', () => {
    const status = ready(targetFor(profile, [medida(18)], TODAY))
    expect(status.target).toMatchObject({ kcal: 2006, proteinG: 148, fatG: 67, carbsG: 202, proteinMinG: 131 })
    expect(status.adjustmentPct).toBeCloseTo(-19.95, 1)
    expect(status).toMatchObject({ mode: 'recommended', kcalCorrection: 0 })
  })

  it('sin grasa fiable usa 0,5 % por semana', () => {
    expect(ready(targetFor(profile, [medida(null)], TODAY)).target).toMatchObject({ kcal: 2007, proteinG: 164, fatG: 56 })
  })

  it('con etapa manda su ajuste y la proteína y grasa recomendadas si no las trae', () => {
    const period = { id: 'p', userId: 'u1', name: 'Pauta', startsOn: '2026-10-01', endsOn: null, goalAdjustmentPct: -15, proteinGPerKg: null, fatGPerKg: null }
    const status = ready(targetFor(profile, [medida(18)], TODAY, [], [period]))
    expect(status.adjustmentPct).toBe(-15)
    expect(status.target).toMatchObject({ kcal: 2130, proteinG: 148, fatG: 67 })
    const own = ready(targetFor(profile, [medida(18)], TODAY, [], [{ ...period, proteinGPerKg: 2, fatGPerKg: 0.8 }]))
    expect(own.target).toMatchObject({ proteinG: 164, fatG: 66 })
  })

  it('la corrección se suma sin bajar del basal', () => {
    const status = ready(targetFor({ ...profile, kcalCorrection: -500 }, [medida(18)], TODAY))
    expect(status.target.kcal).toBe(status.target.bmrKcal)
    expect(status.kcalCorrection).toBeCloseTo(1822.4 - 2005.8, 0)
  })

  it('en Manual no cambia nada y la recomendación queda para comparar', () => {
    const status = ready(targetFor({ ...profile, targetMode: undefined }, [medida(18)], TODAY))
    expect(status).toMatchObject({ mode: 'manual', adjustmentPct: -20 })
    expect(status.target).toMatchObject({ proteinG: 164, fatG: 66 })
    expect(Math.round(status.recommendation.kcal)).toBe(2006)
  })
})
