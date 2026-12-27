import { describe, expect, it } from 'vitest'
import { DAY, dayData } from '@/test/dayData'
import { FOODS, makeFood } from '@/test/dayFixtures'
import { buildDayView } from './dayView'
import type { Food } from './foods'
import type { StockItem } from './stock'
import {
  afterFinishing,
  afterMealNotices,
  availableByFood,
  groupByFood,
  groupPlaceText,
  groupQuantityText,
  openDeadlineText,
  openedText,
  openState,
  preparedByDish,
  stockNotices,
  stockQuantityText,
  stockSections,
  stockSummary,
  type StockNotice,
} from './stockView'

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

describe('openedText / openState', () => {
  it('habla de hoy, ayer y hace N días', () => {
    expect(openedText('2026-11-03', '2026-11-03')).toBe('Abierto hoy')
    expect(openedText('2026-11-02', '2026-11-03')).toBe('Abierto ayer')
    expect(openedText('2026-10-30', '2026-11-03')).toBe('Abierto hace 4 días')
  })

  it('una fecha futura (UTC frente a hora local) cuenta como hoy', () => {
    expect(openedText('2026-11-04', '2026-11-03')).toBe('Abierto hoy')
  })

  it('sin «Abierto dura» no caduca: ni fecha límite ni aviso', () => {
    expect(openState('2026-10-01', null, '2026-11-03')).toEqual({ perishable: false, deadline: null, urgent: false })
  })

  it('con «Abierto dura» avisa desde la víspera de la fecha límite', () => {
    expect(openState('2026-11-01', 4, '2026-11-03')).toEqual({ perishable: true, deadline: '2026-11-05', urgent: false })
    expect(openState('2026-11-01', 4, '2026-11-04').urgent).toBe(true)
    expect(openState('2026-11-01', 4, '2026-11-09').urgent).toBe(true)
  })

  it('dice la fecha límite como una persona', () => {
    expect(openDeadlineText('2026-11-03', '2026-11-03')).toBe('gástalo hoy')
    expect(openDeadlineText('2026-11-04', '2026-11-03')).toBe('gástalo mañana')
    expect(openDeadlineText('2026-11-06', '2026-11-03')).toBe('gástalo antes del viernes')
    expect(openDeadlineText('2026-11-12', '2026-11-03')).toBe('gástalo antes del 12 nov')
    expect(openDeadlineText('2026-11-01', '2026-11-03')).toBe('ya pasó su fecha')
  })
})

describe('stockSections', () => {
  const names: Record<string, string> = { a: 'Tomate', b: 'Arroz', c: 'Lentejas', d: 'Huevo', e: 'Merluza' }
  const nameOf = (stock: StockItem) => names[stock.id]
  const items = [
    item({ id: 'a', openedOn: '2026-11-01' }),
    item({ id: 'b', location: 'pantry' }),
    item({ id: 'c', foodId: null, dishId: 'd1', quantity: 3 }),
    item({ id: 'd' }),
    item({ id: 'e', location: 'freezer' }),
  ]

  it('solo deja los del sitio y los reparte por sección y nombre', () => {
    const sections = stockSections(items, 'fridge', nameOf)
    expect(sections.opened.map((stock) => stock.id)).toEqual(['a'])
    expect(sections.prepared.map((stock) => stock.id)).toEqual(['c'])
    expect(sections.closed.map((stock) => stock.id)).toEqual(['d'])
    expect(stockSections(items, 'pantry', nameOf).closed.map((stock) => stock.id)).toEqual(['b'])
  })

  it('ordena por nombre en español', () => {
    const many = [item({ id: 'd' }), item({ id: 'a' }), item({ id: 'b' })]
    expect(stockSections(many, 'fridge', nameOf).closed.map((stock) => stock.id)).toEqual(['b', 'd', 'a'])
  })
})

