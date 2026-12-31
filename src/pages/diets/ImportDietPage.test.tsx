import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openManualFood } from '@/test/openManualFood'
import { createFromSearch, pickOption } from '@/test/pickOption'
import { parseDietText } from '@/lib/dietSchema'
import { CATALOG, food } from '@/lib/dietTestKit'
import { diet as testDiet, option, slot } from '@/lib/planTestKit'
import { ImportDietPage } from './ImportDietPage'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchFoods: vi.fn(),
  loadStarter: vi.fn(),
  ensureGenerics: vi.fn(),
  fetchDishes: vi.fn(),
  fetchDiets: vi.fn(),
  importDiet: vi.fn(),
  fetchLatestDrink: vi.fn(),
  fetchDiet: vi.fn(),
  setDietChoices: vi.fn(),
  useAutoImport: vi.fn(),
  consume: vi.fn(),
  fetchAgentDraft: vi.fn(),
  discardAgentDraft: vi.fn(),
  fetchChosenMeals: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/dietValidity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dietValidity')>()),
  fetchChosenMeals: mocks.fetchChosenMeals,
}))
vi.mock('@/lib/mercadona', () => ({ searchMercadonaProducts: vi.fn().mockResolvedValue({ data: [], error: null }), fetchProductEan: vi.fn() }))
// La búsqueda automática de macros por nombre sale a la red: aquí no encuentra nada.
vi.mock('@/lib/dietFoodSearch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dietFoodSearch')>()),
  searchDraftMacros: async () => new Map(),
}))
vi.mock('@/lib/dietAgentDraft', () => ({ fetchAgentDraft: mocks.fetchAgentDraft, discardAgentDraft: mocks.discardAgentDraft }))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/import/useAutoImport', () => ({ useAutoImport: mocks.useAutoImport }))
vi.mock('@/lib/dates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dates')>()),
  todayISO: () => '2026-11-01',
}))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFoods: mocks.fetchFoods,
  loadStarterCatalog: mocks.loadStarter,
  ensureGenericFoods: mocks.ensureGenerics,
}))
vi.mock('@/lib/dishes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dishes')>()),
  fetchDishes: mocks.fetchDishes,
}))
vi.mock('@/lib/diets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/diets')>()),
  fetchDiets: mocks.fetchDiets,
  importDiet: mocks.importDiet,
  fetchLatestDrink: mocks.fetchLatestDrink,
  fetchDiet: mocks.fetchDiet,
  setDietChoices: mocks.setDietChoices,
}))

// Sin dieta dejada por el agente (cada bloque reinicia los mocks y vuelve a llamarla).
function noAgentDraft() {
  mocks.fetchAgentDraft.mockResolvedValue({ data: null, error: null })
  mocks.discardAgentDraft.mockResolvedValue({ data: null, error: null })
}

const DIET_JSON = JSON.stringify({
  version: 1,
  semanas: 1,
  nombre: 'Dieta nueva',
  comidas: [
    {
      comida: 'almuerzo',
      semana: 1,
      dia: 'lunes',
      opciones: [{ nombre: 'Curry', elementos: [{ plato: 'Curry de pollo' }, { alimento: 'Pechuga pollo', cantidad: 100 }] }],
    },
    { comida: 'cena', semana: 1, dia: 'lunes', opciones: [{ nombre: 'Lentejas', elementos: [{ plato: 'Lentejas con verduras' }] }] },
  ],
  platos_nuevos: [
    {
      nombre: 'Curry de pollo',
      ingredientes: [
        { alimento: 'Pechuga de pollo', papel: 'proteina_principal' },
        { alimento: 'Curry en polvo', papel: 'basico' },
      ],
    },
  ],
  alimentos_nuevos: [
    { nombre: 'Curry en polvo', tipo: 'otro', kcal: 325, proteina: 14, hidratos: 40, grasa: 14, tienda: 'mercadona', ubicacion: 'despensa', basico: true },
  ],
})

let lastRouter: ReturnType<typeof createMemoryRouter>

function setup() {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    membership: { householdId: 'h1', householdName: 'Casa', role: 'viewer', displayName: 'x' },
  })
  const router = createMemoryRouter(
    [
      { path: '/mas/dietas/importar', element: <ImportDietPage /> },
      { path: '/mas/dietas/:dietId/opciones', element: <p>Opciones de la dieta</p> },
      { path: '/mas/dietas/:dietId', element: <p>Ficha de la dieta</p> },
      { path: '/mas/dietas', element: <p>Lista de dietas</p> },
    ],
    { initialEntries: ['/mas/dietas/importar'] },
  )
  lastRouter = router
  return render(<RouterProvider router={router} />)
}

// Copiar y pegar está plegado hasta que Gemini falla o hay algo pegado.
async function openPaste() {
  const toggle = await screen.findByRole('button', { name: '¿Gemini no puede? Hazlo a mano' })
  if (toggle.getAttribute('aria-expanded') === 'false') await userEvent.click(toggle)
}

// «Así queda» (lo informativo de la revisión) y los platos listos llegan plegados.
async function openOverview() {
  await userEvent.click(await screen.findByRole('button', { name: /Así queda/ }))
}

async function pasteAndReview(text: string) {
  await openPaste()
  await userEvent.click(await screen.findByLabelText('JSON de la dieta'))
  await userEvent.paste(text)
  const review = screen.getByRole('button', { name: 'Revisar dieta' })
  if (!(review as HTMLButtonElement).disabled) await userEvent.click(review)
}

