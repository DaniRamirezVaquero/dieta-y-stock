import { describe, expect, it } from 'vitest'
import { buildDayView, eatingAtHome } from '@/lib/dayView'
import type { BatchContext } from '@/lib/mealBatch'
import type { StockItem } from '@/lib/stock'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { dishItem, DISHES, foodItem, FOODS, LENTEJAS_CON_POLLO, makeFood, option, slot } from '@/test/dayFixtures'
import { plannedMealMacros } from '@/lib/mealIntake'
import { macrosOfGrams } from '@/lib/nutrition'
import { consumptionProposal, freshKey, mealUsage, withoutByEye, type ProposalLine } from './mealConsumption'

const view = buildDayView(dayData(), DAY)
const lunch = view.menu.find((entry) => entry.meal === 'lunch')!
const BOTH = ['u1', 'u2']

function item(extra: Partial<StockItem> = {}): StockItem {
  return {
    id: 's1',
    foodId: FOODS.pollo.id,
    dishId: null,
    location: 'fridge',
    openedOn: null,
    listWeek: null,
    createdAt: '2026-11-01T10:00:00Z',
    quantity: 500,
    ...extra,
  }
}

// Los gramos (o raciones) de un alimento en todas sus líneas; undefined si no sale.
function amount(lines: ProposalLine[], id: string): number | undefined {
  const mine = lines.filter((line) => ('foodId' in line.target ? line.target.foodId : line.target.dishId) === id)
  return mine.length === 0 ? undefined : mine.reduce((sum, line) => sum + line.quantity, 0)
}
const keys = (lines: ProposalLine[]) => lines.map((line) => line.key)

const mainsOf = (userId: string, foodId: string) =>
  view.people
    .find((person) => person.member.userId === userId)!
    .portions!.meals.lunch!.mains.filter((main) => main.foodId === foodId)
    .reduce((sum, main) => sum + main.grams, 0)

describe('lo añadido a una comida (fase 36 C)', () => {
  const shaky = [DANIEL_PROFILE, LAURA_PROFILE].map((profile) => ({ ...profile, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id }))
  const added = (extra: object) => ({ id: 'a1', date: DAY, meal: 'snack' as const, userId: 'u1', foodId: FOODS.huevo.id, grams: 120, kind: 'protein' as const, ...extra })
  const snack = (additions: ReturnType<typeof added>[], profiles = shaky) => {
    const day = buildDayView(dayData({ profiles, additions }), DAY)
    return { day, ...consumptionProposal({ meal: 'snack', view: day, eaters: BOTH, stock: [], batch: null, date: DAY, started: false }) }
  }

  it('un alimento añadido sale con dueño y papel «added»', () => {
    const line = snack([added({})]).lines.find((candidate) => candidate.key === `added:${FOODS.huevo.id}:u1`)
    expect(line).toMatchObject({ role: 'added', owner: 'u1', quantity: 120, diners: 1 })
  })

  it('lo añadido a otra comida no sale en esta', () => {
    expect(keys(snack([added({ meal: 'lunch' })]).lines)).not.toContain(`added:${FOODS.huevo.id}:u1`)
  })

  it('un batido añadido en la comida del comodín sustituye su dosis: una sola línea con el total', () => {
    const total = snack([]).day.people[0].portions!.shake!.grams + 30
    const { lines } = snack([added({ kind: 'shake', foodId: FOODS.whey.id, grams: total })])
    const shakes = lines.filter((line) => line.role === 'shake' && line.owner === 'u1')
    expect(shakes).toHaveLength(1)
    expect(shakes[0].quantity).toBe(total)
  })

  it('un batido añadido sin comodín sale como línea de batido con dueño', () => {
    const low = shaky.map((profile) => ({ ...profile, proteinGPerKg: 1.2 }))
    const { lines } = snack([added({ kind: 'shake', foodId: FOODS.whey.id, grams: 30 })], low)
    expect(lines.find((line) => line.key === `shake:${FOODS.whey.id}:u1`)).toMatchObject({ role: 'shake', quantity: 30 })
  })
})

