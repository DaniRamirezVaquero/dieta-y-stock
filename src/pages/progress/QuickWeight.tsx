import { useId, useState, type FormEvent } from 'react'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDecimal, parseDecimal } from '@/lib/decimal'
import { useJumpConfirm } from '@/lib/useJumpConfirm'
import { saveMeasurement, validateMeasurement, type Measurement, type MeasurementDraft } from '@/lib/profiles'
import { SOURCE_LABEL } from '@/pages/profile/sources'

type QuickWeightProps = {
  householdId: string
  userId: string
  today: string
  // La medida de hoy si ya hay una (si es de Health Connect, el peso a mano la sustituye).
  existing: Measurement | undefined
  history: readonly Measurement[]
  onSaved: (measurement: Measurement) => void
  onCancel: () => void
}

// «Apuntar peso de hoy»: solo el peso, para cuando la báscula no sincroniza. Si hoy ya hay una medida propia, cambia su peso
// (y lo dice antes de guardar, para que no sea una reescritura a ciegas).
// Qué pasa con lo que ya hay hoy al guardar.
function replaceNotice(existing: Measurement): string {
  const weight = `${formatDecimal(existing.weightKg, 2)} kg`
  if (existing.source === 'health_connect') {
    const fat = existing.bodyFatPct === null ? '' : ' y se quita su % de grasa'
    return `Hoy ya llegó un peso de Health Connect (${weight}). El que guardes lo sustituye${fat}.`
  }
  if (existing.source === 'manual') return `Hoy ya apuntaste ${weight}. Guardar lo corrige.`
  const fat = existing.bodyFatPct === null ? '' : ' Los kg de grasa se recalculan con el peso nuevo.'
  return `Hoy ya hay una medida de ${SOURCE_LABEL[existing.source]} (${weight}). Guardar cambia solo su peso.${fat}`
}

export function QuickWeight({ householdId, userId, today, existing, history, onSaved, onCancel }: QuickWeightProps) {
  const errorId = useId()
  const confirmJump = useJumpConfirm()
  const editable = existing && existing.source !== 'health_connect' ? existing : undefined
  const [weight, setWeight] = useState(editable ? formatDecimal(editable.weightKg, 2) : '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const weightKg = parseDecimal(weight) ?? Number.NaN
    const draft: MeasurementDraft = editable
      ? { ...editable, weightKg }
      : {
          measuredOn: today,
          source: 'manual',
          weightKg,
          bodyFatPct: null,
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
    const jump = validateMeasurement(draft, today).error ? null : confirmJump(draft, history, existing)
    if (jump) {
      setError(jump)
      return
    }
    setSaving(true)
    const { data, error: failure } = await saveMeasurement(householdId, userId, draft, today, editable?.id)
    setSaving(false)
    if (failure) {
      setError(failure.message)
      return
    }
    onSaved(data)
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} onChange={() => setError(null)} className="flex flex-col gap-3">
        <Field
          label="Peso de hoy (kg)"
          type="text"
          inputMode="decimal"
          required
          autoFocus
          errorId={error ? errorId : undefined}
          hint={existing ? replaceNotice(existing) : undefined}
          value={weight}
          onChange={(event) => setWeight(event.target.value)}
        />
        {error && (
          <p id={errorId} role="alert" className="text-body text-destructive">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" disabled={saving} className="min-h-11 flex-1">
            {saving ? 'Guardando…' : 'Guardar'}
          </Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>
            Cancelar
          </Button>
        </div>
      </form>
    </Card>
  )
}
