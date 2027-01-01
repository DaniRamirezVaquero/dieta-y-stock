import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'

import { ProfilePage } from './ProfilePage'
import { ACTIVITY_HINT_WITH_HEALTH } from './profile/ProfileForm'

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  fetchMembers: vi.fn(),
  fetchProfiles: vi.fn(),
  fetchMeasurements: vi.fn(),
  fetchDailyActivity: vi.fn(),
  fetchMealTimes: vi.fn(),
  saveMealTimes: vi.fn(),
  fetchDayCutoff: vi.fn(),
  saveDayCutoff: vi.fn(),
  fetchFoods: vi.fn(),
  saveProfile: vi.fn(),
  fetchMyReader: vi.fn(),
  fetchTargetPeriods: vi.fn(),
  saveKcalCorrection: vi.fn(),
  setProgressSharing: vi.fn(),
  restoreKcalCorrection: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/reader', () => ({ fetchMyReader: mocks.fetchMyReader }))
vi.mock('@/lib/targetPeriods', async (original) => ({
  ...(await original<object>()),
  fetchTargetPeriods: mocks.fetchTargetPeriods,
}))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/activity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/activity')>()),
  fetchDailyActivity: mocks.fetchDailyActivity,
}))
vi.mock('@/lib/household', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/household')>()),
  fetchMembers: mocks.fetchMembers,
  setProgressSharing: mocks.setProgressSharing,
}))
vi.mock('@/lib/foods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foods')>()),
  fetchFoods: mocks.fetchFoods,
}))
vi.mock('@/lib/profiles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/profiles')>()),
  fetchProfiles: mocks.fetchProfiles,
  fetchMeasurements: mocks.fetchMeasurements,
  fetchMealTimes: mocks.fetchMealTimes,
  saveMealTimes: mocks.saveMealTimes,
  fetchDayCutoff: mocks.fetchDayCutoff,
  saveDayCutoff: mocks.saveDayCutoff,
  saveProfile: mocks.saveProfile,
  saveKcalCorrection: mocks.saveKcalCorrection,
  restoreKcalCorrection: mocks.restoreKcalCorrection,
}))

const MEMBERS = [
  { userId: 'u1', role: 'admin', displayName: 'Daniel', color: 'p1' },
  { userId: 'u2', role: 'viewer', displayName: 'Pareja', color: 'p2' },
]

const PROFILE = {
  userId: 'u1',
  sex: 'male',
  birthDate: '1990-05-10',
  heightCm: 178,
  activityLevel: 'light',
  goal: 'lose_fat',
  goalAdjustmentPct: -20,
  proteinGPerKg: 2,
  proteinMinGPerKg: 1.6,
  fatGPerKg: 0.8,
  lunchSharePct: 55,
  shakeEnabled: false,
  shakeMeal: 'snack',
  shakeFoodId: null,
  shakeReplacesMeal: false,
}

const FOODS = [
  { id: 'f-pollo', name: 'Pechuga de pollo', category: 'protein', portionUnitId: null },
  { id: 'f-whey', name: 'Proteína whey', category: 'protein', portionUnitId: null },
  { id: 'f-pan', name: 'Pan', category: 'carb', portionUnitId: null },
]

const MEASUREMENT = {
  id: 'm1',
  userId: 'u1',
  measuredOn: '2026-10-24',
  source: 'tanita',
  weightKg: 80,
  bodyFatPct: 20,
  muscleMassKg: null,
  boneMassKg: null,
  waterPct: null,
  visceralFat: null,
  deviceBmrKcal: null,
  waistCm: null,
  hipCm: null,
  chestCm: null,
  bicepsRightCm: null,
  bicepsLeftCm: null,
  quadRightCm: null,
  quadLeftCm: null,
  gluteCm: null,
  notes: null,
}

function setup(viewer: 'u1' | 'u2', profileOf: 'u1' | 'u2') {
  mocks.useAuth.mockReturnValue({
    status: 'signedIn',
    session: { user: { id: viewer } },
    membership: {
      householdId: 'h1',
      householdName: 'Casa',
      role: viewer === 'u1' ? 'admin' : 'viewer',
      displayName: 'x',
    },
  })
  const router = createMemoryRouter(
    [
      { path: '/mas', element: <p>Pantalla Más</p> },
      { path: '/mas/perfil/:userId', element: <ProfilePage /> },
    ],
    { initialEntries: [`/mas/perfil/${profileOf}`] },
  )
  render(<RouterProvider router={router} />)
}

