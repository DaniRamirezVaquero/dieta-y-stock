import { Check } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { Segmented } from '@/components/Segmented'
import { SelectField } from '@/components/SelectField'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDay } from '@/lib/dates'
import { formatDecimal, parseDecimal } from '@/lib/decimal'
import { DEFAULT_PROTEIN_MIN_G_PER_KG, type Profile } from '@/lib/profiles'
import {
  DEFAULT_FAT_G_PER_KG,
  DEFAULT_GOAL_ADJUSTMENT_PCT,
  DEFAULT_PROTEIN_G_PER_KG,
  type ActivityLevel,
  type BodyGoal,
  type Sex,
} from '@/lib/targets'
import { cn } from '@/lib/utils'
import { TEXT_LINK } from '../today/textLink'
import { MealSettingsFields } from './MealSettingsFields'
import { mealSettingsOf, type ProteinFood } from './mealSettings'

const SEX_OPTIONS: ReadonlyArray<{ value: Sex; label: string }> = [
  { value: 'female', label: 'Mujer' },
  { value: 'male', label: 'Hombre' },
]
const ACTIVITY_OPTIONS: ReadonlyArray<{ value: ActivityLevel; label: string }> = [
  { value: 'sedentary', label: 'Sedentario · sentado y sin entrenar' },
  { value: 'semisedentary', label: 'Semisedentario · sentado y entreno 1–2 días' },
  { value: 'light', label: 'Ligero · sentado y entreno 3–4 días' },
  { value: 'moderate', label: 'Moderado · de pie o entreno 5–6 días' },
  { value: 'high', label: 'Alto · trabajo físico o entreno a diario' },
]
// El factor mide el día entero: unas horas de gimnasio no compensan un día sentado.
const ACTIVITY_HINT = 'Cuenta todo el día, no solo el gimnasio.'
export const ACTIVITY_HINT_WITH_HEALTH = 'Se usa mientras falten datos de actividad.'
const HEALTH_ACTIVITY_LABEL = 'Usar mi actividad real (Health Connect)'
export const HEALTH_ACTIVITY_HINT = 'Con datos de al menos 4 de los últimos 7 días; si no, se usa el nivel de actividad.'
const GOAL_OPTIONS: ReadonlyArray<{ value: BodyGoal; label: string }> = [
  { value: 'lose_fat', label: 'Perder grasa' },
  { value: 'maintain', label: 'Mantener' },
  { value: 'gain_muscle', label: 'Ganar músculo' },
]

const labelOf = <T extends string>(options: ReadonlyArray<{ value: T; label: string }>, value: T): string =>
  options.find((option) => option.value === value)?.label ?? value

// «−20 %», «+10 %», «0 %».
const signedPct = (value: number): string => `${value < 0 ? '−' : value > 0 ? '+' : ''}${formatDecimal(Math.abs(value))} %`

function mealsSummary(profile: Profile): string {
  const split = `Almuerzo ${formatDecimal(profile.lunchSharePct)} % · cena ${formatDecimal(100 - profile.lunchSharePct)} %`
  if (!profile.shakeEnabled) return `${split} · sin batido`
  const meal = profile.shakeMeal === 'mid_morning' ? 'la media mañana' : 'la merienda'
  return `${split} · batido en ${meal}`
}

type ProfileFormProps = {
  userId: string
  profile: Profile | null
  // Devuelve el mensaje de error o null si se ha guardado.
  onSubmit: (profile: Profile) => Promise<string | null>
  // Alimentos de tipo proteína entre los que elegir la del batido.
  proteinFoods: ProteinFood[]
  foodsFailed?: boolean
}

