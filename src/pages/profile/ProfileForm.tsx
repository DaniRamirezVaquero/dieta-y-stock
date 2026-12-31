import { useEffect, useImperativeHandle, useRef, useState, useId, type FormEvent, type ReactNode, type Ref } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { Segmented } from '@/components/Segmented'
import { SelectField } from '@/components/SelectField'
import { StageNotice } from '@/components/StageNotice'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ACTIVITY_MIN_DAYS, ACTIVITY_WINDOW_DAYS } from '@/lib/activity'
import { todayISO } from '@/lib/dates'
import { formatDecimal, formatSigned, parseDecimal } from '@/lib/decimal'
import { DEFAULT_LUNCH_SHARE_PCT, DEFAULT_PROTEIN_MIN_G_PER_KG, FAT_G_PER_KG, GOAL_ADJUSTMENT_PCT, PROTEIN_G_PER_KG, PROTEIN_MIN_G_PER_KG, profileFieldError, targetInputError, type Profile, type ProfileField } from '@/lib/profiles'
import {
  DEFAULT_FAT_G_PER_KG,
  DEFAULT_GOAL_ADJUSTMENT_PCT,
  DEFAULT_PROTEIN_G_PER_KG,
  type ActivityLevel,
  type BodyGoal,
  type DailyTarget,
  type Sex,
  type TargetMode,
  type TargetStatus,
} from '@/lib/targets'
import { paceOf } from '@/lib/recommendedTarget'
import { cn } from '@/lib/utils'
import { focusInvalid } from '@/lib/forms'
import { TEXT_LINK } from '../today/textLink'
import { MealSettingsFields } from './MealSettingsFields'
import { mealSettingsOf, type MealSettings, type ProteinFood } from './mealSettings'
import { ProfileGroupRow } from './ProfileGroupRow'
import {
  ACTIVITY_OPTIONS,
  GOAL_OPTIONS,
  GROUPS,
  groupLines,
  labelOf,
  MODE_OPTIONS,
  SEX_OPTIONS,
  signedPct,
  type GroupId,
} from './profileGroups'
import { RecommendedPanel } from './RecommendedPanel'

// El factor mide el día entero: unas horas de gimnasio no compensan un día sentado.
const ACTIVITY_HINT = 'Cuenta todo el día, no solo el gimnasio.'
export const ACTIVITY_HINT_WITH_HEALTH = 'Se usa mientras falten datos de actividad.'
const HEALTH_ACTIVITY_LABEL = 'Usar la actividad real (Health Connect)'
export const HEALTH_ACTIVITY_HINT = `Con datos de al menos ${ACTIVITY_MIN_DAYS} de los últimos ${ACTIVITY_WINDOW_DAYS} días; si no, se usa el nivel de actividad.`
const SEX_HINT = 'Elige una opción: la fórmula de tu gasto cambia según el sexo.'
export const SEX_MISSING = 'Falta elegir el sexo.'

// En qué grupo se escribe cada campo; el de la proteína del batido no tiene error propio.
const FIELD_GROUP: Partial<Record<ProfileField, GroupId>> = {
  birthDate: 'data',
  heightCm: 'data',
  goalAdjustmentPct: 'goal',
  proteinGPerKg: 'goal',
  proteinMinGPerKg: 'goal',
  fatGPerKg: 'goal',
  lunchSharePct: 'meals',
}
const BMR_FROM_LEAN_MASS =
  'Con tu % de grasa apuntado, el gasto en reposo sale de tu masa magra: no depende del sexo, la edad ni la altura.'

const clamp = (value: number, range: { min: number; max: number }) => Math.min(range.max, Math.max(range.min, value))
const inRange = (value: number, range: { min: number; max: number }) => value >= range.min && value <= range.max
const round = (value: number, digits: number) => Number(value.toFixed(digits))

type FormState = {
  // En un perfil nuevo el sexo no viene elegido.
  sex: Sex | ''
  mode: TargetMode
  birthDate: string
  height: string
  activityLevel: ActivityLevel
  useHealthActivity: boolean
  goal: BodyGoal
  adjustment: string
  protein: string
  proteinMin: string
  fat: string
  meals: MealSettings
}

