import { describe, expect, it } from 'vitest'
import { buildImportDraft, type SlotDraft } from './dietImport'
import { useOtherDish as swapDish, undoOtherDish } from './dietMissingDishes'
import type { MealType, RotationWeek, Weekday } from './dietLabels'
import { useOtherFood as swapFood, undoOtherFood } from './dietProblems'
import {
  copyDraftDays,
  copySources,
  dailyMeals,
  dayPhrase,
  expandRepeats,
  mealList,
  missingDays,
  weekGaps,
  type DaySlot,
} from './dietRepeats'
import { dietFileSchema } from './dietSchema'
import { CATALOG, counter } from './dietTestKit'

type Json = Record<string, unknown>

const option = (nombre: string) => ({ nombre, elementos: [{ plato: 'Lentejas con verduras' }] })
const block = (dia: string, extra: Json = {}) => ({ comida: 'cena', semana: 1, dia, opciones: [option(dia)], ...extra })
const repeat = (dia: string, from: string, week = 1) =>
  block(dia, { opciones: [], repite: { semana: week, dia: from } })
const comidas = (...slots: Json[]) => dietFileSchema.parse({ version: 1, semanas: 2, comidas: slots }).comidas

describe('expandRepeats', () => {
  it('copia las opciones del original en un objeto propio y no toca la entrada', () => {
    const input = comidas(block('lunes'), repeat('martes', 'lunes'))
    const { slots, dropped } = expandRepeats(input)
    expect(dropped).toBe(0)
    expect(slots[1]).toMatchObject({ dia: 'martes', repite: null, libre: false })
    expect(slots[1].opciones).toEqual(slots[0].opciones)
    expect(slots[1].opciones[0]).not.toBe(slots[0].opciones[0])
    expect(input[1].opciones).toEqual([])
  })

  it('sigue cadenas y copia un día libre como libre', () => {
    const { slots } = expandRepeats(
      comidas(repeat('miercoles', 'martes'), repeat('martes', 'lunes'), block('lunes'), block('jueves', { libre: true, opciones: [] }), repeat('viernes', 'jueves')),
    )
    expect(slots[0].opciones.map((item) => item.nombre)).toEqual(['lunes'])
    expect(slots[4]).toMatchObject({ dia: 'viernes', libre: true, opciones: [] })
  })

  it('descarta ciclos y originales que no existen, también de otra comida', () => {
    const cycle = expandRepeats(comidas(repeat('lunes', 'martes'), repeat('martes', 'lunes')))
    expect(cycle).toEqual({ slots: [], dropped: 2 })
    const missing = expandRepeats(
      comidas(block('lunes', { comida: 'almuerzo' }), repeat('martes', 'lunes'), repeat('jueves', 'viernes')),
    )
    expect(missing.slots).toHaveLength(1)
    expect(missing.dropped).toBe(2)
  })
})

const at = (meal: MealType, week: RotationWeek | null, weekday: Weekday | null): DaySlot => ({ meal, week, weekday })
const days = (meal: MealType, week: RotationWeek, ...weekdays: Weekday[]) => weekdays.map((day) => at(meal, week, day))
const WORKDAYS: Weekday[] = [1, 2, 3, 4, 5]
const ALL: Weekday[] = [...WORKDAYS, 6, 7]
const mains = (week: RotationWeek, ...weekdays: Weekday[]) => [
  ...days('lunch', week, ...weekdays),
  ...days('dinner', week, ...weekdays),
]
const SHORT_SECOND = [at('breakfast', null, null), ...mains(1, ...ALL), ...mains(2, ...WORKDAYS)]

describe('días que faltan', () => {
  it('solo cuentan las comidas que van por días', () => {
    expect(dailyMeals(SHORT_SECOND)).toEqual(['lunch', 'dinner'])
    // Con un bloque de «todos los días», ningún día se queda sin esa comida.
    expect(dailyMeals([at('snack', null, null), at('snack', 1, 6)])).toEqual([])
  })

  it('en la revisión, los que otra semana sí trae', () => {
    expect(missingDays(SHORT_SECOND, 2, 'otherWeek')).toEqual([
      { week: 2, weekday: 6, meals: ['lunch', 'dinner'] },
      { week: 2, weekday: 7, meals: ['lunch', 'dinner'] },
    ])
  })

  it('en la ficha, cualquiera; en la revisión, ninguno si nadie lo trae', () => {
    const slots = [...mains(1, ...WORKDAYS), ...mains(2, ...WORKDAYS)]
    expect(missingDays(slots, 2, 'any').map((day) => [day.week, day.weekday])).toEqual([[1, 6], [1, 7], [2, 6], [2, 7]])
    expect(missingDays(slots, 2, 'otherWeek')).toEqual([])
  })

  it('una semana entera sin bloques también falta; con una sola semana no hay aviso', () => {
    expect(missingDays(mains(1, ...ALL), 2, 'otherWeek')).toHaveLength(7)
    expect(weekGaps(mains(1, ...WORKDAYS), 1)).toEqual([])
  })

  it('propone la semana anterior más cercana que lo tenga todo y, si no, la siguiente', () => {
    const slots = [...mains(1, 1, 6), ...mains(2, 1), ...mains(3, 1, 6, 7)]
    expect(weekGaps(slots, 3)).toEqual([
      { week: 1, days: [{ weekday: 7, meals: ['lunch', 'dinner'], fromWeek: 3 }] },
      {
        week: 2,
        days: [
          { weekday: 6, meals: ['lunch', 'dinner'], fromWeek: 1 },
          { weekday: 7, meals: ['lunch', 'dinner'], fromWeek: 3 },
        ],
      },
    ])
  })

  it('si ninguna semana trae las dos comidas, cada una de donde esté', () => {
    const slots = [...days('lunch', 1, 6), ...days('dinner', 2, 6), ...mains(3, 1)]
    expect(weekGaps(slots, 3).find((gap) => gap.week === 3)?.days).toEqual([
      { weekday: 6, meals: ['lunch'], fromWeek: 1 },
      { weekday: 6, meals: ['dinner'], fromWeek: 2 },
    ])
  })

  it('para «Copiar de…», primero el mismo día de otras semanas y luego los demás', () => {
    const slots = [...days('dinner', 1, 6, 1), ...mains(2, 2), ...days('lunch', 3, 6)]
    expect(copySources(slots, { week: 2, weekday: 6, meals: ['lunch', 'dinner'] })).toEqual([
      { week: 1, weekday: 6, meals: ['dinner'] },
      { week: 3, weekday: 6, meals: ['lunch'] },
      { week: 1, weekday: 1, meals: ['dinner'] },
      { week: 2, weekday: 2, meals: ['lunch', 'dinner'] },
    ])
  })

  it('nombra días y comidas', () => {
    expect(dayPhrase(2, 6, true)).toBe('sábado de la semana 2')
    expect(dayPhrase(1, 7, false)).toBe('domingo')
    expect(mealList(['dinner', 'lunch'], 'ni')).toBe('almuerzo ni cena')
    expect(mealList(['breakfast', 'lunch', 'dinner'], 'y')).toBe('desayuno, almuerzo y cena')
  })
})

