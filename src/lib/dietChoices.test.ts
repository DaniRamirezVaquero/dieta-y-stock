import { describe, expect, it, vi } from 'vitest'
import { NO_DRINK } from '@/lib/dietOptions'
import type { DietItem, DietOption } from '@/lib/diets'
import { food } from '@/lib/dietTestKit'
import { diet, option, slot } from '@/lib/planTestKit'
import {
  MILK_KEY,
  choicesInput,
  draftFromDiet,
  drinkProposal,
  needsDrinkProposal,
  groupChoices,
  hasChanges,
  lightSlots,
  mainSlots,
  mainSlotsByWeek,
  pickItem,
  pickMainOption,
  proposeDrink,
  proposeImportDrink,
  toggleOption,
  validateDraft,
} from './dietChoices'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const item = (id: string, name: string): DietItem => ({
  id,
  dishId: null,
  foodId: `f-${id}`,
  name,
  amount: 1,
  unitName: null,
  unitGrams: null,
})
const unmarked = (id: string, name: string): DietOption => ({ ...option(id, name), selected: false })
const withBread: DietOption = {
  ...option('o-tostada', 'Tostada'),
  itemGroups: [{ group: 1, alternatives: [item('i-integral', 'Pan integral'), item('i-centeno', 'Pan de centeno')], selectedId: 'i-integral' }],
}

const BREAKFAST = slot('s-bk', 'breakfast', null, null, [withBread, unmarked('o-yogur', 'Yogur')])
const MID = slot('s-mid', 'mid_morning', null, null, [option('o-fruta', 'Fruta')])
const LUNCH = slot('s-lunch', 'lunch', 1, 1, [option('o-lentejas', 'Lentejas'), option('o-salmon', 'Salmón'), option('o-pasta', 'Pasta')])
const FREE = slot('s-free', 'dinner', 1, 6, [], true)
const DIET = {
  ...diet('d1', '2026-11-02', [BREAKFAST, MID, LUNCH, FREE]),
  breakfastDrink: { ...NO_DRINK, milkFoodId: 'f-leche', milkName: 'Leche', milkGrams: 150 },
}

describe('draftFromDiet', () => {
  it('refleja las marcas, los «o» elegidos y el café con leche guardados', () => {
    const draft = draftFromDiet(DIET)
    expect(draft.options['o-tostada']).toBe(true)
    expect(draft.options['o-yogur']).toBe(false)
    expect(draft.items['o-tostada|1']).toBe('i-integral')
    expect(draft.drink).toEqual({ coffeeFoodId: null, milkFoodId: 'f-leche', milkGrams: '150' })
  })

  it('en el almuerzo y la cena deja solo la primera marcada', () => {
    const draft = draftFromDiet(DIET)
    expect(['o-lentejas', 'o-salmon', 'o-pasta'].map((id) => draft.options[id])).toEqual([true, false, false])
  })

  it('un bloque sin ninguna marcada se lee como lo muestra el plan: todas, o la primera', () => {
    const slots = [
      slot('s-bk', 'breakfast', null, null, [unmarked('a', 'A'), unmarked('b', 'B')]),
      slot('s-lunch', 'lunch', null, null, [unmarked('c', 'C'), unmarked('d', 'D')]),
    ]
    expect(draftFromDiet(diet('d2', '2026-11-02', slots)).options).toEqual({ a: true, b: true, c: true, d: false })
  })

  it('con una propuesta de café con leche usa la propuesta', () => {
    const drink = { coffeeFoodId: 'f-cafe', milkFoodId: 'f-otra', milkGrams: '200' }
    expect(draftFromDiet(DIET, drink).drink).toEqual(drink)
  })
})

describe('secciones', () => {
  it('lightSlots no saca los bloques de una sola opción', () => {
    expect(lightSlots(DIET)).toEqual([{ meal: 'breakfast', slots: [{ slot: BREAKFAST, label: 'Todos los días' }] }])
  })

  it('mainSlots saca el almuerzo con alternativa con su semana y día', () => {
    expect(mainSlots(DIET)).toEqual([{ slot: LUNCH, label: 'Semana 1 · lunes' }])
  })

  it('mainSlots ordena por semana, día y comida', () => {
    const two = (id: string) => [option(`${id}-a`, 'A'), option(`${id}-b`, 'B')]
    const slots = [
      slot('c1', 'dinner', 1, 1, two('c1')),
      slot('a2', 'lunch', 2, 1, two('a2')),
      slot('a1m', 'lunch', 1, 2, two('a1m')),
      slot('a1', 'lunch', 1, 1, two('a1')),
    ]
    expect(mainSlots(diet('d3', '2026-11-02', slots)).map((choice) => choice.slot.id)).toEqual(['a1', 'c1', 'a1m', 'a2'])
  })

  it('groupChoices no saca el «o» de una opción desmarcada en el borrador', () => {
    const draft = draftFromDiet(DIET)
    expect(groupChoices(DIET, draft).map((choice) => [choice.option.id, choice.slotLabel])).toEqual([['o-tostada', 'Desayuno']])
    expect(groupChoices(DIET, toggleOption(draft, 'o-tostada', false))).toEqual([])
  })
})

