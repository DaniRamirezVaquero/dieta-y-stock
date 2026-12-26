import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openManualFood } from '@/test/openManualFood'
import { createFromSearch, pickOption } from '@/test/pickOption'
import { DishFormPage } from './DishFormPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchFoods: vi.fn(),
  createFood: vi.fn(),
  fetchDish: vi.fn(),
  saveDish: vi.fn(),
  deleteDish: vi.fn(),
}))

vi.mock('@/lib/stock', async (importOriginal) => ({ ...(await importOriginal<object>()), fetchStock: async () => ({ data: [], error: null }) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFoods: mocks.fetchFoods,
  createFood: mocks.createFood,
}))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: vi.fn().mockResolvedValue({ data: [], error: null }), fetchProductEan: vi.fn() }))
vi.mock('@/lib/openFoodFacts', () => ({ fetchOffMacros: vi.fn() }))
vi.mock('@/lib/dishes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dishes')>()),
  fetchDish: mocks.fetchDish,
  saveDish: mocks.saveDish,
  deleteDish: mocks.deleteDish,
}))

const food = (id: string, name: string, category: string, units: unknown[] = []) => ({
  id,
  name,
  category,
  kcal: 100,
  protein: 10,
  carbs: 10,
  fat: 1,
  store: 'mercadona',
  location: 'pantry',
  isStaple: false,
  keeping: 'freezes',
  stockMode: 'weighed',
  maxServingG: null,
  mainKind: null,
  portionStepG: null,
  portionUnitId: null,
  units,
})

const FOODS = [
  food('f1', 'Pechuga de pollo', 'protein'),
  food('f2', 'Lentejas', 'carb'),
  food('f3', 'Zanahoria', 'other', [{ id: 'u1', name: 'ud', grams: 80 }]),
]

const DISH = {
  id: 'd1',
  name: 'Lentejas con pollo',
  batchFriendly: true,
  fridgeDays: 3,
  steps: ['Cuece las lentejas.', 'Sirve caliente.'],
  ingredients: [
    { id: 'i1', foodId: 'f1', foodName: 'Pechuga de pollo', role: 'main_protein', amount: null, unitId: null, unitName: null, unitGrams: null, basis: null, countsKcal: false, share: 100, minAmount: null, maxAmount: null },
    { id: 'i2', foodId: 'f3', foodName: 'Zanahoria', role: 'peripheral', amount: 1, unitId: 'u1', unitName: 'ud', unitGrams: 80, basis: 'serving', countsKcal: false, share: 100, minAmount: null, maxAmount: null },
  ],
}

function setup(path: string) {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    membership: { householdId: 'h1', householdName: 'Casa', role: 'viewer', displayName: 'x' },
  })
  const router = createMemoryRouter(
    [
      { path: '/mas/platos', element: <p>Lista de platos</p> },
      { path: '/mas/alimentos', element: <p>Lista de alimentos</p> },
      { path: '/mas/platos/nuevo', element: <DishFormPage /> },
      { path: '/mas/platos/:dishId', element: <DishFormPage /> },
      { path: '/mas/platos/:dishId/editar', element: <DishFormPage /> },
    ],
    { initialEntries: [path] },
  )
  render(<RouterProvider router={router} />)
}

