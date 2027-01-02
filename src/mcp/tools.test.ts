import { describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import { eatenOn } from '@/lib/freeMealIntake'
import type { MealConfirmation } from '@/lib/mealLogs'
import type { StockItem } from '@/lib/stock'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE, measurement } from '@/test/dayData'
import { FOODS, makeFood, standardDiet } from '@/test/dayFixtures'
import { dayOut } from './tools/day'
import { dietOut } from './tools/diet'
import { measurementsOut, profileOut } from './tools/person'
import { confirmationsOut, planOut } from './tools/range'
import type { ShoppingList, ShoppingRow } from '@/lib/shoppingList'
import { shoppingOut } from './tools/shopping'
import { stockOut } from './tools/stock'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
const NOW = new Date(`${DAY}T16:00:00`)

// Cifras de Laura que no pueden salir de otro sitio: si una aparece en una respuesta, es una fuga.
const LAURA_NUMBERS = { kcal: 7771, protein: 7772, carbs: 7773, fat: 7774 }
const confirmations: MealConfirmation[] = [
  {
    date: DAY,
    meal: 'lunch',
    missing: [{ foodId: 'f-pollo', dishId: null, quantity: 7775 }],
    logs: [
      {
        userId: 'u2',
        status: 'away',
        awaySize: 'normal',
        macros: LAURA_NUMBERS,
        estimate: { text: 'Pizza de Laura', source: 'google' },
      },
      { userId: 'u1', status: 'eaten', awaySize: null, macros: { kcal: 801, protein: 61, carbs: 81, fat: 21 } },
    ],
  },
]

const expectNothingOfLaura = (output: unknown) => {
  const text = JSON.stringify(output)
  expect(text).not.toMatch(/Laura|u2|777\d/)
}

describe('plan_del_dia', () => {
  const data = dayData({ confirmations })

  it('da mi objetivo, lo comido y los gramos de cada comida, como «Hoy»', () => {
    const out = dayOut(data, DAY, OWNER, NOW)
    const view = buildDayView(data, DAY)
    const me = view.people.find((person) => person.member.userId === 'u1')!
    expect(out.fecha).toBe(DAY)
    expect(out.objetivo).toMatchObject({ kcal: me.portions!.target.kcal })
    expect(out.comido_hasta_ahora?.kcal).toBe(Math.round(eatenOn(view, confirmations, DAY, NOW, 'u1')!.kcal))

    const lunch = out.comidas.find((meal) => meal.comida === 'Almuerzo')!
    expect(lunch.registro).toMatchObject({ estado: 'comido según el plan', macros: { kcal: 801 } })
    const main = me.portions!.meals.lunch!.mains[0]
    expect(lunch.alimentos).toContainEqual(expect.objectContaining({ alimento: main.foodName, gramos: Math.round(main.grams) }))
    expect(out.comidas.find((meal) => meal.comida === 'Cena')?.registro).toBe('sin confirmar')
  })

  it('no enseña nada de la otra persona', () => {
    expectNothingOfLaura(dayOut(data, DAY, OWNER, NOW))
  })

  it('da los gramos de cocina de la casa: total y por persona, sin macros ni nombres de la otra', () => {
    const view = buildDayView(data, DAY)
    const grams = (id: string) => view.people.find((p) => p.member.userId === id)!.portions!.meals.lunch!.mains
    const lunch = dayOut(data, DAY, OWNER, NOW).comidas.find((meal) => meal.comida === 'Almuerzo')!
    const kitchen = lunch.cocina_de_la_casa!
    expect(kitchen.por_persona.map((person) => person.quien)).toEqual(['yo', 'otra persona'])
    const main = grams('u1')[0]
    const theirs = grams('u2').find((item) => item.foodName === main.foodName)
    expect(kitchen.por_persona[0].alimentos).toContainEqual({ alimento: main.foodName, gramos: Math.round(main.grams) })
    expect(kitchen.gramos_totales_de_la_casa).toContainEqual({
      alimento: main.foodName,
      gramos: Math.round(main.grams + (theirs?.grams ?? 0)),
    })
    expect(JSON.stringify(kitchen)).not.toMatch(/kcal|proteina|hidratos|grasa|Laura|u2|777\d/)
  })

  it('quien está fuera no suma a la cocina de la comida', () => {
    const away = dayData({
      plan: { choices: [], personChoices: [], away: [{ date: DAY, meal: 'dinner', userId: 'u2' }], batches: [] },
    })
    const dinner = dayOut(away, DAY, OWNER, NOW).comidas.find((meal) => meal.comida === 'Cena')!
    expect(dinner.cocina_de_la_casa!.por_persona.map((person) => person.quien)).toEqual(['yo'])
  })

  it('una comida marcada como fuera no lleva alimentos', () => {
    const away = dayData({
      plan: { choices: [], personChoices: [], away: [{ date: DAY, meal: 'dinner', userId: 'u1' }], batches: [] },
    })
    const dinner = dayOut(away, DAY, OWNER, NOW).comidas.find((meal) => meal.comida === 'Cena')!
    expect(dinner).toMatchObject({ fuera_segun_el_plan: true })
    expect(dinner).not.toHaveProperty('alimentos')
  })

  it('en un día sin plan no hay plato, macros planificados ni registro derivado', () => {
    const away = (['breakfast', 'lunch', 'snack', 'dinner'] as const).map((meal) => ({ date: DAY, meal, userId: 'u1' }))
    const out = dayOut(
      dayData({ plan: { choices: [], personChoices: [], away, batches: [] } }),
      DAY,
      OWNER,
      new Date(`${DAY}T23:00:00`),
    )
    expect(out).toMatchObject({ dia_sin_plan: true, planificado: { kcal: 0 } })
    expect(out.comido_hasta_ahora).toBeNull()
    expect(out.prevision_fin_del_dia).toMatchObject({ kcal: 0 })
    for (const meal of out.comidas) {
      expect(meal).toMatchObject({ sin_plan: true, macros_planificados: null, registro: 'sin confirmar' })
      expect(meal).not.toHaveProperty('plan')
      expect(meal).not.toHaveProperty('fuera_segun_el_plan')
      expect(meal).not.toHaveProperty('alimentos')
    }
    expect(JSON.stringify(out)).not.toMatch(/Lentejas|Derivado/)
  })

  it('sin medida dice qué falta en vez de inventar un objetivo', () => {
    const out = dayOut(dayData({ measurements: [] }), DAY, OWNER, NOW)
    expect(out.objetivo).toContain('falta una medida')
    expect(out.planificado).toBeNull()
  })
})

