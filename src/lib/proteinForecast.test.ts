import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { MealAddition } from '@/lib/mealAdditions'
import type { MealConfirmation } from '@/lib/mealLogs'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { FOODS, foodItem, makeDiet, option, slot } from '@/test/dayFixtures'
import { shakeLogged } from './mealAdditionsView'
import { expectedProtein, proteinForecast, proteinLow, recalculatedDose } from './proteinForecast'

const NOW = new Date(`${DAY}T23:00:00`)
// La whey da 80 g de proteína por 100 g: el batido va de 25 g (20 de proteína) a 50 g (40).
const shaky = { ...DANIEL_PROFILE, shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeMeal: 'snack' as const }
const build = (extra: Parameters<typeof dayData>[0] = {}, profile = shaky) =>
  buildDayView(dayData({ profiles: [profile, LAURA_PROFILE], ...extra }), DAY)

const logOf = (meal: MealConfirmation['meal'], protein: number, extra: Partial<MealConfirmation['logs'][number]> = {}): MealConfirmation => ({
  date: DAY,
  meal,
  missing: [],
  logs: [{ userId: 'u1', status: 'eaten', awaySize: null, macros: { kcal: 400, protein, carbs: 20, fat: 10 }, ...extra }],
})
const addition = (extra: Partial<MealAddition>): MealAddition => ({
  id: 'a1',
  date: DAY,
  meal: 'snack',
  userId: 'u1',
  foodId: FOODS.pavo.id,
  grams: 100,
  kind: 'protein',
  ...extra,
})

// Un desayuno registrado con la proteína justa para que la previsión del día quede `short` g por debajo del mínimo.
function breakfastShort(view: ReturnType<typeof build>, short: number): MealConfirmation[] {
  const pending = proteinForecast(view, [logOf('breakfast', 0)], DAY, NOW, 'u1')!.pendingG
  return [logOf('breakfast', view.people[0].status.status === 'ready' ? view.people[0].status.target.proteinG - pending - short : 0)]
}

describe('proteinForecast', () => {
  it('sin nada registrado hoy no hay previsión', () => {
    const view = build()
    expect(proteinForecast(view, [], DAY, NOW, 'u1')).toBeNull()
    expect(proteinLow(view, [], DAY, NOW, 'u1')).toBeNull()
  })

  it('lo comido más lo planificado de lo que queda, en orden', () => {
    const view = build()
    const forecast = proteinForecast(view, [logOf('breakfast', 30)], DAY, NOW, 'u1')!
    expect(forecast.eatenG).toBe(30)
    expect(forecast.pending).toEqual(['lunch', 'snack', 'dinner'])
    expect(forecast.forecastG).toBeCloseTo(30 + forecast.pendingG, 5)
  })

  it('sin persona, sin objetivo o sin comidas pendientes: null', () => {
    const view = build()
    expect(proteinForecast(view, [logOf('breakfast', 30)], DAY, NOW, 'nadie')).toBeNull()
    const allDone = (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => logOf(meal, 20))
    expect(proteinForecast(view, allDone, DAY, NOW, 'u1')).toBeNull()
    const noTarget = build({ measurements: [] })
    expect(proteinForecast(noTarget, [logOf('breakfast', 30)], DAY, NOW, 'u1')).toBeNull()
  })

  it('una comida fuera según el plan no está pendiente', () => {
    const view = build({ plan: { choices: [], personChoices: [], away: [{ date: DAY, meal: 'dinner', userId: 'u1' }], batches: [] } })
    expect(proteinForecast(view, [logOf('breakfast', 30)], DAY, NOW, 'u1')!.pending).toEqual(['lunch', 'snack'])
  })

  it('una comida libre pasada su hora cuenta una vez y no está pendiente', () => {
    const diet = makeDiet('d1', '2026-10-26', [
      slot('breakfast', [option('Tostadas', [foodItem(FOODS.pavo, 40)])]),
      slot('snack', [], { isFree: true }),
      slot('dinner', [option('Yogur', [foodItem(FOODS.yogur, 125)])]),
    ])
    const view = build({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })
    const forecast = proteinForecast(view, [logOf('breakfast', 30)], DAY, NOW, 'u1')!
    expect(forecast.pending).toEqual(['dinner'])
    const snack = view.people[0].portions!.planned.protein
    expect(forecast.eatenG).toBeGreaterThan(30)
    expect(snack).toBeGreaterThan(0)
  })

  it('lo añadido a una comida pendiente sube lo que queda', () => {
    const plain = proteinForecast(build(), [logOf('breakfast', 30)], DAY, NOW, 'u1')!
    const withPavo = proteinForecast(build({ additions: [addition({ meal: 'dinner', foodId: FOODS.pavo.id, grams: 100 })] }), [logOf('breakfast', 30)], DAY, NOW, 'u1')!
    expect(withPavo.pendingG).toBeCloseTo(plain.pendingG + FOODS.pavo.protein, 5)
  })
})

