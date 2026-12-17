import { describe, expect, it } from 'vitest'
import { MAIN_KIND_FROM_JSON, MAIN_KIND_VALUES, MAIN_KINDS, mainKindOptionLabel, mainKindsFor } from './mainKinds'

describe('mainKinds', () => {
  it('formatea las opciones con solo tope', () => {
    expect(mainKindOptionLabel('lean')).toBe('Proteína magra · hasta 250 g')
  })

  it('con mínimo y tope dice el rango', () => {
    expect(mainKindOptionLabel('dry_carb')).toBe('Pasta, arroz o legumbre en seco · 40–100 g')
    expect(mainKindOptionLabel('tuber')).toBe('Patata, boniato o ñoquis · 100–250 g')
    expect(mainKindOptionLabel('bread')).toBe('Pan · 30–80 g')
  })

  it('ordena primero los tipos de hidrato', () => {
    expect(mainKindsFor('carb').slice(0, 3)).toEqual(['dry_carb', 'tuber', 'bread'])
  })

  it('devuelve los doce tipos en orden para otras categorías', () => {
    expect(mainKindsFor('other')).toEqual(Object.keys(MAIN_KINDS))
  })

  it('mapea cada clave JSON a un tipo conocido', () => {
    for (const kind of Object.values(MAIN_KIND_FROM_JSON)) expect(MAIN_KIND_VALUES).toContain(kind)
  })
})
