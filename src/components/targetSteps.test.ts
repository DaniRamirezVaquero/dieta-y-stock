import { describe, expect, it } from 'vitest'
import { targetSteps } from '@/components/targetSteps'
import type { Measurement, Profile } from '@/lib/profiles'
import type { TargetPeriod } from '@/lib/targetPeriods'
import { targetFor } from '@/lib/targets'

const PROFILE: Profile = {
  userId: 'u1',
  sex: 'male',
  birthDate: '1996-05-10',
  heightCm: 178,
  activityLevel: 'light',
  goal: 'lose_fat',
  goalAdjustmentPct: -20,
  proteinGPerKg: 2,
  proteinMinGPerKg: 1.6,
  fatGPerKg: 0.8,
} as Profile

const measure = (bodyFatPct: number | null, weightKg = 82): Measurement =>
  ({ id: 'm1', userId: 'u1', measuredOn: '2026-12-20', weightKg, bodyFatPct, source: 'tanita' }) as Measurement

const PERIOD: TargetPeriod = {
  id: 'p1',
  userId: 'u1',
  name: 'Definición',
  startsOn: '2026-12-01',
  endsOn: null,
  goalAdjustmentPct: -15,
  proteinGPerKg: 2,
  fatGPerKg: null,
} as TargetPeriod

function derive(profile: Profile, fat: number | null = 18, periods: TargetPeriod[] = [], weightKg = 82) {
  const status = targetFor(profile, [measure(fat, weightKg)], new Date(2026, 11, 24), [], periods)
  if (status.status !== 'ready') throw new Error(status.status)
  const steps = targetSteps({
    target: status.target,
    goalAdjustmentPct: status.adjustmentPct,
    kcalCorrection: status.kcalCorrection,
    mode: status.mode,
    recommendation: status.recommendation,
    periodName: status.period?.name,
    periodSetsProtein: status.period?.proteinGPerKg != null,
    periodSetsFat: status.period?.fatGPerKg != null,
    proteinGPerKg: status.proteinGPerKg,
    fatGPerKg: status.fatGPerKg,
  })
  // Las cifras de los pasos son las de `targetFor`, en su orden.
  const t = status.target
  expect(steps.map((step) => step.value.replace('.', ''))).toEqual([t.kcal, t.proteinG, t.fatG, t.carbsG].map(String))
  return { status, steps }
}

const RECOMMENDED: Profile = { ...PROFILE, targetMode: 'recommended' }

describe('targetSteps', () => {
  it('en Recomendado explica banda, tope y suelo de grasa', () => {
    const { steps } = derive(RECOMMENDED)
    expect(steps.map((step) => step.origin)).toEqual([undefined, undefined, undefined, undefined])
    expect(steps[0].tag).toBe('Tope aplicado')
    expect(steps[0].rows).toContainEqual(['Tope de recorte', '500 kcal menos'])
    expect(steps[1].text).toContain('masa magra')
    expect(steps[2].tag).toBe('Suelo aplicado')
  })

  it('en Manual dice que el ajuste y los g/kg son tuyos', () => {
    const { steps } = derive(PROFILE)
    expect(steps.map((step) => step.origin)).toEqual(['manual', 'manual', 'manual', 'app'])
    expect(steps[0].text).toMatch(/^Tu ajuste pide un 20 % menos de las .* que gastas al día\.$/)
    expect(steps[1].text).toContain('2 g por kilo de peso: es tu valor de Manual.')
  })

  it('con etapa distingue la pauta de lo que hereda y calcula', () => {
    const { steps } = derive(RECOMMENDED, 18, [PERIOD])
    expect(steps.map((step) => step.origin)).toEqual(['stage', 'stage', 'app', 'app'])
    expect(steps[0].text).toMatch(/^La etapa pide un 15 % menos/)
    expect(steps[0].rows).toBeUndefined()
    expect(steps[2].text).toContain('sin la etapa')
  })

  it('sin grasa fiable no hay banda ni cifra de disponibilidad', () => {
    const { steps } = derive(RECOMMENDED, null)
    expect(steps[0].rows).toContainEqual(['Tu grasa corporal', 'Sin dato fiable'])
    expect(JSON.stringify(steps)).not.toMatch(/disponibilidad|banda|masa libre|kcal\/kg/i)
    expect(steps[1].text).toContain('porque no sabemos tu masa magra')
  })

  it('mantener, ganar, IMC bajo y corrección tienen su frase', () => {
    expect(derive({ ...RECOMMENDED, goal: 'maintain' }).steps[0].text).toContain('comes lo mismo')
    expect(derive({ ...RECOMMENDED, goal: 'gain_muscle' }).steps[0].text).toContain('sumamos')
    expect(derive(RECOMMENDED, 8, [], 55).steps[0].text).toContain('por debajo de 18,5')
    expect(derive({ ...RECOMMENDED, kcalCorrection: 100 }).steps[0].text).toContain('tu corrección suma 100 kcal')
  })

  it('si el mínimo de hidratos sube las kcal lo dice', () => {
    const { status, steps } = derive({ ...RECOMMENDED, sex: 'female', heightCm: 155, activityLevel: 'sedentary' }, 24, [], 55)
    if (status.recommendation.limits.includes('carbs')) {
      expect(steps[0].text).toContain('130 g de hidratos')
      expect(steps[3].tag).toBe('Suelo aplicado')
    } else {
      expect(steps[0].tag).toBeDefined()
    }
  })
})
