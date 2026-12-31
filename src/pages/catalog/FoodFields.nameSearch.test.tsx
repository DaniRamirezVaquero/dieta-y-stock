import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyFoodDraft, type FoodDraft } from '@/lib/foods'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'

const mocks = vi.hoisted(() => ({
  searchMercadonaProducts: vi.fn(),
  fetchProductEan: vi.fn(),
  fetchOffMacros: vi.fn(),
  lookupByProductName: vi.fn(),
  lookupFoodMacros: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: mocks.searchMercadonaProducts, fetchProductEan: mocks.fetchProductEan }))
vi.mock('@/lib/openFoodFacts', () => ({ fetchOffMacros: mocks.fetchOffMacros, OFF_NO_MACROS_MESSAGES: ['Este producto no está en Open Food Facts.'] }))
vi.mock('@/lib/foodSearch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foodSearch')>()),
  lookupByProductName: mocks.lookupByProductName,
  lookupFoodMacros: mocks.lookupFoodMacros,
}))
vi.mock('@/lib/useFoodDataJob', () => ({
  BUSY_IMPORT_MESSAGE: 'Espera a que acabe la importación.',
  DATA_PRIVACY_TEXT: 'Solo se envía el nombre a Gemini (Google). Revisa lo que proponga.',
  useFoodDataJob: () => ({ state: { phase: 'idle' }, blocked: false, available: true, start: vi.fn(), cancel: vi.fn() }),
}))

import { FoodFields } from './FoodFields'
import type { NamedFood } from './useHouseholdFoods'

const BANDEJA: MercadonaProduct = {
  id: '2787', name: 'Filetes pechuga de pollo', packaging: 'Bandeja', thumbnailUrl: null, sizeFormat: 'kg', unitSize: 0.52,
  totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: true, isPack: false, ean: null, categoryId: null,
}
const CHICKEN = { kcal: 110, protein: 23, carbs: 0, fat: 1.5 }
const OWN: NamedFood[] = [{ id: 'f1', name: 'Pollo asado' }]

let current: FoodDraft
function Harness({ initial = {}, search = true, foods = [] }: { initial?: Partial<FoodDraft>; search?: boolean; foods?: NamedFood[] }) {
  const [draft, setDraft] = useState<FoodDraft>({ ...emptyFoodDraft(), ...initial })
  useEffect(() => {
    current = draft
  })
  return (
    <FoodFields
      draft={draft}
      onChange={(change) => setDraft((before) => ({ ...before, ...change }))}
      invalid={() => undefined}
      nameNotice={<p>Aviso de parecidos</p>}
      nameSearch={search ? { foods } : undefined}
    />
  )
}

const name = () => screen.getByLabelText('Nombre')
const manual = (query: string) => screen.findByRole('button', { name: `Crear «${query}» a mano` })
const hasFicha = () => screen.queryByText('Tipo') !== null
const settled = { timeout: 3000 }

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset()
  mocks.lookupFoodMacros.mockResolvedValue({ data: [], error: null })
  mocks.fetchProductEan.mockResolvedValue({ data: '8480000123456', error: null })
  mocks.fetchOffMacros.mockResolvedValue({ data: CHICKEN, error: null })
  mocks.searchMercadonaProducts.mockResolvedValue({ data: [BANDEJA], error: null })
})

