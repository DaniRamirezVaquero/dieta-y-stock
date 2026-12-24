import type { BodyGoal, Sex } from '@/lib/targets'

// #72: el objetivo «Recomendado». Lógica pura: de la persona (objetivo, peso, % de grasa fiable) y de su gasto salen las
// kcal, la proteína, la grasa y los topes o suelos que han actuado. Las cifras son consenso práctico, no umbrales validados.

export const KCAL_PER_KG_WEEK = 1100 // kcal/día que mueven ~1 kg por semana
// Ritmo (% del peso por semana) al centro de cada banda de % graso: banda 1 (magra) a 4. Límite inferior incluido.
export const BAND_LIMITS: Record<Sex, readonly [number, number, number]> = { female: [22, 32, 40], male: [12, 20, 28] }
const BAND_PACE_PCT = [0.375, 0.625, 0.875, 1] as const
export const UNKNOWN_FAT_PACE_PCT = 0.5
export const GAIN_PACE_PCT = 0.25
export const MAX_DEFICIT_SHARE = 0.25
export const MAX_SURPLUS_SHARE = 0.1
const CAP_KCAL_LEAN = 500 // bandas 1–2 y sin dato
const CAP_KCAL_HIGH = 750 // bandas 3–4
export const MIN_USEFUL_DEFICIT_KCAL = 150
export const UNDERWEIGHT_BMI = 18.5
const OBESITY_BMI = 30
const REFERENCE_BMI = 25
const PROTEIN_PER_LEAN_KG = 2.2
const PROTEIN_PER_LEAN_KG_LEAN_CUT = 2.8
const LEAN_CUT_SHARE = 0.2
const PROTEIN_PER_KG = 2
export const FAT_KCAL_SHARE = 0.25
const FAT_MIN_PER_KG = 0.6
const FAT_MIN_PER_LEAN_KG = 1
export const MIN_CARBS_G = 130
export const LOW_CARBS_G_PER_KG = 2
export const LOW_FAT_KCAL_SHARE = 0.2

export type RecommendationLimit = 'cap25' | 'capKcal' | 'surplusCap' | 'bmr' | 'carbs' | 'underweight' | 'fatFloor'
// De qué peso sale la proteína: masa magra, peso total o el peso que daría IMC 25.
export type ProteinBasis = 'lean' | 'weight' | 'referenceWeight'

export type Recommendation = {
  // Entradas del cálculo, para poder explicarlo (#111).
  sex: Sex
  goal: BodyGoal
  bodyFatPct: number | null
  // Kcal que pide el ritmo (déficit o superávit, sin topes) y el tope que puede recortarlo; 0 al mantener o sin recorte.
  wantedKcal: number
  capKcal: number
  // Grasa que saldría del 25 % de las kcal, suelo de grasa y de qué peso sale ese suelo.
  fatShareG: number
  fatFloorG: number
  fatFloorBasis: 'lean' | 'weight'
  // Kcal con la corrección 43E ya dentro; `baseKcal` sin ella.
  kcal: number
  baseKcal: number
  correctionKcal: number
  // Ajuste efectivo sobre el gasto, sin la corrección (%; negativo = déficit).
  adjustmentPct: number
  proteinG: number
  fatG: number
  proteinGPerKg: number
  fatGPerKg: number
  proteinBasis: ProteinBasis
  proteinPerBasis: number
  band: 1 | 2 | 3 | 4 | null
  targetPacePct: number
  // Ritmo estimado con las kcal finales (% del peso por semana; positivo = perder).
  pacePct: number
  limits: RecommendationLimit[]
  // Sin % de grasa fiable: ritmo prudente y confianza degradada.
  lowConfidence: boolean
  // En perder grasa, el recorte que queda no da para mucho: mejor mantener o pausar.
  suggestPause: boolean
}