describe('expectedProtein', () => {
  it('sin nada comido todavía cuenta lo planificado de todo el día', () => {
    const view = build()
    const pending = proteinForecast(view, [logOf('breakfast', 0)], DAY, NOW, 'u1')!.pendingG
    expect(expectedProtein(view, [], DAY, 'u1')!).toBeGreaterThan(pending)
  })

  it('con algo comido coincide con la previsión', () => {
    const view = build()
    const eaten = [logOf('breakfast', 30)]
    expect(expectedProtein(view, eaten, DAY, 'u1')).toBe(proteinForecast(view, eaten, DAY, NOW, 'u1')!.forecastG)
  })

  it('sin objetivo no hay cifra', () => {
    expect(expectedProtein(build(), [], DAY, 'nadie')).toBeNull()
  })
})

describe('proteinLow', () => {
  it('llega al objetivo: nada que proponer', () => {
    const view = build()
    expect(proteinLow(view, breakfastShort(view, -1), DAY, NOW, 'u1')).toBeNull()
  })

  it('dentro del margen del 8 % bajo el objetivo no avisa; un poco más abajo, sí', () => {
    const view = build()
    const target = view.people[0].status.status === 'ready' ? view.people[0].status.target.proteinG : 0
    const margin = Math.floor(target * 0.08)
    expect(proteinLow(view, breakfastShort(view, margin), DAY, NOW, 'u1')).toBeNull()
    expect(proteinLow(view, breakfastShort(view, margin + 4), DAY, NOW, 'u1')).not.toBeNull()
  })

  it.each([
    [15, 20, 0],
    [30, 40, 0],
    [55, 50, 15],
  ])('falta %s g: batido de %s g y quedan %s g sin cubrir', (short, grams, left) => {
    const view = build()
    const low = proteinLow(view, breakfastShort(view, short), DAY, NOW, 'u1')!
    expect(view.people[0].portions?.shake).toBeNull()
    expect(low).toMatchObject({ meal: 'snack', upgrade: false })
    expect(low.dose?.grams).toBe(grams)
    expect(low.missingAfterShakeG).toBeCloseTo(left, 0)
  })

  describe('si falta muy poca', () => {
    // La merienda lleva pavo, así que siempre hay algo que sugerir.
    const diet = makeDiet('d1', '2026-10-26', [
      slot('breakfast', [option('Tostadas', [foodItem(FOODS.pavo, 40)])]),
      slot('snack', [option('Pavo', [foodItem(FOODS.pavo, 40)])]),
      slot('dinner', [option('Yogur', [foodItem(FOODS.yogur, 125)])]),
    ])
    const view = () => build({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })

    it('con menos de 10 g no propone un batido, solo qué añadir', () => {
      // Con un objetivo pequeño se puede estar fuera del margen del 8 % (más de un 8,5 %) faltando menos de 10 g.
      const day = build({ diets: [diet], dietsById: new Map([[diet.id, diet]]) }, { ...shaky, proteinGPerKg: 1.2 })
      const target = day.people[0].status.status === 'ready' ? day.people[0].status.target.proteinG : 0
      const short = target * 0.086
      expect(short).toBeLessThan(10)
      expect(proteinLow(day, breakfastShort(day, short), DAY, NOW, 'u1')).toMatchObject({ dose: null, upgrade: false })
    })

    it('con menos de 5 g no avisa: el aviso saldría vacío', () => {
      const day = view()
      expect(proteinLow(day, breakfastShort(day, 3), DAY, NOW, 'u1')).toBeNull()
    })
  })

  it('la merienda ya registrada: lo propone en la cena', () => {
    const view = build()
    const confirmations = [...breakfastShort(view, 10), logOf('snack', 0)]
    const low = proteinLow(view, confirmations, DAY, NOW, 'u1')!
    expect(low.meal).toBe('dinner')
  })

  it('solo queda pendiente la comida de antes de la del batido: no hay dónde ponerlo', () => {
    const view = build()
    const confirmations = ['lunch', 'snack', 'dinner'].map((meal) => logOf(meal as 'lunch', 0))
    expect(proteinLow(view, confirmations, DAY, NOW, 'u1')).toBeNull()
  })

  it('con el batido desactivado o sin alimento de batido: null', () => {
    const off = build({}, { ...shaky, shakeEnabled: false })
    expect(proteinLow(off, breakfastShort(off, 30), DAY, NOW, 'u1')).toBeNull()
    const view = build()
    view.catalog.foods.delete(FOODS.whey.id)
    expect(proteinLow(view, breakfastShort(view, 30), DAY, NOW, 'u1')).toBeNull()
  })

  it('un batido ya confirmado hoy: null', () => {
    const view = build()
    const detail = { v: 1 as const, mains: {}, lines: { [`shake:${FOODS.whey.id}:u1`]: 30 }, other: [], added: [], finished: [], byEye: [] }
    const confirmations = [...breakfastShort(view, 30), logOf('mid_morning', 0, { detail })]
    expect(proteinLow(view, confirmations, DAY, NOW, 'u1')).toBeNull()
  })

  describe('sin batido que proponer: alimentos de casa', () => {
    // La merienda lleva pavo, así que hay algo que sugerir.
    const diet = makeDiet('d1', '2026-10-26', [
      slot('breakfast', [option('Tostadas', [foodItem(FOODS.pavo, 40)])]),
      slot('snack', [option('Pavo', [foodItem(FOODS.pavo, 40)])]),
      slot('dinner', [option('Yogur', [foodItem(FOODS.yogur, 125)])]),
    ])
    const data = { diets: [diet], dietsById: new Map([[diet.id, diet]]) }

    it('con el batido ya tomado hoy ofrece alimentos, en la comida donde caen', () => {
      const view = build(data)
      const detail = { v: 1 as const, mains: {}, lines: { [`shake:${FOODS.whey.id}:u1`]: 30 }, other: [], added: [], finished: [], byEye: [] }
      const confirmations = [...breakfastShort(view, 30), logOf('mid_morning', 0, { detail })]
      expect(proteinLow(view, confirmations, DAY, NOW, 'u1')).toMatchObject({ meal: 'snack', dose: null, upgrade: false })
    })

    it('con el batido desactivado, también', () => {
      const view = build(data, { ...shaky, shakeEnabled: false })
      expect(proteinLow(view, breakfastShort(view, 30), DAY, NOW, 'u1')).toMatchObject({ dose: null, upgrade: false })
    })

    it('si llega al objetivo no sale nada, haya o no batido', () => {
      const view = build(data, { ...shaky, shakeEnabled: false })
      expect(proteinLow(view, breakfastShort(view, -1), DAY, NOW, 'u1')).toBeNull()
    })
  })

  describe('con el batido del plan (comodín) ya puesto', () => {
    // Con 2,2 g/kg el motor pone un comodín que aún se puede subir.
    const comodin = { ...shaky, proteinGPerKg: 2.2 }
    it('propone subirlo a la dosis que lleva al objetivo', () => {
      const view = build({}, comodin)
      const shake = view.people[0].portions!.shake!
      expect(shake.grams).toBeLessThan(50)
      const low = proteinLow(view, breakfastShort(view, 30), DAY, NOW, 'u1')!
      expect(low).toMatchObject({ meal: shake.meal, upgrade: true })
      expect(low.dose!.grams).toBeGreaterThan(shake.grams)
      expect(low.dose!.grams).toBeLessThanOrEqual(50)
    })

    it('un batido añadido manda sobre el comodín, y en el máximo sin nada que añadir no hay aviso', () => {
      const full = addition({ kind: 'shake', foodId: FOODS.whey.id, grams: 60 })
      const view = build({ additions: [full] }, comodin)
      expect(view.people[0].portions?.shake?.grams).toBeLessThan(60)
      expect(proteinLow(view, breakfastShort(view, 30), DAY, NOW, 'u1')).toBeNull()
    })

    it('si la comida del batido ya está registrada no se puede subir ni hay aviso sin alternativas', () => {
      const view = build({}, comodin)
      const confirmations = [...breakfastShort(view, 30), logOf('snack', 0)]
      expect(proteinLow(view, confirmations, DAY, NOW, 'u1')).toBeNull()
    })
  })
  describe('el batido de una comida saltada (bug 67)', () => {
    const comodin = { ...shaky, proteinGPerKg: 2.2 }
    const skippedSnack = (lines: Record<string, number> = {}) =>
      logOf('snack', 0, {
        status: 'skipped',
        detail: { v: 1, mains: {}, lines, other: [], added: [], finished: [], byEye: [] },
      })

    it('con la merienda saltada, la alerta vuelve a proponer el batido en la cena', () => {
      const full = addition({ kind: 'shake', foodId: FOODS.whey.id, grams: 30 })
      const view = build({ additions: [full] }, comodin)
      const confirmations = [...breakfastShort(view, 30), logOf('lunch', 40), skippedSnack()]
      expect(proteinLow(view, confirmations, DAY, NOW, 'u1')).toMatchObject({ meal: 'dinner', upgrade: false })
    })

    it('el batido del comodín también se recupera', () => {
      const view = build({}, comodin)
      const confirmations = [...breakfastShort(view, 30), logOf('lunch', 40), skippedSnack()]
      expect(proteinLow(view, confirmations, DAY, NOW, 'u1')?.meal).toBe('dinner')
    })

    it('su línea en un registro saltado no cuenta como tomado', () => {
      const view = build({}, comodin)
      const grams = view.people[0].portions!.shake!.grams
      const confirmations = [...breakfastShort(view, 30), logOf('lunch', 40), skippedSnack({ [`shake:${FOODS.whey.id}:u1`]: grams })]
      expect(shakeLogged(view.people[0], confirmations)).toBe(false)
      expect(proteinLow(view, confirmations, DAY, NOW, 'u1')?.meal).toBe('dinner')
    })

    it('con la cena también saltada no se propone batido donde no cabe', () => {
      const view = build({}, comodin)
      const confirmations = [...breakfastShort(view, 30), logOf('lunch', 40), skippedSnack(), logOf('dinner', 0, { status: 'skipped' })]
      expect(proteinLow(view, confirmations, DAY, NOW, 'u1')?.dose ?? null).toBeNull()
    })
  })
})

