import { ChevronRight, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { Field } from '@/components/Field'
import { StickySaveBar } from '@/components/StickySaveBar'
import { WARNING_BOX } from '@/components/targetText'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { todayISO } from '@/lib/dates'
import { formatDecimal, parseDecimal } from '@/lib/decimal'
import type { Measurement, Profile } from '@/lib/profiles'
import { targetFor } from '@/lib/targets'
import type { DailyActivity } from '@/lib/activity'
import {
  PERIOD_NAME_MAX,
  deleteTargetPeriod,
  groupPeriods,
  periodSummary,
  periodValuesError,
  signedPct,
  saveTargetPeriod,
  type TargetPeriod,
  type TargetPeriodDraft,
} from '@/lib/targetPeriods'
import { cn } from '@/lib/utils'

// Vacío → null (hereda del perfil); texto no numérico → NaN para que la validación lo rechace.
const optionalNumber = (text: string): number | null =>
  text.trim() === '' ? null : (parseDecimal(text) ?? Number.NaN)
const toText = (value: number | null): string => (value === null ? '' : formatDecimal(value, 1))

type DraftState = { name: string; startsOn: string; endsOn: string; pct: string; protein: string; fat: string }

function toDraft(state: DraftState): TargetPeriodDraft {
  return {
    name: state.name,
    startsOn: state.startsOn,
    endsOn: state.endsOn === '' ? null : state.endsOn,
    goalAdjustmentPct: parseDecimal(state.pct) ?? Number.NaN,
    proteinGPerKg: optionalNumber(state.protein),
    fatGPerKg: optionalNumber(state.fat),
  }
}

const RowButtonClass =
  'flex min-h-11 w-full items-center gap-2.5 py-2 text-left rounded-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'

function PeriodRow({
  period,
  today,
  tag,
  canEdit,
  onEdit,
}: {
  period: TargetPeriod
  today: string
  tag?: 'Activa' | 'Próxima'
  canEdit: boolean
  onEdit: (period: TargetPeriod) => void
}) {
  const content = (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body font-[650]">{period.name}</span>
        <span className="text-label font-normal tabular-nums text-muted-foreground">{periodSummary(period, today)}</span>
      </span>
      {tag && (
        <span
          className={cn(
            'rounded-full px-2.5 py-0.5 text-label font-[650] whitespace-nowrap',
            tag === 'Activa' ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground',
          )}
        >
          {tag}
        </span>
      )}
      {canEdit && <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />}
    </>
  )
  return canEdit ? (
    <button type="button" onClick={() => onEdit(period)} aria-label={`Editar la etapa ${period.name}`} className={RowButtonClass}>
      {content}
    </button>
  ) : (
    <div className="flex min-h-11 items-center gap-2.5 py-2">{content}</div>
  )
}

type Preview = { text: string; bmrKcal: number; belowBasalKcal: number }

type PeriodFormProps = {
  initial: TargetPeriod | null
  today: string
  // Vista previa («1.774 kcal · H 153 g · P 166 g · G 66 g») o null si no se puede calcular.
  preview: (draft: TargetPeriodDraft) => Preview | null
  profileAdjustmentPct: number | null
  onSubmit: (draft: TargetPeriodDraft) => Promise<string | null>
  onDelete?: () => Promise<string | null>
  onCancel: () => void
  onDirtyChange?: (dirty: boolean) => void
}

export function PeriodForm({ initial, today, preview, profileAdjustmentPct, onSubmit, onDelete, onCancel, onDirtyChange }: PeriodFormProps) {
  const errorId = useId()
  const [state, setState] = useState<DraftState>({
    name: initial?.name ?? '',
    startsOn: initial?.startsOn ?? today,
    endsOn: initial?.endsOn ?? '',
    pct: initial ? formatDecimal(initial.goalAdjustmentPct, 1) : '',
    protein: toText(initial?.proteinGPerKg ?? null),
    fat: toText(initial?.fatGPerKg ?? null),
  })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [opened] = useState(() => JSON.stringify(state))
  const dirty = JSON.stringify(state) !== opened
  useEffect(() => {
    onDirtyChange?.(dirty)
    return () => onDirtyChange?.(false)
  }, [dirty, onDirtyChange])
  const set = (key: keyof DraftState) => (event: { target: { value: string } }) =>
    setState((current) => ({ ...current, [key]: event.target.value }))
  const shown = preview(toDraft(state))

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    const message = await onSubmit(toDraft(state))
    setSaving(false)
    setError(message)
  }

  async function handleDelete() {
    if (!onDelete) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    setSaving(true)
    const message = await onDelete()
    setSaving(false)
    setError(message)
    setConfirmDelete(false)
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <h3 className="text-body font-[650]">{initial ? 'Editar etapa' : 'Nueva etapa'}</h3>
        <Field label="Nombre" required maxLength={PERIOD_NAME_MAX} value={state.name} onChange={set('name')} />
        <div className="grid grid-cols-2 gap-2">
          <Field label="Desde" type="date" required value={state.startsOn} onChange={set('startsOn')} />
          <Field
            label="Hasta (incluido)"
            type="date"
            min={state.startsOn || undefined}
            value={state.endsOn}
            onChange={set('endsOn')}
            hint="Vacío: sin fin."
          />
        </div>
        <Field
          label="Ajuste de kcal (%)"
          type="text"
          inputMode="decimal"
          required
          className="tabular-nums"
          value={state.pct}
          onChange={set('pct')}
          hint={profileAdjustmentPct === null ? undefined : `Tu perfil usa ${signedPct(profileAdjustmentPct)}.`}
        />
        <details className="flex flex-col gap-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-body font-[650]">
            Más ajustes <span className="pl-1.5 text-label font-normal text-muted-foreground">(proteína y grasa por kilo)</span>
          </summary>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Field
              label="Proteína (g/kg)"
              type="text"
              inputMode="decimal"
              className="tabular-nums"
              value={state.protein}
              onChange={set('protein')}
              hint="Vacío: la del perfil."
            />
            <Field
              label="Grasa (g/kg)"
              type="text"
              inputMode="decimal"
              className="tabular-nums"
              value={state.fat}
              onChange={set('fat')}
              hint="Vacío: la del perfil."
            />
          </div>
        </details>
        {shown && (
          <div role="status" className="flex flex-col gap-2">
            <p className="flex flex-col gap-0.5 rounded-inner bg-secondary px-3 py-2.5 text-body tabular-nums">
              <span className="text-label font-normal text-muted-foreground">Con tus datos de hoy saldría</span>
              <span className="font-[650]">{shown.text}</span>
            </p>
            {shown.belowBasalKcal > 0 && (
              <p className={cn(WARNING_BOX, 'tabular-nums')}>
                <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
                <span>
                  Por debajo de tu basal: {formatDecimal(shown.belowBasalKcal, 0)} kcal menos de las {formatDecimal(shown.bmrKcal, 0)} que gasta tu
                  cuerpo en reposo.
                </span>
              </p>
            )}
          </div>
        )}
        <StickySaveBar>
          {error && (
            <p id={errorId} role="alert" className="px-1 text-body text-destructive">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={saving} className="flex-1">
              {saving ? 'Guardando…' : 'Guardar etapa'}
            </Button>
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancelar
            </Button>
          </div>
        </StickySaveBar>
        {onDelete && (
          <>
            {confirmDelete && (
              <p role="status" className="text-label font-normal text-muted-foreground">
                Esos días vuelven al objetivo de tu perfil. Las comidas ya confirmadas no cambian.
              </p>
            )}
            <Button type="button" variant="destructive" disabled={saving} onClick={() => void handleDelete()}>
              {confirmDelete ? 'Pulsa otra vez para borrar' : 'Borrar etapa'}
            </Button>
          </>
        )}
      </form>
    </Card>
  )
}

type EditorState = { mode: 'closed' } | { mode: 'new' } | { mode: 'edit'; period: TargetPeriod }

type PeriodsSectionProps = {
  householdId: string
  userId: string
  canEdit: boolean
  periods: TargetPeriod[]
  profile: Profile | null
  measurements: Measurement[]
  activity: DailyActivity[] | null
  onChange: (update: (current: TargetPeriod[]) => TargetPeriod[]) => void
  onDirtyChange?: (dirty: boolean) => void
}

const byStart = (a: TargetPeriod, b: TargetPeriod) => a.startsOn.localeCompare(b.startsOn)

// Etapas del objetivo en el perfil (fase 62): lista (activa, próximas, pasadas plegadas) y formulario.
export function PeriodsSection({ householdId, userId, canEdit, periods, profile, measurements, activity, onChange, onDirtyChange }: PeriodsSectionProps) {
  const [editor, setEditor] = useState<EditorState>({ mode: 'closed' })
  const today = todayISO()
  const groups = groupPeriods(periods, today)
  const editingId = editor.mode === 'edit' ? editor.period.id : undefined
  const others = periods.filter((period) => period.id !== editingId)

  // El objetivo con los datos de hoy y los valores del borrador (no la etapa activa).
  function preview(draft: TargetPeriodDraft): Preview | null {
    if (!profile || periodValuesError(draft)) return null
    // La etapa del borrador como si cubriera hoy.
    const fake: TargetPeriod = { id: 'preview', ...draft, userId, startsOn: today, endsOn: null }
    const status = targetFor(profile, measurements, new Date(), activity, [fake])
    if (status.status !== 'ready') return null
    const { target } = status
    return {
      text: `${formatDecimal(target.kcal, 0)} kcal · P ${target.proteinG} g · G ${target.fatG} g · H ${target.carbsG} g`,
      bmrKcal: target.bmrKcal,
      belowBasalKcal: target.bmrKcal - target.kcal,
    }
  }

  // El ajuste vigente del perfil, sin etapas (en Recomendado, el calculado hoy).
  const own = targetFor(profile, measurements, new Date(), activity)
  const profilePct = own.status === 'ready' ? Number(own.adjustmentPct.toFixed(own.mode === 'recommended' ? 0 : 1)) : (profile?.goalAdjustmentPct ?? null)

  async function handleSubmit(draft: TargetPeriodDraft): Promise<string | null> {
    const { data, error } = await saveTargetPeriod(householdId, userId, draft, others, editingId)
    if (error) return error.message
    onChange((current) => [...current.filter((period) => period.id !== data.id), data].sort(byStart))
    setEditor({ mode: 'closed' })
    return null
  }

  async function handleDelete(id: string): Promise<string | null> {
    const { error } = await deleteTargetPeriod(householdId, id)
    if (error) return error.message
    onChange((current) => current.filter((period) => period.id !== id))
    setEditor({ mode: 'closed' })
    return null
  }

  const edit = (period: TargetPeriod) => setEditor({ mode: 'edit', period })
  // Una persona solo puede ver las etapas de otra: sin etapas ni permiso no hay nada que enseñar.
  if (!canEdit && periods.length === 0) return null

  return (
    <>
      <div className="flex items-center justify-between gap-2 pt-[18px] pb-2">
        <h2 tabIndex={-1} className="text-section focus:outline-none">Etapas</h2>
        {canEdit && editor.mode === 'closed' && (
          <Button type="button" variant="outline" onClick={() => setEditor({ mode: 'new' })}>
            + Nueva etapa
          </Button>
        )}
      </div>
      {canEdit && editor.mode !== 'closed' ? (
        <PeriodForm
          key={editor.mode === 'edit' ? editor.period.id : 'new'}
          initial={editor.mode === 'edit' ? editor.period : null}
          today={today}
          preview={preview}
          profileAdjustmentPct={profilePct}
          onSubmit={handleSubmit}
          onDelete={editor.mode === 'edit' ? () => handleDelete(editor.period.id) : undefined}
          onCancel={() => setEditor({ mode: 'closed' })}
          onDirtyChange={onDirtyChange}
        />
      ) : periods.length === 0 ? (
        <Card>
          <p className="text-body text-muted-foreground">
            Una etapa cambia tu ajuste durante unas fechas (por ejemplo, hidratos bajos en Navidad) y vuelve sola al perfil al acabar.
          </p>
        </Card>
      ) : (
        <Card>
          <ul className="flex flex-col divide-y divide-border">
            {groups.active && (
              <li>
                <PeriodRow period={groups.active} today={today} tag="Activa" canEdit={canEdit} onEdit={edit} />
              </li>
            )}
            {groups.upcoming.map((period) => (
              <li key={period.id}>
                <PeriodRow period={period} today={today} tag="Próxima" canEdit={canEdit} onEdit={edit} />
              </li>
            ))}
            {groups.past.length > 0 && (
              <li>
                <details>
                  <summary className="flex min-h-11 cursor-pointer items-center text-label font-normal text-muted-foreground">
                    Pasadas ({groups.past.length})
                  </summary>
                  <ul className="flex flex-col divide-y divide-border">
                    {groups.past.map((period) => (
                      <li key={period.id}>
                        <PeriodRow period={period} today={today} canEdit={canEdit} onEdit={edit} />
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            )}
          </ul>
          {profile && profilePct !== null && (
            <p className="text-label font-normal text-muted-foreground">
              Fuera de las etapas vale tu perfil ({signedPct(profilePct)}).
            </p>
          )}
        </Card>
      )}
    </>
  )
}
