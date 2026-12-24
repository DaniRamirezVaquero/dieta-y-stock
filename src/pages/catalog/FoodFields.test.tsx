import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type FormEvent } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { focusInvalid } from '@/lib/forms'
import { emptyFoodDraft, type FoodDraft, type FoodField } from '@/lib/foods'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import type { NamedFood } from './useHouseholdFoods'

const mocks = vi.hoisted(() => ({
  searchMercadonaProducts: vi.fn(),
  fetchProductEan: vi.fn(),
  fetchOffMacros: vi.fn(),
  lookupByProductName: vi.fn(),
  lookupFoodMacros: vi.fn(),
  job: { state: { phase: 'idle' }, blocked: false, available: true, start: vi.fn(), cancel: vi.fn() },
}))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: mocks.searchMercadonaProducts, fetchProductEan: mocks.fetchProductEan }))
vi.mock('@/lib/openFoodFacts', () => ({
  fetchOffMacros: mocks.fetchOffMacros,
  OFF_NO_MACROS_MESSAGES: ['Este producto no está en Open Food Facts.'],
}))
vi.mock('@/lib/foodSearch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foodSearch')>()),
  lookupByProductName: mocks.lookupByProductName,
  lookupFoodMacros: mocks.lookupFoodMacros,
}))
vi.mock('@/lib/useFoodDataJob', () => ({
  BUSY_IMPORT_MESSAGE: 'Espera a que acabe la importación.',
  DATA_PRIVACY_TEXT: 'Solo se envía el nombre a Gemini (Google). Revisa lo que proponga.',
  useFoodDataJob: () => mocks.job,
}))

import { FoodFields } from './FoodFields'

const BANDEJA: MercadonaProduct = {
  id: '2787', name: 'Filetes pechuga de pollo', packaging: 'Bandeja', thumbnailUrl: null, sizeFormat: 'kg', unitSize: 0.52,
  totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: true, isPack: false, ean: null, categoryId: null,
}
const HUEVOS: MercadonaProduct = { ...BANDEJA, id: '30167', name: 'Huevos grandes L', packaging: 'Paquete', sizeFormat: 'ud', unitSize: 24 }
const CHICKEN = { kcal: 110, protein: 23, carbs: 0, fat: 1.5 }

let current: FoodDraft
// `search`: alimento nuevo, con el nombre como buscador (los alimentos de la casa son `foods`).
type HarnessProps = {
  initial?: Partial<FoodDraft>
  invalidField?: FoodField
  notice?: string
  search?: boolean
  foods?: NamedFood[]
}
function Harness({ initial = {}, invalidField, notice, search = false, foods = [] }: HarnessProps) {
  const [draft, setDraft] = useState<FoodDraft>({ ...emptyFoodDraft(), ...initial })
  current = draft
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    focusInvalid(event.currentTarget)
  }
  return (
    <form onSubmit={submit}>
      <FoodFields
        draft={draft}
        onChange={(change) => setDraft((before) => ({ ...before, ...change }))}
        invalid={(field) => (field === invalidField ? 'error-id' : undefined)}
        nameNotice={notice ? <p>{notice}</p> : undefined}
        nameSearch={search ? { foods } : undefined}
      />
      <button type="submit">Guardar</button>
    </form>
  )
}

const gemini = () => screen.queryByRole('button', { name: /Proponer con Gemini/ })
const settled = { timeout: 3000 }
const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

beforeEach(() => {
  for (const mock of [mocks.searchMercadonaProducts, mocks.fetchProductEan, mocks.fetchOffMacros, mocks.lookupByProductName, mocks.lookupFoodMacros]) {
    mock.mockReset()
  }
  mocks.job.available = true
  mocks.job.blocked = false
  mocks.lookupFoodMacros.mockResolvedValue({ data: [], error: null })
  mocks.fetchProductEan.mockResolvedValue({ data: '8480000123456', error: null })
  mocks.fetchOffMacros.mockResolvedValue({ data: CHICKEN, error: null })
  mocks.searchMercadonaProducts.mockResolvedValue({ data: [BANDEJA, HUEVOS], error: null })
})