describe('consumptionProposal', () => {
  it('cada persona tiene sus líneas, con su dueño y su papel', () => {
    const { lines, sharers } = consumptionProposal({ meal: 'lunch', view, eaters: BOTH, stock: [], batch: null, date: DAY, started: false })
    expect(keys(lines)).toContain(`main:${FOODS.pollo.id}:u1`)
    expect(keys(lines)).toContain(`fixed:${FOODS.zanahoria.id}:u2`)
    expect(lines.map((line) => line.owner)).toEqual([...lines.map((line) => line.owner)].sort())
    expect(lines.every((line) => line.owner !== null)).toBe(true)
    // Sin nada de olla, nadie come de ella.
    expect(sharers).toEqual([])
  })

  it('los principales y fijos de las dos suman lo de la comida', () => {
    const { lines, batch } = consumptionProposal({ meal: 'lunch', view, eaters: BOTH, stock: [], batch: null, date: DAY, started: false })
    expect(amount(lines, FOODS.pollo.id)).toBeCloseTo(mainsOf('u1', FOODS.pollo.id) + mainsOf('u2', FOODS.pollo.id), 0)
    // La zanahoria es un fijo por ración (80 g): cada comensal la suya; el aceite es básico y no sale.
    expect(amount(lines, FOODS.zanahoria.id)).toBe(160)
    expect(amount(lines, FOODS.aove.id)).toBeUndefined()
    expect(batch).toBeNull()
  })

  it('un fijo en unidad casera lleva su unidad junto a los gramos que descuenta', () => {
    const { lines } = consumptionProposal({ meal: 'lunch', view, eaters: BOTH, stock: [], batch: null, date: DAY, started: false })
    // La zanahoria va en «ud» (80 g) y no es unidad de ración ni de compra: el campo va en gramos
    // y la pista enseña la unidad, para contrastar lo echado con lo descontado (mejora 129).
    const carrot = lines.find((line) => line.key === `fixed:${FOODS.zanahoria.id}:u1`)
    expect(carrot).toMatchObject({ quantity: 80, fieldUnit: null, householdUnit: { name: 'ud', grams: 80 } })
    // Lo que ya va en gramos no gana una unidad inventada.
    const chicken = lines.find((line) => line.key === `main:${FOODS.pollo.id}:u1`)
    expect(chicken?.householdUnit).toBeNull()
  })

  it('cada línea de una persona cubre solo a esa persona', () => {
    const prepared = item({ id: 'p1', foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 3 })
    for (const stock of [[], [prepared]]) {
      const { lines } = consumptionProposal({ meal: 'lunch', view, eaters: BOTH, stock, batch: null, date: DAY, started: false })
      expect(lines.length).toBeGreaterThan(0)
      expect(lines.every((line) => line.diners === 1)).toBe(true)
    }
  })

  it('quien no tiene objetivo no tiene principales, pero sí sus fijos', () => {
    const onlyFirst = { ...view, people: view.people.map((p) => (p.member.userId === 'u2' ? { ...p, portions: null } : p)) }
    const { lines } = consumptionProposal({ meal: 'lunch', view: onlyFirst, eaters: BOTH, stock: [], batch: null, date: DAY, started: false })
    expect(keys(lines)).not.toContain(`main:${FOODS.pollo.id}:u2`)
    expect(keys(lines)).toContain(`fixed:${FOODS.zanahoria.id}:u2`)
  })

  it('un solo comensal: solo sus cantidades', () => {
    const { lines } = consumptionProposal({ meal: 'lunch', view, eaters: ['u2'], stock: [], batch: null, date: DAY, started: false })
    expect(lines.every((line) => line.diners === 1)).toBe(true)
    expect(amount(lines, FOODS.pollo.id)).toBeCloseTo(mainsOf('u2', FOODS.pollo.id), 0)
    expect(amount(lines, FOODS.zanahoria.id)).toBe(80)
  })

  it('nadie come: sin líneas', () => {
    expect(consumptionProposal({ meal: 'lunch', view, eaters: [], stock: [], batch: null, date: DAY, started: false })).toEqual({ lines: [], batch: null, sharers: [] })
  })

  it('un plato preparado que cubre la comida sustituye a sus ingredientes', () => {
    const prepared = item({ id: 'p1', foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 3 })
    const { lines } = consumptionProposal({ meal: 'lunch', view, eaters: BOTH, stock: [prepared], batch: null, date: DAY, started: false })
    expect(lines).toEqual(
      BOTH.map((owner) => ({
        key: `dish:${LENTEJAS_CON_POLLO.id}:${owner}`,
        target: { dishId: LENTEJAS_CON_POLLO.id },
        name: LENTEJAS_CON_POLLO.name,
        quantity: 1,
        unit: 'servings',
        hint: null,
        diners: 1,
        owner,
        role: 'dish',
      })),
    )
  })

  it('quien cambia algo del plato no gasta su ración preparada: salen sus ingredientes (#300)', () => {
    const prepared = item({ id: 'p1', foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 1 })
    const fresh = new Set([freshKey('u1', LENTEJAS_CON_POLLO.id)])
    const { lines } = consumptionProposal({ meal: 'lunch', view, eaters: BOTH, stock: [prepared], batch: null, date: DAY, started: false, fresh })
    // Con una sola ración, se la queda la otra persona.
    expect(lines.filter((line) => 'dishId' in line.target).map((line) => line.owner)).toEqual(['u2'])
    expect(lines.filter((line) => line.owner === 'u1').map((line) => ('foodId' in line.target ? line.target.foodId : null))).toContain(FOODS.lentejas.id)
  })

  it('un preparado insuficiente no cuenta', () => {
    const prepared = item({ id: 'p1', foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 1 })
    const { lines } = consumptionProposal({ meal: 'lunch', view, eaters: BOTH, stock: [prepared], batch: null, date: DAY, started: false })
    expect(lines.some((line) => 'foodId' in line.target)).toBe(true)
    expect(lines.some((line) => 'dishId' in line.target)).toBe(false)
  })

  it('el batido sale solo de quien lo tiene en esa comida', () => {
    const shakeOwner = view.people.find((person) => person.portions?.shake)
    const { lines } = consumptionProposal({ meal: 'lunch', view, eaters: BOTH, stock: [], batch: null, date: DAY, started: false })
    const whey = lines.find((line) => line.role === 'shake')
    if (shakeOwner?.portions?.shake?.meal === 'lunch') expect(whey).toBeDefined()
    else expect(whey).toBeUndefined()
  })

  describe('quien tenía la comida «Fuera» en el plan y la come en casa', () => {
    // Con tanta proteína por cubrir, el día pide batido (en la merienda).
    const profiles = [DANIEL_PROFILE, LAURA_PROFILE].map((profile) => ({
      ...profile,
      proteinGPerKg: 4,
      shakeEnabled: true,
      shakeFoodId: FOODS.whey.id,
    }))
    const awayFrom = (meal: 'lunch' | 'snack') => BOTH.map((userId) => ({ date: DAY, meal, userId }))

    it('la línea del batido es solo de quien lo toma', () => {
      const withOneShake = profiles.map((profile, index) => ({ ...profile, shakeEnabled: index === 0 }))
      const day = buildDayView(dayData({ profiles: withOneShake }), DAY)
      const entry = day.menu.find((candidate) => candidate.meal === 'snack')!
      const { lines } = consumptionProposal({ meal: entry.meal, view: day, eaters: BOTH, stock: [], batch: null, date: DAY, started: false })
      expect(keys(lines).filter((key) => key.startsWith('shake:'))).toEqual([`shake:${FOODS.whey.id}:u1`])
    })
    type Options = { meal?: 'lunch' | 'snack'; eaters?: string[]; cooking?: Parameters<typeof consumptionProposal>[0]['batch'] }
    const proposalWith = (away: ReturnType<typeof awayFrom>, { meal = 'lunch', eaters = BOTH, cooking = null }: Options = {}) => {
      const day = buildDayView(dayData({ profiles, plan: { personChoices: [], choices: [], away, batches: [] } }), DAY)
      const entry = day.menu.find((candidate) => candidate.meal === meal)!
      return consumptionProposal({ meal: entry.meal, view: day, eaters, stock: [], batch: cooking, date: DAY, started: false })
    }

    it('propone las mismas líneas que sin ausencias, con los principales', () => {
      const atHome = proposalWith([])
      expect(keys(atHome.lines)).toEqual(
        expect.arrayContaining([`main:${FOODS.lentejas.id}:u1`, `main:${FOODS.pollo.id}:u2`]),
      )
      expect(proposalWith(awayFrom('lunch'))).toEqual(atHome)
    })

    it('también el batido de esa comida', () => {
      const atHome = proposalWith([], { meal: 'snack' })
      expect(keys(atHome.lines)).toContain(`shake:${FOODS.whey.id}:u1`)
      expect(proposalWith(awayFrom('snack'), { meal: 'snack' })).toEqual(atHome)
    })

    it('también si solo una de las dos estaba fuera', () => {
      const away = [awayFrom('lunch')[1]]
      expect(proposalWith(away)).toEqual(proposalWith([]))
      expect(proposalWith(away, { eaters: ['u2'] })).toEqual(proposalWith([], { eaters: ['u2'] }))
    })

    it('en una tanda salen las mismas raciones y cantidades', () => {
      const cooking = {
        id: 'b1',
        dishId: LENTEJAS_CON_POLLO.id,
        cookOn: DAY,
        meals: [
          { date: DAY, meal: 'lunch' as const },
          { date: '2026-11-04', meal: 'lunch' as const },
        ],
      }
      const atHome = proposalWith([], { cooking: { ...cooking, away: [] } })
      expect(atHome.batch).toMatchObject({ servings: 4, leftovers: 2 })
      expect(proposalWith(awayFrom('lunch'), { cooking: { ...cooking, away: awayFrom('lunch') } })).toEqual(atHome)
    })
  })

  describe('tanda', () => {
    const next = (days: number) => `2026-11-0${3 + days}`
    const batch = (awayLast: boolean) => ({
      id: 'b1',
      dishId: LENTEJAS_CON_POLLO.id,
      cookOn: DAY,
      meals: [
        { date: DAY, meal: 'lunch' as const },
        { date: next(1), meal: 'lunch' as const },
        { date: next(2), meal: 'lunch' as const },
      ],
      away: awayLast ? [{ date: next(2), meal: 'lunch' as const, userId: 'u2' }] : [],
    })
    const twoMeals = { ...batch(false), meals: batch(false).meals.slice(0, 2) }
    type Extra = { eaters?: string[]; cooking?: BatchContext; started?: boolean; stock?: StockItem[] }
    const propose = ({ eaters = BOTH, cooking = batch(true), started = false, stock = [] }: Extra = {}) =>
      consumptionProposal({ meal: 'lunch', view, eaters, stock, batch: cooking, date: DAY, started })

    it('sugiere congelador con la misma frontera que «Plan»: cocinar lunes para jueves (regresión)', () => {
      const thursday = { date: next(3), meal: 'lunch' as const }
      const monday = { ...batch(false), meals: [...twoMeals.meals, thursday] }
      expect(propose({ cooking: monday }).batch?.suggested).toBe('freezer')
      // Cocinada un día antes de la primera comida, el miércoles ya es el tercer día.
      expect(propose({ cooking: { ...batch(false), cookOn: next(-1) } }).batch?.suggested).toBe('freezer')
      expect(propose({ cooking: batch(false) }).batch?.suggested).toBe('fridge')
    })

    it('la tanda entera sale de la olla y la comen quienes comen ahora', () => {
      const { lines, batch: cook, sharers } = propose()
      expect(cook).toMatchObject({ servings: 5, eaters: BOTH, eatenNow: 2, leftovers: 3, suggested: 'fridge' })
      expect(lines.every((line) => line.owner === null && line.role === 'cook' && line.diners === 2)).toBe(true)
      expect(amount(lines, FOODS.zanahoria.id)).toBe(400)
      const expected = mainsOf('u1', FOODS.pollo.id) * 3 + mainsOf('u2', FOODS.pollo.id) * 2
      expect(amount(lines, FOODS.pollo.id)).toBeCloseTo(expected, 0)
      expect(sharers).toEqual(BOTH)
    })

    it('comiendo una sola persona, se cocina también la ración de ahora de quien no ha confirmado', () => {
      const { lines, batch: cook, sharers } = propose({ eaters: ['u1'], cooking: twoMeals })
      expect(cook).toMatchObject({ servings: 4, eaters: ['u1'], eatenNow: 1, leftovers: 3 })
      // «Para quién» es quien come ahora, no las raciones que se guardan.
      expect(lines.every((line) => line.diners === 1)).toBe(true)
      expect(amount(lines, FOODS.zanahoria.id)).toBe(320)
      for (const food of [FOODS.pollo, FOODS.lentejas]) {
        expect(amount(lines, food.id)).toBeCloseTo((mainsOf('u1', food.id) + mainsOf('u2', food.id)) * 2, 0)
      }
      expect(sharers).toEqual(['u1'])
    })

    it('quien está fuera (o fuera de la tanda) ahora no tiene ración de hoy', () => {
      const away = [{ date: DAY, meal: 'lunch' as const, userId: 'u2' }]
      const { lines, batch: cook } = propose({ eaters: ['u1'], cooking: { ...twoMeals, away } })
      expect(cook).toMatchObject({ servings: 3, eatenNow: 1, leftovers: 2 })
      expect(amount(lines, FOODS.zanahoria.id)).toBe(240)
      for (const food of [FOODS.pollo, FOODS.lentejas]) {
        expect(amount(lines, food.id)).toBeCloseTo(mainsOf('u1', food.id) * 2 + mainsOf('u2', food.id), 0)
      }
    })

    it('quien la tenía «Fuera» hoy y la come cuenta con sus cantidades en casa', () => {
      const away = [{ date: DAY, meal: 'lunch' as const, userId: 'u2' }]
      const day = buildDayView(dayData({ plan: { personChoices: [], choices: [], away, batches: [] } }), DAY)
      const input = { meal: 'lunch' as const, eaters: BOTH, stock: [], batch: { ...twoMeals, away }, date: DAY, started: false }
      expect(consumptionProposal({ ...input, view: day })).toEqual(consumptionProposal({ ...input, view }))
    })

    it('quien cocina sin objetivo también queda como que comió de la olla', () => {
      // El plato sin fijos: de la olla solo salen las principales guardadas para la otra persona.
      const dish = view.catalog.dishes.get(LENTEJAS_CON_POLLO.id)!
      const mains = { ...dish, ingredients: dish.ingredients.filter((part) => part.role.startsWith('main_')) }
      const catalog = { ...view.catalog, dishes: new Map(view.catalog.dishes).set(dish.id, mains) }
      const people = view.people.map((p) => (p.member.userId === 'u1' ? { ...p, portions: null } : p))
      const noTarget = { ...view, catalog, people }
      const input = { meal: 'lunch' as const, view: noTarget, eaters: ['u1'], stock: [], batch: twoMeals, date: DAY }
      const { batch: cook, sharers } = consumptionProposal({ ...input, started: false })
      expect(cook?.eaters).toEqual(['u1'])
      expect(sharers).toEqual(['u1'])
    })

    it('con la olla ya empezada no se vuelve a cocinar: la ración sale de lo guardado', () => {
      const prepared = item({ id: 'p1', foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 3 })
      const { lines, batch: cook, sharers } = propose({ eaters: ['u2'], started: true, stock: [prepared] })
      expect(cook).toBeNull()
      expect(keys(lines)).toEqual([`dish:${LENTEJAS_CON_POLLO.id}:u2`])
      expect(sharers).toEqual(['u2'])
    })

    it('con la olla empezada y sin raciones guardadas salen sus ingredientes, sin tanda', () => {
      const { lines, batch: cook, sharers } = propose({ eaters: ['u2'], started: true })
      expect(cook).toBeNull()
      expect(lines.every((line) => line.owner === 'u2')).toBe(true)
      expect(amount(lines, FOODS.zanahoria.id)).toBe(80)
      expect(sharers).toEqual(['u2'])
    })

    it('sugiere el congelador si la última comida pasa de los días de nevera', () => {
      const long = { ...batch(false), meals: [{ date: DAY, meal: 'lunch' as const }, { date: '2026-11-10', meal: 'lunch' as const }] }
      expect(propose({ cooking: long }).batch?.suggested).toBe('freezer')
    })

    it('una tanda de una sola comida solo guarda sobras si falta alguien por comer', () => {
      const single = { ...batch(false), meals: [{ date: DAY, meal: 'lunch' as const }] }
      expect(propose({ cooking: single }).batch).toBeNull()
      expect(propose({ cooking: single, eaters: ['u1'] }).batch).toMatchObject({ servings: 2, leftovers: 1 })
    })

    it('una tanda de otro plato no cuenta', () => {
      const other = { ...batch(false), dishId: [...DISHES.keys()].find((id) => id !== LENTEJAS_CON_POLLO.id)! }
      expect(propose({ cooking: other }).batch).toBeNull()
    })
  })
})

