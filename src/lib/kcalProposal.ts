import { addDays, daysBetween } from '@/lib/dates'
import type { Measurement, Profile } from '@/lib/profiles'
import { KCAL_CORRECTION_MAX } from '@/lib/profiles'
import type { TargetStatus } from '@/lib/targets'
import { dailyWeights, KCAL_PER_KG, lastObjectiveChange, SETTLING_DAYS, trendSeries, weeklyRate } from '@/lib/weightTrend'
import type { TargetPeriod } from '@/lib/targetPeriods'

// Fase 43 E: propuesta de ajuste de kcal. Lógica pura; nada cambia solo: la persona la acepta (queda en su perfil como
// corrección de kcal, con fecha) o la deja para la siguiente ventana.

// Como mucho una propuesta cada 14 días (desde la última decisión, sea aceptar o «Ahora no»).
export const PROPOSAL_INTERVAL_DAYS = 14
// Tendencia y comidas de los últimos 21 días (sin hoy), con al menos 9 pesajes (el mismo criterio que los 6 de 14 días).
export const PROPOSAL_WINDOW_DAYS = 21
export const PROPOSAL_MIN_WEIGHINS = 9
// Al menos el 80 % de esos días con todas las comidas apuntadas.
export const PROPOSAL_MIN_LOGGED_RATIO = 0.8
export const PROPOSAL_MIN_LOGGED_DAYS = Math.ceil(PROPOSAL_WINDOW_DAYS * PROPOSAL_MIN_LOGGED_RATIO)
// Tope por propuesta y cambio mínimo que merece la pena proponer.
export const PROPOSAL_MAX_STEP_KCAL = 150
export const PROPOSAL_MIN_STEP_KCAL = 50

// Lo que hace falta de un día de «Comida»: solo cuenta si está completo (todas las comidas apuntadas).
export type ProposalDay = { date: string; state: 'complete' | 'incomplete' | 'empty'; eaten: { kcal: number } | null }

export type KcalProposalInput = {
  profile: Profile | null
  measurements: readonly Measurement[]
  periods: readonly TargetPeriod[]
  status: TargetStatus
  // Los días de los últimos 21 (sin hoy); null si aún no se han cargado.
  days: readonly ProposalDay[] | null
  // Verdadero si la cintura o el % graso bajan con el peso quieto (la señal de recomposición): no se propone bajar kcal.
  recomposition: boolean
  today: string
}

export type KcalProposal = {
  // Las kcal de las comidas, lo que aporta el ritmo de la tendencia y el gasto real que suman.
  intakeKcal: number
  rateKcal: number
  spendKcal: number
  currentKcal: number
  proposedKcal: number
  deltaKcal: number
  // Valor que queda en el perfil si se acepta (el objetivo propuesto menos el que daría el perfil sin corrección).
  correctionKcal: number
  loggedDays: number
}

export type KcalProposalState =
  | { kind: 'noGoal' }
  // Hay una decisión reciente: la siguiente propuesta, como pronto en `nextOn`.
  | { kind: 'parked'; nextOn: string }
  | { kind: 'settling' }
  | { kind: 'moreWeighIns'; weighIns: number; needed: number }
  | { kind: 'moreDays'; logged: number; needed: number; window: number }
  | { kind: 'recomposition' }
  | { kind: 'fits' }
  | { kind: 'ready'; proposal: KcalProposal }

const windowStart = (today: string): string => addDays(today, -PROPOSAL_WINDOW_DAYS)