describe('FoodFields: orden y avisos', () => {
  it('Mercadona va justo debajo del nombre y antes del tipo y los macros', () => {
    render(<Harness initial={{ mercadonaProduct: BANDEJA }} />)
    const name = screen.getByLabelText('Nombre')
    const mercadona = screen.getByRole('heading', { name: 'Producto de Mercadona' })
    expect(follows(name, mercadona)).toBe(true)
    expect(follows(mercadona, screen.getByText('Tipo'))).toBe(true)
    expect(follows(screen.getByText('Tipo'), screen.getByRole('heading', { name: 'Por 100 g tal como se compra' }))).toBe(true)
  })

  it('pinta nameNotice justo debajo del nombre', () => {
    render(<Harness notice="Hay alimentos parecidos" initial={{ mercadonaProduct: BANDEJA }} />)
    const notice = screen.getByText('Hay alimentos parecidos')
    expect(follows(screen.getByLabelText('Nombre'), notice)).toBe(true)
    expect(follows(notice, screen.getByRole('heading', { name: 'Producto de Mercadona' }))).toBe(true)
  })
})

describe('FoodFields: elegir un producto de Mercadona', () => {
  // Alimento nuevo: escribe el nombre en el buscador y elige la fila del producto.
  async function choose(name: RegExp) {
    await userEvent.type(screen.getByLabelText('Nombre'), 'pollo')
    await userEvent.click(await screen.findByRole('button', { name }))
  }
  // Alimento ya guardado: lo vincula desde «Vincular a Mercadona».
  async function link(name: RegExp) {
    await userEvent.click(screen.getByRole('button', { name: 'Vincular a Mercadona' }))
    await userEvent.type(screen.getByLabelText('Buscar en Mercadona'), 'pollo')
    await userEvent.click(await screen.findByRole('button', { name }))
  }

  it('rellena nombre vacío, tienda, formato de compra y macros, y lo anuncia', async () => {
    render(<Harness search initial={{ store: 'other' }} />)
    await choose(/Filetes pechuga/)
    await waitFor(() => expect(current.kcal).toBe('110'))
    expect(current).toMatchObject({ name: 'Filetes pechuga de pollo', store: 'mercadona', purchaseUnit: 'Bandeja', protein: '23', mercadonaTouched: true })
    expect(current.units).toEqual([expect.objectContaining({ name: 'Bandeja', grams: '520' })])
    expect(screen.getByText('Se compra por: Bandeja (520 g)').closest('[role="status"]')).not.toBeNull()
    expect(await screen.findByText(/Macros por 100 g de Open Food Facts/)).toBeInTheDocument()
  })

  it('el nombre buscado pasa a ser el del producto, pero no pisa una unidad de compra ya elegida', async () => {
    render(<Harness search initial={{ name: 'Mi pollo', units: [{ key: 'k', name: 'lata', grams: '80' }], purchaseUnit: 'lata' }} />)
    await userEvent.click(await screen.findByRole('button', { name: /Filetes pechuga/ }))
    await waitFor(() => expect(current.kcal).toBe('110'))
    expect(current.name).toBe('Filetes pechuga de pollo')
    expect(current.purchaseUnit).toBe('lata')
    expect(current.units).toHaveLength(1)
    expect(screen.queryByText(/Se compra por: bandeja/)).toBeNull()
  })

  it('no pisa macros escritos y deja «Traer macros del producto» para decidir', async () => {
    render(<Harness initial={{ id: 'f1', kcal: '99' }} />)
    await link(/Filetes pechuga/)
    expect(await screen.findByRole('button', { name: 'Traer macros del producto' })).toBeEnabled()
    expect(mocks.fetchProductEan).not.toHaveBeenCalled()
    expect(current.kcal).toBe('99')
  })

  it('un producto sin peso no aplica formato de compra', async () => {
    render(<Harness search />)
    await choose(/Huevos grandes/)
    await waitFor(() => expect(current.kcal).toBe('110'))
    expect(current.purchaseUnit).toBe('')
    expect(current.units).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Usar como formato de compra' })).toBeDisabled()
  })

  it('«Usar como formato de compra» sigue disponible para volver a aplicarlo', async () => {
    render(<Harness search />)
    await choose(/Filetes pechuga/)
    await waitFor(() => expect(current.purchaseUnit).toBe('Bandeja'))
    await userEvent.click(screen.getByRole('button', { name: 'Usar como formato de compra' }))
    expect(current.units).toHaveLength(1)
  })

  it('«Pedir al peso» deja el producto como referencia y quita el botón (34 B)', async () => {
    render(<Harness search />)
    await choose(/Filetes pechuga/)
    await waitFor(() => expect(current.purchaseUnit).toBe('Bandeja'))
    await userEvent.click(screen.getByRole('button', { name: 'Pedir al peso' }))
    expect(current.purchaseUnit).toBe('')
    expect(current.purchaseStepG).not.toBe('')
    expect(current.mercadonaProduct).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Pedir al peso' })).toBeNull()
    expect(screen.getByText('Se pide al peso: el producto es solo una referencia.')).toBeInTheDocument()
  })

  it('con macros ya traídos no ofrece «Traer macros del producto» otra vez', async () => {
    render(<Harness search />)
    await choose(/Filetes pechuga/)
    await screen.findByText(/Macros por 100 g de Open Food Facts/)
    expect(screen.queryByRole('button', { name: 'Traer macros del producto' })).toBeNull()
  })
})

