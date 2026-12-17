import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MEAL_TIMES } from '@/lib/mealSchedule'
vi.mock('./profile/ProteinWeekCard', () => ({ ProteinWeekCard: () => <p>Media de la semana</p> }))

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
  fetchFoods: vi.fn(),
  saveProfile: vi.fn(),
  saveMeasurement: vi.fn(),
  deleteMeasurement: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/targetPeriods', async (original) => ({
  ...(await original<object>()),
  fetchTargetPeriods: async () => ({ data: [], error: null }),
}))
vi.mock('@/auth/useAuth', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/lib/activity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/activity')>()),
  fetchDailyActivity: mocks.fetchDailyActivity,
}))
vi.mock('@/lib/household', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/household')>()),
  fetchMembers: mocks.fetchMembers,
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
  saveProfile: mocks.saveProfile,
  saveMeasurement: mocks.saveMeasurement,
  deleteMeasurement: mocks.deleteMeasurement,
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

describe('ProfilePage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.fetchMembers.mockResolvedValue({ data: MEMBERS, error: null })
    mocks.fetchProfiles.mockResolvedValue({ data: [PROFILE], error: null })
    mocks.fetchMeasurements.mockResolvedValue({ data: [MEASUREMENT], error: null })
    mocks.fetchDailyActivity.mockResolvedValue({ data: [], error: null })
    mocks.fetchFoods.mockResolvedValue({ data: FOODS, error: null })
    mocks.fetchMealTimes.mockResolvedValue({ data: DEFAULT_MEAL_TIMES, error: null })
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

    expect(await screen.findByRole('button', { name: 'Guardar perfil' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Nueva medida' })).toBeInTheDocument()
  })

  it('la pareja ve el perfil de Daniel en solo lectura', async () => {
    setup('u2', 'u1')

    expect(await screen.findByText('Solo Daniel puede cambiar sus datos.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar perfil' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Nueva medida' })).not.toBeInTheDocument()
    expect(screen.getByText(/Cómo sale/)).toBeInTheDocument()
  })

  it('el admin edita también el perfil de la pareja', async () => {
    setup('u1', 'u2')

    expect(await screen.findByRole('button', { name: 'Guardar perfil' })).toBeInTheDocument()
  })

  it('guarda el perfil con los números parseados', async () => {
    mocks.saveProfile.mockResolvedValue({ data: PROFILE, error: null })
    setup('u1', 'u1')

    await userEvent.selectOptions(await screen.findByLabelText('Actividad'), 'moderate')
    await userEvent.clear(screen.getByLabelText('Altura (cm)'))
    await userEvent.type(screen.getByLabelText('Altura (cm)'), '178,5')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar perfil' }))

    expect(mocks.saveProfile).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ userId: 'u1', heightCm: 178.5, activityLevel: 'moderate', goalAdjustmentPct: -20 }),
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    )
    expect(await screen.findByText('Perfil guardado.')).toBeInTheDocument()
  })

  it('la proteína mínima viene rellena y se guarda con el perfil', async () => {
    mocks.saveProfile.mockResolvedValue({ data: PROFILE, error: null })
    setup('u1', 'u1')

    const field = await screen.findByLabelText('Proteína mínima (g/kg)')
    expect(field).toHaveValue('1,6')
    await userEvent.clear(field)
    await userEvent.type(field, '1,8')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar perfil' }))

    expect(mocks.saveProfile).toHaveBeenCalledWith(
      'h1',
      expect.objectContaining({ proteinGPerKg: 2, proteinMinGPerKg: 1.8 }),
      expect.any(String),
    )
  })

  it('la tarjeta de la media de 7 días sale con el objetivo listo', async () => {
    setup('u1', 'u1')

    // El título lo pone la propia tarjeta (aquí sustituida).
    expect(await screen.findByText('Media de la semana')).toBeInTheDocument()
  })

  it('la casilla «Usar mi actividad real» se guarda con el perfil', async () => {
    mocks.saveProfile.mockResolvedValue({ data: PROFILE, error: null })
    setup('u1', 'u1')

    const box = await screen.findByRole('checkbox', { name: 'Usar mi actividad real (Health Connect)' })
    expect(box).not.toBeChecked()
    await userEvent.click(box)
    await userEvent.click(screen.getByRole('button', { name: 'Guardar perfil' }))

    expect(mocks.saveProfile).toHaveBeenCalledWith('h1', expect.objectContaining({ useHealthActivity: true }), expect.any(String))
  })

  it('con la casilla marcada, la ayuda de «Actividad» dice que es el respaldo', async () => {
    setup('u1', 'u1')
    const box = await screen.findByRole('checkbox', { name: 'Usar mi actividad real (Health Connect)' })
    expect(screen.queryByText(ACTIVITY_HINT_WITH_HEALTH)).toBeNull()
    await userEvent.click(box)
    expect(screen.getByText(ACTIVITY_HINT_WITH_HEALTH)).toBeInTheDocument()
  })

  it('activar el batido muestra momento y proteína, propone la whey y no pide dosis', async () => {
    mocks.saveProfile.mockResolvedValue({ data: PROFILE, error: null })
    setup('u1', 'u1')

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Usar el batido de whey' }))

    expect(screen.getByRole('button', { name: /^Proteína del batido/ })).toHaveAccessibleName('Proteína del batido Proteína whey')
    expect(screen.getByRole('button', { name: 'Media mañana' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Dosis (g)')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Media mañana' }))
    await userEvent.clear(screen.getByLabelText('Almuerzo (%)'))
    await userEvent.type(screen.getByLabelText('Almuerzo (%)'), '60')
    expect(screen.getByText('La cena se lleva el resto (40 %).')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Guardar perfil' }))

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
    )
  })

  it('«El batido sustituye a la comida» sale con el batido, empieza desactivado y se guarda activado', async () => {
    mocks.saveProfile.mockResolvedValue({ data: PROFILE, error: null })
    setup('u1', 'u1')

    expect(screen.queryByRole('checkbox', { name: 'El batido sustituye a la comida' })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Usar el batido de whey' }))
    const replaces = screen.getByRole('checkbox', { name: 'El batido sustituye a la comida' })
    expect(replaces).not.toBeChecked()
    await userEvent.click(replaces)
    await userEvent.click(screen.getByRole('button', { name: 'Guardar perfil' }))

    expect(mocks.saveProfile).toHaveBeenCalledWith('h1', expect.objectContaining({ shakeReplacesMeal: true }), expect.any(String))
  })

  it('sin proteínas en el catálogo avisa de que falta la whey y el formulario sigue', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: null, error: { message: 'boom' } })
    setup('u1', 'u1')

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Usar el batido de whey' }))

    expect(screen.getByRole('button', { name: /^Proteína del batido/ })).toHaveAccessibleName('Proteína del batido Añade la whey en Alimentos')
  })

  it('si los alimentos no cargan, avisa y conserva la proteína guardada', async () => {
    mocks.fetchFoods.mockResolvedValue({ data: null, error: { message: 'boom' } })
    mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, shakeEnabled: true, shakeFoodId: 'f-whey' }], error: null })
    setup('u1', 'u1')

    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar los alimentos')
    expect(screen.getByRole('button', { name: /^Proteína del batido/ })).toHaveAccessibleName('Proteína del batido Proteína guardada')
  })

  it('la whey va primero y el resto de proteínas bajo «Otras proteínas»', async () => {
    setup('u1', 'u1')

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Usar el batido de whey' }))

    await userEvent.click(screen.getByRole('button', { name: /^Proteína del batido/ }))
    expect(screen.getByRole('button', { name: 'Proteína whey' })).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Otras proteínas' })).getByRole('button', { name: 'Pechuga de pollo' })).toBeInTheDocument()
  })

  it('la proteína guardada aparece aunque no sea de tipo proteína', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, shakeEnabled: true, shakeFoodId: 'f-pan' }], error: null })
    setup('u1', 'u1')

    expect(await screen.findByRole('button', { name: /^Proteína del batido/ })).toHaveAccessibleName('Proteína del batido Pan')
  })

  it('una proteína con unidad de ración también se propone primero', async () => {
    mocks.fetchFoods.mockResolvedValue({
      data: [...FOODS, { id: 'f-huevo', name: 'Huevo', category: 'protein', portionUnitId: 'u1' }],
      error: null,
    })
    setup('u1', 'u1')

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Usar el batido de whey' }))

    await userEvent.click(screen.getByRole('button', { name: /^Proteína del batido/ }))
    expect(screen.queryByRole('list', { name: 'Otras proteínas' })).not.toContainElement(screen.getByRole('button', { name: 'Huevo' }))
  })

  it('la pareja ve los ajustes de comidas y batido de Daniel en solo lectura', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [{ ...PROFILE, shakeEnabled: true, shakeFoodId: 'f-whey' }], error: null })
    setup('u2', 'u1')

    expect(await screen.findByText('Almuerzo 55 % · cena 45 % · batido en la merienda')).toBeInTheDocument()
  })

  // Auditoría UI/UX 12-12-2026: tocar el objetivo devolvía el −25 % de Navidad al −20 % sin avisar.
  it('cambiar de objetivo conserva el ajuste y ofrece el habitual', async () => {
    setup('u1', 'u1')
    const adjustment = await screen.findByLabelText('Ajuste (%)')
    await userEvent.clear(adjustment)
    await userEvent.type(adjustment, '-25')

    await userEvent.click(screen.getByRole('button', { name: 'Ganar músculo' }))
    expect(adjustment).toHaveValue('-25')

    await userEvent.click(screen.getByRole('button', { name: /Lo habitual en «Ganar músculo» es \+10 %/ }))
    expect(adjustment).toHaveValue('10')
    expect(screen.queryByRole('button', { name: /Lo habitual/ })).not.toBeInTheDocument()
  })

  // Sin perfil guardado no hay ajuste que respetar: «Perder grasa» no puede quedarse sin déficit.
  it('en un perfil nuevo el objetivo trae su ajuste, salvo que ya se haya escrito uno', async () => {
    mocks.fetchProfiles.mockResolvedValue({ data: [], error: null })
    setup('u1', 'u1')
    const adjustment = await screen.findByLabelText('Ajuste (%)')

    await userEvent.click(screen.getByRole('button', { name: 'Perder grasa' }))
    expect(adjustment).toHaveValue('-20')

    await userEvent.clear(adjustment)
    await userEvent.type(adjustment, '-25')
    await userEvent.click(screen.getByRole('button', { name: 'Ganar músculo' }))
    expect(adjustment).toHaveValue('-25')
  })

  it('tocar el objetivo ya elegido no toca el ajuste', async () => {
    setup('u1', 'u1')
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

    await userEvent.click(await screen.findByRole('button', { name: 'Guardar perfil' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Solo puedes cambiar tus propios datos.')
  })

  it('da de alta una medida con coma decimal', async () => {
    mocks.saveMeasurement.mockResolvedValue({
      data: { ...MEASUREMENT, id: 'm2', measuredOn: '2026-10-25', weightKg: 82.4 },
      error: null,
    })
    setup('u1', 'u1')

    await userEvent.click(await screen.findByRole('button', { name: '+ Nueva medida' }))
    await userEvent.type(screen.getByLabelText('Peso (kg)'), '82,4')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar medida' }))

    expect(mocks.saveMeasurement).toHaveBeenCalledWith(
      'h1',
      'u1',
      expect.objectContaining({ weightKg: 82.4, bodyFatPct: null, source: 'tanita' }),
      expect.any(String),
      undefined,
    )
    expect(await screen.findByText(/^82,4/)).toBeInTheDocument()
  })

  it('muestra el error de medida duplicada', async () => {
    mocks.saveMeasurement.mockResolvedValue({
      data: null,
      error: { message: 'Ya hay una medida ese día. Edítala en el histórico.' },
    })
    setup('u1', 'u1')

    await userEvent.click(await screen.findByRole('button', { name: '+ Nueva medida' }))
    await userEvent.type(screen.getByLabelText('Peso (kg)'), '80')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar medida' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay una medida ese día')
  })

  it('borrar exige dos toques y recalcula el objetivo', async () => {
    mocks.deleteMeasurement.mockResolvedValue({ data: 'm1', error: null })
    setup('u1', 'u1')

    await userEvent.click(await screen.findByRole('button', { name: /Editar la medida del 24 oct 2026/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Borrar' }))
    expect(mocks.deleteMeasurement).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Pulsa otra vez para borrar' }))

    expect(mocks.deleteMeasurement).toHaveBeenCalledWith('m1')
    expect(await screen.findByText('Aún no hay medidas. Apunta la de tu última sesión.')).toBeInTheDocument()
    expect(screen.getByText('Añade una medida para calcular el objetivo.')).toBeInTheDocument()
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
})
