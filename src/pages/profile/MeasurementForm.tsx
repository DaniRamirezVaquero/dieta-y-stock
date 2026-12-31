import { useId, useState, type FormEvent } from 'react'
import { Field } from '@/components/Field'
import { Segmented } from '@/components/Segmented'
import { StickySaveBar } from '@/components/StickySaveBar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDecimal, parseDecimal } from '@/lib/decimal'
import { useJumpConfirm } from '@/lib/useJumpConfirm'
import { NOTES_MAX, validateMeasurement, type Measurement, type MeasurementDraft, type MeasurementSource } from '@/lib/profiles'
import { GIRTH_FIELDS, type GirthKey } from '@/lib/girths'
import { SOURCE_LABEL } from '@/pages/profile/sources'
import { VisitCheckbox } from '@/pages/profile/VisitCheckbox'

// `health_connect` no se elige a mano: la siguiente sincronización deshace lo que se corrija con ese origen.
const SOURCE_OPTIONS = (Object.keys(SOURCE_LABEL) as MeasurementSource[])
  .filter((value) => value !== 'health_connect')
  .map((value) => ({
  value,
    label: SOURCE_LABEL[value],
  }))

type OptionalKey = 'muscleMassKg' | 'boneMassKg' | 'waterPct' | 'visceralFat' | 'deviceBmrKcal'

const OPTIONAL_FIELDS: ReadonlyArray<{ key: OptionalKey; label: string }> = [
  { key: 'muscleMassKg', label: 'Masa muscular (kg)' },
  { key: 'boneMassKg', label: 'Masa ósea (kg)' },
  { key: 'waterPct', label: 'Agua (%)' },
  { key: 'visceralFat', label: 'Grasa visceral' },
  { key: 'deviceBmrKcal', label: 'Kcal del aparato' },
]

// Vacío → null; texto no numérico → NaN para que la validación lo rechace.
const optionalNumber = (text: string): number | null =>
  text.trim() === '' ? null : (parseDecimal(text) ?? Number.NaN)
const toText = (value: number | null): string => (value === null ? '' : formatDecimal(value, 2))

type MeasurementFormProps = {
  initial: Measurement | null
  defaultSource: MeasurementSource
  today: string
  // Las medidas ya guardadas, para avisar de un salto grande respecto a la anterior.
  history?: readonly Measurement[]
  // Devuelven el mensaje de error o null si ha ido bien.
  onSubmit: (draft: MeasurementDraft) => Promise<string | null>
  onDelete?: () => Promise<string | null>
  onCancel: () => void
}

