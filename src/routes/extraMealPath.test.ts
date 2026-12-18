import { describe, expect, it } from 'vitest'
import { extraMealPath } from './paths'

describe('extraMealPath', () => {
  it('sin opciones va al formulario de hoy', () => {
    expect(extraMealPath()).toBe('/comida-puntual')
  })

  it('lleva la fecha y la vista de «Hoy»', () => {
    expect(extraMealPath({ date: '2026-12-17', scope: 'house' })).toBe('/comida-puntual?fecha=2026-12-17&vista=casa')
  })

  it('«Mi día» no lleva vista', () => {
    expect(extraMealPath({ date: '2026-12-17', scope: 'mine' })).toBe('/comida-puntual?fecha=2026-12-17')
  })

  it('editar lleva el id de la puntual', () => {
    expect(extraMealPath({ date: '2026-12-17', edit: 'e1', scope: 'house' })).toBe('/comida-puntual?fecha=2026-12-17&editar=e1&vista=casa')
  })
})
