import { describe, expect, it } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { StockItem } from '@/lib/stock'
import { DANIEL_PROFILE, DAY, dayData, LAURA_PROFILE } from '@/test/dayData'
import { DISHES, FOODS, LENTEJAS_CON_POLLO, makeFood } from '@/test/dayFixtures'
import {
  applyOtherTexts,
  dishServing,
  invalidOtherName,
  hasOtherContent,
  invalidOtherKeys,
  mergeConsumption,
  newOtherItem,
  otherConsumption,
  otherIntake,
  defaultAddedGrams,
  otherChoices,
  otherFoodGroup,
  otherOptions,
  parseOtherChoice,
  STAPLE_KCAL_MIN,
  stapleGrams,
  type OtherItem,
} from './mealOther'

const view = buildDayView(dayData(), DAY)
const lunch = view.menu.find((entry) => entry.meal === 'lunch')!
const dani = view.people[0]
const laura = view.people[1]

function stockItem(extra: Partial<StockItem> = {}): StockItem {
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

describe('dishServing', () => {
  it('con objetivo, la ración del plato coincide con la del plan cuando el plato ya es la opción', () => {
    const serving = dishServing(view, dani, lunch, LENTEJAS_CON_POLLO.id)!
    const planned = dani.portions!.meals.lunch!.mains
    for (const main of planned) {
      const line = serving.lines.find((item) => item.foodId === main.foodId)
      expect(line?.grams).toBeCloseTo(main.grams, 0)
    }
    expect(serving.macros.kcal).toBeGreaterThan(0)
  })

  it('incluye los fijos que cuentan y deja fuera los básicos', () => {
    const serving = dishServing(view, dani, lunch, LENTEJAS_CON_POLLO.id)!
    expect(serving.lines.find((line) => line.foodId === FOODS.zanahoria.id)).toMatchObject({ grams: 80, counts: true })
    expect(serving.lines.some((line) => line.foodId === FOODS.aove.id)).toBe(false)
  })

  it('sin objetivo usa las cantidades de la receta o el punto medio de su rango', () => {
    const noTarget = buildDayView(dayData({ measurements: [] }), DAY)
    const person = noTarget.people[0]
    expect(person.portions).toBeNull()
    const entry = noTarget.menu.find((item) => item.meal === 'lunch')!
    const dish = noTarget.catalog.dishes.get(LENTEJAS_CON_POLLO.id)!
    const serving = dishServing(noTarget, person, entry, dish.id)!
    expect(serving.lines.find((line) => line.foodId === FOODS.zanahoria.id)?.grams).toBe(80)
    expect(serving.lines.every((line) => Number.isFinite(line.grams))).toBe(true)
  })

  it('un plato que ya no existe da null', () => {
    expect(dishServing(view, dani, lunch, 'nada')).toBeNull()
  })
})

describe('newOtherItem y otherIntake', () => {
  it('un alimento arranca en su unidad casera, o en 100 g, y suma sus macros', () => {
    const yogur = newOtherItem({ kind: 'food', id: FOODS.yogur.id }, 'k1', view, dani, lunch)!
    expect(yogur).toEqual({ key: 'k1', kind: 'food', foodId: FOODS.yogur.id, grams: 100 })
    const zanahoria = newOtherItem({ kind: 'food', id: FOODS.zanahoria.id }, 'k2', view, dani, lunch)!
    expect(zanahoria).toEqual({ key: 'k2', kind: 'food', foodId: FOODS.zanahoria.id, grams: 100 })
    expect(otherIntake([yogur], view, dani, lunch).kcal).toBeCloseTo(60, 5)
  })

  it('un alimento de proteína o hidratos entra con la cantidad recomendada y su marca (mejora 84)', () => {
    const pollo = newOtherItem({ kind: 'food', id: FOODS.pollo.id }, 'k1', view, dani, lunch)!
    if (pollo.kind !== 'food') throw new Error('alimento')
    expect(pollo.recommendedG).toBeGreaterThan(0)
    expect(pollo.grams).toBe(pollo.recommendedG)
    expect(Number.isInteger(pollo.grams)).toBe(true)
    // El almuerzo pesa más que la merienda: la recomendación sigue el reparto del día.
    const snack = view.menu.find((entry) => entry.meal === 'snack')!
    const small = newOtherItem({ kind: 'food', id: FOODS.pollo.id }, 'k2', view, dani, snack)!
    expect(small.kind === 'food' && small.grams).toBeLessThan(pollo.grams)
    // Y es de la persona que confirma.
    const other = newOtherItem({ kind: 'food', id: FOODS.pollo.id }, 'k3', view, laura, lunch)!
    expect(other).toMatchObject({ kind: 'food' })
  })

  it('con otros alimentos ya apuntados, la recomendación descuenta lo que cubren', () => {
    const snack = view.menu.find((entry) => entry.meal === 'snack')!
    const alone = newOtherItem({ kind: 'food', id: FOODS.pollo.id }, 'k1', view, dani, snack)!
    const eaten: OtherItem = { key: 'k0', kind: 'food', foodId: FOODS.salmon.id, grams: 150 }
    const after = newOtherItem({ kind: 'food', id: FOODS.pollo.id }, 'k2', view, dani, snack, [eaten])!
    if (alone.kind !== 'food' || after.kind !== 'food') throw new Error('alimento')
    expect(after.grams).toBeLessThan(alone.grams)
  })

  it('un alimento con unidad de ración se recomienda en unidades enteras', () => {
    const huevo = newOtherItem({ kind: 'food', id: FOODS.huevo.id }, 'k1', view, dani, lunch)!
    if (huevo.kind !== 'food') throw new Error('alimento')
    expect(huevo.grams % 60).toBe(0)
  })

  it('mixto, básico o sin objetivo: entra como antes, sin marca', () => {
    const aove = newOtherItem({ kind: 'food', id: FOODS.aove.id }, 'k1', view, dani, lunch)!
    expect(aove).not.toHaveProperty('recommendedG')
    const noTarget = { ...dani, status: { status: 'no_profile' } } as unknown as typeof dani
    const pollo = newOtherItem({ kind: 'food', id: FOODS.pollo.id }, 'k2', view, noTarget, lunch)!
    expect(pollo).toEqual({ key: 'k2', kind: 'food', foodId: FOODS.pollo.id, grams: 100 })
  })

  it('las sobras arrancan en 1 ración y valen la ración de esa persona', () => {
    const item = newOtherItem({ kind: 'leftover', id: LENTEJAS_CON_POLLO.id }, 'k3', view, dani, lunch)!
    expect(item).toMatchObject({ kind: 'leftover', servings: 1 })
    const one = otherIntake([item], view, dani, lunch).kcal
    const two = otherIntake([{ ...item, servings: 2 } as OtherItem], view, dani, lunch).kcal
    expect(two).toBeCloseTo(one * 2, 5)
    expect(one).toBeCloseTo(dishServing(view, dani, lunch, LENTEJAS_CON_POLLO.id)!.macros.kcal, 5)
  })

  it('un plato cocinado ahora suma sus líneas y cambia al editarlas; una línea que no cuenta no suma', () => {
    const dish = newOtherItem({ kind: 'dish', id: LENTEJAS_CON_POLLO.id }, 'k4', view, dani, lunch)!
    if (dish.kind !== 'dish') throw new Error('plato')
    const base = otherIntake([dish], view, dani, lunch).kcal
    const edited = { ...dish, lines: dish.lines.map((line, index) => (index === 0 ? { ...line, grams: line.grams + 100 } : line)) }
    expect(otherIntake([edited], view, dani, lunch).kcal).toBeGreaterThan(base)
    const uncounted = { ...dish, lines: dish.lines.map((line) => ({ ...line, counts: false })) }
    expect(otherIntake([uncounted], view, dani, lunch).kcal).toBe(0)
  })

  it('las claves de las líneas de un plato llevan la de la cosa y son únicas', () => {
    const dish = newOtherItem({ kind: 'dish', id: LENTEJAS_CON_POLLO.id }, 'k5', view, laura, lunch)!
    if (dish.kind !== 'dish') throw new Error('plato')
    const keys = dish.lines.map((line) => line.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys.every((key) => key.startsWith('k5:'))).toBe(true)
  })

  it('un alimento o plato que ya no existe no se añade', () => {
    expect(newOtherItem({ kind: 'food', id: 'nada' }, 'k', view, dani, lunch)).toBeNull()
    expect(newOtherItem({ kind: 'leftover', id: 'nada' }, 'k', view, dani, lunch)).toBeNull()
    expect(newOtherItem({ kind: 'dish', id: 'nada' }, 'k', view, dani, lunch)).toBeNull()
  })
})

describe('otherConsumption y mergeConsumption', () => {
  const pollo: OtherItem = { key: 'a', kind: 'food', foodId: FOODS.pollo.id, grams: 150 }
  const sobras: OtherItem = { key: 'b', kind: 'leftover', dishId: LENTEJAS_CON_POLLO.id, servings: 2 }
  const plato: OtherItem = {
    key: 'c',
    kind: 'dish',
    dishId: 'd-x',
    lines: [
      { key: 'c:0', foodId: FOODS.pollo.id, name: 'Pollo', grams: 50, counts: true },
      { key: 'c:1', foodId: FOODS.arroz.id, name: 'Arroz', grams: 0, counts: true },
    ],
  }

  it('suma por alimento entre las personas y quita lo que es 0', () => {
    expect(otherConsumption([[pollo, sobras], [plato]])).toEqual([
      { foodId: FOODS.pollo.id, quantity: 200 },
      { dishId: LENTEJAS_CON_POLLO.id, quantity: 2 },
    ])
  })

  it('junta lo del plan con lo de «otra cosa»', () => {
    const merged = mergeConsumption(
      [{ foodId: FOODS.pollo.id, quantity: 100 }, { dishId: LENTEJAS_CON_POLLO.id, quantity: 1 }],
      [{ foodId: FOODS.pollo.id, quantity: 50 }, { foodId: FOODS.arroz.id, quantity: 80 }],
    )
    expect(merged).toEqual([
      { foodId: FOODS.pollo.id, quantity: 150 },
      { dishId: LENTEJAS_CON_POLLO.id, quantity: 1 },
      { foodId: FOODS.arroz.id, quantity: 80 },
    ])
  })

  it('no mezcla lo de personas distintas ni lo de la olla', () => {
    const pollo = (quantity: number, userId?: string) => ({ foodId: FOODS.pollo.id, quantity, userId })
    expect(mergeConsumption([pollo(100, 'u1'), pollo(300)], [pollo(50, 'u1'), pollo(20, 'u2')])).toEqual([
      pollo(150, 'u1'),
      pollo(300),
      pollo(20, 'u2'),
    ])
  })

  it('hasOtherContent pide alguna cantidad mayor que 0', () => {
    expect(hasOtherContent([])).toBe(false)
    expect(hasOtherContent([{ ...pollo, grams: 0 }])).toBe(false)
    expect(hasOtherContent([pollo])).toBe(true)
  })
})

describe('validación', () => {
  const pollo: OtherItem = { key: 'a', kind: 'food', foodId: FOODS.pollo.id, grams: 150 }
  const sobras: OtherItem = { key: 'b', kind: 'leftover', dishId: LENTEJAS_CON_POLLO.id, servings: 1 }

  it('los gramos van de 0 a 5000 y las raciones son enteras de 0 a 100', () => {
    expect(invalidOtherKeys([pollo, sobras]).size).toBe(0)
    expect(invalidOtherKeys([{ ...pollo, grams: 5000 }]).size).toBe(0)
    expect([...invalidOtherKeys([{ ...pollo, grams: -1 }])]).toEqual(['a'])
    expect([...invalidOtherKeys([{ ...pollo, grams: 5001 }])]).toEqual(['a'])
    expect([...invalidOtherKeys([{ ...sobras, servings: 1.5 }])]).toEqual(['b'])
    expect([...invalidOtherKeys([{ ...sobras, servings: 101 }])]).toEqual(['b'])
  })

  it('el texto se aplica a las cantidades y lo que no se entiende es inválido', () => {
    const dish: OtherItem = {
      key: 'c',
      kind: 'dish',
      dishId: 'd',
      lines: [{ key: 'c:0', foodId: FOODS.pollo.id, name: 'Pollo', grams: 50, counts: true }],
    }
    const applied = applyOtherTexts([pollo, sobras, dish], { a: '200,5', b: '2', 'c:0': 'abc' })
    expect(applied[0]).toMatchObject({ grams: 200.5 })
    expect(applied[1]).toMatchObject({ servings: 2 })
    expect(invalidOtherKeys(applied)).toEqual(new Set(['c:0']))
  })
})

describe('invalidOtherName', () => {
  it('dice el nombre de la primera cantidad no válida, o null', () => {
    const items: OtherItem[] = [
      { key: 'a', kind: 'food', foodId: FOODS.pollo.id, grams: 10 },
      { key: 'b', kind: 'leftover', dishId: LENTEJAS_CON_POLLO.id, servings: 1.5 },
      { key: 'c', kind: 'dish', dishId: 'd', lines: [{ key: 'c:0', foodId: 'x', name: 'Cebolla', grams: -1, counts: true }] },
    ]
    expect(invalidOtherName(items, view.catalog)).toBe(LENTEJAS_CON_POLLO.name)
    expect(invalidOtherName([items[2]], view.catalog)).toBe('Cebolla')
    expect(invalidOtherName([{ key: 'a', kind: 'food', foodId: FOODS.pollo.id, grams: -1 }], view.catalog)).toBe(FOODS.pollo.name)
    expect(invalidOtherName([items[0]], view.catalog)).toBeNull()
  })
})

describe('otherOptions', () => {
  it('lo «hay / no hay» se ofrece siempre, en su grupo, aunque no tenga gramos', () => {
    const base = dayData()
    const day = buildDayView(
      { ...base, foods: base.foods.map((food) => (food.id === FOODS.zanahoria.id ? { ...food, stockMode: 'presence' as const } : food)) },
      DAY,
    )
    expect(otherOptions(day).filter((option) => option.group === 'A ojo')).toEqual([
      { value: `food:${FOODS.zanahoria.id}`, label: FOODS.zanahoria.name, group: 'A ojo' },
    ])
  })

  it('ofrece sobras y alimentos en casa antes que los platos, y entiende su valor', () => {
    const stocked = buildDayView(
      dayData({
        stock: [
          stockItem(),
          stockItem({ id: 's2', foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 3 }),
        ],
      }),
      DAY,
    )
    const options = otherOptions(stocked)
    const groups = [...new Set(options.map((option) => option.group))]
    expect(groups).toEqual(['Sobras en casa', 'Alimentos en casa', 'Básicos', 'Platos cocinados ahora'])
    expect(options[0]).toMatchObject({ value: `leftover:${LENTEJAS_CON_POLLO.id}`, label: 'Lentejas con pollo · 3 raciones' })
    expect(options.filter((option) => option.group === 'Alimentos en casa').map((option) => option.label)).toEqual([
      FOODS.pollo.name,
    ])
    expect(options.filter((option) => option.group === 'Platos cocinados ahora')).toHaveLength(DISHES.size)
    expect(parseOtherChoice(options[0].value)).toEqual({ kind: 'leftover', id: LENTEJAS_CON_POLLO.id })
    expect(parseOtherChoice('nada')).toBeNull()
    expect(parseOtherChoice('food:')).toBeNull()
  })

  it('para el buscador: alimentos por grupo, sobras y platos como extras, y el creado sin stock también', () => {
    const base = dayData({
      stock: [stockItem(), stockItem({ id: 's2', foodId: null, dishId: LENTEJAS_CON_POLLO.id, quantity: 3 })],
    })
    const day = buildDayView(
      { ...base, foods: base.foods.map((food) => (food.id === FOODS.zanahoria.id ? { ...food, stockMode: 'presence' as const } : food)) },
      DAY,
    )
    const created = makeFood('f-tortitas', 'Tortitas', 300, 10, 40, 10, { category: 'carb' })
    const { foods, extraOptions } = otherChoices(day, [created])

    expect(foods.map((food) => [food.name, otherFoodGroup(food)])).toEqual([
      [FOODS.pollo.name, 'Alimentos en casa'],
      [FOODS.aove.name, 'Básicos'],
      [FOODS.zanahoria.name, 'A ojo'],
      [created.name, 'Alimentos en casa'],
    ])
    expect(extraOptions[0]).toMatchObject({ value: `leftover:${LENTEJAS_CON_POLLO.id}`, group: 'Sobras en casa' })
    expect(extraOptions.filter((option) => option.group === 'Platos cocinados ahora')).toHaveLength(DISHES.size)
    expect(extraOptions.every((option) => parseOtherChoice(option.value) !== null)).toBe(true)
  })
})

describe('básicos con calorías', () => {
  const SAL = makeFood('f-sal', 'Sal', 0, 0, 0, 0, { category: 'other', isStaple: true })
  const COMINO = makeFood('f-comino', 'Comino', 375, 18, 44, 22, { category: 'other', isStaple: true })
  const ACEITE = { ...FOODS.aove, units: [{ id: 'u-cuch', name: 'Cucharada', grams: 10 }] }
  const withStaples = (foods: typeof FOODS.aove[]) => buildDayView(dayData({ foods: [...Object.values(FOODS).filter((f) => !f.isStaple), ...foods] }), DAY)
  const staples = (day: typeof view) => otherOptions(day).filter((option) => option.group === 'Básicos').map((option) => option.label)

  it('el aceite se ofrece sin stock; la sal y las especias no', () => {
    expect(staples(withStaples([ACEITE, SAL, COMINO]))).toEqual([ACEITE.name])
    expect(FOODS.aove.kcal).toBeGreaterThanOrEqual(STAPLE_KCAL_MIN)
  })

  it('si el aceite tiene stock no sale dos veces', () => {
    const day = buildDayView(dayData({ foods: [ACEITE], stock: [stockItem({ foodId: ACEITE.id, quantity: 500 })] }), DAY)
    const labels = otherOptions(day).filter((option) => option.value === `food:${ACEITE.id}`)
    expect(labels).toHaveLength(1)
    expect(labels[0].group).toBe('Básicos')
  })

  it('entra con una cucharada si el alimento la tiene y con 5 g si no', () => {
    expect(stapleGrams(ACEITE)).toBe(10)
    expect(stapleGrams(FOODS.aove)).toBe(5)
    expect(defaultAddedGrams(ACEITE)).toBe(10)
    expect(defaultAddedGrams(SAL)).toBeNull()
    expect(newOtherItem({ kind: 'food', id: ACEITE.id }, 'k', withStaples([ACEITE]), dani, lunch)).toMatchObject({ grams: 10 })
  })

  it('suma sus macros en lo comido', () => {
    const day = withStaples([ACEITE])
    const item = newOtherItem({ kind: 'food', id: ACEITE.id }, 'k', day, dani, lunch)!
    expect(otherIntake([item], day, dani, lunch).kcal).toBeCloseTo(ACEITE.kcal * 0.1, 1)
  })
})

describe('dishServing en la comida que el batido sustituye (fase 36 H)', () => {
  const serving = (replaces: boolean) => {
    const profiles = [
      { ...DANIEL_PROFILE, proteinGPerKg: 4, shakeEnabled: true, shakeFoodId: FOODS.whey.id, shakeReplacesMeal: replaces },
      LAURA_PROFILE,
    ]
    const day = buildDayView(dayData({ profiles }), DAY)
    const snack = day.menu.find((entry) => entry.meal === 'snack')!
    return dishServing(day, day.people[0], snack, LENTEJAS_CON_POLLO.id)!
  }

  it('sigue dando la ración de la persona, no las cantidades de la receta', () => {
    expect(serving(true).lines).toEqual(serving(false).lines)
  })
})