describe('stockSummary', () => {
  it('cuenta productos y abiertos de toda la casa', () => {
    const items = [
      item({ id: 'a', openedOn: '2026-11-01' }),
      item({ id: 'b', foodId: FOODS.huevo.id, location: 'pantry' }),
      item({ id: 'c', foodId: null, dishId: 'd-lentejas' }),
    ]
    expect(stockSummary(items)).toEqual({ products: 3, opened: 1 })
    expect(stockSummary([])).toEqual({ products: 0, opened: 0 })
  })
})

describe('stockQuantityText', () => {
  const lata = { ...makeFood('f-atun', 'Atún', 106, 25, 0, 1), units: [{ id: 'u-lata', name: 'lata', grams: 52 }], purchaseUnitId: 'u-lata' }

  it('un plato se cuenta en raciones', () => {
    expect(stockQuantityText(item({ foodId: null, dishId: 'd1', quantity: 1 }), undefined)).toBe('1 rac.')
    expect(stockQuantityText(item({ foodId: null, dishId: 'd1', quantity: 3 }), undefined)).toBe('3 rac.')
  })

  it('usa la unidad de ración (huevo) y, si no, la de compra (lata) con plural', () => {
    expect(stockQuantityText(item({ foodId: FOODS.huevo.id, quantity: 480 }), FOODS.huevo)).toBe('8 ud')
    expect(stockQuantityText(item({ foodId: lata.id, quantity: 156 }), lata)).toBe('3 latas')
    expect(stockQuantityText(item({ foodId: lata.id, quantity: 52 }), lata)).toBe('1 lata')
  })

  it('cuenta alimentos y platos distintos, no lotes', () => {
    const items = [
      item({ id: 'a', openedOn: '2026-11-01' }),
      item({ id: 'b', openedOn: '2026-11-02', location: 'pantry' }),
      item({ id: 'c' }),
      item({ id: 'd', foodId: null, dishId: 'd-lentejas', location: 'freezer' }),
      item({ id: 'e', foodId: null, dishId: 'd-lentejas' }),
    ]
    expect(stockSummary(items)).toEqual({ products: 2, opened: 1 })
  })

  it('antepone ~ si no es un múltiplo exacto de ¼ de unidad', () => {
    expect(stockQuantityText(item({ foodId: lata.id, quantity: 140 }), lata)).toBe('~2¾ latas')
  })

  it('enseña fracciones de ¼ sin ~ cuando son exactas (antes «0,3 lata»)', () => {
    expect(stockQuantityText(item({ foodId: lata.id, quantity: 130 }), lata)).toBe('2½ latas')
    expect(stockQuantityText(item({ foodId: lata.id, quantity: 13 }), lata)).toBe('¼ lata')
  })

  it('si la cuenta en unidades redondea a 0 enseña gramos', () => {
    expect(stockQuantityText(item({ foodId: lata.id, quantity: 2 }), lata)).toBe('2 g')
  })

  it('en la página del envase (exactOnly) solo usa unidades exactas y gramos si no', () => {
    expect(stockQuantityText(item({ foodId: lata.id, quantity: 156 }), lata, true)).toBe('3 latas')
    expect(stockQuantityText(item({ foodId: lata.id, quantity: 130 }), lata, true)).toBe('130 g')
    expect(stockQuantityText(item({ quantity: 1000 }), FOODS.pollo, true)).toBe('1000 g')
    expect(stockQuantityText(item({ foodId: null, dishId: 'd1', quantity: 3 }), undefined, true)).toBe('3 rac.')
  })

  it('sin unidad usa gramos y kilos', () => {
    expect(stockQuantityText(item({ quantity: 450 }), FOODS.pollo)).toBe('450 g')
    expect(stockQuantityText(item({ quantity: 1350 }), FOODS.pollo)).toBe('1,4 kg')
    expect(stockQuantityText(item({ quantity: 450 }), undefined)).toBe('450 g')
  })
})

