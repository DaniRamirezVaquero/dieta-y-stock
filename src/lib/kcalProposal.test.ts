import { describe, expect, it } from 'vitest'
import { addDays } from '@/lib/dates'
import {
  buildKcalProposal,
  PROPOSAL_MAX_STEP_KCAL,
  PROPOSAL_MIN_LOGGED_DAYS,
  PROPOSAL_WINDOW_DAYS,
  proposalPrecheck,
  type KcalProposalInput,
  type ProposalDay,
} from '@/lib/kcalProposal'
import type { Measurement, Profile } from '@/lib/profiles'
import { targetFor } from '@/lib/targets'

const TODAY = '2026-12-20'
const NOW = new Date(`${TODAY}T12:00:00`)
const PROFILE: Profile = {
  userId: 'u1',
  sex: 'male',
  birthDate: '1990-05-10',
  heightCm: 178,
  activityLevel: 'light',
  useHealthActivity: false,
  goal: 'lose_fat',
  goalAdjustmentPct: -10,
  proteinGPerKg: 2,
  proteinMinGPerKg: 1.6,
  fatGPerKg: 0.8,
  lunchSharePct: 55,
  shakeEnabled: false,
  shakeMeal: 'snack',
  shakeFoodId: null,
  shakeReplacesMeal: false,
}

const weighIn = (daysAgo: number, weightKg: number): Measurement => ({
  id: `m${daysAgo}`,
  userId: 'u1',
  measuredOn: addDays(TODAY, -daysAgo),
  source: 'renpho',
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
})
// 45 días pesándose cada día y perdiendo 0,08 kg a la semana (la tendencia sigue la misma pendiente).
const DAILY_SLOPE = 0.08 / 7
const WEIGHTS = Array.from({ length: 45 }, (_, daysAgo) => weighIn(daysAgo, 80 + DAILY_SLOPE * daysAgo))

const dayList = (kcal: number, complete = PROPOSAL_WINDOW_DAYS): ProposalDay[] =>
  Array.from({ length: PROPOSAL_WINDOW_DAYS }, (_, index) => {
    const date = addDays(TODAY, index - PROPOSAL_WINDOW_DAYS)
    return index < complete
      ? { date, state: 'complete' as const, eaten: { kcal } }
      : { date, state: 'incomplete' as const, eaten: null }
  })

function input(over: Partial<KcalProposalInput> & { kcal?: number; profile?: Profile | null } = {}): KcalProposalInput {
  const profile = over.profile === undefined ? PROFILE : over.profile
  const measurements = over.measurements ?? WEIGHTS
  const periods = over.periods ?? []
  return {
    profile,
    measurements,
    periods,
    status: targetFor(profile, [...measurements], NOW, [], [...periods]),
    days: over.days === undefined ? dayList(over.kcal ?? 2100) : over.days,
    recomposition: false,
    today: TODAY,
    ...over,
  }
}

const readyOf = (state: ReturnType<typeof buildKcalProposal>) => {
  if (state.kind !== 'ready') throw new Error(`esperaba una propuesta y es «${state.kind}»`)
  return state.proposal
}

