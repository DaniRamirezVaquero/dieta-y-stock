import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DISHES, FOODS } from '@/test/dayFixtures'
import { openManualFood } from '@/test/openManualFood'
import { createFromSearch, pickOption } from '@/test/pickOption'
import { AddStockPage } from './AddStockPage'

// El segmento «Plato preparado» también empieza por «Plato»: el disparador lleva además su valor.
const FOOD_TRIGGER = /^Alimento (?!preparado)/
const DISH_TRIGGER = /^Plato (?!preparado)/

const mocks = vi.hoisted(() => ({
  fetchFoodPresence: vi.fn(),
  setFoodPresence: vi.fn(),
  setStockOpenedOn: vi.fn(),
  useAuth: vi.fn(),
  fetchStock: vi.fn(),
  fetchFoods: vi.fn(),
  fetchDishes: vi.fn(),
  addStock: vi.fn(),
  createFood: vi.fn(),
  fetchMealNeeds: vi.fn(),
  proposePacks: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/stock', () => ({ fetchStock: mocks.fetchStock, addStock: mocks.addStock, setStockOpenedOn: mocks.setStockOpenedOn }))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFoods: mocks.fetchFoods,
  createFood: mocks.createFood,
}))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: vi.fn().mockResolvedValue({ data: [], error: null }), fetchProductEan: vi.fn() }))
vi.mock('@/lib/openFoodFacts', () => ({ fetchOffMacros: vi.fn() }))
vi.mock('@/lib/foodPresence', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foodPresence')>()),
  fetchFoodPresence: mocks.fetchFoodPresence,
  setFoodPresence: mocks.setFoodPresence,
}))
vi.mock('@/lib/dishes', () => ({ fetchDishes: mocks.fetchDishes }))
vi.mock('@/lib/mealNeedsSync', () => ({ fetchMealNeeds: mocks.fetchMealNeeds, withOptionNames: (_householdId: string, needs: unknown) => needs }))
vi.mock('@/lib/packProposal', () => ({ proposePacks: mocks.proposePacks }))

const ok = <T,>(data: T) => ({ data, error: null })

