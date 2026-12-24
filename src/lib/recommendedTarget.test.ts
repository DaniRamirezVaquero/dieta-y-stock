import { describe, expect, it } from 'vitest'
import {
  fatBand,
  lowCarbs,
  lowFat,
  paceOf,
  recommendTarget,
  shouldOfferRecommended,
  type RecommendationInput,
} from './recommendedTarget'

// Hombre de 30 años, 178 cm, 82 kg, actividad ligera (×1,375): con 18 % de grasa, Katch; sin ella, Mifflin.
const KATCH_BMR = 370 + 21.6 * 82 * 0.82
const BASE: RecommendationInput = {
  sex: 'male',
  goal: 'lose_fat',
  weightKg: 82,
  heightCm: 178,
  bodyFatPct: 18,
  bmrKcal: KATCH_BMR,
  tdeeKcal: KATCH_BMR * 1.375,
}
const rec = (changes: Partial<RecommendationInput> = {}) => recommendTarget({ ...BASE, ...changes })
const carbs = (r: ReturnType<typeof rec>) => (r.kcal - 4 * r.proteinG - 9 * r.fatG) / 4

describe('fatBand', () => {
  it('el límite inferior de cada banda va incluido', () => {
    expect([11.9, 12, 19.9, 20, 27.9, 28].map((pct) => fatBand('male', pct))).toEqual([1, 2, 2, 3, 3, 4])
    expect([21.9, 22, 31.9, 32, 39.9, 40].map((pct) => fatBand('female', pct))).toEqual([1, 2, 2, 3, 3, 4])
  })
})

