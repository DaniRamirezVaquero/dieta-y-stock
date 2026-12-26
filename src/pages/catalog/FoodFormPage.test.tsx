import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import { openManualFood } from '@/test/openManualFood'
import { FoodFormPage } from './FoodFormPage'

const mocks = vi.hoisted(() => ({
  fetchStock: vi.fn(),
  useAuth: vi.fn(),
  fetchFood: vi.fn(),
  saveFood: vi.fn(),
  deleteFood: vi.fn(),
  searchMercadonaProducts: vi.fn(),
  fetchProductEan: vi.fn(),
  fetchOffMacros: vi.fn(),
  lookupByProductName: vi.fn(),
  lookupFoodMacros: vi.fn(),
  markPresentIfStocked: vi.fn(),
}))
vi.mock('@/lib/foodPresence', () => ({ markPresentIfStocked: mocks.markPresentIfStocked }))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/stock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/stock')>()),
  fetchStock: mocks.fetchStock,
}))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFood: mocks.fetchFood,
  saveFood: mocks.saveFood,
  deleteFood: mocks.deleteFood,
}))

vi.mock('@/lib/mercadona', () => ({
  searchMercadonaProducts: mocks.searchMercadonaProducts,
  fetchProductEan: mocks.fetchProductEan,
}))
vi.mock('@/lib/openFoodFacts', () => ({
  fetchOffMacros: mocks.fetchOffMacros,
  OFF_NO_MACROS_MESSAGES: ['Este producto no está en Open Food Facts.', 'Open Food Facts no tiene sus macros completos.'],
}))
vi.mock('@/lib/foodSearch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foodSearch')>()),
  lookupByProductName: mocks.lookupByProductName,
  lookupFoodMacros: mocks.lookupFoodMacros,
}))

const product = (extra: Partial<MercadonaProduct> = {}): MercadonaProduct => ({
  id: '2787', name: 'Filetes pechuga de pollo', packaging: 'Bandeja', thumbnailUrl: null, sizeFormat: 'kg', unitSize: 0.52,
  totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: true, isPack: false, ean: null, categoryId: null, ...extra,
})
const YOGUR_PACK = product({ id: '20221', name: 'Yogur natural', packaging: null, unitSize: 0.75, totalUnits: 6, packSize: 0.125, isPack: true, approx: false })
const HUEVOS = product({ id: '30167', name: 'Huevos grandes L', packaging: 'Paquete', sizeFormat: 'ud', unitSize: 24 })

const TUNA = {
  id: 'f1',
  name: 'Atún al natural',
  category: 'protein',
  kcal: 106,
  protein: 25,
  carbs: 0,
  fat: 0.8,
  store: 'mercadona',
  location: 'pantry',
  isStaple: false,
  keeping: 'freezes',
  stockMode: 'weighed',
  openDays: null,
  thawNeeded: true,
  openedLocation: '',
  maxServingG: 160,
  mainKind: null,
  portionStepG: null,
  portionUnitId: null,
  purchaseStepG: null,
  purchaseUnitId: null,
  mercadonaProduct: null,
  units: [{ id: 'u1', name: 'lata', grams: 52 }],
}

function setup(path: string, role: 'admin' | 'viewer' = 'viewer') {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    membership: { householdId: 'h1', householdName: 'Casa', role, displayName: 'x' },
  })
  const router = createMemoryRouter(
    [
      { path: '/mas/alimentos', element: <p>Lista de alimentos</p> },
      { path: '/mas/alimentos/nuevo', element: <FoodFormPage /> },
      { path: '/mas/alimentos/:foodId', element: <FoodFormPage /> },
    ],
    { initialEntries: [path] },
  )
  render(<RouterProvider router={router} />)
  return router
}

async function fillNewFood() {
  await openManualFood('Tofu')
  await userEvent.type(screen.getByLabelText('Kcal'), '76')
  await userEvent.type(screen.getByLabelText('Proteína en gramos'), '8')
  await userEvent.type(screen.getByLabelText('Hidratos en gramos'), '1,9')
  await userEvent.type(screen.getByLabelText('Grasa en gramos'), '4,8')
}