describe('cambios', () => {
  it('pickMainOption deja una sola marcada en el bloque', () => {
    const all = { ...draftFromDiet(DIET), options: { 'o-lentejas': true, 'o-salmon': true, 'o-pasta': true } }
    expect(pickMainOption(all, LUNCH, 'o-salmon').options).toEqual({ 'o-lentejas': false, 'o-salmon': true, 'o-pasta': false })
  })

  it('pickItem cambia el elegido del «o»', () => {
    expect(pickItem(draftFromDiet(DIET), 'o-tostada', 1, 'i-centeno').items['o-tostada|1']).toBe('i-centeno')
  })

  it('hasChanges distingue un cambio y su vuelta atrás', () => {
    const base = draftFromDiet(DIET)
    const changed = toggleOption(base, 'o-yogur', true)
    expect(hasChanges(base, changed)).toBe(true)
    expect(hasChanges(base, toggleOption(changed, 'o-yogur', false))).toBe(false)
    expect(hasChanges(base, pickItem(base, 'o-tostada', 1, 'i-centeno'))).toBe(true)
    expect(hasChanges(base, { ...base, drink: { ...base.drink, milkGrams: '200' } })).toBe(true)
  })
})

describe('validateDraft', () => {
  it('pide al menos una opción en cada bloque ligero', () => {
    const draft = toggleOption(draftFromDiet(DIET), 'o-tostada', false)
    expect(validateDraft(DIET, draft)).toEqual({ key: 's-bk', message: 'Marca al menos una opción.' })
  })

  it.each(['0', '', '1001', 'mucha'])('rechaza la leche «%s»', (milkGrams) => {
    const base = draftFromDiet(DIET)
    expect(validateDraft(DIET, { ...base, drink: { ...base.drink, milkGrams } })).toEqual({
      key: MILK_KEY,
      message: 'De 1 a 1000 g.',
    })
  })

  it('sin leche no mira los gramos', () => {
    const base = draftFromDiet(DIET)
    expect(validateDraft(DIET, { ...base, drink: { coffeeFoodId: null, milkFoodId: null, milkGrams: '' } })).toBeNull()
  })

  it('admite decimales con coma', () => {
    const base = draftFromDiet(DIET)
    expect(validateDraft(DIET, { ...base, drink: { ...base.drink, milkGrams: '150,5' } })).toBeNull()
  })
})

describe('choicesInput', () => {
  it('manda todas las opciones, solo los elementos de un «o» y la leche en número', () => {
    const base = pickItem(draftFromDiet(DIET), 'o-tostada', 1, 'i-centeno')
    expect(choicesInput(DIET, { ...base, drink: { ...base.drink, milkGrams: '150,5' } })).toEqual({
      options: [
        { id: 'o-tostada', selected: true },
        { id: 'o-yogur', selected: false },
        { id: 'o-fruta', selected: true },
        { id: 'o-lentejas', selected: true },
        { id: 'o-salmon', selected: false },
        { id: 'o-pasta', selected: false },
      ],
      items: [
        { id: 'i-integral', selected: false },
        { id: 'i-centeno', selected: true },
      ],
      drink: { coffeeFoodId: null, milkFoodId: 'f-leche', milkGrams: 150.5 },
    })
  })

  it('sin leche manda unos gramos válidos', () => {
    const base = draftFromDiet(DIET)
    const drink = { coffeeFoodId: null, milkFoodId: null, milkGrams: '' }
    expect(choicesInput(DIET, { ...base, drink }).drink).toEqual({ coffeeFoodId: null, milkFoodId: null, milkGrams: 150 })
  })

  it('sin desayunos no toca el café con leche', () => {
    const onlyLunch = diet('d4', '2026-11-02', [LUNCH])
    expect(choicesInput(onlyLunch, draftFromDiet(onlyLunch)).drink).toBeNull()
  })
})

