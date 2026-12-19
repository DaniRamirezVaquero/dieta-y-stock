import { describe, expect, it } from 'vitest'
import { readLastStore, rememberStore, type StoreStorage } from './lastStore'

const memory = (initial: Record<string, string> = {}): StoreStorage & { data: Record<string, string> } => {
  const data = { ...initial }
  return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => void (data[key] = value) }
}
const ALL = ['greengrocer', 'butcher', 'mercadona', 'other'] as const
const HOUSE = ['mercadona', 'other'] as const

describe('lastStore', () => {
  it('recuerda la última tienda elegida', () => {
    const storage = memory()
    rememberStore('butcher', storage)
    expect(readLastStore(ALL, 'mercadona', storage)).toBe('butcher')
  })

  it('sin nada guardado o con un valor raro, la de por defecto', () => {
    expect(readLastStore(ALL, 'mercadona', memory())).toBe('mercadona')
    expect(readLastStore(ALL, 'mercadona', memory({ 'compra.ultimaTienda': 'tienda-rara' }))).toBe('mercadona')
  })

  it('«Otra cosa de casa» nunca recibe frutería ni carnicería', () => {
    const storage = memory()
    rememberStore('greengrocer', storage)
    expect(readLastStore(HOUSE, 'mercadona', storage)).toBe('mercadona')
    rememberStore('other', storage)
    expect(readLastStore(HOUSE, 'mercadona', storage)).toBe('other')
  })

  it('si el almacenamiento falla, no rompe', () => {
    const broken: StoreStorage = {
      getItem: () => {
        throw new Error('denegado')
      },
      setItem: () => {
        throw new Error('denegado')
      },
    }
    expect(() => rememberStore('other', broken)).not.toThrow()
    expect(readLastStore(ALL, 'other', broken)).toBe('other')
  })
})
