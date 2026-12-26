import { describe, expect, it } from 'vitest'
import { emptyReaderReport, readerReport } from '@/test/readerFixtures'
import {
  bodyChange,
  bodyHeadline,
  bodySeries,
  changeOf,
  columnSeries,
  daysSummary,
  detailLimitText,
  dietHeadline,
  dietView,
  evolution,
  evolutionHeadline,
  kcalGap,
  lowProtein,
  mealsHeadline,
  metricChange,
  BODY_METRICS,
  missingText,
  offPlanCountText,
  offPlanItems,
  paceText,
  periodText,
  personFacts,
  photoChanges,
  photoDays,
  photoHeadline,
  planHeadline,
  noVisitText,
  scopeOptions,
  selectedScope,
  spanChange,
  weekendHeadline,
} from './readerView'

const report = readerReport()
const summary = daysSummary(report)

describe('cuerpo', () => {
  it('compara la visita con la última medida y reparte el peso', () => {
    const change = bodyChange(report)
    expect(change).toMatchObject({ fromDay: '2026-12-10', toDay: '2026-12-24', source: 'measurements' })
    expect(changeOf(change!.changes, 'fatPct')).toMatchObject({ text: '≈ −0,7', withinNoise: true })
    expect(changeOf(change!.changes, 'weight')?.text).toBe('−0,8')
    expect(bodyHeadline(change)).toBe('Ha bajado 0,8 kg, 0,7 de ellos de grasa.')
  })
  it('sin otra medida completa usa la tendencia del peso y no inventa la grasa', () => {
    const early = readerReport({ measurements: report.measurements.filter((item) => item.day !== '2026-12-24') })
    const change = bodyChange(early)
    expect(change).toMatchObject({ source: 'trend', toDay: '2026-12-23' })
    expect(change!.changes).toHaveLength(1)
    expect(bodyHeadline(change)).not.toContain('grasa')
  })
  it('no reparte si la grasa va al revés que el peso', () => {
    const [weight, fat] = BODY_METRICS
    const changes = [metricChange(weight, 83, 82.5), metricChange(fat, 17, 17.4)]
    expect(bodyHeadline({ fromDay: 'a', toDay: 'b', source: 'measurements', changes, basis: '' })).toBe('Ha bajado 0,5 kg.')
  })
  it('con Tanita, la grasa de las básculas de casa no cuenta', () => {
    const home = { ...report.measurements[0], day: '2026-12-15', source: 'renpho' as const, visit: false, bodyFatPct: 30, waistCm: null, hipCm: null }
    expect(bodySeries([...report.measurements, home]).some((item) => item.bodyFatPct === 30)).toBe(false)
    expect(bodySeries([{ ...home }])).toHaveLength(1)
  })
})

describe('dieta anterior elegida', () => {
  const past = readerReport({ dietId: 'd5', period: { from: '2026-11-26', to: '2026-12-09', since: 'diet', ended: true, detailFrom: '2026-11-26' } })
  it('compara solo sus medidas, con la de justo al acabar', () => {
    expect(bodyChange(past)).toMatchObject({ fromDay: '2026-11-26', toDay: '2026-12-10', source: 'measurements' })
  })
  it('sin medidas completas, la tendencia tampoco pasa de su último día', () => {
    const change = bodyChange({ ...past, measurements: past.measurements.filter((item) => item.source === 'health_connect') })
    expect(change?.source).toBe('trend')
    expect(change!.toDay <= '2026-12-09').toBe(true)
  })
  it('lo dice con sus fechas y sin pedir que se marque una visita', () => {
    expect(periodText(past)).toBe('Dieta anterior: del 26 de noviembre al 9 de diciembre, 14 días')
    expect(noVisitText({ ...past, visitFrom: null })).toBeNull()
  })
})