function formOf(profile: Profile | null): FormState {
  return {
    sex: profile?.sex ?? '',
    mode: profile ? (profile.targetMode ?? 'manual') : 'recommended',
    birthDate: profile?.birthDate ?? '',
    height: profile ? formatDecimal(profile.heightCm) : '',
    activityLevel: profile?.activityLevel ?? 'light',
    useHealthActivity: profile?.useHealthActivity ?? false,
    goal: profile?.goal ?? 'maintain',
    adjustment: formatDecimal(profile?.goalAdjustmentPct ?? 0),
    protein: formatDecimal(profile?.proteinGPerKg ?? DEFAULT_PROTEIN_G_PER_KG),
    proteinMin: formatDecimal(profile?.proteinMinGPerKg ?? DEFAULT_PROTEIN_MIN_G_PER_KG),
    fat: formatDecimal(profile?.fatGPerKg ?? DEFAULT_FAT_G_PER_KG),
    meals: mealSettingsOf(profile),
  }
}

// En Recomendado el ajuste, la proteína y la grasa no se escriben: no cuentan como cambios.
const changesKey = (form: FormState): string =>
  JSON.stringify(form.mode === 'recommended' ? { ...form, adjustment: '', protein: '', fat: '' } : form)

export type ActiveStage = {
  endsOn: string | null
  setsProtein: boolean
  setsFat: boolean
  // El objetivo de hoy con lo guardado y el que daría un borrador, los dos con la etapa puesta.
  current: DailyTarget
  statusFor: (draft: Profile) => TargetStatus
}

// Lo que se cambia hoy mismo si se guarda el borrador, con la etapa puesta.
function changesToday(before: DailyTarget, after: DailyTarget): string {
  return [
    after.kcal !== before.kcal && `${formatDecimal(before.kcal, 0)} → ${formatDecimal(after.kcal, 0)} kcal`,
    after.proteinG !== before.proteinG && `proteína ${before.proteinG} → ${after.proteinG} g`,
    after.fatG !== before.fatG && `grasa ${before.fatG} → ${after.fatG} g`,
  ]
    .filter(Boolean)
    .join(' · ')
}

function stageRule({ setsProtein, setsFat }: ActiveStage): string {
  const fixed = ['su ajuste', ...(setsProtein ? ['su proteína'] : []), ...(setsFat ? ['su grasa'] : [])]
  const list = fixed.length === 1 ? fixed[0] : `${fixed.slice(0, -1).join(', ')} y ${fixed[fixed.length - 1]}`
  return `Hasta que acabe ${fixed.length === 1 ? 'manda' : 'mandan'} ${list}; lo demás que guardes cuenta desde hoy.`
}

// «Cambiar objetivo», desde la tarjeta del objetivo.
export type ProfileFormHandle = { openGoal: () => void }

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
  // La etapa que manda hoy, si la hay: fija su ajuste (y su proteína y grasa, si las trae); lo demás cuenta ya.
  stage?: ActiveStage | null
  onSeeStage?: () => void
  // Primer uso: título de la tarjeta de un perfil nuevo, que recibe el foco.
  title?: string
  ref?: Ref<ProfileFormHandle>
  // La corrección de kcal vigente: cambiar de modo la quita.
  correctionKcal?: number
  // Avisa de si hay algo escrito sin guardar, para preguntar antes de salir.
  onDirtyChange?: (dirty: boolean) => void
  // Donde se conecta Health Connect; solo en el perfil propio.
  healthLink?: ReactNode
}

