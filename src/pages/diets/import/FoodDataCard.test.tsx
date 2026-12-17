import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ImportDraft, NewFood } from '@/lib/dietImport'
import type { FoodData } from '@/lib/foodData'
import { emptyFoodDraft } from '@/lib/foods'
import type { FoodDataCallbacks, FoodDataState } from '@/lib/useFoodDataJob'

const job = vi.hoisted(() => ({
  state: { phase: 'idle' } as FoodDataState,
  blocked: false,
  callbacks: null as FoodDataCallbacks | null,
  start: vi.fn(),
  cancel: vi.fn(),
}))
vi.mock('@/lib/useFoodDataJob', () => ({
  BUSY_IMPORT_MESSAGE: 'Espera a que acabe la importación.',
  DATA_PRIVACY_TEXT: 'Solo se envía el nombre a Gemini (Google). Revisa lo que proponga.',
  useFoodDataJob: () => ({ ...job, available: true }),
}))
const copyText = vi.hoisted(() => vi.fn())
vi.mock('@/lib/clipboard', () => ({ copyText }))
// La búsqueda automática por nombre sale a la red: aquí no encuentra nada.
vi.mock('@/lib/dietFoodSearch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dietFoodSearch')>()),
  searchDraftMacros: async () => new Map(),
}))

import { FoodDataCard } from './FoodDataCard'
const CATALOG = { foods: [], dishes: [] }
import { useFoodDataCard } from './useFoodDataCard'

const food = (id: string, name: string, change: Partial<NewFood> = {}): NewFood => ({
  ...emptyFoodDraft(), id, name, origin: 'missing', replacement: null, ...change,
})
function draftWith(foods: NewFood[]): ImportDraft {
  const items = foods.map((item, index) => ({ key: `i${index}`, target: { kind: 'food', id: item.id }, amount: 100, unitName: null }))
  return {
    name: 'D', startsOn: '2026-01-01', firstMeal: 'lunch', rotationWeeks: 1, reusedDishIds: [], newUnits: [], newDishes: [], newFoods: foods,
    slots: [{ meal: 'lunch', week: null, isFree: false, options: [{ key: 'o', name: '', description: '', items }] }],
  } as unknown as ImportDraft
}

let latest: ImportDraft
let proposed: ReadonlySet<string>
const onReview = vi.fn()
function Harness({ initial }: { initial: ImportDraft }) {
  const [draft, setDraft] = useState(initial)
  latest = draft
  const card = useFoodDataCard(draft, CATALOG, setDraft)
  proposed = card.proposed
  return <FoodDataCard draft={draft} catalog={CATALOG} card={card} onReview={onReview} />
}

const KEFIR: FoodData = { macros: { kcal: 61, protein: 3.3, carbs: 4, fat: 3.5 }, unitGrams: new Map([['vaso', 200]]) }
const finish = (data: Map<string, FoodData>) => act(() => job.callbacks?.onDone(data))