function setup(entry = '/stock/nuevo') {
  const router = createMemoryRouter(
    [
      { path: '/stock', element: <p>Pantalla stock</p> },
      { path: '/stock/nuevo', element: <AddStockPage /> },
    ],
    { initialEntries: [entry] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed') === 'true'

describe('AddStockPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchFoodPresence.mockResolvedValue({ data: new Map(), error: null })
    mocks.setFoodPresence.mockResolvedValue({ data: null, error: null })
    mocks.fetchStock.mockResolvedValue(ok([]))
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.fetchDishes.mockResolvedValue(ok([...DISHES.values()]))
    mocks.addStock.mockResolvedValue(ok('new'))
    mocks.fetchMealNeeds.mockResolvedValue(ok([]))
    mocks.proposePacks.mockReturnValue({ packs: [], leftover: 0 })
  })

  it('añade un alimento en gramos y vuelve al sitio elegido', async () => {
    const router = setup()
    await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), FOODS.pollo.name)
    await userEvent.type(screen.getByLabelText('Cantidad'), '500')

    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(mocks.addStock).toHaveBeenCalledWith('h1', {
      kind: 'entry',
      foodId: FOODS.pollo.id,
      quantity: 500,
      location: 'pantry',
      opened: false,
    })
    expect(await screen.findByText('Pantalla stock')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?sitio=pantry')
  })

  it('lo que ya estaba abierto de antes apunta desde cuándo', async () => {
    mocks.setStockOpenedOn.mockResolvedValue(ok(null))
    setup()
    await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), FOODS.huevo.name)
    await userEvent.type(screen.getByLabelText('Cantidad'), '2')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Ya está abierto' }))
    fireEvent.change(screen.getByLabelText('Abierto desde'), { target: { value: '2026-01-05' } })
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(mocks.setStockOpenedOn).toHaveBeenCalledWith('h1', 'new', '2026-01-05')
  })

  it('elegir un alimento propone su unidad y su sitio, y convierte la cantidad a gramos', async () => {
    setup()
    await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), FOODS.huevo.name)

    expect(screen.getByLabelText('Unidad')).toHaveValue('ud')
    await userEvent.type(screen.getByLabelText('Cantidad'), '1,5')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Ya está abierto' }))
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(mocks.addStock).toHaveBeenCalledWith('h1', {
      kind: 'entry',
      foodId: FOODS.huevo.id,
      quantity: 90,
      location: 'pantry',
      opened: true,
    })
  })

  it('no ofrece «g congelados» ni apunta gramos útiles: al guardar no hay rendimiento (fase 54)', async () => {
    mocks.fetchFoods.mockResolvedValue(ok([{ ...FOODS.gambas, thawYield: 0.72 }]))
    setup()
    await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), FOODS.gambas.name)

    expect(screen.queryByRole('option', { name: 'g congelados' })).toBeNull()
    await userEvent.type(screen.getByLabelText('Cantidad'), '500')
    expect(screen.queryByText(/útiles al descongelar/)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(mocks.addStock).toHaveBeenCalledWith('h1', expect.objectContaining({ foodId: FOODS.gambas.id, quantity: 500 }))
  })

  describe('paquetes de la carnicería (fase 54)', () => {
    const POLLO = { ...FOODS.pollo, store: 'butcher' as const, location: 'freezer' as const }
    const PROPOSAL = {
      packs: [
        { mealDate: '2026-12-22', meal: 'lunch' as const, cut: 'en filetes', grams: 350, dishName: 'Lentejas con pollo' },
        { mealDate: '2026-12-23', meal: 'dinner' as const, cut: null, grams: 400, dishName: 'Fajitas de pollo' },
      ],
      leftover: 250,
    }
    const pesoDe = (no: number) => screen.getByLabelText(`Peso del paquete ${no}, gramos`)

    async function chooseButcherFood(quantity = '1000') {
      mocks.fetchFoods.mockResolvedValue(ok([POLLO]))
      mocks.proposePacks.mockReturnValue(PROPOSAL)
      setup()
      await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), POLLO.name)
      await userEvent.type(screen.getByLabelText('Cantidad'), quantity)
    }

    it('propone un paquete por comida con los gramos comprados y sin textos de rendimiento', async () => {
      await chooseButcherFood()

      expect(mocks.proposePacks).toHaveBeenLastCalledWith(expect.objectContaining({ foodId: POLLO.id, quantity: 1000 }))
      expect(screen.getByRole('button', { name: /Paquetes/ })).toHaveTextContent('3 paquetes (nº 1–3) · confirma los pesos')
      await userEvent.click(screen.getByRole('button', { name: /Paquetes/ }))
      expect(screen.getByText('Lentejas con pollo')).toBeInTheDocument()
      expect(screen.getByText('Almuerzo · mar 22 · en filetes')).toBeInTheDocument()
      expect(screen.getByText('Fajitas de pollo')).toBeInTheDocument()
      expect(screen.getByText('Cena · mié 23')).toBeInTheDocument()
      // 250 g son demasiado para repartirlos: paquete «Restos» hecho, sin «Quitar».
      expect(screen.getByText('Restos')).toBeInTheDocument()
      expect(pesoDe(3)).toHaveValue('250')
      expect(screen.getByText('Sobraban 250 g: demasiado para repartirlos.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Quitar' })).toBeNull()
      expect(screen.queryByText('Todo repartido')).toBeNull()
    })

    it('numera con los huecos libres del congelador', async () => {
      mocks.fetchStock.mockResolvedValue(
        ok([{ id: 's1', foodId: 'x', dishId: null, location: 'freezer', openedOn: null, listWeek: null, createdAt: '', quantity: 300, pack: { no: 1, mealDate: null, meal: null, cut: null } }]),
      )
      await chooseButcherFood()

      expect(screen.getByRole('button', { name: /Paquetes/ })).toHaveTextContent('(nº 2–4)')
    })

    it('guarda con los paquetes tal cual (sin confirmar) y con el peso que se haya cambiado', async () => {
      await chooseButcherFood()
      await userEvent.click(screen.getByRole('button', { name: /Paquetes/ }))
      await userEvent.clear(pesoDe(2))
      await userEvent.type(pesoDe(2), '388')

      expect(screen.getByText('era 400 g')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Paquetes/ })).toHaveTextContent('1 pesado distinto')
      await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))

      expect(mocks.addStock).toHaveBeenCalledWith(
        'h1',
        expect.objectContaining({
          kind: 'entry',
          quantity: 1000,
          location: 'freezer',
          packs: [
            { grams: 350, mealDate: '2026-12-22', meal: 'lunch', cut: 'en filetes' },
            { grams: 388, mealDate: '2026-12-23', meal: 'dinner', cut: null },
            { grams: 262, mealDate: null, meal: null, cut: 'Restos' },
          ],
        }),
      )
    })

    it('la flecha del campo vuelve al peso propuesto', async () => {
      await chooseButcherFood()
      await userEvent.click(screen.getByRole('button', { name: /Paquetes/ }))
      await userEvent.clear(pesoDe(1))
      await userEvent.type(pesoDe(1), '300')

      await userEvent.click(screen.getByRole('button', { name: 'Volver al peso propuesto, 350 g' }))

      expect(pesoDe(1)).toHaveValue('350')
      expect(screen.queryByText(/^era /)).toBeNull()
    })

    async function openWith(quantity: string) {
      await chooseButcherFood(quantity)
      // Si sobra poco se despliega sola, para que la pregunta se vea.
      const fold = screen.getByRole('button', { name: /Paquetes/ })
      if (fold.getAttribute('aria-expanded') === 'false') await userEvent.click(fold)
    }
    const savedPacks = async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))
      return mocks.addStock.mock.calls.at(-1)?.[1].packs
    }

    it('con poco de sobra la fila se despliega sola', async () => {
      await chooseButcherFood('810')
      expect(screen.getByRole('button', { name: /Paquetes/ })).toHaveAttribute('aria-expanded', 'true')
    })

    it('con poco de sobra pregunta, reparte en proporción y se puede deshacer', async () => {
      await openWith('810')
      expect(screen.getByRole('group', { name: '¿Qué haces con ellos?' })).toHaveTextContent('Sobran 60 g.')

      await userEvent.click(screen.getByRole('button', { name: 'Repartirlos' }))
      expect(screen.getByText('60 g repartidos.')).toHaveAttribute('role', 'status')
      expect(screen.getByText('60 g repartidos.')).toBeInTheDocument()
      expect(pesoDe(1)).toHaveValue('378')
      expect(pesoDe(2)).toHaveValue('432')
      expect(screen.queryByText('Todo repartido')).toBeNull()

      await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
      expect(pesoDe(1)).toHaveValue('350')
      expect(screen.getByRole('group', { name: '¿Qué haces con ellos?' })).toBeInTheDocument()
    })

    it('«Paquete de restos» lo crea, se puede quitar y la confirmación se va al cambiar algo', async () => {
      await openWith('810')
      await userEvent.click(screen.getByRole('button', { name: 'Paquete de restos' }))
      expect(screen.getByText('60 g en su paquete.')).toBeInTheDocument()
      expect(pesoDe(3)).toHaveValue('60')

      await userEvent.click(screen.getByRole('button', { name: 'Quitar' }))
      expect(screen.queryByText('60 g en su paquete.')).toBeNull()
      expect(screen.getByRole('group', { name: '¿Qué haces con ellos?' })).toBeInTheDocument()
      expect(await savedPacks()).toContainEqual({ grams: 60, mealDate: null, meal: null, cut: 'Restos' })
    })

    it('con 1 g de sobra lo dice en singular', async () => {
      await openWith('751')
      expect(screen.getByRole('group', { name: '¿Qué haces con él?' })).toHaveTextContent('Sobra 1 g.')
      await userEvent.click(screen.getByRole('button', { name: 'Repartirlo' }))
      expect(screen.getByText('1 g repartido.')).toBeInTheDocument()
    })

    it('escribir a medias el peso de otro paquete no deja fijado el «Restos» calculado', async () => {
      await openWith('1000')
      await userEvent.clear(pesoDe(1))
      await userEvent.type(pesoDe(1), '350')
      expect(pesoDe(3)).toHaveValue('250')
      expect(await savedPacks()).toHaveLength(3)
    })

    it('el peso del «Restos» calculado se puede cambiar y se conserva', async () => {
      await openWith('1000')
      await userEvent.clear(pesoDe(3))
      await userEvent.type(pesoDe(3), '30')
      expect(pesoDe(3)).toHaveValue('30')
      expect(screen.getByRole('group', { name: '¿Qué haces con ellos?' })).toHaveTextContent('Sobran 220 g.')
    })

    it('avisa en rojo si los paquetes pesan más de lo comprado y no guarda', async () => {
      await chooseButcherFood()
      await userEvent.click(screen.getByRole('button', { name: /Paquetes/ }))
      await userEvent.clear(pesoDe(1))
      await userEvent.type(pesoDe(1), '700')

      expect(screen.getByText('Pesan 100 g más de lo comprado')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))

      expect(mocks.addStock).not.toHaveBeenCalled()
      expect(screen.getByText('Revisa los pesos de los paquetes.')).toBeInTheDocument()
    })

    it('no saca paquetes si no va al congelador, si está abierto o si no es de la carnicería', async () => {
      await chooseButcherFood()
      await userEvent.click(screen.getByRole('checkbox', { name: 'Ya está abierto' }))
      expect(screen.queryByRole('button', { name: /Paquetes/ })).toBeNull()
      await userEvent.click(screen.getByRole('checkbox', { name: 'Ya está abierto' }))
      expect(screen.getByRole('button', { name: /Paquetes/ })).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Nevera' }))
      expect(screen.queryByRole('button', { name: /Paquetes/ })).toBeNull()
    })

    it('un alimento de Mercadona al congelador se guarda sin paquetes', async () => {
      mocks.fetchFoods.mockResolvedValue(ok([{ ...FOODS.gambas, location: 'freezer' }]))
      setup()
      await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), FOODS.gambas.name)
      await userEvent.type(screen.getByLabelText('Cantidad'), '400')

      expect(screen.queryByRole('button', { name: /Paquetes/ })).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))
      expect(mocks.addStock).toHaveBeenCalledWith('h1', { kind: 'entry', foodId: FOODS.gambas.id, quantity: 400, location: 'freezer', opened: false })
    })
  })

  it('el sitio que se toca a mano no lo pisa el del alimento', async () => {
    setup()
    await screen.findByLabelText('Alimento')
    await userEvent.click(screen.getByRole('button', { name: 'Congelador' }))
    await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), FOODS.pollo.name)

    expect(pressed('Congelador')).toBe(true)
  })

  it('los básicos de despensa no se ofrecen', async () => {
    mocks.fetchFoods.mockResolvedValue(ok([FOODS.pollo, { ...FOODS.aove, isStaple: true }]))
    setup()
    await userEvent.click(await screen.findByRole('button', { name: FOOD_TRIGGER }))

    expect(screen.queryByRole('button', { name: 'AOVE' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pechuga de pollo' })).toBeInTheDocument()
  })

  it('llega con el alimento elegido (?alimento=), el paquete como unidad y «3 paquetes = 1080 g»', async () => {
    const gambas = { ...FOODS.pollo, id: 'gambas', name: 'Gambas', location: 'freezer' as const, purchaseUnitId: 'u1', units: [{ id: 'u1', name: 'Paquete', grams: 360 }] }
    mocks.fetchFoods.mockResolvedValue(ok([...Object.values(FOODS), gambas]))
    setup('/stock/nuevo?alimento=gambas')

    await waitFor(() => expect(screen.getByLabelText('Unidad')).toHaveValue('Paquete'))
    expect(pressed('Congelador')).toBe(true)
    // Con el paquete como unidad, la cantidad ya trae un «1».
    expect(screen.getByLabelText('Cantidad')).toHaveValue('1')
    await userEvent.clear(screen.getByLabelText('Cantidad'))
    await userEvent.type(screen.getByLabelText('Cantidad'), '3')
    expect(screen.getByText('3 paquetes = 1080 g')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(mocks.addStock).toHaveBeenCalledWith('h1', {
      kind: 'entry',
      foodId: 'gambas',
      quantity: 1080,
      location: 'freezer',
      opened: false,
    })
  })

  it('el envase del producto de Mercadona se ofrece como unidad «paquete»', async () => {
    const product = { id: 'p', name: 'Leche', packaging: 'Brik', thumbnailUrl: null, sizeFormat: 'l' as const, unitSize: 1, totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: false, isPack: false, ean: null, categoryId: null }
    const leche = { ...FOODS.pollo, id: 'leche', name: 'Leche', stockMode: 'by_pack' as const, mercadonaProduct: product }
    mocks.fetchFoods.mockResolvedValue(ok([leche]))
    setup('/stock/nuevo?alimento=leche')

    await waitFor(() => expect(screen.getByLabelText('Unidad')).toHaveValue('__pack__'))
    await userEvent.clear(screen.getByLabelText('Cantidad'))
    await userEvent.type(screen.getByLabelText('Cantidad'), '7')
    expect(screen.getByText('7 briks = 7000 g')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(mocks.addStock).toHaveBeenCalledWith('h1', expect.objectContaining({ foodId: 'leche', quantity: 7000 }))
  })

  it('el «1» del paquete se guarda tal cual y se quita al pasar a gramos', async () => {
    const gambas = { ...FOODS.pollo, id: 'gambas', name: 'Gambas', location: 'freezer' as const, purchaseUnitId: 'u1', units: [{ id: 'u1', name: 'Paquete', grams: 360 }] }
    mocks.fetchFoods.mockResolvedValue(ok([...Object.values(FOODS), gambas]))
    setup('/stock/nuevo?alimento=gambas')
    await waitFor(() => expect(screen.getByLabelText('Cantidad')).toHaveValue('1'))

    await userEvent.selectOptions(screen.getByLabelText('Unidad'), 'g')
    expect(screen.getByLabelText('Cantidad')).toHaveValue('')

    await userEvent.selectOptions(screen.getByLabelText('Unidad'), 'Paquete')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))
    expect(mocks.addStock).toHaveBeenCalledWith('h1', expect.objectContaining({ foodId: 'gambas', quantity: 360 }))
  })

  it('un ?alimento= que no existe o es básico no elige nada', async () => {
    setup('/stock/nuevo?alimento=no-existe')

    expect(await screen.findByRole('button', { name: FOOD_TRIGGER })).toHaveTextContent('Elige un alimento')
  })

  it('añade un plato preparado en raciones, por defecto en la nevera', async () => {
    const router = setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Plato preparado' }))
    expect(pressed('Nevera')).toBe(true)
    await pickOption(screen.getByRole('button', { name: DISH_TRIGGER }), DISHES.get('d-lentejas')!.name)
    await userEvent.type(screen.getByLabelText('Raciones'), '3')
    await userEvent.click(screen.getByRole('button', { name: 'Congelador' }))

    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(mocks.addStock).toHaveBeenCalledWith('h1', { kind: 'cooked', dishId: 'd-lentejas', quantity: 3, location: 'freezer' })
    expect(await screen.findByText('Pantalla stock')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?sitio=freezer')
  })

  it('valida y lleva el foco al campo con error sin llamar a la base de datos', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Añadir' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Elige un alimento.')
    expect(screen.getByRole('button', { name: FOOD_TRIGGER })).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(screen.getByRole('button', { name: FOOD_TRIGGER })).toHaveFocus())

    await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), FOODS.pollo.name)
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Pon una cantidad mayor que 0.')

    await userEvent.type(screen.getByLabelText('Cantidad'), '999999')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Esa cantidad es demasiado grande.')
    expect(mocks.addStock).not.toHaveBeenCalled()
  })

  it('el error sale justo debajo del campo que falla, enlazado con él', async () => {
    setup()
    await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), FOODS.pollo.name)
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))

    const alert = await screen.findByRole('alert')
    const quantity = screen.getByLabelText('Cantidad')
    expect(quantity).toHaveAttribute('aria-invalid', 'true')
    expect(quantity.getAttribute('aria-describedby')).toContain(alert.id)
    expect(screen.getByRole('checkbox', { name: 'Ya está abierto' }).closest('form')?.lastElementChild).toContainElement(
      screen.getByRole('button', { name: 'Añadir' }),
    )
    // El error de un campo no se repite junto a «Añadir».
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('una cantidad que en gramos redondea a 0 no vale', async () => {
    setup()
    await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), FOODS.pollo.name)
    await userEvent.type(screen.getByLabelText('Cantidad'), '0,001')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Pon una cantidad mayor que 0.')
    expect(mocks.addStock).not.toHaveBeenCalled()
  })

  it('da ejemplos de cantidad y de raciones', async () => {
    setup()
    expect(await screen.findByPlaceholderText('Ej. 400')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Plato preparado' }))
    expect(screen.getByPlaceholderText('Ej. 3')).toBeInTheDocument()
  })

  it('sin casa no pinta el formulario', () => {
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: null })
    setup()
    expect(screen.queryByRole('button', { name: 'Añadir' })).not.toBeInTheDocument()
  })

  it('valida las raciones y el plato', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Plato preparado' }))
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Elige un plato.')

    await pickOption(screen.getByRole('button', { name: DISH_TRIGGER }), DISHES.get('d-lentejas')!.name)
    await userEvent.type(screen.getByLabelText('Raciones'), '2,5')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Las raciones van de 1 a 100.')
    expect(mocks.addStock).not.toHaveBeenCalled()
  })

  it('muestra el error de la base de datos y conserva lo escrito', async () => {
    mocks.addStock.mockResolvedValue({ data: null, error: { message: 'Esa cantidad no vale. Revisa los datos e inténtalo de nuevo.' } })
    setup()
    await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), FOODS.pollo.name)
    await userEvent.type(screen.getByLabelText('Cantidad'), '500')

    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Esa cantidad no vale')
    expect(screen.getByLabelText('Cantidad')).toHaveValue('500')
    expect(screen.queryByText('Pantalla stock')).not.toBeInTheDocument()
  })

  it('si falla la carga del catálogo ofrece reintentar', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup()

    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar')
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
  })

  it('«Crear alimento nuevo…» parte de lo buscado, con la primera en mayúscula', async () => {
    setup()
    await createFromSearch(await screen.findByLabelText('Alimento'), 'pavo')

    expect(await screen.findByLabelText('Nombre')).toHaveValue('Pavo')
  })

  async function createInSubview(name: string) {
    await pickOption(await screen.findByLabelText('Alimento'), 'Crear alimento nuevo…')
    await openManualFood(name)
    await userEvent.type(screen.getByLabelText(/^kcal/i), '100')
    await userEvent.type(screen.getByLabelText(/^proteína/i), '5')
    await userEvent.type(screen.getByLabelText(/^hidratos/i), '10')
    await userEvent.type(screen.getByLabelText(/^grasa/i), '2')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))
  }

  it('crea un alimento sin salir, vuelve con él elegido y la cantidad escrita intacta', async () => {
    const created = { ...FOODS.pollo, id: 'nuevo', name: 'Alimento recién creado', isStaple: false }
    mocks.createFood.mockResolvedValue({ food: created, savedId: 'nuevo', error: null })
    mocks.fetchFoods
      .mockResolvedValueOnce(ok(Object.values(FOODS)))
      .mockResolvedValue(ok([...Object.values(FOODS), created]))
    setup()
    await userEvent.type(await screen.findByLabelText('Cantidad'), '250')
    await createInSubview('Alimento recién creado')

    expect(await screen.findByRole('heading', { name: 'Añadir al stock' })).toBeInTheDocument()
    expect(screen.getByLabelText('Alimento')).toHaveTextContent('Alimento recién creado')
    expect(screen.getByLabelText('Cantidad')).toHaveValue('250')
  })

  it('un alimento creado que es básico de despensa vuelve con el aviso', async () => {
    const staple = { ...FOODS.pollo, id: 'basico', name: 'Sal de prueba', isStaple: true }
    mocks.createFood.mockResolvedValue({ food: staple, savedId: 'basico', error: null })
    mocks.fetchFoods
      .mockResolvedValueOnce(ok(Object.values(FOODS)))
      .mockResolvedValue(ok([...Object.values(FOODS), staple]))
    setup()
    await createInSubview('Sal de prueba')

    expect(await screen.findByText('Los básicos de despensa no van al stock.')).toBeInTheDocument()
    expect(screen.getByLabelText('Alimento')).toHaveTextContent('Elige un alimento')
  })

  it('un error al guardar se queda en la sub-vista', async () => {
    mocks.createFood.mockResolvedValue({ food: null, savedId: null, error: { message: 'Ya tienes un alimento con ese nombre.' } })
    setup()
    await createInSubview('Pollo')
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya tienes un alimento con ese nombre.')
    await userEvent.click(screen.getByRole('button', { name: 'Volver a añadir al stock' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: 'Añadir al stock' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Alimento')).toHaveFocus())
  })

  it('un alimento guardado sin poder leerlo no se reutiliza al crear otro distinto tras cancelar', async () => {
    mocks.createFood.mockResolvedValueOnce({ food: null, savedId: 'viejo', error: { message: 'Se ha guardado, pero no hemos podido leerlo.' } })
    const created = { ...FOODS.pollo, id: 'nuevo', name: 'Otro', isStaple: false }
    mocks.createFood.mockResolvedValueOnce({ food: created, savedId: 'nuevo', error: null })
    mocks.fetchFoods.mockResolvedValue(ok([...Object.values(FOODS), created]))
    setup()
    await createInSubview('Primero')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Volver a añadir al stock' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))
    await createInSubview('Otro')

    await waitFor(() => expect(mocks.createFood).toHaveBeenCalledTimes(2))
    expect(mocks.createFood.mock.calls[1][2]).toBeNull()
  })

  it('la sub-vista dice que es para añadir al stock y al volver se anuncia el alimento y el foco va al desplegable', async () => {
    const created = { ...FOODS.pollo, id: 'nuevo', name: 'Alimento recién creado', isStaple: false }
    mocks.createFood.mockResolvedValue({ food: created, savedId: 'nuevo', error: null })
    mocks.fetchFoods
      .mockResolvedValueOnce(ok(Object.values(FOODS)))
      .mockResolvedValue(ok([...Object.values(FOODS), created]))
    setup()
    await pickOption(await screen.findByLabelText('Alimento'), 'Crear alimento nuevo…')
    expect(await screen.findByText('Para añadir al stock')).toBeInTheDocument()
    await openManualFood('Alimento recién creado')
    await userEvent.type(screen.getByLabelText(/^kcal/i), '100')
    await userEvent.type(screen.getByLabelText(/^proteína/i), '5')
    await userEvent.type(screen.getByLabelText(/^hidratos/i), '10')
    await userEvent.type(screen.getByLabelText(/^grasa/i), '2')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Alimento «Alimento recién creado» creado y elegido.')
    await waitFor(() => expect(screen.getByLabelText('Alimento')).toHaveFocus())
  })
})

describe('AddStockPage: un alimento «hay / no hay»', () => {
  const fruit = { ...FOODS.zanahoria, id: 'f-fruta', name: 'Fruta', stockMode: 'presence' as const, location: 'pantry' as const }

  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchStock.mockResolvedValue(ok([]))
    mocks.fetchFoods.mockResolvedValue(ok([fruit]))
    mocks.fetchDishes.mockResolvedValue(ok([]))
    mocks.fetchFoodPresence.mockResolvedValue(ok(new Map()))
    mocks.setFoodPresence.mockResolvedValue(ok(null))
    mocks.fetchMealNeeds.mockResolvedValue(ok([]))
    mocks.proposePacks.mockReturnValue({ packs: [], leftover: 0 })
  })

  it('no pide cantidad ni sitio: solo apunta que hay y vuelve', async () => {
    const router = setup()
    await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), 'Fruta')
    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Ya está abierto' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nevera' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Hay en casa' }))

    expect(mocks.setFoodPresence).toHaveBeenCalledWith('h1', 'f-fruta', true)
    expect(mocks.addStock).not.toHaveBeenCalled()
    expect(await screen.findByText('Pantalla stock')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?sitio=pantry')
  })

  it('un fallo se muestra y no sale de la pantalla', async () => {
    mocks.setFoodPresence.mockResolvedValue({ data: null, error: { message: 'No se ha podido marcar.' } })
    setup()
    await pickOption(await screen.findByRole('button', { name: FOOD_TRIGGER }), 'Fruta')

    await userEvent.click(screen.getByRole('button', { name: 'Hay en casa' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido marcar.')
  })
})