describe('plan_de_varios_dias y mis_confirmaciones', () => {
  const range = { views: [{ date: DAY, view: buildDayView(dayData({ confirmations }), DAY) }], confirmations }

  it('da el menú de la casa con mis macros', () => {
    const [day] = planOut(range, OWNER)
    expect(day.comidas.length).toBeGreaterThan(0)
    expect(day.comidas[0]).toMatchObject({ plan_de_la_casa: expect.any(String), mis_macros: { kcal: expect.any(Number) } })
    expectNothingOfLaura(planOut(range, OWNER))
  })

  it('solo salen mis registros', () => {
    const out = confirmationsOut(range, OWNER)
    expect(out).toEqual([expect.objectContaining({ fecha: DAY, comida: 'Almuerzo', macros: expect.objectContaining({ kcal: 801 }) })])
    expectNothingOfLaura(out)
  })

  it('una comida que solo ha confirmado la otra persona no aparece', () => {
    const onlyLaura = [{ ...confirmations[0], logs: [confirmations[0].logs[0]] }]
    expect(confirmationsOut({ ...range, confirmations: onlyLaura }, OWNER)).toEqual([])
  })

  it('traduce lo apuntado a nombres y deja fuera lo de otra persona', () => {
    const detail = {
      v: 1 as const,
      mains: {},
      lines: { 'main:u2:x': 7776 },
      other: [{ key: 'k', kind: 'food' as const, foodId: 'f-salmon', grams: 150 }],
      added: [
        { key: 'a', userId: 'u1', foodId: 'f-huevo', grams: 60 },
        { key: 'b', userId: 'u2', foodId: 'f-huevo', grams: 7777 },
      ],
      finished: [],
      byEye: [],
    }
    const mine = { ...confirmations[0].logs[1], status: 'other' as const, detail }
    const out = confirmationsOut({ ...range, confirmations: [{ ...confirmations[0], logs: [mine] }] }, OWNER)
    expect(out[0].apuntado).toEqual([
      { alimento: 'Huevo', gramos: 60 },
      { alimento: 'Salmón', gramos: 150 },
    ])
    expectNothingOfLaura(out)
  })
})