describe('FoodFields: una sola cadena para los macros', () => {
  it('mientras se escribe el nombre no sale Gemini ni su aviso de privacidad', async () => {
    render(<Harness />)
    expect(gemini()).toBeNull()
    await userEvent.type(screen.getByLabelText('Nombre'), 'Pollo')
    expect(gemini()).toBeNull()
    expect(screen.queryByText(/Solo se envía el nombre/)).toBeNull()
  })

  it('si la búsqueda acaba sin encontrar nada, ofrece Gemini con su aviso', async () => {
    render(<Harness />)
    await userEvent.type(screen.getByLabelText('Nombre'), 'Cosa rara')
    expect(await screen.findByText(/No hemos encontrado/, undefined, settled)).toBeInTheDocument()
    expect(gemini()).toBeEnabled()
    expect(screen.getByText(/Solo se envía el nombre/)).toBeInTheDocument()
  })

  it('si la búsqueda falla, también', async () => {
    mocks.lookupFoodMacros.mockResolvedValue({ data: null, error: { message: 'x' } })
    render(<Harness />)
    await userEvent.type(screen.getByLabelText('Nombre'), 'Cosa rara')
    expect(await screen.findByText(/No hemos podido buscar/, undefined, settled)).toBeInTheDocument()
    expect(gemini()).not.toBeNull()
  })

  it('si la búsqueda rellena los macros, no hay Gemini', async () => {
    mocks.lookupFoodMacros.mockResolvedValue({ data: [{ source: 'usda', name: 'Pollo', macros: CHICKEN }], error: null })
    render(<Harness />)
    await userEvent.type(screen.getByLabelText('Nombre'), 'Pollo')
    expect(await screen.findByText(/Macros por 100 g de/, undefined, settled)).toBeInTheDocument()
    expect(gemini()).toBeNull()
  })

  it('con la lista de elección abierta no hay Gemini, y tras «Los escribo yo» sí', async () => {
    mocks.lookupFoodMacros.mockResolvedValue({ data: [{ source: 'off', name: 'Compota de pollo y arroz', macros: CHICKEN }], error: null })
    render(<Harness />)
    await userEvent.type(screen.getByLabelText('Nombre'), 'Pollo')
    const dismiss = await screen.findByRole('button', { name: 'Los escribo yo' }, settled)
    expect(gemini()).toBeNull()
    await userEvent.click(dismiss)
    expect(gemini()).not.toBeNull()
  })

  it('al editar un alimento existente con macros vacíos la búsqueda no aplica y sale Gemini enseguida', () => {
    render(<Harness initial={{ id: 'f1', name: 'Tofu' }} />)
    expect(gemini()).not.toBeNull()
    expect(mocks.lookupFoodMacros).not.toHaveBeenCalled()
  })

  it('con los macros rellenos, Gemini solo se ofrece para los gramos de unidades vacías', () => {
    render(<Harness initial={{ id: 'f1', name: 'Tofu', kcal: '76', protein: '8', carbs: '2', fat: '5', units: [{ key: 'k', name: 'bloque', grams: '' }] }} />)
    expect(screen.getByText(/^Propone los gramos de tus unidades. Solo se envía el nombre/)).toBeInTheDocument()
  })
})