describe('stockNotices', () => {
  const view = buildDayView(dayData(), DAY)
  const entryOf = (meal: string) => view.menu.find((entry) => entry.meal === meal)!
  const lunch = entryOf('lunch')

  it('avisa del envase abierto de un alimento de la comida', () => {
    const notices = stockNotices(lunch, view, [item({ openedOn: '2026-10-30' })], DAY)
    expect(notices).toEqual([
      {
        kind: 'opened',
        itemId: 's1',
        foodName: 'Pechuga de pollo',
        location: 'fridge',
        text: 'abierto hace 4 días',
        perishable: false,
        deadline: null,
        deadlineText: null,
        quantity: 500,
        missing: null,
        low: false,
      },
    ])
  })

  it('con «Abierto dura» el aviso lleva su fecha límite', () => {
    const foods = new Map(view.catalog.foods).set(FOODS.pollo.id, { ...FOODS.pollo, openDays: 5 })
    const perishable = { ...view, catalog: { ...view.catalog, foods } }
    const [notice] = stockNotices(lunch, perishable, [item({ openedOn: '2026-10-30' })], DAY)
    expect(notice).toMatchObject({ perishable: true, deadline: '2026-11-04' })
  })

  it('queda poco cuando el abierto no pasa de la mitad de lo que usa la comida', () => {
    const used = new Map([[FOODS.pollo.id, 200]])
    const lowOf = (quantity: number, grams?: ReadonlyMap<string, number>) => {
      const [notice] = stockNotices(lunch, view, [item({ openedOn: DAY, quantity })], DAY, grams)
      return notice.kind === 'opened' && notice.low
    }
    expect(lowOf(100, used)).toBe(true)
    expect(lowOf(100.5, used)).toBe(false)
    expect(lowOf(100)).toBe(false)
    expect(lowOf(100, new Map([[FOODS.zanahoria.id, 900]]))).toBe(false)
  })

  it('no avisa del abierto en el congelador si lo de fuera cubre la comida', () => {
    const stock = [
      item({ id: 'fridge', quantity: 300, location: 'fridge' }),
      item({ id: 'freezer-open', quantity: 50, location: 'freezer', openedOn: DAY }),
    ]
    expect(stockNotices(lunch, view, stock, DAY, new Map([[FOODS.pollo.id, 250]]))).toEqual([])
  })

  it('avisa solo de lo que falta fuera del congelador y calcula low sobre esa falta', () => {
    const stock = [
      item({ id: 'fridge', quantity: 100, location: 'fridge' }),
      item({ id: 'freezer-open', quantity: 70, location: 'freezer', openedOn: DAY }),
    ]
    const [notice] = stockNotices(lunch, view, stock, DAY, new Map([[FOODS.pollo.id, 250]]))
    expect(notice).toMatchObject({ kind: 'opened', itemId: 'freezer-open', missing: 150, low: true })
  })

  it('omite el aviso del congelador si fuera cubre la necesidad dentro de la tolerancia', () => {
    const stock = [
      item({ id: 'fridge', quantity: 249.5, location: 'fridge' }),
      item({ id: 'freezer-open', quantity: 50, location: 'freezer', openedOn: DAY }),
    ]
    expect(stockNotices(lunch, view, stock, DAY, new Map([[FOODS.pollo.id, 250]]))).toEqual([])
  })

  it('con la comida a medias, la nevera solo tiene que cubrir a quien aún no ha comido', () => {
    // 150 g por persona: ya comió una, quedan 150 g en la nevera.
    const stock = [
      item({ id: 'fridge', quantity: 150, location: 'fridge' }),
      item({ id: 'freezer-open', quantity: 50, location: 'freezer', openedOn: DAY }),
    ]
    const whole = new Map([[FOODS.pollo.id, 300]])
    expect(stockNotices(lunch, view, stock, DAY, whole, new Map([[FOODS.pollo.id, 150]]))).toEqual([])
  })

  it('si ya han comido todos y en la nevera sobra, el abierto del congelador no avisa', () => {
    const stock = [
      item({ id: 'fridge', quantity: 50, location: 'fridge' }),
      item({ id: 'freezer-open', quantity: 50, location: 'freezer', openedOn: DAY }),
    ]
    expect(stockNotices(lunch, view, stock, DAY, new Map([[FOODS.pollo.id, 300]]), new Map())).toEqual([])
  })

  it('si ya han comido todos y fuera no queda nada, sigue preguntando por el culillo del congelador', () => {
    const stock = [item({ id: 'freezer-open', quantity: 20, location: 'freezer', openedOn: DAY })]
    const [notice] = stockNotices(lunch, view, stock, DAY, new Map([[FOODS.pollo.id, 300]]), new Map())
    expect(notice).toMatchObject({ kind: 'opened', itemId: 'freezer-open', missing: null, low: true })
  })

  it('un envase cerrado o de un alimento que no se come no avisa', () => {
    expect(stockNotices(lunch, view, [item()], DAY)).toEqual([])
    expect(stockNotices(lunch, view, [item({ foodId: FOODS.gambas.id, openedOn: '2026-10-30' })], DAY)).toEqual([])
  })

  it('un básico de despensa no avisa', () => {
    expect(stockNotices(lunch, view, [item({ foodId: FOODS.aove.id, openedOn: '2026-10-30' })], DAY)).toEqual([])
  })

  it('avisa de lo fijo que no es básico', () => {
    const zanahoria = item({ foodId: FOODS.zanahoria.id, quantity: 400, openedOn: DAY })
    expect(stockNotices(lunch, view, [zanahoria], DAY).map((notice) => notice.kind)).toEqual(['opened'])
  })

  it('un alimento que solo come quien está fuera no avisa', () => {
    const base = dayData()
    const away = buildDayView(
      dayData({
        plan: {
          ...base.plan,
          away: [
            { date: DAY, meal: 'lunch', userId: 'u1' },
            { date: DAY, meal: 'lunch', userId: 'u2' },
          ],
        },
      }),
      DAY,
    )
    const awayLunch = away.menu.find((entry) => entry.meal === 'lunch')!
    expect(stockNotices(awayLunch, away, [item({ openedOn: '2026-10-30' })], DAY)).toEqual([])
  })

  it('avisa aunque nadie tenga perfil y medida todavía', () => {
    const noTargets = buildDayView(dayData({ measurements: [] }), DAY)
    const noTargetsLunch = noTargets.menu.find((entry) => entry.meal === 'lunch')!
    expect(stockNotices(noTargetsLunch, noTargets, [item({ openedOn: '2026-10-30' })], DAY)).toHaveLength(1)
  })

  it('dos envases abiertos del mismo alimento dan dos avisos', () => {
    const stock = [item({ id: 's1', openedOn: '2026-10-30' }), item({ id: 's2', location: 'pantry', openedOn: DAY })]
    const notices = stockNotices(lunch, view, stock, DAY)
    expect(notices.map((notice) => notice.kind === 'opened' && notice.itemId)).toEqual(['s1', 's2'])
  })

  it('avisa de las raciones preparadas del plato, agrupadas por sitio', () => {
    const stock = [
      item({ id: 'p1', foodId: null, dishId: 'd-lentejas', location: 'freezer', quantity: 3 }),
      item({ id: 'p2', foodId: null, dishId: 'd-lentejas', location: 'freezer', quantity: 2 }),
      item({ id: 'p3', foodId: null, dishId: 'd-lentejas', location: 'fridge', quantity: 1 }),
      item({ id: 'p4', foodId: null, dishId: 'd-salmon', quantity: 4 }),
    ]
    expect(stockNotices(lunch, view, stock, DAY)).toEqual([
      { kind: 'prepared', dishId: 'd-lentejas', dishName: 'Lentejas con pollo', servings: 5, location: 'freezer', itemIds: ['p1', 'p2'] },
      { kind: 'prepared', dishId: 'd-lentejas', dishName: 'Lentejas con pollo', servings: 1, location: 'fridge', itemIds: ['p3'] },
    ])
  })

  it('sin stock no hay avisos', () => {
    expect(stockNotices(lunch, view, [], DAY)).toEqual([])
  })

  it('una comida sin opción solo avisa de lo que llevan las personas', () => {
    expect(stockNotices({ ...lunch, option: null }, view, [item({ foodId: null, dishId: 'd-lentejas' })], DAY)).toEqual([])
  })
})