describe('fijos «para varios días» (la olla)', () => {
  // La zanahoria de las lentejas pasa a ser de la olla: 80 g en total, no por ración.
  const potView = buildDayView(
    dayData({
      dishes: dayData().dishes.map((dish) => ({
        ...dish,
        ingredients: dish.ingredients.map((part) =>
          part.foodId === FOODS.zanahoria.id ? { ...part, basis: 'batch' as const } : part,
        ),
      })),
    }),
    DAY,
  )
  const propose = (eaters: string[], started: boolean) =>
    consumptionProposal({ meal: 'lunch', view: potView, eaters, stock: [], batch: null, date: DAY, started })

  it('salen una vez, sin dueño, y quien come queda como que comió de ella', () => {
    const { lines, sharers } = propose(['u1'], false)
    expect(lines.find((line) => line.key === `fixed:${FOODS.zanahoria.id}:meal`)).toMatchObject({ quantity: 80, owner: null })
    expect(sharers).toEqual(['u1'])
  })

  it('con la olla empezada no vuelven a salir, pero quien come también es de ella', () => {
    const { lines, sharers } = propose(['u2'], true)
    expect(amount(lines, FOODS.zanahoria.id)).toBeUndefined()
    expect(sharers).toEqual(['u2'])
  })
})

describe('mealUsage', () => {
  it('suma los gramos de cada alimento de quienes no están fuera', () => {
    const usage = mealUsage(lunch, view, DAY)
    expect(usage.get(FOODS.zanahoria.id)).toBe(160)
    expect(usage.has(FOODS.aove.id)).toBe(false)
    const people = view.people.map((p) => (p.member.userId === 'u2' ? { ...p, awayMeals: ['lunch' as const] } : p))
    expect(mealUsage(lunch, { ...view, people }, DAY).get(FOODS.zanahoria.id)).toBe(80)
  })

  it('con `onlyPending` no cuenta a quien ya tiene registro: lo suyo ya salió del stock', () => {
    const logged = (userId: string) => ({ userId, status: 'eaten' as const, awaySize: null, macros: null })
    const confirmed = (...ids: string[]) => ({
      ...view,
      confirmations: [{ date: DAY, meal: 'lunch' as const, missing: [], logs: ids.map(logged) }],
    })

    expect(mealUsage(lunch, confirmed('u1'), DAY, { onlyPending: true }).get(FOODS.zanahoria.id)).toBe(80)
    expect(mealUsage(lunch, confirmed('u1', 'u2'), DAY, { onlyPending: true }).has(FOODS.zanahoria.id)).toBe(false)
    expect(mealUsage(lunch, confirmed('u1'), DAY).get(FOODS.zanahoria.id)).toBe(160)
  })

  it('con raciones preparadas para todos no usa los ingredientes', () => {
    const prepared = item({ id: 'p1', foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 3 })
    expect(mealUsage(lunch, { ...view, stock: [prepared] }, DAY).has(FOODS.zanahoria.id)).toBe(false)
  })
})

