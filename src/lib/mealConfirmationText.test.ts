import { describe, expect, it } from 'vitest'
import type { MealConfirmation, MealLog } from '@/lib/mealLogs'
import { DISHES, FOOD_MAP, FOODS, LENTEJAS_CON_POLLO } from '@/test/dayFixtures'
import { AUTO_AWAY_TEXT, AUTO_CONFIRMED_TEXT, confirmationSummary, confirmedGroups, forWhomText, isEstimated, logText, missingBadgeText, ownConfirmation, uneatenMark } from './mealConfirmationText'

const people = [{ member: { userId: 'u1', displayName: 'Daniel' } }, { member: { userId: 'u2', displayName: 'Laura' } }]
const log = (userId: string, status: MealLog['status'], awaySize: MealLog['awaySize'] = null): MealLog => ({
  userId,
  status,
  awaySize,
  macros: null,
})
const confirmation = (logs: MealLog[]): MealConfirmation => ({ date: '2026-11-03', meal: 'lunch', missing: [], logs })

describe('forWhomText', () => {
  it('no dice nada con una persona y nombra a cuántas cubre con varias', () => {
    expect(forWhomText(1)).toBeNull()
    expect(forWhomText(2)).toBe('para los dos')
    expect(forWhomText(3)).toBe('para 3')
  })
})

describe('confirmationSummary', () => {
  it('todos comieron: «Confirmada»', () => {
    expect(confirmationSummary(confirmation([log('u1', 'eaten'), log('u2', 'eaten')]), people)).toBe('Confirmada')
  })

  it('todos fuera de casa: «Fuera de casa»', () => {
    const logs = [log('u1', 'away', 'light'), log('u2', 'away', 'heavy')]
    expect(confirmationSummary(confirmation(logs), people)).toBe('Fuera de casa')
  })

  it('la derivada de una ausencia planificada dice que estaba planificada', () => {
    const logs = [log('u1', 'away', 'normal'), log('u2', 'away', 'normal')]
    expect(AUTO_AWAY_TEXT).toBe('Fuera de casa · estaba planificado')
    expect(confirmationSummary({ ...confirmation(logs), auto: true }, people)).toBe(AUTO_AWAY_TEXT)
  })

  it('todas apuntadas solas: «Apuntada sola»; si solo una, lo de cada persona', () => {
    const auto = (userId: string): MealLog => ({ ...log(userId, 'eaten'), autoConfirmed: true })
    expect(AUTO_CONFIRMED_TEXT).toBe('Apuntada sola')
    expect(confirmationSummary(confirmation([auto('u1'), auto('u2')]), people)).toBe('Apuntada sola')
    expect(confirmationSummary(confirmation([auto('u1'), log('u2', 'eaten')]), people)).toBe(
      'Daniel comió esto (apuntada sola) · Laura comió esto',
    )
  })

  it('todos saltada: «Saltada»', () => {
    expect(confirmationSummary(confirmation([log('u1', 'skipped'), log('u2', 'skipped')]), people)).toBe('Saltada')
  })

  it('todos sin registrar: «Sin registrar»', () => {
    expect(confirmationSummary(confirmation([log('u1', 'unrecorded'), log('u2', 'unrecorded')]), people)).toBe(
      'Sin registrar',
    )
  })

  it('todos otra cosa: «Otra cosa»', () => {
    expect(confirmationSummary(confirmation([log('u1', 'other'), log('u2', 'other')]), people)).toBe('Otra cosa')
  })

  it('todos libre se describe como comida libre y muestra su tamaño en el detalle', () => {
    expect(confirmationSummary(confirmation([log('u1', 'free', 'heavy')]), people)).toBe('Comida libre')
    expect(confirmationSummary(confirmation([log('u1', 'free', 'heavy'), log('u2', 'eaten')]), people)).toBe(
      'Daniel comida libre (copiosa) · Laura comió esto',
    )
  })

  it('mezcla con otra cosa: lo de cada uno', () => {
    const logs = [log('u1', 'eaten'), log('u2', 'other')]
    expect(confirmationSummary(confirmation(logs), people)).toBe('Daniel comió esto · Laura comió otra cosa')
  })

  it('mezcla con sin registrar', () => {
    const logs = [log('u1', 'eaten'), log('u2', 'unrecorded')]
    expect(confirmationSummary(confirmation(logs), people)).toBe('Daniel comió esto · Laura sin registrar')
  })

  it('una sola persona que comió: «Confirmada»', () => {
    expect(confirmationSummary(confirmation([log('u1', 'eaten')]), people)).toBe('Confirmada')
  })

  it('mezcla: detalla a cada persona', () => {
    const logs = [log('u1', 'eaten'), log('u2', 'away', 'normal')]
    expect(confirmationSummary(confirmation(logs), people)).toBe(
      'Daniel comió esto · Laura fuera de casa (normal)',
    )
  })

  it('mezcla con ajustada y saltada', () => {
    const logs = [log('u1', 'adjusted'), log('u2', 'skipped')]
    expect(confirmationSummary(confirmation(logs), people)).toBe('Daniel la ajustó · Laura se la saltó')
  })

  it('ignora a quien ya no está en la casa', () => {
    const logs = [log('u1', 'eaten'), log('u9', 'skipped')]
    expect(confirmationSummary(confirmation(logs), people)).toBe('Daniel comió esto')
  })
})

