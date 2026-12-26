import type { ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { openManualFood } from '@/test/openManualFood'
import { createFromSearch, pickOption } from '@/test/pickOption'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dish, food } from '@/lib/dietTestKit'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { OwnOption } from '@/lib/ownOption'
import { resolveWeek, type PlanRecords } from '@/lib/planResolve'
import { diet, option, slot } from '@/lib/planTestKit'
import { formatDayLong } from '@/lib/dates'
import { OwnOptionForm } from './OwnOptionForm'

const mocks = vi.hoisted(() => ({
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
  fetchDish: vi.fn(),
  saveDish: vi.fn(),
  fetchOwnOptions: vi.fn(),
  createFood: vi.fn(),
  recoverPendingFood: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: vi.fn().mockResolvedValue({ data: [], error: null }), fetchProductEan: vi.fn() }))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFoods: mocks.fetchFoods,
  createFood: mocks.createFood,
  recoverPendingFood: mocks.recoverPendingFood,
}))
// La ficha rápida busca macros por nombre: sin esto saldría a la red.
vi.mock('@/lib/foodSearch', () => ({ lookupFoodMacros: vi.fn().mockResolvedValue({ kind: 'none' }) }))
vi.mock('@/lib/dishes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dishes')>()),
  fetchDishes: mocks.fetchDishes,
  fetchDish: mocks.fetchDish,
  saveDish: mocks.saveDish,
}))
vi.mock('@/lib/ownOption', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ownOption')>()),
  fetchOwnOptions: mocks.fetchOwnOptions,
}))

const MONDAY = '2026-11-02'
const EMPTY: PlanRecords = { choices: [], personChoices: [], away: [], batches: [] }
// Desayuno de todos los días y dos almuerzos (lunes y martes).
const DIET = diet('dA', MONDAY, [
  slot('s-bk', 'breakfast', null, null, [option('o-b', 'Tostada')]),
  slot('s-l1', 'lunch', 1, 1, [option('o-1', 'Curry')]),
  slot('s-l2', 'lunch', 1, 2, [option('o-2', 'Sopa')]),
])
const [monday] = resolveWeek(MONDAY, [DIET], EMPTY)

const onSave = vi.fn()
const onCancel = vi.fn()
const onUseExisting = vi.fn()
const onEditExisting = vi.fn()

// El formulario pregunta antes de salir con LeaveGuard, que pide un router de datos.
const renderForm = (element: ReactNode) => render(<RouterProvider router={createMemoryRouter([{ path: '*', element }])} />)

function setup(meal: 'breakfast' | 'lunch' = 'breakfast', extra: { saving?: boolean; error?: string; weeks?: 1 | 2; drink?: boolean; duplicateId?: string } = {}) {
  const planned = monday.meals.find((candidate) => candidate.meal === meal)!
  renderForm(
    <OwnOptionForm
      householdId="h1"
      meal={meal}
      title="Nueva opción"
      subtitle={`${MEAL_LABEL[meal]} · ${formatDayLong(planned.date)}`}
      backLabel="Volver al plan"
      submitLabel="Añadir opción"
      savingLabel="Añadiendo…"
      plan={{
        planned,
        diet: {
          ...DIET,
          rotationWeeks: extra.weeks ?? 1,
          breakfastDrink: extra.drink ? { ...DIET.breakfastDrink, coffeeName: 'Café', milkName: 'Leche entera' } : DIET.breakfastDrink,
        },
      }}
      saving={extra.saving ?? false}
      error={extra.error ?? null}
      duplicateId={extra.duplicateId}
      onCancel={onCancel}
      onSave={onSave}
      onUseExisting={onUseExisting}
      onEditExisting={onEditExisting}
    />,
  )
  return userEvent.setup()
}

const nameField = () => screen.findByRole('textbox', { name: 'Nombre' })
const submit = () => screen.getByRole('button', { name: /Añadir opción|Añadiendo/ })

type User = ReturnType<typeof userEvent.setup>