describe('ImportDietPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.useAutoImport.mockReturnValue({ state: { phase: 'idle' }, start: vi.fn(), cancel: vi.fn(), consume: mocks.consume })
    window.scrollTo = vi.fn()
    mocks.fetchFoods.mockResolvedValue({ data: CATALOG.foods, error: null })
    mocks.fetchDishes.mockResolvedValue({ data: CATALOG.dishes, error: null })
    mocks.fetchDiets.mockResolvedValue({ data: [], error: null })
    mocks.fetchLatestDrink.mockResolvedValue({ data: null, error: null })
    mocks.ensureGenerics.mockResolvedValue({ data: 0, error: null })
    mocks.fetchChosenMeals.mockResolvedValue({ data: [], error: null })
    noAgentDraft()
    localStorage.clear()
  })

  describe('dieta que dejó el agente por el MCP', () => {
    const left = { text: DIET_JSON, createdAt: '2026-12-19T10:00:00Z' }

    it('ofrece revisarla, abre la revisión y quita el borrador del servidor', async () => {
      mocks.fetchAgentDraft.mockResolvedValue({ data: left, error: null })
      setup()
      expect(await screen.findByText('Tu asistente te ha dejado una dieta')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Revisar la dieta' }))
      expect(await screen.findByLabelText('Nombre')).toHaveValue('Dieta nueva · 2 nov – 8 nov')
      expect(mocks.discardAgentDraft).toHaveBeenCalledWith('h1')
    })

    it('«Descartarla» la quita sin abrir nada', async () => {
      mocks.fetchAgentDraft.mockResolvedValue({ data: left, error: null })
      setup()
      await userEvent.click(await screen.findByRole('button', { name: 'Descartarla' }))
      await userEvent.click(screen.getByRole('button', { name: 'Sí, descartar' }))
      expect(screen.queryByText('Tu asistente te ha dejado una dieta')).toBeNull()
      expect(mocks.discardAgentDraft).toHaveBeenCalledWith('h1')
    })

    it('sin borrador del agente no sale la tarjeta', async () => {
      setup()
      await screen.findByText('Importar dieta')
      expect(screen.queryByText('Tu asistente te ha dejado una dieta')).toBeNull()
    })
  })

  it('avisa de lo elegido en Plan y lo recalcula al cambiar la fecha', async () => {
    mocks.fetchChosenMeals.mockImplementation(async (_house: string, from: string) => ({
      data: [{ date: '2026-11-03', meal: 'lunch' }, { date: '2026-11-10', meal: 'dinner' }].filter((meal) => meal.date >= from),
      error: null,
    }))
    mocks.fetchAgentDraft.mockResolvedValue({ data: { text: DIET_JSON, createdAt: '2026-12-19T10:00:00Z' }, error: null })
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Revisar la dieta' }))
    expect(await screen.findByText(/Hay 2 comidas ya elegidas en Plan/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Empieza el'), { target: { value: '2026-11-09' } })
    expect(await screen.findByText(/Hay 1 comida ya elegida en Plan/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Empieza el'), { target: { value: '' } })
    expect(screen.queryByText(/ya elegid. en Plan/)).toBeNull()
  })

  it('avisa si no puede preparar la importación', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido preparar la importación')
  })

  it('pliega copiar y pegar hasta que se pide y entonces lleva el foco a la sección', async () => {
    setup()
    const toggle = await screen.findByRole('button', { name: '¿Gemini no puede? Hazlo a mano' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('JSON de la dieta')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copiar prompt' })).not.toBeInTheDocument()

    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('JSON de la dieta')).toBeInTheDocument()

    await userEvent.click(toggle)
    expect(screen.queryByLabelText('JSON de la dieta')).not.toBeInTheDocument()
  })

  it('abre copiar y pegar solo si Gemini falla, aunque no deje nada a medias', async () => {
    mocks.useAutoImport.mockReturnValue({
      state: { phase: 'failed', message: 'Hoy ya se ha usado todo el cupo gratuito de Gemini. Prueba mañana o usa copiar y pegar.', partialJson: null },
      start: vi.fn(),
      cancel: vi.fn(),
      consume: mocks.consume,
    })
    setup()
    expect(await screen.findByRole('button', { name: 'Copiar prompt' })).toBeInTheDocument()
    expect(screen.getByLabelText('JSON de la dieta')).toHaveValue('')
    expect(screen.getByRole('button', { name: '¿Gemini no puede? Hazlo a mano' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('muestra el prompt con el catálogo y los mensajes de un JSON roto', async () => {
    setup()
    await openPaste()
    const prompt = await screen.findByLabelText<HTMLTextAreaElement>('Prompt para la IA')
    expect(prompt.value).toContain('- Pechuga de pollo')

    await pasteAndReview('{"version": 2}')
    expect(await screen.findByRole('alert')).toHaveTextContent('La respuesta no encaja con la plantilla')
    expect(screen.getByLabelText('JSON de la dieta')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('versión')
    expect(screen.getByRole('button', { name: 'Revisar dieta' })).toBeDisabled()
  })

  it('copia los errores con una petición lista para la IA', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    setup()
    await pasteAndReview('{"version": 2}')
    await userEvent.click(await screen.findByRole('button', { name: 'Copiar errores' }))

    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0][0]).toMatch(/^Corrige estos errores del JSON y devuélvelo completo:\n- /)
    expect(await screen.findByText('Errores copiados')).toBeInTheDocument()
  })

  it('recupera lo pegado al volver a la pantalla y lo borra al guardar', async () => {
    mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
    const first = setup()
    await openPaste()
    await userEvent.click(await screen.findByLabelText('JSON de la dieta'))
    await userEvent.paste(DIET_JSON)
    first.unmount()

    setup()
    expect(await screen.findByLabelText('JSON de la dieta')).toHaveValue(DIET_JSON)

    await userEvent.click(screen.getByRole('button', { name: 'Revisar dieta' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y elegir las opciones' }))
    expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
    expect(localStorage.getItem('diet-import-text')).toBeNull()
  })

  it('revisa, cambia el plato que falta por uno que ya tienes, edita el plato nuevo, guarda y va a «Elige tus opciones»', async () => {
    mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
    const withUnknownDish = JSON.parse(DIET_JSON)
    withUnknownDish.comidas[1].opciones[0].elementos.push({ plato: 'Misterio' })
    setup()
    await pasteAndReview(JSON.stringify(withUnknownDish))

    expect(await screen.findByText('Platos nuevos (2)')).toBeInTheDocument()
    expect(screen.getByText('Alimentos nuevos (1)')).toBeInTheDocument()
    expect(screen.getByText('Faltan los ingredientes')).toBeInTheDocument()
    // Con un plato por revisar, el listo (Curry) llega plegado.
    expect(screen.queryByRole('button', { name: /Curry de pollo/ })).not.toBeInTheDocument()
    await openOverview()
    expect(screen.getByText('De tu biblioteca (1)')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /Para resolver/ })).not.toBeInTheDocument()

    // Con pendientes no se puede guardar.
    expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeDisabled()
    expect(mocks.importDiet).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: /Misterio/ }))
    expect(await screen.findByRole('heading', { name: 'Plato de la dieta' })).toBeInTheDocument()
    await pickOption(screen.getByLabelText('Usar uno que ya tengo'), 'Lentejas con verduras')
    expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Usar Lentejas con verduras' }))
    expect(await screen.findByText('Platos nuevos (1)')).toBeInTheDocument()
    expect(screen.getByText('Cambiados por otro (1)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Curry de pollo/ }))
    expect(await screen.findByRole('heading', { name: 'Plato nuevo' })).toBeInTheDocument()
    expect(screen.getByText('Curry de pollo')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(await screen.findByText('Platos nuevos (1)')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Guardar y elegir las opciones' }))
    expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
    const [householdId, payload] = mocks.importDiet.mock.calls[0]
    expect(householdId).toBe('h1')
    expect(payload.diet).toMatchObject({ name: 'Dieta nueva · 2 nov – 8 nov', starts_on: '2026-11-02', first_meal: 'breakfast' })
    expect(payload.dishes).toHaveLength(1)
    expect(payload.foods).toHaveLength(1)
  })

  it('deshace el cambio de un plato y el plato vuelve a pedir ingredientes', async () => {
    const withUnknownDish = JSON.parse(DIET_JSON)
    withUnknownDish.comidas[1].opciones[0].elementos.push({ plato: 'Misterio' })
    setup()
    await pasteAndReview(JSON.stringify(withUnknownDish))
    await userEvent.click(await screen.findByRole('button', { name: /Misterio/ }))
    await pickOption(screen.getByLabelText('Usar uno que ya tengo'), 'Lentejas con verduras')
    await userEvent.click(screen.getByRole('button', { name: 'Usar Lentejas con verduras' }))

    await userEvent.click(await screen.findByRole('button', { name: 'Deshacer el cambio de Misterio' }))
    expect(await screen.findByText('Platos nuevos (2)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeInTheDocument()
  })

  it('volver a «Crear» un plato cambiado por otro con ingredientes sin completar los conserva y lo deja pendiente', async () => {
    const withUnknownDish = JSON.parse(DIET_JSON)
    withUnknownDish.comidas[1].opciones[0].elementos.push({ plato: 'Misterio' })
    setup()
    await pasteAndReview(JSON.stringify(withUnknownDish))
    await userEvent.click(await screen.findByRole('button', { name: /Misterio/ }))
    await pickOption(screen.getByLabelText('Usar uno que ya tengo'), 'Lentejas con verduras')
    await userEvent.click(screen.getByRole('button', { name: 'Usar Lentejas con verduras' }))

    await userEvent.click(await screen.findByRole('button', { name: /^Misterio/ }))
    await pickOption(screen.getByLabelText('Usar uno que ya tengo'), 'No, crear «Misterio»')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
    // El periférico sin cantidad no valida: antes se perdía lo escrito al volver.
    await userEvent.click(screen.getByRole('button', { name: 'Listo' }))

    expect(await screen.findByText('Platos nuevos (2)')).toBeInTheDocument()
    expect(screen.queryByText(/Cambiados por otro/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Misterio/ }))
    expect(await screen.findAllByLabelText('Alimento')).toHaveLength(1)
  })

  it('«De tu biblioteca» solo lista los platos que algún elemento usa: al deshacer el cambio desaparece', async () => {
    const arroz = { ...CATALOG.dishes[0], id: 'd-arroz', name: 'Arroz con verduras' }
    mocks.fetchDishes.mockResolvedValue({ data: [...CATALOG.dishes, arroz], error: null })
    const withUnknownDish = JSON.parse(DIET_JSON)
    withUnknownDish.comidas[1].opciones[0].elementos.push({ plato: 'Misterio' })
    setup()
    await pasteAndReview(JSON.stringify(withUnknownDish))
    await userEvent.click(await screen.findByRole('button', { name: /Misterio/ }))
    await pickOption(screen.getByLabelText('Usar uno que ya tengo'), 'Arroz con verduras')
    await userEvent.click(screen.getByRole('button', { name: 'Usar Arroz con verduras' }))
    await openOverview()
    expect(await screen.findByText('De tu biblioteca (2)')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Deshacer el cambio de Misterio' }))

    expect(await screen.findByText('De tu biblioteca (1)')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Cambio deshecho.')
    await waitFor(() => expect(screen.getByRole('button', { name: /Misterio/ })).toHaveFocus())
  })

  it('al volver de editar un plato la revisión enfoca su fila', async () => {
    const withUnknownDish = JSON.parse(DIET_JSON)
    withUnknownDish.comidas[1].opciones[0].elementos.push({ plato: 'Misterio' })
    setup()
    await pasteAndReview(JSON.stringify(withUnknownDish))
    await userEvent.click(await screen.findByRole('button', { name: 'Ver el listo' }))
    await userEvent.click(await screen.findByRole('button', { name: /Curry de pollo/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Volver a la revisión' }))

    await waitFor(() => expect(screen.getByRole('button', { name: /Curry de pollo/ })).toHaveFocus())
  })

  it('el chip de «Parecidos» elegido lleva una marca y pulsarlo otra vez vuelve a crear el plato', async () => {
    const withUnknownDish = JSON.parse(DIET_JSON)
    withUnknownDish.comidas[1].opciones[0].elementos.push({ plato: 'Lentejas verduras pollo' })
    setup()
    await pasteAndReview(JSON.stringify(withUnknownDish))
    await userEvent.click(await screen.findByRole('button', { name: /Lentejas verduras pollo/ }))
    const chip = await screen.findByRole('button', { name: 'Lentejas con verduras', pressed: false })
    await userEvent.click(chip)
    expect(screen.getByRole('button', { name: 'Lentejas con verduras', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Usar Lentejas con verduras' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Lentejas con verduras', pressed: true }))
    expect(screen.getByLabelText('Usar uno que ya tengo')).toHaveTextContent('No, crear «Lentejas verduras pollo»')
    expect(screen.getByRole('button', { name: 'Listo' })).toBeInTheDocument()
  })

  it('crea un alimento desde un plato nuevo sin perder el plato y, tras «Listo», sale en Alimentos nuevos', async () => {
    const withUnknownDish = JSON.parse(DIET_JSON)
    withUnknownDish.comidas[1].opciones[0].elementos.push({ plato: 'Misterio' })
    setup()
    await pasteAndReview(JSON.stringify(withUnknownDish))
    await userEvent.click(await screen.findByRole('button', { name: /Misterio/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
    await pickOption(screen.getByLabelText('Alimento'), 'Crear alimento nuevo…')

    expect(await screen.findByRole('heading', { name: 'Nuevo alimento' })).toBeInTheDocument()
    await openManualFood('Seta de prueba')
    await userEvent.type(screen.getByLabelText(/^kcal/i), '22')
    await userEvent.type(screen.getByLabelText(/^proteína/i), '3')
    await userEvent.type(screen.getByLabelText(/^hidratos/i), '3')
    await userEvent.type(screen.getByLabelText(/^grasa/i), '0,3')
    await userEvent.click(screen.getByRole('button', { name: 'Usar en el plato' }))

    expect(await screen.findByRole('heading', { name: 'Plato de la dieta' })).toBeInTheDocument()
    expect(screen.getByLabelText('Alimento')).toHaveTextContent('Seta de prueba')
    await userEvent.type(screen.getByLabelText('Cantidad'), '100')
    await userEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(await screen.findByText('Alimentos nuevos (2)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Seta de prueba.*22 kcal/ })).toBeInTheDocument()
  })

  it('«Crear alimento nuevo…» desde un plato nuevo parte de lo buscado', async () => {
    const withUnknownDish = JSON.parse(DIET_JSON)
    withUnknownDish.comidas[1].opciones[0].elementos.push({ plato: 'Misterio' })
    setup()
    await pasteAndReview(JSON.stringify(withUnknownDish))
    await userEvent.click(await screen.findByRole('button', { name: /Misterio/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }))
    await createFromSearch(screen.getByLabelText('Alimento'), 'seta')

    expect(await screen.findByLabelText('Nombre')).toHaveValue('Seta')
  })

  it('edita un alimento nuevo y vuelve a la revisión', async () => {
    setup()
    await pasteAndReview(DIET_JSON)
    await userEvent.click(await screen.findByRole('button', { name: /Curry en polvo/ }))

    expect(await screen.findByRole('heading', { name: 'Alimento nuevo' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Curry en polvo')
    await userEvent.click(screen.getByRole('button', { name: 'Volver a la revisión' }))
    expect(await screen.findByText('Alimentos nuevos (1)')).toBeInTheDocument()
  })

  it('un plato nuevo con dos proteínas muestra los % en la revisión, se editan y llegan al payload', async () => {
    mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
    const shared = JSON.parse(DIET_JSON)
    shared.platos_nuevos[0].ingredientes = [
      { alimento: 'Pechuga de pollo', papel: 'proteina_principal', porcentaje: 40 },
      { alimento: 'Tomate', papel: 'proteina_principal', porcentaje: 60 },
      { alimento: 'Curry en polvo', papel: 'basico' },
    ]
    setup()
    await pasteAndReview(JSON.stringify(shared))
    expect(screen.getByText('Pechuga de pollo 40 % · Tomate 60 % · 1 más')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Curry de pollo/ }))
    const fields = await screen.findAllByLabelText('% de la proteína')
    expect(fields.map((field) => (field as HTMLInputElement).value)).toEqual(['40', '60'])
    await userEvent.click(screen.getByRole('button', { name: 'Repartir a partes iguales' }))
    await userEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(await screen.findByText('Pechuga de pollo 50 % · Tomate 50 % · 1 más')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Guardar y elegir las opciones' }))
    expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
    const dish = mocks.importDiet.mock.calls[0][1].dishes[0]
    expect(dish.ingredients.map((item: { share_pct: number }) => item.share_pct)).toEqual([50, 50, 100])
  })

  it('una unidad añadida a un alimento nuevo viaja con id', async () => {
    mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
    setup()
    await pasteAndReview(DIET_JSON)

    await userEvent.click(screen.getByRole('button', { name: /Curry en polvo/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Unidades' }))
    await userEvent.click(screen.getByRole('button', { name: 'Añadir unidad' }))
    await userEvent.type(screen.getByLabelText('Nombre de la unidad'), 'pizca')
    await userEvent.type(screen.getByLabelText('Gramos de la unidad'), '1')
    await userEvent.click(screen.getByRole('button', { name: 'Añadir' }))
    await userEvent.click(screen.getByRole('button', { name: 'Listo' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Guardar y elegir las opciones' }))

    expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
    const payload = mocks.importDiet.mock.calls[0][1] as { units: Array<{ id: string | null; name: string }> }
    expect(payload.units).toEqual([expect.objectContaining({ name: 'pizca', id: expect.any(String) })])
  })

  describe('unidades que el alimento no tiene', () => {
    const withHandful = (unitName = 'puñado') => {
      const diet = JSON.parse(DIET_JSON)
      diet.comidas[0].opciones[0].elementos.push({ alimento: 'Tomate', cantidad: 1, unidad: unitName })
      return JSON.stringify(diet)
    }

    it('se pueden añadir desde «Para resolver», corregir y guardar', async () => {
      mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
      setup()
      await pasteAndReview(withHandful())

      await userEvent.selectOptions(screen.getByLabelText('Unidad «puñado» de Tomate'), 'Añadir «Puñado»…')
      await userEvent.click(screen.getByRole('button', { name: 'Añadir unidad' }))
      expect(screen.getByRole('alert')).toHaveTextContent('Escribe cuántos gramos')
      expect(screen.getByLabelText('Gramos de «Puñado»')).toHaveAccessibleDescription(/Escribe cuántos gramos/)
      await userEvent.type(screen.getByLabelText('Gramos de «Puñado»'), '40')
      await userEvent.click(screen.getByRole('button', { name: 'Añadir unidad' }))

      expect(screen.queryByRole('region', { name: /Para resolver/ })).not.toBeInTheDocument()
      const field = screen.getByLabelText('Puñado de Tomate (g)')
      expect(field).toHaveValue('40')
      await userEvent.clear(field)
      // Sin gramos es un pendiente: no se puede guardar hasta escribirlos.
      expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Ir a: 1 unidad sin gramos' })).toBeInTheDocument()
      await userEvent.type(field, '35,5')
      await userEvent.click(screen.getByRole('button', { name: 'Guardar y elegir las opciones' }))

      expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
      const payload = mocks.importDiet.mock.calls[0][1] as { units: unknown[] }
      expect(payload.units).toContainEqual(expect.objectContaining({ food_id: 'f-tomate', name: 'puñado', grams: 35.5 }))
    })

    it('no deja pasar el número a gramos: hay que decir cuánto pesa o elegir otra unidad del alimento', async () => {
      setup()
      await pasteAndReview(withHandful())

      const options = within(screen.getByLabelText('Unidad «puñado» de Tomate')).getAllByRole('option')
      expect(options.map((option) => option.textContent)).not.toContain('g')
      expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeDisabled()
    })

    it('el error de gramos se enlaza aunque la unidad tenga espacios', async () => {
      setup()
      await pasteAndReview(withHandful('puñado grande'))

      await userEvent.selectOptions(screen.getByLabelText('Unidad «puñado grande» de Tomate'), 'Añadir «Puñado grande»…')
      await userEvent.click(screen.getByRole('button', { name: 'Añadir unidad' }))
      expect(screen.getByLabelText('Gramos de «Puñado grande»')).toHaveAccessibleDescription(/Escribe cuántos gramos/)
    })

    it('también las estima una IA desde «Completar los datos»', async () => {
      setup()
      await pasteAndReview(withHandful())

      await userEvent.click(screen.getByRole('button', { name: 'Prefiero copiar el prompt' }))
      await userEvent.click(screen.getByLabelText('3. Pega aquí su respuesta'))
      await userEvent.paste('{"alimentos_nuevos":[{"nombre":"Tomate","unidades":[{"nombre":"puñado","gramos":40}]}]}')
      await userEvent.click(screen.getByRole('button', { name: 'Aplicar respuesta' }))

      expect(await screen.findByLabelText('Puñado de Tomate (g)')).toHaveValue('40')
      expect(screen.queryByRole('region', { name: /Para resolver/ })).not.toBeInTheDocument()
    })
  })

  it('quitar una unidad que usaba un plato nuevo lo devuelve a «Para resolver»', async () => {
    const withUnit = JSON.parse(DIET_JSON)
    withUnit.alimentos_nuevos[0].unidades = [{ nombre: 'cucharada', gramos: 10 }]
    withUnit.platos_nuevos[0].ingredientes[1] = { alimento: 'Curry en polvo', papel: 'basico', cantidad: 1, unidad: 'cucharada' }
    setup()
    await pasteAndReview(JSON.stringify(withUnit))
    expect(screen.queryByRole('region', { name: /Para resolver/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Curry en polvo/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Unidades' }))
    await userEvent.click(screen.getByRole('button', { name: 'Quitar cucharada' }))
    await userEvent.click(screen.getByRole('button', { name: 'Listo' }))

    expect(await screen.findByLabelText('Unidad «cucharada» de Curry en polvo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeInTheDocument()
  })

  it('vuelve a pegar y muestra el error de la RPC al guardar', async () => {
    mocks.importDiet.mockResolvedValue({ data: null, error: { message: 'Ya tienes una dieta que empieza ese día.' } })
    setup()
    await pasteAndReview(DIET_JSON)
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y elegir las opciones' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya tienes una dieta que empieza ese día.')

    await userEvent.click(screen.getByRole('button', { name: 'Volver a pegar' }))
    expect(await screen.findByLabelText('JSON de la dieta')).toHaveValue(DIET_JSON)
  })

  describe('no perder trabajo (mejora 63 B)', () => {
    const STORED_KEY = 'diet-import-draft'

    async function reviewWithEdit() {
      const view = setup()
      await pasteAndReview(DIET_JSON)
      const name = await screen.findByLabelText('Nombre')
      await userEvent.clear(name)
      await userEvent.type(name, 'Mi dieta editada')
      return view
    }

    it('guarda la revisión y, al volver, ofrece seguirla con los cambios', async () => {
      const first = await reviewWithEdit()
      await waitFor(() => expect(localStorage.getItem(STORED_KEY)).toContain('Mi dieta editada'))
      first.unmount()

      setup()
      expect(await screen.findByText('Tienes una revisión sin terminar')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Seguir con la revisión que dejaste' }))
      expect(await screen.findByLabelText('Nombre')).toHaveValue('Mi dieta editada')
      expect(screen.queryByText('Tienes una revisión sin terminar')).toBeNull()
    })

    it('«Descartarla» borra el borrador guardado', async () => {
      const first = await reviewWithEdit()
      await waitFor(() => expect(localStorage.getItem(STORED_KEY)).not.toBeNull())
      first.unmount()

      setup()
      await userEvent.click(await screen.findByRole('button', { name: 'Descartarla' }))
      await userEvent.click(screen.getByRole('button', { name: 'Sí, descartar' }))
      expect(screen.queryByText('Tienes una revisión sin terminar')).toBeNull()
      expect(localStorage.getItem(STORED_KEY)).toBeNull()
    })

    it('«Volver a pegar» con cambios pregunta y dice que se rehace; «Seguir revisando» no pierde nada', async () => {
      await reviewWithEdit()
      await userEvent.click(screen.getByRole('button', { name: 'Volver a pegar' }))
      expect(screen.getByRole('group', { name: /¿Volver a pegar\?/ })).toHaveTextContent('Se rehace la revisión')
      await userEvent.click(screen.getByRole('button', { name: 'Seguir revisando' }))
      expect(screen.getByLabelText('Nombre')).toHaveValue('Mi dieta editada')
      expect(localStorage.getItem(STORED_KEY)).not.toBeNull()
    })

    it('confirmar «Volver a pegar» vuelve al texto y borra el borrador guardado', async () => {
      await reviewWithEdit()
      await userEvent.click(screen.getByRole('button', { name: 'Volver a pegar' }))
      const group = screen.getByRole('group', { name: /¿Volver a pegar\?/ })
      await userEvent.click(within(group).getByRole('button', { name: 'Volver a pegar' }))
      expect(await screen.findByLabelText('JSON de la dieta')).toHaveValue(DIET_JSON)
      expect(localStorage.getItem(STORED_KEY)).toBeNull()
    })

    it('sin cambios, «Volver a pegar» vuelve sin preguntar', async () => {
      setup()
      await pasteAndReview(DIET_JSON)
      await userEvent.click(await screen.findByRole('button', { name: 'Volver a pegar' }))
      expect(await screen.findByLabelText('JSON de la dieta')).toHaveValue(DIET_JSON)
    })

    it('al guardar la dieta se borra el borrador', async () => {
      mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
      setup()
      await pasteAndReview(DIET_JSON)
      await waitFor(() => expect(localStorage.getItem(STORED_KEY)).not.toBeNull())
      await userEvent.click(await screen.findByRole('button', { name: 'Guardar y elegir las opciones' }))
      await screen.findByText('Opciones de la dieta')
      expect(localStorage.getItem(STORED_KEY)).toBeNull()
    })
  })

  it('importa una dieta de 3 semanas y deja elegir de 1 a 4 en la revisión', async () => {
    mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
    const three = JSON.parse(DIET_JSON)
    three.semanas = 3
    three.comidas[0].semana = 3
    three.comidas[1].semana = 2
    setup()
    await pasteAndReview(JSON.stringify(three))

    expect(screen.getByText('3 semanas')).toBeInTheDocument()
    const group = screen.getByRole('group', { name: 'Semanas' })
    expect(['1', '2', '3', '4'].map((name) => within(group).getByRole('button', { name }))).toHaveLength(4)
    expect(within(group).getByRole('button', { name: '3' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(within(group).getByRole('button', { name: '4' }))
    expect(screen.getByText('4 semanas')).toBeInTheDocument()
    await userEvent.click(within(group).getByRole('button', { name: '3' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y elegir las opciones' }))
    expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
    expect(mocks.importDiet.mock.calls[0][1].diet.rotation_weeks).toBe(3)
  })

  it('deja bajar las semanas: avisa, guarda y deja fuera las que sobran', async () => {
    mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
    const three = JSON.parse(DIET_JSON)
    three.semanas = 3
    three.comidas[0].semana = 3
    setup()
    await pasteAndReview(JSON.stringify(three))
    await userEvent.click(within(screen.getByRole('group', { name: 'Semanas' })).getByRole('button', { name: '2' }))
    expect(screen.getByText('La dieta trae 3 semanas; con 2, la semana 3 no se usará.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y elegir las opciones' }))

    expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
    const { diet } = mocks.importDiet.mock.calls[0][1]
    expect(diet.rotation_weeks).toBe(2)
    expect(diet.slots.some((slot: { week: number | null }) => slot.week === 3)).toBe(false)
  })

  it('avisa si la fecha de inicio ya tiene dieta', async () => {
    mocks.fetchDiets.mockResolvedValue({
      data: [{ id: 'x', name: 'Otra', startsOn: '2026-11-02', firstMeal: 'breakfast', rotationWeeks: 1, weekShifts: [] }],
      error: null,
    })
    setup()
    await pasteAndReview(DIET_JSON)
    expect(screen.getByLabelText('Primera comida')).toHaveValue('dinner')
    // La fecha duplicada se ve en línea y en el resumen, sin esperar a guardar.
    expect(screen.getByText('Ya hay otra dieta que empieza ese día. Elige otra fecha.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ir a: Fecha de inicio' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Guardar y dejar las opciones propuestas' })).toBeDisabled()
    expect(mocks.importDiet).not.toHaveBeenCalled()
  })

  it('con la dieta ya importada entra directa en la revisión y recoge el resultado', async () => {
    const file = parseDietText(DIET_JSON)
    if (!file.ok) throw new Error('fixture inválido')
    mocks.useAutoImport.mockReturnValue({
      state: { phase: 'ready', file: file.file, json: DIET_JSON },
      start: vi.fn(),
      cancel: vi.fn(),
      consume: mocks.consume,
    })
    setup()
    const heading = await screen.findByRole('heading', { name: 'Revisa la dieta' })
    // El foco lo pone un efecto: el título puede verse antes de que haya corrido (#191).
    await waitFor(() => expect(heading).toHaveFocus())
    expect(mocks.consume).toHaveBeenCalled()
    expect(localStorage.getItem('diet-import-text')).toBe(DIET_JSON)
  })

  it('si la importación falla con el JSON unido, lo deja en «Pega la respuesta» y mantiene el flujo manual', async () => {
    mocks.useAutoImport.mockReturnValue({
      state: { phase: 'failed', message: 'La dieta unida no encaja con la plantilla.', partialJson: DIET_JSON },
      start: vi.fn(),
      cancel: vi.fn(),
      consume: mocks.consume,
    })
    setup()
    await waitFor(() => expect(screen.getByLabelText('JSON de la dieta')).toHaveValue(DIET_JSON))
    expect(screen.getByRole('alert')).toHaveTextContent('La dieta unida no encaja')
    expect(screen.getByRole('button', { name: 'Copiar prompt' })).toBeInTheDocument()
  })

  describe('genéricos', () => {
    const withGeneric = [...CATALOG.foods, food('g-fruta', 'Fruta', [['u-pieza', 'pieza', 150]])]
    const FRUIT_JSON = JSON.stringify({
      version: 1,
      semanas: 1,
      comidas: [
        {
          comida: 'media_manana',
          opciones: ['Kiwi', 'Pera'].map((name) => ({ nombre: name, elementos: [{ alimento: name, cantidad: 1, unidad: 'ud' }] })),
        },
      ],
    })

    it('los crea antes de armar el prompt y relee el catálogo', async () => {
      mocks.fetchFoods.mockResolvedValueOnce({ data: CATALOG.foods, error: null })
      mocks.fetchFoods.mockResolvedValue({ data: withGeneric, error: null })
      mocks.ensureGenerics.mockResolvedValue({ data: 1, error: null })
      setup()
      await openPaste()
      expect((await screen.findByLabelText<HTMLTextAreaElement>('Prompt para la IA')).value).toContain('- Fruta: pieza (150 g)')
      expect(mocks.ensureGenerics).toHaveBeenCalledWith('h1')
    })

    it('relee aunque no haya creado ninguno: pudo añadir una unidad', async () => {
      mocks.fetchFoods.mockResolvedValueOnce({ data: CATALOG.foods, error: null })
      mocks.fetchFoods.mockResolvedValue({ data: withGeneric, error: null })
      setup()
      await openPaste()
      expect((await screen.findByLabelText<HTMLTextAreaElement>('Prompt para la IA')).value).toContain('- Fruta: pieza (150 g)')
    })

    it('junta las opciones de fruta antes de revisar y guardar', async () => {
      mocks.fetchFoods.mockResolvedValue({ data: withGeneric, error: null })
      mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
      setup()
      await pasteAndReview(FRUIT_JSON)
      await userEvent.click(await screen.findByRole('button', { name: 'Guardar y elegir las opciones' }))
      expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
      const payload = mocks.importDiet.mock.calls[0][1]
      expect(payload.foods).toHaveLength(0)
      expect(payload.diet.slots[0].options).toHaveLength(1)
      expect(payload.diet.slots[0].options[0].items).toEqual([expect.objectContaining({ food_id: 'g-fruta' })])
    })

    it('si no se pueden crear, la importación sigue sin ellos', async () => {
      mocks.ensureGenerics.mockResolvedValue({ data: null, error: { message: 'boom' } })
      setup()
      await pasteAndReview(FRUIT_JSON)
      expect(await screen.findByText('Alimentos nuevos (2)')).toBeInTheDocument()
      expect(mocks.fetchFoods).toHaveBeenCalledTimes(1)
    })

    it('en un catálogo vacío no los crea: se ofrece el catálogo inicial', async () => {
      mocks.fetchFoods.mockResolvedValue({ data: [], error: null })
      setup()
      expect(await screen.findByText('Tu catálogo está vacío.')).toBeInTheDocument()
      expect(mocks.ensureGenerics).not.toHaveBeenCalled()
    })
  })

  describe('alimentos que faltan', () => {
    const withKefir = () => {
      const json = JSON.parse(DIET_JSON)
      json.comidas[1].opciones[0].elementos.push({ alimento: 'Kéfir', cantidad: 100 })
      return JSON.stringify(json)
    }

    it('con el catálogo vacío ofrece cargarlo y el prompt pasa a listarlo', async () => {
      mocks.fetchFoods.mockResolvedValueOnce({ data: [], error: null })
      mocks.fetchFoods.mockResolvedValue({ data: CATALOG.foods, error: null })
      mocks.loadStarter.mockResolvedValue({ data: 191, error: null })
      setup()
      expect(await screen.findByText('Tu catálogo está vacío.')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Cargar alimentos y platos' }))
      await waitFor(() => expect(screen.queryByText('Tu catálogo está vacío.')).not.toBeInTheDocument())
      expect(mocks.loadStarter).toHaveBeenCalledWith('h1')
      await openPaste()
      expect((await screen.findByLabelText<HTMLTextAreaElement>('Prompt para la IA')).value).toContain('- Pechuga de pollo')
    })

    it('si el catálogo se cargó pero no se pudo leer, lo dice y reintentar solo relee', async () => {
      mocks.fetchFoods.mockResolvedValueOnce({ data: [], error: null })
      mocks.fetchFoods.mockResolvedValueOnce({ data: null, error: { message: 'red' } })
      mocks.fetchFoods.mockResolvedValue({ data: CATALOG.foods, error: null })
      mocks.loadStarter.mockResolvedValue({ data: 191, error: null })
      setup()
      await userEvent.click(await screen.findByRole('button', { name: 'Cargar alimentos y platos' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Ya está cargado, pero no hemos podido leerlo. Vuelve a intentarlo.')
      await userEvent.click(screen.getByRole('button', { name: 'Cargar alimentos y platos' }))
      await waitFor(() => expect(screen.queryByText('Tu catálogo está vacío.')).not.toBeInTheDocument())
      expect(mocks.loadStarter).toHaveBeenCalledTimes(1)
    })

    it('con el catálogo vacío la tarjeta es el único aviso de la revisión', async () => {
      mocks.fetchFoods.mockResolvedValue({ data: [], error: null })
      mocks.fetchDishes.mockResolvedValue({ data: [], error: null })
      setup()
      await pasteAndReview(DIET_JSON)
      expect(await screen.findByText('Tu catálogo está vacío.')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: /Para resolver/ })).not.toBeInTheDocument()
      expect(screen.getByText('Platos nuevos (2)')).toBeInTheDocument()
      expect(screen.queryByText(/que no encontramos/)).not.toBeInTheDocument()
    })

    it('muestra el error si no se puede cargar el catálogo inicial', async () => {
      mocks.fetchFoods.mockResolvedValue({ data: [], error: null })
      mocks.loadStarter.mockResolvedValue({ data: null, error: { message: 'No se pudo cargar.' } })
      setup()
      await userEvent.click(await screen.findByRole('button', { name: 'Cargar alimentos y platos' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar.')
    })

    it('en la revisión con catálogo vacío, cargar y volver a emparejar quita los alimentos que ya existen', async () => {
      mocks.fetchFoods.mockResolvedValueOnce({ data: [], error: null })
      mocks.fetchFoods.mockResolvedValue({ data: CATALOG.foods, error: null })
      mocks.loadStarter.mockResolvedValue({ data: 191, error: null })
      setup()
      await pasteAndReview(DIET_JSON)
      expect(await screen.findByText('Alimentos nuevos (2)')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Cargar y volver a emparejar' }))
      expect(await screen.findByText('Alimentos nuevos (1)')).toBeInTheDocument()
      expect(screen.queryByText('Tu catálogo está vacío.')).not.toBeInTheDocument()
    })

    it('un alimento desconocido se crea sin datos, impide guardar y lleva el foco a la sección', async () => {
      setup()
      await pasteAndReview(withKefir())
      expect(await screen.findByText('Por revisar (1)')).toBeInTheDocument()
      expect(screen.getAllByText('Sin datos').length).toBeGreaterThan(0)
      expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeDisabled()
      await userEvent.click(screen.getByRole('button', { name: 'Ir a: 1 alimento sin datos' }))
      expect(document.getElementById('diet-new-foods')).toHaveFocus()
      expect(mocks.importDiet).not.toHaveBeenCalled()
    })

    it('«Usar este» cambia el alimento por uno existente y se puede deshacer', async () => {
      mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
      setup()
      await pasteAndReview(withKefir())
      await userEvent.click(await screen.findByRole('button', { name: /^Kéfir/ }))
      expect(await screen.findByRole('heading', { name: 'Alimento de la dieta' })).toBeInTheDocument()
      await pickOption(screen.getByLabelText('Usar uno que ya tengo'), 'Tomate')
      await userEvent.click(screen.getByRole('button', { name: 'Usar Tomate' }))

      expect(await screen.findByText('Usan otro alimento (1)')).toBeInTheDocument()
      expect(screen.getByText('Usa: Tomate')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: /Kéfir.*Usa: Tomate/ }))
      await pickOption(screen.getByLabelText('Usar uno que ya tengo'), 'No, crear «Kéfir»')
      await userEvent.click(screen.getByRole('button', { name: 'Listo' }))
      expect(await screen.findByText('Por revisar (1)')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Guardar y elegir las opciones' })).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: /^Kéfir/ }))
      await pickOption(screen.getByLabelText('Usar uno que ya tengo'), 'Tomate')
      await userEvent.click(screen.getByRole('button', { name: 'Usar Tomate' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Guardar y elegir las opciones' }))
      expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
      const payload = mocks.importDiet.mock.calls[0][1]
      expect(payload.foods).toHaveLength(1)
      const items = payload.diet.slots.flatMap((slot: { options: Array<{ items: Array<{ food_id: string | null }> }> }) =>
        slot.options.flatMap((option) => option.items),
      )
      expect(items.map((item: { food_id: string | null }) => item.food_id)).toContain('f-tomate')
    })

    it('completar los datos permite guardar el alimento creado', async () => {
      mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
      setup()
      await pasteAndReview(withKefir())
      await userEvent.click(await screen.findByRole('button', { name: /^Kéfir/ }))
      await openManualFood()
      await userEvent.type(await screen.findByLabelText('Kcal'), '61')
      await userEvent.type(screen.getByLabelText('Proteína en gramos'), '3')
      await userEvent.type(screen.getByLabelText('Hidratos en gramos'), '4')
      await userEvent.type(screen.getByLabelText('Grasa en gramos'), '3')
      await userEvent.click(screen.getByRole('button', { name: 'Listo' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Guardar y elegir las opciones' }))

      expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
      const names = mocks.importDiet.mock.calls[0][1].foods.map((food: { name: string }) => food.name)
      expect(names).toEqual(expect.arrayContaining(['Kéfir', 'Curry en polvo']))
    })

    it('con muchos alimentos listos los pliega tras un botón', async () => {
      const json = JSON.parse(DIET_JSON)
      const extra = ['Tofu', 'Seitán', 'Quinoa'].map((nombre) => ({
        nombre, tipo: 'otro', kcal: 10, proteina: 1, hidratos: 1, grasa: 1, tienda: 'otra', ubicacion: 'despensa', basico: false,
      }))
      json.alimentos_nuevos.push(...extra)
      json.comidas[1].opciones[0].elementos.push(...extra.map((item) => ({ alimento: item.nombre, cantidad: 10 })), { alimento: 'Kéfir', cantidad: 1 })
      setup()
      await pasteAndReview(JSON.stringify(json))
      const toggle = await screen.findByRole('button', { name: /Ver los 4 listos/ })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await userEvent.click(toggle)
      expect(screen.getByRole('button', { name: /Ocultar los 4 listos/ })).toHaveAttribute('aria-expanded', 'true')
    })

    it('con un solo alimento listo el botón va en singular', async () => {
      setup()
      await pasteAndReview(withKefir())
      const toggle = await screen.findByRole('button', { name: /Ver el listo/ })
      await userEvent.click(toggle)
      expect(screen.getByRole('button', { name: /Ocultar el listo/ })).toBeInTheDocument()
    })

    describe('parecidos y cambios', () => {
      const withPollo = () => {
        const json = JSON.parse(DIET_JSON)
        json.comidas[1].opciones[0].elementos.push({ alimento: 'Pollo troceado', cantidad: 100 })
        return JSON.stringify(json)
      }

      it('«Usar X» acepta el parecido de un toque y «Deshacer» lo devuelve', async () => {
        setup()
        await pasteAndReview(withPollo())
        expect(screen.queryByText(/^Parecido:/)).not.toBeInTheDocument()
        await userEvent.click(await screen.findByRole('button', { name: 'Usar Pechuga de pollo en lugar de Pollo troceado' }))
        expect(await screen.findByText('Usan otro alimento (1)')).toBeInTheDocument()
        expect(screen.getByText('Usa: Pechuga de pollo')).toBeInTheDocument()

        await userEvent.click(screen.getByRole('button', { name: 'Deshacer el cambio de Pollo troceado' }))
        expect(await screen.findByText('Por revisar (1)')).toBeInTheDocument()
        expect(screen.queryByText('Usan otro alimento (1)')).not.toBeInTheDocument()
      })

      it('la ficha ofrece los parecidos como botones y enseña el elegido antes de confirmar', async () => {
        setup()
        await pasteAndReview(withPollo())
        await userEvent.click(await screen.findByRole('button', { name: /^Pollo troceado/ }))
        expect(screen.getByText('Comprueba el tipo, la tienda y la ubicación: los hemos puesto por defecto.')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Pechuga de pollo' }))
        expect(screen.getByLabelText('Usar uno que ya tengo')).toHaveAccessibleName('Usar uno que ya tengo Pechuga de pollo')
        expect(screen.getByText(/kcal · P/)).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Usar Pechuga de pollo' }))
        expect(await screen.findByText('Usan otro alimento (1)')).toBeInTheDocument()
      })

      it('en una cadena A→B→C la ficha de A se abre en el destino final y volver no deshace nada', async () => {
        const json = JSON.parse(withPollo())
        json.comidas[1].opciones[0].elementos.push({ alimento: 'Kéfir', cantidad: 100 })
        setup()
        await pasteAndReview(JSON.stringify(json))
        // Kéfir → Pollo troceado (nuevo), y Pollo troceado → Pechuga de pollo.
        await userEvent.click(await screen.findByRole('button', { name: /^Kéfir/ }))
        await pickOption(screen.getByLabelText('Usar uno que ya tengo'), 'Pollo troceado (nuevo)')
        await userEvent.click(screen.getByRole('button', { name: 'Usar Pollo troceado' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Usar Pechuga de pollo en lugar de Pollo troceado' }))

        await userEvent.click(await screen.findByRole('button', { name: /Kéfir.*Usa: Pechuga de pollo/ }))
        expect(screen.getByLabelText('Usar uno que ya tengo')).toHaveAccessibleName('Usar uno que ya tengo Pechuga de pollo')
        expect(screen.getByRole('button', { name: 'Usar Pechuga de pollo' })).toBeInTheDocument()
        await pickOption(screen.getByLabelText('Usar uno que ya tengo'), 'No, crear «Kéfir»')
        // Con el cambio sin aplicar, volver pregunta antes de tirarlo.
        await userEvent.click(screen.getByRole('button', { name: 'Volver a la revisión' }))
        const asking = screen.getByRole('group', { name: /¿Volver a la revisión\?/ })
        await userEvent.click(within(asking).getByRole('button', { name: 'Volver a la revisión' }))
        expect(await screen.findByText('Usan otro alimento (2)')).toBeInTheDocument()
      })

      it('volver de la ficha de un alimento con cambios sin aplicar pregunta; sin cambios vuelve directo', async () => {
        setup()
        await pasteAndReview(withPollo())
        await userEvent.click(await screen.findByRole('button', { name: /^Pollo troceado/ }))
        await userEvent.click(screen.getByRole('button', { name: 'Volver a la revisión' }))
        expect(await screen.findByRole('button', { name: 'Guardar y elegir las opciones' })).toBeInTheDocument()

        await userEvent.click(await screen.findByRole('button', { name: /^Pollo troceado/ }))
        await userEvent.type(screen.getByLabelText('Nombre'), ' bueno')
        await userEvent.click(screen.getByRole('button', { name: 'Volver a la revisión' }))
        expect(screen.getByRole('group', { name: /¿Volver a la revisión\?/ })).toHaveTextContent('Los cambios de este alimento')
        await userEvent.click(screen.getByRole('button', { name: 'Seguir aquí' }))
        expect(screen.getByLabelText('Nombre')).toHaveValue('Pollo troceado bueno')
      })
    })
  })
})

describe('ImportDietPage: «o» y café con leche', () => {
  const BREAKFAST_JSON = JSON.stringify({
    version: 1,
    semanas: 1,
    comidas: [
      {
        comida: 'desayuno',
        opciones: [
          {
            nombre: 'Tostada',
            elementos: [{ alimento: 'Pechuga de pollo', cantidad: 60, alternativas: [{ alimento: 'Tomate', cantidad: 80 }] }],
          },
        ],
      },
    ],
  })
  const named = (id: string, name: string) => ({ ...CATALOG.foods[0], id, name, units: [] })

  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchChosenMeals.mockResolvedValue({ data: [], error: null })
    noAgentDraft()
    mocks.useAutoImport.mockReturnValue({ state: { phase: 'idle' }, start: vi.fn(), cancel: vi.fn(), consume: mocks.consume })
    window.scrollTo = vi.fn()
    mocks.fetchFoods.mockResolvedValue({
      data: [...CATALOG.foods, named('f-milk', 'Leche Puleva Omega 3'), named('f-coffee', 'Café')],
      error: null,
    })
    mocks.fetchDishes.mockResolvedValue({ data: CATALOG.dishes, error: null })
    mocks.fetchDiets.mockResolvedValue({ data: [], error: null })
    mocks.fetchLatestDrink.mockResolvedValue({ data: null, error: null })
    mocks.ensureGenerics.mockResolvedValue({ data: 0, error: null })
    mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
    localStorage.clear()
  })

  it('la revisión enseña el «o» en una sola línea', async () => {
    setup()
    await pasteAndReview(BREAKFAST_JSON)
    await openOverview()
    expect(await screen.findByRole('heading', { name: 'Lo que lleva «o» (1)' })).toBeInTheDocument()
    expect(screen.getByRole('listitem')).toHaveTextContent('Desayuno · TostadaPechuga de pollo 60 g o Tomate 80 g')
  })

  it('la revisión enseña el café con leche que se va a guardar', async () => {
    setup()
    await pasteAndReview(BREAKFAST_JSON)
    await openOverview()

    expect(await screen.findByRole('heading', { name: 'Café con leche del desayuno' })).toBeInTheDocument()
    expect(screen.getByText('150 g de Leche Puleva Omega 3 · Café')).toBeInTheDocument()
  })

  it('guarda el «o», propone el café con leche de la casa y va a «Elige tus opciones»', async () => {
    setup()
    await pasteAndReview(BREAKFAST_JSON)
    await userEvent.click(await screen.findByRole('button', { name: 'Guardar y elegir las opciones' }))
    expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
    const { diet } = mocks.importDiet.mock.calls[0][1]
    expect(diet).toMatchObject({
      breakfast_coffee_food_id: 'f-coffee',
      breakfast_milk_food_id: 'f-milk',
      breakfast_milk_g: 150,
      breakfast_drink_chosen: true,
    })
    expect(diet.slots[0].options[0].items.map((item: { alt_group: number; selected: boolean }) => [item.alt_group, item.selected])).toEqual([
      [1, true],
      [1, false],
    ])
  })

  it('propone la leche de la última dieta', async () => {
    mocks.fetchLatestDrink.mockResolvedValue({ data: { coffeeFoodId: null, milkFoodId: 'f-milk', milkGrams: 200 }, error: null })
    setup()
    await pasteAndReview(BREAKFAST_JSON)
    await userEvent.click(await screen.findByRole('button', { name: 'Guardar y elegir las opciones' }))
    await screen.findByText('Opciones de la dieta')
    expect(mocks.importDiet.mock.calls[0][1].diet).toMatchObject({ breakfast_coffee_food_id: null, breakfast_milk_g: 200 })
  })

  it('si no puede leer la última leche, lo dice en lugar de proponer otra', async () => {
    mocks.fetchLatestDrink.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido preparar la importación')
  })
})

describe('ImportDietPage: copiar y pegar, archivo .json y un solo guardado', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchChosenMeals.mockResolvedValue({ data: [], error: null })
    noAgentDraft()
    mocks.useAutoImport.mockReturnValue({ state: { phase: 'idle' }, start: vi.fn(), cancel: vi.fn(), consume: mocks.consume })
    window.scrollTo = vi.fn()
    mocks.fetchFoods.mockResolvedValue({ data: CATALOG.foods, error: null })
    mocks.fetchDishes.mockResolvedValue({ data: CATALOG.dishes, error: null })
    mocks.fetchDiets.mockResolvedValue({ data: [], error: null })
    mocks.fetchLatestDrink.mockResolvedValue({ data: null, error: null })
    mocks.ensureGenerics.mockResolvedValue({ data: 0, error: null })
    localStorage.clear()
  })

  it('un JSON cortado se dice en claro, enseña el tamaño y no deja revisar', async () => {
    setup()
    await openPaste()
    await userEvent.click(await screen.findByLabelText('JSON de la dieta'))
    await userEvent.paste(DIET_JSON.slice(0, 200))

    expect(screen.getByRole('alert')).toHaveTextContent('Parece que falta el final del JSON: pégalo entero o sube el archivo.')
    expect(screen.getByText('Incompleto')).toBeInTheDocument()
    expect(screen.getByText(/200 caracteres · 1 KB/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revisar dieta' })).toBeDisabled()
  })

  it('con un JSON entero dice cuántas semanas y platos lleva y activa «Revisar dieta»', async () => {
    setup()
    await openPaste()
    await userEvent.click(await screen.findByLabelText('JSON de la dieta'))
    await userEvent.paste(DIET_JSON)

    expect(screen.getByText('JSON válido · 1 semana · 2 platos')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revisar dieta' })).toBeEnabled()
  })

  it('un .json subido en el selector del PDF va directo a la revisión', async () => {
    setup()
    const file = new File([DIET_JSON], 'dieta.json', { type: 'application/json' })
    await userEvent.upload(await screen.findByLabelText('Archivo de la dieta'), file)

    expect(await screen.findByRole('heading', { name: 'Revisa la dieta' })).toBeInTheDocument()
    expect(localStorage.getItem('diet-import-text')).toBe(DIET_JSON)
  })

  it('un .json cortado se queda en el cuadro con su aviso', async () => {
    setup()
    const file = new File([DIET_JSON.slice(0, 150)], 'dieta.json', { type: 'application/json' })
    await userEvent.upload(await screen.findByLabelText('Archivo de la dieta'), file)

    expect(await screen.findByLabelText('JSON de la dieta')).toHaveValue(DIET_JSON.slice(0, 150))
    expect(screen.getByText('Incompleto')).toBeInTheDocument()
  })

  describe('«Guardar y dejar las opciones propuestas»', () => {
    const SAVED = testDiet('new1', '2026-11-01', [slot('s-lunch', 'lunch', 1, 1, [option('o-curry', 'Curry'), option('o-lentejas', 'Lentejas')])])

    async function reviewReady() {
      mocks.importDiet.mockResolvedValue({ data: 'new1', error: null })
      mocks.fetchDiet.mockResolvedValue({ data: SAVED, error: null })
      mocks.setDietChoices.mockResolvedValue({ data: null, error: null })
      setup()
      await pasteAndReview(DIET_JSON)
      await screen.findByRole('heading', { name: 'Revisa la dieta' })
    }

    it('encadena dieta y opciones y va a la ficha de la dieta', async () => {
      await reviewReady()
      await userEvent.click(await screen.findByRole('button', { name: 'Guardar y dejar las opciones propuestas' }))

      expect(await screen.findByText('Ficha de la dieta')).toBeInTheDocument()
      expect(lastRouter.state.location.state).toEqual({ dietSaved: true })
      expect(mocks.importDiet).toHaveBeenCalledTimes(1)
      expect(mocks.setDietChoices).toHaveBeenCalledWith(
        'h1',
        'new1',
        expect.objectContaining({
          options: [
            { id: 'o-curry', selected: true },
            { id: 'o-lentejas', selected: false },
          ],
        }),
      )
      expect(localStorage.getItem('diets:choices:new1:confirmed')).toBe('1')
    })

    it('si las opciones no se guardan, la dieta ya está y se pasa a «Elige tus opciones»', async () => {
      await reviewReady()
      mocks.setDietChoices.mockResolvedValue({ data: null, error: { message: 'boom' } })
      await userEvent.click(await screen.findByRole('button', { name: 'Guardar y dejar las opciones propuestas' }))

      expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
      expect(mocks.importDiet).toHaveBeenCalledTimes(1)
    })

    it('«Guardar y elegir las opciones» no guarda opciones', async () => {
      await reviewReady()
      await userEvent.click(await screen.findByRole('button', { name: 'Guardar y elegir las opciones' }))

      expect(await screen.findByText('Opciones de la dieta')).toBeInTheDocument()
      expect(lastRouter.state.location.state).toEqual({ fromImport: true })
      expect(mocks.setDietChoices).not.toHaveBeenCalled()
    })
  })
})