describe('FoodFields: paso de búsqueda por nombre', () => {
  it('un alimento nuevo sin datos solo enseña el nombre y la búsqueda', async () => {
    render(<Harness foods={OWN} />)
    expect(hasFicha()).toBe(false)
    expect(screen.queryByLabelText('Kcal')).toBeNull()
    expect(screen.queryByRole('button', { name: /Más ajustes/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Buscar en Mercadona' })).toBeNull()
    await userEvent.type(name(), 'pollo')
    expect(await screen.findByRole('button', { name: /Filetes pechuga de pollo/ }, settled)).toBeInTheDocument()
    expect(screen.getByText('Pollo asado')).toBeInTheDocument()
    expect(screen.queryByText('Aviso de parecidos')).toBeNull()
    expect(hasFicha()).toBe(false)
  })

  it('mientras se busca no corre la búsqueda automática de macros ni sale Gemini', async () => {
    render(<Harness />)
    await userEvent.type(name(), 'pollo')
    await screen.findByRole('button', { name: /Filetes pechuga/ }, settled)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    expect(mocks.lookupFoodMacros).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /Proponer con Gemini/ })).toBeNull()
  })

  it.each([
    ['con macros escritos', { kcal: '99' }],
    ['con producto de Mercadona', { mercadonaProduct: BANDEJA }],
  ])('%s abre la ficha directamente', (_label, initial) => {
    render(<Harness initial={{ name: 'Pollo', ...initial }} />)
    expect(hasFicha()).toBe(true)
    expect(screen.getByText('Aviso de parecidos')).toBeInTheDocument()
  })

  it('el nombre explica dónde busca solo durante el paso de búsqueda', async () => {
    render(<Harness />)
    expect(screen.getByLabelText('Nombre')).toHaveAccessibleDescription('Lo buscamos en tus alimentos y en Mercadona.')
    await userEvent.type(screen.getByLabelText('Nombre'), 'Tofu')
    await userEvent.click(await screen.findByRole('button', { name: 'Crear «Tofu» a mano' }))
    expect(screen.getByLabelText('Nombre')).not.toHaveAccessibleDescription('Lo buscamos en tus alimentos y en Mercadona.')
  })

  it('sin `nameSearch` (editar) no hay paso y se puede vincular a Mercadona', () => {
    render(<Harness search={false} initial={{ id: 'f1', name: 'Pollo' }} />)
    expect(hasFicha()).toBe(true)
    expect(screen.getByRole('button', { name: 'Vincular a Mercadona' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Producto de Mercadona' })).toBeNull()
  })

  it('si llega con nombre, ya arranca buscándolo', async () => {
    render(<Harness initial={{ name: 'Pollo' }} />)
    expect(await screen.findByRole('button', { name: /Filetes pechuga/ }, settled)).toBeInTheDocument()
    expect(mocks.searchMercadonaProducts).toHaveBeenCalledWith('Pollo', 'food')
  })

  it('elegir un producto usa su nombre, formato de compra y macros, y abre la ficha en su tarjeta', async () => {
    render(<Harness />)
    await userEvent.type(name(), 'pollo')
    await userEvent.click(await screen.findByRole('button', { name: /Filetes pechuga/ }, settled))
    expect(hasFicha()).toBe(true)
    expect(name()).toHaveValue('Filetes pechuga de pollo')
    expect(screen.getByRole('heading', { name: 'Producto de Mercadona' })).toHaveFocus()
    await waitFor(() => expect(current.kcal).toBe('110'))
    expect(current).toMatchObject({ store: 'mercadona', purchaseUnit: 'Bandeja', protein: '23' })
    expect(screen.getByText('Se compra por: Bandeja (520 g)')).toBeInTheDocument()
    expect(screen.getByText('Aviso de parecidos')).toBeInTheDocument()
  })

  it('«Crear «X» a mano» abre la ficha con el nombre intacto y el foco en el primer control', async () => {
    render(<Harness />)
    await userEvent.type(name(), 'pollo')
    await userEvent.click(await manual('pollo'))
    expect(hasFicha()).toBe(true)
    expect(name()).toHaveValue('pollo')
    expect(screen.getByRole('button', { name: 'Proteína' })).toHaveFocus()
    expect(current.mercadonaProduct).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Producto de Mercadona' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Vincular a Mercadona' })).toBeInTheDocument()
  })

  it('sin resultados la ficha se abre sola y se sigue escribiendo el nombre', async () => {
    mocks.searchMercadonaProducts.mockResolvedValue({ data: [], error: null })
    render(<Harness />)
    await userEvent.type(name(), 'zzqx')
    await waitFor(() => expect(hasFicha()).toBe(true), settled)
    expect(name()).toHaveFocus()
    await userEvent.type(name(), 'y')
    expect(name()).toHaveValue('zzqxy')
  })

  it('si Mercadona falla y no hay alimentos propios parecidos, también se abre sola', async () => {
    mocks.searchMercadonaProducts.mockResolvedValue({ data: null, error: { message: 'x' } })
    render(<Harness />)
    await userEvent.type(name(), 'pollo')
    await waitFor(() => expect(hasFicha()).toBe(true), settled)
  })

  it('si Mercadona falla pero hay alimentos propios, se queda en la lista', async () => {
    mocks.searchMercadonaProducts.mockResolvedValue({ data: null, error: { message: 'x' } })
    render(<Harness foods={OWN} />)
    await userEvent.type(name(), 'pollo')
    expect(await screen.findByText(/No hemos podido buscar en Mercadona/, undefined, settled)).toBeInTheDocument()
    expect(hasFicha()).toBe(false)
  })

  it('abierta la ficha no se vuelve al paso aunque cambie el nombre ni al quitar el producto', async () => {
    render(<Harness />)
    await userEvent.type(name(), 'pollo')
    await userEvent.click(await screen.findByRole('button', { name: /Filetes pechuga/ }, settled))
    await userEvent.click(screen.getByRole('button', { name: 'Quitar producto' }))
    await userEvent.clear(name())
    await userEvent.type(name(), 'otra cosa')
    expect(hasFicha()).toBe(true)
    expect(screen.queryByRole('button', { name: /a mano/ })).toBeNull()
    // Sin producto, se puede volver a vincular desde la ficha.
    expect(screen.getByRole('button', { name: 'Vincular a Mercadona' })).toBeInTheDocument()
  })

  it('un alimento nuevo que llega con macros se puede vincular y pide confirmar antes de pisarlos', async () => {
    render(<Harness initial={{ name: 'Pollo', kcal: '99', protein: '20', carbs: '0', fat: '2' }} />)
    expect(hasFicha()).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Vincular a Mercadona' }))
    await userEvent.click(await screen.findByRole('button', { name: /Filetes pechuga/ }, settled))
    expect(current.mercadonaProduct?.name).toBe('Filetes pechuga de pollo')
    // Conserva el nombre y los macros que traía; traer los del producto pide confirmar.
    expect(current.name).toBe('Pollo')
    expect(current.kcal).toBe('99')
    await userEvent.click(screen.getByRole('button', { name: 'Traer macros del producto' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Sustituir' }, settled))
    expect(current.kcal).not.toBe('99')
  })
})
