import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { failure, success } from '@/lib/result'
import type { MealAddition } from '@/lib/mealAdditions'
import { addMealAddition, moveMealAddition, removeMealAddition, setAdditionGrams } from '@/lib/mealAdditions'
import { doseText, useAdditions, type AdditionNotice } from './useAdditions'

vi.mock('@/lib/mealAdditions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mealAdditions')>()),
  addMealAddition: vi.fn(),
  removeMealAddition: vi.fn(),
  setAdditionGrams: vi.fn(),
  moveMealAddition: vi.fn(),
}))

const who = { name: 'Daniel', meal: 'breakfast' as const }
const input = { date: '2026-12-05', meal: 'breakfast' as const, userId: 'u1', foodId: 'f1', grams: 30, kind: 'shake' as const }
const stored: MealAddition = { ...input, id: 'a1' }

function setup() {
  const onChanged = vi.fn()
  const notices: AdditionNotice[] = []
  const hook = renderHook(() => useAdditions({ householdId: 'h1', onChanged, onNotice: (notice) => notices.push(notice) }))
  return { ...hook, onChanged, notices }
}

beforeEach(() => vi.resetAllMocks())

describe('doseText', () => {
  it('dice la dosis en gramos, sin decimales', () => {
    expect(doseText(45)).toBe('45 g')
    expect(doseText(31.6)).toBe('32 g')
  })
})

describe('useAdditions', () => {
  it('add escribe, avisa con el mensaje y deshacer lo quita', async () => {
    vi.mocked(addMealAddition).mockResolvedValue(success(stored))
    vi.mocked(removeMealAddition).mockResolvedValue(success(null))
    const { result, onChanged, notices } = setup()
    await act(() => result.current.add(who, input, 'Batido'))
    expect(onChanged).toHaveBeenCalledOnce()
    expect(notices[0].message).toBe('Batido añadido en el desayuno de Daniel.')
    await notices[0].undo!()
    expect(removeMealAddition).toHaveBeenCalledWith('h1', 'a1')
  })

  it('un fallo se queda en error y no avisa ni recarga', async () => {
    vi.mocked(addMealAddition).mockResolvedValue(failure('Ya hay un batido ese día.'))
    const { result, onChanged, notices } = setup()
    await act(() => result.current.add(who, input, 'Batido'))
    expect(result.current.error).toBe('Ya hay un batido ese día.')
    expect(onChanged).not.toHaveBeenCalled()
    expect(notices).toEqual([])
    expect(result.current.busy).toBe(false)
  })

  it('raiseShake sobre un batido ya añadido cambia los gramos y deshacer los devuelve', async () => {
    vi.mocked(setAdditionGrams).mockResolvedValue(success(stored))
    const { result, notices } = setup()
    await act(() => result.current.raiseShake(who, { ...input, grams: 45 }, stored, '45 g'))
    expect(setAdditionGrams).toHaveBeenCalledWith('h1', 'a1', 45)
    expect(notices[0].message).toBe('Batido subido a 45 g en el desayuno de Daniel.')
    await notices[0].undo!()
    expect(setAdditionGrams).toHaveBeenLastCalledWith('h1', 'a1', 30)
  })

  it('raiseShake sin batido añadido (el del plan) lo crea y deshacer lo borra', async () => {
    vi.mocked(addMealAddition).mockResolvedValue(success(stored))
    vi.mocked(removeMealAddition).mockResolvedValue(success(null))
    const { result, notices } = setup()
    await act(() => result.current.raiseShake(who, input, null, '50 g'))
    expect(addMealAddition).toHaveBeenCalledWith('h1', input)
    await notices[0].undo!()
    expect(removeMealAddition).toHaveBeenCalledWith('h1', 'a1')
  })

  it('remove quita y deshacer lo vuelve a escribir sin id', async () => {
    vi.mocked(removeMealAddition).mockResolvedValue(success(null))
    vi.mocked(addMealAddition).mockResolvedValue(success(stored))
    const { result, notices } = setup()
    await act(() => result.current.remove(who, stored, 'Batido'))
    expect(notices[0].message).toBe('Batido quitado del desayuno de Daniel.')
    await notices[0].undo!()
    expect(addMealAddition).toHaveBeenCalledWith('h1', input)
  })

  it('move con otra dosis la cambia al pasar y deshacer devuelve comida y dosis', async () => {
    vi.mocked(moveMealAddition).mockResolvedValue(success(stored))
    vi.mocked(setAdditionGrams).mockResolvedValue(success(stored))
    const { result, notices } = setup()
    const move = { from: 'mid_morning' as const, to: 'snack' as const, grams: 45, foodId: 'f1', addition: stored }
    await act(() => result.current.move(who, move, input.date, 'u1'))
    expect(moveMealAddition).toHaveBeenCalledWith('h1', 'a1', 'snack')
    expect(setAdditionGrams).toHaveBeenCalledWith('h1', 'a1', 45)
    await notices[0].undo!()
    expect(moveMealAddition).toHaveBeenLastCalledWith('h1', 'a1', 'mid_morning')
    expect(setAdditionGrams).toHaveBeenLastCalledWith('h1', 'a1', 30)
  })

  it('move: si falla la nueva dosis, devuelve el batido a su comida y avisa del error', async () => {
    vi.mocked(moveMealAddition).mockResolvedValue(success(stored))
    vi.mocked(setAdditionGrams).mockResolvedValue(failure('No se ha podido guardar.'))
    const { result, notices } = setup()
    const move = { from: 'mid_morning' as const, to: 'snack' as const, grams: 45, foodId: 'f1', addition: stored }
    await act(() => result.current.move(who, move, input.date, 'u1'))
    expect(moveMealAddition).toHaveBeenLastCalledWith('h1', 'a1', 'mid_morning')
    expect(result.current.error).toBe('No se ha podido guardar.')
    expect(notices).toEqual([])
  })

  it('move cambia de comida un batido añadido y deshacer lo devuelve', async () => {
    vi.mocked(moveMealAddition).mockResolvedValue(success(stored))
    const { result, onChanged, notices } = setup()
    const move = { from: 'mid_morning' as const, to: 'snack' as const, grams: 30, foodId: 'f1', addition: stored }
    await act(() => result.current.move({ name: 'Daniel', meal: 'snack' }, move, input.date, 'u1'))
    expect(moveMealAddition).toHaveBeenCalledWith('h1', 'a1', 'snack')
    expect(onChanged).toHaveBeenCalledOnce()
    expect(notices[0].message).toBe('Batido de Daniel pasado a la merienda.')
    await notices[0].undo!()
    expect(moveMealAddition).toHaveBeenLastCalledWith('h1', 'a1', 'mid_morning')
  })

  it('move del batido del plan lo escribe en la comida de destino y deshacer lo borra', async () => {
    vi.mocked(addMealAddition).mockResolvedValue(success(stored))
    vi.mocked(removeMealAddition).mockResolvedValue(success(null))
    const { result, notices } = setup()
    const move = { from: 'mid_morning' as const, to: 'snack' as const, grams: 30, foodId: 'f1', addition: null }
    await act(() => result.current.move({ name: 'Daniel', meal: 'snack' }, move, input.date, 'u1'))
    expect(addMealAddition).toHaveBeenCalledWith('h1', { ...input, meal: 'snack' })
    await notices[0].undo!()
    expect(removeMealAddition).toHaveBeenCalledWith('h1', 'a1')
  })
})