export type RecommendationInput = {
  sex: Sex
  goal: BodyGoal
  weightKg: number
  heightCm: number
  bodyFatPct: number | null // solo si es fiable
  bmrKcal: number
  tdeeKcal: number
  kcalCorrection?: number
}

export function fatBand(sex: Sex, bodyFatPct: number): 1 | 2 | 3 | 4 {
  const [a, b, c] = BAND_LIMITS[sex]
  return bodyFatPct < a ? 1 : bodyFatPct < b ? 2 : bodyFatPct < c ? 3 : 4
}

export function recommendTarget(input: RecommendationInput): Recommendation {
  const { sex, goal, weightKg, heightCm, bodyFatPct, bmrKcal, tdeeKcal } = input
  const correction = input.kcalCorrection ?? 0
  const bmi = weightKg / (heightCm / 100) ** 2
  const leanKg = bodyFatPct === null ? null : weightKg * (1 - bodyFatPct / 100)
  const band = bodyFatPct === null ? null : fatBand(sex, bodyFatPct)
  const limits = new Set<RecommendationLimit>()

  const targetPacePct = goal === 'lose_fat' ? (band === null ? UNKNOWN_FAT_PACE_PCT : BAND_PACE_PCT[band - 1]) : goal === 'gain_muscle' ? GAIN_PACE_PCT : 0
  let base = tdeeKcal
  let wantedKcal = 0
  let capKcal = 0
  if (goal === 'lose_fat') {
    if (bmi < UNDERWEIGHT_BMI) limits.add('underweight')
    else {
      const wanted = (targetPacePct / 100) * weightKg * KCAL_PER_KG_WEEK
      const share = MAX_DEFICIT_SHARE * tdeeKcal
      const absolute = band !== null && band >= 3 ? CAP_KCAL_HIGH : CAP_KCAL_LEAN
      const deficit = Math.min(wanted, share, absolute)
      wantedKcal = wanted
      capKcal = Math.min(share, absolute)
      if (deficit < wanted) limits.add(absolute <= share ? 'capKcal' : 'cap25')
      base = tdeeKcal - deficit
      if (base < bmrKcal) {
        base = bmrKcal
        limits.add('bmr')
      }
    }
  } else if (goal === 'gain_muscle') {
    const wanted = (GAIN_PACE_PCT / 100) * weightKg * KCAL_PER_KG_WEEK
    const cap = MAX_SURPLUS_SHARE * tdeeKcal
    if (cap < wanted) limits.add('surplusCap')
    wantedKcal = wanted
    capKcal = cap
    base = tdeeKcal + Math.min(wanted, cap)
  }

  // Peso de referencia sin masa magra: con IMC ≥ 30, el que daría IMC 25.
  const referenceKg = bmi >= OBESITY_BMI ? REFERENCE_BMI * (heightCm / 100) ** 2 : weightKg
  const proteinAt = (kcal: number): { g: number; basis: ProteinBasis; per: number } => {
    if (goal === 'lose_fat' && leanKg !== null) {
      const big = band === 1 && (tdeeKcal - kcal) / tdeeKcal >= LEAN_CUT_SHARE
      const per = big ? PROTEIN_PER_LEAN_KG_LEAN_CUT : PROTEIN_PER_LEAN_KG
      return { g: per * leanKg, basis: 'lean', per }
    }
    const useReference = leanKg === null && referenceKg !== weightKg
    return { g: PROTEIN_PER_KG * (useReference ? referenceKg : weightKg), basis: useReference ? 'referenceWeight' : 'weight', per: PROTEIN_PER_KG }
  }
  const fatFloorG = Math.max(FAT_MIN_PER_KG * weightKg, leanKg === null ? 0 : FAT_MIN_PER_LEAN_KG * leanKg)
  const fatAt = (kcal: number) => Math.max((FAT_KCAL_SHARE * kcal) / 9, fatFloorG)

  // En perder grasa, si los hidratos quedan por debajo de 130 g se recorta menos (sin pasar del gasto).
  const raisedFor = (kcal: number, proteinG: number): number => {
    const proteinKcal = 4 * proteinG
    const carbsKcal = 4 * MIN_CARBS_G
    const needed = Math.max((proteinKcal + carbsKcal) / (1 - FAT_KCAL_SHARE), proteinKcal + 9 * fatFloorG + carbsKcal)
    return Math.max(kcal, Math.min(needed, Math.max(kcal, tdeeKcal)))
  }
  const withCarbsFloor = (kcal: number): number => {
    if (goal !== 'lose_fat') return kcal
    const first = raisedFor(kcal, proteinAt(kcal).g)
    // Al recortar menos, la proteína alta puede dejar de tocar: se rehace con la que queda.
    const second = raisedFor(kcal, proteinAt(first).g)
    const raised = proteinAt(second).g === proteinAt(first).g ? second : first
    if (raised <= kcal + 0.5) return kcal
    limits.add('carbs')
    return raised
  }
  base = withCarbsFloor(base)

  let kcal = Math.max(base + correction, bmrKcal)
  if (correction < 0) kcal = withCarbsFloor(kcal)
  const protein = proteinAt(kcal)
  const fat = fatAt(kcal)
  if (fat > (FAT_KCAL_SHARE * kcal) / 9 + 0.5) limits.add('fatFloor')

  return {
    sex,
    goal,
    bodyFatPct,
    wantedKcal,
    capKcal,
    fatShareG: (FAT_KCAL_SHARE * kcal) / 9,
    fatFloorG,
    fatFloorBasis: leanKg !== null && FAT_MIN_PER_LEAN_KG * leanKg >= FAT_MIN_PER_KG * weightKg ? 'lean' : 'weight',
    kcal,
    baseKcal: base,
    correctionKcal: kcal - base,
    adjustmentPct: (base / tdeeKcal - 1) * 100,
    proteinG: protein.g,
    fatG: fat,
    proteinGPerKg: protein.g / weightKg,
    fatGPerKg: fat / weightKg,
    proteinBasis: protein.basis,
    proteinPerBasis: protein.per,
    band,
    targetPacePct,
    pacePct: paceOf(tdeeKcal, kcal, weightKg),
    limits: [...limits],
    lowConfidence: bodyFatPct === null,
    suggestPause: goal === 'lose_fat' && !limits.has('underweight') && tdeeKcal - kcal < MIN_USEFUL_DEFICIT_KCAL,
  }
}