// El catálogo de la vista con algunos alimentos «a ojo».
function byEyeView(modes: Record<string, 'by_pack' | 'presence'>) {
  const foods = new Map(
    [...view.catalog.foods].map(([id, food]) => [id, modes[id] ? { ...food, stockMode: modes[id] } : food] as const),
  )
  return { ...view, catalog: { ...view.catalog, foods } }
}

describe('alimentos «a ojo»', () => {
  const eye = byEyeView({ [FOODS.pollo.id]: 'by_pack', [FOODS.zanahoria.id]: 'presence' })

  it('no salen en la propuesta, ni como principales ni como fijos; los que se pesan sí', () => {
    const { lines } = consumptionProposal({ meal: 'lunch', view: eye, eaters: BOTH, stock: [], batch: null, date: DAY, started: false })
    expect(amount(lines, FOODS.pollo.id)).toBeUndefined()
    expect(amount(lines, FOODS.zanahoria.id)).toBeUndefined()
    expect(amount(lines, FOODS.lentejas.id)).toBeGreaterThan(0)
  })

  it('withoutByEye quita sus salidas y deja los platos y lo que se pesa', () => {
    const lines = [
      { foodId: FOODS.pollo.id, quantity: 100 },
      { foodId: FOODS.zanahoria.id, quantity: 80 },
      { foodId: FOODS.lentejas.id, quantity: 60 },
      { dishId: LENTEJAS_CON_POLLO.id, quantity: 1 },
    ]
    expect(withoutByEye(lines, eye.catalog)).toEqual([lines[2], lines[3]])
  })
})