describe('el batido sin marcar de una comida ya apuntada (fase 46)', () => {
  // Con tanta proteína por cubrir, el día pide batido en la merienda.
  const view = build({}, { ...shaky, proteinGPerKg: 4 })
  const shake = view.people[0].portions!.shake!
  const shakeProtein = shake.grams * 0.8

  it('cuenta como por hacer: la automática apuntó la merienda sin él', () => {
    const before = proteinForecast(view, [logOf('breakfast', 30)], DAY, NOW, 'u1')!
    const snackProtein = view.people[0].portions!.meals.snack!.macros.protein
    const logged = [logOf('breakfast', 30), logOf('snack', snackProtein - shakeProtein, { autoConfirmed: true })]
    const after = proteinForecast(view, logged, DAY, NOW, 'u1')!
    expect(after.pending).toEqual(['lunch', 'dinner'])
    expect(after.forecastG).toBeCloseTo(before.forecastG, 5)
  })

  it('ya tomado no se cuenta dos veces', () => {
    const detail = { v: 1 as const, mains: {}, lines: { [`shake:${FOODS.whey.id}:u1`]: shake.grams }, other: [], added: [], finished: [], byEye: [] }
    const logged = [logOf('breakfast', 30), logOf('snack', 20, { detail })]
    const forecast = proteinForecast(view, logged, DAY, NOW, 'u1')!
    const planned = view.people[0].portions!.meals
    expect(forecast.pendingG).toBeCloseTo(planned.lunch!.macros.protein + planned.dinner!.macros.protein, 5)
  })

  it('una merienda saltada no deja batido pendiente', () => {
    const logged = [logOf('breakfast', 30), logOf('snack', 0, { status: 'skipped' })]
    const forecast = proteinForecast(view, logged, DAY, NOW, 'u1')!
    const planned = view.people[0].portions!.meals
    expect(forecast.pendingG).toBeCloseTo(planned.lunch!.macros.protein + planned.dinner!.macros.protein, 5)
  })

  it('con todo apuntado y solo el batido por tomar, hay previsión pero no propone nada más', () => {
    const all = (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => logOf(meal, 5, { autoConfirmed: true }))
    expect(proteinForecast(view, all, DAY, NOW, 'u1')!.pending).toEqual([])
    expect(proteinLow(view, all, DAY, NOW, 'u1')).toBeNull()
  })
})