// Lo que se puede saber sin cargar las comidas: si no hay objetivo, hay una decisión reciente, se acaba de cambiar el objetivo
// o faltan pesajes. null = hace falta mirar las comidas.
export function proposalPrecheck(input: Omit<KcalProposalInput, 'days' | 'recomposition'>): KcalProposalState | null {
  const { profile, measurements, periods, status, today } = input
  if (!profile || status.status !== 'ready') return { kind: 'noGoal' }
  if (profile.kcalProposalOn) {
    const nextOn = addDays(profile.kcalProposalOn, PROPOSAL_INTERVAL_DAYS)
    if (today < nextOn) return { kind: 'parked', nextOn }
  }
  const changeOn = [lastObjectiveChange(periods, profile.userId, today), profile.kcalCorrection ? (profile.kcalCorrectionOn ?? null) : null]
    .filter((day): day is string => day !== null)
    .reduce<string | null>((best, day) => (best === null || day > best ? day : best), null)
  if (changeOn !== null && daysBetween(changeOn, today) < SETTLING_DAYS) return { kind: 'settling' }
  const rate = trendRate(measurements, today)
  if (rate.status !== 'ok') return { kind: 'moreWeighIns', weighIns: rate.weighIns, needed: PROPOSAL_MIN_WEIGHINS }
  return null
}

// El ritmo de la tendencia en los 21 días que acaban ayer.
function trendRate(measurements: readonly Measurement[], today: string) {
  const asOf = addDays(today, -1)
  const upTo = measurements.filter((item) => item.measuredOn <= asOf)
  return weeklyRate(trendSeries(dailyWeights(upTo)), asOf, PROPOSAL_WINDOW_DAYS, PROPOSAL_MIN_WEIGHINS)
}

export function buildKcalProposal(input: KcalProposalInput): KcalProposalState {
  const early = proposalPrecheck(input)
  if (early) return early
  const { profile, measurements, status, days, today } = input
  if (!profile || status.status !== 'ready' || !days) return { kind: 'noGoal' }

  const from = windowStart(today)
  const complete = days.filter((day) => day.date >= from && day.date < today && day.state === 'complete' && day.eaten !== null)
  if (complete.length < PROPOSAL_MIN_LOGGED_DAYS) {
    return { kind: 'moreDays', logged: complete.length, needed: PROPOSAL_MIN_LOGGED_DAYS, window: PROPOSAL_WINDOW_DAYS }
  }
  const rate = trendRate(measurements, today)
  if (rate.status !== 'ok') return { kind: 'moreWeighIns', weighIns: rate.weighIns, needed: PROPOSAL_MIN_WEIGHINS }

  const { target } = status
  const adjustmentPct = status.period?.goalAdjustmentPct ?? profile.goalAdjustmentPct
  const intakeKcal = Math.round(complete.reduce((sum, day) => sum + (day.eaten as { kcal: number }).kcal, 0) / complete.length)
  // Si el peso baja, el cuerpo gasta más de lo que se come (déficit); si sube, menos.
  const rateKcal = Math.round((-rate.kgPerWeek * KCAL_PER_KG) / 7)
  const spendKcal = intakeKcal + rateKcal

  const withoutCorrection = target.tdeeKcal * (1 + adjustmentPct / 100)
  const baseKcal = Math.round(withoutCorrection)
  const currentKcal = target.kcal
  // Llevar el objetivo al déficit (o superávit) del perfil sobre el gasto real, con tope por propuesta y sin bajar del basal.
  const wanted = spendKcal * (1 + adjustmentPct / 100)
  const step = Math.max(-PROPOSAL_MAX_STEP_KCAL, Math.min(PROPOSAL_MAX_STEP_KCAL, wanted - currentKcal))
  let proposedKcal = Math.max(Math.round(currentKcal + step), target.bmrKcal)
  // La corrección acumulada tiene el mismo tope que la columna.
  proposedKcal = Math.max(baseKcal - KCAL_CORRECTION_MAX, Math.min(baseKcal + KCAL_CORRECTION_MAX, proposedKcal))
  const deltaKcal = proposedKcal - currentKcal
  if (Math.abs(deltaKcal) < PROPOSAL_MIN_STEP_KCAL) return { kind: 'fits' }
  if (input.recomposition && deltaKcal < 0) return { kind: 'recomposition' }
  return {
    kind: 'ready',
    proposal: { intakeKcal, rateKcal, spendKcal, currentKcal, proposedKcal, deltaKcal, correctionKcal: proposedKcal - baseKcal, loggedDays: complete.length },
  }
}
