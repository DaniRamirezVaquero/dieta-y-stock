import { describe, expect, it } from 'vitest'
import { buildDayView, type DayPerson } from '@/lib/dayView'
import { DAY, DANIEL_PROFILE, LAURA_PROFILE, PROTEIN_SHORT_PROFILES, dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import type { MealConfirmation } from '@/lib/mealLogs'
import { dayWarnings, SHORTFALL_SHOW_G, todayWarnings, warningsFragment, type DayWarning } from './dayWarnings'
import { proteinForecast } from './proteinForecast'

type Portions = NonNullable<DayPerson['portions']>

const person = (userId: string, name: string, portions: Partial<Portions> | null): DayPerson =>
  ({
    member: { userId, displayName: name },
    portions: portions && {
      shortfall: { protein: 0, carbs: 0 },
      shortfallReason: { protein: null, carbs: null },
      shake: null,
      shakeSkipped: null,
      ...portions,
    },
  }) as unknown as DayPerson

const protein = (grams: number) => ({
  shortfall: { protein: grams, carbs: 0 },
  shortfallReason: { protein: 'at_max' as const, carbs: null },
})

const warn = (name: string, kind: 'shake' | 'shortfall'): DayWarning =>
  kind === 'shake'
    ? { key: `${name}-s`, userId: name, name, kind, meal: 'snack', reason: 'free' }
    : { key: `${name}-p`, userId: name, name, kind, grams: 20, reason: 'at_max', hasShake: false }

describe('dayWarnings', () => {
  it('sin porciones o sin faltas no hay avisos', () => {
    expect(dayWarnings([person('u1', 'Dani', null), person('u2', 'Ana', {})])).toEqual([])
  })

  it('una falta de proteína trae persona, gramos, motivo y si ya cuenta el batido', () => {
    const [warning] = dayWarnings([person('u1', 'Dani', { ...protein(41), shake: {} as Portions['shake'] })])
    expect(warning).toEqual({
      key: 'u1-protein',
      userId: 'u1',
      name: 'Dani',
      kind: 'shortfall',
      grams: 41,
      reason: 'at_max',
      hasShake: true,
    })
  })

  it('ignora lo que no llega al umbral de ruido', () => {
    expect(dayWarnings([person('u1', 'Dani', protein(SHORTFALL_SHOW_G - 1))])).toEqual([])
    expect(dayWarnings([person('u1', 'Dani', protein(SHORTFALL_SHOW_G))])).toHaveLength(1)
  })

  it('un motivo nulo no avisa aunque falten gramos', () => {
    expect(dayWarnings([person('u1', 'Dani', { shortfall: { protein: 30, carbs: 0 } })])).toEqual([])
  })

  it('los hidratos que faltan no avisan: son margen (fase 41 A)', () => {
    const carbsOnly = { shortfall: { protein: 0, carbs: 80 }, shortfallReason: { protein: null, carbs: 'at_max' as const } }
    expect(dayWarnings([person('u1', 'Dani', carbsOnly)])).toEqual([])
  })

  it('la proteína antes que el batido, por persona, aunque falten también hidratos', () => {
    const both = {
      shortfall: { protein: 12, carbs: 30 },
      shortfallReason: { protein: 'no_main' as const, carbs: 'rounds' as const },
      shakeSkipped: { meal: 'snack' as const, reason: 'missing' as const },
    }
    expect(dayWarnings([person('u1', 'Dani', both)]).map((w) => w.key)).toEqual(['u1-protein', 'u1-shake'])
  })

  it('el batido que no se ha añadido trae la comida y el motivo', () => {
    const [warning] = dayWarnings([person('u1', 'Dani', { shakeSkipped: { meal: 'mid_morning', reason: 'free' } })])
    expect(warning).toMatchObject({ kind: 'shake', meal: 'mid_morning', reason: 'free', name: 'Dani' })
  })

  it('en un día real al que solo le faltan hidratos no avisa', () => {
    const view = buildDayView(dayData({ profiles: [DANIEL_PROFILE, LAURA_PROFILE] }), DAY)
    expect(view.people.some((p) => (p.portions?.shortfall.carbs ?? 0) >= SHORTFALL_SHOW_G)).toBe(true)
    expect(dayWarnings(view.people).filter((w) => w.kind === 'shortfall')).toEqual([])
  })
})

describe('dayWarnings con lo ya comido (misma referencia que la proteína baja)', () => {
  const ready = (target: number) => ({ status: { status: 'ready', target: { proteinG: target } } })
  const withTarget = (target: number, portions: Partial<Portions>) => ({ ...person('u1', 'Natty', portions), ...ready(target) }) as DayPerson

  it('mide contra el objetivo con la previsión, no con lo que le falta al plan', () => {
    const natty = withTarget(92, protein(6))
    expect(dayWarnings([natty], () => 80)).toMatchObject([{ kind: 'shortfall', grams: 12 }])
    expect(dayWarnings([natty], () => 92)).toEqual([])
    expect(dayWarnings([natty], () => 200)).toEqual([])
  })

  it('sin previsión (otro día) usa lo que le falta al plan', () => {
    expect(dayWarnings([withTarget(92, protein(6))], () => null)).toMatchObject([{ grams: 6 }])
  })
})

describe('todayWarnings', () => {
  const NOW = new Date(`${DAY}T23:00:00`)
  const shaky = { ...DANIEL_PROFILE, shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeMeal: 'snack' as const }
  const log = (protein: number): MealConfirmation => ({
    date: DAY,
    meal: 'breakfast',
    missing: [],
    logs: [{ userId: 'u1', status: 'eaten', awaySize: null, macros: { kcal: 400, protein, carbs: 20, fat: 10 } }],
  })

  it('una sola referencia: con aviso de proteína baja no se repite «le faltan N g»', () => {
    const view = buildDayView(dayData({ profiles: [shaky, LAURA_PROFILE] }), DAY)
    const pending = proteinForecast(view, [log(0)], DAY, NOW, 'u1')!.pendingG
    const target = view.people[0].status.status === 'ready' ? view.people[0].status.target.proteinG : 0
    const confirmations = [log(target - pending - 30)]
    const warnings = todayWarnings(view, confirmations, DAY, NOW).filter((w) => w.userId === 'u1')
    expect(warnings.map((w) => w.kind)).toEqual(['protein_low'])
  })

  it('sin ayuda concreta que ofrecer, sigue el aviso de lo que falta, con la misma cifra de la previsión', () => {
    const profiles = PROTEIN_SHORT_PROFILES.map((profile) => ({ ...profile, shakeEnabled: false }))
    const view = buildDayView(dayData({ profiles }), DAY)
    expect(dayWarnings(view.people).some((w) => w.kind === 'shortfall' && w.userId === 'u1')).toBe(true)
    const [warning] = todayWarnings(view, [], DAY, NOW).filter((w) => w.kind === 'shortfall' && w.userId === 'u1')
    expect(warning).toBeDefined()
  })
})

describe('warningsFragment', () => {
  it('sin avisos, nada', () => {
    expect(warningsFragment([], null)).toBeNull()
  })

  it('proteína de una o de varias personas, sin repetir y en orden', () => {
    expect(warningsFragment([warn('Dani', 'shortfall')], null)).toBe('falta proteína a Dani')
    const twice = { ...warn('Dani', 'shortfall'), key: 'otro' }
    expect(warningsFragment([warn('Dani', 'shortfall'), twice, warn('Ana', 'shortfall')], null)).toBe('falta proteína a Dani y Ana')
    expect(warningsFragment(['Dani', 'Ana', 'Leo'].map((n) => warn(n, 'shortfall')), null)).toBe('falta proteína a Dani, Ana y Leo')
  })

  it('solo batido', () => {
    expect(warningsFragment([warn('Dani', 'shake')], null)).toBe('batido sin añadir a Dani')
  })

  it('la proteína va antes que el batido de otra persona, y el batido de quien ya sale no se repite', () => {
    expect(warningsFragment([warn('Dani', 'shake'), warn('Ana', 'shortfall')], null)).toBe('falta proteína a Ana · batido sin añadir a Dani')
    expect(warningsFragment([warn('Ana', 'shake'), warn('Ana', 'shortfall')], null)).toBe('falta proteína a Ana')
  })

  it('a quien mira le habla de tú', () => {
    const [dani, ana] = [warn('Dani', 'shortfall'), warn('Ana', 'shortfall')]
    expect(warningsFragment([dani], dani.userId)).toBe('te falta proteína')
    expect(warningsFragment([ana, dani], dani.userId)).toBe('os falta proteína a ti y a Ana')
    expect(warningsFragment([ana], dani.userId)).toBe('falta proteína a Ana')
    expect(warningsFragment([warn('Dani', 'shake')], dani.userId)).toBe('batido sin añadir')
    expect(warningsFragment([warn('Dani', 'shake'), warn('Ana', 'shake')], dani.userId)).toBe('batido sin añadir a ti y a Ana')
  })
})

describe('warningsFragment con proteína baja', () => {
  const low = (name: string): DayWarning => ({ key: `${name}-low`, userId: name, name, kind: 'protein_low', meal: 'snack', forecastG: 120, targetG: 140 })

  it('lo dice con los nombres', () => {
    expect(warningsFragment([low('Dani'), low('Ana')], null)).toBe('falta proteína a Dani y Ana')
  })

  it('es lo mismo que faltar proteína: nombra a las dos personas', () => {
    expect(warningsFragment([low('Dani'), warn('Ana', 'shortfall')], null)).toBe('falta proteína a Dani y Ana')
  })
})
