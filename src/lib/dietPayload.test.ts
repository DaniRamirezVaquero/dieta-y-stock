import { describe, expect, it } from 'vitest'
import fixture from '@/test/fixtures/dieta-ejemplo.json'
import { buildImportDraft, type Catalog, type ImportDraft } from './dietImport'
import { toImportPayload } from './dietPayload'
import { createMissingFoods, replaceNewFood, resolveFood, useOtherFood } from './dietProblems'
import { dietFileSchema } from './dietSchema'
import { counter, dish, food } from './dietTestKit'

// Catálogo con los nombres que la dieta de ejemplo espera encontrar ya cargados.
const UNITS: Array<[string, string, number]> = [['u-ud', 'ud', 100], ['u-loncha', 'loncha', 10], ['u-porcion', 'porción', 60]]
const FOOD_NAMES = [
  'Pan integral', 'Tomate', 'Fiambre de pavo 98 %', 'Yogur alto en proteínas', 'Copos de avena', 'Plátano', 'Manzana',
  'Queso fresco desnatado', 'Nueces', 'Pechuga de pollo', 'Arroz basmati', 'Cebolla', 'Leche de coco',
]
const catalog: Catalog = {
  foods: FOOD_NAMES.map((name, index) => food(`f-${index}`, name, UNITS)),
  dishes: ['Lentejas con verduras y pollo', 'Salmón a la plancha con patatas cocidas', 'Faji-pizza integral'].map((name, index) =>
    dish(`d-${index}`, name),
  ),
}
const pollo = catalog.foods.find((item) => item.name === 'Pechuga de pollo')!

