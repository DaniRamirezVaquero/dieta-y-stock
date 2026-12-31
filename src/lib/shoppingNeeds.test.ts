import { describe, expect, it } from 'vitest'
import { dayData, DAY, DANIEL_PROFILE, LAURA_PROFILE } from '@/test/dayData'
import {
  FOODS,
  LENTEJAS_CON_POLLO,
  SALMON_CON_PATATA,
  dishItem,
  foodItem,
  ingredient,
  main,
  makeDiet,
  makeFood,
  makeDish,
  option,
  slot,
} from '@/test/dayFixtures'
import { buildDayView } from './dayView'
import type { MealLog } from './mealLogs'
import type { CookingBatch } from './planResolve'
import { computeNeeds } from './shoppingNeeds'
import type { DayData } from './today'

const view = (data: DayData = dayData(), date = DAY) => ({ date, view: buildDayView(data, date) })
const compute = (days: Array<{ date: string; view: ReturnType<typeof buildDayView> }>, extra = {}) =>
  computeNeeds({ days, batches: [], prepared: new Map(), today: '2026-11-01', ...extra })
const grams = (result: ReturnType<typeof computeNeeds>, foodId: string) => result.needs.get(foodId)?.grams

describe('computeNeeds', () => {
  it('suma los principales de las dos personas', () => {
    const day = view()
    const result = compute([day])
    const expected = day.view.people.reduce(
      (sum, person) =>
        sum + (person.portions?.meals.lunch?.mains.find((item) => item.foodId === FOODS.pollo.id)?.grams ?? 0),
      0,
    )
    expect(expected).toBeGreaterThan(0)
    expect(grams(result, FOODS.pollo.id)).toBe(expected)
    expect(result.peopleWithoutTarget).toEqual([])
  })

  it('los fijos por ración se multiplican por los comensales y los básicos no entran', () => {
    const result = compute([view()])
    expect(grams(result, FOODS.zanahoria.id)).toBe(160)
    expect(result.needs.has(FOODS.aove.id)).toBe(false)
    expect(grams(result, FOODS.yogur.id)).toBe(250)
  })

  it('quien come fuera quita su parte y los fijos se cuentan solo para quien come', () => {
    const away = dayData({ plan: { personChoices: [], choices: [],away: [{ date: DAY, meal: 'lunch', userId: 'u2' }], batches: [] } })
    const full = compute([view()])
    const result = compute([view(away)])
    expect(grams(result, FOODS.zanahoria.id)).toBe(80)
    expect(grams(result, FOODS.pollo.id)).toBeLessThan(grams(full, FOODS.pollo.id) as number)
  })

  it('una ausencia de rango (las cinco comidas de las dos personas) deja el día sin necesidades', () => {
    const meals = ['breakfast', 'mid_morning', 'lunch', 'snack', 'dinner'] as const
    const away = meals.flatMap((meal) => ['u1', 'u2'].map((userId) => ({ date: DAY, meal, userId })))
    const result = compute([view(dayData({ plan: { personChoices: [], choices: [],away, batches: [] } }))])
    expect(grams(result, FOODS.pollo.id) ?? 0).toBe(0)
    expect(grams(result, FOODS.yogur.id) ?? 0).toBe(0)
    expect(grams(result, FOODS.zanahoria.id) ?? 0).toBe(0)
  })

  describe('comidas ya apuntadas', () => {
    const lunchLogged = (userIds: string[], date = DAY, extra: Partial<MealLog> = {}) =>
      dayData({
        confirmations: [
          {
            date,
            meal: 'lunch',
            missing: [],
            logs: userIds.map((userId) => ({ userId, status: 'eaten', awaySize: null, macros: null, ...extra })),
          },
        ],
      })

    it('una comida apuntada por todos ya salió del stock y no se vuelve a pedir', () => {
      const result = compute([view(lunchLogged(['u1', 'u2']))])
      expect(result.needs.has(FOODS.pollo.id)).toBe(false)
      expect(result.needs.has(FOODS.zanahoria.id)).toBe(false)
      // El resto del día sigue pendiente.
      expect(grams(result, FOODS.yogur.id)).toBe(250)
    })

    it('si solo la ha apuntado una persona, se pide lo de la otra', () => {
      const onlyOther = dayData({ plan: { personChoices: [], choices: [], away: [{ date: DAY, meal: 'lunch', userId: 'u1' }], batches: [] } })
      const result = compute([view(lunchLogged(['u1']))])
      expect(grams(result, FOODS.zanahoria.id)).toBe(80)
      expect(grams(result, FOODS.pollo.id)).toBe(grams(compute([view(onlyOther)]), FOODS.pollo.id))
    })

    it('el registro de otro día no quita nada', () => {
      const result = compute([view(lunchLogged(['u1', 'u2'], '2026-10-01'))])
      expect(grams(result, FOODS.zanahoria.id)).toBe(160)
    })

    it('si alguien ya sacó la olla, no se vuelve a pedir para quien falta', () => {
      const dish = makeDish('d-olla', 'Guiso', [
        main(FOODS.pollo, 'main_protein'),
        ingredient(FOODS.zanahoria, { role: 'peripheral', amount: 160, unitGrams: 1, unitName: 'g', basis: 'batch' }),
      ])
      const diet = makeDiet('d7', '2026-10-26', [slot('lunch', [option('Guiso', [dishItem(dish)])])])
      const base = lunchLogged(['u1'], DAY, { fromPot: true })
      const result = compute([view({ ...base, diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes: [dish] })])
      expect(result.needs.has(FOODS.zanahoria.id)).toBe(false)
      expect(grams(result, FOODS.pollo.id)).toBeGreaterThan(0)
    })

    it('la olla ya sacada de un plato no quita la del plato distinto que come la otra persona', () => {
      const potDish = (id: string, food: typeof FOODS.zanahoria) =>
        makeDish(id, id, [
          main(FOODS.pollo, 'main_protein'),
          ingredient(food, { role: 'peripheral', amount: 160, unitGrams: 1, unitName: 'g', basis: 'batch' }),
        ])
      const house = potDish('d-casa', FOODS.zanahoria)
      const own = potDish('d-propia', FOODS.huevo)
      const ownOption = option('Propia', [dishItem(own)])
      const diet = makeDiet('d6', '2026-10-26', [slot('lunch', [option('Casa', [dishItem(house)]), ownOption])])
      const base = lunchLogged(['u1'], DAY, { fromPot: true })
      const result = compute([
        view({
          ...base,
          diets: [diet],
          dietsById: new Map([[diet.id, diet]]),
          dishes: [house, own],
          plan: { choices: [], away: [], batches: [], personChoices: [{ date: DAY, meal: 'lunch', userId: 'u2', optionId: ownOption.id }] },
        }),
      ])
      expect(grams(result, FOODS.huevo.id)).toBe(160)
      expect(result.needs.has(FOODS.zanahoria.id)).toBe(false)
    })
  })

  it('«a gusto» (sin cantidad) no suma gramos', () => {
    const dish = makeDish('d-sal', 'Sal', [main(FOODS.pollo, 'main_protein'), ingredient(FOODS.huevo)])
    const diet = makeDiet('d9', '2026-10-26', [slot('lunch', [option('Sal', [dishItem(dish)])])])
    const result = compute([view(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes: [dish] }))])
    expect(result.needs.get(FOODS.huevo.id)).toMatchObject({ grams: 0, toTaste: true })
  })

  it('un suelto «a gusto» se pide por su ración estimada, la que se descuenta al confirmar (issue 356)', () => {
    const queso = makeFood('f-queso-fresco', 'Queso fresco 0 %', 45, 8, 3, 0.2, { category: 'protein' })
    const fruta = makeFood('f-fruta', 'Fruta', 50, 0.5, 12, 0, { category: 'other' })
    const diet = makeDiet('d9', '2026-10-26', [slot('snack', [option('Queso', [foodItem(queso, null), foodItem(fruta, null)])])])
    const data = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) })
    const result = compute([view({ ...data, foods: [...data.foods, queso, fruta] })])
    // 100 g por persona; sin estimación (fruta) sigue sin cantidad.
    expect(result.needs.get(queso.id)).toMatchObject({ grams: 200, scalableGrams: 0, toTaste: false })
    expect(result.needs.get(fruta.id)).toMatchObject({ grams: 0, toTaste: true })
  })

  describe('básicos', () => {
    const vino = makeFood('f-vino', 'Vino blanco', 80, 0, 2.6, 0, { category: 'other', location: 'fridge' })
    const albahaca = makeFood('f-albahaca', 'Albahaca', 23, 3, 3, 0.6, { category: 'other', isStaple: true })
    const needsFor = (ingredients: ReturnType<typeof ingredient>[]) => {
      const dish = makeDish('d-vino', 'Pollo al vino', [main(FOODS.pollo, 'main_protein'), ...ingredients])
      const diet = makeDiet('d9', '2026-10-26', [slot('lunch', [option('Pollo', [dishItem(dish)])])])
      const data = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes: [dish] })
      return compute([view({ ...data, foods: [...data.foods, vino, albahaca] })])
    }

    it('un básico del plato que no es de despensa entra sin cantidad, aunque el plato diga cuánto', () => {
      const result = needsFor([ingredient(vino, { role: 'staple', amount: 100 })])
      expect(result.needs.get(vino.id)).toMatchObject({ grams: 0, toTaste: true })
    })

    it('un alimento marcado como básico de despensa nunca entra, aunque el plato lo pida con cantidad', () => {
      const result = needsFor([
        ingredient(albahaca, { role: 'peripheral', amount: 5, unitGrams: 1 }),
        ingredient(FOODS.aove, { role: 'staple', amount: 10 }),
      ])
      expect(result.needs.has(albahaca.id)).toBe(false)
      expect(result.needs.has(FOODS.aove.id)).toBe(false)
    })
  })

  it('el batido lleva su nota', () => {
    const data = dayData()
    const day = view(data)
    const shakers = day.view.people.filter((person) => person.portions?.shake)
    const result = compute([day])
    if (shakers.length > 0) expect(result.needs.get(shakers[0].portions!.shake!.foodId)?.notes).toContain('shake')
    else expect(result.needs.has(FOODS.whey.id)).toBe(false)
  })

  describe('por semana', () => {
    const lunchDish = makeDish('d-bat2', 'Guiso 2', [
      main(FOODS.pollo, 'main_protein'),
      ingredient(FOODS.zanahoria, { role: 'peripheral', amount: 160, unitGrams: 1, unitName: 'g', basis: 'batch' }),
    ])
    const diet = makeDiet('d8', '2026-10-26', [slot('lunch', [option('Guiso 2', [dishItem(lunchDish)])])])
    const data = (batches: CookingBatch[]) =>
      dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes: [lunchDish], plan: { personChoices: [], choices: [],away: [], batches } })
    const days = (dates: string[], batches: CookingBatch[] = []) => dates.map((date) => view(data(batches), date))

    it('reparte lo necesario por lunes y guarda el primer día de cada semana y del total', () => {
      const result = compute(days(['2026-11-03', '2026-11-04', '2026-11-10']))
      const week1 = result.byWeek.get('2026-11-02')?.get(FOODS.pollo.id)
      const week2 = result.byWeek.get('2026-11-09')?.get(FOODS.pollo.id)
      expect(week1?.firstDate).toBe('2026-11-03')
      expect(week2?.firstDate).toBe('2026-11-10')
      expect((week1?.grams ?? 0) + (week2?.grams ?? 0)).toBeCloseTo(grams(result, FOODS.pollo.id) as number)
      expect(result.needs.get(FOODS.pollo.id)?.firstDate).toBe('2026-11-03')
    })

    it('el fijo de una tanda que cruza semanas se cuenta una vez, en la primera semana', () => {
      const batch: CookingBatch = {
        id: 'b9',
        dishId: lunchDish.id,
        cookOn: '2026-11-08',
        meals: [{ date: '2026-11-08', meal: 'lunch' }, { date: '2026-11-09', meal: 'lunch' }],
      }
      const result = compute(days(['2026-11-08', '2026-11-09'], [batch]), { batches: [batch] })
      expect(grams(result, FOODS.zanahoria.id)).toBe(160)
      expect(result.byWeek.get('2026-11-02')?.get(FOODS.zanahoria.id)?.grams).toBe(160)
      expect(result.byWeek.get('2026-11-09')?.get(FOODS.zanahoria.id)).toBeUndefined()
    })

    it('una tanda que se come la semana siguiente se compra entera para el día de cocinar', () => {
      const batch: CookingBatch = {
        id: 'b9',
        dishId: lunchDish.id,
        cookOn: '2026-11-08',
        meals: [{ date: '2026-11-08', meal: 'lunch' }, { date: '2026-11-09', meal: 'lunch' }],
      }
      const both = days(['2026-11-08', '2026-11-09'], [batch])
      const whole = compute(both, { batches: [batch], until: '2026-11-08' })
      expect(grams(whole, FOODS.pollo.id)).toBeCloseTo(2 * (grams(compute([both[0]]), FOODS.pollo.id) as number))
      expect(whole.byWeek.get('2026-11-09')).toBeUndefined()
      // Y la semana siguiente ya no lo vuelve a pedir.
      expect(grams(compute([both[1]], { batches: [batch], from: '2026-11-09' }), FOODS.pollo.id) ?? 0).toBe(0)
    })

    it('una olla ya cocinada no se vuelve a pedir por las comidas de la semana siguiente', () => {
      const batch: CookingBatch = {
        id: 'b9',
        dishId: lunchDish.id,
        cookOn: '2026-11-08',
        meals: [{ date: '2026-11-08', meal: 'lunch' }, { date: '2026-11-09', meal: 'lunch' }],
      }
      const both = days(['2026-11-08', '2026-11-09'], [batch])
      const cooked = compute([both[1]], { batches: [batch], from: '2026-11-08', until: '2026-11-08', prepared: new Map([[lunchDish.id, 2]]) })
      expect(grams(cooked, FOODS.pollo.id) ?? 0).toBe(0)
      expect(cooked.coveredMeals).toEqual([])
    })

    it('lo añadido a una comida también se pide', () => {
      const additions = [{ id: 'a1', date: DAY, meal: 'lunch' as const, userId: 'u1', foodId: FOODS.pan.id, grams: 100, kind: 'protein' as const }]
      expect(grams(compute([view(dayData({ additions }))]), FOODS.pan.id)).toBe((grams(compute([view()]), FOODS.pan.id) ?? 0) + 100)
    })

    it('un plato preparado cubre solo las comidas que alcanza, también entre semanas', () => {
      const result = compute(days(['2026-11-06', '2026-11-09']), { prepared: new Map([[lunchDish.id, 2]]) })
      expect(result.coveredMeals).toHaveLength(1)
      expect(result.byWeek.get('2026-11-02')).toBeUndefined()
      expect(result.byWeek.get('2026-11-09')?.get(FOODS.pollo.id)?.grams).toBeGreaterThan(0)
    })
  })

  describe('tandas', () => {
    const zanahoriaBatch = ingredient(FOODS.zanahoria, {
      role: 'peripheral',
      amount: 160,
      unitGrams: 1,
      unitName: 'g',
      basis: 'batch',
    })
    const dish = makeDish('d-bat', 'Guiso', [main(FOODS.pollo, 'main_protein'), main(FOODS.arroz, 'main_carb'), zanahoriaBatch])
    const dates = ['2026-11-02', '2026-11-03', '2026-11-04']
    const diet = makeDiet('d8', '2026-10-26', [slot('lunch', [option('Guiso', [dishItem(dish)])])])
    const data = (batches: CookingBatch[]) =>
      dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes: [dish], plan: { personChoices: [], choices: [],away: [], batches } })
    const days = (batches: CookingBatch[]) => dates.map((date) => view(data(batches), date))

    it('el fijo por tanda cuenta una vez en una tanda de tres comidas', () => {
      const batch: CookingBatch = { id: 'b1', dishId: dish.id, cookOn: dates[0], meals: dates.map((date) => ({ date, meal: 'lunch' })) }
      const result = compute(days([batch]), { batches: [batch] })
      expect(grams(result, FOODS.zanahoria.id)).toBe(160)
      expect(result.needs.get(FOODS.zanahoria.id)?.notes).toContain('batch')
    })

    it('una tanda cocinada ayer no vuelve a la lista: ni su fijo ni las principales de sus comidas', () => {
      const batch: CookingBatch = { id: 'b1', dishId: dish.id, cookOn: '2026-11-01', meals: dates.map((date) => ({ date, meal: 'lunch' })) }
      const result = compute(days([batch]), { batches: [batch], today: '2026-11-02' })
      expect(result.needs.has(FOODS.zanahoria.id)).toBe(false)
      expect(result.needs.has(FOODS.pollo.id)).toBe(false)
      expect(result.needs.has(FOODS.arroz.id)).toBe(false)
    })

    it('una tanda que se cocina hoy sí cuenta', () => {
      const batch: CookingBatch = { id: 'b1', dishId: dish.id, cookOn: '2026-11-02', meals: dates.map((date) => ({ date, meal: 'lunch' })) }
      const result = compute(days([batch]), { batches: [batch], today: '2026-11-02' })
      expect(grams(result, FOODS.zanahoria.id)).toBe(160)
      expect(grams(result, FOODS.pollo.id)).toBeGreaterThan(0)
      expect(result.needs.get(FOODS.pollo.id)?.notes).toContain('batch')
    })

    it('sin tanda cuenta una vez por comida', () => {
      expect(grams(compute(days([])), FOODS.zanahoria.id)).toBe(480)
    })
  })

  describe('scalableGrams (lo que lleva margen)', () => {
    const scalable = (result: ReturnType<typeof computeNeeds>, foodId: string) => result.needs.get(foodId)?.scalableGrams

    it('las principales son todo su peso escalable y los fijos por ración no', () => {
      const result = compute([view()])
      expect(scalable(result, FOODS.pollo.id)).toBe(grams(result, FOODS.pollo.id))
      expect(grams(result, FOODS.zanahoria.id)).toBe(160)
      expect(scalable(result, FOODS.zanahoria.id)).toBe(0)
      expect(scalable(result, FOODS.yogur.id)).toBe(0)
    })

    it('el batido no lleva margen', () => {
      const shakers = view().view.people.filter((person) => person.portions?.shake)
      const result = compute([view()])
      for (const person of shakers) {
        const foodId = person.portions!.shake!.foodId
        const mains = view().view.people.reduce(
          (sum, other) =>
            sum + Object.values(other.portions?.meals ?? {}).flatMap((meal) => meal?.mains ?? []).filter((m) => m.foodId === foodId).reduce((acc, m) => acc + m.grams, 0),
          0,
        )
        expect(scalable(result, foodId)).toBe(mains)
        expect(scalable(result, foodId)).toBeLessThan(grams(result, foodId) as number)
      }
    })

    it('un alimento principal y fijo a la vez solo suma como escalable la parte de principal', () => {
      const extra = ingredient(FOODS.pollo, { role: 'peripheral', amount: 50, unitGrams: 1, unitName: 'g' })
      const dish = makeDish('d-mix', 'Pollo doble', [main(FOODS.pollo, 'main_protein'), extra])
      const diet = makeDiet('d9', '2026-10-26', [slot('lunch', [option('Pollo', [dishItem(dish)])])])
      const result = compute([view(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes: [dish] }))])
      const total = grams(result, FOODS.pollo.id) as number
      const mains = scalable(result, FOODS.pollo.id) as number
      expect(mains).toBeGreaterThan(0)
      expect(total - mains).toBe(100)
    })

    it('«a gusto» no tiene parte escalable', () => {
      const dish = makeDish('d-sal', 'Sal', [main(FOODS.pollo, 'main_protein'), ingredient(FOODS.huevo)])
      const diet = makeDiet('d9', '2026-10-26', [slot('lunch', [option('Sal', [dishItem(dish)])])])
      const result = compute([view(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes: [dish] }))])
      expect(scalable(result, FOODS.huevo.id)).toBe(0)
    })

    it('una tanda aún no cocinada lleva margen en sus principales, pero no en su fijo de tanda', () => {
      const batchDish = makeDish('d-bat', 'Guiso', [
        main(FOODS.pollo, 'main_protein'),
        ingredient(FOODS.zanahoria, { role: 'peripheral', amount: 160, unitGrams: 1, unitName: 'g', basis: 'batch' }),
      ])
      const diet = makeDiet('d8', '2026-10-26', [slot('lunch', [option('Guiso', [dishItem(batchDish)])])])
      const batch: CookingBatch = { id: 'b1', dishId: batchDish.id, cookOn: '2026-11-02', meals: [{ date: DAY, meal: 'lunch' }] }
      const data = dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]), dishes: [batchDish], plan: { personChoices: [], choices: [],away: [], batches: [batch] } })
      const result = compute([view(data)], { batches: [batch], today: '2026-11-02' })
      expect(scalable(result, FOODS.pollo.id)).toBe(grams(result, FOODS.pollo.id))
      expect(scalable(result, FOODS.pollo.id)).toBeGreaterThan(0)
      expect(scalable(result, FOODS.zanahoria.id)).toBe(0)
    })
  })

  describe('platos preparados', () => {
    it('cubren comidas enteras por orden y no las que no alcanzan', () => {
      const days = ['2026-11-02', '2026-11-03', '2026-11-04'].map((date) => view(dayData(), date))
      const prepared = new Map([[LENTEJAS_CON_POLLO.id, 4]])
      const result = compute(days, { prepared })
      expect(result.coveredMeals.map((meal) => meal.date)).toEqual(['2026-11-02', '2026-11-03'])
      const none = compute(days)
      // Solo la tercera comida compra pollo y lentejas; la zanahoria de las cubiertas tampoco.
      expect(grams(result, FOODS.zanahoria.id)).toBe(160)
      expect(grams(result, FOODS.pollo.id)).toBeLessThan(grams(none, FOODS.pollo.id) as number)
    })

    it('3 raciones cubren una comida de 2 y no una segunda', () => {
      const days = ['2026-11-02', '2026-11-03'].map((date) => view(dayData(), date))
      const result = compute(days, { prepared: new Map([[LENTEJAS_CON_POLLO.id, 3]]) })
      expect(result.coveredMeals).toHaveLength(1)
    })

    it('un plato distinto no cubre la comida', () => {
      const result = compute([view()], { prepared: new Map([[SALMON_CON_PATATA.id, 0]]) })
      expect(result.coveredMeals).toEqual([])
    })
  })

  it('una persona sin medidas no tiene principales pero sí come lo fijo', () => {
    const data = dayData({ measurements: [dayData().measurements[0]] })
    const result = compute([view(data)])
    expect(result.peopleWithoutTarget).toEqual([{ userId: 'u2', name: 'Laura' }])
    expect(grams(result, FOODS.zanahoria.id)).toBe(160)
  })

  it('dos personas sin medidas con el mismo nombre se distinguen por userId', () => {
    const base = dayData()
    const data = dayData({
      measurements: [],
      members: base.members.map((member) => ({ ...member, displayName: 'Sin nombre' })),
    })
    const result = compute([view(data)])
    expect(result.peopleWithoutTarget).toEqual([
      { userId: 'u1', name: 'Sin nombre' },
      { userId: 'u2', name: 'Sin nombre' },
    ])
  })

  it('un alimento suelto con cantidad entra aunque no cuente kcal', () => {
    const diet = makeDiet('d7', '2026-10-26', [slot('snack', [option('Pavo', [foodItem(FOODS.pavo, 30)])])])
    const result = compute([view(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) }))])
    expect(grams(result, FOODS.pavo.id)).toBe(60)
  })

  describe('para qué comidas (uses)', () => {
    it('lleva el corte del alimento en ese plato, y solo si se guardó', () => {
      const withPrep = dayData()
      const dishes = withPrep.dishes.map((dish) =>
        dish.id === LENTEJAS_CON_POLLO.id
          ? { ...dish, ingredients: dish.ingredients.map((item) => (item.foodId === FOODS.pollo.id ? { ...item, prep: 'en filetes' } : item)) }
          : dish,
      )
      const dataWithPrep = { ...withPrep, dishes, dietsById: withPrep.dietsById }
      const uses = compute([view(dataWithPrep)]).needs.get(FOODS.pollo.id)?.uses
      expect(uses?.[0].prep).toBe('en filetes')
      expect(compute([view()]).needs.get(FOODS.pollo.id)?.uses[0].prep).toBeUndefined()
    })


    it('una principal apunta a su plato y comida, con los gramos de las dos personas', () => {
      const uses = compute([view()]).needs.get(FOODS.pollo.id)?.uses
      expect(uses).toEqual([{ date: DAY, meal: 'lunch', dishName: LENTEJAS_CON_POLLO.name, grams: expect.any(Number) }])
      expect(uses?.[0].grams).toBe(grams(compute([view()]), FOODS.pollo.id))
    })

    it('un fijo por ración suma los comensales en un solo uso', () => {
      expect(compute([view()]).needs.get(FOODS.zanahoria.id)?.uses).toEqual([
        { date: DAY, meal: 'lunch', dishName: LENTEJAS_CON_POLLO.name, grams: 160 },
      ])
    })

    it('un alimento suelto usa el nombre de la opción', () => {
      const diet = makeDiet('d7', '2026-10-26', [slot('snack', [option('Pavo', [foodItem(FOODS.pavo, 30)])])])
      const result = compute([view(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) }))])
      expect(result.needs.get(FOODS.pavo.id)?.uses).toEqual([{ date: DAY, meal: 'snack', dishName: 'Pavo', grams: 60 }])
    })

    it('el batido no lleva plato', () => {
      const day = view()
      const shake = day.view.people.find((person) => person.portions?.shake)?.portions?.shake
      if (!shake) return
      expect(compute([day]).needs.get(shake.foodId)?.uses).toContainEqual(
        expect.objectContaining({ dishName: null, meal: shake.meal }),
      )
    })

    it('«a gusto» no registra uso', () => {
      const dish = makeDish('d-sal', 'Sal', [main(FOODS.pollo, 'main_protein'), ingredient(FOODS.huevo)])
      const diet = makeDiet('d9', '2026-10-26', [slot('lunch', [option('Sal', [dishItem(dish)])])])
      const result = compute([view(dayData({ diets: [diet], dietsById: new Map([[diet.id, diet]]) , dishes: [dish] }))])
      expect(result.needs.get(FOODS.huevo.id)?.uses).toEqual([])
    })

    it('el reparto por semana lleva solo los usos de su semana', () => {
      const result = compute([view()])
      const week = [...result.byWeek.values()][0]
      expect(week.get(FOODS.pollo.id)?.uses).toEqual(result.needs.get(FOODS.pollo.id)?.uses)
    })
  })
})

describe('computeNeeds: el batido sustituye a la comida (fase 36 H)', () => {
  const replacing = (on: boolean) =>
    dayData({
      profiles: [DANIEL_PROFILE, LAURA_PROFILE].map((profile, index) => ({
        ...profile,
        proteinGPerKg: 4,
        shakeEnabled: true,
        shakeFoodId: FOODS.whey.id,
        shakeReplacesMeal: on && index === 0,
      })),
    })

  it('quien lo activa no pide los fijos de esa comida, pero sí su batido', () => {
    const kept = compute([view(replacing(false))])
    const result = compute([view(replacing(true))])
    expect(grams(kept, FOODS.yogur.id)).toBe(250)
    expect(grams(result, FOODS.yogur.id)).toBe(125)
    expect(grams(result, FOODS.whey.id)).toBeGreaterThan(0)
  })
})

