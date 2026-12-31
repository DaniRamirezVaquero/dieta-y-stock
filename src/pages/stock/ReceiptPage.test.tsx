import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RECEIPT_ALREADY_IMPORTED } from '@/lib/catalogErrors'
import type { MercadonaProduct } from '@/lib/mercadonaFormat'
import type { ParsedReceipt } from '@/lib/receipt/parseReceipt'
import { FOODS } from '@/test/dayFixtures'
import { openManualFood } from '@/test/openManualFood'
import { pickOption } from '@/test/pickOption'
import { ReceiptPage } from './ReceiptPage'

const mocks = vi.hoisted(() => ({
  fetchMarkedPurchases: vi.fn(),
  useAuth: vi.fn(),
  fetchFoods: vi.fn(),
  fetchReceiptAliases: vi.fn(),
  importReceipt: vi.fn(),
  readReceiptFile: vi.fn(),
  takeSharedTicket: vi.fn(),
  suggestMercadonaProducts: vi.fn(),
  searchMercadonaProducts: vi.fn(),
  createFood: vi.fn(),
  setFoodPresence: vi.fn(),
}))

vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFoods: mocks.fetchFoods,
  createFood: mocks.createFood,
}))
vi.mock('@/lib/openFoodFacts', () => ({ fetchOffMacros: vi.fn() }))
vi.mock('@/lib/mercadona', () => ({
  suggestMercadonaProducts: mocks.suggestMercadonaProducts,
  searchMercadonaProducts: mocks.searchMercadonaProducts,
  fetchProductEan: vi.fn(),
}))
vi.mock('@/lib/receipt/receipts', () => ({ fetchReceiptAliases: mocks.fetchReceiptAliases, importReceipt: mocks.importReceipt }))
vi.mock('@/lib/receipt/markedPurchases', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/receipt/markedPurchases')>()),
  fetchMarkedPurchases: mocks.fetchMarkedPurchases,
}))
vi.mock('@/lib/foodPresence', () => ({ setFoodPresence: mocks.setFoodPresence }))
vi.mock('@/lib/receipt/receiptFile', () => ({ readReceiptFile: mocks.readReceiptFile }))
vi.mock('@/lib/receipt/sharedTicket', () => ({ takeSharedTicket: mocks.takeSharedTicket }))

const ok = <T,>(data: T) => ({ data, error: null })

const RECEIPT: ParsedReceipt = {
  code: 'C-1',
  // Sábado: la lista por defecto es la semana siguiente (26 oct).
  purchasedOn: '2026-10-24',
  totalCents: 1000,
  totalMatches: true,
  unreadable: [],
  lines: [
    { description: 'PECHUGA 2 UND', count: 1, weightKg: null, amountCents: 515 },
    { description: 'ARROZ REDONDO', count: 2, weightKg: null, amountCents: 300 },
    { description: 'DEO ROLL.ON', count: 1, weightKg: null, amountCents: 185 },
  ],
}

const ALIASES = [{ alias: 'arroz redondo', foodId: FOODS.arroz.id, unitGrams: 1000, ignored: false }]

function setup(url = '/stock/ticket') {
  const router = createMemoryRouter(
    [
      { path: '/stock', element: <p>Pantalla stock</p> },
      { path: '/stock/ticket', element: <ReceiptPage /> },
      { path: '/compra', element: <p>Pantalla compra</p> },
    ],
    { initialEntries: [url] },
  )
  render(<RouterProvider router={router} />)
  return router
}

const pdf = () => new File(['%PDF'], 'ticket.pdf', { type: 'application/pdf' })

async function upload() {
  await userEvent.upload(await screen.findByLabelText('PDF del ticket'), pdf())
  return screen.findByRole('heading', { name: 'Revisa el ticket' })
}