describe('missingBadgeText', () => {
  const catalog = { foods: FOOD_MAP, dishes: DISHES }

  it('sin faltas no hay etiqueta', () => {
    expect(missingBadgeText([], catalog)).toBeNull()
  })

  it('una falta de alimento: «Faltó <nombre>»', () => {
    expect(missingBadgeText([{ foodId: FOODS.zanahoria.id, dishId: null, quantity: 30 }], catalog)).toBe('Faltó zanahoria')
  })

  it('una falta de plato: «Faltó <plato>»', () => {
    expect(missingBadgeText([{ foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 1 }], catalog)).toBe(
      'Faltó lentejas con pollo',
    )
  })

  it('varias faltas: «Faltaron N cosas»', () => {
    const missing = [
      { foodId: FOODS.zanahoria.id, dishId: null, quantity: 30 },
      { foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 1 },
    ]
    expect(missingBadgeText(missing, catalog)).toBe('Faltaron 2 cosas')
  })
})

describe('confirmedGroups', () => {
  const people = [
    { member: { userId: 'u1', displayName: 'Dani' } },
    { member: { userId: 'u2', displayName: 'Ana' } },
  ]
  const macros = (kcal: number) => ({ kcal, protein: 0, carbs: 0, fat: 0 })

  it('junta a quienes hicieron lo mismo con las mismas kcal', () => {
    const logs = [
      { userId: 'u1', status: 'eaten' as const, awaySize: null, macros: macros(253.2) },
      { userId: 'u2', status: 'eaten' as const, awaySize: null, macros: macros(253) },
    ]
    expect(confirmedGroups(logs, people)).toEqual([{ people, text: 'lo del plan', kcal: 253, macros: null, estimated: false, note: null }])
  })

  it('separa a quien difiere en kcal', () => {
    const logs = [
      { userId: 'u1', status: 'eaten' as const, awaySize: null, macros: macros(300) },
      { userId: 'u2', status: 'eaten' as const, awaySize: null, macros: macros(253) },
    ]
    expect(confirmedGroups(logs, people)).toHaveLength(2)
  })

  it('describe grupos de libres con su tamaño', () => {
    const logs = [
      { userId: 'u1', status: 'free' as const, awaySize: 'heavy' as const, macros: macros(900) },
    ]
    expect(confirmedGroups(logs, people)).toEqual([{ people: [people[0]], text: 'libre (copiosa)', kcal: 900, macros: null, estimated: false, note: null }])
  })
})

