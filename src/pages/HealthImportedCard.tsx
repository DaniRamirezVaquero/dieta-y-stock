import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { ACTIVITY_MAX_KCAL, ACTIVITY_MIN_KCAL } from '@/lib/activity'
import { formatDayRecent } from '@/lib/dates'
import type { ImportedSummary } from '@/lib/healthImported'
import { formatNumber } from '@/lib/nutrition'

export const IMPORTED_EMPTY_TEXT = 'Aún no hay datos de Health Connect. Sincroniza para traerlos.'
export const IMPORTED_SHORT_TEXT =
  'Faltan días con kcal totales: con menos de 5, el objetivo usa tu nivel de actividad del perfil.'

export const discardedText = (reason: 'low' | 'high'): string =>
  reason === 'high'
    ? `por encima de ${formatNumber(ACTIVITY_MAX_KCAL, 0)} kcal: fuentes duplicadas`
    : `por debajo de ${ACTIVITY_MIN_KCAL} kcal: reloj sin llevar o sin sincronizar`

type Props = { summary: ImportedSummary; today: string }

// `stacked`: valor largo, va debajo de la etiqueta para no partirse en 390 px.
function Row({ label, value, stacked = false }: { label: string; value: string; stacked?: boolean }) {
  return (
    <div className={stacked ? 'flex flex-col gap-0.5' : 'flex items-baseline justify-between gap-3'}>
      <dt className="text-body text-muted-foreground">{label}</dt>
      <dd className={`text-body font-[650] tabular-nums ${stacked ? '' : 'text-right'}`}>{value}</dd>
    </div>
  )
}

// Solo pinta lo que ya calculó `importedSummary`.
export function HealthImportedCard({ summary, today }: Props) {
  const { lastMeasurement, lastActivityDay } = summary
  const average =
    summary.averageActiveKcal === null ? 'Sin datos' : `${formatNumber(summary.averageActiveKcal, 0)} kcal`
  const total = summary.averageTotalKcal === null ? 'Sin datos' : `${formatNumber(summary.averageTotalKcal, 0)} kcal`
  const measurement = lastMeasurement
    ? [
        `${formatNumber(lastMeasurement.weightKg)} kg`,
        ...(lastMeasurement.bodyFatPct === null ? [] : [`${formatNumber(lastMeasurement.bodyFatPct)} % de grasa`]),
        formatDayRecent(lastMeasurement.measuredOn, today),
      ].join(' · ')
    : 'Ninguna'

  return (
    <Card aria-label="Lo importado">
      <CardTitle>Lo importado</CardTitle>
      {summary.state === 'empty' ? (
        <CardDescription>{IMPORTED_EMPTY_TEXT}</CardDescription>
      ) : (
        <>
          <dl className="flex flex-col gap-2">
            <Row label={`Media de kcal totales (${summary.windowDays} días)`} value={total} />
            <Row label="Media de kcal activas (solo diagnóstico)" value={average} />
            <Row label="Días con datos" value={`${summary.daysWithData} de ${summary.windowDays}`} />
            <Row
              label="Último día recibido"
              value={lastActivityDay ? formatDayRecent(lastActivityDay, today) : 'Ninguno'}
            />
            <Row label="Última medida" value={measurement} stacked />
          </dl>
          {summary.discardedDays.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-body text-muted-foreground">
                Días descartados por atípicos ({summary.discardedDays.length}): no cuentan para el objetivo.
              </p>
              <ul className="flex flex-col gap-1 text-body">
                {summary.discardedDays.map((d) => (
                  <li key={d.day ?? d.kcal}>
                    <span className="font-[650] tabular-nums">{d.day ? formatDayRecent(d.day, today) : 'Día sin fecha'}</span>
                    {`: ${formatNumber(d.kcal, 0)} kcal de actividad, ${discardedText(d.reason)}`}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {summary.state === 'insufficient' && (
            <p className="rounded-card bg-warning-soft px-3 py-2.5 text-[13.5px] text-warning-foreground">
              {IMPORTED_SHORT_TEXT}
            </p>
          )}
        </>
      )}
    </Card>
  )
}
