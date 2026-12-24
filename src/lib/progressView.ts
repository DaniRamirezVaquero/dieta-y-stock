import { recompositionSignal } from '@/lib/measureStats'
import type { Measurement, Profile } from '@/lib/profiles'
import type { DailyActivity } from '@/lib/activity'
import { targetFor } from '@/lib/targets'
import type { TargetPeriod } from '@/lib/targetPeriods'
import {
  dailyWeights,
  expectedRate,
  lastObjectiveChange,
  progressVerdict,
  trendSeries,
  weeklyRate,
  type TrendPoint,
  type Verdict,
  type WeeklyRate,
} from '@/lib/weightTrend'

// El más reciente de dos días opcionales.
const latestDay = (a: string | null, b: string | null): string | null => (a === null ? b : b === null ? a : a > b ? a : b)

// `expectedKgPerWeek`: lo que espera el objetivo; null sin objetivo o sin peso.
export type ProgressView = { series: TrendPoint[]; rate: WeeklyRate; verdict: Verdict; expectedKgPerWeek: number | null }

// Todo lo que enseña la pestaña «Peso» arriba: la tendencia, el ritmo y el veredicto frente a lo que espera el objetivo.
// `measurements` son las de una sola persona; el objetivo es el de `today` (con su etapa) y el mismo peso de tendencia.
export function buildProgressView(
  profile: Profile | null,
  measurements: Measurement[],
  activity: DailyActivity[] | null,
  periods: readonly TargetPeriod[],
  today: string,
  now: Date,
): ProgressView {
  const series = trendSeries(dailyWeights(measurements))
  const rate = weeklyRate(series, today)
  const status = targetFor(profile, measurements, now, activity, [...periods])
  const baseAdjustmentPct = status.status === 'ready' ? (status.period?.goalAdjustmentPct ?? profile?.goalAdjustmentPct ?? 0) : 0
  // Fase 43 E: una corrección de kcal aceptada mueve el déficit real (y lo que espera el objetivo); sin ella, el ajuste del perfil.
  const correction = profile?.kcalCorrection ?? 0
  const adjustmentPct =
    status.status === 'ready' && correction !== 0 ? baseAdjustmentPct + (correction / status.target.tdeeKcal) * 100 : baseAdjustmentPct
  const expected =
    status.status === 'ready' && rate.trendKg !== null ? expectedRate(status.target.tdeeKcal, adjustmentPct, rate.trendKg) : null
  const verdict = progressVerdict({
    rate,
    expected,
    adjustmentPct,
    changeOn: latestDay(profile ? lastObjectiveChange(periods, profile.userId, today) : null, correction !== 0 ? (profile?.kcalCorrectionOn ?? null) : null),
    today,
    recomposition: recompositionSignal(measurements),
  })
  return { series, rate, verdict, expectedKgPerWeek: expected?.kgPerWeek ?? null }
}