// #186: el perfil guardado se ve resumido por grupos y cada uno se edita en su sitio; uno nuevo pide solo lo necesario.
export function ProfileForm({ userId, profile, onSubmit, proteinFoods, foodsFailed, statusFor, stage = null, onSeeStage, title, ref, correctionKcal = 0, onDirtyChange, healthLink }: ProfileFormProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => titleRef.current?.focus(), [])
  const errorId = useId()
  const healthHintId = useId()
  const [form, setForm] = useState<FormState>(() => formOf(profile))
  const [open, setOpen] = useState<GroupId | null>(null)
  const [savedGroup, setSavedGroup] = useState<GroupId | null>(null)
  // Se ha intentado salir de un grupo con cambios sin guardar.
  const [blocked, setBlocked] = useState(false)
  const [sexError, setSexError] = useState(false)
  // Valores por debajo del basal esperando confirmación (lo que se iba a guardar).
  const [confirming, setConfirming] = useState<string | null>(null)
  const [error, setError] = useState<{ message: string; field?: ProfileField } | null>(null)
  const [saving, setSaving] = useState(false)
  const { sex, mode, goal, adjustment, proteinMin, meals } = form
  const savedMode: TargetMode | null = profile ? (profile.targetMode ?? 'manual') : null
  const update = (change: Partial<FormState>) => {
    setError(null)
    setForm((current) => ({ ...current, ...change }))
  }

  // El ajuste es de la persona: cambiar de objetivo no lo toca, y si el nuevo suele ir con otro, se ofrece.
  const chooseGoal = (next: BodyGoal) => update({ goal: next })
  const usual = DEFAULT_GOAL_ADJUSTMENT_PCT[goal]
  const offerUsual = goal !== (profile?.goal ?? 'maintain') && parseDecimal(adjustment) !== usual

  const draft: Profile = {
    userId,
    sex: sex || 'female',
    birthDate: form.birthDate,
    heightCm: parseDecimal(form.height) ?? Number.NaN,
    activityLevel: form.activityLevel,
    useHealthActivity: form.useHealthActivity,
    goal,
    goalAdjustmentPct: parseDecimal(adjustment) ?? Number.NaN,
    proteinGPerKg: parseDecimal(form.protein) ?? Number.NaN,
    proteinMinGPerKg: parseDecimal(proteinMin) ?? Number.NaN,
    fatGPerKg: parseDecimal(form.fat) ?? Number.NaN,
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
    if (!statusFor || !sex || !next.birthDate || targetInputError(next)) return null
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
  const asking = confirming === JSON.stringify(values)
  const dirty = changesKey(form) !== changesKey(formOf(profile))
  const todayDraft = stage && dirty && open === 'goal' && sex && form.birthDate && !targetInputError(draft) ? stage.statusFor(draft) : null
  const todayChanges = stage && todayDraft?.status === 'ready' ? changesToday(stage.current, todayDraft.target) : ''
  // Con el perfil ya guardado solo se escribe dentro de un grupo abierto.
  const unsaved = dirty && (open !== null || !profile)
  useEffect(() => {
    onDirtyChange?.(unsaved)
    return () => onDirtyChange?.(false)
  }, [unsaved, onDirtyChange])

  // Pasar a Manual desde Recomendado congela lo vigente; lo guardado en Manual no se toca.
  function chooseMode(next: TargetMode) {
    if (next !== 'manual' || savedMode === 'manual') return update({ mode: next })
    const current = statusOf({ ...draft, targetMode: 'recommended' })
    if (!current) return update({ mode: next })
    const { target } = current
    // Sobre las kcal finales: la corrección se reinicia al cambiar de modo y así no hay salto.
    const pct = clamp(round((target.kcal / target.tdeeKcal - 1) * 100, 1), GOAL_ADJUSTMENT_PCT)
    const proteinG = clamp(round(current.proteinGPerKg, 2), PROTEIN_G_PER_KG)
    update({
      mode: next,
      adjustment: formatDecimal(pct),
      protein: formatDecimal(proteinG, 2),
      fat: formatDecimal(clamp(round(current.fatGPerKg, 2), FAT_G_PER_KG), 2),
      proteinMin: formatDecimal(Math.min(parseDecimal(proteinMin) ?? proteinG, proteinG), 2),
    })
  }

  // Deja el formulario como lo guardado y abre ese grupo (o ninguno).
  function show(group: GroupId | null) {
    setForm(formOf(profile))
    setOpen(group)
    setBlocked(false)
    setConfirming(null)
    setError(null)
  }

  function toggle(group: GroupId) {
    if (saving) return
    if (open && dirty) {
      setBlocked(true)
      return
    }
    setSavedGroup(null)
    show(open === group ? null : group)
  }

  // Abre «Objetivo» y le da el foco; con cambios sin guardar en otro grupo, avisa en ese.
  useImperativeHandle(ref, () => ({
    openGoal() {
      if (open !== 'goal') toggle('goal')
      if (open && open !== 'goal' && dirty) return
      const header = document.getElementById('profile-group-goal')
      header?.focus({ preventScroll: true })
      header?.scrollIntoView?.({ block: 'start' })
    },
  }))

  // Manual por debajo del basal: se pregunta, nunca se bloquea. Desde otro grupo, solo si ese cambio mueve el objetivo.
  function needsConfirmation(): boolean {
    if (mode !== 'manual' || !status || status.target.kcal >= status.target.bmrKcal) return false
    if (open === 'goal') return true
    const before = profile ? statusOf(profile) : null
    return !before || before.target.kcal !== status.target.kcal || before.target.bmrKcal !== status.target.bmrKcal
  }

  async function save() {
    const group = open ?? 'data'
    setConfirming(null)
    setBlocked(false)
    setSaving(true)
    const message = await onSubmit(values)
    setSaving(false)
    setError(message === null ? null : { message })
    if (message !== null) return
    setSavedGroup(group)
    setOpen(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    if (!sex) {
      setSexError(true)
      return
    }
    // Primero el rango: no se pide confirmar un valor que no se puede guardar.
    // En Recomendado `values` recorta la proteína mínima a la proteína: el rango se mira sobre lo que hay escrito.
    const badMin =
      mode === 'recommended' && form.proteinMin.trim() !== '' && !inRange(draft.proteinMinGPerKg, PROTEIN_MIN_G_PER_KG)
    const invalid = profileFieldError(badMin ? { ...values, proteinMinGPerKg: draft.proteinMinGPerKg } : values, todayISO())
    if (invalid) {
      setConfirming(null)
      setError(invalid)
      focusInvalid(formElement)
      return
    }
    if (needsConfirmation() && !asking) {
      setError(null)
      setConfirming(JSON.stringify(values))
      return
    }
    await save()
  }

  // El error va junto a su campo si está a la vista; si no, abajo.
  const fieldShown = (field: ProfileField) => {
    const group = FIELD_GROUP[field]
    if (!group || (profile && group !== open)) return false
    return mode === 'manual' || !['goalAdjustmentPct', 'proteinGPerKg', 'fatGPerKg'].includes(field)
  }
  const errorOf = (field: ProfileField) => (error?.field === field && fieldShown(field) ? error.message : undefined)

  const sexField = (
    <div className="flex flex-col gap-1.5">
      <Segmented label="Sexo" showLabel inPanel options={SEX_OPTIONS} value={sex as Sex} onChange={(next) => update({ sex: next })} />
      {sexError && !sex && (
        <p role="alert" className="text-label font-normal text-destructive">
          {SEX_HINT}
        </p>
      )}
    </div>
  )
  const birthAndHeight = (
    <div className="grid grid-cols-[3fr_2fr] gap-2 [&>*]:min-w-0">
      <Field
        label="Nacimiento"
        type="date"
        required
        value={form.birthDate}
        error={errorOf('birthDate')}
        onChange={(event) => update({ birthDate: event.target.value })}
      />
      <Field
        label="Altura (cm)"
        type="text"
        inputMode="decimal"
        required
        className="tabular-nums"
        value={form.height}
        error={errorOf('heightCm')}
        onChange={(event) => update({ height: event.target.value })}
      />
    </div>
  )
  const activityFields = (
    <>
      <SelectField
        label="Actividad"
        hint={form.useHealthActivity ? ACTIVITY_HINT_WITH_HEALTH : ACTIVITY_HINT}
        options={ACTIVITY_OPTIONS}
        value={form.activityLevel}
        onChange={(activityLevel) => update({ activityLevel })}
      />
      <div>
        <CheckboxRow
          label={HEALTH_ACTIVITY_LABEL}
          checked={form.useHealthActivity}
          onChange={(useHealthActivity) => update({ useHealthActivity })}
          aria-describedby={healthHintId}
        />
        <p id={healthHintId} className="text-label font-normal text-muted-foreground">
          {HEALTH_ACTIVITY_HINT}
        </p>
        {healthLink}
      </div>
    </>
  )
  const goalSelector = <Segmented label="Objetivo" inPanel options={GOAL_OPTIONS} value={goal} onChange={chooseGoal} />
  const leanMassNote = status?.bodyFatOn != null && <p className="text-label font-normal text-muted-foreground">{BMR_FROM_LEAN_MASS}</p>
  const errorMessage = error && !(error.field && fieldShown(error.field)) && (
    <p id={errorId} role="alert" className="px-1 text-body text-destructive">
      {error.message}
    </p>
  )

  const fields: Record<GroupId, () => ReactNode> = {
    goal: () => (
      <>
        {stage && (
          <StageNotice
            endsOn={stage.endsOn}
            action={
              onSeeStage && (
                <Button type="button" variant="outline" className="min-h-11" onClick={onSeeStage}>
                  Ver la etapa
                </Button>
              )
            }
          >
            {stageRule(stage)} Hoy, {formatDecimal(stage.current.kcal, 0)} kcal.
          </StageNotice>
        )}
        {goalSelector}
        <Segmented label="Cómo se calcula" showLabel inPanel options={MODE_OPTIONS} value={mode} onChange={chooseMode} />
        {correctionKcal !== 0 && savedMode !== null && mode !== savedMode && (
          <p role="status" className="text-label font-normal text-muted-foreground tabular-nums">
            Al cambiar de modo se quita tu corrección de {formatSigned(correctionKcal, 0)} kcal.
          </p>
        )}
        {mode === 'recommended' ? (
          <RecommendedPanel status={status} sexChosen={sex !== ''} withoutStage={stage !== null} />
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              <Field
                label="Ajuste (%)"
                type="text"
                inputMode="decimal"
                className="tabular-nums"
                value={adjustment}
                error={errorOf('goalAdjustmentPct')}
                onChange={(event) => update({ adjustment: event.target.value })}
              />
              <Field
                label="Proteína (g/kg)"
                type="text"
                inputMode="decimal"
                className="tabular-nums"
                value={form.protein}
                error={errorOf('proteinGPerKg')}
                onChange={(event) => update({ protein: event.target.value })}
              />
              <Field
                label="Grasa (g/kg)"
                type="text"
                inputMode="decimal"
                className="tabular-nums"
                value={form.fat}
                error={errorOf('fatGPerKg')}
                onChange={(event) => update({ fat: event.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1">
              {status && status.target.weightKg && (
                <p className="text-body font-[650] tabular-nums">
                  {stage && 'Sin etapa: '}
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
                onClick={() => update({ adjustment: formatDecimal(usual) })}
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
          error={errorOf('proteinMinGPerKg')}
          onChange={(event) => update({ proteinMin: event.target.value })}
        />
        {todayChanges && (
          <p role="status" className="rounded-inner bg-warning-soft px-3 py-2.5 text-body text-warning-foreground tabular-nums">
            Al guardar cambia ya lo de hoy: {todayChanges}.
          </p>
        )}
      </>
    ),
    meals: () => (
      <MealSettingsFields
        value={meals}
        onChange={(change) => update({ meals: { ...meals, ...change } })}
        lunchError={errorOf('lunchSharePct')}
        proteinFoods={proteinFoods}
        foodsFailed={foodsFailed}
      />
    ),
    activity: () => activityFields,
    data: () => (
      <>
        {sexField}
        {birthAndHeight}
        {leanMassNote}
      </>
    ),
  }

  if (!profile) {
    return (
      <form onSubmit={handleSubmit} className="flex flex-col gap-2">
        <Card>
          {title && (
            <h3 ref={titleRef} tabIndex={-1} className="text-section focus:outline-none">
              {title}
            </h3>
          )}
          <p className="text-body text-muted-foreground">Con estos datos calculamos tu objetivo diario.</p>
          {sexField}
          {birthAndHeight}
          {leanMassNote}
          {activityFields}
          <div className="flex flex-col gap-1.5">
            <span className="text-label" aria-hidden>
              Objetivo
            </span>
            {goalSelector}
          </div>
          <div className="flex flex-col gap-1 rounded-inner bg-secondary px-3 py-2.5">
            <p className="text-body font-[650]">Lo demás ya viene puesto</p>
            <p className="text-label font-normal text-muted-foreground">
              Cálculo recomendado, proteína mínima de {formatDecimal(DEFAULT_PROTEIN_MIN_G_PER_KG)} g/kg, almuerzo{' '}
              {formatDecimal(DEFAULT_LUNCH_SHARE_PCT)} % y sin batido. Cuando guardes, podrás cambiarlo aquí mismo.
            </p>
          </div>
        </Card>
        <StickySaveBar>
          {errorMessage}
          {sexError && !sex && (
            <p role="alert" className="px-1 text-body text-destructive">
              {SEX_MISSING}
            </p>
          )}
          <Button type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar perfil'}
          </Button>
        </StickySaveBar>
      </form>
    )
  }

  const lines = groupLines(profile, proteinFoods)
  return (
    <Card className="gap-0 divide-y divide-border py-0.5">
      {GROUPS.map(({ id, title }) => (
        <ProfileGroupRow
          key={id}
          id={id}
          title={title}
          lines={lines[id]}
          open={open === id}
          saved={savedGroup === id}
          onToggle={() => toggle(id)}
        >
          {open === id && (
            <form onSubmit={handleSubmit} className="flex flex-col gap-3 pt-1 pb-4">
              {fields[id]()}
              {errorMessage}
              {blocked && dirty && (
                <p
                  role="alert"
                  ref={(node) => node?.scrollIntoView?.({ block: 'nearest' })}
                  className="rounded-inner bg-warning-soft px-3 py-2.5 text-body text-warning-foreground"
                >
                  Guarda o cancela los cambios de «{title}» antes de abrir otro grupo.
                </p>
              )}
              {asking && status ? (
                <div role="group" aria-label="Confirmar objetivo por debajo del basal" className="flex flex-col gap-2 rounded-card bg-warning-soft p-3 text-warning-foreground">
                  <p className="text-body font-[650] tabular-nums">¿Guardar {formatDecimal(status.target.kcal, 0)} kcal al día?</p>
                  <p className="text-body tabular-nums">
                    Son {formatDecimal(status.target.bmrKcal - status.target.kcal, 0)} menos que tu basal ({formatDecimal(status.target.bmrKcal, 0)}), lo
                    que gasta tu cuerpo en reposo.{stage ? '' : ' Verás un aviso en tu objetivo mientras siga así.'}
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
              ) : (
                <div className="flex gap-2">
                  <Button type="submit" className="min-h-11 flex-1" disabled={saving}>
                    {saving ? 'Guardando…' : 'Guardar'}
                  </Button>
                  <Button type="button" variant="outline" className="min-h-11" disabled={saving} onClick={() => show(null)}>
                    Cancelar
                  </Button>
                </div>
              )}
            </form>
          )}
        </ProfileGroupRow>
      ))}
    </Card>
  )
}

export function ProfileReadOnly({ profile, proteinFoods }: { profile: Profile | null; proteinFoods: ProteinFood[] }) {
  if (!profile) {
    return (
      <Card>
        <p className="text-body text-muted-foreground">Aún no ha rellenado su perfil.</p>
      </Card>
    )
  }
  const lines = groupLines(profile, proteinFoods)
  return (
    <Card className="gap-0 divide-y divide-border py-0.5">
      {GROUPS.map(({ id, title }) => (
        <ProfileGroupRow key={id} id={id} title={title} lines={lines[id]} />
      ))}
    </Card>
  )
}
