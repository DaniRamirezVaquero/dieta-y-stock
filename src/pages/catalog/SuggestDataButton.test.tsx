import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FoodData } from '@/lib/foodData'
import { emptyFoodDraft, type FoodDraft } from '@/lib/foods'
import type { FoodDataCallbacks, FoodDataState } from '@/lib/useFoodDataJob'

const job = vi.hoisted(() => ({
  state: { phase: 'idle' } as FoodDataState,
  blocked: false,
  available: true,
  callbacks: null as FoodDataCallbacks | null,
  start: vi.fn(),
  cancel: vi.fn(),
}))
vi.mock('@/lib/useFoodDataJob', () => ({
  BUSY_IMPORT_MESSAGE: 'Espera a que acabe la importación.',
  DATA_PRIVACY_TEXT: 'Solo se envía el nombre a Gemini (Google). Revisa lo que proponga.',
  useFoodDataJob: () => job,
}))

import { SuggestDataButton } from './SuggestDataButton'

let current: FoodDraft
function Harness({ initial, searchPending }: { initial: FoodDraft; searchPending?: boolean }) {
  const [draft, setDraft] = useState(initial)
  current = draft
  return (
    <div>
      <input aria-label="Kcal" value={draft.kcal} readOnly />
      <button onClick={() => setDraft({ ...draft, name: 'Otro' })}>Renombrar</button>
      <SuggestDataButton draft={draft} searchPending={searchPending} onChange={(change) => setDraft((before) => ({ ...before, ...change }))} />
    </div>
  )
}
const base = (change: Partial<FoodDraft> = {}): FoodDraft => ({ ...emptyFoodDraft(), name: 'Kéfir', ...change })
const VASO = { key: 'k', name: 'vaso', grams: '' }
const KEFIR: FoodData = { macros: { kcal: 61, protein: 3.3, carbs: 4, fat: 3.5 }, unitGrams: new Map([['vaso', 200]]) }
const ask = () => userEvent.click(screen.getByRole('button', { name: /Proponer con Gemini/ }))
const done = (data: Map<string, FoodData>) => act(() => job.callbacks?.onDone(data))