// Añade una fila de alimento suelto o de plato de la biblioteca y elige en ella.
async function addFood(user: User, number: number, label: string) {
  await user.click(screen.getByRole('button', { name: 'Alimento suelto' }))
  await user.click(screen.getByRole('button', { name: new RegExp(`^Alimento ${number} `) }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: label }))
}
async function addDish(user: User, number: number, label: string) {
  await user.click(screen.getByRole('button', { name: 'Elegir plato de la biblioteca' }))
  await user.click(screen.getByRole('button', { name: new RegExp(`^Plato ${number} `) }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: label }))
}

const ingredientOf = (id: string, role: 'main_protein' | 'main_carb', foodName: string) => ({
  id, foodId: `f-${id}`, foodName, role, amount: null, unitId: null, unitName: null, unitGrams: null,
  basis: null, countsKcal: true, share: 100, minAmount: null, maxAmount: null, prep: null,
})
// Un plato con las dos principales: cumple la regla de almuerzo y cena.
const FULL = {
  ...dish('d-completo', 'Pollo con arroz'),
  ingredients: [ingredientOf('i-p', 'main_protein', 'Pollo'), ingredientOf('i-c', 'main_carb', 'Arroz')],
}

beforeEach(() => {
  vi.clearAllMocks()
  window.scrollTo = vi.fn()
  mocks.fetchFoods.mockResolvedValue({
    data: [food('f-pan', 'Pan', [['u-reb', 'rebanada', 40]]), food('f-jamon', 'Jamón')],
    error: null,
  })
  mocks.fetchDishes.mockResolvedValue({ data: [dish('d-lentejas', 'Lentejas'), FULL], error: null })
  mocks.recoverPendingFood.mockResolvedValue(null)
  mocks.fetchOwnOptions.mockResolvedValue({ data: [], error: null })
})

async function openNewFood(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Alimento suelto' }))
  await pickOption(screen.getByRole('button', { name: /^Alimento 1 / }), 'Crear alimento nuevo…')
  await screen.findByRole('heading', { name: 'Nuevo alimento' })
}

async function fillNewFood(user: ReturnType<typeof userEvent.setup>) {
  await openManualFood('Tortitas')
  for (const label of [/^Kcal/, /^Proteína/, /^Hidratos/, /^Grasa/]) {
    await user.type(screen.getByRole('textbox', { name: label }), '1')
  }
}