describe('días futuros (mejora 82)', () => {
  // Dos días antes: DAY es futuro y no hay nada comido.
  const BEFORE = new Date(`${DAY}T10:00:00`)
  BEFORE.setDate(BEFORE.getDate() - 2)

  it('un día futuro sin nada comido tiene previsión: el plan entero', () => {
    const view = build()
    const forecast = proteinForecast(view, [], DAY, BEFORE, 'u1')!
    expect(forecast.eatenG).toBe(0)
    expect(forecast.forecastG).toBeCloseTo(expectedProtein(view, [], DAY, 'u1')!, 5)
    expect(forecast.pending).toEqual(['breakfast', 'lunch', 'snack', 'dinner'])
  })

  it('hoy sin nada comido sigue sin previsión', () => {
    expect(proteinForecast(build(), [], DAY, new Date(`${DAY}T08:00:00`), 'u1')).toBeNull()
  })

  it('con el batido añadido corto y la previsión corta, propone subir la dosis', () => {
    // Caso del 16-12-2026: whey de 30 g ya puesto y la previsión no llega.
    const view = build({ additions: [addition({ kind: 'shake', foodId: FOODS.whey.id, grams: 30 })] }, { ...shaky, proteinGPerKg: 3 })
    const low = proteinLow(view, [], DAY, BEFORE, 'u1')!
    expect(low).toMatchObject({ meal: 'snack', upgrade: true })
    expect(low.forecastG).toBeLessThan(low.targetG)
    expect(low.dose!.grams).toBeGreaterThan(30)
    // Invariante del bug 77: aceptar la dosis sube la previsión en esa proteína.
    const after = build(
      { additions: [addition({ kind: 'shake', foodId: FOODS.whey.id, grams: low.dose!.grams })] },
      { ...shaky, proteinGPerKg: 3 },
    )
    const gained = proteinLow(after, [], DAY, BEFORE, 'u1')
    const raise = (low.dose!.grams - 30) * 0.8
    expect((gained?.forecastG ?? expectedProtein(after, [], DAY, 'u1')!) - low.forecastG).toBeCloseTo(raise, 0)
  })

  it('con el batido ya en el máximo y la previsión corta, solo ofrece alimentos de casa', () => {
    const view = build({}, { ...shaky, proteinGPerKg: 3 })
    expect(view.people[0].portions!.shake!.grams).toBe(50)
    const low = proteinLow(view, [], DAY, BEFORE, 'u1')!
    expect(low.dose).toBeNull()
    expect(low.missingAfterShakeG).toBeGreaterThan(0)
  })

  it('con la previsión corta y sin batido, propone uno nuevo', () => {
    const view = build({}, { ...shaky, shakeEnabled: false, proteinGPerKg: 3.2 })
    const low = proteinLow(view, [], DAY, BEFORE, 'u1')
    expect(low).not.toBeNull()
    expect(low!.dose).toBeNull()
  })
})

describe('recalculatedDose (mejora 80)', () => {
  const hungry = { ...shaky, proteinGPerKg: 3 }
  it('ofrece la dosis que toca ahora si la añadida ya no es esa', () => {
    const view = build({ additions: [addition({ kind: 'shake', foodId: FOODS.whey.id, grams: 30, proposed: true })] }, hungry)
    const person = view.people[0]
    expect(recalculatedDose(view, person, [], DAY, { meal: 'snack', foodId: FOODS.whey.id, grams: 30 })).toEqual({ grams: 50 })
  })

  it('con la dosis que toca no ofrece nada, y con el día cubierto dice que ya no hace falta', () => {
    const view = build({}, hungry)
    const person = view.people[0]
    expect(recalculatedDose(view, person, [], DAY, { meal: 'snack', foodId: FOODS.whey.id, grams: 50 })).toBeNull()
    const easy = build({}, { ...shaky, proteinGPerKg: 0.3 })
    expect(recalculatedDose(easy, easy.people[0], [], DAY, { meal: 'snack', foodId: FOODS.whey.id, grams: 50 })).toEqual({ grams: null })
  })
})