describe('afterMealNotices', () => {
  const opened = (itemId: string, extra: { perishable?: boolean; low?: boolean } = {}) =>
    ({ kind: 'opened', itemId, perishable: false, low: false, ...extra }) as StockNotice

  it('con la comida confirmada quita «usa el abierto» y las raciones preparadas, y deja lo que aún pide algo', () => {
    const prepared = { kind: 'prepared', dishId: 'd1' } as StockNotice
    const notices = [opened('plain'), prepared, opened('spoils', { perishable: true }), opened('almost', { low: true })]

    expect(afterMealNotices(notices).map((notice) => (notice.kind === 'opened' ? notice.itemId : notice.kind))).toEqual(['spoils', 'almost'])
  })

  it('normaliza missing a null en avisos de una comida ya confirmada', () => {
    expect(afterMealNotices([{ ...opened('almost', { low: true }), missing: 25 } as StockNotice])).toMatchObject([
      { kind: 'opened', missing: null },
    ])
  })
})

describe('availableByFood / preparedByDish', () => {
  it('suma los lotes de un alimento y excluye los comprados para esa semana de la lista', () => {
    const items = [
      item({ id: 'a', quantity: 200 }),
      item({ id: 'b', quantity: 100, location: 'pantry' }),
      item({ id: 'c', quantity: 300, listWeek: '2026-11-09' }),
      item({ id: 'd', quantity: 50, listWeek: '2026-11-02' }),
      item({ id: 'e', foodId: null, dishId: 'd1', quantity: 2 }),
    ]
    expect(availableByFood(items).get(FOODS.pollo.id)).toBe(650)
    expect(availableByFood(items, new Set(['2026-11-09'])).get(FOODS.pollo.id)).toBe(350)
    expect(availableByFood(items, new Set(['2026-11-09', '2026-11-02'])).get(FOODS.pollo.id)).toBe(300)
    expect(availableByFood(items).has('d1')).toBe(false)
  })

  it('cuenta las raciones por plato e ignora los alimentos', () => {
    const items = [
      item({ id: 'a', foodId: null, dishId: 'd1', quantity: 2 }),
      item({ id: 'b', foodId: null, dishId: 'd1', quantity: 1, location: 'freezer' }),
      item({ id: 'c' }),
    ]
    expect(preparedByDish(items)).toEqual(new Map([['d1', 3]]))
  })
})