describe('el batido sustituye a la comida (fase 36 H)', () => {
  const replacing = [DANIEL_PROFILE, LAURA_PROFILE].map((profile, index) => ({
    ...profile,
    proteinGPerKg: 4,
    shakeEnabled: true,
    shakeFoodId: FOODS.whey.id,
    shakeReplacesMeal: index === 0,
  }))
  const added = { id: 'a1', date: DAY, meal: 'snack' as const, userId: 'u1', foodId: FOODS.whey.id, grams: 45, kind: 'shake' as const }
  const proposal = (additions: Array<typeof added> = []) => {
    const day = buildDayView(dayData({ profiles: replacing, additions }), DAY)
    return { day, ...consumptionProposal({ meal: 'snack', view: day, eaters: BOTH, stock: [], batch: null, date: DAY, started: false }) }
  }
  const yogurOf = (lines: ProposalLine[], owner: string) =>
    lines.find((line) => 'foodId' in line.target && line.target.foodId === FOODS.yogur.id && line.owner === owner)

  it('quien lo activa no gasta lo fijo de la comida: solo el batido; el otro sigue igual', () => {
    const { lines } = proposal()
    expect(lines.find((line) => line.key === `shake:${FOODS.whey.id}:u1`)).toBeDefined()
    expect(yogurOf(lines, 'u1')).toBeUndefined()
    expect(yogurOf(lines, 'u2')).toBeDefined()
  })

  it('un batido añadido en esa comida también la sustituye, con sus gramos', () => {
    const { lines, day } = proposal([added])
    const shake = lines.find((line) => line.role === 'shake' && line.owner === 'u1')
    expect(shake?.quantity).toBe(45)
    // El batido se escribe en gramos aunque 45 g sean justo cacito y medio.
    expect(shake?.fieldUnit).toBeNull()
    expect(shake?.hint).toBeNull()
    expect(yogurOf(lines, 'u1')).toBeUndefined()
    expect(day.people[0].portions!.meals.snack!.replacedByShake).toBe(true)
  })

  it('los macros planificados de la comida son solo los del batido', () => {
    const { day } = proposal()
    const [daniel, laura] = day.people
    const grams = daniel.portions!.shake!.grams
    expect(plannedMealMacros(daniel, 'snack', daniel.menu)).toEqual(macrosOfGrams(FOODS.whey, grams))
    expect(plannedMealMacros(laura, 'snack', laura.menu)!.kcal).toBeGreaterThan(0)
  })

  it('un día sin batido no quita la comida', () => {
    const low = replacing.map((profile) => ({ ...profile, proteinGPerKg: 1.2 }))
    const day = buildDayView(dayData({ profiles: low }), DAY)
    const { lines } = consumptionProposal({ meal: 'snack', view: day, eaters: BOTH, stock: [], batch: null, date: DAY, started: false })
    expect(day.people[0].portions!.shake).toBeNull()
    expect(yogurOf(lines, 'u1')).toBeDefined()
  })

  it('quien tenía la comida fuera y la come en casa también la sustituye, y su menú lo refleja', () => {
    const away = dayData({
      profiles: replacing,
      plan: { personChoices: [], choices: [], away: [{ date: DAY, meal: 'snack', userId: 'u1' }], batches: [] },
    })
    const day = buildDayView(away, DAY)
    const home = eatingAtHome(day, day.people[0], 'snack')
    expect(home.portions!.meals.snack!.replacedByShake).toBe(true)
    expect(home.menu.find((entry) => entry.meal === 'snack')!.option!.items).toEqual([])
  })
})