describe('FoodFields: valores deducidos de los macros', () => {
  const typeMacros = async (kcal: string, protein: string, carbs: string, fat: string) => {
    await userEvent.type(screen.getByLabelText('Kcal'), kcal)
    await userEvent.type(screen.getByLabelText('Proteína en gramos'), protein)
    await userEvent.type(screen.getByLabelText('Hidratos en gramos'), carbs)
    await userEvent.type(screen.getByLabelText('Grasa en gramos'), fat)
  }

  it('proteína: propone tipo y Nevera y lo dice', async () => {
    render(<Harness />)
    await typeMacros('110', '23', '0', '1,5')
    expect(current).toMatchObject({ category: 'protein', location: 'fridge' })
    expect(screen.getByText('Propuesto por sus macros')).toBeInTheDocument()
    expect(screen.getByText('Propuesto por su tipo y tienda')).toBeInTheDocument()
  })

  it('hidrato: propone el tipo y deja la despensa', async () => {
    render(<Harness />)
    await typeMacros('360', '8', '75', '1,5')
    expect(current).toMatchObject({ category: 'carb', location: 'pantry' })
    expect(screen.queryByText('Propuesto por su tipo y tienda')).toBeNull()
  })

  it('sin conclusión clara no cambia nada ni lo marca', async () => {
    render(<Harness />)
    await typeMacros('884', '0', '0', '100')
    expect(current).toMatchObject({ category: 'other', location: 'pantry' })
    expect(screen.queryByText('Propuesto por sus macros')).toBeNull()
  })

  it('si la persona tocó el tipo, no se vuelve a cambiar', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Hidrato' }))
    await typeMacros('110', '23', '0', '1,5')
    expect(current.category).toBe('carb')
    expect(screen.queryByText('Propuesto por sus macros')).toBeNull()
  })

  it('si la persona tocó dónde se guarda, no se cambia', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Congelador' }))
    await typeMacros('110', '23', '0', '1,5')
    expect(current.location).toBe('freezer')
  })

  it('tocar el tipo después quita la marca y no se pisa', async () => {
    render(<Harness />)
    await typeMacros('110', '23', '0', '1,5')
    await userEvent.click(screen.getByRole('button', { name: 'Otro' }))
    expect(screen.queryByText('Propuesto por sus macros')).toBeNull()
    await userEvent.type(screen.getByLabelText('Kcal'), '0')
    expect(current.category).toBe('other')
  })

  it('una tienda de carnicería o frutería propone Nevera', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Carnicería' }))
    await typeMacros('360', '8', '75', '1,5')
    expect(current.location).toBe('fridge')
  })

  it('al editar un alimento existente no se deduce nada', async () => {
    render(<Harness initial={{ id: 'f1', name: 'Pollo' }} />)
    await typeMacros('110', '23', '0', '1,5')
    expect(current).toMatchObject({ category: 'other', location: 'pantry' })
  })

  it('si los macros ya venían rellenos, no se deduce nada', async () => {
    render(<Harness initial={{ name: 'Pollo', kcal: '110', protein: '23', carbs: '0', fat: '1,5' }} />)
    await userEvent.type(screen.getByLabelText('Grasa en gramos'), '1')
    expect(current.category).toBe('other')
  })

  it('en la importación, un tipo ya puesto solo cambia si sigue en su valor inicial', async () => {
    render(<Harness initial={{ category: 'carb' }} />)
    await typeMacros('110', '23', '0', '1,5')
    expect(current.category).toBe('protein')
  })

  it('macros traídos por Mercadona también deducen', async () => {
    render(<Harness search />)
    await userEvent.type(screen.getByLabelText('Nombre'), 'pollo')
    await userEvent.click(await screen.findByRole('button', { name: /Filetes pechuga/ }))
    await waitFor(() => expect(current.category).toBe('protein'))
    expect(current.location).toBe('fridge')
  })
})