describe('DishFormPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchFoods.mockResolvedValue({ data: FOODS, error: null })
    mocks.fetchDish.mockResolvedValue({ data: DISH, error: null })
  })

  it('renderiza un plato existente con sus ingredientes', async () => {
    setup('/mas/platos/d1')

    expect(await screen.findByDisplayValue('Lentejas con pollo')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Alimento')).toHaveLength(2)
    expect(screen.getByLabelText('Apto para tanda')).toBeChecked()
    expect(screen.getByText('≈ 80 g')).toBeInTheDocument()
  })

  it('con cambios sin guardar pregunta antes de salir', async () => {
    setup('/mas/platos/d1/editar')
    const user = userEvent.setup()
    await user.type(await screen.findByDisplayValue('Lentejas con pollo'), ' y arroz')

    await user.click(screen.getByRole('link', { name: /Lentejas con pollo|Platos/ }))

    expect(screen.getByRole('alertdialog', { name: '¿Salir sin guardar el plato?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Seguir aquí' }))
    expect(screen.getByDisplayValue('Lentejas con pollo y arroz')).toBeInTheDocument()
  })

  it('«Deshacer» devuelve un ingrediente o un paso quitados', async () => {
    setup('/mas/platos/d1/editar')
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Quitar paso 1' }))
    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(screen.getByLabelText('Paso 1')).toHaveValue('Cuece las lentejas.')

    await user.click(screen.getByRole('button', { name: 'Quitar Zanahoria' }))
    expect(screen.getAllByLabelText('Alimento')).toHaveLength(1)
    await user.click(screen.getAllByRole('button', { name: 'Deshacer' }).at(-1)!)
    expect(screen.getAllByLabelText('Alimento')).toHaveLength(2)
  })

  it('muestra los pasos del plato y deja añadir, editar y quitar', async () => {
    mocks.saveDish.mockResolvedValue({ data: 'd1', error: null })
    setup('/mas/platos/d1')
    expect(await screen.findByDisplayValue('Cuece las lentejas.')).toBeInTheDocument()
    expect(screen.getByLabelText('Paso 2')).toHaveValue('Sirve caliente.')

    await userEvent.click(screen.getByRole('button', { name: 'Añadir paso' }))
    fireEvent.change(screen.getByLabelText('Paso 3'), { target: { value: 'Reposa un minuto.' } })
    fireEvent.change(screen.getByLabelText('Paso 1'), { target: { value: 'Pon las lentejas a cocer.' } })
    await userEvent.click(screen.getByRole('button', { name: 'Quitar paso 2' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveDish.mock.calls[0][1].dish.steps).toEqual(['Pon las lentejas a cocer.', 'Reposa un minuto.'])
  })

  it('no deja pasar de 8 pasos', async () => {
    setup('/mas/platos/nuevo')
    const add = await screen.findByRole('button', { name: 'Añadir paso' })
    for (let i = 0; i < 8; i += 1) await userEvent.click(screen.getByRole('button', { name: 'Añadir paso' }))
    expect(screen.getAllByLabelText(/^Paso \d/)).toHaveLength(8)
    expect(add).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Máximo 8 pasos' })).toBeDisabled()
  })

  it('con el catálogo vacío se ve el formulario y el desplegable ofrece crear alimentos', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: [], error: null })
    setup('/mas/platos/nuevo')

    await userEvent.click(await screen.findByRole('button', { name: 'Añadir ingrediente' }))
    await userEvent.click(screen.getByLabelText('Alimento'))
    expect(screen.getByRole('button', { name: 'Crear alimento nuevo…' })).toBeInTheDocument()
    expect(screen.queryByText(/Primero añade alimentos/)).not.toBeInTheDocument()
  })

  it('el papel decide si hay cantidad y base', async () => {
    setup('/mas/platos/nuevo')
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir ingrediente' }))

    expect(screen.getByLabelText('Cantidad')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Por tanda' })).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByLabelText('Papel'), 'Proteína principal')

    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Por tanda' })).not.toBeInTheDocument()
  })

  it('avisa sin bloquear si el alimento no es proteína', async () => {
    setup('/mas/platos/nuevo')
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir ingrediente' }))
    await userEvent.selectOptions(screen.getByLabelText('Papel'), 'Proteína principal')

    await pickOption(screen.getByLabelText('Alimento'), 'Lentejas')

    expect(screen.getByText('Este alimento no está marcado como proteína.')).toBeInTheDocument()
  })

  it('añade y quita ingredientes', async () => {
    setup('/mas/platos/d1')
    await screen.findByDisplayValue('Lentejas con pollo')

    await userEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
    expect(screen.getAllByLabelText('Alimento')).toHaveLength(3)

    await userEvent.click(screen.getByRole('button', { name: 'Quitar Zanahoria' }))
    expect(screen.getAllByLabelText('Alimento')).toHaveLength(2)
  })

  it('el corte o preparación de un ingrediente se escribe y se guarda', async () => {
    mocks.saveDish.mockResolvedValue({ data: 'd9', error: null })
    setup('/mas/platos/nuevo')
    await userEvent.type(await screen.findByLabelText('Nombre'), 'Pollo')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
    await pickOption(screen.getByLabelText('Alimento'), 'Lentejas')
    await userEvent.selectOptions(screen.getByLabelText('Papel'), 'Hidrato principal')
    await userEvent.type(screen.getByLabelText('Corte o preparación (opcional)'), 'en filetes')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveDish.mock.calls[0][1].ingredients[0]).toMatchObject({ prep: 'en filetes' })
  })

  describe('rango por ración', () => {
    it('«mín. g» y «máx. g» solo aparecen en las principales y se guardan', async () => {
      mocks.saveDish.mockResolvedValue({ data: 'd9', error: null })
      setup('/mas/platos/nuevo')
      await userEvent.type(await screen.findByLabelText('Nombre'), 'Lentejas')
      await userEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
      await pickOption(screen.getByLabelText('Alimento'), 'Lentejas')
      expect(screen.queryByLabelText('mín. g')).not.toBeInTheDocument()

      await userEvent.selectOptions(screen.getByLabelText('Papel'), 'Hidrato principal')
      fireEvent.change(screen.getByLabelText('mín. g'), { target: { value: '60' } })
      fireEvent.change(screen.getByLabelText('máx. g'), { target: { value: '90,5' } })
      await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

      expect(mocks.saveDish.mock.calls[0][1].ingredients[0]).toMatchObject({ min_amount: 60, max_amount: 90.5 })
    })

    it('muestra el rango guardado y avisa si el máximo es menor que el mínimo', async () => {
      mocks.fetchDish.mockResolvedValue({
        data: { ...DISH, ingredients: [{ ...DISH.ingredients[0], minAmount: 120, maxAmount: 200 }, DISH.ingredients[1]] },
        error: null,
      })
      setup('/mas/platos/d1')
      await screen.findByDisplayValue('Lentejas con pollo')
      expect((screen.getByLabelText('mín. g') as HTMLInputElement).value).toBe('120')
      expect((screen.getByLabelText('máx. g') as HTMLInputElement).value).toBe('200')

      fireEvent.change(screen.getByLabelText('mín. g'), { target: { value: '300' } })
      await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('El máximo por ración no puede ser menor que el mínimo.')
      expect(mocks.saveDish).not.toHaveBeenCalled()
    })
  })

  describe('varias principales con reparto', () => {
    async function twoProteins() {
      setup('/mas/platos/nuevo')
      await userEvent.type(await screen.findByLabelText('Nombre'), 'Revuelto')
      const add = screen.getByRole('button', { name: 'Añadir ingrediente' })
      await userEvent.click(add)
      await userEvent.click(add)
      const [first, second] = screen.getAllByLabelText('Alimento')
      await pickOption(first, 'Pechuga de pollo')
      await pickOption(second, 'Lentejas')
      return () => screen.getAllByLabelText('Papel')
    }

    it('el campo de % solo aparece con 2 o más principales del mismo tipo', async () => {
      const roles = await twoProteins()
      expect(screen.queryByLabelText('% de la proteína')).not.toBeInTheDocument()

      await userEvent.selectOptions(roles()[0], 'Proteína principal')
      expect(screen.queryByLabelText('% de la proteína')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Repartir a partes iguales' })).not.toBeInTheDocument()

      await userEvent.selectOptions(roles()[1], 'Proteína principal')
      const fields = screen.getAllByLabelText('% de la proteína')
      expect(fields).toHaveLength(2)
      expect(fields.map((field) => (field as HTMLInputElement).value)).toEqual(['50', '50'])
      expect(screen.getByRole('button', { name: 'Repartir a partes iguales' })).toBeInTheDocument()

      await userEvent.selectOptions(roles()[1], 'Hidrato principal')
      expect(screen.queryByLabelText('% de la proteína')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('% del hidrato')).not.toBeInTheDocument()
    })

    it('muestra la suma, avisa si no es 100 y «Repartir a partes iguales» la arregla', async () => {
      const roles = await twoProteins()
      await userEvent.selectOptions(roles()[0], 'Proteína principal')
      await userEvent.selectOptions(roles()[1], 'Proteína principal')
      const [first] = screen.getAllByLabelText('% de la proteína')
      fireEvent.change(first, { target: { value: '70' } })

      const group = screen.getByRole('group', { name: 'Proteínas principales' })
      expect(group).toHaveTextContent('suman 120 % · tienen que sumar 100')
      await userEvent.click(within(group).getByRole('button', { name: 'Repartir a partes iguales' }))
      expect(group).toHaveTextContent('suman 100 %')
      expect(group).not.toHaveTextContent('tienen que sumar')
      expect(screen.getAllByLabelText('% de la proteína').map((field) => (field as HTMLInputElement).value)).toEqual(['50', '50'])
    })

    it('quitar una principal devuelve la otra a 100 y oculta el campo', async () => {
      const roles = await twoProteins()
      await userEvent.selectOptions(roles()[0], 'Proteína principal')
      await userEvent.selectOptions(roles()[1], 'Proteína principal')
      await userEvent.click(screen.getByRole('button', { name: 'Quitar Lentejas' }))
      expect(screen.queryByLabelText('% de la proteína')).not.toBeInTheDocument()
    })

    it('guarda los % y no deja guardar si no suman 100', async () => {
      mocks.saveDish.mockResolvedValue({ data: 'd9', error: null })
      const roles = await twoProteins()
      await userEvent.selectOptions(roles()[0], 'Proteína principal')
      await userEvent.selectOptions(roles()[1], 'Proteína principal')
      const [first, second] = screen.getAllByLabelText('% de la proteína')
      fireEvent.change(first, { target: { value: '60' } })
      fireEvent.change(second, { target: { value: '30' } })
      await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Los porcentajes de la proteína principal suman 90 %: tienen que sumar 100.',
      )
      expect(mocks.saveDish).not.toHaveBeenCalled()

      fireEvent.change(second, { target: { value: '40' } })
      await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(mocks.saveDish.mock.calls[0][1].ingredients.map((item: { share_pct: number }) => item.share_pct)).toEqual([60, 40])
    })

    it('un plato de la biblioteca con dos proteínas muestra sus % y se pueden editar', async () => {
      mocks.fetchDish.mockResolvedValue({
        data: {
          ...DISH,
          ingredients: [
            { ...DISH.ingredients[0], share: 40 },
            { ...DISH.ingredients[0], id: 'i9', foodId: 'f2', foodName: 'Lentejas', share: 60 },
          ],
        },
        error: null,
      })
      setup('/mas/platos/d1')
      await screen.findByDisplayValue('Lentejas con pollo')
      expect(screen.getAllByLabelText('% de la proteína').map((field) => (field as HTMLInputElement).value)).toEqual(['40', '60'])
    })
  })

  it('valida: periférico sin cantidad', async () => {
    setup('/mas/platos/nuevo')
    await userEvent.type(await screen.findByLabelText('Nombre'), 'Plato')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
    await pickOption(screen.getByLabelText('Alimento'), 'Zanahoria')

    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Pon la cantidad de cada periférico.')
    expect(mocks.saveDish).not.toHaveBeenCalled()
  })

  it('guarda con cantidad y unidad y los principales sin cantidad', async () => {
    mocks.saveDish.mockResolvedValue({ data: 'd9', error: null })
    setup('/mas/platos/nuevo')
    await userEvent.type(await screen.findByLabelText('Nombre'), 'Plato')

    const add = screen.getByRole('button', { name: 'Añadir ingrediente' })
    await userEvent.click(add)
    await userEvent.click(add)
    const [first, second] = screen.getAllByLabelText('Alimento')
    await pickOption(first, 'Pechuga de pollo')
    const panels = () => screen.getAllByLabelText('Papel')
    await userEvent.selectOptions(panels()[0], 'Proteína principal')
    await pickOption(second, 'Zanahoria')
    await userEvent.type(screen.getByLabelText('Cantidad'), '2')
    await userEvent.selectOptions(screen.getByLabelText('Unidad'), 'ud (80 g)')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveDish).toHaveBeenCalledWith('h1', {
      dish: { name: 'Plato', batch_friendly: false, fixed_proportion: false, fridge_days: 3, steps: [] },
      ingredients: [
        { food_id: 'f1', role: 'main_protein', counts_kcal: false, share_pct: 100, min_amount: null, max_amount: null, prep: null, amount: null, unit_id: null, basis: null },
        { food_id: 'f3', role: 'peripheral', counts_kcal: true, share_pct: 100, min_amount: null, max_amount: null, prep: null, amount: 2, unit_id: 'u1', basis: 'serving' },
      ],
    })
    expect(await screen.findByText('Lista de platos')).toBeInTheDocument()
  })

  it('muestra el error de guardado', async () => {
    mocks.saveDish.mockResolvedValue({ data: null, error: { message: 'Ya tienes un plato con ese nombre.' } })
    setup('/mas/platos/d1')
    await screen.findByDisplayValue('Lentejas con pollo')

    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya tienes un plato')
  })

  it('borra con confirmación y vuelve a la lista', async () => {
    mocks.deleteDish.mockResolvedValue({ data: null, error: null })
    setup('/mas/platos/d1')
    await screen.findByDisplayValue('Lentejas con pollo')

    await userEvent.click(screen.getByRole('button', { name: 'Borrar plato' }))
    await userEvent.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(mocks.deleteDish).toHaveBeenCalledWith('d1')
    expect(await screen.findByText('Lista de platos')).toBeInTheDocument()
  })

  it('muestra el error si falla el borrado', async () => {
    mocks.deleteDish.mockResolvedValue({ data: null, error: { message: 'Ya no existe. Vuelve a la lista y recarga.' } })
    setup('/mas/platos/d1')
    await screen.findByDisplayValue('Lentejas con pollo')

    await userEvent.click(screen.getByRole('button', { name: 'Borrar plato' }))
    await userEvent.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya no existe')
  })

  it('avisa si el plato ya no existe', async () => {
    mocks.fetchDish.mockResolvedValue({ data: null, error: null })
    setup('/mas/platos/x')

    expect(await screen.findByRole('alert')).toHaveTextContent('Este plato ya no existe.')
  })

  it('avisa si falla la carga', async () => {
    mocks.fetchDish.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup('/mas/platos/d1')

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar el plato')
  })

  it('avisa si fallan los alimentos', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup('/mas/platos/nuevo')

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar el plato')
  })

  it('agrupa los alimentos por tipo en el selector', async () => {
    setup('/mas/platos/nuevo')
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir ingrediente' }))

    await userEvent.click(screen.getByLabelText('Alimento'))
    expect(screen.getByRole('list', { name: 'Proteína' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Hidrato' })).toBeInTheDocument()
  })

  async function fillNewFood(name: string) {
    await openManualFood(name)
    await userEvent.type(screen.getByLabelText(/^kcal/i), '140')
    await userEvent.type(screen.getByLabelText(/^proteína/i), '12')
    await userEvent.type(screen.getByLabelText(/^hidratos/i), '1')
    await userEvent.type(screen.getByLabelText(/^grasa/i), '10')
  }

  const EGG = {
    ...food('f9', 'Huevo', 'protein', [{ id: 'u9', name: 'huevo', grams: 60 }]),
    portionUnitId: 'u9',
  }

  it('crear un alimento a mitad del plato conserva el borrador y elige el alimento nuevo', async () => {
    mocks.createFood.mockResolvedValue({ food: EGG, savedId: 'f9', error: null })
    setup('/mas/platos/nuevo')
    await userEvent.type(await screen.findByLabelText('Nombre'), 'Tortilla')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
    await pickOption(screen.getByLabelText('Alimento'), 'Pechuga de pollo')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
    await pickOption(screen.getAllByLabelText('Alimento')[1], 'Crear alimento nuevo…')

    expect(await screen.findByRole('heading', { name: 'Nuevo alimento' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Días en nevera')).not.toBeInTheDocument()
    await fillNewFood('Huevo')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))

    expect(await screen.findByDisplayValue('Tortilla')).toBeInTheDocument()
    const selects = screen.getAllByLabelText('Alimento')
    expect(selects[0]).toHaveTextContent('Pechuga de pollo')
    expect(selects[1]).toHaveTextContent('Huevo')
    expect(mocks.createFood).toHaveBeenCalledWith('h1', expect.objectContaining({ food: expect.objectContaining({ name: 'Huevo' }) }), null)
  })

  it('«Crear alimento nuevo…» parte de lo buscado, con la primera en mayúscula', async () => {
    setup('/mas/platos/nuevo')
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir ingrediente' }))
    await createFromSearch(screen.getByLabelText('Alimento'), '  pavo ')

    expect(await screen.findByLabelText('Nombre')).toHaveValue('Pavo')
  })

  it('un error al guardar el alimento se queda en la sub-vista y cancelar no cambia nada', async () => {
    mocks.createFood.mockResolvedValue({ food: null, savedId: null, error: { message: 'Ya tienes un alimento con ese nombre.' } })
    setup('/mas/platos/nuevo')
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir ingrediente' }))
    await pickOption(screen.getByLabelText('Alimento'), 'Crear alimento nuevo…')
    await fillNewFood('Huevo')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya tienes un alimento con ese nombre.')

    await userEvent.click(screen.getByRole('button', { name: 'Volver al plato' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))
    expect(screen.getByLabelText('Alimento')).toHaveTextContent('Elige un alimento')
  })

  it('un alimento guardado sin poder leerlo no se reutiliza al crear otro para otro ingrediente', async () => {
    mocks.createFood.mockResolvedValueOnce({ food: null, savedId: 'f-old', error: { message: 'Se ha guardado, pero no hemos podido leerlo.' } })
    mocks.createFood.mockResolvedValueOnce({ food: EGG, savedId: 'f9', error: null })
    setup('/mas/platos/nuevo')
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir ingrediente' }))
    await userEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
    await pickOption(screen.getAllByLabelText('Alimento')[0], 'Crear alimento nuevo…')
    await fillNewFood('Viejo')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Volver al plato' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))

    await pickOption(screen.getAllByLabelText('Alimento')[1], 'Crear alimento nuevo…')
    await fillNewFood('Huevo')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))

    expect(await screen.findByRole('button', { name: 'Alimento Huevo' })).toBeInTheDocument()
    expect(mocks.createFood.mock.calls[1][2]).toBeNull()
  })

  it('un reintento con lo mismo y en el mismo ingrediente reutiliza el alimento ya guardado', async () => {
    mocks.createFood.mockResolvedValueOnce({ food: null, savedId: 'f9', error: { message: 'Se ha guardado, pero no hemos podido leerlo.' } })
    mocks.createFood.mockResolvedValueOnce({ food: EGG, savedId: 'f9', error: null })
    setup('/mas/platos/nuevo')
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir ingrediente' }))
    await pickOption(screen.getByLabelText('Alimento'), 'Crear alimento nuevo…')
    await fillNewFood('Huevo')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))

    expect(await screen.findByLabelText('Alimento')).toHaveTextContent('Huevo')
    expect(mocks.createFood.mock.calls[1][2]).toBe('f9')
  })

  it('la sub-vista dice para qué plato es, y al volver se anuncia y el foco va al desplegable del ingrediente', async () => {
    mocks.createFood.mockResolvedValue({ food: EGG, savedId: 'f9', error: null })
    setup('/mas/platos/nuevo')
    await userEvent.type(await screen.findByLabelText('Nombre'), 'Tortilla')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
    await pickOption(screen.getByLabelText('Alimento'), 'Crear alimento nuevo…')

    const title = await screen.findByRole('heading', { name: 'Nuevo alimento' })
    expect(screen.getByText('Para «Tortilla»')).toBeInTheDocument()
    expect(title).toHaveFocus()
    await fillNewFood('Huevo')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Alimento «Huevo» creado y elegido.')
    await waitFor(() => expect(screen.getByLabelText('Alimento')).toHaveFocus())
  })

  it('al cancelar la sub-vista el foco vuelve al desplegable del ingrediente', async () => {
    setup('/mas/platos/nuevo')
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir ingrediente' }))
    await pickOption(screen.getByLabelText('Alimento'), 'Crear alimento nuevo…')
    await userEvent.click(await screen.findByRole('button', { name: 'Volver al plato' }))

    await waitFor(() => expect(screen.getByLabelText('Alimento')).toHaveFocus())
  })

  it('al cambiar de alimento el rango escrito en huevos pasa a gramos y no se lee como gramos del otro', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: [...FOODS, EGG], error: null })
    setup('/mas/platos/nuevo')
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir ingrediente' }))
    await userEvent.selectOptions(screen.getByLabelText('Papel'), 'main_protein')
    await pickOption(screen.getByLabelText('Alimento'), 'Huevo')
    await userEvent.type(screen.getByLabelText('mín. (huevo)'), '2')
    await userEvent.type(screen.getByLabelText('máx. (huevo)'), '3')

    await pickOption(screen.getByLabelText('Alimento'), 'Pechuga de pollo')

    expect(screen.getByLabelText('mín. g')).toHaveValue('120')
    expect(screen.getByLabelText('máx. g')).toHaveValue('180')
  })

  it('el rango de una principal con unidad de ración se escribe en huevos y se guarda en gramos', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: [...FOODS, EGG], error: null })
    mocks.saveDish.mockResolvedValue({ data: 'd2', error: null })
    setup('/mas/platos/nuevo')
    await userEvent.type(await screen.findByLabelText('Nombre'), 'Revuelto')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
    await userEvent.selectOptions(screen.getByLabelText('Papel'), 'main_protein')
    await pickOption(screen.getByLabelText('Alimento'), 'Huevo')

    expect(screen.getByLabelText('Rango por ración, en')).toHaveDisplayValue('huevo (60 g)')
    await userEvent.type(screen.getByLabelText('mín. (huevo)'), '2')
    await userEvent.type(screen.getByLabelText('máx. (huevo)'), '3')
    expect(screen.getByText(/≈ 120–180 g/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(mocks.saveDish.mock.calls[0][1].ingredients[0]).toMatchObject({ min_amount: 120, max_amount: 180 })
  })

  it('al reabrir un plato con 120–180 g de huevo se ve 2–3 huevos', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: [...FOODS, EGG], error: null })
    mocks.fetchDish.mockResolvedValue({
      data: {
        ...DISH,
        ingredients: [{ ...DISH.ingredients[0], id: 'i9', foodId: 'f9', foodName: 'Huevo', minAmount: 120, maxAmount: 180 }],
      },
      error: null,
    })
    setup('/mas/platos/d1')
    expect(await screen.findByLabelText('mín. (huevo)')).toHaveValue('2')
    expect(screen.getByLabelText('máx. (huevo)')).toHaveValue('3')
  })
})