describe('afterFinishing', () => {
  const leche = makeFood('f-leche', 'Leche', 47, 3, 5, 2, {
    stockMode: 'by_pack',
    units: [{ id: 'u-brik', name: 'brik', grams: 1000 }],
    purchaseUnitId: 'u-brik',
  })
  const row = (quantity: number, openedOn: string | null = null) => ({
    id: 's1',
    foodId: leche.id,
    dishId: null,
    location: 'fridge' as const,
    openedOn,
    listWeek: null,
    createdAt: '2026-11-01T10:00:00Z',
    quantity,
  })

  it('de un lote cerrado sale un solo envase', () => {
    expect(afterFinishing(row(3000), leche)).toBe(2000)
  })

  it('un envase abierto, uno suelto o uno sin formato de envase se acaban enteros', () => {
    expect(afterFinishing(row(3000, '2026-11-08'), leche)).toBe(0)
    expect(afterFinishing(row(1000), leche)).toBe(0)
    expect(afterFinishing(row(3000), { ...leche, purchaseUnitId: null })).toBe(0)
    expect(afterFinishing(row(3000), undefined)).toBe(0)
  })
})

describe('groupByFood', () => {
  const atun = { ...makeFood('f-atun', 'Atún', 106, 25, 0, 1), units: [{ id: 'u-lata', name: 'lata', grams: 52 }], purchaseUnitId: 'u-lata' }
  const foods = new Map([[FOODS.pollo.id, FOODS.pollo], [atun.id, atun]])

  it('dos envases del mismo alimento en dos sitios son una fila con el total y los sitios', () => {
    const groups = groupByFood(
      [item({ id: 'a', quantity: 300 }), item({ id: 'b', location: 'freezer', quantity: 500, openedOn: '2026-11-01' })],
      foods,
    )
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ foodId: FOODS.pollo.id, total: 800, locations: ['fridge', 'freezer'], opened: 1 })
    expect(groupPlaceText(groups[0])).toBe('nevera y congelador · 1 abierto')
  })

  it('no saca los envases a 0, ni los platos preparados, y ordena por nombre', () => {
    const groups = groupByFood(
      [
        item({ id: 'a', quantity: 0 }),
        item({ id: 'b', foodId: null, dishId: 'd1', quantity: 3 }),
        item({ id: 'c', foodId: atun.id, quantity: 104 }),
        item({ id: 'd', quantity: 100 }),
      ],
      foods,
    )
    expect(groups.map((group) => group.name)).toEqual(['Atún', FOODS.pollo.name])
    expect(groups[1].total).toBe(100)
  })

  it('los sitios salen en orden nevera, despensa, congelador', () => {
    const [group] = groupByFood(
      [item({ id: 'a', location: 'freezer' }), item({ id: 'b', location: 'pantry' }), item({ id: 'c' })],
      foods,
    )
    expect(groupPlaceText(group)).toBe('nevera, despensa y congelador')
  })

  it('una fila con varios abiertos lo dice en plural', () => {
    const [group] = groupByFood(
      [item({ id: 'a', openedOn: '2026-11-01' }), item({ id: 'b', openedOn: '2026-11-02' })],
      foods,
    )
    expect(groupPlaceText(group)).toBe('nevera · 2 abiertos')
  })

  it('el total va en la unidad del alimento y, si es by_pack, en envases', () => {
    const [weighed] = groupByFood([item({ id: 'a', foodId: atun.id, quantity: 104 }), item({ id: 'b', foodId: atun.id, quantity: 52 })], foods)
    expect(groupQuantityText(weighed)).toBe('3 latas')
    const packed = new Map([[atun.id, { ...atun, stockMode: 'by_pack' as const }]])
    const [byPack] = groupByFood([item({ id: 'a', foodId: atun.id, quantity: 104 }), item({ id: 'b', foodId: atun.id, quantity: 52 })], packed)
    expect(groupQuantityText(byPack)).toBe('3 latas')
    const [partial] = groupByFood([item({ id: 'a', foodId: atun.id, quantity: 100 })], packed)
    expect(groupQuantityText(partial)).toBe('~2 latas')
    const [grams] = groupByFood([item({ id: 'a', quantity: 600 }), item({ id: 'b', quantity: 800 })], foods)
    expect(groupQuantityText(grams)).toBe('1,4 kg')
  })
})

describe('multipacks: se cuenta la unidad suelta', () => {
  const units = [
    { id: 'pack', name: 'Pack', grams: 480 },
    { id: 'ud', name: 'Ud', grams: 120 },
  ]
  const yogur = { units, portionUnitId: null, purchaseUnitId: 'pack', openUnitId: 'ud', stockMode: 'weighed', purchaseStepG: null } as unknown as Food
  const item = { dishId: null, quantity: 120, openedOn: null } as StockItem

  it('un yogur de un pack de 4 es «1 ud», no «¼ pack»', () => {
    expect(stockQuantityText(item, yogur)).toBe('1 ud')
    expect(stockQuantityText(item, { ...yogur, openUnitId: null })).toBe('1 ud')
  })

  it('«Se acabó» de un pack cerrado gasta una sola', () => {
    expect(afterFinishing({ ...item, quantity: 480 }, { ...yogur, stockMode: 'by_pack' })).toBe(360)
  })
})