describe('recommendTarget', () => {
  it('cifras de referencia con 18 % de grasa', () => {
    const r = rec()
    expect(Math.round(r.kcal)).toBe(2006)
    expect([Math.round(r.proteinG), Math.round(r.fatG)]).toEqual([148, 67])
    expect(Math.round(carbs(r))).toBeGreaterThanOrEqual(202)
    expect(Math.round(carbs(r))).toBeLessThanOrEqual(203)
    expect(r.limits).toEqual(['capKcal', 'fatFloor'])
    expect(r.pacePct).toBeCloseTo(0.55, 2)
    expect(r.adjustmentPct).toBeCloseTo(-19.95, 1)
    expect(r).toMatchObject({ band: 2, targetPacePct: 0.625, proteinBasis: 'lean', proteinPerBasis: 2.2, lowConfidence: false, suggestPause: false })
  })

  it('cifras de referencia sin grasa fiable: ritmo 0,5 % y confianza degradada', () => {
    const bmr = 10 * 82 + 6.25 * 178 - 5 * 30 + 5
    const r = rec({ bodyFatPct: null, bmrKcal: bmr, tdeeKcal: bmr * 1.375 })
    expect(Math.round(r.kcal)).toBe(2007)
    expect([Math.round(r.proteinG), Math.round(r.fatG)]).toEqual([164, 56])
    expect(r).toMatchObject({ band: null, targetPacePct: 0.5, lowConfidence: true, proteinBasis: 'weight', limits: [] })
  })

  it('con IMC ≥ 30 y sin grasa fiable la proteína sale del peso a IMC 25', () => {
    const r = rec({ bodyFatPct: null, weightKg: 110, heightCm: 170, bmrKcal: 2000, tdeeKcal: 2750 })
    expect(r.proteinBasis).toBe('referenceWeight')
    expect(r.proteinG).toBeCloseTo(2 * 25 * 1.7 ** 2)
  })

  it('en banda alta el tope es 750 kcal; si el 25 % del gasto es menor, manda', () => {
    const high = rec({ bodyFatPct: 30, weightKg: 130, bmrKcal: 2300, tdeeKcal: 3600 })
    expect(Math.round(3600 - high.baseKcal)).toBe(750)
    expect(high.limits).toContain('capKcal')
    const share = rec({ bodyFatPct: 30, weightKg: 100, bmrKcal: 1700, tdeeKcal: 2800 })
    expect(Math.round(2800 - share.baseKcal)).toBe(700)
    expect(share.limits).toContain('cap25')
  })

  it('nunca baja del basal, y si el recorte que cabe no llega a 150 kcal propone mantener', () => {
    const r = rec({ bmrKcal: 1900, tdeeKcal: 2000 })
    expect(r.kcal).toBeGreaterThanOrEqual(1900)
    expect(r.limits).toContain('bmr')
    expect(r.suggestPause).toBe(true)
  })

  it('con IMC por debajo de 18,5 no recorta', () => {
    const r = rec({ weightKg: 55, heightCm: 180 })
    expect(r.limits).toContain('underweight')
    expect(r.baseKcal).toBeCloseTo(BASE.tdeeKcal)
    expect(r.suggestPause).toBe(false)
  })

  it('en la banda magra, si recortar menos deja el déficit bajo el 20 %, la proteína vuelve a 2,2', () => {
    const r = rec({ bodyFatPct: 10, weightKg: 100, bmrKcal: 1500, tdeeKcal: 2000 })
    expect(r.proteinPerBasis).toBe(2.2)
    expect(rec({ bodyFatPct: 10, weightKg: 70, bmrKcal: 1800, tdeeKcal: 3000 }).proteinPerBasis).toBe(2.2)
  })

  it('si los hidratos no llegan a 130 g se recorta menos, sin pasar del gasto', () => {
    const r = rec({ bodyFatPct: 10, weightKg: 100, bmrKcal: 1400, tdeeKcal: 2000 })
    expect(r.limits).toContain('carbs')
    expect(r.kcal).toBeGreaterThan(1500)
    expect(r.kcal).toBeLessThanOrEqual(2000)
  })

  it('mantener va sin ajuste y proteína por peso total', () => {
    const r = rec({ goal: 'maintain' })
    expect(r).toMatchObject({ adjustmentPct: 0, targetPacePct: 0, proteinBasis: 'weight', suggestPause: false })
    expect(r.proteinG).toBe(164)
  })

  it('ganar: 0,25 % por semana con tope del +10 % del gasto', () => {
    expect(rec({ goal: 'gain_muscle' }).baseKcal).toBeCloseTo(BASE.tdeeKcal + 225.5)
    const capped = rec({ goal: 'gain_muscle', tdeeKcal: 1800, bmrKcal: 1300 })
    expect(capped.baseKcal).toBeCloseTo(1980)
    expect(capped.limits).toContain('surplusCap')
  })

  it('la corrección se suma después y tampoco baja del basal', () => {
    expect(rec({ kcalCorrection: 100 })).toMatchObject({ correctionKcal: 100 })
    expect(rec({ kcalCorrection: -100 }).kcal).toBeCloseTo(rec().kcal - 100)
    const floored = rec({ kcalCorrection: -500 })
    expect(floored.kcal).toBeCloseTo(KATCH_BMR)
    expect(floored.baseKcal + floored.correctionKcal).toBeCloseTo(floored.kcal)
    expect(floored.adjustmentPct).toBeCloseTo(rec().adjustmentPct)
  })
})

describe('avisos y oferta', () => {
  it('hidratos escasos: menos de 130 g o de 2 g/kg', () => {
    expect([lowCarbs(129, 50), lowCarbs(150, 82), lowCarbs(170, 82), lowCarbs(140, undefined)]).toEqual([true, true, false, false])
  })

  it('grasa por debajo del 20 % de las kcal', () => {
    expect([lowFat(40, 2000), lowFat(50, 2000)]).toEqual([true, false])
  })

  it('el ritmo es positivo al perder', () => {
    expect(paceOf(2500, 2000, 82)).toBeCloseTo(0.554, 2)
  })

  it('se ofrece con 150 kcal de diferencia y reaparece si se aleja 150 de la descartada', () => {
    expect(shouldOfferRecommended(2356, 2207, null)).toBe(false)
    expect(shouldOfferRecommended(2356, 2006, undefined)).toBe(true)
    expect(shouldOfferRecommended(2356, 2006, 2006)).toBe(false)
    expect(shouldOfferRecommended(2356, 2150, 2006)).toBe(false)
    expect(shouldOfferRecommended(2356, 2190, 2006)).toBe(true)
  })
})