describe('OwnOptionForm: alimento que no está', () => {
  const created = food('f-tortitas', 'Tortitas')

  it('«Crear alimento nuevo…» parte de lo buscado, con la primera en mayúscula', async () => {
    setup()
    await nameField()
    await userEvent.click(screen.getByRole('button', { name: 'Alimento suelto' }))
    await createFromSearch(screen.getByRole('button', { name: /^Alimento 1 / }), 'tortitas')

    expect(await nameField()).toHaveValue('Tortitas')
  })

  it('se crea sin salir, queda elegido en su fila y no se pierde lo escrito', async () => {
    mocks.createFood.mockResolvedValue({ food: created, savedId: created.id, error: null })
    const user = setup()
    await user.type(await nameField(), 'Merienda nueva')
    await openNewFood(user)
    await fillNewFood(user)

    await user.click(screen.getByRole('button', { name: 'Guardar y usar' }))

    expect(await screen.findByRole('button', { name: 'Quitar Tortitas (fila 1)' })).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[data-own-item="i1"]')).toHaveFocus())
    expect(await nameField()).toHaveValue('Merienda nueva')
    await user.click(submit())
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ items: [{ foodId: created.id, amount: null, unitId: null }] }),
      [],
    )
  })

  it('si falla, lo dice en la ficha; al cancelar se vuelve a la fila', async () => {
    mocks.createFood.mockResolvedValue({ food: null, savedId: null, error: { message: 'Ya hay un alimento así.' } })
    const user = setup()
    await user.type(await nameField(), 'Merienda nueva')
    await openNewFood(user)
    await fillNewFood(user)
    await user.click(screen.getByRole('button', { name: 'Guardar y usar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay un alimento así.')

    await user.click(screen.getByRole('button', { name: 'Volver a la opción nueva' }))
    await user.click(screen.getByRole('button', { name: 'Salir' }))

    const trigger = await screen.findByRole('button', { name: /^Alimento 1 / })
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it('al cancelar con el alimento ya guardado, queda en la lista', async () => {
    mocks.createFood.mockResolvedValue({ food: null, savedId: created.id, error: { message: 'No se ha podido leer.' } })
    mocks.recoverPendingFood.mockResolvedValue(created)
    const user = setup()
    await nameField()
    await openNewFood(user)
    await fillNewFood(user)
    await user.click(screen.getByRole('button', { name: 'Guardar y usar' }))
    await screen.findByRole('alert')

    await user.click(screen.getByRole('button', { name: 'Volver a la opción nueva' }))
    await user.click(screen.getByRole('button', { name: 'Salir' }))

    await pickOption(screen.getByRole('button', { name: /^Alimento 1 / }), 'Tortitas')
    expect(screen.getByRole('button', { name: 'Quitar Tortitas (fila 1)' })).toBeInTheDocument()
  })
})

describe('OwnOptionForm: salir mientras se guarda el alimento', () => {
  const created = food('f-tortitas', 'Tortitas')

  it('la respuesta tardía no elige nada ni cierra el formulario abierto después', async () => {
    let finish!: (value: unknown) => void
    mocks.createFood.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const user = setup()
    await nameField()
    await openNewFood(user)
    await fillNewFood(user)
    await user.click(screen.getByRole('button', { name: 'Guardar y usar' }))
    await user.click(screen.getByRole('button', { name: 'Volver a la opción nueva' }))
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    await openNewFood(user)
    await openManualFood('Otro')

    await act(async () => finish({ food: created, savedId: created.id, error: null }))

    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Otro')
    expect(screen.getByRole('button', { name: 'Guardar y usar' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Volver a la opción nueva' }))
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(screen.getByRole('button', { name: 'Alimento 1 Elige un alimento' })).toBeInTheDocument()
    await pickOption(screen.getByRole('button', { name: /^Alimento 1 / }), 'Tortitas')
  })
})

describe('OwnOptionForm: quitar filas', () => {
  it('el botón nombra lo que quita y el foco pasa a la fila vecina', async () => {
    const user = setup()
    await nameField()
    await addFood(user, 1, 'Pan')
    await user.click(screen.getByRole('button', { name: 'Alimento suelto' }))
    expect(screen.getByRole('button', { name: 'Quitar plato o alimento 2' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Quitar Pan (fila 1)' }))

    await waitFor(() => expect(screen.getByRole('button', { name: /^Alimento 1 / })).toHaveFocus())
  })

  it('sin filas, el foco pasa al primer botón de añadir', async () => {
    const user = setup()
    await nameField()
    await user.click(screen.getByRole('button', { name: 'Alimento suelto' }))

    await user.click(screen.getByRole('button', { name: 'Quitar plato o alimento 1' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Elegir plato de la biblioteca' })).toHaveFocus())
  })
})

describe('OwnOptionForm', () => {
  it('entra con el foco en el título y dice qué comida es', async () => {
    setup()

    expect(screen.getByRole('heading', { level: 1, name: 'Nueva opción' })).toHaveFocus()
    expect(screen.getByText(/Desayuno · Lunes 2/)).toBeInTheDocument()
    expect(await nameField()).toBeInTheDocument()
  })

  it('guarda un alimento con cantidad y unidad y un plato sin ellas', async () => {
    const user = setup()
    await user.type(await nameField(), 'Mi tostada')
    await addFood(user, 1, 'Pan')
    await user.type(screen.getByRole('textbox', { name: 'Cantidad' }), '1,5')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Unidad' }), 'rebanada')
    await addDish(user, 2, 'Lentejas')
    expect(screen.getAllByRole('textbox', { name: 'Cantidad' })).toHaveLength(1)

    await user.click(submit())

    expect(onSave).toHaveBeenCalledWith({
      name: 'Mi tostada',
      allDays: true,
      items: [{ foodId: 'f-pan', amount: 1.5, unitId: 'u-reb' }, { dishId: 'd-lentejas' }],
    }, [])
  })

  it('lleva el foco al nombre si falta', async () => {
    const user = setup()
    const name = await nameField()

    await user.click(submit())

    expect(screen.getByRole('alert')).toHaveTextContent('Ponle un nombre')
    await waitFor(() => expect(name).toHaveFocus())
    expect(onSave).not.toHaveBeenCalled()
  })

  it('marca la fila sin elegir y enfoca su selector', async () => {
    const user = setup()
    await user.type(await nameField(), 'Algo')
    await user.click(screen.getByRole('button', { name: 'Alimento suelto' }))

    await user.click(submit())

    expect(screen.getByRole('alert')).toHaveTextContent('Elige un plato o un alimento')
    await waitFor(() => expect(screen.getByRole('button', { name: /^Alimento 1 / })).toHaveFocus())
  })

  it('enfoca la cantidad que no vale', async () => {
    const user = setup()
    await user.type(await nameField(), 'Algo')
    await addFood(user, 1, 'Jamón')
    await user.type(screen.getByRole('textbox', { name: 'Cantidad' }), '0')

    await user.click(submit())

    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Cantidad' })).toHaveFocus())
    expect(onSave).not.toHaveBeenCalled()
  })

  it('pide al menos un elemento al quitarlos todos', async () => {
    const user = setup()
    await user.type(await nameField(), 'Algo')

    await user.click(submit())

    expect(screen.getByRole('alert')).toHaveTextContent('Añade al menos')
  })

  it('en una comida con varios días propone solo ese día en el almuerzo y deja pedir todos', async () => {
    const user = setup('lunch')
    await user.type(await nameField(), 'Algo')
    await addDish(user, 1, 'Pollo con arroz')
    expect(screen.getByRole('button', { name: 'Solo este día' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Todos los días' }))
    expect(screen.getByText(/en los 2 almuerzos de «Dieta dA»/)).toBeInTheDocument()
    await user.click(submit())

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ allDays: true }), [])
  })

  it('no pregunta los días si esa comida es la misma toda la dieta, y va a todos', async () => {
    const user = setup('breakfast')
    await user.type(await nameField(), 'Algo')
    await addFood(user, 1, 'Jamón')
    expect(screen.queryByRole('group', { name: '¿Qué días?' })).not.toBeInTheDocument()

    await user.click(submit())

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ allDays: true }), [])
  })

  it('«Solo este día» dice que se repite ese día de la semana', async () => {
    setup('lunch')
    await nameField()

    expect(screen.getByText(/^Solo se podrá elegir los lunes\. En las dietas que vengan/)).toBeInTheDocument()
  })

  it('en una dieta de varias semanas dice en cuál', async () => {
    setup('lunch', { weeks: 2 })
    await nameField()

    expect(screen.getByText(/^Solo se podrá elegir los lunes de la semana 1 de la dieta\./)).toBeInTheDocument()
  })

  it('mientras guarda no envía otra vez y enseña el error', async () => {
    const user = setup('breakfast', { saving: true, error: 'No se ha podido guardar.' })
    await user.type(await nameField(), 'Algo')
    await addFood(user, 1, 'Jamón')

    await user.click(submit())

    expect(submit()).toHaveTextContent('Añadiendo…')
    expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido guardar.')
    expect(onSave).not.toHaveBeenCalled()
  })

  it('si no carga el catálogo, deja reintentar', async () => {
    mocks.fetchFoods.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    const user = setup()

    await user.click(await screen.findByRole('button', { name: 'Reintentar' }))

    expect(await nameField()).toBeInTheDocument()
  })

  it('avisa de que el desayuno ya lleva el café con leche, para no ponerlo dos veces', async () => {
    setup('breakfast', { drink: true })
    await nameField()

    expect(screen.getByText('Cada desayuno ya lleva Café y Leche entera: no hace falta añadirlo.')).toBeInTheDocument()
  })

  it.each([
    ['en otra comida', 'lunch' as const, true],
    ['sin bebida en la dieta', 'breakfast' as const, false],
  ])('no habla del café %s', async (_, meal, drink) => {
    setup(meal, { drink })
    await nameField()

    expect(screen.queryByText(/ya lleva/)).not.toBeInTheDocument()
  })

  it('vuelve al plan', async () => {
    const user = setup()

    await user.click(screen.getByRole('button', { name: 'Volver al plan' }))

    expect(onCancel).toHaveBeenCalled()
  })

  it('con los tres botones: plato de la biblioteca, plato nuevo y alimento suelto', async () => {
    setup()
    await nameField()

    expect(screen.getByRole('button', { name: 'Elegir plato de la biblioteca' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear plato nuevo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Alimento suelto' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Crear de todos modos/ })).not.toBeInTheDocument()
  })

  it('cada fila dice si es un plato o un alimento suelto', async () => {
    const user = setup()
    await nameField()
    await addDish(user, 1, 'Lentejas')
    await addFood(user, 2, 'Jamón')

    expect(screen.getByText('Plato · se ajusta a cada persona')).toBeInTheDocument()
    expect(screen.getByText('Alimento suelto · sin cantidad, cuenta una ración estimada de ≈ 60 g')).toBeInTheDocument()
  })

  it('avisa de que seguirá en las dietas que vengan', async () => {
    setup('breakfast')
    await nameField()

    expect(screen.getByText(/También saldrá en las dietas que vengan/)).toBeInTheDocument()
  })
})

const existing = (extra: Partial<OwnOption> = {}): OwnOption => ({
  id: 'ow1',
  meal: 'breakfast',
  name: 'Tortilla francesa con pan',
  description: null,
  createdAt: '',
  updatedAt: '',
  items: [
    { id: 'x1', dishId: 'd1', foodId: null, name: 'Tortilla francesa', amount: null, unitId: null, unitName: null, unitGrams: null },
  ],
  ...extra,
})

describe('OwnOptionForm: nombre repetido', () => {
  beforeEach(() => mocks.fetchOwnOptions.mockResolvedValue({ data: [existing()], error: null }))

  it('avisa al salir del campo, sin mayúsculas ni tildes, y ofrece solo usar, editar o cambiar el nombre', async () => {
    const user = setup()
    await user.type(await nameField(), '  TORTILLA  francesa con PAN ')
    await user.tab()

    const warning = await screen.findByRole('status', { name: 'Nombre repetido' })
    expect(warning).toHaveTextContent('Ya tenéis «Tortilla francesa con pan» en los desayunos.')
    expect(warning).toHaveTextContent('Lleva Tortilla francesa.')
    expect(within(warning).getByRole('button', { name: 'Usar la existente' })).toBeInTheDocument()
    expect(within(warning).getByRole('button', { name: 'Editar la existente' })).toBeInTheDocument()
    expect(within(warning).getByRole('button', { name: 'Cambiar el nombre' })).toHaveClass('whitespace-nowrap')
    expect(screen.queryByText(/de todos modos/i)).not.toBeInTheDocument()
  })

  it('no deja guardar mientras se llame igual', async () => {
    const user = setup()
    await user.type(await nameField(), 'Tortilla francesa con pan')
    await addDish(user, 1, 'Lentejas')

    await user.click(submit())

    expect(onSave).not.toHaveBeenCalled()
    expect(await screen.findByRole('status', { name: 'Nombre repetido' })).toHaveTextContent('Ya tenéis')
  })

  it('«Usar la existente» y «Editar la existente» avisan con la que ya hay; «Cambiar el nombre» lleva al campo', async () => {
    const user = setup()
    const name = await nameField()
    await user.type(name, 'Tortilla francesa con pan')
    await user.tab()
    await user.click(await screen.findByRole('button', { name: 'Usar la existente' }))
    await user.click(screen.getByRole('button', { name: 'Editar la existente' }))
    expect(onUseExisting).toHaveBeenCalledWith(expect.objectContaining({ id: 'ow1' }), [])
    expect(onEditExisting).toHaveBeenCalledWith(expect.objectContaining({ id: 'ow1' }))

    await user.click(screen.getByRole('button', { name: 'Cambiar el nombre' }))

    expect(name).toHaveFocus()
  })

  it('el aviso desaparece al cambiar el nombre', async () => {
    const user = setup()
    const name = await nameField()
    await user.type(name, 'Tortilla francesa con pan')
    await user.tab()
    await screen.findByRole('status', { name: 'Nombre repetido' })

    await user.type(name, ' 2')

    expect(screen.queryByRole('status', { name: 'Nombre repetido' })).not.toBeInTheDocument()
  })

  it('si la base dice cuál es el duplicado, lo ofrece aunque no estuviera en la lista', async () => {
    mocks.fetchOwnOptions.mockResolvedValue({ data: [existing()], error: null })
    const user = setup('breakfast', { duplicateId: 'ow1', error: 'Ya tienes una opción propia con ese nombre' })
    await user.type(await nameField(), 'Tortilla francesa con pan')

    expect(await screen.findByRole('status', { name: 'Nombre repetido' })).toHaveTextContent('Ya tenéis «Tortilla francesa con pan»')
    expect(screen.queryByText(/Ya tienes una opción propia/)).not.toBeInTheDocument()
  })

  it('una propia con el nombre de la dieta convive: solo se avisa', async () => {
    mocks.fetchOwnOptions.mockResolvedValue({ data: [], error: null })
    const user = setup()
    await user.type(await nameField(), 'tostada')
    await user.tab()

    expect(await screen.findByText(/La dieta ya trae una «tostada»\. Puedes crear la tuya/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Usar la existente' })).not.toBeInTheDocument()
  })
})

describe('OwnOptionForm: crear plato nuevo', () => {
  const NEW = dish('d-merluza', 'Merluza en salsa verde')
  async function fillDish(user: User, name = 'Merluza en salsa verde') {
    await user.click(screen.getByRole('button', { name: 'Crear plato nuevo' }))
    await user.type(await screen.findByRole('textbox', { name: 'Nombre' }), name)
    await user.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
    await pickOption(screen.getByLabelText('Alimento'), 'Jamón')
    await user.selectOptions(screen.getByLabelText('Papel'), 'Hidrato principal')
  }

  it('abre el formulario de platos y «Cancelar» devuelve la opción como estaba', async () => {
    const user = setup()
    await user.type(await nameField(), 'Mi cena')
    await addFood(user, 1, 'Pan')
    await user.click(screen.getByRole('button', { name: 'Crear plato nuevo' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Nuevo plato' })).toBeInTheDocument()
    expect(screen.getByText('Para la opción «Mi cena»')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Apto para tanda' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(await nameField()).toHaveValue('Mi cena')
    expect(screen.getByRole('button', { name: 'Quitar Pan (fila 1)' })).toBeInTheDocument()
    expect(mocks.saveDish).not.toHaveBeenCalled()
  })

  it('con algo escrito pregunta antes de descartar el plato', async () => {
    const user = setup()
    await nameField()
    await user.click(screen.getByRole('button', { name: 'Crear plato nuevo' }))
    await user.type(await screen.findByRole('textbox', { name: 'Nombre' }), 'Algo')

    await user.click(screen.getByRole('button', { name: 'Volver a la opción' }))

    const ask = await screen.findByRole('group', { name: 'Descartar plato' })
    await user.click(within(ask).getByRole('button', { name: 'Seguir editando' }))
    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Algo')

    await user.click(screen.getByRole('button', { name: 'Volver a la opción' }))
    await user.click(within(await screen.findByRole('group', { name: 'Descartar plato' })).getByRole('button', { name: 'Descartar plato' }))
    expect(await nameField()).toBeInTheDocument()
  })

  it('guarda el plato en el catálogo y vuelve con él elegido, «Nuevo» y el aviso', async () => {
    mocks.saveDish.mockResolvedValue({ data: NEW.id, error: null })
    mocks.fetchDish.mockResolvedValue({ data: NEW, error: null })
    const user = setup()
    await user.type(await nameField(), 'Cena')
    await fillDish(user)

    await user.click(screen.getByRole('button', { name: 'Guardar plato y volver' }))

    expect(await screen.findByRole('button', { name: 'Quitar Merluza en salsa verde (fila 1)' })).toBeInTheDocument()
    expect(mocks.saveDish).toHaveBeenCalledWith('h1', expect.objectContaining({ dish: expect.objectContaining({ name: 'Merluza en salsa verde' }) }))
    const row = document.querySelector('[data-own-item]') as HTMLElement
    expect(within(row).getByText('Nuevo')).toBeInTheDocument()
    await waitFor(() => expect(row).toHaveFocus())
    expect(screen.getByText('«Merluza en salsa verde»: guardado también en tus platos.')).toBeInTheDocument()
    expect(await nameField()).toHaveValue('Cena')

    await user.click(submit())
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ items: [{ dishId: 'd-merluza' }] }), [])
  })

  it('si no se puede guardar el plato, lo dice y no vuelve', async () => {
    mocks.saveDish.mockResolvedValue({ data: null, error: { message: 'Ya hay un plato con ese nombre.' } })
    const user = setup()
    await nameField()
    await fillDish(user)

    await user.click(screen.getByRole('button', { name: 'Guardar plato y volver' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay un plato con ese nombre.')
    expect(screen.getByRole('heading', { level: 1, name: 'Nuevo plato' })).toBeInTheDocument()
  })
})

describe('OwnOptionForm: papel del alimento en comidas ligeras', () => {
  it('«Fijo» por defecto; con proteína no pide cantidad y se manda el papel', async () => {
    const user = setup()
    await user.type(await nameField(), 'Merienda')
    await addFood(user, 1, 'Jamón')
    expect(screen.getByRole('combobox', { name: 'Papel' })).toHaveValue('fixed')
    expect(screen.queryByRole('option', { name: 'Sin papel' })).not.toBeInTheDocument()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Papel' }), 'Proteína')

    expect(screen.queryByRole('textbox', { name: 'Cantidad' })).not.toBeInTheDocument()
    expect(screen.getByText('Alimento suelto · se ajusta a cada persona')).toBeInTheDocument()
    expect(screen.getByText(/según lo que toca en el desayuno/)).toBeInTheDocument()
    await user.click(submit())
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ items: [{ foodId: 'f-jamon', amount: null, unitId: null, mainRole: 'main_protein' }] }),
      [],
    )
  })
})

describe('OwnOptionForm: almuerzo y cena', () => {
  it('no ofrece alimento suelto', async () => {
    setup('lunch')
    await nameField()
    expect(screen.queryByRole('button', { name: 'Alimento suelto' })).not.toBeInTheDocument()
    expect(screen.getByText(/En el almuerzo la opción tiene que llevar proteína e hidrato principales/)).toBeInTheDocument()
  })

  it('un plato sin principales lo dice en su fila, con salida, y no guarda', async () => {
    const user = setup('lunch')
    await user.type(await nameField(), 'Crema')
    await addDish(user, 1, 'Lentejas')

    expect(screen.getByRole('alert')).toHaveTextContent('Le falta la proteína y el hidrato principales.')
    await user.click(submit())

    expect(onSave).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Marcar las principales en el plato' })).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Elegir otro plato' }))
    expect(screen.getByRole('button', { name: /^Plato 1 / })).toBeInTheDocument()
  })

  it('las principales pueden venir de platos distintos', async () => {
    mocks.fetchDishes.mockResolvedValue({
      data: [
        { ...dish('d-a', 'Merluza'), ingredients: [ingredientOf('a', 'main_protein', 'Merluza')] },
        { ...dish('d-b', 'Arroz'), ingredients: [ingredientOf('b', 'main_carb', 'Arroz')] },
      ],
      error: null,
    })
    const user = setup('lunch')
    await user.type(await nameField(), 'Merluza y arroz')
    await addDish(user, 1, 'Merluza')
    expect(screen.getByRole('alert')).toHaveTextContent('Le falta el hidrato principal. Este plato solo tiene marcada la proteína: merluza.')
    await addDish(user, 2, 'Arroz')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.click(submit())

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ items: [{ dishId: 'd-a' }, { dishId: 'd-b' }] }), [])
  })

  it('«Marcar en el plato» abre su editor y al volver conserva lo escrito', async () => {
    const user = setup('lunch')
    await user.type(await nameField(), 'Crema')
    await addDish(user, 1, 'Lentejas')

    await user.click(screen.getByRole('button', { name: 'Marcar las principales en el plato' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Editar plato' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Volver a la opción' }))
    expect(await nameField()).toHaveValue('Crema')
  })
})

describe('OwnOptionForm: para quién queda elegida', () => {
  const people = [
    { userId: 'u1', name: 'Dani', person: 1 as const },
    { userId: 'u2', name: 'Ana', person: 2 as const },
  ]

  it('por defecto quien mira; «Los dos» manda a las dos personas', async () => {
    const planned = monday.meals.find((candidate) => candidate.meal === 'breakfast')!
    renderForm(
      <OwnOptionForm householdId="h1" meal="breakfast" title="Nueva opción" subtitle="" backLabel="Volver al plan"
        submitLabel="Añadir opción" savingLabel="Añadiendo…" plan={{ planned, diet: DIET, people, viewerId: 'u1' }}
        saving={false} error={null} onCancel={onCancel} onSave={onSave} onEditExisting={onEditExisting} />,
    )
    const user = userEvent.setup()
    await user.type(await nameField(), 'Algo')
    await addFood(user, 1, 'Jamón')

    expect(screen.getByRole('button', { name: 'Dani' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/Dani la tendrá elegida el lunes 2 nov\. Ana sigue con «Tostada»/)).toBeInTheDocument()
    await user.click(submit())
    expect(onSave).toHaveBeenLastCalledWith(expect.anything(), ['u1'])

    await user.click(screen.getByRole('button', { name: 'Los dos' }))
    expect(screen.getByText(/Dani y Ana la tendrán elegida/)).toBeInTheDocument()
    await user.click(submit())
    expect(onSave).toHaveBeenLastCalledWith(expect.anything(), ['u1', 'u2'])
  })
})

describe('OwnOptionForm · cena ligera', () => {
  it('solo en la cena, y marcada admite un alimento suelto', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: [food('f-yogur', 'Yogur')], error: null })
    mocks.fetchDishes.mockResolvedValue({ data: [], error: null })
    mocks.fetchOwnOptions.mockResolvedValue({ data: [], error: null })
    renderForm(
      <OwnOptionForm
        householdId="h1"
        meal="dinner"
        title="Nueva opción"
        subtitle="Cena"
        backLabel="Volver"
        submitLabel="Añadir opción"
        savingLabel="Añadiendo…"
        saving={false}
        error={null}
        onCancel={onCancel}
        onSave={onSave}
        onEditExisting={onEditExisting}
      />,
    )
    const user = userEvent.setup()
    await user.type(await nameField(), 'Yogur solo')
    expect(screen.queryByRole('button', { name: 'Alimento suelto' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /Sirve como cena ligera/ }))
    expect(screen.getByText('Si un día te pasas, te la propongo la primera.')).toBeInTheDocument()
    await addFood(user, 1, 'Yogur')
    await user.click(submit())
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ lightDinner: true }), [])
  })

  it('no sale en otras comidas', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: [], error: null })
    mocks.fetchDishes.mockResolvedValue({ data: [], error: null })
    mocks.fetchOwnOptions.mockResolvedValue({ data: [], error: null })
    setup('lunch')
    await nameField()
    expect(screen.queryByRole('checkbox', { name: /cena ligera/ })).not.toBeInTheDocument()
  })
})