describe('mi_perfil y mis_medidas', () => {
  const measurements = [measurement('u2', 77.7, 28), measurement('u1', 83, 22)]

  it('solo usan mis datos aunque lleguen los de toda la casa', () => {
    const out = profileOut({ profiles: [LAURA_PROFILE, DANIEL_PROFILE], measurements, activity: [] }, OWNER, NOW)
    expect(out.perfil).toMatchObject({ sexo: 'Hombre', objetivo: 'Perder grasa' })
    expect(out.ultima_medida).toMatchObject({ peso_kg: 83 })
    expect(JSON.stringify(out)).not.toContain('77.7')
    expect(measurementsOut(measurements, OWNER, 30)).toMatchObject({ total: 1, medidas: [{ peso_kg: 83 }] })
  })

  it('el histórico respeta el límite y la fecha', () => {
    const mine = ['2026-11-03', '2026-11-02', '2026-11-01'].map((day) => ({ ...measurement('u1', 80, 20), measuredOn: day }))
    expect(measurementsOut(mine, OWNER, 1, '2026-11-02')).toMatchObject({ total: 2, medidas: [{ fecha: '2026-11-03' }] })
  })

  it('sin perfil ni medida lo dice', () => {
    expect(profileOut({ profiles: [], measurements: [], activity: null }, OWNER, NOW)).toEqual({
      perfil: null,
      objetivo_diario: 'Falta completar el perfil',
      ultima_medida: null,
    })
  })
})

describe('dieta_vigente', () => {
  it('da los bloques de la semana con lo que lleva cada opción', () => {
    const out = dietOut(standardDiet(), null, DAY)
    expect(out.semana_mostrada).toBe(out.semana_actual)
    expect(out.bloques[0]).toMatchObject({ comida: 'Desayuno', opciones: [{ lleva: expect.any(Array) }] })
  })

  it('avisa si la dieta no tiene esa semana', () => {
    expect(dietOut(standardDiet(), null, DAY, 4).aviso).toContain('semana 4')
  })
})

describe('stock_de_casa', () => {
  const pack = (extra: Partial<StockItem>): StockItem => ({
    id: 's', foodId: 'f-pollo', dishId: null, location: 'fridge', openedOn: null, listWeek: null, createdAt: '', quantity: 400, ...extra,
  })
  const fruit = makeFood('f-fruta', 'Fruta', 50, 1, 12, 0, { stockMode: 'presence', location: 'fridge' })
  const data = {
    stock: [
      pack({ id: 's1', openedOn: '2026-11-01' }),
      pack({ id: 's2', location: 'freezer', quantity: 600 }),
      pack({ id: 's3', foodId: 'f-arroz', location: 'pantry', quantity: 0 }),
      pack({ id: 's4', foodId: null, dishId: 'd1', quantity: 2 }),
    ],
    foods: [{ ...FOODS.pollo, openDays: 2 }, FOODS.arroz, fruit],
    dishes: [{ id: 'd1', name: 'Lentejas estofadas', batchFriendly: true, fridgeDays: 3, steps: [], ingredients: [] }],
    presence: new Map([['f-fruta', { foodId: 'f-fruta', inStock: true, listWeek: null }]]),
  }

  it('agrupa por alimento, con sus envases, lo preparado y lo que va a ojo', () => {
    const out = stockOut(data, {}, DAY)
    expect(out.alimentos).toEqual([
      expect.objectContaining({
        alimento: 'Pechuga de pollo',
        cantidad: '1 kg',
        gramos: 1000,
        envases: [
          { id: 's1', sitio: 'Nevera', gramos: 400, abierto_desde: '2026-11-01', gastar_hasta: '2026-11-03' },
          { id: 's2', sitio: 'Congelador', gramos: 600 },
        ],
      }),
    ])
    expect(out.platos_preparados).toEqual([{ id: 's4', plato: 'Lentejas estofadas', raciones: 2, sitio: 'Nevera' }])
    expect(out.a_ojo_hay).toEqual(['Fruta'])
  })

  it('la cantidad va en la unidad en que se gasta, no en la de compra (#278)', () => {
    const arroz = makeFood('f-arroz', 'Arroz', 350, 7, 78, 0.6, {
      units: [{ id: 'u-paquete', name: 'paquete', grams: 1000 }],
      purchaseUnitId: 'u-paquete',
    })
    const pan = makeFood('f-pan', 'Pan de molde', 240, 9.5, 44, 2, {
      units: [{ id: 'u-rebanada', name: 'rebanada', grams: 30 }],
      portionUnitId: 'u-rebanada',
    })
    const leche = makeFood('f-leche', 'Leche', 47, 3, 5, 2, {
      stockMode: 'by_pack',
      units: [{ id: 'u-brik', name: 'brik', grams: 1000 }],
      purchaseUnitId: 'u-brik',
    })
    const out = stockOut(
      {
        stock: [
          pack({ id: 'a', foodId: arroz.id, quantity: 490 }),
          pack({ id: 'b', foodId: pan.id, quantity: 210 }),
          pack({ id: 'c', foodId: leche.id, quantity: 2000 }),
        ],
        foods: [arroz, pan, leche],
        dishes: [],
        presence: new Map(),
      },
      {},
      DAY,
    )
    expect(out.alimentos.map((food) => [food.alimento, food.cantidad])).toEqual([
      ['Arroz', '490 g (~½ paquete)'],
      ['Leche', '2 briks'],
      ['Pan de molde', '7 rebanadas (210 g)'],
    ])
  })

  it('filtra por sitio y por nombre sin tildes ni mayúsculas', () => {
    expect(stockOut(data, { location: 'freezer' }, DAY).alimentos[0].gramos).toBe(600)
    expect(stockOut(data, { search: 'LENTEJAS' }, DAY)).toMatchObject({ alimentos: [], platos_preparados: [{ raciones: 2 }] })
  })
})