function built(): ImportDraft {
  const file = dietFileSchema.parse(fixture)
  return buildImportDraft(file, catalog, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
}
const resolved = () => resolveFood(built(), 'Pollo troceado', pollo.id, catalog)
const save = (draft: ImportDraft, starts: string[] = []) => toImportPayload(draft, catalog, starts)

describe('toImportPayload', () => {
  it('arma el payload de la dieta de ejemplo ya resuelta', () => {
    const result = save(resolved())
    expect(result.error).toBeNull()
    const payload = result.data as { foods: any[]; units: any[]; dishes: any[]; diet: any }
    expect(payload.foods).toHaveLength(1)
    expect(payload.foods[0]).toMatchObject({ name: 'Curry en polvo', category: 'other', default_store: 'mercadona', is_pantry_staple: true })
    expect(payload.units).toEqual([{ id: expect.any(String), food_id: 'f-0', name: 'tostada', grams: 30 }])
    expect(payload.dishes).toHaveLength(2)
    expect(payload.dishes[0]).toMatchObject({ name: 'Pollo al curry con arroz', batch_friendly: true, fridge_days: 3 })
    expect(payload.dishes[0].ingredients).toHaveLength(5)
    expect(payload.dishes[0].steps).toHaveLength(4)
    expect(payload.dishes[0].ingredients.map((item: any) => [item.role, item.min_amount, item.max_amount])).toEqual([
      ['main_protein', 120, 200],
      ['main_carb', 60, 90],
      ['peripheral', null, null],
      ['peripheral', null, null],
      ['staple', null, null],
    ])
    const shared = payload.dishes[1]
    expect(shared.name).toBe('Arroz con pollo y queso fresco')
    expect(shared.ingredients.map((item: any) => [item.role, item.share_pct])).toEqual([
      ['main_protein', 60],
      ['main_protein', 40],
      ['main_carb', 100],
      ['peripheral', 100],
    ])
    expect(payload.dishes[0].ingredients.every((item: any) => item.share_pct === 100)).toBe(true)
    expect(payload.dishes[0].steps[0]).toBe('Dora el pollo troceado en una sartén con un poco de aceite.')
    expect(payload.diet).toMatchObject({ name: 'Dieta de ejemplo · 2 nov – 15 nov', starts_on: '2026-11-02', first_meal: 'breakfast', rotation_weeks: 2 })
    expect(payload.diet.slots).toHaveLength(31)
    const breakfast = payload.diet.slots[0]
    expect(breakfast).toMatchObject({ meal: 'breakfast', week: null, weekday: null, is_free: false })
    expect(breakfast.options[0].items[0]).toMatchObject({ food_id: 'f-0', amount: 2, dish_id: null })
    expect(breakfast.options[0].items[0].unit_id).toBe(payload.units[0].id)
    const free = payload.diet.slots.find((slot: any) => slot.is_free)
    expect(free).toMatchObject({ meal: 'dinner', weekday: 6, options: [] })
  })

  it('valida el nombre y la fecha', () => {
    const draft = resolved()
    expect(save({ ...draft, name: ' ' }).error).toEqual({ message: 'Escribe el nombre de la dieta.', field: 'name' })
    expect(save({ ...draft, name: 'x'.repeat(81) }).error?.field).toBe('name')
    expect(save({ ...draft, startsOn: '2026-02-30' }).error).toEqual({ message: 'Elige el día en que empieza.', field: 'startsOn' })
    expect(save(draft, ['2026-11-02']).error).toEqual({
      message: 'Ya tienes una dieta que empieza el 2 nov 2026. Elige otro día o borra la otra.',
      field: 'startsOn',
    })
  })

  it('no deja guardar con avisos pendientes', () => {
    expect(save(built()).error).toEqual({ message: 'Resuelve 1 aviso antes de guardar.', field: 'problems' })
  })

  it('descarta platos y alimentos nuevos que nadie usa', () => {
    const draft = resolved()
    const slots = draft.slots.map((slot) => ({
      ...slot,
      options: slot.options.map((option) => ({
        ...option,
        items: option.items.filter((item) => !(item.target.kind === 'dish' && draft.newDishes.some((d) => d.draft.id === (item.target as { id: string }).id))),
      })).filter((option) => option.items.length > 0),
    }))
    const result = save({ ...draft, slots: slots.filter((slot) => slot.isFree || slot.options.length > 0) })
    const payload = result.data as { foods: unknown[]; dishes: unknown[] }
    expect(payload.dishes).toEqual([])
    expect(payload.foods).toEqual([])
  })

  it('avisa de un plato nuevo inválido con su nombre', () => {
    const draft = resolved()
    const newDishes = draft.newDishes.map((item) => ({ ...item, draft: { ...item.draft, fridgeDays: '40' } }))
    expect(save({ ...draft, newDishes }).error).toEqual({
      message: 'Pollo al curry con arroz: Los días en nevera van de 1 a 14.',
      field: 'newDishes',
    })
  })

  it('avisa de un alimento nuevo inválido y de nombres repetidos', () => {
    const draft = resolved()
    const bad = draft.newFoods.map((item) => ({ ...item, kcal: '' }))
    expect(save({ ...draft, newFoods: bad }).error?.field).toBe('newFoods')
    const clash = draft.newFoods.map((item) => ({ ...item, name: 'tomate' }))
    expect(save({ ...draft, newFoods: clash }).error).toEqual({ message: 'Ya tienes un alimento con el nombre «tomate».', field: 'newFoods' })
    const dishClash = draft.newDishes.map((item) => ({ ...item, draft: { ...item.draft, name: 'FAJI-pizza integral' } }))
    expect(save({ ...draft, newDishes: dishClash }).error?.message).toContain('Ya tienes un plato con el nombre')
  })

  it('la unidad añadida en la revisión a un alimento nuevo se manda con su key como id', () => {
    const draft = resolved()
    const newFood = draft.newFoods[0]
    const added = { key: 'k-nueva', name: 'pizca', grams: '1' }
    const edited = { ...newFood, units: [...newFood.units, added] }
    const dishes = draft.newDishes.map((item) => ({
      ...item,
      draft: {
        ...item.draft,
        ingredients: item.draft.ingredients.map((ingredient) =>
          ingredient.foodId === newFood.id ? { ...ingredient, unitId: 'k-nueva' } : ingredient,
        ),
      },
    }))
    const payload = save({ ...draft, newFoods: [edited], newDishes: dishes }).data as { units: any[]; dishes: any[] }
    expect(payload.units).toContainEqual({ id: 'k-nueva', food_id: newFood.id, name: 'pizca', grams: 1 })
  })

  it('un nombre repetido dentro del catálogo no bloquea la importación', () => {
    const accents = { ...catalog, foods: [...catalog.foods, food('f-atun', 'Atún'), food('f-atun2', 'Atun')] }
    const result = toImportPayload(resolveFood(built(), 'Pollo troceado', pollo.id, accents), accents, [])
    expect(result.error).toBeNull()
  })

  it('un alimento nuevo cuyo nombre ya existe sin acentos sí bloquea', () => {
    const draft = resolved()
    const clash = draft.newFoods.map((item) => ({ ...item, name: 'plátano' }))
    expect(save({ ...draft, newFoods: clash }).error?.message).toBe('Ya tienes un alimento con el nombre «plátano».')
  })

  it('manda solo las unidades nuevas que se usan', () => {
    const draft = resolved()
    const extra = { id: 'u-extra', foodId: 'f-0', name: 'trocito', grams: 5 }
    const payload = save({ ...draft, newUnits: [...draft.newUnits, extra] }).data as { units: any[] }
    expect(payload.units.map((unit) => unit.name)).toEqual(['tostada'])
  })

  it('una unidad quitada de un alimento nuevo que usa un plato bloquea el guardado', () => {
    const draft = resolved()
    const newFood = draft.newFoods[0]
    const withUnit = { ...newFood, units: [{ key: 'u-pizca', id: 'u-pizca', name: 'pizca', grams: '1' }] }
    const dishes = draft.newDishes.map((item) => ({
      ...item,
      draft: {
        ...item.draft,
        ingredients: item.draft.ingredients.map((ingredient, index) =>
          index === 4 ? { ...ingredient, foodId: newFood.id, unitId: 'u-pizca', amount: '1' } : ingredient,
        ),
      },
    }))
    const base = { ...draft, newFoods: [withUnit], newDishes: dishes }
    expect(save(base).error).toBeNull()
    const next = replaceNewFood(base, { ...withUnit, units: [] }, catalog)
    expect(save(next).error?.field).toBe('problems')
  })

  it('una dieta de 3 semanas con bloques de la semana 3 se manda tal cual', () => {
    const draft = resolved()
    const slots = draft.slots.map((slot, index) => (index === 3 && slot.week !== null ? { ...slot, week: 3 as const } : slot))
    const payload = save({ ...draft, rotationWeeks: 3, slots }).data as { diet: { rotation_weeks: number; slots: any[] } }
    expect(payload.diet.rotation_weeks).toBe(3)
    expect(payload.diet.slots.some((slot) => slot.week === 3)).toBe(true)
    expect(save({ ...draft, rotationWeeks: 3, slots: slots.map((slot) => (slot.week === 3 ? { ...slot, week: 4 as const } : slot)) }).error).toEqual({
      message: 'La dieta tiene la semana 4: amplíala a 4 semanas.',
      field: 'slots',
    })
  })

  it('recortar semanas a propósito guarda sin las comidas que sobran (mejora 63)', () => {
    const draft = resolved()
    const payload = save({ ...draft, rotationWeeks: 1 }).data as { diet: { rotation_weeks: number; slots: Array<{ week: number | null }> } }
    expect(payload.diet.rotation_weeks).toBe(1)
    expect(payload.diet.slots.some((slot) => slot.week !== null && slot.week > 1)).toBe(false)
    expect(draft.slots.some((slot) => slot.week === 2)).toBe(true)
  })

  it('revisa las comidas sin opciones', () => {
    const draft = resolved()
    const empty = draft.slots.map((slot, index) => (index === 0 ? { ...slot, options: [] } : slot))
    expect(save({ ...draft, slots: empty }).error?.field).toBe('slots')
  })

  it('no muta el borrador', () => {
    const draft = resolved()
    const copy = structuredClone(draft)
    save(draft)
    expect(draft).toEqual(copy)
  })

  it('pide completar los datos de un alimento creado sin ellos', () => {
    const draft = createMissingFoods(built(), catalog, counter('n'))
    expect(save(draft).error).toEqual({ message: 'Completa los datos de «Pollo troceado».', field: 'newFoods' })
  })

  it('agrupa varios alimentos sin datos en un solo aviso', () => {
    const base = resolved()
    const empty = (id: string, name: string) => ({ ...base.newFoods[0], id, name, kcal: '', origin: 'missing' as const })
    const items = base.slots[0].options[0].items.slice(0, 1)
    const slots = [{ ...base.slots[0], options: [{ ...base.slots[0].options[0], items: [
      ...items,
      ...['a', 'b', 'c'].map((id) => ({ key: `k-${id}`, target: { kind: 'food' as const, id }, amount: 1, unitName: null, altGroup: null, selected: true })),
    ] }] }]
    const draft = { ...base, newFoods: [...base.newFoods, empty('a', 'A'), empty('b', 'B'), empty('c', 'C')], slots }
    expect(save(draft).error).toEqual({ message: 'Completa los datos de 3 alimentos nuevos.', field: 'newFoods' })
  })

  it('un alimento cambiado por otro no se guarda', () => {
    const created = createMissingFoods(built(), catalog, counter('n'))
    const swapped = useOtherFood(created, created.newFoods.find((item) => item.name === 'Pollo troceado')!.id, pollo.id, catalog)
    const result = save(swapped)
    expect(result.error).toBeNull()
    const payload = result.data as { foods: Array<{ name: string }> }
    expect(payload.foods.map((item) => item.name)).toEqual(['Curry en polvo'])
  })

  it('un alimento nuevo con el nombre de uno existente en plural sí bloquea', () => {
    const draft = resolved()
    const clash = draft.newFoods.map((item) => ({ ...item, name: 'Plátanos' }))
    expect(save({ ...draft, newFoods: clash }).error?.message).toBe('Ya tienes un alimento con el nombre «Plátanos».')
  })
})

describe('toImportPayload: «o», marcas y café con leche', () => {
  const withGroup = () => {
    const file = dietFileSchema.parse({
      version: 1,
      semanas: 1,
      comidas: [
        {
          comida: 'desayuno',
          opciones: [
            {
              nombre: 'Tostada',
              elementos: [
                { alimento: 'Pan integral', cantidad: 60, alternativas: [{ alimento: 'Pan de centeno', cantidad: 60 }] },
                { alimento: 'Tomate' },
              ],
            },
          ],
        },
      ],
      alimentos_nuevos: [
        { nombre: 'Pan de centeno', tipo: 'hidrato', kcal: 250, proteina: 8, hidratos: 45, grasa: 2, tienda: 'mercadona', ubicacion: 'despensa', conservacion: 'aguanta', tipo_principal: 'pan' },
      ],
    })
    return buildImportDraft(file, catalog, { today: '2026-11-02', hasPreviousDiet: false, newId: counter() })
  }

  it('manda el grupo y el elegido de cada «o», y las opciones marcadas', () => {
    const payload = save(withGroup()).data as { foods: any[]; diet: any }
    const [option] = payload.diet.slots[0].options
    expect(option.selected).toBe(true)
    expect(option.items.map((item: any) => [item.alt_group, item.selected])).toEqual([
      [1, true],
      [1, false],
      [null, true],
    ])
  })

  it('guarda un alimento que solo se usa como alternativa, con su conservación', () => {
    const payload = save(withGroup()).data as { foods: any[] }
    expect(payload.foods).toEqual([expect.objectContaining({ name: 'Pan de centeno', keeping: 'keeps' })])
  })

  it('manda main_kind de los alimentos nuevos a import_diet', () => {
    const payload = save(withGroup()).data as { foods: any[] }
    expect(payload.foods[0]).toHaveProperty('main_kind', 'bread')
  })

  it('lleva el café con leche en la dieta', () => {
    const drink = { coffeeFoodId: 'f-cafe', milkFoodId: null, milkGrams: 200, chosen: true }
    const payload = save({ ...withGroup(), breakfastDrink: drink }).data as { diet: any }
    expect(payload.diet).toMatchObject({ breakfast_coffee_food_id: 'f-cafe', breakfast_milk_food_id: null, breakfast_milk_g: 200 })
  })

  it('manda la bebida como elegida si la dieta tiene desayunos', () => {
    const drink = { coffeeFoodId: null, milkFoodId: null, milkGrams: 150, chosen: true }
    const payload = save({ ...withGroup(), breakfastDrink: drink }).data as { diet: Record<string, unknown> }
    expect(payload.diet.breakfast_drink_chosen).toBe(true)
  })

  it('sin nada que proponer, la bebida queda sin elegir', () => {
    const drink = { coffeeFoodId: null, milkFoodId: null, milkGrams: 150, chosen: false }
    const payload = save({ ...withGroup(), breakfastDrink: drink }).data as { diet: Record<string, unknown> }
    expect(payload.diet.breakfast_drink_chosen).toBe(false)
  })

  it('sin desayunos no hay paso de bebida: queda sin elegir', () => {
    const base = withGroup()
    const draft = {
      ...base,
      slots: base.slots.map((slot) => ({ ...slot, meal: 'lunch' as const })),
      firstMeal: 'lunch' as const,
      breakfastDrink: { coffeeFoodId: 'f-cafe', milkFoodId: null, milkGrams: 150, chosen: true },
    }
    const payload = save(draft).data as { diet: Record<string, unknown> }
    expect(payload.diet.breakfast_drink_chosen).toBe(false)
  })

  it('sin propuesta no manda el café con leche', () => {
    const payload = save(withGroup()).data as { diet: Record<string, unknown> }
    expect(Object.keys(payload.diet)).not.toContain('breakfast_milk_g')
  })
})