describe('uneatenMark', () => {
  const people = ['u1', 'u2'].map((userId, index) => ({ member: { userId, displayName: ['Dani', 'Ana'][index] } }))
  const log = (userId: string, status: MealLog['status']): MealLog => ({ userId, status, awaySize: null, macros: null })

  it('toda la casa fuera: dice quiénes y que no sale del stock', () => {
    expect(uneatenMark([log('u2', 'away'), log('u1', 'away')], people)).toEqual({ kind: 'away', text: 'Dani y Ana · no sale del stock' })
  })

  it('toda la casa sin registrar: dice que no cuenta en el día', () => {
    expect(uneatenMark([log('u1', 'unrecorded'), log('u2', 'unrecorded')], people)).toEqual({
      kind: 'unrecorded',
      text: 'Dani y Ana · no cuenta en el día',
    })
  })

  it('toda la casa se la saltó: también es una comida que nadie comió', () => {
    expect(uneatenMark([log('u1', 'skipped'), log('u2', 'skipped')], people)).toEqual({
      kind: 'skipped',
      text: 'Dani y Ana · no sale del stock',
    })
  })

  it('con una sola persona a la vista, solo la nombra a ella', () => {
    expect(uneatenMark([log('u1', 'away')], people.slice(0, 1))?.text).toBe('Dani · no sale del stock')
  })

  it('con tres, separa por comas y «y»', () => {
    const three = [...people, { member: { userId: 'u3', displayName: 'Leo' } }]
    const logs = three.map((item) => log(item.member.userId, 'away'))
    expect(uneatenMark(logs, three)?.text).toBe('Dani, Ana y Leo · no sale del stock')
  })

  it.each([
    ['alguien comió', [log('u1', 'away'), log('u2', 'eaten')]],
    ['uno fuera y otro sin registrar', [log('u1', 'away'), log('u2', 'unrecorded')]],
    ['uno se la saltó y otro comió', [log('u1', 'skipped'), log('u2', 'eaten')]],
    ['sin registros', []],
  ])('%s: no es una comida que nadie comió', (_caso, logs) => {
    expect(uneatenMark(logs, people)).toBeNull()
  })
})

describe('con estimación escrita', () => {
  const macros = { kcal: 850, protein: 40, carbs: 90, fat: 30 }
  const estimated = (status: MealLog['status'], source: 'google' | 'manual' | 'sizes', text: string | null = 'Pizza'): MealLog => ({
    userId: 'u1',
    status,
    awaySize: 'normal',
    macros,
    estimate: { text, source },
  })

  it('isEstimated: las cifras de IA o a mano sí, los tamaños con texto no', () => {
    expect(isEstimated(estimated('away', 'google'))).toBe(true)
    expect(isEstimated(estimated('away', 'manual'))).toBe(true)
    expect(isEstimated(estimated('away', 'sizes'))).toBe(false)
    expect(isEstimated(log('u1', 'away'))).toBe(false)
  })

  it('la fila propia dice «estimadas» y lleva lo escrito', () => {
    expect(ownConfirmation(estimated('away', 'google'))).toMatchObject({ text: 'fuera de casa', kcal: 850, estimated: true, note: 'Pizza', macros: expect.objectContaining({ kcal: 850 }) })
    expect(ownConfirmation(estimated('free', 'manual', null))).toMatchObject({ text: 'libre', estimated: true, note: null })
  })

  it('con tamaños y texto conserva el tamaño en el texto y enseña la nota', () => {
    expect(ownConfirmation(estimated('away', 'sizes'))).toMatchObject({ text: 'fuera de casa (normal)', estimated: false, note: 'Pizza' })
  })

  it('el resumen de cada persona también lo dice', () => {
    expect(logText(estimated('away', 'google'))).toBe('fuera de casa (estimado)')
    expect(logText(estimated('free', 'manual'))).toBe('comida libre (estimada)')
  })

  it('no agrupa a quienes escribieron cosas distintas', () => {
    const two = [estimated('away', 'google'), { ...estimated('away', 'google', 'Ensalada'), userId: 'u2' }]
    expect(confirmedGroups(two, people)).toHaveLength(2)
  })
})
