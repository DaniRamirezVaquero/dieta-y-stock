import { describe, expect, it, vi } from 'vitest'
import { draftFromDiet } from '@/lib/dietChoices'
import { diet, option, slot } from '@/lib/planTestKit'
import {
  isUntouched,
  matchPreviousDiet,
  matchSummary,
  proposedDraft,
  slotOrigin,
  withDefaults,
} from './dietChoicesMatch'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const unmarked = (id: string, name: string) => ({ ...option(id, name), selected: false })

const PREVIOUS = diet('p', '2026-10-19', [
  slot('p-bk', 'breakfast', null, null, [unmarked('p-tostada', 'Tostada'), option('p-yogur', 'Yogur')]),
  slot('p-lunch', 'lunch', 1, 1, [unmarked('p-lentejas', 'Lentejas'), option('p-salmon', 'Salmón')]),
  slot('p-dinner', 'dinner', 1, 1, [option('p-tortilla', 'Tortilla'), unmarked('p-sopa', 'Sopa')]),
])
const NEXT = diet('n', '2026-11-02', [
  slot('n-bk', 'breakfast', null, null, [option('n-tostada', 'Tostada'), option('n-yogur', 'Yogur')]),
  slot('n-lunch', 'lunch', 1, 1, [option('n-lentejas', 'Lentejas'), option('n-salmon', 'SALMÓN')]),
  slot('n-dinner', 'dinner', 1, 1, [option('n-merluza', 'Merluza'), option('n-pizza', 'Faji-pizza')]),
])

describe('matchPreviousDiet', () => {
  const base = draftFromDiet(NEXT)
  const match = matchPreviousDiet(NEXT, PREVIOUS, base)

  it('sin dieta anterior no hay propuesta', () => {
    expect(matchPreviousDiet(NEXT, null, base)).toBeNull()
  })

  it('marca por nombre lo que la dieta anterior tenía elegido (sin acentos ni mayúsculas)', () => {
    expect(match?.origins).toEqual({ 'n-bk': 'previous', 'n-lunch': 'previous', 'n-dinner': 'new' })
    expect(match?.draft.options).toMatchObject({ 'n-yogur': true, 'n-tostada': false, 'n-salmon': true, 'n-lentejas': false })
    expect(match).toMatchObject({ total: 3, matched: 2 })
  })

  it('en almuerzo y cena, lo nuevo sale sin marcar y al guardar se queda con la primera', () => {
    expect(match?.draft.options['n-merluza']).toBe(false)
    expect(match?.draft.options['n-pizza']).toBe(false)
    const filled = withDefaults(NEXT, match!.draft)
    expect(filled.options['n-merluza']).toBe(true)
    expect(filled.options['n-pizza']).toBe(false)
    expect(proposedDraft(NEXT, match, base)?.options['n-merluza']).toBe(true)
  })

  it('lo nuevo de desayuno, media mañana o merienda se queda como está (todo marcado)', () => {
    const fresh = diet('n2', '2026-11-02', [slot('s', 'breakfast', null, null, [option('a', 'Cereales'), option('b', 'Fruta')])])
    const result = matchPreviousDiet(fresh, PREVIOUS, draftFromDiet(fresh))
    expect(result?.origins.s).toBe('new')
    expect(result?.draft.options).toMatchObject({ a: true, b: true })
  })

  it('si la rotación cambia usa las elecciones de toda esa comida', () => {
    const other = diet('n3', '2026-11-02', [slot('s', 'lunch', 2, 4, [option('x', 'Salmón'), option('y', 'Pasta')])])
    const result = matchPreviousDiet(other, PREVIOUS, draftFromDiet(other))
    expect(result?.origins.s).toBe('previous')
    expect(result?.draft.options.x).toBe(true)
  })

  it('no toca las opciones propias', () => {
    const ownOption = { ...option('n-own', 'Mi bocata'), own: true }
    const withOwn = diet('n4', '2026-11-02', [slot('s', 'lunch', 1, 1, [option('a', 'Salmón'), option('b', 'Pasta'), ownOption])])
    const result = matchPreviousDiet(withOwn, PREVIOUS, draftFromDiet(withOwn))
    expect(result?.draft.options).toMatchObject({ a: true, b: false, 'n-own': true })
  })
})

describe('slotOrigin y matchSummary', () => {
  const base = draftFromDiet(NEXT)
  const match = matchPreviousDiet(NEXT, PREVIOUS, base)!
  const dinner = NEXT.slots[2]

  it('mantiene la etiqueta mientras no se toque y la quita al elegir', () => {
    expect(slotOrigin(match, NEXT.slots[1], match.draft)).toBe('previous')
    expect(slotOrigin(match, dinner, match.draft)).toBe('new')
    const picked = { ...match.draft, options: { ...match.draft.options, 'n-pizza': true } }
    expect(slotOrigin(match, dinner, picked)).toBeNull()
  })

  it('resume cuántas vienen marcadas y cuántas quedan nuevas', () => {
    expect(matchSummary(match, NEXT, match.draft)).toEqual({ total: 3, matched: 2, fresh: 1 })
    const picked = { ...match.draft, options: { ...match.draft.options, 'n-pizza': true } }
    expect(matchSummary(match, NEXT, picked)).toEqual({ total: 3, matched: 2, fresh: 0 })
  })
})

describe('isUntouched', () => {
  it('solo la dieta tal como sale de la importación (todo marcado)', () => {
    expect(isUntouched(NEXT)).toBe(true)
    expect(isUntouched(PREVIOUS)).toBe(false)
  })
})