describe('SuggestDataButton', () => {
  beforeEach(() => {
    job.state = { phase: 'idle' }
    job.blocked = false
    job.available = true
    job.callbacks = null
    job.start.mockReset()
    job.start.mockImplementation((_foods: unknown, callbacks: FoodDataCallbacks) => {
      job.callbacks = callbacks
    })
    job.cancel.mockReset()
  })

  it('no sale si no falta nada', () => {
    render(<Harness initial={base({ kcal: '1' })} />)
    expect(screen.queryByRole('button', { name: /Proponer con Gemini/ })).toBeNull()
  })

  it('sin nombre no sale (ni deshabilitado ni con aviso)', () => {
    render(<Harness initial={base({ name: '' })} />)
    expect(screen.queryByRole('button', { name: /Proponer con Gemini/ })).toBeNull()
    expect(screen.queryByText(/Solo se envía el nombre/)).toBeNull()
    expect(screen.queryByText('Escribe el nombre primero')).toBeNull()
  })

  it('mientras la búsqueda automática de macros puede rellenarlos no sale, ni el aviso de privacidad', () => {
    render(<Harness initial={base()} searchPending />)
    expect(screen.queryByRole('button', { name: /Proponer con Gemini/ })).toBeNull()
    expect(screen.queryByText(/Solo se envía el nombre/)).toBeNull()
  })

  it('con la búsqueda en marcha tampoco ofrece solo los gramos', () => {
    render(<Harness initial={base({ units: [VASO] })} searchPending />)
    expect(screen.queryByRole('button', { name: /Proponer con Gemini/ })).toBeNull()
  })

  it('con macros ya rellenos sigue ofreciendo los gramos de unidades caseras, aunque la búsqueda siga pendiente', () => {
    render(<Harness initial={base({ kcal: '61', units: [VASO] })} searchPending />)
    expect(screen.getByRole('button', { name: /Proponer con Gemini/ })).toBeEnabled()
    expect(screen.getByText(/^Propone los gramos de tus unidades. Solo se envía el nombre/)).toBeTruthy()
  })

  it('avisa de la privacidad y de lo que propone, y los gramos solo si faltan', () => {
    const { unmount } = render(<Harness initial={base()} />)
    expect(screen.getByText(/Solo se envía el nombre a Gemini/)).toBeTruthy()
    expect(screen.getByText(/^Propone los macros. Solo se envía/)).toBeTruthy()
    unmount()
    render(<Harness initial={base({ units: [VASO] })} />)
    expect(screen.getByText(/^Propone los macros y los gramos de tus unidades./)).toBeTruthy()
  })

  it('pide solo el nombre y las unidades vacías', async () => {
    render(<Harness initial={base({ units: [VASO, { key: 'l', name: 'lata', grams: '80' }] })} />)
    await ask()
    expect(job.start).toHaveBeenCalledWith([{ name: 'Kéfir', units: ['vaso'] }], expect.anything())
  })

  it('con una importación en marcha, deshabilitado', () => {
    job.blocked = true
    render(<Harness initial={base()} />)
    expect(screen.getByRole('button', { name: /Proponer con Gemini/ })).toBeDisabled()
  })

  it('rellena macros y gramos vacíos, deja el mensaje fijo y lleva el foco a kcal', async () => {
    render(<Harness initial={base({ units: [VASO] })} />)
    await ask()
    done(new Map([['kefir', KEFIR]]))
    expect(current.kcal).toBe('61')
    expect(current.units[0].grams).toBe('200')
    expect(screen.getByRole('status')).toHaveTextContent('Propuestos los macros y los gramos de 1 unidad. Revísalos antes de guardar.')
    expect(screen.queryByRole('button', { name: /Proponer con Gemini/ })).toBeNull()
    expect(screen.getByLabelText('Kcal')).toHaveFocus()
  })

  it('si solo se rellenan gramos, el foco va al mensaje', async () => {
    render(<Harness initial={base({ kcal: '60', units: [VASO] })} />)
    await ask()
    done(new Map([['kefir', { macros: null, unitGrams: new Map([['vaso', 200]]) }]]))
    expect(screen.getByRole('status')).toHaveFocus()
  })

  it('no pisa lo escrito entre medias', async () => {
    render(<Harness initial={base()} />)
    await ask()
    await userEvent.click(screen.getByText('Renombrar'))
    done(new Map([['kefir', KEFIR]]))
    expect(current.kcal).toBe('')
  })

  it('si cambió el nombre no aplica y avisa', async () => {
    render(<Harness initial={base()} />)
    await ask()
    await userEvent.click(screen.getByText('Renombrar'))
    done(new Map([['kefir', KEFIR]]))
    expect(screen.getByRole('alert')).toHaveTextContent('Has cambiado el nombre')
    expect(current.kcal).toBe('')
  })

  it('una respuesta sin datos de este alimento se avisa', async () => {
    render(<Harness initial={base()} />)
    await ask()
    done(new Map())
    expect(screen.getByRole('alert')).toHaveTextContent('Gemini no ha traído datos')
  })

  it('un fallo se avisa con role alert y deja pedirlo otra vez', async () => {
    render(<Harness initial={base()} />)
    await ask()
    act(() => job.callbacks?.onFail?.('Gemini no responde ahora mismo.'))
    expect(screen.getByRole('alert')).toHaveTextContent('Gemini no responde')
    expect(screen.getByRole('button', { name: /Proponer con Gemini/ })).toBeEnabled()
  })

  it('trabajando: Buscando, aviso de espera y Cancelar', async () => {
    job.state = { phase: 'working' }
    render(<Harness initial={base()} />)
    expect(screen.getByRole('status')).toHaveTextContent('Buscando…')
    expect(screen.getByRole('status')).toHaveTextContent('Puede tardar hasta un minuto.')
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(job.cancel).toHaveBeenCalled()
  })
})