describe('FoodFields: más ajustes', () => {
  const toggle = () => screen.getByRole('button', { name: /Más ajustes/ })

  it('empieza plegado, con resumen, y aria-expanded/aria-controls', () => {
    render(<Harness />)
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(toggle()).toHaveTextContent('Se congela · redondeo 10 g · se compra por gramos')
    const panel = document.getElementById(toggle().getAttribute('aria-controls') ?? '')
    expect(panel).toHaveAttribute('hidden')
    expect(screen.queryByRole('button', { name: 'Añadir unidad' })).toBeNull()
  })

  it('el resumen incluye las unidades caseras', () => {
    render(<Harness initial={{ units: [{ key: 'k', name: 'lata', grams: '80' }] }} />)
    expect(toggle()).toHaveTextContent('unidades: lata 80 g')
  })

  it('al desplegar muestra los ajustes; al volver a pulsar se pliega', async () => {
    render(<Harness />)
    await userEvent.click(toggle())
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Añadir unidad' })).toBeInTheDocument()
    expect(screen.getByLabelText('Conservación')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'En casa' })).toBeVisible()
    await userEvent.click(toggle())
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
  })

  it('«Abierto dura» sale con «Cómo se gasta», se esconde en «hay / no hay» y marca que se tocó', async () => {
    render(<Harness />)
    await userEvent.click(toggle())
    await userEvent.type(screen.getByLabelText('Abierto dura (días)'), '5')
    expect(current).toMatchObject({ openDays: '5', openDaysTouched: true })
    await userEvent.click(screen.getByRole('radio', { name: 'Hay o no hay' }))
    expect(current.stockModeTouched).toBe(true)
    expect(screen.queryByLabelText('Abierto dura (días)')).toBeNull()
  })

  it('«Rinde al descongelar» sale si se descongela y se esconde en «hay / no hay» o «se usa sin descongelar»', async () => {
    render(<Harness initial={{ location: 'freezer' }} />)
    await userEvent.click(toggle())
    await userEvent.type(screen.getByLabelText('Rinde al descongelar (%)'), '72')
    expect(current.thawYieldPct).toBe('72')
    await userEvent.click(screen.getByRole('checkbox', { name: /Se usa sin descongelar/ }))
    expect(screen.queryByLabelText('Rinde al descongelar (%)')).toBeNull()
    await userEvent.click(screen.getByRole('checkbox', { name: /Se usa sin descongelar/ }))
    await userEvent.click(screen.getByRole('radio', { name: 'Hay o no hay' }))
    expect(screen.queryByLabelText('Rinde al descongelar (%)')).toBeNull()
  })

  it('lo de descongelar no sale en un alimento de despensa, salvo que ya esté marcado', async () => {
    const { unmount } = render(<Harness />)
    await userEvent.click(toggle())
    expect(screen.queryByRole('checkbox', { name: /Se usa sin descongelar/ })).toBeNull()
    expect(screen.queryByLabelText('Rinde al descongelar (%)')).toBeNull()
    unmount()

    render(<Harness initial={{ thawNeeded: false }} />)
    await userEvent.click(toggle())
    expect(screen.getByRole('checkbox', { name: /Se usa sin descongelar/ })).toBeChecked()
  })

  it('«Abierto, va a» marca que se tocó, se propone para la leche y se esconde en «hay / no hay»', async () => {
    render(<Harness />)
    await userEvent.type(screen.getByLabelText('Nombre'), 'Leche')
    expect(current.openedLocation).toBe('fridge')
    await userEvent.click(toggle())
    await userEvent.selectOptions(screen.getByLabelText('Abierto, va a'), '')
    expect(current).toMatchObject({ openedLocation: '', openedLocationTouched: true })
    await userEvent.click(screen.getByRole('radio', { name: 'Hay o no hay' }))
    expect(screen.queryByLabelText('Abierto, va a')).toBeNull()
  })

  it('un alimento nuevo propone «Cómo se gasta» y «Abierto dura» al cambiar tienda y sitio, hasta que se toquen', async () => {
    render(<Harness />)
    await userEvent.type(screen.getByLabelText('Nombre'), 'Calabacín')
    await userEvent.click(screen.getByRole('button', { name: 'Frutería' }))
    await userEvent.click(screen.getByRole('button', { name: 'Nevera' }))
    expect(current).toMatchObject({ stockMode: 'presence', openDays: '4' })
    expect(current.stockModeTouched).toBeUndefined()

    await userEvent.click(toggle())
    await userEvent.click(screen.getByRole('radio', { name: 'Se pesa' }))
    await userEvent.click(screen.getByRole('button', { name: 'Despensa' }))
    expect(current).toMatchObject({ stockMode: 'weighed', openDays: '' })
  })

  it('un alimento que ya existe no cambia solo', async () => {
    render(<Harness initial={{ id: 'f1', name: 'Calabacín', store: 'greengrocer' }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Nevera' }))
    expect(current).toMatchObject({ stockMode: 'weighed', openDays: '' })
  })

  it('lo esencial está visible sin desplegar', () => {
    render(<Harness />)
    for (const label of ['Nombre', 'Kcal', 'Proteína en gramos', 'Hidratos en gramos', 'Grasa en gramos']) expect(screen.getByLabelText(label)).toBeVisible()
    for (const name of ['Dónde se compra', 'Dónde se guarda', 'Tipo']) expect(screen.getByText(name)).toBeVisible()
  })

  it('si un campo plegado es inválido, se abre solo y el envío lo enfoca', async () => {
    render(<Harness invalidField="purchaseStepG" />)
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(screen.getByLabelText('Se compra de cuánto en cuánto (g)')).toHaveFocus())
  })

  it('un campo inválido de los visibles no abre el panel y se enfoca', async () => {
    render(<Harness invalidField="kcal" />)
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(screen.getByLabelText('Kcal')).toHaveFocus())
  })
})

