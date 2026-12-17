import { act, render, screen, waitFor, within } from '@testing-library/react'
import { openManualFood } from '@/test/openManualFood'
import { createFromSearch } from '@/test/pickOption'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dish, food } from '@/lib/dietTestKit'
import { resolveWeek, type PlanRecords } from '@/lib/planResolve'
import { diet, option, slot } from '@/lib/planTestKit'
import { OwnOptionForm } from './OwnOptionForm'

const mocks = vi.hoisted(() => ({
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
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
vi.mock('@/lib/dishes', () => ({ fetchDishes: mocks.fetchDishes }))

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

function setup(meal: 'breakfast' | 'lunch' = 'breakfast', extra: { saving?: boolean; error?: string; weeks?: 1 | 2; drink?: boolean } = {}) {
  const planned = monday.meals.find((candidate) => candidate.meal === meal)!
  render(
    <OwnOptionForm
      householdId="h1"
      meal={planned}
      diet={{
        ...DIET,
        rotationWeeks: extra.weeks ?? 1,
        breakfastDrink: extra.drink ? { ...DIET.breakfastDrink, coffeeName: 'Café', milkName: 'Leche entera' } : DIET.breakfastDrink,
      }}
      saving={extra.saving ?? false}
      error={extra.error ?? null}
      onCancel={onCancel}
      onSave={onSave}
    />,
  )
  return userEvent.setup()
}

const nameField = () => screen.findByRole('textbox', { name: 'Nombre' })
const submit = () => screen.getByRole('button', { name: /Añadir opción|Añadiendo/ })

async function choose(user: ReturnType<typeof userEvent.setup>, number: number, label: string) {
  await user.click(screen.getByRole('button', { name: new RegExp(`^Plato o alimento ${number} `) }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: label }))
}

beforeEach(() => {
  vi.clearAllMocks()
  window.scrollTo = vi.fn()
  mocks.fetchFoods.mockResolvedValue({
    data: [food('f-pan', 'Pan', [['u-reb', 'rebanada', 40]]), food('f-jamon', 'Jamón')],
    error: null,
  })
  mocks.fetchDishes.mockResolvedValue({ data: [dish('d-lentejas', 'Lentejas')], error: null })
  mocks.recoverPendingFood.mockResolvedValue(null)
})

async function openNewFood(user: ReturnType<typeof userEvent.setup>) {
  await choose(user, 1, 'Crear alimento nuevo…')
  await screen.findByRole('button', { name: 'Guardar y usar' })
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
    await createFromSearch(screen.getByRole('button', { name: /^Plato o alimento 1 / }), 'tortitas')

    expect(await nameField()).toHaveValue('Tortitas')
  })

  it('se crea sin salir, queda elegido en su fila y no se pierde lo escrito', async () => {
    mocks.createFood.mockResolvedValue({ food: created, savedId: created.id, error: null })
    const user = setup()
    await user.type(await nameField(), 'Merienda nueva')
    await openNewFood(user)
    await fillNewFood(user)

    await user.click(screen.getByRole('button', { name: 'Guardar y usar' }))

    const trigger = await screen.findByRole('button', { name: 'Plato o alimento 1 Tortitas' })
    await waitFor(() => expect(trigger).toHaveFocus())
    expect(await nameField()).toHaveValue('Merienda nueva')
    await user.click(submit())
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ items: [{ foodId: created.id, amount: null, unitId: null }] }),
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

    const trigger = await screen.findByRole('button', { name: /^Plato o alimento 1 / })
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

    await choose(user, 1, 'Tortitas')
    expect(screen.getByRole('button', { name: 'Plato o alimento 1 Tortitas' })).toBeInTheDocument()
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
    await openNewFood(user)
    await user.type(screen.getByRole('textbox', { name: 'Nombre' }), 'Otro')

    await act(async () => finish({ food: created, savedId: created.id, error: null }))

    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Otro')
    expect(screen.getByRole('button', { name: 'Guardar y usar' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Volver a la opción nueva' }))
    expect(screen.getByRole('button', { name: 'Plato o alimento 1 Elige qué lleva' })).toBeInTheDocument()
    await choose(user, 1, 'Tortitas')
  })
})