describe('FoodDataCard', () => {
  beforeEach(() => {
    job.state = { phase: 'idle' }
    job.blocked = false
    job.callbacks = null
    vi.clearAllMocks()
    job.start.mockImplementation((_foods: unknown, callbacks: FoodDataCallbacks) => {
      job.callbacks = callbacks
    })
  })

  it('no sale si no falta nada', () => {
    const { container } = render(<Harness initial={draftWith([food('a', 'Pan', { kcal: '1', protein: '1', carbs: '1', fat: '1' })])} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('cuenta lo que falta y pide a Gemini solo los nombres', async () => {
    render(<Harness initial={draftWith([food('a', 'Kéfir', { units: [{ key: 'k', name: 'vaso', grams: '' }] }), food('b', 'Té')])} />)
    expect(screen.getByText(/2 alimentos no tienen macros y 1 unidad no tiene gramos\./)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: /Completar con Gemini/ }))
    expect(job.start).toHaveBeenCalledWith([{ name: 'Kéfir', units: ['vaso'] }, { name: 'Té', units: [] }], expect.anything())
  })

  it('con una importación en marcha el botón está deshabilitado', () => {
    job.blocked = true
    render(<Harness initial={draftWith([food('a', 'Kéfir')])} />)
    expect(screen.getByRole('button', { name: /Completar con Gemini/ })).toBeDisabled()
    expect(screen.getByText('Espera a que acabe la importación.')).toBeTruthy()
  })

  it('al terminar vuelca los datos, lo cuenta y ofrece revisar los alimentos', async () => {
    render(<Harness initial={draftWith([food('a', 'Kéfir', { units: [{ key: 'k', name: 'vaso', grams: '' }] })])} />)
    await userEvent.click(screen.getByRole('button', { name: /Completar con Gemini/ }))
    finish(new Map([['kefir', KEFIR]]))
    expect(latest.newFoods[0].kcal).toBe('61')
    expect(latest.newFoods[0].units[0].grams).toBe('200')
    expect(proposed.has('a')).toBe(true)
    expect(screen.getByRole('status')).toHaveTextContent('Propuestos los macros de 1 alimento y los gramos de 1 unidad. Revísalos antes de guardar.')
    expect(screen.queryByRole('button', { name: /Completar con Gemini/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Revisar los alimentos' }))
    expect(onReview).toHaveBeenCalled()
  })

  it('si Gemini no rellena nada, lo avisa y deja pedirlo otra vez', async () => {
    render(<Harness initial={draftWith([food('a', 'Kéfir')])} />)
    await userEvent.click(screen.getByRole('button', { name: /Completar con Gemini/ }))
    finish(new Map())
    expect(screen.getByRole('status')).toHaveTextContent('Gemini no ha traído datos de estos alimentos. Puedes pedirlo otra vez o escribirlos tú.')
    expect(screen.getByRole('button', { name: /Completar con Gemini/ })).toBeEnabled()
  })

  it('nunca toca un alimento cambiado por otro, ni lo pide', () => {
    const swapped = food('a', 'Kéfir', { replacement: 'x' as unknown as NewFood['replacement'] })
    const { container } = render(<Harness initial={draftWith([swapped])} />)
    expect(container).toBeEmptyDOMElement()
    expect(latest.newFoods[0].kcal).toBe('')
  })

  it('un fallo se avisa con role alert y ofrece copiar el prompt', async () => {
    job.state = { phase: 'failed', message: 'Gemini no responde ahora mismo.' }
    render(<Harness initial={draftWith([food('a', 'Kéfir')])} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Gemini no responde')
    copyText.mockResolvedValue('copied')
    await userEvent.click(screen.getByRole('button', { name: 'Copiar el prompt' }))
    expect(job.cancel).toHaveBeenCalled()
    expect(copyText.mock.calls[0][0]).toContain('- Kéfir')
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeTruthy()
  })

  it('trabajando muestra Buscando, el aviso de espera y permite cancelar', async () => {
    job.state = { phase: 'working' }
    render(<Harness initial={draftWith([food('a', 'Kéfir')])} />)
    expect(screen.getByRole('status')).toHaveTextContent('Buscando')
    expect(screen.getByRole('status')).toHaveTextContent('Puede tardar hasta un minuto.')
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(job.cancel).toHaveBeenCalled()
  })

  it('modo copiar el prompt: no gasta peticiones y aplica la respuesta pegada', async () => {
    copyText.mockResolvedValue('copied')
    render(<Harness initial={draftWith([food('a', 'Kéfir')])} />)
    await userEvent.click(screen.getByRole('button', { name: 'Prefiero copiar el prompt' }))
    expect(screen.getByText('Pídeselos a tu IA y pega aquí lo que te conteste.')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Copiar el prompt' }))
    expect(copyText.mock.calls[0][0]).toContain('- Kéfir')
    expect(copyText.mock.calls[0][0]).not.toContain('tienda')
    await userEvent.click(screen.getByLabelText(/Pega aquí su respuesta/))
    await userEvent.paste('{"alimentos_nuevos":[{"nombre":"Kéfir","kcal":61,"proteina":3.3,"hidratos":4,"grasa":3.5}]}')
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar respuesta' }))
    expect(latest.newFoods[0]).toMatchObject({ kcal: '61', fat: '3,5' })
    expect(job.start).not.toHaveBeenCalled()
  })

  it('una respuesta pegada que no vale se avisa', async () => {
    render(<Harness initial={draftWith([food('a', 'Kéfir')])} />)
    await userEvent.click(screen.getByRole('button', { name: 'Prefiero copiar el prompt' }))
    await userEvent.click(screen.getByLabelText(/Pega aquí su respuesta/))
    await userEvent.paste('hola')
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar respuesta' }))
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByLabelText(/Pega aquí su respuesta/)).toHaveFocus()
    await userEvent.type(screen.getByLabelText(/Pega aquí su respuesta/), 'x')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(latest.newFoods[0].kcal).toBe('')
  })
})