describe('FoodFields: «Añadir unidad…» en los desplegables', () => {
  const open = () => userEvent.click(screen.getByRole('button', { name: /Más ajustes/ }))
  const pick = (label: string) => userEvent.selectOptions(screen.getByLabelText(label), 'Añadir unidad…')
  const fillRow = async (name: string, grams: string) => {
    await userEvent.type(screen.getByLabelText('Nombre de la unidad'), name)
    await userEvent.type(screen.getByLabelText('Gramos de la unidad'), grams)
  }

  it('desde «Ración en unidades enteras» crea la unidad y la deja elegida', async () => {
    render(<Harness />)
    await open()
    await pick('Ración en unidades enteras')
    expect(screen.getByLabelText('Nombre de la unidad')).toHaveFocus()
    await fillRow('huevo', '60')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))
    expect(current.units).toEqual([expect.objectContaining({ name: 'huevo', grams: '60' })])
    expect(current.portionUnit).toBe('huevo')
    expect(screen.getByLabelText('Ración en unidades enteras')).toHaveValue('huevo')
    expect(screen.getByLabelText('Ración en unidades enteras')).toHaveFocus()
    expect(screen.queryByLabelText('Nombre de la unidad')).toBeNull()
  })

  it('desde «Unidad de compra» también, y no toca la de ración', async () => {
    render(<Harness />)
    await open()
    await pick('Unidad de compra')
    await fillRow('lata', '80,5')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))
    expect(current.purchaseUnit).toBe('lata')
    expect(current.units[0].grams).toBe('80,5')
    expect(current.portionUnit).toBe('')
    expect(screen.getByLabelText('Ración en unidades enteras')).toHaveValue('')
  })

  it('Intro añade la unidad en vez de enviar la ficha', async () => {
    const onSubmit = vi.fn((event: FormEvent) => event.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <Harness />
      </form>,
    )
    await open()
    await pick('Unidad de compra')
    await userEvent.type(screen.getByLabelText('Nombre de la unidad'), 'lata')
    await userEvent.type(screen.getByLabelText('Gramos de la unidad'), '80{Enter}')
    expect(onSubmit).not.toHaveBeenCalled()
    expect(current.purchaseUnit).toBe('lata')
  })

  it('valida nombre, gramos y repetidas sin añadir nada', async () => {
    render(<Harness initial={{ units: [{ key: 'k', name: 'lata', grams: '80' }] }} />)
    await open()
    await pick('Unidad de compra')
    const add = screen.getByRole('button', { name: 'Añadir' })
    await userEvent.click(add)
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe el nombre')
    await userEvent.type(screen.getByLabelText('Nombre de la unidad'), 'Lata')
    await userEvent.click(add)
    expect(screen.getByRole('alert')).toHaveTextContent('Ya tienes una unidad «Lata»')
    await userEvent.clear(screen.getByLabelText('Nombre de la unidad'))
    await userEvent.type(screen.getByLabelText('Nombre de la unidad'), 'bote')
    await userEvent.click(add)
    expect(screen.getByRole('alert')).toHaveTextContent('Los gramos van entre 0 y')
    expect(current.units).toHaveLength(1)
  })

  it('cancelar vuelve a lo que había elegido', async () => {
    render(<Harness initial={{ units: [{ key: 'k', name: 'lata', grams: '80' }], purchaseUnit: 'lata' }} />)
    await open()
    await pick('Unidad de compra')
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByLabelText('Unidad de compra')).toHaveValue('lata')
    expect(current.units).toHaveLength(1)
  })

  it('elegir otra opción cierra la fila', async () => {
    render(<Harness initial={{ units: [{ key: 'k', name: 'lata', grams: '80' }] }} />)
    await open()
    await pick('Unidad de compra')
    await userEvent.selectOptions(screen.getByLabelText('Unidad de compra'), 'lata')
    expect(screen.queryByLabelText('Nombre de la unidad')).toBeNull()
    expect(current.purchaseUnit).toBe('lata')
  })
})