// % del peso por semana que mueve esa diferencia con el gasto (positivo = perder).
export function paceOf(tdeeKcal: number, kcal: number, weightKg: number): number {
  return ((tdeeKcal - kcal) / (KCAL_PER_KG_WEEK * weightKg)) * 100
}

// Aviso ámbar de hidratos (en los dos modos): menos de 2 g/kg o de 130 g.
export const lowCarbs = (carbsG: number, weightKg: number | undefined): boolean =>
  carbsG < MIN_CARBS_G || (weightKg !== undefined && carbsG < LOW_CARBS_G_PER_KG * weightKg)

// Grasa por debajo del 20 % de las kcal.
export const lowFat = (fatG: number, kcal: number): boolean => fatG * 9 < LOW_FAT_KCAL_SHARE * kcal

// Se ofrece el Recomendado cuando se aleja al menos esto del objetivo vigente y de la oferta que se descartó.
export const OFFER_MIN_DIFF_KCAL = 150

export function shouldOfferRecommended(currentKcal: number, recommendedKcal: number, declinedKcal: number | null | undefined): boolean {
  if (Math.abs(recommendedKcal - currentKcal) < OFFER_MIN_DIFF_KCAL) return false
  return declinedKcal === null || declinedKcal === undefined || Math.abs(recommendedKcal - declinedKcal) >= OFFER_MIN_DIFF_KCAL
}
