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
  type TargetMode,
  type TargetStatus,
} from '@/lib/targets'
import { FAT_G_PER_KG, GOAL_ADJUSTMENT_PCT, PROTEIN_G_PER_KG } from '@/lib/profiles'
import { paceOf } from '@/lib/recommendedTarget'
import { RecommendedPanel } from './RecommendedPanel'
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

const MODE_OPTIONS: ReadonlyArray<{ value: TargetMode; label: string }> = [
  { value: 'recommended', label: 'Recomendado' },
  { value: 'manual', label: 'Manual' },
]
const SEX_HINT = 'Elige una opción: la fórmula de tu gasto cambia según el sexo.'
export const SEX_MISSING = 'Falta elegir el sexo.'

const clamp = (value: number, range: { min: number; max: number }) => Math.min(range.max, Math.max(range.min, value))
const round = (value: number, digits: number) => Number(value.toFixed(digits))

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
  // #72: el objetivo (sin etapas) que saldría con ese borrador; sin ella no hay vista del cálculo ni aviso de basal.
  statusFor?: (draft: Profile) => TargetStatus
}

export function ProfileForm({ userId, profile, onSubmit, proteinFoods, foodsFailed, statusFor }: ProfileFormProps) {
  const errorId = useId()
  const healthHintId = useId()
  // En un perfil nuevo el sexo no viene elegido.
  const [sex, setSex] = useState<Sex | ''>(profile?.sex ?? '')
  const [sexError, setSexError] = useState(false)
  const savedMode: TargetMode | null = profile ? (profile.targetMode ?? 'manual') : null
  const [mode, setMode] = useState<TargetMode>(savedMode ?? 'recommended')
  // Valores por debajo del basal esperando confirmación (lo que se iba a guardar).
  const [confirming, setConfirming] = useState<string | null>(null)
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

  const draft: Profile = {
    userId,
    sex: sex || 'female',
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
    targetMode: mode,
    targetOfferKcal: profile?.targetOfferKcal ?? null,
  }

  // Lo que saldría con estos datos; null si aún faltan o no hay medida.
  function statusOf(next: Profile) {
    if (!statusFor || !sex || !next.birthDate || !Number.isFinite(next.heightCm)) return null
    const status = statusFor(next)
    return status.status === 'ready' ? status : null
  }
  const status = statusOf(draft)

  // En Recomendado se guardan los valores vigentes (o el preset si aún no hay medida): es lo que ve un cliente anterior.
  function recommendedValues(): Profile {
    const calc = statusOf({ ...draft, targetMode: 'recommended' })?.recommendation
    const proteinG = clamp(round(calc?.proteinGPerKg ?? DEFAULT_PROTEIN_G_PER_KG, 2), PROTEIN_G_PER_KG)
    const min = parseDecimal(proteinMin) ?? DEFAULT_PROTEIN_MIN_G_PER_KG
    return {
      ...draft,
      goalAdjustmentPct: clamp(round(calc?.adjustmentPct ?? DEFAULT_GOAL_ADJUSTMENT_PCT[goal], 1), GOAL_ADJUSTMENT_PCT),
      proteinGPerKg: proteinG,
      proteinMinGPerKg: Math.min(min, proteinG),
      fatGPerKg: clamp(round(calc?.fatGPerKg ?? DEFAULT_FAT_G_PER_KG, 2), FAT_G_PER_KG),
    }
  }
  const values = mode === 'recommended' ? recommendedValues() : draft
  const saved = savedAs === JSON.stringify(values)
  const asking = confirming === JSON.stringify(values)

  // Pasar a Manual desde Recomendado (o en un perfil nuevo) congela lo vigente; lo guardado en Manual no se toca.
  function chooseMode(next: TargetMode) {
    setMode(next)
    if (next !== 'manual' || savedMode === 'manual') return
    const current = statusOf({ ...draft, targetMode: 'recommended' })
    if (!current) {
      if (!profile) setAdjustment(formatDecimal(DEFAULT_GOAL_ADJUSTMENT_PCT[goal]))
      return
    }
    const { target } = current
    // Sobre las kcal finales: la corrección se reinicia al cambiar de modo y así no hay salto.
    const pct = clamp(round((target.kcal / target.tdeeKcal - 1) * 100, 1), GOAL_ADJUSTMENT_PCT)
    const proteinG = clamp(round(current.proteinGPerKg, 2), PROTEIN_G_PER_KG)
    setAdjustment(formatDecimal(pct))
    setProtein(formatDecimal(proteinG, 2))
    setFat(formatDecimal(clamp(round(current.fatGPerKg, 2), FAT_G_PER_KG), 2))
    setProteinMin(formatDecimal(Math.min(parseDecimal(proteinMin) ?? proteinG, proteinG), 2))
  }

  async function save() {
    setConfirming(null)
    setSaving(true)
    setSavedAs(null)
    const message = await onSubmit(values)
    setSaving(false)
    setError(message)
    setSavedAs(message === null ? JSON.stringify(values) : null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!sex) {
      setSexError(true)
      return
    }
    // Manual por debajo del basal: se pregunta, nunca se bloquea.
    if (mode === 'manual' && status && status.target.kcal < status.target.bmrKcal && !asking) {
      setConfirming(JSON.stringify(values))
      return
    }
    await save()
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Segmented label="Sexo" showLabel options={SEX_OPTIONS} value={sex as Sex} onChange={setSex} />
          {sexError && !sex && (
            <p role="alert" className="text-label font-normal text-destructive">
              {SEX_HINT}
            </p>
          )}
        </div>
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
        <Segmented label="Cómo se calcula" showLabel options={MODE_OPTIONS} value={mode} onChange={chooseMode} />
        {mode === 'recommended' ? (
          <RecommendedPanel status={status} sexChosen={sex !== ''} />
        ) : (
          <>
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
            <div className="flex flex-col gap-1">
              {status && status.target.weightKg && (
                <p className="text-body font-[650] tabular-nums">
                  {signedPct(round(status.adjustmentPct, 1))} · unas {formatDecimal(status.target.kcal, 0)} kcal/día · ritmo estimado{' '}
                  {formatDecimal(Math.abs(paceOf(status.target.tdeeKcal, status.target.kcal, status.target.weightKg)), 2)} %/semana
                </p>
              )}
              <p className="text-label font-normal text-muted-foreground">
                Estos valores son tuyos: no cambian con las medidas. Ajuste: −20 % es un déficit, +10 % un superávit. Proteína y grasa van por
                kilo de peso.
              </p>
            </div>
            {offerUsual && (
              <button
                type="button"
                className={cn(TEXT_LINK, 'self-start text-left')}
                onClick={() => setAdjustment(formatDecimal(usual))}
              >
                Lo habitual en «{labelOf(GOAL_OPTIONS, goal)}» es {signedPct(usual)}. Usarlo
              </button>
            )}
          </>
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
          {sexError && !sex && (
            <p role="alert" className="px-1 text-body text-destructive">
              {SEX_MISSING}
            </p>
          )}
          {asking && status && (
            <div role="group" aria-label="Confirmar objetivo por debajo del basal" className="flex flex-col gap-2 rounded-card bg-warning-soft p-3 text-warning-foreground">
              <p className="text-body font-[650] tabular-nums">¿Guardar {formatDecimal(status.target.kcal, 0)} kcal al día?</p>
              <p className="text-body tabular-nums">
                Son {formatDecimal(status.target.bmrKcal - status.target.kcal, 0)} menos que tu basal ({formatDecimal(status.target.bmrKcal, 0)}), lo
                que gasta tu cuerpo en reposo. Verás un aviso en tu objetivo mientras siga así.
              </p>
              <div className="flex gap-2">
                <Button type="button" className="min-h-11 flex-1" disabled={saving} onClick={() => void save()}>
                  Guardar igualmente
                </Button>
                <Button type="button" variant="outline" className="min-h-11" onClick={() => setConfirming(null)}>
                  Cancelar
                </Button>
              </div>
            </div>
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
    ['Cálculo', labelOf(MODE_OPTIONS, profile.targetMode ?? 'manual')],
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