// #186: cada grupo se abre tocando su cabecera y se guarda por separado.
const openGroup = async (title: string) => userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${title}`) }))
const saveGroup = () => userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

describe('ProfilePage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchMembers.mockResolvedValue({ data: MEMBERS, error: null })
    mocks.fetchProfiles.mockResolvedValue({ data: [PROFILE], error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: [MEASUREMENT], error: null })
    mocks.fetchDailyActivity.mockResolvedValue({ data: [], error: null })
    mocks.fetchFoods.mockResolvedValue({ data: FOODS, error: null })
    mocks.fetchMealTimes.mockResolvedValue({ data: DEFAULT_MEAL_TIMES, error: null })
    mocks.fetchDayCutoff.mockResolvedValue({ data: '04:00', error: null })
    mocks.fetchMyReader.mockResolvedValue({ data: { kind: 'none' }, error: null })
    mocks.fetchTargetPeriods.mockResolvedValue({ data: [], error: null })
  })

  it('«Tu nutricionista» sale en el perfil propio y nombra a la otra persona', async () => {
    setup('u1', 'u1')
    expect(await screen.findByRole('heading', { name: 'Tu nutricionista' })).toBeInTheDocument()
    expect(await screen.findByText('Nada de Pareja, ni el stock ni la compra')).toBeInTheDocument()
    expect(mocks.fetchMyReader).toHaveBeenCalledWith('u1')
  })

  it('no sale en el perfil de otra persona, ni siendo admin', async () => {
    setup('u1', 'u2')
    expect(await screen.findByRole('heading', { name: 'Objetivo diario' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Tu nutricionista' })).not.toBeInTheDocument()
    expect(mocks.fetchMyReader).not.toHaveBeenCalled()
  })

  it('guarda el horario de comidas de laborable y fin de semana', async () => {
    mocks.saveMealTimes.mockResolvedValue({ data: DEFAULT_MEAL_TIMES, error: null })
    setup('u1', 'u1')

    const lunch = await screen.findByLabelText('Almuerzo')
    expect(lunch).toHaveValue('14:30')
    await userEvent.clear(lunch)
    await userEvent.type(lunch, '14:00')
    // Se guarda al salir del campo, sin botón.
    await userEvent.tab()

    expect(mocks.saveMealTimes).toHaveBeenCalledWith(
      'h1',
      'u1',
      expect.objectContaining({
        workday: expect.objectContaining({ lunch: '14:00' }),
        weekend: expect.objectContaining({ lunch: '14:30' }),
      }),
    )
    expect(await screen.findByText('Guardado.')).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('button', { name: 'Guardar horario' })).not.toBeInTheDocument()

    // El fin de semana se edita aparte y se guarda de la misma manera, con las horas de laborable ya guardadas.
    await userEvent.click(screen.getByRole('button', { name: 'Fin de semana' }))
    const weekendLunch = screen.getByLabelText('Almuerzo')
    expect(weekendLunch).toHaveValue('14:30')
    await userEvent.clear(weekendLunch)
    await userEvent.type(weekendLunch, '15:00')
    await userEvent.tab()
    expect(mocks.saveMealTimes).toHaveBeenLastCalledWith(
      'h1',
      'u1',
      expect.objectContaining({
        workday: expect.objectContaining({ lunch: '14:00' }),
        weekend: expect.objectContaining({ lunch: '15:00' }),
      }),
    )
  })

  it('guarda a qué hora empieza el día al salir del campo y lo recuerda en el móvil', async () => {
    mocks.saveDayCutoff.mockResolvedValue({ data: '05:00', error: null })
    setup('u1', 'u1')

    const start = await screen.findByLabelText('El día empieza a las')
    expect(start).toHaveValue('04:00')
    fireEvent.change(start, { target: { value: '05:00' } })
    fireEvent.blur(start)

    expect(mocks.saveDayCutoff).toHaveBeenCalledWith('h1', 'u1', '05:00')
    expect(await screen.findByText('Guardado.')).toBeInTheDocument()
    expect(localStorage.getItem('day-cutoff:u1')).toBe('05:00')
  })

  it('no vuelve a guardar si salir del campo no cambia nada', async () => {
    setup('u1', 'u1')
    await userEvent.click(await screen.findByLabelText('Almuerzo'))
    await userEvent.tab()
    expect(mocks.saveMealTimes).not.toHaveBeenCalled()
  })

  it('una hora vacía no se guarda y lo explica', async () => {
    setup('u1', 'u1')
    const lunch = await screen.findByLabelText('Almuerzo')
    await userEvent.clear(lunch)
    await userEvent.tab()
    expect(await screen.findByText(/Escribe una hora válida/)).toHaveAttribute('role', 'alert')
    expect(mocks.saveMealTimes).not.toHaveBeenCalled()
  })

  it('avisa si el horario no se pudo cargar ni guardar', async () => {
    mocks.fetchMealTimes.mockResolvedValue({ data: null, error: { message: 'No se ha podido cargar el horario.' } })
    mocks.saveMealTimes.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar el horario.' } })
    setup('u1', 'u1')

    expect(await screen.findByText('No se ha podido cargar el horario.')).toHaveAttribute('role', 'alert')
    const lunch = screen.getByLabelText('Almuerzo')
    await userEvent.clear(lunch)
    await userEvent.type(lunch, '14:00')
    await userEvent.tab()
    expect(await screen.findByText('No se ha podido guardar el horario.')).toBeInTheDocument()
    expect(screen.queryByText('Guardado.')).not.toBeInTheDocument()
  })

  it('en solo lectura no hay formulario de horario', async () => {
    setup('u2', 'u1')
    await screen.findByText('Solo Daniel puede cambiar sus datos.')
    expect(screen.queryByLabelText('Almuerzo')).not.toBeInTheDocument()
  })

  it('la pareja ve formularios en su propio perfil', async () => {
    setup('u2', 'u2')

    expect(await screen.findByRole('button', { name: 'Rellenar' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Progreso' })).toHaveAttribute('href', '/mas/progreso?persona=u2')
  })

  it('la pareja ve el perfil de Daniel en solo lectura', async () => {
    setup('u2', 'u1')

    expect(await screen.findByText('Solo Daniel puede cambiar sus datos.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Objetivo/ })).not.toBeInTheDocument()
    for (const title of ['Objetivo', 'Comidas y batido', 'Actividad', 'Datos personales']) {
      expect(screen.getByRole('heading', { name: new RegExp(`^${title}(?! diario)`) })).toBeInTheDocument()
    }
    expect(screen.getByText(/Cómo sale/)).toBeInTheDocument()
  })

  it('el admin edita también el perfil de la pareja', async () => {
    setup('u1', 'u2')

    expect(await screen.findByRole('button', { name: 'Rellenar' })).toBeInTheDocument()
  })

  it('el resumen enseña los valores de cada grupo sin abrirlo', async () => {
    setup('u1', 'u1')

    expect(await screen.findByRole('button', { name: /^Objetivo/ })).toHaveTextContent('Perder grasa · Manual')
    expect(screen.getByRole('button', { name: /^Objetivo/ })).toHaveTextContent('Ajuste −20 % · proteína 2 g/kg · grasa 0,8 g/kg')
    expect(screen.getByRole('button', { name: /^Comidas y batido/ })).toHaveTextContent('Sin batido')
    expect(screen.getByRole('button', { name: /^Actividad/ })).toHaveTextContent('Sin actividad real')
    expect(screen.getByRole('button', { name: /^Datos personales/ })).toHaveTextContent('Hombre · 10 may 1990 · 178 cm')
    expect(screen.queryByRole('textbox', { name: 'Altura (cm)' })).not.toBeInTheDocument()
  })

  it('con cambios sin guardar pide guardar o cancelar antes de abrir otro grupo', async () => {
    setup('u1', 'u1')

    await openGroup('Datos personales')
    await userEvent.type(screen.getByLabelText('Altura (cm)'), '1')
    await openGroup('Actividad')

    expect(screen.getByRole('alert')).toHaveTextContent('Guarda o cancela los cambios de «Datos personales»')
    expect(screen.queryByLabelText('Actividad')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    await openGroup('Actividad')
    expect(screen.getByLabelText('Actividad')).toBeInTheDocument()
    await openGroup('Datos personales')
    expect(screen.getByLabelText('Altura (cm)')).toHaveValue('178')
    expect(mocks.saveProfile).not.toHaveBeenCalled()
  })

  it('un perfil nuevo pide solo lo necesario', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [], error: null })
    setup('u1', 'u1')

    await userEvent.click(await screen.findByRole('button', { name: 'Rellenar' }))
    expect(screen.getByRole('button', { name: 'Guardar perfil' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Paso 1 de 2: tus datos' })).toHaveFocus()
    expect(screen.getByText('Lo demás ya viene puesto')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Manual' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Almuerzo (%)')).not.toBeInTheDocument()
  })

  it('guarda el perfil con los números parseados', async () => {
    mocks.saveProfile.mockResolvedValue({ data: PROFILE, error: null })
    setup('u1', 'u1')

    await openGroup('Actividad')
    await userEvent.selectOptions(screen.getByLabelText('Actividad'), 'moderate')
    mocks.saveProfile.mockResolvedValueOnce({ data: { ...PROFILE, activityLevel: 'moderate' }, error: null })
    await saveGroup()
    await openGroup('Datos personales')
    await userEvent.clear(screen.getByLabelText('Altura (cm)'))
    await userEvent.type(screen.getByLabelText('Altura (cm)'), '178,5')
    await saveGroup()

    expect(mocks.saveProfile).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ userId: 'u1', heightCm: 178.5, activityLevel: 'moderate', goalAdjustmentPct: -20 }),
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      false,
    )
    expect(await screen.findByText('Guardado')).toBeInTheDocument()
  })

  it('la proteína mínima viene rellena y se guarda con el perfil', async () => {
    mocks.saveProfile.mockResolvedValue({ data: PROFILE, error: null })
    setup('u1', 'u1')

    await openGroup('Objetivo')
    const field = await screen.findByLabelText('Proteína mínima (g/kg)')
    expect(field).toHaveValue('1,6')
    await userEvent.clear(field)
    await userEvent.type(field, '1,8')
    await saveGroup()

    expect(mocks.saveProfile).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ proteinGPerKg: 2, proteinMinGPerKg: 1.8 }),
      expect.any(String),
      false,
    )
  })

  it('la casilla «Usar mi actividad real» se guarda con el perfil', async () => {
    mocks.saveProfile.mockResolvedValue({ data: PROFILE, error: null })
    setup('u1', 'u1')

    await openGroup('Actividad')
    const box = await screen.findByRole('checkbox', { name: 'Usar la actividad real (Health Connect)' })
    expect(box).not.toBeChecked()
    await userEvent.click(box)
    await saveGroup()

    expect(mocks.saveProfile).toHaveBeenCalledWith('h1', expect.objectContaining({ useHealthActivity: true }), expect.any(String), false)
  })

  it('con la casilla marcada, la ayuda de «Actividad» dice que es el respaldo', async () => {
    setup('u1', 'u1')
    await openGroup('Actividad')
    const box = await screen.findByRole('checkbox', { name: 'Usar la actividad real (Health Connect)' })
    expect(screen.queryByText(ACTIVITY_HINT_WITH_HEALTH)).toBeNull()
    await userEvent.click(box)
    expect(screen.getByText(ACTIVITY_HINT_WITH_HEALTH)).toBeInTheDocument()
  })

  it('activar el batido muestra momento y proteína, propone la whey y no pide dosis', async () => {
    mocks.saveProfile.mockResolvedValue({ data: PROFILE, error: null })
    setup('u1', 'u1')

    await openGroup('Comidas y batido')
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Usar el batido de whey' }))

    expect(screen.getByRole('button', { name: /^Proteína del batido/ })).toHaveAccessibleName('Proteína del batido Proteína whey')
    expect(screen.getByRole('button', { name: 'Media mañana' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Dosis (g)')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Media mañana' }))
    await userEvent.clear(screen.getByLabelText('Almuerzo (%)'))
    await userEvent.type(screen.getByLabelText('Almuerzo (%)'), '60')
    expect(screen.getByText('De lo que suman almuerzo y cena, el almuerzo se lleva el 60 % y la cena el 40 %.')).toBeInTheDocument()
    await saveGroup()

    expect(mocks.saveProfile).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({
        lunchSharePct: 60,
        shakeEnabled: true,
        shakeMeal: 'mid_morning',
        shakeFoodId: 'f-whey',
        shakeReplacesMeal: false,
      }),
      expect.any(String),
      false,
    )
  })

  it('«Prefiero el batido» sale con el batido, empieza en «Además de la comida» y se guarda el cambio', async () => {
    mocks.saveProfile.mockResolvedValue({ data: PROFILE, error: null })
    setup('u1', 'u1')

    await openGroup('Comidas y batido')
    expect(screen.queryByRole('group', { name: 'Prefiero el batido' })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Usar el batido de whey' }))
    expect(screen.getByRole('button', { name: 'Además de la comida' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'En vez de la comida' }))
    await saveGroup()

    expect(mocks.saveProfile).toHaveBeenCalledWith('h1', expect.objectContaining({ shakeReplacesMeal: true }), expect.any(String), false)
  })

  it('sin proteínas en el catálogo avisa de que falta la whey y el formulario sigue', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup('u1', 'u1')

    await openGroup('Comidas y batido')
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Usar el batido de whey' }))

    expect(screen.getByRole('button', { name: /^Proteína del batido/ })).toHaveAccessibleName('Proteína del batido Añade la whey en Alimentos')
  })

  it('si los alimentos no cargan, avisa y conserva la proteína guardada', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: null, error: { message: 'boom' } })
    mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, shakeEnabled: true, shakeFoodId: 'f-whey' }], error: null })
    setup('u1', 'u1')

    await openGroup('Comidas y batido')

    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar los alimentos')
    expect(screen.getByRole('button', { name: /^Proteína del batido/ })).toHaveAccessibleName('Proteína del batido Proteína guardada')
  })

  it('la whey va primero y el resto de proteínas bajo «Otras proteínas»', async () => {
    setup('u1', 'u1')

    await openGroup('Comidas y batido')
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Usar el batido de whey' }))

    await userEvent.click(screen.getByRole('button', { name: /^Proteína del batido/ }))
    expect(screen.getByRole('button', { name: 'Proteína whey' })).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Otras proteínas' })).getByRole('button', { name: 'Pechuga de pollo' })).toBeInTheDocument()
  })

  it('la proteína guardada aparece aunque no sea de tipo proteína', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, shakeEnabled: true, shakeFoodId: 'f-pan' }], error: null })
    setup('u1', 'u1')

    await openGroup('Comidas y batido')

    expect(await screen.findByRole('button', { name: /^Proteína del batido/ })).toHaveAccessibleName('Proteína del batido Pan')
  })

  it('una proteína con unidad de ración también se propone primero', async () => {
    mocks.fetchFoods.mockResolvedValue({
      data: [...FOODS, { id: 'f-huevo', name: 'Huevo', category: 'protein', portionUnitId: 'u1' }],
      error: null,
    })
    setup('u1', 'u1')

    await openGroup('Comidas y batido')
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Usar el batido de whey' }))

    await userEvent.click(screen.getByRole('button', { name: /^Proteína del batido/ }))
    expect(screen.queryByRole('list', { name: 'Otras proteínas' })).not.toContainElement(screen.getByRole('button', { name: 'Huevo' }))
  })

  it('la pareja ve los ajustes de comidas y batido de Daniel en solo lectura', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, shakeEnabled: true, shakeFoodId: 'f-whey' }], error: null })
    setup('u2', 'u1')

    expect(await screen.findByText('Almuerzo 55 % · cena 45 %')).toBeInTheDocument()
    expect(screen.getByText('Batido en la merienda · Proteína whey')).toBeInTheDocument()
  })

  // Auditoría UI/UX 12-12-2026: tocar el objetivo devolvía el −25 % de Navidad al −20 % sin avisar.
  it('cambiar de objetivo conserva el ajuste y ofrece el habitual', async () => {
    setup('u1', 'u1')
    await openGroup('Objetivo')
    const adjustment = await screen.findByLabelText('Ajuste (%)')
    await userEvent.clear(adjustment)
    await userEvent.type(adjustment, '-25')

    await userEvent.click(screen.getByRole('button', { name: 'Ganar músculo' }))
    expect(adjustment).toHaveValue('-25')

    await userEvent.click(screen.getByRole('button', { name: /Lo habitual en «Ganar músculo» es \+10 %/ }))
    expect(adjustment).toHaveValue('10')
    expect(screen.queryByRole('button', { name: /Lo habitual/ })).not.toBeInTheDocument()
  })

  it('tocar el objetivo ya elegido no toca el ajuste', async () => {
    setup('u1', 'u1')
    await openGroup('Objetivo')
    const adjustment = await screen.findByLabelText('Ajuste (%)')
    await userEvent.clear(adjustment)
    await userEvent.type(adjustment, '-25')
    const chosen = screen.getAllByRole('button', { pressed: true }).find((button) => /Perder grasa|Mantener|Ganar músculo/.test(button.textContent ?? ''))

    await userEvent.click(chosen!)

    expect(adjustment).toHaveValue('-25')
    expect(screen.queryByRole('button', { name: /Lo habitual/ })).not.toBeInTheDocument()
  })

  it('muestra el error al guardar el perfil', async () => {
    mocks.saveProfile.mockResolvedValue({ data: null, error: { message: 'Solo puedes cambiar tus propios datos.' } })
    setup('u1', 'u1')

    await openGroup('Objetivo')
    await saveGroup()

    expect(await screen.findByRole('alert')).toHaveTextContent('Solo puedes cambiar tus propios datos.')
  })

  it('redirige a Más si la persona no es del hogar', async () => {
    mocks.fetchMembers.mockResolvedValue({ data: [MEMBERS[1]], error: null })
    setup('u1', 'u1')

    expect(await screen.findByText('Pantalla Más')).toBeInTheDocument()
  })

  it('avisa si no se puede cargar', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: null, error: { message: 'red' } })
    setup('u1', 'u1')

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido cargar el perfil.')
  })

  const PERIOD = {
    id: 'p1',
    userId: 'u1',
    name: 'Navidad',
    startsOn: '2000-01-01',
    endsOn: '2999-01-06',
    goalAdjustmentPct: -10,
    proteinGPerKg: null,
    fatGPerKg: null,
  }

  it('ordena: objetivo, perfil, etapas, horario y nutricionista, sin «Peso y medidas»', async () => {
    setup('u1', 'u1')
    await screen.findByRole('heading', { name: 'Objetivo diario' })
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Objetivo diario',
      'Perfil',
      'Etapas',
      'Horario',
      'Tu progreso en casa',
      'Tu nutricionista',
    ])
    expect(screen.getByRole('link', { name: 'Progreso' })).toHaveAttribute('href', '/mas/progreso?persona=u1')
  })

  it('«Cambiar objetivo» abre el grupo «Objetivo» y le da el foco', async () => {
    setup('u1', 'u1')
    await userEvent.click(await screen.findByRole('button', { name: 'Cambiar objetivo' }))
    const group = screen.getByRole('button', { name: /^Objetivo/ })
    expect(group).toHaveAttribute('aria-expanded', 'true')
    expect(group).toHaveFocus()
    // Con el grupo ya abierto no lo cierra.
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar objetivo' }))
    expect(group).toHaveAttribute('aria-expanded', 'true')
  })

  it('«Cambiar objetivo» no descarta los cambios de otro grupo', async () => {
    setup('u1', 'u1')
    await openGroup('Datos personales')
    await userEvent.type(screen.getByLabelText('Altura (cm)'), '1')
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar objetivo' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Guarda o cancela los cambios de «Datos personales»')
    expect(screen.getByRole('button', { name: /^Objetivo/ })).toHaveAttribute('aria-expanded', 'false')
  })

  it('en solo lectura no hay «Cambiar objetivo»', async () => {
    setup('u2', 'u1')
    await screen.findByText('Solo Daniel puede cambiar sus datos.')
    expect(screen.queryByRole('button', { name: 'Cambiar objetivo' })).not.toBeInTheDocument()
  })

  it('con una etapa activa lo avisa en la tarjeta y en el grupo, y «Ver la etapa» lleva a ella', async () => {
    mocks.fetchTargetPeriods.mockResolvedValue({ data: [PERIOD], error: null })
    setup('u1', 'u1')

    expect(await screen.findByText(/^Ahora manda la etapa, hasta el /)).toBeInTheDocument()
    expect(screen.getByText(/^Después vuelve tu perfil: unas [\d.]+ kcal\.$/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar objetivo' }))
    expect(screen.getAllByText(/^Ahora manda la etapa, hasta el /)).toHaveLength(2)
    expect(screen.getByText(/^Hasta que acabe manda su ajuste; lo demás que guardes cuenta desde hoy\. Hoy, [\d.]+ kcal\.$/)).toBeInTheDocument()
    expect(screen.getByText(/^Sin etapa: −20 %/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ver la etapa' }))
    expect(screen.getByRole('heading', { name: 'Etapas' })).toHaveFocus()
  })

  it('con una etapa activa dice qué cambia hoy al tocar la proteína, y no el ajuste', async () => {
    mocks.fetchTargetPeriods.mockResolvedValue({ data: [PERIOD], error: null })
    setup('u1', 'u1')
    await openGroup('Objetivo')

    // El ajuste lo fija la etapa: cambiarlo no mueve nada hoy.
    await userEvent.clear(screen.getByLabelText('Ajuste (%)'))
    await userEvent.type(screen.getByLabelText('Ajuste (%)'), '-10')
    expect(screen.queryByText(/^Al guardar cambia ya lo de hoy/)).not.toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('Proteína (g/kg)'))
    await userEvent.type(screen.getByLabelText('Proteína (g/kg)'), '2,5')
    expect(screen.getByText(/^Al guardar cambia ya lo de hoy: proteína \d+ → \d+ g\.$/)).toBeInTheDocument()
  })

  it('con una etapa que trae proteína, cambiarla en el perfil no promete cambios hoy', async () => {
    mocks.fetchTargetPeriods.mockResolvedValue({ data: [{ ...PERIOD, proteinGPerKg: 2.2 }], error: null })
    setup('u1', 'u1')
    await openGroup('Objetivo')

    expect(screen.getByText(/^Hasta que acabe mandan su ajuste y su proteína;/)).toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Proteína (g/kg)'))
    await userEvent.type(screen.getByLabelText('Proteína (g/kg)'), '2,5')
    expect(screen.queryByText(/^Al guardar cambia ya lo de hoy/)).not.toBeInTheDocument()
  })

  it('la corrección va dentro del objetivo, con «Ver por qué» y «Quitar»', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, kcalCorrection: -120, kcalCorrectionOn: '2026-12-12' }], error: null })
    mocks.saveKcalCorrection.mockResolvedValue({ data: { kcalCorrection: 0, kcalCorrectionOn: null, kcalProposalOn: null }, error: null })
    setup('u1', 'u1')

    expect(await screen.findByText('Corrección: −120 kcal')).toBeInTheDocument()
    expect(screen.getByText(/Ya está sumada en tu objetivo\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver por qué' })).toHaveAttribute('href', '/mas/progreso?persona=u1')
    await userEvent.click(screen.getByRole('button', { name: 'Quitar' }))
    expect(mocks.saveKcalCorrection).toHaveBeenCalledWith('h1', 'u1', 0, expect.any(String))
    expect(screen.queryByText('Corrección: −120 kcal')).not.toBeInTheDocument()

    mocks.restoreKcalCorrection.mockResolvedValue({ data: { kcalCorrection: -120, kcalCorrectionOn: '2026-12-12' }, error: null })
    expect(screen.getByText('Corrección de −120 kcal quitada.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(mocks.restoreKcalCorrection).toHaveBeenCalledWith('h1', 'u1', -120, '2026-12-12')
    expect(await screen.findByText('Corrección: −120 kcal')).toBeInTheDocument()
  })

  it('una edad imposible se dice junto a «Nacimiento» y no se guarda', async () => {
    setup('u1', 'u1')
    await openGroup('Datos personales')
    fireEvent.change(screen.getByLabelText('Nacimiento'), { target: { value: '1901-01-01' } })
    await saveGroup()

    expect(screen.getByLabelText('Nacimiento')).toHaveAccessibleDescription('La edad va de 14 a 100 años. Revisa el año.')
    expect(screen.getByLabelText('Nacimiento')).toBeInvalid()
    expect(mocks.saveProfile).not.toHaveBeenCalled()
  })

  it('una cena antes que la merienda se avisa en la cena y no se guarda', async () => {
    setup('u1', 'u1')
    const dinner = await screen.findByLabelText('Cena')
    fireEvent.change(dinner, { target: { value: '12:00' } })
    fireEvent.blur(dinner)

    expect(dinner).toHaveAccessibleDescription('No puede ser antes que merienda (18:00).')
    expect(mocks.saveMealTimes).not.toHaveBeenCalled()
  })

  it('primer uso, paso 1: sin grupos de perfil ni etapas', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [], error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: [], error: null })
    setup('u1', 'u1')

    expect(await screen.findByRole('heading', { name: 'Paso 1 de 2: tus datos' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Paso 2 de 2: tu primer peso' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Perfil' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Etapas' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apuntar peso' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Horario' })).toBeInTheDocument()
  })

  it('primer uso, paso 2: datos hechos, «Apuntar peso» y sin etapas', async () => {
    mocks.fetchMeasurements.mockResolvedValue({ data: [], error: null })
    setup('u1', 'u1')

    expect(await screen.findByRole('heading', { name: 'Paso 2 de 2: tu primer peso' })).toBeInTheDocument()
    expect(screen.getByText('Guardados. Los cambias en «Perfil», aquí debajo.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Apuntar peso' })).toHaveAttribute('href', '/mas/progreso?persona=u1&pesar=1')
    expect(screen.getByRole('heading', { name: 'Perfil' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Etapas' })).not.toBeInTheDocument()
  })
})


// #339: «Compartir mi progreso» y el perfil de quien no lo comparte.
describe('ProfilePage: compartir el progreso', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchMembers.mockResolvedValue({ data: MEMBERS, error: null })
    mocks.fetchProfiles.mockResolvedValue({ data: [PROFILE, { ...PROFILE, userId: 'u2', kcalCorrection: 100, kcalCorrectionOn: '2026-10-01' }], error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: [MEASUREMENT, { ...MEASUREMENT, id: 'm2', userId: 'u2' }], error: null })
    mocks.fetchDailyActivity.mockResolvedValue({ data: [], error: null })
    mocks.fetchFoods.mockResolvedValue({ data: FOODS, error: null })
    mocks.fetchMealTimes.mockResolvedValue({ data: DEFAULT_MEAL_TIMES, error: null })
    mocks.fetchDayCutoff.mockResolvedValue({ data: '04:00', error: null })
    mocks.fetchMyReader.mockResolvedValue({ data: { kind: 'none' }, error: null })
    mocks.fetchTargetPeriods.mockResolvedValue({ data: [], error: null })
  })

  const toggle = () => screen.findByRole('switch', { name: 'Compartir mi progreso' })

  it('está encendido de inicio y se apaga al tocarlo', async () => {
    mocks.setProgressSharing.mockResolvedValue({ data: false, error: null })
    setup('u1', 'u1')
    expect(await toggle()).toBeChecked()

    await userEvent.click(await toggle())

    expect(mocks.setProgressSharing).toHaveBeenCalledWith('h1', false)
    expect(await toggle()).not.toBeChecked()
  })

  it('si no se puede guardar, vuelve a como estaba y lo dice', async () => {
    mocks.setProgressSharing.mockResolvedValue({ data: null, error: { message: 'No se ha podido guardar. Inténtalo de nuevo.' } })
    setup('u1', 'u1')

    await userEvent.click(await toggle())

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    expect(await toggle()).toBeChecked()
  })

  it('ni el admin lo ve en el perfil de otra persona', async () => {
    setup('u1', 'u2')
    await screen.findByRole('heading', { name: 'Objetivo diario' })
    expect(screen.queryByRole('switch', { name: 'Compartir mi progreso' })).not.toBeInTheDocument()
  })

  it('sin nadie más en casa no sale', async () => {
    mocks.fetchMembers.mockResolvedValue({ data: [MEMBERS[0]], error: null })
    setup('u1', 'u1')
    await screen.findByRole('heading', { name: 'Objetivo diario' })
    expect(screen.queryByRole('switch', { name: 'Compartir mi progreso' })).not.toBeInTheDocument()
  })

  it.each([
    ['comparte', true],
    ['no comparte', false],
  ])('el perfil de quien %s su progreso', async (_case, shares) => {
    mocks.fetchMembers.mockResolvedValue({ data: [MEMBERS[0], { ...MEMBERS[1], sharesProgress: shares }], error: null })
    setup('u1', 'u2')
    await screen.findByRole('heading', { name: 'Objetivo diario' })

    expect(screen.queryByRole('link', { name: 'Progreso' }) !== null).toBe(shares)
    expect(screen.queryByRole('link', { name: 'Ver por qué' }) !== null).toBe(shares)
    expect(screen.queryByRole('button', { name: /Cómo sale/ }) !== null).toBe(shares)
  })
})