describe('FoodFormPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchStock.mockResolvedValue({ data: [], error: null })
    mocks.lookupFoodMacros.mockResolvedValue({ data: [], error: null })
    mocks.searchMercadonaProducts.mockResolvedValue({ data: [], error: null })
    mocks.fetchFood.mockImplementation(async (id: string) => ({ data: id === TUNA.id ? TUNA : null, error: null }))
  })

  it('valida y muestra el mensaje sin llamar a guardar', async () => {
    setup('/mas/alimentos/nuevo')

    await userEvent.type(screen.getByLabelText('Nombre'), '{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent('Escribe el nombre del alimento.')
    expect(mocks.saveFood).not.toHaveBeenCalled()
  })

  it('el viewer crea un alimento y vuelve a la lista', async () => {
    mocks.saveFood.mockResolvedValue({ data: 'new', error: null })
    const router = setup('/mas/alimentos/nuevo', 'viewer')
    await fillNewFood()

    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveFood).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({
        food: expect.objectContaining({ name: 'Tofu', kcal_100g: 76, carbs_100g: 1.9, fat_100g: 4.8 }),
        units: [],
      }),
    )
    expect(await screen.findByText('Lista de alimentos')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/mas/alimentos')
    expect(router.state.location.state).toEqual({ foodNotice: { kind: 'created', id: 'new', name: 'Tofu' } })
  })

  it('con algo escrito, salir pide confirmación y «Seguir aquí» conserva el borrador', async () => {
    const router = setup('/mas/alimentos/nuevo')
    await userEvent.type(screen.getByLabelText('Nombre'), 'Tofu')

    await userEvent.click(screen.getByRole('link', { name: /Alimentos/ }))
    const ask = await screen.findByRole('alertdialog', { name: '¿Salir sin guardar el alimento?' })
    expect(screen.getByRole('button', { name: 'Seguir aquí' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Seguir aquí' }))

    expect(ask).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/mas/alimentos/nuevo')
    expect(screen.getByLabelText('Nombre')).toHaveValue('Tofu')
  })

  it('«Salir» descarta el borrador y sin cambios no pregunta', async () => {
    const router = setup('/mas/alimentos/nuevo')
    await userEvent.click(screen.getByRole('link', { name: /Alimentos/ }))
    expect(await screen.findByText('Lista de alimentos')).toBeInTheDocument()

    await act(() => router.navigate('/mas/alimentos/nuevo'))
    await userEvent.type(await screen.findByLabelText('Nombre'), 'Tofu')
    await userEvent.click(screen.getByRole('link', { name: /Alimentos/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Salir' }))
    expect(await screen.findByText('Lista de alimentos')).toBeInTheDocument()
  })

  it('al editar, solo pregunta si se ha cambiado algo', async () => {
    setup('/mas/alimentos/' + TUNA.id)
    await screen.findByDisplayValue(TUNA.name)
    await userEvent.click(screen.getByRole('link', { name: /Alimentos/ }))
    expect(await screen.findByText('Lista de alimentos')).toBeInTheDocument()
  })

  it('muestra el error de guardado y conserva lo escrito', async () => {
    mocks.saveFood.mockResolvedValue({ data: null, error: { message: 'Ya tienes un alimento con ese nombre.' } })
    setup('/mas/alimentos/nuevo')
    await fillNewFood()

    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya tienes un alimento')
    expect(screen.getByLabelText('Nombre')).toHaveValue('Tofu')
  })

  it('al escribir el nombre de un alimento nuevo propone los macros por 100 g y avisa de dónde salen', async () => {
    mocks.lookupFoodMacros.mockResolvedValue({
      data: [{ source: 'usda', name: 'Manzana', macros: { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2 } }],
      error: null,
    })
    setup('/mas/alimentos/nuevo')
    await openManualFood('Manzana')

    expect(await screen.findByText(/Macros por 100 g de la base de alimentos crudos de USDA/, undefined, { timeout: 3000 })).toBeInTheDocument()
    expect(mocks.lookupFoodMacros).toHaveBeenCalledWith('Manzana')
    expect(screen.getByLabelText('Kcal')).toHaveValue('52')
    expect(screen.getByLabelText('Hidratos en gramos')).toHaveValue('13,8')
  })

  it('«Deshacer» quita lo propuesto y deja los campos como estaban', async () => {
    mocks.lookupFoodMacros.mockResolvedValue({
      data: [{ source: 'usda', name: 'Manzana', macros: { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2 } }],
      error: null,
    })
    setup('/mas/alimentos/nuevo')
    await openManualFood('Manzana')
    await userEvent.click(await screen.findByRole('button', { name: 'Deshacer' }, { timeout: 3000 }))
    expect(screen.getByLabelText('Kcal')).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  it('si no hay resultados lo dice en vez de callar', async () => {
    mocks.lookupFoodMacros.mockResolvedValue({ data: [], error: null })
    setup('/mas/alimentos/nuevo')
    await openManualFood('Xyzzy')
    expect(await screen.findByText(/No hemos encontrado «Xyzzy»/, undefined, { timeout: 3000 })).toBeInTheDocument()
  })

  it('si falla el servicio lo dice', async () => {
    mocks.lookupFoodMacros.mockResolvedValue({ data: null, error: { message: 'x' } })
    setup('/mas/alimentos/nuevo')
    await openManualFood('Manzana')
    expect(await screen.findByText(/No hemos podido buscar los macros ahora/, undefined, { timeout: 3000 })).toBeInTheDocument()
  })

  it('«Los escribo yo» cierra la lista de elección sin rellenar', async () => {
    mocks.lookupFoodMacros.mockResolvedValue({
      data: [{ source: 'off', name: 'Compota de manzana y plátano', macros: { kcal: 70, protein: 0.5, carbs: 16, fat: 0.2 } }],
      error: null,
    })
    setup('/mas/alimentos/nuevo')
    await openManualFood('Manzana')
    await userEvent.click(await screen.findByRole('button', { name: 'Los escribo yo' }, { timeout: 3000 }))
    expect(screen.queryByText(/Hay varios parecidos/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Kcal')).toHaveValue('')
  })

  it('si el resultado no es claro, deja elegir y solo entonces rellena', async () => {
    mocks.lookupFoodMacros.mockResolvedValue({
      data: [{ source: 'off', name: 'Compota de manzana y plátano', macros: { kcal: 70, protein: 0.5, carbs: 16, fat: 0.2 } }],
      error: null,
    })
    setup('/mas/alimentos/nuevo')
    await openManualFood('Manzana')
    await userEvent.click(await screen.findByRole('button', { name: /Compota de manzana y plátano/ }, { timeout: 3000 }))

    expect(screen.getByLabelText('Kcal')).toHaveValue('70')
    expect(await screen.findByText(/Macros por 100 g de Open Food Facts/)).toBeInTheDocument()
  })

  it('avisa si las kcal no cuadran y lo quita al corregirlas', async () => {
    setup('/mas/alimentos/nuevo')
    await openManualFood('Tofu')
    await userEvent.type(screen.getByLabelText('Kcal'), '500')
    await userEvent.type(screen.getByLabelText('Proteína en gramos'), '10')
    await userEvent.type(screen.getByLabelText('Hidratos en gramos'), '10')
    await userEvent.type(screen.getByLabelText('Grasa en gramos'), '10')

    expect(screen.getByRole('status')).toHaveTextContent('Las kcal no cuadran')

    await userEvent.clear(screen.getByLabelText('Kcal'))
    await userEvent.type(screen.getByLabelText('Kcal'), '170')

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('muestra el máximo por ración solo en proteínas', async () => {
    setup('/mas/alimentos/nuevo')
    await openManualFood('Tofu')
    expect(screen.queryByLabelText('Máximo por ración (g)')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Proteína' }))

    expect(screen.getByLabelText('Máximo por ración (g)')).toBeInTheDocument()
  })

  it('edita un alimento existente con sus unidades', async () => {
    mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
    const router = setup('/mas/alimentos/f1')

    expect(await screen.findByDisplayValue('Atún al natural')).toBeInTheDocument()
    const grams = screen.getByDisplayValue('52')
    await userEvent.clear(grams)
    await userEvent.type(grams, '56')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveFood).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({
        food: expect.objectContaining({ id: 'f1', max_serving_g: 160 }),
        units: [{ id: 'u1', name: 'lata', grams: 56 }],
      }),
    )
    await screen.findByText('Lista de alimentos')
    expect(router.state.location.state).toEqual({ foodNotice: { kind: 'edited', id: 'f1', name: 'Atún al natural' } })
  })

  it('elegir «Se compra en su semana» y guardar manda keeping: weekly', async () => {
    mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')

    await userEvent.click(screen.getByRole('button', { name: 'Conservar' }))
    await userEvent.click(screen.getByRole('button', { name: 'En su semana' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveFood).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ food: expect.objectContaining({ id: 'f1', keeping: 'weekly' }) }),
    )
  })

  it('elegir un tipo de ración y guardar manda main_kind', async () => {
    mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')

    await userEvent.selectOptions(screen.getByLabelText('Tipo de ración'), 'Proteína magra · hasta 250 g')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveFood).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ food: expect.objectContaining({ id: 'f1', main_kind: 'lean' }) }),
    )
  })

  it('el tipo de ración sale en un hidrato, sin el máximo, y en «Otro» solo si ya tiene tipo', async () => {
    setup('/mas/alimentos/nuevo')
    await openManualFood('Pasta')
    expect(screen.queryByLabelText('Tipo de ración')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Hidrato' }))

    expect(screen.getByLabelText('Tipo de ración')).toBeInTheDocument()
    expect(screen.queryByLabelText('Máximo por ración (g)')).not.toBeInTheDocument()
    const select = screen.getByLabelText('Tipo de ración') as HTMLSelectElement
    expect(Array.from(select.options).map((option) => option.textContent)).toContain('Pan · 30–80 g')
    expect(screen.getByText('Los límites de la ración que calcula la app.')).toBeInTheDocument()
  })

  it('elegir «Por envases» y guardar manda stock_mode: by_pack', async () => {
    mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')

    await userEvent.click(screen.getByRole('radio', { name: 'Por envases' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveFood).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ food: expect.objectContaining({ id: 'f1', stock_mode: 'by_pack' }) }),
    )
  })

  it('al pasar a «hay / no hay» apunta lo que ya hubiera en casa', async () => {
    mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
    mocks.markPresentIfStocked.mockResolvedValue({ data: null, error: null })
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')

    await userEvent.click(screen.getByRole('radio', { name: 'Hay o no hay' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Lista de alimentos')).toBeInTheDocument()
    expect(mocks.markPresentIfStocked).toHaveBeenCalledWith('h1', 'f1')
  })

  it('si no puede apuntarlo, lo dice y «Guardar» lo vuelve a intentar', async () => {
    mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
    mocks.markPresentIfStocked
      .mockResolvedValueOnce({ data: null, error: { message: 'x' } })
      .mockResolvedValue({ data: null, error: null })
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')
    await userEvent.click(screen.getByRole('radio', { name: 'Hay o no hay' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('no hemos podido apuntar que hay')

    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Lista de alimentos')).toBeInTheDocument()
    expect(mocks.markPresentIfStocked).toHaveBeenCalledTimes(2)
  })

  it('un alimento que ya era «hay / no hay» no toca lo apuntado al guardar', async () => {
    mocks.fetchFood.mockResolvedValue({ data: { ...TUNA, stockMode: 'presence' }, error: null })
    mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')

    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Lista de alimentos')).toBeInTheDocument()
    expect(mocks.markPresentIfStocked).not.toHaveBeenCalled()
  })

  it('cada modo de «Cómo se gasta» está a la vista con su explicación', async () => {
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')
    expect(screen.getByRole('radio', { name: 'Se pesa' })).toHaveAccessibleDescription(/se restan solos/)
    expect(screen.getByRole('radio', { name: 'Por envases' })).toHaveAccessibleDescription(/Contamos los que quedan/)
    expect(screen.getByRole('radio', { name: 'Hay o no hay' })).toHaveAccessibleDescription(/solo dices si queda/)
  })

  it('elegir una unidad de ración quita el paso en gramos, y quitarla la deselecciona', async () => {
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')
    await userEvent.click(screen.getByRole('button', { name: 'Ración' }))
    await userEvent.click(screen.getByRole('button', { name: 'Unidades' }))
    expect(screen.getByLabelText('Redondear a múltiplos de (g)')).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByLabelText('Se sirve en'), 'lata')
    expect(screen.queryByLabelText('Redondear a múltiplos de (g)')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Quitar lata' }))
    expect(screen.getByLabelText('Se sirve en')).toHaveValue('')
    expect(screen.getByLabelText('Redondear a múltiplos de (g)')).toBeInTheDocument()
  })

  it('elegir una unidad de compra quita el múltiplo y se guarda por nombre', async () => {
    mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
    setup('/mas/alimentos/f1', 'admin')
    await screen.findByDisplayValue('Atún al natural')
    expect(screen.getByLabelText('Se compra de cuánto en cuánto (g)')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Compra' }))

    await userEvent.selectOptions(screen.getByLabelText('Se compra por'), 'lata')
    expect(screen.queryByLabelText('Se compra de cuánto en cuánto (g)')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(mocks.saveFood).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({
        food: expect.objectContaining({ purchase_unit: 'lata', purchase_step_g: null }),
      }),
    )
  })

  it('«Se usa sin descongelar» manda thaw_needed false', async () => {
    mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
    setup('/mas/alimentos/f1', 'admin')
    await screen.findByDisplayValue('Atún al natural')
    await userEvent.click(screen.getByRole('button', { name: 'Conservar' }))
    await userEvent.click(within(screen.getByRole('group', { name: 'Dónde se guarda' })).getByRole('button', { name: 'Congelador' }))

    await userEvent.click(screen.getByLabelText(/Se usa sin descongelar/))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveFood).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ food: expect.objectContaining({ thaw_needed: false }) }),
    )
  })

  it('«Al abrirlo, pasa a» manda opened_location', async () => {
    mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
    setup('/mas/alimentos/f1', 'admin')
    await screen.findByDisplayValue('Atún al natural')
    await userEvent.click(screen.getByRole('button', { name: 'Al abrirlo' }))

    await userEvent.click(within(screen.getByRole('group', { name: 'Al abrirlo, pasa a' })).getByRole('button', { name: 'Nevera' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveFood).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ food: expect.objectContaining({ opened_location: 'fridge' }) }),
    )
  })

  it('quitar la unidad elegida para la compra la deselecciona', async () => {
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')
    await userEvent.click(screen.getByRole('button', { name: 'Unidades' }))
    await userEvent.click(screen.getByRole('button', { name: 'Compra' }))
    await userEvent.selectOptions(screen.getByLabelText('Se compra por'), 'lata')

    await userEvent.click(screen.getByRole('button', { name: 'Quitar lata' }))

    expect(screen.getByLabelText('Se compra por')).toHaveValue('')
    expect(screen.getByLabelText('Se compra de cuánto en cuánto (g)')).toBeInTheDocument()
  })

  it('añade y quita unidades', async () => {
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')
    await userEvent.click(screen.getByRole('button', { name: 'Unidades' }))

    await userEvent.click(screen.getByRole('button', { name: 'Añadir unidad' }))
    await userEvent.type(screen.getByLabelText('Nombre de la unidad'), 'bote')
    await userEvent.type(screen.getByLabelText('Gramos de la unidad'), '90')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))
    expect(screen.getAllByLabelText('Unidad')).toHaveLength(2)

    await userEvent.click(screen.getByRole('button', { name: 'Quitar lata' }))
    expect(screen.getAllByLabelText('Unidad')).toHaveLength(1)
  })

  it('borra con confirmación en línea', async () => {
    mocks.deleteFood.mockResolvedValue({ data: null, error: null })
    const router = setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')

    await userEvent.click(screen.getByRole('button', { name: 'Borrar alimento' }))
    expect(screen.getByText('¿Borrar Atún al natural? No se puede deshacer.')).toBeInTheDocument()
    expect(mocks.deleteFood).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(mocks.deleteFood).toHaveBeenCalledWith('f1')
    expect(await screen.findByText('Lista de alimentos')).toBeInTheDocument()
    expect(router.state.location.state).toEqual({ foodNotice: { kind: 'deleted', id: 'f1', name: 'Atún al natural' } })
  })

  it('antes de borrar dice cuánto stock se va con él', async () => {
    mocks.fetchStock.mockResolvedValue({
      data: [
        { foodId: 'f1', quantity: 500 },
        { foodId: 'f1', quantity: 300 },
      ],
      error: null,
    })
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')

    await userEvent.click(screen.getByRole('button', { name: 'Borrar alimento' }))

    expect(await screen.findByText(/También se borran 2 envases \(800 g\) del stock/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Borrar alimento y stock' })).toBeEnabled()
  })

  it('cancela el borrado', async () => {
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')

    await userEvent.click(screen.getByRole('button', { name: 'Borrar alimento' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByRole('button', { name: 'Borrar alimento' })).toBeInTheDocument()
  })

  it('explica por qué no se borra un alimento usado', async () => {
    mocks.deleteFood.mockResolvedValue({
      data: null,
      error: { message: 'Lo usa algún plato. Quítalo del plato antes de borrarlo.' },
    })
    setup('/mas/alimentos/f1')
    await screen.findByDisplayValue('Atún al natural')

    await userEvent.click(screen.getByRole('button', { name: 'Borrar alimento' }))
    await userEvent.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Lo usa algún plato')
  })

  it('marca el campo que falla y no el nombre', async () => {
    setup('/mas/alimentos/nuevo')
    await userEvent.type(screen.getByLabelText('Nombre'), 'Tofu{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent('Faltan las kcal.')
    expect(screen.getByLabelText('Kcal')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Nombre')).not.toHaveAttribute('aria-invalid')
  })

  it('dice que el alimento ya no existe', async () => {
    setup('/mas/alimentos/otro')

    expect(await screen.findByRole('alert')).toHaveTextContent('Este alimento ya no existe.')
  })

  it('muestra el error si no carga', async () => {
    mocks.fetchFood.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup('/mas/alimentos/f1')

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar el alimento')
  })

  describe('producto de Mercadona', () => {
    const linked = (p: MercadonaProduct) => mocks.fetchFood.mockResolvedValue({ data: { ...TUNA, mercadonaProduct: p }, error: null })
    const savedFood = (food: object) => expect.objectContaining({ food: expect.objectContaining(food) })

    it('vincular un producto buscado manda su id al guardar', async () => {
      mocks.saveFood.mockResolvedValue({ data: 'new', error: null })
      mocks.searchMercadonaProducts.mockResolvedValue({ data: [YOGUR_PACK], error: null })
      mocks.fetchProductEan.mockResolvedValue({ data: null, error: { message: 'Sin macros.' } })
      setup('/mas/alimentos/nuevo')
      await userEvent.type(screen.getByLabelText('Nombre'), 'Yogur')
      await userEvent.click(await screen.findByRole('button', { name: /Yogur natural/ }, { timeout: 3000 }))
      expect(screen.getByText('Pack 6 × 125 g · 750 g')).toBeInTheDocument()
      await userEvent.type(screen.getByLabelText('Kcal'), '60')
      await userEvent.type(screen.getByLabelText('Proteína en gramos'), '4')
      await userEvent.type(screen.getByLabelText('Hidratos en gramos'), '5')
      await userEvent.type(screen.getByLabelText('Grasa en gramos'), '3')

      await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(mocks.saveFood).toHaveBeenCalledWith('h1', savedFood({ mercadona_product_id: '20221' }))
    })

    it('un alimento nuevo abierto a mano ofrece «Vincular a Mercadona» y no «Buscar en Mercadona»', async () => {
      setup('/mas/alimentos/nuevo')
      await openManualFood('Tofu')
      expect(screen.getByRole('button', { name: 'Vincular a Mercadona' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Buscar en Mercadona' })).not.toBeInTheDocument()
    })

    it('«Guardar» en el paso de búsqueda abre la ficha y marca las kcal', async () => {
      setup('/mas/alimentos/nuevo')
      await userEvent.type(screen.getByLabelText('Nombre'), 'Tofu{Enter}')
      expect(await screen.findByLabelText('Kcal')).toHaveAttribute('aria-invalid', 'true')
    })

    it('quitar el vínculo manda cadena vacía', async () => {
      linked(product())
      mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Quitar producto' }))
      await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(mocks.saveFood).toHaveBeenCalledWith('h1', savedFood({ mercadona_product_id: '' }))
    })

    it('«Usar como formato de compra» crea la unidad Bandeja de 520 g y la elige', async () => {
      linked(product())
      mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Usar como formato de compra' }))
      expect(screen.getByLabelText('Se compra por')).toHaveValue('Bandeja')

      await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(mocks.saveFood).toHaveBeenCalledWith(
        'h1',
        expect.objectContaining({
          food: expect.objectContaining({ purchase_unit: 'Bandeja', purchase_step_g: null }),
          units: expect.arrayContaining([{ id: 'u1', name: 'lata', grams: 52 }, { name: 'Bandeja', grams: 520 }]),
        }),
      )
    })

    it('un producto sin peso (huevos) no se puede usar como formato', async () => {
      linked(HUEVOS)
      setup('/mas/alimentos/f1')
      expect(await screen.findByRole('button', { name: 'Usar como formato de compra' })).toBeDisabled()
      expect(screen.getByText('Este producto no indica su peso.')).toBeInTheDocument()
    })

    it('un envase de más de 5 kg deshabilita el botón con su pista', async () => {
      linked(product({ unitSize: 6, sizeFormat: 'l', packaging: 'Pack' }))
      setup('/mas/alimentos/f1')
      expect(await screen.findByRole('button', { name: 'Usar como formato de compra' })).toBeDisabled()
      expect(screen.getByText('El envase pesa más de 5 kg.')).toBeInTheDocument()
    })

    it('«Traer macros» rellena los campos y avisa de que se revisen', async () => {
      linked(product())
      mocks.fetchProductEan.mockResolvedValue({ data: '8480000123456', error: null })
      mocks.fetchOffMacros.mockResolvedValue({ data: { kcal: 63, protein: 4.3, carbs: 5.2, fat: 3 }, error: null })
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Traer macros del producto' }))

      // La ficha ya tenía macros (D6): antes de pisarlos se pide confirmar y no se toca nada.
      expect(await screen.findByText(/Ya hay macros escritos/)).toBeInTheDocument()
      expect(screen.getByLabelText('Kcal')).toHaveValue('106')
      await userEvent.click(screen.getByRole('button', { name: 'Sustituir' }))

      expect(await screen.findByText(/Macros por 100 g de Open Food Facts: 63 kcal, 4,3 g de proteína, 5,2 g de hidratos y 3 g de grasa/)).toBeInTheDocument()
      expect(mocks.fetchProductEan).toHaveBeenCalledWith('2787')
      expect(mocks.fetchOffMacros).toHaveBeenCalledWith('8480000123456')
      expect(screen.getByLabelText('Kcal')).toHaveValue('63')
      expect(screen.getByLabelText('Proteína en gramos')).toHaveValue('4,3')
      expect(mocks.saveFood).not.toHaveBeenCalled()
    })

    it('«Mantener» conserva los macros escritos (D6)', async () => {
      linked(product())
      mocks.fetchProductEan.mockResolvedValue({ data: '8480000123456', error: null })
      mocks.fetchOffMacros.mockResolvedValue({ data: { kcal: 63, protein: 4.3, carbs: 5.2, fat: 3 }, error: null })
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Traer macros del producto' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Mantener' }))
      expect(screen.getByLabelText('Kcal')).toHaveValue('106')
      expect(screen.queryByText(/Ya hay macros escritos/)).not.toBeInTheDocument()
    })

    it('sin macros escritos los rellena sin preguntar y anuncia qué cambió (D6)', async () => {
      mocks.fetchFood.mockResolvedValue({
        data: { ...TUNA, kcal: 0, protein: 0, carbs: 0, fat: 0, mercadonaProduct: product() },
        error: null,
      })
      mocks.fetchProductEan.mockResolvedValue({ data: '8480000123456', error: null })
      mocks.fetchOffMacros.mockResolvedValue({ data: { kcal: 63, protein: 4.3, carbs: 5.2, fat: 3 }, error: null })
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Traer macros del producto' }))
      const notice = await screen.findByText(/Macros por 100 g de Open Food Facts: 63 kcal/)
      expect(notice.closest('[role="status"]')).not.toBeNull()
      expect(screen.queryByText(/Ya hay macros escritos/)).not.toBeInTheDocument()
    })

    it('«Usar como formato de compra» anuncia qué se ha cambiado más abajo (D7)', async () => {
      linked(product())
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Usar como formato de compra' }))
      expect(screen.getByText('Se compra por: Bandeja (520 g)').closest('[role="status"]')).not.toBeNull()
    })

    it('guardar sin tocar la sección de Mercadona no manda el vínculo (C9)', async () => {
      linked(product())
      mocks.saveFood.mockResolvedValue({ data: 'f1', error: null })
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Guardar' }))
      const food = mocks.saveFood.mock.calls[0][1].food as Record<string, unknown>
      expect('mercadona_product_id' in food).toBe(false)
    })

    it('si Open Food Facts no lo tiene, muestra el mensaje y no toca los campos', async () => {
      linked(product())
      mocks.fetchProductEan.mockResolvedValue({ data: '8480000123456', error: null })
      mocks.fetchOffMacros.mockResolvedValue({ data: null, error: { message: 'Este producto no está en Open Food Facts.' } })
      mocks.lookupByProductName.mockResolvedValue(null)
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Traer macros del producto' }))

      expect(await screen.findByText('Este producto no está en Open Food Facts.')).toBeInTheDocument()
      expect(screen.getByLabelText('Kcal')).toHaveValue('106')
    })

    it('si OFF no tiene los macros del producto, propone los de un alimento parecido y lo dice', async () => {
      linked(product({ name: 'Arroz redondo Sabor' }))
      mocks.fetchProductEan.mockResolvedValue({ data: '8410184042895', error: null })
      mocks.fetchOffMacros.mockResolvedValue({ data: null, error: { message: 'Open Food Facts no tiene sus macros completos.' } })
      mocks.lookupByProductName.mockResolvedValue({
        candidate: { source: 'usda', name: 'Arroz', macros: { kcal: 365, protein: 7.1, carbs: 80, fat: 0.7 } },
        query: 'Arroz',
      })
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Traer macros del producto' }))
      // Ya antes de decidir se avisa de que no son los del producto exacto.
      expect(await screen.findByText(/Ya hay macros escritos\. No tenemos los del producto exacto; los de «Arroz» \(USDA, alimento crudo\) son: 365 kcal/)).toBeInTheDocument()
      expect(screen.queryByText(/El producto trae/)).not.toBeInTheDocument()
      await userEvent.click(await screen.findByRole('button', { name: 'Sustituir' }))

      expect(mocks.lookupByProductName).toHaveBeenCalledWith('Arroz redondo Sabor')
      expect(await screen.findByText(/Macros por 100 g de «Arroz» \(USDA, alimento crudo\), no del producto exacto \(Open Food Facts no los tiene\): 365 kcal/)).toBeInTheDocument()
      expect(screen.getByLabelText('Kcal')).toHaveValue('365')
    })

    it('si tampoco hay alimento parecido, queda el mensaje de Open Food Facts y no se toca nada', async () => {
      linked(product())
      mocks.fetchProductEan.mockResolvedValue({ data: '8410184042895', error: null })
      mocks.fetchOffMacros.mockResolvedValue({ data: null, error: { message: 'Open Food Facts no tiene sus macros completos.' } })
      mocks.lookupByProductName.mockResolvedValue(null)
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Traer macros del producto' }))
      expect(await screen.findByText('Open Food Facts no tiene sus macros completos.')).toBeInTheDocument()
      expect(screen.getByLabelText('Kcal')).toHaveValue('106')
    })

    it('si OFF está caído no se busca por nombre', async () => {
      linked(product())
      mocks.fetchProductEan.mockResolvedValue({ data: '8480000123456', error: null })
      mocks.fetchOffMacros.mockResolvedValue({ data: null, error: { message: 'No hemos podido consultar Open Food Facts. Vuelve a intentarlo.' } })
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Traer macros del producto' }))
      expect(await screen.findByText(/No hemos podido consultar Open Food Facts/)).toBeInTheDocument()
      expect(mocks.lookupByProductName).not.toHaveBeenCalled()
    })

    it('si falla el EAN muestra el error de Mercadona', async () => {
      linked(product())
      mocks.fetchProductEan.mockResolvedValue({ data: null, error: { message: 'No hemos podido consultar Mercadona. Vuelve a intentarlo.' } })
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Traer macros del producto' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido consultar Mercadona')
      expect(mocks.fetchOffMacros).not.toHaveBeenCalled()
    })

    it('«Cambiar» abre el buscador con el nombre del alimento y elegir otro lo sustituye', async () => {
      linked(product())
      mocks.searchMercadonaProducts.mockResolvedValue({ data: [YOGUR_PACK], error: null })
      setup('/mas/alimentos/f1')
      await userEvent.click(await screen.findByRole('button', { name: 'Cambiar producto' }))
      expect(screen.getByLabelText('Buscar en Mercadona')).toHaveValue('Atún al natural')
      await userEvent.click(await screen.findByRole('button', { name: /Yogur natural/ }))
      expect(screen.getByText('Yogur natural')).toBeInTheDocument()
      expect(screen.queryByLabelText('Buscar en Mercadona')).not.toBeInTheDocument()
    })
  })
})