describe('OwnOptionForm: quitar filas', () => {
  it('el botón nombra lo que quita y el foco pasa a la fila vecina', async () => {
    const user = setup()
    await nameField()
    await choose(user, 1, 'Pan')
    await user.click(screen.getByRole('button', { name: 'Añadir plato o alimento' }))
    expect(screen.getByRole('button', { name: 'Quitar plato o alimento 2' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Quitar Pan (fila 1)' }))

    await waitFor(() => expect(screen.getByRole('button', { name: /^Plato o alimento 1 / })).toHaveFocus())
  })

  it('sin filas, el foco pasa a «Añadir plato o alimento»', async () => {
    const user = setup()
    await nameField()

    await user.click(screen.getByRole('button', { name: 'Quitar plato o alimento 1' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Añadir plato o alimento' })).toHaveFocus())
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
    await choose(user, 1, 'Pan')
    await user.type(screen.getByRole('textbox', { name: 'Cantidad' }), '1,5')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Unidad' }), 'rebanada')
    await user.click(screen.getByRole('button', { name: 'Añadir plato o alimento' }))
    await choose(user, 2, 'Lentejas')
    expect(screen.getAllByRole('textbox', { name: 'Cantidad' })).toHaveLength(1)

    await user.click(submit())

    expect(onSave).toHaveBeenCalledWith({
      name: 'Mi tostada',
      allDays: true,
      items: [{ foodId: 'f-pan', amount: 1.5, unitId: 'u-reb' }, { dishId: 'd-lentejas' }],
    })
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

    await user.click(submit())

    expect(screen.getByRole('alert')).toHaveTextContent('Elige un plato o un alimento')
    await waitFor(() => expect(screen.getByRole('button', { name: /^Plato o alimento 1 / })).toHaveFocus())
  })

  it('enfoca la cantidad que no vale', async () => {
    const user = setup()
    await user.type(await nameField(), 'Algo')
    await choose(user, 1, 'Jamón')
    await user.type(screen.getByRole('textbox', { name: 'Cantidad' }), '0')

    await user.click(submit())

    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Cantidad' })).toHaveFocus())
    expect(onSave).not.toHaveBeenCalled()
  })

  it('pide al menos un elemento al quitarlos todos', async () => {
    const user = setup()
    await user.type(await nameField(), 'Algo')
    await user.click(screen.getByRole('button', { name: 'Quitar plato o alimento 1' }))

    await user.click(submit())

    expect(screen.getByRole('alert')).toHaveTextContent('Añade al menos')
  })

  it('en una comida con varios días propone solo ese día en el almuerzo y deja pedir todos', async () => {
    const user = setup('lunch')
    await user.type(await nameField(), 'Algo')
    await choose(user, 1, 'Jamón')
    expect(screen.getByRole('button', { name: 'Solo este día' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Todos los días' }))
    expect(screen.getByText(/en los 2 almuerzos de «Dieta dA»/)).toBeInTheDocument()
    await user.click(submit())

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ allDays: true }))
  })

  it('no pregunta los días si esa comida es la misma toda la dieta, y va a todos', async () => {
    const user = setup('breakfast')
    await user.type(await nameField(), 'Algo')
    await choose(user, 1, 'Jamón')
    expect(screen.queryByRole('group', { name: '¿Qué días?' })).not.toBeInTheDocument()

    await user.click(submit())

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ allDays: true }))
  })

  it('«Solo este día» dice que se repite ese día de la semana', async () => {
    setup('lunch')
    await nameField()

    expect(screen.getByText('Solo se podrá elegir los lunes.')).toBeInTheDocument()
  })

  it('en una dieta de varias semanas dice en cuál', async () => {
    setup('lunch', { weeks: 2 })
    await nameField()

    expect(screen.getByText('Solo se podrá elegir los lunes de la semana 1 de la dieta.')).toBeInTheDocument()
  })

  it('mientras guarda no envía otra vez y enseña el error', async () => {
    const user = setup('breakfast', { saving: true, error: 'No se ha podido guardar.' })
    await user.type(await nameField(), 'Algo')
    await choose(user, 1, 'Jamón')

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
})