describe('ReceiptPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchMarkedPurchases.mockResolvedValue({ data: [], error: null })
    mocks.useAuth.mockReturnValue({ status: 'signedIn', membership: { householdId: 'h1' } })
    mocks.fetchFoods.mockResolvedValue(ok(Object.values(FOODS)))
    mocks.fetchReceiptAliases.mockResolvedValue(ok(ALIASES))
    mocks.readReceiptFile.mockResolvedValue(ok(RECEIPT))
    mocks.importReceipt.mockResolvedValue(ok('r1'))
    mocks.takeSharedTicket.mockResolvedValue(null)
    mocks.suggestMercadonaProducts.mockResolvedValue(ok(new Map()))
    mocks.searchMercadonaProducts.mockResolvedValue(ok([]))
  })

  it('al subir el PDF separa lo que falta por decidir y lo ya conocido, y propone el alimento', async () => {
    setup()
    await upload()

    expect(screen.getByRole('heading', { name: 'Por decidir (2)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Ya conocidas (1)' })).toBeInTheDocument()
    expect(screen.getByText(/Sábado 24 oct · 3 líneas/)).toBeInTheDocument()
    expect(screen.getByText('Sugerido')).toBeInTheDocument()
    expect(screen.queryByText(/Puede que falte/)).not.toBeInTheDocument()
  })

  it('lo ya marcado en la lista lo sustituye el ticket, salvo que se diga que son dos', async () => {
    mocks.fetchMarkedPurchases.mockResolvedValue(ok([{ itemId: 's1', foodId: FOODS.arroz.id, grams: 2000 }]))
    mocks.readReceiptFile.mockResolvedValue(ok({ ...RECEIPT, lines: RECEIPT.lines.filter((line) => line.description === 'ARROZ REDONDO') }))
    setup()
    await upload()

    const group = screen.getByRole('group', { name: 'Ya lo marcaste en la lista (2000 g)' })
    await userEvent.click(screen.getByRole('button', { name: /Añadir .* al stock/ }))

    await waitFor(() => expect(mocks.importReceipt).toHaveBeenCalled())
    expect(mocks.fetchMarkedPurchases).toHaveBeenCalledWith('h1', '2026-10-24')
    expect(group).toBeDefined()
    expect(mocks.importReceipt.mock.calls[0][1].lines).toContainEqual(
      expect.objectContaining({ food_id: FOODS.arroz.id, replaces: ['s1'] }),
    )
  })

  it('con «Son dos» no sustituye nada', async () => {
    mocks.fetchMarkedPurchases.mockResolvedValue(ok([{ itemId: 's1', foodId: FOODS.arroz.id, grams: 2000 }]))
    mocks.readReceiptFile.mockResolvedValue(ok({ ...RECEIPT, lines: RECEIPT.lines.filter((line) => line.description === 'ARROZ REDONDO') }))
    setup()
    await upload()

    await userEvent.click(screen.getByRole('button', { name: 'Son dos' }))
    await userEvent.click(screen.getByRole('button', { name: /Añadir .* al stock/ }))

    await waitFor(() => expect(mocks.importReceipt).toHaveBeenCalled())
    for (const line of mocks.importReceipt.mock.calls[0][1].lines) expect(line).not.toHaveProperty('replaces')
  })

  it('crea un alimento desde una línea: nombre prellenado, vuelve a la línea y las demás no cambian', async () => {
    const created = { ...FOODS.pollo, id: 'f-nuevo', name: 'Deo roll.on', isStaple: false }
    mocks.createFood.mockResolvedValue({ food: created, savedId: 'f-nuevo', error: null })
    setup()
    await upload()
    const pechuga = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    await pickOption(within(pechuga).getByLabelText('Alimento'), FOODS.pollo.name)
    const row = screen.getByText('DEO ROLL.ON').closest('li') as HTMLElement
    await pickOption(within(row).getByLabelText('Alimento'), 'Crear alimento nuevo…')

    expect(await screen.findByRole('heading', { name: 'Nuevo alimento' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Revisa el ticket' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Deo roll.on')
    await openManualFood()
    await userEvent.type(screen.getByLabelText(/^kcal/i), '10')
    await userEvent.type(screen.getByLabelText(/^proteína/i), '1')
    await userEvent.type(screen.getByLabelText(/^hidratos/i), '1')
    await userEvent.type(screen.getByLabelText(/^grasa/i), '1')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))

    expect(await screen.findByRole('heading', { name: 'Revisa el ticket' })).toBeInTheDocument()
    const newRow = screen.getByText('DEO ROLL.ON').closest('li') as HTMLElement
    expect(within(newRow).getByText(/Deo roll\.on/)).toBeInTheDocument()
    // La línea de la pechuga conserva lo que ya se había elegido.
    const same = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    expect(within(same).getByLabelText('Alimento')).toHaveTextContent(FOODS.pollo.name)
    expect(mocks.fetchFoods).toHaveBeenCalledTimes(1)
  })

  async function createForLine(description: string, name?: string) {
    const row = screen.getByText(description).closest('li') as HTMLElement
    await pickOption(within(row).getByLabelText('Alimento'), 'Crear alimento nuevo…')
    await screen.findByRole('heading', { name: 'Nuevo alimento' })
    await openManualFood(name)
    await userEvent.type(screen.getByLabelText(/^kcal/i), '10')
    await userEvent.type(screen.getByLabelText(/^proteína/i), '1')
    await userEvent.type(screen.getByLabelText(/^hidratos/i), '1')
    await userEvent.type(screen.getByLabelText(/^grasa/i), '1')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))
  }

  it('la sub-vista dice para qué línea es y al volver se anuncia el alimento y el foco va al desplegable de la línea', async () => {
    const created = { ...FOODS.pollo, id: 'f-nuevo', name: 'Deo roll.on', isStaple: false }
    mocks.createFood.mockResolvedValue({ food: created, savedId: 'f-nuevo', error: null })
    setup()
    await upload()
    const row = screen.getByText('DEO ROLL.ON').closest('li') as HTMLElement
    await pickOption(within(row).getByLabelText('Alimento'), 'Crear alimento nuevo…')
    expect(await screen.findByText('Para la línea «Deo roll.on»')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Nuevo alimento' })).toHaveFocus()
    await openManualFood()
    await userEvent.type(screen.getByLabelText(/^kcal/i), '10')
    await userEvent.type(screen.getByLabelText(/^proteína/i), '1')
    await userEvent.type(screen.getByLabelText(/^hidratos/i), '1')
    await userEvent.type(screen.getByLabelText(/^grasa/i), '1')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y usar' }))

    expect(await screen.findByText('Alimento «Deo roll.on» creado y elegido.')).toBeInTheDocument()
    const back = screen.getByText('DEO ROLL.ON').closest('li') as HTMLElement
    await waitFor(() => expect(within(back).getByLabelText('Alimento')).toHaveFocus())
  })

  it('al cancelar la sub-vista el foco vuelve al desplegable de la línea de origen', async () => {
    setup()
    await upload()
    const row = screen.getByText('DEO ROLL.ON').closest('li') as HTMLElement
    await pickOption(within(row).getByLabelText('Alimento'), 'Crear alimento nuevo…')
    await userEvent.click(await screen.findByRole('button', { name: 'Volver al ticket' }))

    const back = screen.getByText('DEO ROLL.ON').closest('li') as HTMLElement
    await waitFor(() => expect(within(back).getByLabelText('Alimento')).toHaveFocus())
  })

  it('un alimento guardado sin poder leerlo no se reutiliza al crear otro para otra línea', async () => {
    const created = { ...FOODS.pollo, id: 'f-nuevo', name: 'Pechuga nueva', isStaple: false }
    mocks.createFood.mockResolvedValueOnce({ food: null, savedId: 'f-viejo', error: { message: 'Se ha guardado, pero no hemos podido leerlo.' } })
    mocks.createFood.mockResolvedValueOnce({ food: created, savedId: 'f-nuevo', error: null })
    setup()
    await upload()
    await createForLine('DEO ROLL.ON')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Volver al ticket' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))
    await createForLine('PECHUGA 2 UND', 'Pechuga nueva')

    await waitFor(() => expect(mocks.createFood).toHaveBeenCalledTimes(2))
    expect(mocks.createFood.mock.calls[1][2]).toBeNull()
  })

  it('«No volver a preguntar» mueve la línea a Ignoradas y deja de contar para el stock', async () => {
    setup()
    await upload()
    const row = screen.getByText('DEO ROLL.ON').closest('li') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'No volver a preguntar' }))

    expect(screen.getByText('Ignoradas (1)')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Por decidir (1)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Añadir 2 al stock' })).toBeInTheDocument()
  })

  it('una línea con alimento y sin gramos marca el error en su campo', async () => {
    setup()
    await upload()
    const row = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    await pickOption(within(row).getByRole('button', { name: /^Alimento/ }), FOODS.pollo.name)
    await userEvent.click(screen.getByRole('button', { name: /Añadir 2 al stock/ }))

    expect(within(row).getByRole('alert')).toHaveTextContent('Escribe cuánto pesa una unidad, por ejemplo 450.')
    expect(within(row).getByLabelText('g por unidad')).toHaveAttribute('aria-invalid', 'true')
    expect(mocks.importReceipt).not.toHaveBeenCalled()
  })

  it('guarda el payload esperado y muestra el resumen con la lista elegida', async () => {
    setup()
    await upload()
    const row = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    await pickOption(within(row).getByRole('button', { name: /^Alimento/ }), FOODS.pollo.name)
    await userEvent.type(within(row).getByLabelText('g por unidad'), '450')
    const ignoreRow = screen.getByText('DEO ROLL.ON').closest('li') as HTMLElement
    await userEvent.click(within(ignoreRow).getByRole('button', { name: 'No volver a preguntar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Añadir 2 al stock' }))

    expect(mocks.importReceipt).toHaveBeenCalledWith('h1', {
      code: 'C-1',
      purchased_on: '2026-10-24',
      list_week: '2026-10-26',
      lines: [
        { alias: 'pechuga 2 und', action: 'stock', food_id: FOODS.pollo.id, unit_grams: 450, quantity: 450 },
        { alias: 'arroz redondo', action: 'stock', food_id: FOODS.arroz.id, unit_grams: 1000, quantity: 2000 },
        { alias: 'deo roll.on', action: 'ignore' },
      ],
    })
    expect(await screen.findByText('Ticket añadido')).toBeInTheDocument()
    expect(screen.getByText('2 productos al stock · 1 ignorado')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver la lista' })).toHaveAttribute('href', '/compra?semana=2026-10-26')
    expect(screen.getByRole('link', { name: 'Ver stock' })).toHaveAttribute('href', '/stock')
  })

  const saveWithPresenceArroz = async () => {
    mocks.fetchFoods.mockResolvedValue(
      ok(Object.values(FOODS).map((food) => (food.id === FOODS.arroz.id ? { ...food, stockMode: 'presence' as const } : food))),
    )
    setup()
    await upload()
    const row = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'No volver a preguntar' }))
    await userEvent.click(screen.getByRole('button', { name: /al stock$/ }))
  }

  it('de lo «hay / no hay» apunta además que hay, con la semana del ticket', async () => {
    mocks.setFoodPresence.mockResolvedValue(ok(null))
    await saveWithPresenceArroz()

    expect(await screen.findByText('Ticket añadido')).toBeInTheDocument()
    expect(mocks.setFoodPresence).toHaveBeenCalledTimes(1)
    expect(mocks.setFoodPresence).toHaveBeenCalledWith('h1', FOODS.arroz.id, true, '2026-10-26')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('si no puede apuntarlo lo avisa en el resumen', async () => {
    mocks.setFoodPresence.mockResolvedValue({ data: null, error: { message: 'boom' } })
    await saveWithPresenceArroz()

    expect(await screen.findByRole('alert')).toHaveTextContent(`No hemos podido apuntar que hay: ${FOODS.arroz.name}.`)
  })

  it('se puede elegir la otra semana de la lista', async () => {
    setup()
    await upload()
    await userEvent.click(screen.getByRole('button', { name: '19–25 oct' }))
    const row = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'No volver a preguntar' }))
    await userEvent.click(screen.getByRole('button', { name: /Añadir 1 al stock/ }))

    expect(mocks.importReceipt.mock.calls[0][1].list_week).toBe('2026-10-19')
  })

  it('un ticket repetido muestra su texto y ofrece ver la lista', async () => {
    mocks.importReceipt.mockResolvedValue({ data: null, error: { message: 'Este ticket ya está en el stock.' } })
    setup()
    await upload()
    const row = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'No volver a preguntar' }))
    await userEvent.click(screen.getByRole('button', { name: /Añadir 1 al stock/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Este ticket ya está en el stock.')
    await userEvent.click(screen.getByRole('button', { name: 'Ver la lista' }))
    expect(await screen.findByText('Pantalla compra')).toBeInTheDocument()
  })

  it('«Cambiar» abre una línea reconocida y «Meter en el stock» reabre una ignorada', async () => {
    mocks.fetchReceiptAliases.mockResolvedValue(
      ok([...ALIASES, { alias: 'deo roll.on', foodId: null, unitGrams: null, ignored: true }]),
    )
    setup()
    await upload()

    await userEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
    const known = screen.getByText('ARROZ REDONDO').closest('li') as HTMLElement
    expect(within(known).getByLabelText('g por unidad')).toHaveValue('1000')

    await userEvent.click(screen.getByText('Ignoradas (1)'))
    await userEvent.click(screen.getByRole('button', { name: 'Meter en el stock' }))
    expect(screen.getByRole('heading', { name: 'Por decidir (2)' })).toBeInTheDocument()
  })

  it('avisa si el total no cuadra', async () => {
    mocks.readReceiptFile.mockResolvedValue(ok({ ...RECEIPT, totalCents: 1320, totalMatches: false, unreadable: ['RARO', 'OTRO RARO'] }))
    setup()
    await upload()
    expect(screen.getByText(/El total no cuadra por 3,20\s€: puede faltar alguna línea\./)).toBeInTheDocument()
    expect(screen.getByText('No hemos podido leer 2 líneas del ticket.')).toBeInTheDocument()
  })

  it('un fallo al leer deja elegir otro PDF o añadir a mano', async () => {
    mocks.readReceiptFile.mockResolvedValue({ data: null, error: { message: 'Esto no parece un ticket de Mercadona.' } })
    setup()
    await userEvent.upload(await screen.findByLabelText('PDF del ticket'), pdf())

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Esto no parece un ticket'))
    expect(screen.getByRole('button', { name: 'Elegir otro PDF' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Añadir a mano' })).toHaveAttribute('href', '/stock/nuevo')
  })

  it('una línea nueva sugerida con gramos sale compacta y la que falta por decidir sigue abierta', async () => {
    mocks.fetchReceiptAliases.mockResolvedValue(ok([]))
    mocks.fetchFoods.mockResolvedValue(ok([{ ...FOODS.pollo, purchaseStepG: 450 }, FOODS.arroz]))
    setup()
    await upload()

    const suggested = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    expect(within(suggested).getByText('Sugerido')).toBeInTheDocument()
    expect(within(suggested).getByText(/Pechuga de pollo · 1 × 450 g/)).toBeInTheDocument()
    expect(within(suggested).queryByLabelText('Alimento')).not.toBeInTheDocument()
    const open = screen.getByText('DEO ROLL.ON').closest('li') as HTMLElement
    expect(within(open).getByRole('button', { name: /^Alimento/ })).toHaveAccessibleName('Alimento No meter en el stock')
    
    expect(screen.getByRole('heading', { name: 'Por decidir (3)' })).toBeInTheDocument()
  })

  it('avisa de cuántas líneas quedan sin decidir', async () => {
    setup()
    await upload()
    expect(document.body).toHaveTextContent('1 línea sin decidir no entra al stock. Si la quieres, añádela en Stock.')
    const row = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    await pickOption(within(row).getByRole('button', { name: /^Alimento/ }), 'No meter en el stock')
    expect(document.body).toHaveTextContent('2 líneas sin decidir no entran al stock. Si las quieres, añádelas en Stock.')
  })

  it('un doble envío manda una sola llamada y no pisa «Ticket añadido»', async () => {
    let resolve: (value: unknown) => void = () => {}
    mocks.importReceipt.mockReturnValue(new Promise((done) => (resolve = done)))
    setup()
    await upload()
    const row = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'No volver a preguntar' }))
    const form = screen.getByRole('button', { name: /Añadir 1 al stock/ }).closest('form') as HTMLFormElement
    fireEvent.submit(form)
    fireEvent.submit(form)
    resolve(ok('r1'))

    expect(await screen.findByRole('heading', { name: 'Ticket añadido' })).toBeInTheDocument()
    expect(mocks.importReceipt).toHaveBeenCalledTimes(1)
  })

  it('una línea reconocida sin gramos se abre al validar y muestra su error y el resumen', async () => {
    mocks.fetchReceiptAliases.mockResolvedValue(ok([{ alias: 'arroz redondo', foodId: FOODS.arroz.id, unitGrams: null, ignored: false }]))
    setup()
    await upload()
    const row = screen.getByText('ARROZ REDONDO').closest('li') as HTMLElement
    expect(within(row).queryByLabelText('g por unidad')).not.toBeInTheDocument()
    for (const description of ['DEO ROLL.ON', 'PECHUGA 2 UND']) {
      const other = screen.getByText(description).closest('li') as HTMLElement
      await userEvent.click(within(other).getByRole('button', { name: 'No volver a preguntar' }))
    }
    await userEvent.click(screen.getByRole('button', { name: /Añadir 1 al stock/ }))

    expect(within(row).getByLabelText('g por unidad')).toHaveAttribute('aria-invalid', 'true')
    expect(within(row).getByRole('alert')).toHaveTextContent('Escribe cuánto pesa una unidad, por ejemplo 450.')
    expect(screen.getByText('Faltan los gramos de 1 línea.')).toBeInTheDocument()
    expect(mocks.importReceipt).not.toHaveBeenCalled()
  })

  it('con un ticket repetido «Ver la lista» abre la semana elegida y no queda botón de envío', async () => {
    mocks.importReceipt.mockResolvedValue({ data: null, error: { message: RECEIPT_ALREADY_IMPORTED } })
    const router = setup()
    await upload()
    await userEvent.click(screen.getByRole('button', { name: '19–25 oct' }))
    const row = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'No volver a preguntar' }))
    await userEvent.click(screen.getByRole('button', { name: /Añadir 1 al stock/ }))

    const seeList = await screen.findByRole('button', { name: 'Ver la lista' })
    expect(screen.queryByRole('button', { name: /Añadir/ })).not.toBeInTheDocument()
    await userEvent.click(seeList)
    await waitFor(() => expect(router.state.location.search).toBe('?semana=2026-10-19'))
  })

  it('tras «Cambiar» el foco va al alimento y tras ignorar se anuncia y pasa a la fila siguiente', async () => {
    setup()
    await upload()
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
    const known = screen.getByText('ARROZ REDONDO').closest('li') as HTMLElement
    expect(within(known).getByRole('button', { name: /^Alimento/ })).toHaveFocus()

    const first = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    await userEvent.click(within(first).getByRole('button', { name: 'No volver a preguntar' }))
    expect(screen.getByText('Ignorada: PECHUGA 2 UND')).toBeInTheDocument()
    const next = screen.getByText('DEO ROLL.ON').closest('li') as HTMLElement
    expect(within(next).getByRole('button', { name: /^Alimento/ })).toHaveFocus()
  })

  it('el resumen recibe el foco en su título', async () => {
    setup()
    await upload()
    const row = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'No volver a preguntar' }))
    await userEvent.click(screen.getByRole('button', { name: /Añadir 1 al stock/ }))
    const heading = await screen.findByRole('heading', { name: 'Ticket añadido' })
    // El foco lo pone un efecto: el título puede verse antes de que haya corrido (#191).
    await waitFor(() => expect(heading).toHaveFocus())
  })

  it('mientras lee, el título dice «Leyendo el ticket…»', async () => {
    mocks.readReceiptFile.mockReturnValue(new Promise(() => {}))
    setup()
    await userEvent.upload(await screen.findByLabelText('PDF del ticket'), pdf())
    expect(await screen.findByRole('heading', { name: 'Leyendo el ticket…' })).toBeInTheDocument()
  })

  it('con ?compartido=1 y el PDF en caché pasa directo a la revisión y quita el parámetro', async () => {
    mocks.takeSharedTicket.mockResolvedValue(pdf())
    const router = setup('/stock/ticket?compartido=1')

    expect(await screen.findByRole('heading', { name: 'Revisa el ticket' })).toBeInTheDocument()
    expect(mocks.readReceiptFile).toHaveBeenCalledTimes(1)
    expect(router.state.location.search).toBe('')
  })

  it('con ?compartido=1 y sin PDF avisa y deja elegirlo a mano', async () => {
    setup('/stock/ticket?compartido=1')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No ha llegado el PDF. Elígelo a mano.'))
  })

  it('con ?compartido=error avisa igual', async () => {
    setup('/stock/ticket?compartido=error')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No ha llegado el PDF.'))
    expect(mocks.takeSharedTicket).not.toHaveBeenCalled()
  })

  it('si no carga el catálogo ofrece reintentar', async () => {
    mocks.fetchFoods.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByLabelText('PDF del ticket')).toBeInTheDocument()
  })

  describe('productos de Mercadona', () => {
    const product = (id: string, name: string, unitSize: number): MercadonaProduct => ({
      id, name, packaging: 'Bandeja', thumbnailUrl: null, sizeFormat: 'kg', unitSize, totalUnits: null, unitName: null,
      packSize: null, drainedWeight: null, approx: true, isPack: false, ean: null, categoryId: null,
    })
    const FILETES = product('1', 'Filetes pechuga de pollo', 0.52)
    const ENTERAS = product('2', 'Pechugas enteras de pollo', 0.58)
    const LINE = { description: 'FILETE RARO 2 UND', count: 2, weightKg: null, amountCents: 515 }
    const fridgePollo = (linked: MercadonaProduct | null) => ({ ...FOODS.pollo, location: 'fridge' as const, mercadonaProduct: linked })

    beforeEach(() => {
      mocks.fetchReceiptAliases.mockResolvedValue(ok([]))
      mocks.readReceiptFile.mockResolvedValue(ok({ ...RECEIPT, totalCents: 515, lines: [LINE] }))
      mocks.suggestMercadonaProducts.mockResolvedValue(ok(new Map([['filete raro 2 und', [FILETES, ENTERAS]]])))
    })

    it('pide las propuestas de las líneas nuevas en una sola llamada y las enseña', async () => {
      mocks.fetchFoods.mockResolvedValue(ok([fridgePollo(null)]))
      setup()
      await upload()

      expect(mocks.suggestMercadonaProducts).toHaveBeenCalledTimes(1)
      expect(mocks.suggestMercadonaProducts).toHaveBeenCalledWith(['FILETE RARO 2 UND'], 'all')
      const row = screen.getByText('FILETE RARO 2 UND').closest('li') as HTMLElement
      expect(within(row).getByRole('group', { name: 'Producto de Mercadona (opcional)' })).toBeInTheDocument()
      // D1: con propuestas, el buscador queda tras un botón y no hay un campo vacío por fila.
      expect(within(row).queryByLabelText('Buscar en Mercadona')).not.toBeInTheDocument()
      expect(within(row).getByRole('button', { name: 'Buscar otro producto' })).toBeInTheDocument()
      expect(within(row).getByRole('button', { name: /Filetes pechuga de pollo/ })).toBeInTheDocument()
      expect(within(row).getByRole('button', { name: /Pechugas enteras de pollo/ })).toBeInTheDocument()
    })

    it('elegir un producto rellena los gramos por unidad y el resultado', async () => {
      mocks.fetchFoods.mockResolvedValue(ok([fridgePollo(null)]))
      setup()
      await upload()
      const row = screen.getByText('FILETE RARO 2 UND').closest('li') as HTMLElement
      await pickOption(within(row).getByRole('button', { name: /^Alimento/ }), FOODS.pollo.name)
      await userEvent.click(within(row).getByRole('button', { name: /Filetes pechuga de pollo/ }))

      expect(within(row).getByLabelText('g por unidad')).toHaveValue('520')
      expect(within(row).getByText('= 1040 g · Nevera')).toBeInTheDocument()
    })

    it('si el producto está vinculado a un alimento, lo elige solo, y el payload lleva product_id', async () => {
      mocks.fetchFoods.mockResolvedValue(ok([fridgePollo(ENTERAS)]))
      setup()
      await upload()
      const row = screen.getByText('FILETE RARO 2 UND').closest('li') as HTMLElement
      await userEvent.click(within(row).getByRole('button', { name: /Pechugas enteras de pollo/ }))
      expect(within(row).getByRole('button', { name: /^Alimento/ })).toHaveAccessibleName('Alimento ' + FOODS.pollo.name)
      expect(within(row).getByLabelText('g por unidad')).toHaveValue('580')

      await userEvent.click(screen.getByRole('button', { name: /Añadir 1 al stock/ }))
      expect(mocks.importReceipt.mock.calls[0][1].lines[0]).toEqual({
        alias: 'filete raro 2 und', action: 'stock', food_id: FOODS.pollo.id, unit_grams: 580, quantity: 1160, product_id: '2',
      })
    })

    it('un producto elegido con el buscador se manda aunque no estuviera propuesto', async () => {
      mocks.fetchFoods.mockResolvedValue(ok([fridgePollo(null)]))
      mocks.suggestMercadonaProducts.mockResolvedValue(ok(new Map()))
      mocks.searchMercadonaProducts.mockResolvedValue(ok([ENTERAS]))
      setup()
      await upload()
      const row = screen.getByText('FILETE RARO 2 UND').closest('li') as HTMLElement
      await userEvent.type(within(row).getByLabelText('Buscar en Mercadona'), 'pechuga')
      await userEvent.click(await within(row).findByRole('button', { name: /Pechugas enteras de pollo/ }))
      await pickOption(within(row).getByRole('button', { name: /^Alimento/ }), FOODS.pollo.name)
      await userEvent.click(screen.getByRole('button', { name: /Añadir 1 al stock/ }))

      expect(mocks.importReceipt.mock.calls[0][1].lines[0]).toMatchObject({ product_id: '2', unit_grams: 580 })
    })

    it('C1: al cambiar el alimento sugerido por uno sin producto, el producto del sugerido no se vincula al nuevo', async () => {
      const ARROZ = { ...FOODS.arroz, mercadonaProduct: null }
      mocks.readReceiptFile.mockResolvedValue(ok({ ...RECEIPT, totalCents: 515, lines: [{ ...LINE, description: 'PECHUGA 2 UND' }] }))
      mocks.suggestMercadonaProducts.mockResolvedValue(ok(new Map()))
      mocks.fetchFoods.mockResolvedValue(ok([fridgePollo(FILETES), ARROZ]))
      setup()
      await upload()
      const row = screen.getByText('PECHUGA 2 UND').closest('li') as HTMLElement
      const change = within(row).queryByRole('button', { name: 'Cambiar' })
      if (change) await userEvent.click(change)
      expect(within(row).getByRole('button', { name: /^Alimento/ })).toHaveAccessibleName('Alimento ' + FOODS.pollo.name)

      await pickOption(within(row).getByRole('button', { name: /^Alimento/ }), FOODS.arroz.name)
      await userEvent.clear(within(row).getByLabelText('g por unidad'))
      await userEvent.type(within(row).getByLabelText('g por unidad'), '1000')
      await userEvent.click(screen.getByRole('button', { name: /Añadir 1 al stock/ }))

      const line = mocks.importReceipt.mock.calls[0][1].lines[0]
      expect(line).toMatchObject({ food_id: FOODS.arroz.id, unit_grams: 1000 })
      expect(line).not.toHaveProperty('product_id')
    })

    it('D2: avisa con suavidad si el producto elegido no se parece al alimento', async () => {
      mocks.fetchFoods.mockResolvedValue(ok([fridgePollo(null), { ...FOODS.arroz, mercadonaProduct: null }]))
      setup()
      await upload()
      const row = screen.getByText('FILETE RARO 2 UND').closest('li') as HTMLElement
      await pickOption(within(row).getByRole('button', { name: /^Alimento/ }), FOODS.arroz.name)
      expect(within(row).queryByText(/Este producto no parece/)).not.toBeInTheDocument()
      await userEvent.click(within(row).getByRole('button', { name: /Filetes pechuga de pollo/ }))
      expect(within(row).getByText(`Este producto no parece ${FOODS.arroz.name}.`)).toBeInTheDocument()
      await pickOption(within(row).getByRole('button', { name: /^Alimento/ }), FOODS.pollo.name)
      expect(within(row).queryByText(/Este producto no parece/)).not.toBeInTheDocument()
    })

    it('si fallan las propuestas, avisa suave y la revisión funciona igual', async () => {
      mocks.fetchFoods.mockResolvedValue(ok([fridgePollo(null)]))
      mocks.suggestMercadonaProducts.mockResolvedValue({ data: null, error: { message: 'x' } })
      setup()
      await upload()

      expect(screen.getByText('No hemos podido cargar los productos de Mercadona.')).toBeInTheDocument()
      const row = screen.getByText('FILETE RARO 2 UND').closest('li') as HTMLElement
      await pickOption(within(row).getByRole('button', { name: /^Alimento/ }), FOODS.pollo.name)
      await userEvent.type(within(row).getByLabelText('g por unidad'), '450')
      await userEvent.click(screen.getByRole('button', { name: /Añadir 1 al stock/ }))
      expect(mocks.importReceipt.mock.calls[0][1].lines[0]).not.toHaveProperty('product_id')
    })

    it('no vuelve a pedir las propuestas al cambiar una decisión', async () => {
      mocks.fetchFoods.mockResolvedValue(ok([fridgePollo(null)]))
      setup()
      await upload()
      const row = screen.getByText('FILETE RARO 2 UND').closest('li') as HTMLElement
      await pickOption(within(row).getByRole('button', { name: /^Alimento/ }), FOODS.pollo.name)
      await userEvent.click(within(row).getByRole('button', { name: 'No volver a preguntar' }))
      expect(mocks.suggestMercadonaProducts).toHaveBeenCalledTimes(1)
    })
  })
})