export function MeasurementForm({ initial, defaultSource, today, history = [], onSubmit, onDelete, onCancel }: MeasurementFormProps) {
  const errorId = useId()
  const confirmJump = useJumpConfirm()
  const [measuredOn, setMeasuredOn] = useState(initial?.measuredOn ?? today)
  const [source, setSource] = useState<MeasurementSource>(
    initial?.source === 'health_connect' || (!initial && defaultSource === 'health_connect')
      ? 'manual'
      : (initial?.source ?? defaultSource),
  )
  const [weight, setWeight] = useState(initial ? formatDecimal(initial.weightKg, 2) : '')
  const [bodyFat, setBodyFat] = useState(toText(initial?.bodyFatPct ?? null))
  const [optional, setOptional] = useState<Record<OptionalKey, string>>({
    muscleMassKg: toText(initial?.muscleMassKg ?? null),
    boneMassKg: toText(initial?.boneMassKg ?? null),
    waterPct: toText(initial?.waterPct ?? null),
    visceralFat: toText(initial?.visceralFat ?? null),
    deviceBmrKcal: toText(initial?.deviceBmrKcal ?? null),
  })
  const [girths, setGirths] = useState<Record<GirthKey, string>>(() =>
    Object.fromEntries(GIRTH_FIELDS.map(({ key }) => [key, toText(initial?.[key] ?? null)])) as Record<GirthKey, string>,
  )
  const [visit, setVisit] = useState(initial?.visit ?? false)
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const bmr = optionalNumber(optional.deviceBmrKcal)
    const draft: MeasurementDraft = {
      measuredOn,
      source,
      weightKg: parseDecimal(weight) ?? Number.NaN,
      bodyFatPct: optionalNumber(bodyFat),
      muscleMassKg: optionalNumber(optional.muscleMassKg),
      boneMassKg: optionalNumber(optional.boneMassKg),
      waterPct: optionalNumber(optional.waterPct),
      visceralFat: optionalNumber(optional.visceralFat),
      deviceBmrKcal: bmr === null ? null : Math.round(bmr),
      waistCm: optionalNumber(girths.waistCm),
      hipCm: optionalNumber(girths.hipCm),
      chestCm: optionalNumber(girths.chestCm),
      bicepsRightCm: optionalNumber(girths.bicepsRightCm),
      bicepsLeftCm: optionalNumber(girths.bicepsLeftCm),
      quadRightCm: optionalNumber(girths.quadRightCm),
      quadLeftCm: optionalNumber(girths.quadLeftCm),
      gluteCm: optionalNumber(girths.gluteCm),
      notes: notes.trim() === '' ? null : notes.trim(),
      visit,
    }
    // Primero lo imposible (lo dice `onSubmit`); el aviso de salto solo sobre una medida que se podría guardar.
    const jump = validateMeasurement(draft, today).error ? null : confirmJump(draft, history, initial)
    if (jump) {
      setError(jump)
      return
    }
    setSaving(true)
    const message = await onSubmit(draft)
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
      {/* El error era de lo que había escrito antes: al cambiar un campo se quita (no convive con el aviso de fecha futura). */}
      <form onSubmit={handleSubmit} onChange={() => setError(null)} className="flex flex-col gap-3">
        <Field
          label="Fecha"
          type="date"
          required
          max={today}
          value={measuredOn}
          onChange={(event) => setMeasuredOn(event.target.value)}
        />
        <VisitCheckbox checked={visit} onChange={setVisit} />
        <Segmented label="Origen" options={SOURCE_OPTIONS} value={source} onChange={setSource} />
        <div className="grid grid-cols-2 gap-2">
          <Field
            label="Peso (kg)"
            type="text"
            inputMode="decimal"
            required
            className="tabular-nums"
            value={weight}
            onChange={(event) => setWeight(event.target.value)}
          />
          <Field
            label="Grasa (%)"
            type="text"
            inputMode="decimal"
            className="tabular-nums"
            value={bodyFat}
            onChange={(event) => setBodyFat(event.target.value)}
          />
        </div>
        <details className="flex flex-col gap-3" open={GIRTH_FIELDS.some(({ key }) => girths[key] !== '')}>
          <summary className="flex min-h-11 cursor-pointer items-center text-body font-[650]">Perímetros</summary>
          <p className="text-label font-normal text-muted-foreground">Rellena solo lo que midas ese día. Lo vacío no se guarda.</p>
          <div className="grid grid-cols-2 gap-2 pt-1">
            {GIRTH_FIELDS.map(({ key, label }) => (
              <Field
                key={key}
                label={`${label} (cm)`}
                type="text"
                inputMode="decimal"
                className="tabular-nums"
                value={girths[key]}
                onChange={(event) => setGirths((current) => ({ ...current, [key]: event.target.value }))}
              />
            ))}
          </div>
        </details>
        <details className="flex flex-col gap-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-body font-[650]">Más datos</summary>
          <div className="grid grid-cols-2 gap-2 pt-1">
            {OPTIONAL_FIELDS.map(({ key, label }) => (
              <Field
                key={key}
                label={label}
                type="text"
                inputMode="decimal"
                className="tabular-nums"
                value={optional[key]}
                onChange={(event) => setOptional((current) => ({ ...current, [key]: event.target.value }))}
              />
            ))}
          </div>
          <Field label="Notas" maxLength={NOTES_MAX} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </details>
        <StickySaveBar>
          {error && (
            <p id={errorId} role="alert" className="px-1 text-body text-destructive">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={saving} className="flex-1">
              {saving ? 'Guardando…' : 'Guardar medida'}
            </Button>
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancelar
            </Button>
          </div>
        </StickySaveBar>
        {onDelete && (
          <Button type="button" variant="destructive" disabled={saving} onClick={() => void handleDelete()}>
            {confirmDelete ? 'Pulsa otra vez para borrar' : 'Borrar'}
          </Button>
        )}
      </form>
    </Card>
  )
}
