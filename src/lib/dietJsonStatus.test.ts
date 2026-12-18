import { describe, expect, it, vi } from 'vitest'
import { inspectDietJson, jsonSize, looksTruncated } from './dietJsonStatus'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const FILE = {
  version: 1,
  semanas: 2,
  nombre: 'Demo',
  comidas: [
    {
      comida: 'almuerzo',
      semana: 1,
      dia: 'lunes',
      opciones: [
        { nombre: 'Lentejas', elementos: [{ plato: 'Lentejas estofadas' }] },
        { nombre: 'Pollo', elementos: [{ plato: 'Pollo a la plancha' }, { plato: 'lentejas estofadas' }] },
      ],
    },
  ],
}
const JSON_TEXT = JSON.stringify(FILE)

describe('looksTruncated', () => {
  it('detecta lo que se corta dentro de una cadena, una lista o un objeto', () => {
    expect(looksTruncated(JSON_TEXT.slice(0, 60))).toBe(true)
    expect(looksTruncated(JSON_TEXT.slice(0, -1))).toBe(true)
    expect(looksTruncated('{"a": [1, 2,')).toBe(true)
    expect(looksTruncated('{"a":')).toBe(true)
  })

  it('un JSON entero, con vallas o sin llaves, no está cortado', () => {
    expect(looksTruncated(JSON_TEXT)).toBe(false)
    expect(looksTruncated('```json\n' + JSON_TEXT + '\n```')).toBe(false)
    expect(looksTruncated('hola')).toBe(false)
  })

  it('las llaves y comillas dentro de un texto no cuentan', () => {
    expect(looksTruncated('{"a": "una { llave y \\" comilla"}')).toBe(false)
  })
})

describe('jsonSize', () => {
  it('cuenta caracteres y KB (mínimo 1 si hay algo)', () => {
    expect(jsonSize('')).toEqual({ chars: 0, kb: 0 })
    expect(jsonSize('{}')).toEqual({ chars: 2, kb: 1 })
    expect(jsonSize('a'.repeat(2048)).kb).toBe(2)
  })
})

describe('inspectDietJson', () => {
  it('vacío', () => {
    expect(inspectDietJson('  ').kind).toBe('empty')
  })

  it('válido: semanas y platos distintos (sin distinguir mayúsculas)', () => {
    const status = inspectDietJson(JSON_TEXT)
    expect(status).toMatchObject({ kind: 'valid', weeks: 2, dishes: 2 })
  })

  it('cortado: falta el final', () => {
    expect(inspectDietJson(JSON_TEXT.slice(0, 120)).kind).toBe('truncated')
  })

  it('JSON entero que no encaja con la plantilla: errores', () => {
    const status = inspectDietJson('{"version": 2}')
    expect(status.kind).toBe('invalid')
    if (status.kind === 'invalid') expect(status.errors.length).toBeGreaterThan(0)
  })

  it('texto que no es JSON ni está cortado: inválido', () => {
    expect(inspectDietJson('esto no es un json').kind).toBe('invalid')
  })
})