describe('qué dieta ver', () => {
  it('con visita: desde la visita y luego cada dieta, de la vigente a la más antigua', () => {
    const options = scopeOptions(report)
    expect(options.map((item) => item.value)).toEqual(['', 'd6', 'd5', 'd4', 'd3', 'd2', 'd1'])
    expect(options[0].label).toBe('Desde la última visita')
    expect(options[1].label).toMatch(/^Dieta actual, desde el/)
    expect(options[2].label).toMatch(/^Dieta del .+ al /)
    expect(selectedScope(report)).toBe('')
    expect(selectedScope(readerReport({ dietId: 'd6' }))).toBe('d6')
  })
  it('sin visita, la vigente es lo de por defecto y no sale dos veces', () => {
    const noVisit = readerReport({ visitFrom: null })
    expect(scopeOptions(noVisit).map((item) => item.value)).toEqual(['', 'd5', 'd4', 'd3', 'd2', 'd1'])
    expect(selectedScope({ ...noVisit, dietId: 'd6' })).toBe('')
    expect(selectedScope({ ...noVisit, dietId: 'd5' })).toBe('d5')
  })
})

describe('días', () => {
  it('cuenta el plan sin las libres ni lo que falta por registrar', () => {
    expect(summary.all).toMatchObject({ days: 14, completeDays: 12, meals: 66, onPlan: 55, extras: 1 })
    expect(summary.weekend).toMatchObject({ days: 4, meals: 18 })
    expect(planHeadline(summary)).toBe('Se sale del plan sobre todo en fin de semana.')
    expect(mealsHeadline(summary)).toBe('El desayuno no falla; la merienda es la que más cambia.')
    expect(weekendHeadline(summary)).toMatch(/^El fin de semana suma \d+ kcal al día y resta \d+ g de proteína$/)
  })
  it('un día a medias no dice si se pasó ni si faltó proteína', () => {
    const half = report.days.find((day) => !day.complete)!
    expect(kcalGap(half)).toBeNull()
    expect(lowProtein(half)).toBe(false)
    expect(missingText(half)).toBe('Falta la cena por registrar')
    expect(kcalGap(report.days[0])).toBe(-30)
    expect(lowProtein(report.days[2])).toBe(true)
  })
  it('ordena lo de fuera del plan por kcal, con las libres al final', () => {
    const items = offPlanItems(report.days)
    expect(items[0]).toMatchObject({ name: 'Hamburguesa con patatas', where: 'cena', state: 'out', approx: true })
    expect(items.at(-1)).toMatchObject({ name: 'Cena libre', state: 'free' })
    expect(offPlanCountText(items)).toBe('5 cambiadas, 4 fuera, 1 extra y 2 libres')
  })
  it('explica el periodo, y si el detalle no llega a todo', () => {
    expect(periodText(report)).toBe('Desde la última visita: del 10 de diciembre a hoy, 14 días')
    expect(detailLimitText(report)).toBeNull()
    const long = readerReport({ period: { from: '2026-09-01', to: '2026-12-23', since: 'diet', ended: false, detailFrom: '2026-12-10' } })
    expect(periodText(long)).toMatch(/^Desde que empezó la dieta: del 1 de septiembre/)
    expect(detailLimitText(long)).toBe('Comidas de los últimos 14 días, desde el 10 de diciembre')
  })
})

describe('evolución', () => {
  const evo = evolution(report)!
  it('una columna por visita, un bloque por dieta', () => {
    expect(evo.columnKind).toBe('visits')
    expect(evo.columns).toHaveLength(7)
    expect(evo.blocks).toHaveLength(6)
    expect(evo.blocks[5]).toMatchObject({ pct: 81 })
    expect(columnSeries(evo, 'waist')).toHaveLength(7)
    expect(evolutionHeadline(evo)).toBe('Desde octubre ha perdido 4,1 kg: 3,6 de grasa y 0,5 de músculo.')
  })
  it('sin dos visitas marcadas usa las medidas completas', () => {
    const none = evolution(readerReport({ measurements: report.measurements.map((item) => ({ ...item, visit: false })) }))!
    expect(none).toMatchObject({ columnKind: 'measurements' })
    expect(none.columns).toHaveLength(7)
  })
  it('el cambio de una dieta sale de las medidas de sus extremos', () => {
    const span = spanChange(report, '2026-11-26', '2026-12-09')
    expect(span).toMatchObject({ from: '2026-11-26', to: '2026-12-10' })
    expect(changeOf(span!.changes, 'weight')?.text).toBe('−0,5')
    expect(spanChange(emptyReaderReport(), '2026-11-26', '2026-12-09')).toBeNull()
  })
  it('dice el ritmo frente al objetivo', () => {
    expect(paceText(report)).toBe('Va al ritmo de su objetivo: −0,40 kg por semana ahora; se esperan −0,38.')
    expect(paceText(readerReport({ pace: null }))).toMatch(/faltan pesajes/)
    expect(paceText(readerReport({ pace: { kgPerWeek: 0.02, expectedKgPerWeek: 0, verdict: 'stable' } }))).not.toContain('se esperan')
    expect(paceText(readerReport({ pace: { kgPerWeek: -0.3, expectedKgPerWeek: null, verdict: 'noGoal' } }))).toBe('Ahora va a −0,30 kg por semana.')
  })
})

