import { Stethoscope } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { formatDay, formatDayRecent, todayISO } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import type { Measurement } from '@/lib/profiles'
import { cn } from '@/lib/utils'
import { SOURCE_LABEL } from '@/pages/profile/sources'

type MeasurementListProps = {
  measurements: Measurement[]
  canEdit: boolean
  onEdit: (measurement: Measurement) => void
  // Dentro de otra tarjeta (el plegable de «Progreso»): sin tarjeta propia.
  plain?: boolean
}

const MINUS = '−'

// La diferencia de peso frente a la medida anterior, a una cifra: «−0,8 kg».
export function weightChangeText(current: Measurement, previous: Measurement | undefined): string | null {
  if (!previous) return null
  const change = Math.round((current.weightKg - previous.weightKg) * 10) / 10
  if (change === 0) return 'Sin cambio'
  return `${change < 0 ? MINUS : '+'}${formatDecimal(Math.abs(change))} kg`
}

const noteId = (measurement: Measurement) => `nota-${measurement.id}`

type RowProps = { measurement: Measurement; previous: Measurement | undefined; latest: boolean }

// Fecha y aparato a la izquierda (con el cambio debajo); peso y % de grasa alineados en columna a la derecha.
function Row({ measurement, previous, latest }: RowProps) {
  const change = weightChangeText(measurement, previous)
  return (
    <>
      <span className="flex min-w-0 flex-col items-start gap-1">
        <span className="text-label font-normal text-muted-foreground">
          {formatDayRecent(measurement.measuredOn, todayISO())} · {SOURCE_LABEL[measurement.source]}
        </span>
        {(change || measurement.visit) && (
          <span className="flex flex-wrap items-center gap-1">
            {change && (
              <span
                className={cn(
                  'rounded-full px-2.5 py-0.5 text-label tabular-nums',
                  latest ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground',
                )}
              >
                {change}
              </span>
            )}
            {measurement.visit && (
              <Badge>
                <Stethoscope strokeWidth={1.9} aria-hidden />
                Visita
              </Badge>
            )}
          </span>
        )}
      </span>
      <span className="text-quantity w-[5.5rem] text-right whitespace-nowrap tabular-nums">
        {formatDecimal(measurement.weightKg, 2)}
        <small className="text-label font-normal text-muted-foreground"> kg</small>
      </span>
      <span className="w-[4.25rem] text-right text-body font-[650] whitespace-nowrap tabular-nums">
        {measurement.bodyFatPct !== null ? `${formatDecimal(measurement.bodyFatPct)} %` : '—'}
      </span>
      {measurement.notes && (
        <span id={noteId(measurement)} className="col-span-3 text-label font-normal text-muted-foreground [overflow-wrap:anywhere]">
          {measurement.notes}
        </span>
      )}
    </>
  )
}

const ROW = 'grid min-h-[52px] w-full grid-cols-[1fr_auto_auto] items-center gap-x-2 py-2 text-left'

export function MeasurementList({ measurements, canEdit, onEdit, plain = false }: MeasurementListProps) {
  const Wrapper = plain ? 'div' : Card
  if (measurements.length === 0) {
    return (
      <Wrapper>
        <p className="text-body text-muted-foreground">Aún no hay medidas. Apunta la de tu última sesión.</p>
      </Wrapper>
    )
  }
  return (
    <Wrapper>
      <ul className="flex flex-col divide-y divide-border">
        {measurements.map((measurement, index) => (
          <li key={measurement.id}>
            {canEdit ? (
              <button
                type="button"
                onClick={() => onEdit(measurement)}
                aria-label={`Editar la medida del ${formatDay(measurement.measuredOn)}`}
                aria-describedby={measurement.notes ? noteId(measurement) : undefined}
                className={cn(ROW, 'rounded-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring')}
              >
                <Row measurement={measurement} previous={measurements[index + 1]} latest={index === 0} />
              </button>
            ) : (
              <div className={ROW}>
                <Row measurement={measurement} previous={measurements[index + 1]} latest={index === 0} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </Wrapper>
  )
}
