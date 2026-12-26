import { formatDay } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { Profile } from '@/lib/profiles'
import type { ActivityLevel, BodyGoal, Sex, TargetMode } from '@/lib/targets'
import type { ProteinFood } from './mealSettings'

export const SEX_OPTIONS: ReadonlyArray<{ value: Sex; label: string }> = [
  { value: 'female', label: 'Mujer' },
  { value: 'male', label: 'Hombre' },
]
export const ACTIVITY_OPTIONS: ReadonlyArray<{ value: ActivityLevel; label: string }> = [
  { value: 'sedentary', label: 'Sedentario · sentado y sin entrenar' },
  { value: 'semisedentary', label: 'Semisedentario · sentado y entreno 1–2 días' },
  { value: 'light', label: 'Ligero · sentado y entreno 3–4 días' },
  { value: 'moderate', label: 'Moderado · de pie o entreno 5–6 días' },
  { value: 'high', label: 'Alto · trabajo físico o entreno a diario' },
]
export const GOAL_OPTIONS: ReadonlyArray<{ value: BodyGoal; label: string }> = [
  { value: 'lose_fat', label: 'Perder grasa' },
  { value: 'maintain', label: 'Mantener' },
  { value: 'gain_muscle', label: 'Ganar músculo' },
]

export const MODE_OPTIONS: ReadonlyArray<{ value: TargetMode; label: string }> = [
  { value: 'recommended', label: 'Recomendado' },
  { value: 'manual', label: 'Manual' },
]
export const labelOf = <T extends string>(options: ReadonlyArray<{ value: T; label: string }>, value: T): string =>
  options.find((option) => option.value === value)?.label ?? value

// «−20 %», «+10 %», «0 %».
export const signedPct = (value: number): string => `${value < 0 ? '−' : value > 0 ? '+' : ''}${formatDecimal(Math.abs(value))} %`

export type GroupId = 'goal' | 'meals' | 'activity' | 'data'

// En el orden en que se ven: primero lo que más cambia.
export const GROUPS: ReadonlyArray<{ id: GroupId; title: string }> = [
  { id: 'goal', title: 'Objetivo' },
  { id: 'meals', title: 'Comidas y batido' },
  { id: 'activity', title: 'Actividad' },
  { id: 'data', title: 'Datos personales' },
]

function shakeLine(profile: Profile, proteinFoods: ProteinFood[]): string {
  if (!profile.shakeEnabled) return 'Sin batido'
  const food = proteinFoods.find((item) => item.id === profile.shakeFoodId)?.name
  return [
    `Batido en la ${MEAL_LABEL[profile.shakeMeal].toLowerCase()}`,
    food,
    profile.shakeReplacesMeal ? 'sustituye a la comida' : undefined,
  ]
    .filter(Boolean)
    .join(' · ')
}

// Lo que se ve de cada grupo sin abrirlo.
export function groupLines(profile: Profile, proteinFoods: ProteinFood[]): Record<GroupId, string[]> {
  const mode = profile.targetMode ?? 'manual'
  return {
    goal: [
      `${labelOf(GOAL_OPTIONS, profile.goal)} · ${labelOf(MODE_OPTIONS, mode)}`,
      // En Recomendado estos valores se calculan solos y ya salen en «Objetivo diario».
      ...(mode === 'manual'
        ? [
            `Ajuste ${signedPct(profile.goalAdjustmentPct)} · proteína ${formatDecimal(profile.proteinGPerKg, 2)} g/kg · grasa ${formatDecimal(profile.fatGPerKg, 2)} g/kg`,
          ]
        : []),
      `Proteína mínima ${formatDecimal(profile.proteinMinGPerKg, 2)} g/kg`,
    ],
    meals: [
      `Almuerzo ${formatDecimal(profile.lunchSharePct)} % · cena ${formatDecimal(100 - profile.lunchSharePct)} %`,
      shakeLine(profile, proteinFoods),
    ],
    activity: [
      labelOf(ACTIVITY_OPTIONS, profile.activityLevel),
      profile.useHealthActivity ? 'Con tu actividad real (Health Connect)' : 'Sin actividad real',
    ],
    data: [`${labelOf(SEX_OPTIONS, profile.sex)} · ${formatDay(profile.birthDate)} · ${formatDecimal(profile.heightCm)} cm`],
  }
}