// Cena del sábado de la semana 1 con un plato que nadie declaró y un alimento nuevo.
function draftWithSaturday() {
  const file = dietFileSchema.parse({
    version: 1,
    semanas: 2,
    comidas: [
      {
        comida: 'cena',
        semana: 1,
        dia: 'sabado',
        opciones: [{ nombre: 'Cena', elementos: [{ plato: 'Lentejas con verduras' }, { alimento: 'Kéfir', cantidad: 1, unidad: 'vaso' }] }],
      },
    ],
    alimentos_nuevos: [
      { nombre: 'Kéfir', tipo: 'otro', kcal: 60, proteina: 3, hidratos: 4, grasa: 3, tienda: 'mercadona', ubicacion: 'nevera', unidades: [{ nombre: 'vaso', gramos: 200 }] },
    ],
  })
  return buildImportDraft(file, CATALOG, { today: '2026-11-01', hasPreviousDiet: false, newId: counter() })
}
const COPY = { meal: 'dinner', fromWeek: 1, toWeek: 2, weekday: 6 } as const
const targets = (slot: SlotDraft) => slot.options.flatMap((item) => item.items.map((entry) => entry.target))
const keys = (slot: SlotDraft) => [slot.key, ...slot.options.flatMap((item) => [item.key, ...item.items.map((entry) => entry.key)])]

describe('copyDraftDays', () => {
  it('crea un bloque con claves nuevas y lo mismo dentro', () => {
    const draft = draftWithSaturday()
    const next = copyDraftDays(draft, [COPY], counter('copy'))
    const [source, copy] = next.slots
    expect(copy).toMatchObject({ meal: 'dinner', week: 2, weekday: 6, isFree: false })
    expect(targets(copy)).toEqual(targets(source))
    expect(keys(copy).filter((key) => keys(source).includes(key))).toEqual([])
    expect(draft.slots).toHaveLength(1)
  })

  it('no pisa un bloque que ya existe ni inventa un origen', () => {
    const once = copyDraftDays(draftWithSaturday(), [COPY, COPY], counter('copy'))
    expect(once.slots).toHaveLength(2)
    expect(copyDraftDays(once, [{ ...COPY, weekday: 7 }]).slots).toHaveLength(2)
  })

  it('«Deshacer» de «Usar otro» alimento también deshace las copias', () => {
    const draft = draftWithSaturday()
    const kefir = draft.newFoods[0]
    const swapped = swapFood(draft, kefir.id, 'f-tomate', CATALOG)
    const copied = copyDraftDays(swapped, [COPY], counter('copy'))
    const undone = undoOtherFood(copied, kefir.id, CATALOG)
    expect(undone.slots.map((slot) => targets(slot)[1])).toEqual([
      { kind: 'food', id: kefir.id },
      { kind: 'food', id: kefir.id },
    ])
    expect(undone.slots.map((slot) => slot.options[0].items[1].unitName)).toEqual(['vaso', 'vaso'])
  })

  it('«Deshacer» de «Usar otro» plato también deshace las copias', () => {
    const file = dietFileSchema.parse({
      version: 1,
      semanas: 2,
      comidas: [{ comida: 'cena', semana: 1, dia: 'sabado', opciones: [{ nombre: 'Cena', elementos: [{ plato: 'Hummus' }] }] }],
      platos_nuevos: [{ nombre: 'Hummus', ingredientes: [{ alimento: 'Tomate', papel: 'basico' }] }],
    })
    const draft = buildImportDraft(file, CATALOG, { today: '2026-11-01', hasPreviousDiet: false, newId: counter() })
    const hummus = draft.newDishes[0].draft.id
    const copied = copyDraftDays(swapDish(draft, hummus, 'd-lentejas', CATALOG), [COPY], counter('copy'))
    const undone = undoOtherDish(copied, hummus)
    expect(undone.slots.map((slot) => targets(slot)[0])).toEqual([
      { kind: 'dish', id: hummus },
      { kind: 'dish', id: hummus },
    ])
  })
})