describe('lista_de_la_compra', () => {
  const row = (extra: Partial<ShoppingRow>): ShoppingRow => ({
    foodId: 'f1', name: 'Pechuga de pollo', store: 'butcher', listWeek: DAY, purchaseWeeks: [DAY],
    toBuy: { grams: 1000, units: null, unitName: null }, bought: 0, inStock: 200, checked: false,
    notes: [], uses: [{ date: DAY, meal: 'lunch', dishName: 'Pollo al horno', grams: 250 }], presence: null, household: false,
    ...extra,
  })
  const list = (rows: ShoppingRow[]): ShoppingList => ({
    stores: [{ store: 'butcher', rows, checked: rows.filter((item) => item.checked).length }],
    freshWeeks: [], covered: [{ foodId: 'f9', name: 'Arroz', inStock: 900 }], coveredMeals: [], skipped: [], hasMargin: false, peopleWithoutTarget: [],
  })

  it('agrupa por tienda con cantidad redondeada, lo comprado y para qué comidas', () => {
    const out = shoppingOut(list([row({}), row({ foodId: 'f2', name: 'Huevos', checked: true, bought: 600, toBuy: null })]), { onlyPending: false })
    expect(out.tiendas).toEqual([
      {
        tienda: 'Carnicería',
        filas: [
          expect.objectContaining({
            alimento: 'Pechuga de pollo',
            estado: 'pendiente',
            cantidad_a_comprar: '1 kg',
            en_casa_g: 200,
            para_que_comidas: [{ dia: DAY, comida: 'Almuerzo', plato: 'Pollo al horno', gramos: 250 }],
          }),
          expect.objectContaining({ alimento: 'Huevos', estado: 'comprado', comprado_g: 600 }),
        ],
      },
    ])
    expect(out.ya_cubierto_con_lo_que_hay).toEqual(['Arroz'])
  })

  it('filtra por tienda y solo pendientes', () => {
    const data = list([row({}), row({ foodId: 'f2', name: 'Huevos', checked: true })])
    expect(shoppingOut(data, { onlyPending: true }).tiendas[0].filas.map((item) => item.alimento)).toEqual(['Pechuga de pollo'])
    expect(shoppingOut(data, { store: 'mercadona', onlyPending: false }).tiendas).toEqual([])
  })
})

describe('plan_del_dia con comidas aligeradas (issue 108)', () => {
  const plain = buildDayView(dayData(), DAY)
  const dinnerOf = (index: number) => plain.people[index].portions!.meals.dinner!.mains.find((main) => main.foodId === FOODS.patata.id)!
  const lighten = (userId: string, grams: number) => ({
    userId,
    date: DAY,
    meals: [
      {
        meal: 'dinner' as const,
        optionId: plain.menu.find((entry) => entry.meal === 'dinner')!.option!.id,
        dropped: false,
        lines: [{ ingredientId: dinnerOf(0).ingredientId, foodId: FOODS.patata.id, grams, units: null }],
      },
    ],
  })

  it('da las cantidades aligeradas, las mías y las de la olla', () => {
    const data = dayData({ lightenings: [lighten('u1', 35), lighten('u2', 40)] })
    const dinner = dayOut(data, DAY, OWNER, NOW).comidas.find((meal) => meal.comida === 'Cena')!
    expect(dinner.alimentos).toContainEqual(expect.objectContaining({ gramos: 35 }))
    expect(JSON.stringify(dinner.cocina_de_la_casa)).toContain('75')
    expectNothingOfLaura(dinner)
  })
})