describe('batido añadido con la comida fuera en el plan (fase 36 H)', () => {
  it('al comerla en casa no cuenta dos veces el batido añadido', () => {
    const profiles = [
      { ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeReplacesMeal: true },
      LAURA_PROFILE,
    ]
    const day = buildDayView(
      dayData({
        profiles,
        additions: [{ id: 'a1', date: DAY, meal: 'snack', userId: 'u1', foodId: FOODS.whey.id, grams: 45, kind: 'shake' }],
        plan: { personChoices: [], choices: [], away: [{ date: DAY, meal: 'snack', userId: 'u1' }], batches: [] },
      }),
      DAY,
    )
    const home = eatingAtHome(day, day.people[0], 'snack')
    const macros = plannedMealMacros(home, 'snack', home.menu)!
    expect(macros.kcal).toBeCloseTo(macrosOfGrams(FOODS.whey, 45).kcal, 5)
    expect(macros.protein).toBeCloseTo(macrosOfGrams(FOODS.whey, 45).protein, 5)
  })
})

describe('subir el batido con la comida sustituida (fase 36 H)', () => {
  const profiles = (grams: number) => [
    { ...DANIEL_PROFILE, proteinGPerKg: grams, shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeReplacesMeal: true },
    LAURA_PROFILE,
  ]
  const protein = (day: ReturnType<typeof buildDayView>) =>
    (['breakfast', 'lunch', 'snack', 'dinner'] as const).reduce(
      (sum, meal) => sum + (plannedMealMacros(day.people[0], meal, day.menu)?.protein ?? 0),
      0,
    )
  const added = (grams: number) => ({ id: 'a1', date: DAY, meal: 'snack' as const, userId: 'u1', foodId: FOODS.whey.id, grams, kind: 'shake' as const })

  it('subir la dosis suma a la proteína del día justo la diferencia', () => {
    const before = buildDayView(dayData({ profiles: profiles(4) }), DAY)
    const grams = before.people[0].portions!.shake!.grams
    const after = buildDayView(dayData({ profiles: profiles(4), additions: [added(grams + 30)] }), DAY)
    expect(protein(after) - protein(before)).toBeCloseTo(macrosOfGrams(FOODS.whey, 30).protein, 5)
  })

  it('añadir un batido a un día que no lo pedía sube la proteína', () => {
    const before = buildDayView(dayData({ profiles: profiles(1.2) }), DAY)
    const after = buildDayView(dayData({ profiles: profiles(1.2), additions: [added(30)] }), DAY)
    expect(before.people[0].portions!.shake).toBeNull()
    expect(protein(after)).toBeGreaterThan(protein(before))
  })
})