describe('mainSlotsByWeek', () => {
  const two = (id: string, week: 1 | 2 | null, marked = 2) =>
    slot(id, 'lunch', week, week === null ? null : 1, [
      option(`${id}-a`, 'A'),
      marked === 2 ? option(`${id}-b`, 'B') : unmarked(`${id}-b`, 'B'),
    ])

  it('agrupa por semana y cuenta las comidas sin elegir (con más de una opción marcada)', () => {
    const slots = mainSlots(diet('d8', '2026-11-02', [two('w2', 2), two('w1', 1, 1), two('w1b', 1)], { rotationWeeks: 2 }))

    expect(mainSlotsByWeek(slots).map((g) => [g.week, g.slots.map((c) => c.slot.id), g.pending])).toEqual([
      [1, ['w1', 'w1b'], 1],
      [2, ['w2'], 1],
    ])
  })

  it('las de todos los días van en su propio grupo, el primero', () => {
    const slots = mainSlots(diet('d9', '2026-11-02', [two('w1', 1), two('daily', null, 1)], { rotationWeeks: 2 }))

    expect(mainSlotsByWeek(slots).map((g) => [g.week, g.pending])).toEqual([
      [null, 0],
      [1, 1],
    ])
  })

  it('sin comidas con alternativa, no hay grupos', () => {
    expect(mainSlotsByWeek([])).toEqual([])
  })
})

describe('proposeDrink', () => {
  const foods = [food('f-leche', 'Leche Puleva Omega 3'), food('f-cafe', 'Café'), food('f-avena', 'Bebida de avena')]

  it('propone lo de la última dieta', () => {
    expect(proposeDrink(foods, { coffeeFoodId: null, milkFoodId: 'f-avena', milkGrams: 200 })).toEqual({
      coffeeFoodId: null,
      milkFoodId: 'f-avena',
      milkGrams: '200',
    })
  })

  it('descarta lo que ya no está en la casa', () => {
    expect(proposeDrink(foods, { coffeeFoodId: 'f-gone', milkFoodId: 'f-avena', milkGrams: 150 }).coffeeFoodId).toBeNull()
  })

  it('sin última dieta, por el nombre del alimento', () => {
    expect(proposeDrink([food('a', 'leche puleva omega 3'), food('b', 'Cafe')], null)).toEqual({
      coffeeFoodId: 'b',
      milkFoodId: 'a',
      milkGrams: '150',
    })
  })

  it('sin nada, sin café ni leche', () => {
    expect(proposeDrink([], null)).toEqual({ coffeeFoodId: null, milkFoodId: null, milkGrams: '150' })
  })
})

describe('drinkProposal', () => {
  const foods = [food('f-leche', 'Leche Puleva Omega 3'), food('f-cafe', 'Café')]
  const fresh = diet('d5', '2026-11-02', [slot('s-bk', 'breakfast', null, null, [option('a', 'A'), option('b', 'B')])])

  it('propone en una dieta que aún no ha pasado por el paso', () => {
    expect(drinkProposal(fresh, foods, null)).toEqual({ coffeeFoodId: 'f-cafe', milkFoodId: 'f-leche', milkGrams: '150' })
  })

  it('respeta «Sin leche» de quien toma el café solo', () => {
    const blackCoffee = { ...fresh, breakfastDrink: { ...NO_DRINK, coffeeFoodId: 'f-cafe', coffeeName: 'Café', chosen: true } }
    expect(drinkProposal(blackCoffee, foods, null)).toBeUndefined()
  })

  it('«Sin café» y «Sin leche» ya elegidos no se vuelven a proponer', () => {
    const nothing = { ...fresh, breakfastDrink: { ...NO_DRINK, chosen: true } }
    expect(needsDrinkProposal(nothing)).toBe(false)
    expect(drinkProposal(nothing, foods, null)).toBeUndefined()
  })

  it('sin elegir la bebida, propone aunque ya haya opciones desmarcadas', () => {
    const partial = diet('d6', '2026-11-02', [slot('s-bk', 'breakfast', null, null, [option('a', 'A'), unmarked('b', 'B')])])
    expect(needsDrinkProposal(partial)).toBe(true)
  })

  it('no propone encima de una bebida ya guardada, aunque no conste como elegida', () => {
    const imported = { ...fresh, breakfastDrink: { ...NO_DRINK, milkFoodId: 'f-avena', milkName: 'Avena' } }
    expect(drinkProposal(imported, foods, null)).toBeUndefined()
  })

  it('si la última dieta quedó «Sin café ni leche», no propone nada', () => {
    expect(drinkProposal(fresh, foods, { coffeeFoodId: null, milkFoodId: null, milkGrams: 150 })).toBeUndefined()
  })

  it('sin desayunos o sin nada que proponer, nada', () => {
    expect(drinkProposal(diet('d7', '2026-11-02', [LUNCH]), foods, null)).toBeUndefined()
    expect(drinkProposal(fresh, [], null)).toBeUndefined()
  })
})