export function ProfileForm({ userId, profile, onSubmit, proteinFoods, foodsFailed }: ProfileFormProps) {
  const errorId = useId()
  const healthHintId = useId()
  const [sex, setSex] = useState<Sex>(profile?.sex ?? 'female')
  const [birthDate, setBirthDate] = useState(profile?.birthDate ?? '')
  const [height, setHeight] = useState(profile ? formatDecimal(profile.heightCm) : '')
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(profile?.activityLevel ?? 'light')
  const [useHealthActivity, setUseHealthActivity] = useState(profile?.useHealthActivity ?? false)
  const [goal, setGoal] = useState<BodyGoal>(profile?.goal ?? 'maintain')
  const [adjustment, setAdjustment] = useState(formatDecimal(profile?.goalAdjustmentPct ?? 0))
  const [protein, setProtein] = useState(formatDecimal(profile?.proteinGPerKg ?? DEFAULT_PROTEIN_G_PER_KG))
  const [proteinMin, setProteinMin] = useState(
    formatDecimal(profile?.proteinMinGPerKg ?? DEFAULT_PROTEIN_MIN_G_PER_KG),
  )
  const [fat, setFat] = useState(formatDecimal(profile?.fatGPerKg ?? DEFAULT_FAT_G_PER_KG))
  const [meals, setMeals] = useState(() => mealSettingsOf(profile))
  const [error, setError] = useState<string | null>(null)
  // Lo último guardado: el aviso solo vale mientras el formulario siga igual.
  const [savedAs, setSavedAs] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // El ajuste es de la persona: cambiar de objetivo no lo toca, y si el nuevo suele ir con otro, se ofrece.
  // Solo en un perfil sin guardar y con el ajuste sin tocar no hay nada que conservar: toma el de su objetivo.
  function chooseGoal(next: BodyGoal) {
    if (!profile && parseDecimal(adjustment) === DEFAULT_GOAL_ADJUSTMENT_PCT[goal])
      setAdjustment(formatDecimal(DEFAULT_GOAL_ADJUSTMENT_PCT[next]))
    setGoal(next)
  }
  const usual = DEFAULT_GOAL_ADJUSTMENT_PCT[goal]
  const offerUsual = goal !== (profile?.goal ?? 'maintain') && parseDecimal(adjustment) !== usual

  const values: Profile = {
    userId,
    sex,
    birthDate,
    heightCm: parseDecimal(height) ?? Number.NaN,
    activityLevel,
    useHealthActivity,
    goal,
    goalAdjustmentPct: parseDecimal(adjustment) ?? Number.NaN,
    proteinGPerKg: parseDecimal(protein) ?? Number.NaN,
    proteinMinGPerKg: parseDecimal(proteinMin) ?? Number.NaN,
    fatGPerKg: parseDecimal(fat) ?? Number.NaN,
    lunchSharePct: parseDecimal(meals.lunchShare) ?? Number.NaN,
    shakeEnabled: meals.shakeEnabled,
    shakeMeal: meals.shakeMeal,
    shakeFoodId: meals.shakeFoodId === '' ? null : meals.shakeFoodId,
    shakeReplacesMeal: meals.shakeReplacesMeal,
  }
  const saved = savedAs === JSON.stringify(values)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setSavedAs(null)
    const message = await onSubmit(values)
    setSaving(false)
    setError(message)
    setSavedAs(message === null ? JSON.stringify(values) : null)
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <Segmented label="Sexo" options={SEX_OPTIONS} value={sex} onChange={setSex} />
        <Field
          label="Nacimiento"
          type="date"
          required
          value={birthDate}
          onChange={(event) => setBirthDate(event.target.value)}
        />
        <Field
          label="Altura (cm)"
          type="text"
          inputMode="decimal"
          required
          className="tabular-nums"
          value={height}
          onChange={(event) => setHeight(event.target.value)}
        />
        <SelectField label="Actividad" hint={useHealthActivity ? ACTIVITY_HINT_WITH_HEALTH : ACTIVITY_HINT} options={ACTIVITY_OPTIONS} value={activityLevel} onChange={setActivityLevel} />
        <div>
          <CheckboxRow label={HEALTH_ACTIVITY_LABEL} checked={useHealthActivity} onChange={setUseHealthActivity} aria-describedby={healthHintId} />
          <p id={healthHintId} className="text-label font-normal text-muted-foreground">
            {HEALTH_ACTIVITY_HINT}
          </p>
        </div>
        <Segmented label="Objetivo" options={GOAL_OPTIONS} value={goal} onChange={chooseGoal} />
        <div className="grid grid-cols-3 gap-2">
          <Field
            label="Ajuste (%)"
            type="text"
            inputMode="decimal"
            className="tabular-nums"
            value={adjustment}
            onChange={(event) => setAdjustment(event.target.value)}
          />
          <Field
            label="Proteína (g/kg)"
            type="text"
            inputMode="decimal"
            className="tabular-nums"
            value={protein}
            onChange={(event) => setProtein(event.target.value)}
          />
          <Field
            label="Grasa (g/kg)"
            type="text"
            inputMode="decimal"
            className="tabular-nums"
            value={fat}
            onChange={(event) => setFat(event.target.value)}
          />
        </div>
        <p className="text-label font-normal text-muted-foreground">
          Ajuste: −20 % es un déficit, +10 % un superávit. Proteína y grasa: gramos por kilo de peso.
        </p>
        {offerUsual && (
          <button
            type="button"
            className={cn(TEXT_LINK, 'self-start text-left')}
            onClick={() => setAdjustment(formatDecimal(usual))}
          >
            Lo habitual en «{labelOf(GOAL_OPTIONS, goal)}» es {signedPct(usual)}. Usarlo
          </button>
        )}
        <Field
          label="Proteína mínima (g/kg)"
          hint="Solo de referencia: la barra y los avisos van por tu objetivo. 1,6 por defecto."
          type="text"
          inputMode="decimal"
          className="tabular-nums"
          value={proteinMin}
          onChange={(event) => setProteinMin(event.target.value)}
        />
        <MealSettingsFields
          value={meals}
          onChange={(change) => setMeals((current) => ({ ...current, ...change }))}
          proteinFoods={proteinFoods}
          foodsFailed={foodsFailed}
        />
        <StickySaveBar>
          {error && (
            <p id={errorId} role="alert" className="px-1 text-body text-destructive">
              {error}
            </p>
          )}
          {saved && (
            <p role="status" className="flex items-center gap-1.5 px-1 text-body font-[650] text-primary">
              <Check className="size-5" strokeWidth={1.9} aria-hidden />
              Perfil guardado.
            </p>
          )}
          <Button type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar perfil'}
          </Button>
        </StickySaveBar>
      </form>
    </Card>
  )
}

export function ProfileReadOnly({ profile }: { profile: Profile | null }) {
  if (!profile) {
    return (
      <Card>
        <p className="text-body text-muted-foreground">Aún no ha rellenado su perfil.</p>
      </Card>
    )
  }
  const rows: ReadonlyArray<[string, string]> = [
    ['Sexo', labelOf(SEX_OPTIONS, profile.sex)],
    ['Nacimiento', formatDay(profile.birthDate)],
    ['Altura', `${formatDecimal(profile.heightCm)} cm`],
    ['Actividad', labelOf(ACTIVITY_OPTIONS, profile.activityLevel)],
    ['Actividad real', profile.useHealthActivity ? 'Sí' : 'No'],
    ['Objetivo', labelOf(GOAL_OPTIONS, profile.goal)],
    ['Comidas', mealsSummary(profile)],
  ]
  return (
    <Card>
      <dl className="flex flex-col gap-2">
        {rows.map(([term, description]) => (
          <div key={term} className="flex justify-between gap-3">
            <dt className="text-body text-muted-foreground">{term}</dt>
            <dd className="text-body font-[650] tabular-nums">{description}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