describe('dieta', () => {
  const view = dietView(report)!
  it('separa lo de todos los días del menú por días', () => {
    expect(view.cards.map((card) => card.meal)).toEqual(['breakfast', 'mid_morning', 'snack'])
    expect(view.cards[0].options).toEqual([{ name: 'Avena con plátano', times: 7 }, { name: 'Tostadas con huevo', times: 7 }])
    expect(view.cards[2]).toMatchObject({ skipped: 1, instead: ['Café con leche y galletas', 'Tostada con aguacate', 'Yogur griego con plátano'] })
    expect(view.weeks.map((week) => week.rows.map((row) => row.meal))).toEqual([['lunch', 'dinner'], ['lunch', 'dinner']])
    expect(dietHeadline(report)).toBe('La merienda es lo que más cambia por su cuenta: 3 veces comió otra cosa.')
  })
  it('pone en cada hueco lo que comió ese día y marca el de hoy', () => {
    const friday = view.weeks[0].rows[1].cells[4]
    expect(friday).toMatchObject({ planned: 'Dorada al horno con ensalada', state: 'out', eaten: 'Hamburguesa con patatas', date: '2026-12-11' })
    const today = view.weeks.flatMap((week) => week.rows[0].cells).filter((cell) => cell.isToday)
    expect(today).toHaveLength(1)
    expect(today[0]).toMatchObject({ week: 1, weekday: 4 })
    expect(view.weeks[0].rows[1].cells[5]).toMatchObject({ free: true, state: 'free' })
  })
})

describe('fotos', () => {
  const photos = [
    { day: '2026-12-24', pose: 'front' as const, url: 'b' },
    { day: '2026-10-01', pose: 'front' as const, url: 'a' },
  ]
  it('agrupa por día y compara dos fechas', () => {
    expect(photoDays(photos, report.measurements)[0]).toMatchObject({ day: '2026-10-01', photos: { front: 'a' }, caption: '86,4 kg · 24,1 % graso' })
    expect(photoHeadline(report.measurements, '2026-10-01', '2026-12-24')).toBe('Del 1 oct al 24 dic: −4,1 kg y −5,5 cm de cintura')
    expect(photoHeadline(report.measurements, '2026-10-01', '2026-10-01')).toBe('Elige dos fechas distintas para comparar')
    expect(photoChanges([], '2026-10-01', '2026-12-24')).toEqual([])
  })
})

it('sin datos no inventa nada', () => {
  const empty = emptyReaderReport()
  const none = daysSummary(empty)
  expect([bodyChange(empty), evolution(empty), dietView(empty), periodText(empty), planHeadline(none), mealsHeadline(none), weekendHeadline(none)]).toEqual(Array(7).fill(null))
  expect(personFacts(empty)).toEqual({ body: null, goal: null })
  expect(personFacts(report)).toEqual({ body: '38 años · 178 cm', goal: 'Perder grasa, −15 % de su gasto' })
  expect(evolutionHeadline(null)).toMatch(/Aún no hay/)
  expect(dietHeadline(empty)).toMatch(/Aún no hay/)
})