describe('FoodFields: cerrar el buscador de Mercadona', () => {
  it('«No es de Mercadona» lo cierra sin tocar nada y devuelve el foco', async () => {
    render(<Harness initial={{ id: 'f1', name: 'Tomate' }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Vincular a Mercadona' }))
    await userEvent.click(screen.getByRole('button', { name: 'No es de Mercadona' }))
    expect(screen.queryByLabelText('Buscar en Mercadona')).toBeNull()
    expect(screen.getByRole('button', { name: 'Vincular a Mercadona' })).toHaveFocus()
    expect(current.mercadonaProduct).toBeNull()
  })

  it('con producto, «Dejar el producto que tenía» vuelve a él', async () => {
    render(<Harness initial={{ mercadonaProduct: BANDEJA }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar producto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Dejar el producto que tenía' }))
    expect(screen.getByRole('button', { name: 'Cambiar producto' })).toHaveFocus()
    expect(current.mercadonaProduct).toEqual(BANDEJA)
  })
})

describe('FoodFields: propuestas a la vista', () => {
  it('debajo de los macros dice qué se ha propuesto', async () => {
    render(<Harness />)
    await userEvent.type(screen.getByLabelText('Kcal'), '105')
    await userEvent.type(screen.getByLabelText('Proteína en gramos'), '22')
    await userEvent.type(screen.getByLabelText('Hidratos en gramos'), '1')
    await userEvent.type(screen.getByLabelText('Grasa en gramos'), '1')
    const summary = screen.getByText('Propuesto por sus macros: Proteína · Nevera.')
    expect(summary).toHaveAttribute('aria-live', 'polite')
    expect(follows(screen.getByLabelText('Grasa en gramos'), summary)).toBe(true)
  })

  it('la frutería propone «Se compra en su semana» y volver a Mercadona lo deshace', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Frutería' }))
    expect(current.keeping).toBe('weekly')
    expect(screen.getByText('Propuesto por su tienda: se compra en su semana.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Mercadona' }))
    expect(current.keeping).toBe('freezes')
    expect(screen.queryByText(/Propuesto por su tienda/)).toBeNull()
  })

  it('no cambia la conservación que ha elegido la persona', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: /Más ajustes/ }))
    await userEvent.selectOptions(screen.getByLabelText('Conservación'), 'No se congela, aguanta')
    await userEvent.click(screen.getByRole('button', { name: 'Carnicería' }))
    expect(current.keeping).toBe('keeps')
  })

  it('al editar un alimento no propone nada', async () => {
    render(<Harness initial={{ id: 'f1' }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Frutería' }))
    expect(current.keeping).toBe('freezes')
  })
})