describe('buildKcalProposal', () => {
  it('gasto real = lo comido + lo que dice el ritmo (−0,08 kg/sem ≈ 88 kcal al día)', () => {
    const proposal = readyOf(buildKcalProposal(input({ kcal: 2050 })))
    expect(proposal.intakeKcal).toBe(2050)
    expect(Math.abs(proposal.rateKcal - 88)).toBeLessThanOrEqual(6)
    expect(proposal.spendKcal).toBe(proposal.intakeKcal + proposal.rateKcal)
    expect(proposal.loggedDays).toBe(PROPOSAL_WINDOW_DAYS)
  })

  it('lleva el objetivo al déficit del perfil (−10 %) sobre el gasto, dentro del tope', () => {
    const base = input({ kcal: 2050 })
    const current = base.status.status === 'ready' ? base.status.target.kcal : 0
    const proposal = readyOf(buildKcalProposal(base))
    const wanted = proposal.spendKcal * 0.9
    const expected = Math.round(current + Math.max(-150, Math.min(150, wanted - current)))
    expect(proposal.currentKcal).toBe(current)
    expect(proposal.proposedKcal).toBe(Math.max(expected, base.status.status === 'ready' ? base.status.target.bmrKcal : 0))
    expect(proposal.deltaKcal).toBe(proposal.proposedKcal - current)
  })

  it('al aceptarla, targetFor da exactamente el objetivo propuesto', () => {
    const state = buildKcalProposal(input({ kcal: 2050 }))
    const proposal = readyOf(state)
    const corrected = targetFor({ ...PROFILE, kcalCorrection: proposal.correctionKcal }, WEIGHTS, NOW, [], [])
    expect(corrected.status === 'ready' && corrected.target.kcal).toBe(proposal.proposedKcal)
    // Quitar la corrección devuelve el del perfil.
    const base = targetFor({ ...PROFILE, kcalCorrection: 0 }, WEIGHTS, NOW, [], [])
    expect(base.status === 'ready' && base.target.kcal).toBe(proposal.currentKcal)
  })

  it('el tope es de ±150 kcal por propuesta, suba o baje', () => {
    const up = readyOf(buildKcalProposal(input({ kcal: 4000 })))
    expect(up.deltaKcal).toBe(PROPOSAL_MAX_STEP_KCAL)
    const down = buildKcalProposal(input({ kcal: 1700 }))
    if (down.kind === 'ready') expect(down.proposal.deltaKcal).toBeGreaterThanOrEqual(-PROPOSAL_MAX_STEP_KCAL)
  })

  it('nunca propone por debajo del metabolismo basal', () => {
    // Un ajuste enorme y poca comida: lo deseado queda muy por debajo del basal.
    const profile = { ...PROFILE, goalAdjustmentPct: -40 }
    const base = input({ profile, kcal: 1000 })
    const bmr = base.status.status === 'ready' ? base.status.target.bmrKcal : 0
    const state = buildKcalProposal(base)
    if (state.kind === 'ready') expect(state.proposal.proposedKcal).toBeGreaterThanOrEqual(bmr)
    else expect(state.kind).toBe('fits')
  })

  it('con menos del 80 % de los días con todas las comidas pide registrar más', () => {
    const needed = PROPOSAL_MIN_LOGGED_DAYS
    expect(needed).toBe(17)
    expect(buildKcalProposal(input({ days: dayList(2100, needed - 1) }))).toEqual({ kind: 'moreDays', logged: needed - 1, needed, window: 21 })
    expect(buildKcalProposal(input({ days: dayList(2100, needed) })).kind).not.toBe('moreDays')
  })

  it('solo cuentan los 21 días anteriores a hoy', () => {
    const days = [...dayList(2100, 16), { date: TODAY, state: 'complete' as const, eaten: { kcal: 2100 } }, { date: addDays(TODAY, -22), state: 'complete' as const, eaten: { kcal: 2100 } }]
    expect(buildKcalProposal(input({ days })).kind).toBe('moreDays')
  })

  it('sin 21 días de tendencia o con pocos pesajes pide pesarse más', () => {
    const few = WEIGHTS.filter((item) => item.id !== '' && Number(item.id.slice(1)) % 4 === 0)
    expect(buildKcalProposal(input({ measurements: few })).kind).toBe('moreWeighIns')
    const recent = WEIGHTS.filter((item) => Number(item.id.slice(1)) < 15)
    expect(buildKcalProposal(input({ measurements: recent })).kind).toBe('moreWeighIns')
  })

  it('cada 14 días como mucho: tras una decisión se aparca hasta la siguiente ventana', () => {
    const decided = { ...PROFILE, kcalProposalOn: addDays(TODAY, -5) }
    expect(buildKcalProposal(input({ profile: decided }))).toEqual({ kind: 'parked', nextOn: addDays(TODAY, 9) })
    expect(buildKcalProposal(input({ profile: { ...PROFILE, kcalProposalOn: addDays(TODAY, -14) } })).kind).not.toBe('parked')
  })

  it('los 7 primeros días tras aceptar una corrección o cambiar de etapa no proponen nada', () => {
    const accepted = { ...PROFILE, kcalCorrection: -100, kcalCorrectionOn: addDays(TODAY, -3) }
    expect(buildKcalProposal(input({ profile: accepted })).kind).toBe('settling')
    const stage = { id: 'p1', userId: 'u1', name: 'Etapa', startsOn: addDays(TODAY, -4), endsOn: null, goalAdjustmentPct: -15, proteinGPerKg: null, fatGPerKg: null }
    expect(buildKcalProposal(input({ periods: [stage] })).kind).toBe('settling')
  })

  it('sin perfil o sin medidas no hay objetivo que corregir', () => {
    expect(buildKcalProposal(input({ profile: null })).kind).toBe('noGoal')
    expect(buildKcalProposal(input({ measurements: [] })).kind).toBe('noGoal')
  })

  it('si el objetivo ya encaja con el gasto real, no propone', () => {
    const base = input()
    const proposal = readyOf(buildKcalProposal(base))
    // Se come justo lo que haría que el objetivo actual encajara.
    const intake = Math.round((proposal.currentKcal / 0.9) - proposal.rateKcal)
    expect(buildKcalProposal(input({ kcal: intake })).kind).toBe('fits')
  })

  it('con señal de recomposición no propone bajar kcal, pero sí subir', () => {
    const lower = input({ kcal: 1800, recomposition: true })
    const down = buildKcalProposal(lower)
    expect(['recomposition', 'fits']).toContain(down.kind)
    expect(buildKcalProposal(input({ kcal: 4000, recomposition: true })).kind).toBe('ready')
  })

  it('con la corrección ya aplicada, la nueva se calcula sobre el objetivo sin ella', () => {
    const profile = { ...PROFILE, kcalCorrection: -80, kcalCorrectionOn: addDays(TODAY, -30), kcalProposalOn: addDays(TODAY, -30) }
    const proposal = readyOf(buildKcalProposal(input({ profile, kcal: 4000 })))
    const withoutCorrection = targetFor({ ...PROFILE }, WEIGHTS, NOW, [], [])
    const base = withoutCorrection.status === 'ready' ? withoutCorrection.target.kcal : 0
    expect(proposal.correctionKcal).toBe(proposal.proposedKcal - base)
  })
})

describe('proposalPrecheck', () => {
  it('sin cargar las comidas ya descarta lo que no las necesita', () => {
    const { days: _days, recomposition: _recomposition, ...rest } = input({ profile: { ...PROFILE, kcalProposalOn: TODAY } })
    expect(proposalPrecheck(rest)?.kind).toBe('parked')
    const ok = input()
    expect(proposalPrecheck({ profile: ok.profile, measurements: ok.measurements, periods: ok.periods, status: ok.status, today: TODAY })).toBeNull()
  })
})
