import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'

const { search } = vi.hoisted(() => ({ search: vi.fn() }))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: search }))

import { MercadonaPicker } from './MercadonaPicker'

const product = (id: string, name: string): MercadonaProduct => ({
  id, name, packaging: 'Bandeja', thumbnailUrl: null, sizeFormat: 'kg', unitSize: 0.52, totalUnits: null, unitName: null,
  packSize: null, drainedWeight: null, approx: true, isPack: false, ean: null, categoryId: null,
})
const FILETES = product('1', 'Filetes pechuga de pollo')
const ENTERAS = product('2', 'Pechugas enteras de pollo')

async function type(text: string) {
  fireEvent.change(screen.getByLabelText('Buscar en Mercadona'), { target: { value: text } })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  search.mockReset()
})
afterEach(() => vi.useRealTimers())

describe('MercadonaPicker', () => {
  it('lista las propuestas con su formato y marca la elegida', () => {
    render(<MercadonaPicker suggestions={[FILETES, ENTERAS]} selectedId="1" onChoose={() => {}} />)
    expect(screen.getByRole('button', { name: /Filetes pechuga de pollo/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: /Pechugas enteras/ }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getAllByText('Bandeja · ≈520 g')).toHaveLength(2)
  })

  it('elegir una propuesta llama a onChoose con el producto', () => {
    const onChoose = vi.fn()
    render(<MercadonaPicker suggestions={[FILETES]} selectedId={null} onChoose={onChoose} />)
    fireEvent.click(screen.getByRole('button', { name: /Filetes/ }))
    expect(onChoose).toHaveBeenCalledWith(FILETES)
  })

  it('espera 300 ms antes de buscar y no busca con 1 carácter', async () => {
    search.mockResolvedValue({ data: [ENTERAS], error: null })
    render(<MercadonaPicker suggestions={[]} selectedId={null} onChoose={() => {}} />)
    await type('p')
    expect(search).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Buscar en Mercadona'), { target: { value: 'pechuga' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299)
    })
    expect(search).not.toHaveBeenCalled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith('pechuga', 'food')
    expect(screen.getByRole('button', { name: /Pechugas enteras/ })).toBeTruthy()
  })

  it('con varias pulsaciones seguidas solo busca la última', async () => {
    search.mockResolvedValue({ data: [], error: null })
    render(<MercadonaPicker suggestions={[]} selectedId={null} onChoose={() => {}} />)
    fireEvent.change(screen.getByLabelText('Buscar en Mercadona'), { target: { value: 'pe' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    await type('pechuga')
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith('pechuga', 'food')
  })

  it('muestra «Sin resultados» y el error de búsqueda', async () => {
    search.mockResolvedValue({ data: [], error: null })
    render(<MercadonaPicker suggestions={[]} selectedId={null} onChoose={() => {}} />)
    await type('zzzz')
    expect(screen.getByText('Sin resultados')).toBeTruthy()
    search.mockResolvedValue({ data: null, error: { message: 'x' } })
    await type('yyyy')
    expect(screen.getByRole('alert').textContent).toBe('No hemos podido buscar. Vuelve a intentarlo.')
  })

  it('busca al abrir con una consulta inicial y descarta la respuesta si se desmonta', async () => {
    let resolve: (value: unknown) => void = () => {}
    search.mockReturnValue(new Promise((r) => (resolve = r)))
    const { unmount } = render(<MercadonaPicker suggestions={[]} selectedId={null} onChoose={() => {}} initialQuery="Pollo" />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(search).toHaveBeenCalledWith('Pollo', 'food')
    expect(screen.getByText('Buscando productos…')).toBeTruthy()
    unmount()
    await act(async () => resolve({ data: [FILETES], error: null }))
  })

  it('con scope all busca también casa (ticket); sin scope, solo comida', async () => {
    search.mockResolvedValue({ data: [], error: null })
    render(<MercadonaPicker suggestions={[]} selectedId={null} onChoose={() => {}} scope="all" />)
    await type('detergente')
    expect(search).toHaveBeenCalledWith('detergente', 'all')
  })

  it('con propuestas el buscador queda tras «Buscar otro producto» (D1)', () => {
    render(<MercadonaPicker suggestions={[FILETES]} selectedId={null} onChoose={() => {}} />)
    expect(screen.queryByLabelText('Buscar en Mercadona')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Buscar otro producto' }))
    expect(screen.getByLabelText('Buscar en Mercadona')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Buscar otro producto' })).toBeNull()
  })

  it('sin propuestas el buscador sale directamente, sin el botón', () => {
    render(<MercadonaPicker suggestions={[]} selectedId={null} onChoose={() => {}} />)
    expect(screen.getByLabelText('Buscar en Mercadona')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Buscar otro producto' })).toBeNull()
  })

  it('la fila elegida lleva anillo además del check (D11)', () => {
    render(<MercadonaPicker suggestions={[FILETES, ENTERAS]} selectedId="1" onChoose={() => {}} />)
    expect(screen.getByRole('button', { name: /Filetes/ }).className).toContain('ring-2')
    expect(screen.getByRole('button', { name: /Pechugas enteras/ }).className).not.toContain('ring-2')
  })

  it('mientras llega la búsqueda nueva no se ven los resultados de la anterior (C7)', async () => {
    search.mockResolvedValueOnce({ data: [ENTERAS], error: null })
    render(<MercadonaPicker suggestions={[]} selectedId={null} onChoose={() => {}} />)
    await type('pechuga')
    expect(screen.getByRole('button', { name: /Pechugas enteras/ })).toBeTruthy()

    let resolve: (value: unknown) => void = () => {}
    search.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    fireEvent.change(screen.getByLabelText('Buscar en Mercadona'), { target: { value: 'pavo' } })
    expect(screen.queryByRole('button', { name: /Pechugas enteras/ })).toBeNull()
    expect(screen.getByText('Buscando productos…')).toBeTruthy()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(screen.queryByRole('button', { name: /Pechugas enteras/ })).toBeNull()
    await act(async () => resolve({ data: [FILETES], error: null }))
    expect(screen.getByRole('button', { name: /Filetes/ })).toBeTruthy()
    expect(screen.queryByText('Buscando productos…')).toBeNull()
  })
})