describe('proposeImportDrink', () => {
  const foods = [food('f-leche', 'Leche Puleva Omega 3'), food('f-cafe', 'Café')]

  it('da por elegido lo heredado de la última dieta, también «Sin café ni leche»', () => {
    const none = { coffeeFoodId: null, milkFoodId: null, milkGrams: 150 }
    expect(proposeImportDrink(foods, none)).toEqual({ ...none, chosen: true })
  })

  it('sin última dieta ni alimentos que proponer, queda sin elegir', () => {
    expect(proposeImportDrink([], null).chosen).toBe(false)
  })

  it('una propuesta a medias no es una elección: sin la leche, «Sin leche» no queda fijado', () => {
    expect(proposeImportDrink([food('f-cafe', 'Café')], null)).toEqual({
      coffeeFoodId: 'f-cafe',
      milkFoodId: null,
      milkGrams: 150,
      chosen: false,
    })
    expect(proposeImportDrink([food('f-leche', 'Leche Puleva Omega 3')], null).chosen).toBe(false)
  })

  it('da los gramos en número', () => {
    expect(proposeImportDrink(foods, null)).toEqual({ coffeeFoodId: 'f-cafe', milkFoodId: 'f-leche', milkGrams: 150, chosen: true })
    expect(proposeImportDrink(foods, { coffeeFoodId: null, milkFoodId: 'f-leche', milkGrams: 187.5 }).milkGrams).toBe(187.5)
  })

  it('unos gramos fuera de rango vuelven a 150', () => {
    expect(proposeImportDrink(foods, { coffeeFoodId: null, milkFoodId: 'f-leche', milkGrams: 0 }).milkGrams).toBe(150)
  })
})

describe('opciones propias de la casa', () => {
  const own = (id: string, selected = true, extra: Partial<DietOption> = {}): DietOption => ({
    ...option(id, id),
    own: true,
    selected,
    ownOptionId: `ow-${id}`,
    ...extra,
  })
  const dinner = (options: DietOption[]) =>
    diet('d', '2026-11-02', [slot('s-d', 'dinner', null, null, options), slot('s-b', 'breakfast', null, null, [option('b1', 'B1'), option('b2', 'B2')])])

  it('en la cena las propias marcadas se conservan y la elegida es solo una de la dieta', () => {
    const d = dinner([option('a', 'A'), option('b', 'B'), own('p1'), own('p2', false)])
    const draft = draftFromDiet(d)

    expect(draft.options).toMatchObject({ a: true, b: false, p1: true, p2: false })
    const picked = pickMainOption(draft, d.slots[0], 'b')
    expect(picked.options).toMatchObject({ a: false, b: true, p1: true, p2: false })
  })

  it('las archivadas no se ofrecen, no cuentan para elegir y no se mandan', () => {
    const archived = own('old', false, { ownOptionId: undefined, archived: true })
    const d = dinner([option('a', 'A'), archived])

    expect(mainSlots(d)).toHaveLength(0)
    expect(draftFromDiet(d).options).not.toHaveProperty('old')
    expect(choicesInput(d, draftFromDiet(d)).options.map((o) => o.id)).not.toContain('old')
  })

  it('con propias, una cena con una sola de la dieta ya se puede elegir', () => {
    const d = dinner([option('a', 'A'), own('p1')])

    expect(mainSlots(d)).toHaveLength(1)
    expect(mainSlotsByWeek(mainSlots(d))[0].pending).toBe(0)
  })

  it('exige marcar al menos una en una comida ligera aunque haya propias', () => {
    const d = diet('d', '2026-11-02', [slot('s-b', 'breakfast', null, null, [option('b1', 'B1'), own('p1')])])
    const empty = toggleOption(toggleOption(draftFromDiet(d), 'b1', false), 'p1', false)

    expect(validateDraft(d, empty)?.key).toBe('s-b')
  })
})