describe('equivalente aceptado (mejora 87)', () => {
  const chicken2 = { ...FOODS.pollo, id: 'pollo-congelado', name: 'Pollo congelado' }
  const swapView = {
    ...view,
    catalog: { ...view.catalog, foods: new Map([...view.catalog.foods, [chicken2.id, chicken2]]) },
    swaps: new Map([[FOODS.pollo.id, chicken2.id]]),
  }
  const propose = (quantity: number) =>
    consumptionProposal({ meal: 'lunch', view: swapView, eaters: ['u1'], stock: [item({ foodId: chicken2.id, quantity })], batch: null, date: DAY, started: false }).lines
  const wanted = Math.round(mainsOf('u1', FOODS.pollo.id) * 10) / 10

  it('sale del equivalente lo que alcanza y el resto de lo que pide la dieta', () => {
    expect(amount(propose(1000), chicken2.id)).toBeCloseTo(wanted, 0)
    expect(amount(propose(1000), FOODS.pollo.id)).toBeUndefined()
    expect(amount(propose(10), chicken2.id)).toBe(10)
    expect(amount(propose(10), FOODS.pollo.id)).toBeCloseTo(wanted - 10, 0)
    expect(amount(propose(0), chicken2.id)).toBeUndefined()
  })
})

describe('sueltos «a gusto» (issues 290 y 356)', () => {
  // La merienda del caso real: queso y avena «a gusto» (sin cantidad ni papel) y cacao con gramos.
  const queso = makeFood('f-queso-fresco', 'Queso fresco 0 %', 45, 8, 3, 0.2, { category: 'protein' })
  const cacao = makeFood('f-cacao', 'Cacao puro', 228, 20, 12, 11, { category: 'other' })
  const avena = makeFood('f-avena', 'Copos de avena', 370, 13, 60, 7, { category: 'carb' })
  const snack = option('Queso con cacao y avena', [foodItem(queso, null), foodItem(cacao, 10), foodItem(avena, null)])

  const dayWith = (meal: 'snack' | 'lunch', items: typeof snack) => {
    const base = dayData()
    const diet = base.dietsById.get('d1')!
    const withFoods = { ...diet, slots: [...diet.slots.filter((item) => item.meal !== meal), slot(meal, [items])] }
    return buildDayView(
      dayData({
        foods: [...Object.values(FOODS), queso, cacao, avena],
        diets: [withFoods],
        dietsById: new Map([[withFoods.id, withFoods]]),
      }),
      DAY,
    )
  }
  const propose = (meal: 'snack' | 'lunch', items: typeof snack) =>
    consumptionProposal({ meal, view: dayWith(meal, items), eaters: BOTH, stock: [], batch: null, date: DAY, started: false }).lines

  it('lo «a gusto» sale con sus gramos estimados y lo que lleva gramos, con los suyos, por persona', () => {
    const lines = propose('snack', snack)
    for (const userId of BOTH) {
      expect(lines.find((line) => line.key === `fixed:${queso.id}:${userId}`)).toMatchObject({
        quantity: 100,
        role: 'fixed',
        owner: userId,
        loose: true,
        estimated: true,
      })
      expect(lines.find((line) => line.key === `fixed:${cacao.id}:${userId}`)).toMatchObject({ quantity: 10, loose: true })
      expect(lines.find((line) => line.key === `fixed:${cacao.id}:${userId}`)?.estimated).toBeUndefined()
      expect(lines.find((line) => line.key === `fixed:${avena.id}:${userId}`)).toMatchObject({
        quantity: 40,
        loose: true,
        estimated: true,
      })
    }
  })

  it('con un plato al lado, el suelto «a gusto» también sale y se corrige en la tarjeta de su persona (issue 356)', () => {
    const withDish = option('Lentejas con cacao', [dishItem(LENTEJAS_CON_POLLO), foodItem(queso, null), foodItem(cacao, 10)])
    const lines = propose('lunch', withDish)
    expect(lines.find((line) => line.key === `fixed:${queso.id}:u1`)).toMatchObject({ quantity: 100, loose: true, estimated: true })
    expect(lines.find((line) => line.key === `fixed:${cacao.id}:u1`)).toMatchObject({ quantity: 10, loose: true })
  })

})
