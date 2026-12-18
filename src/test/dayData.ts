import type { Measurement, Profile } from '@/lib/profiles'
import type { DayData } from '@/lib/today'
import { DISHES, FOODS, makeProfile, standardDiet } from './dayFixtures'

export const DAY = '2026-11-03'

export const DANIEL = { userId: 'u1', role: 'admin', displayName: 'Daniel', color: 'p1' } as const
export const LAURA = { userId: 'u2', role: 'viewer', displayName: 'Laura', color: 'p2' } as const

export function measurement(userId: string, weightKg: number, bodyFatPct: number): Measurement {
  return {
    id: `m-${userId}`,
    userId,
    measuredOn: '2026-10-24',
    source: 'tanita',
    weightKg,
    bodyFatPct,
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
  }
}

export const DANIEL_PROFILE: Profile = makeProfile('u1', { sex: 'male', goal: 'lose_fat', goalAdjustmentPct: -20 })
export const LAURA_PROFILE: Profile = makeProfile('u2', {
  sex: 'female',
  birthDate: '1992-03-01',
  heightCm: 165,
  goal: 'lose_fat',
  goalAdjustmentPct: -20,
})

// Con tanta proteína por kilo los platos no llegan: sirve para probar el aviso del día.
export const PROTEIN_SHORT_PROFILES = [DANIEL_PROFILE, LAURA_PROFILE].map((profile) => ({ ...profile, proteinGPerKg: 3.5 }))

// Dos personas con perfil y medida, la dieta tipo vigente y el catálogo de los tests del motor.
export function dayData(extra: Partial<DayData> = {}): DayData {
  const diet = standardDiet()
  return {
    members: [DANIEL, LAURA],
    profiles: [DANIEL_PROFILE, LAURA_PROFILE],
    measurements: [measurement('u1', 83, 22), measurement('u2', 60, 28)],
    activity: [],
    diets: [diet],
    dietsById: new Map([[diet.id, diet]]),
    foods: Object.values(FOODS),
    dishes: [...DISHES.values()],
    plan: { choices: [], personChoices: [], away: [], batches: [] },
    stock: [],
    presence: new Map(),
    confirmations: [],
    ...extra,
  }
}
