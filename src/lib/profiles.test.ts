import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, markPlanChanged } = vi.hoisted(() => ({ from: vi.fn(), markPlanChanged: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from } }))
vi.mock('@/lib/scheduleSignal', () => ({ markPlanChanged }))

import {
  deleteMeasurement,
  fetchMeasurements,
  fetchProfiles,
  saveMeasurement,
  saveProfile,
  validateMeasurement,
  validateProfile,
  type MeasurementDraft,
  type Profile,
} from './profiles'

function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'order', 'update', 'upsert', 'insert', 'delete']) {
    chain[method] = vi.fn(() => chain)
  }
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}

const TODAY = '2026-11-01'

const PROFILE: Profile = {
  userId: 'u1',
  sex: 'male',
  birthDate: '1990-05-10',
  heightCm: 178,
  activityLevel: 'light',
  useHealthActivity: false,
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
  targetMode: 'manual',
}

const DRAFT: MeasurementDraft = {
  measuredOn: '2026-10-24',
  source: 'tanita',
  weightKg: 82.4,
  bodyFatPct: 21.3,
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

const PROFILE_ROW = {
  user_id: 'u1',
  sex: 'male',
  birth_date: '1990-05-10',
  height_cm: '178.0',
  activity_level: 'light',
  use_health_activity: false,
  goal: 'lose_fat',
  goal_adjustment_pct: -20,
  protein_g_per_kg: 2,
  protein_min_g_per_kg: 1.6,
  fat_g_per_kg: 0.8,
  lunch_share_pct: '55.0',
  shake_enabled: false,
  shake_meal: 'snack',
  shake_food_id: null,
  shake_dose_g: '30.0',
  shake_replaces_meal: false,
}

const MEASUREMENT_ROW = {
  id: 'm1',
  user_id: 'u1',
  measured_on: '2026-10-24',
  source: 'tanita',
  weight_kg: '82.40',
  body_fat_pct: 21.3,
  muscle_mass_kg: null,
  bone_mass_kg: null,
  water_pct: null,
  visceral_fat: null,
  device_bmr_kcal: null,
  waist_cm: null,
  hip_cm: null,
  notes: null,
}

describe('profiles', () => {
  beforeEach(() => from.mockReset())

  describe('validateProfile', () => {
    it('acepta un perfil correcto', () => {
      expect(validateProfile(PROFILE, TODAY).error).toBeNull()
    })

    it.each([
      [{ birthDate: '' }, 'Apunta tu fecha de nacimiento.'],
      [{ birthDate: '2027-01-01' }, 'La fecha de nacimiento no es válida.'],
      [{ birthDate: '1800-01-01' }, 'La fecha de nacimiento no es válida.'],
      [{ birthDate: '2026-01-01' }, 'La edad va de 14 a 100 años. Revisa el año.'],
      [{ birthDate: '1901-01-01' }, 'La edad va de 14 a 100 años. Revisa el año.'],
      [{ heightCm: 90 }, 'La altura va de 100 a 250 cm.'],
      [{ heightCm: Number.NaN }, 'La altura va de 100 a 250 cm.'],
      [{ goalAdjustmentPct: 50 }, 'El ajuste va de -40 a 40 %.'],
      [{ proteinGPerKg: 5 }, 'La proteína va de 0,8 a 3,5 g por kg.'],
      [{ proteinMinGPerKg: 0.5 }, 'La proteína mínima va de 0,8 a 3,5 g por kg.'],
      [{ proteinMinGPerKg: 2.5 }, 'La proteína mínima no puede pasar de la proteína objetivo.'],
      [{ fatGPerKg: 0.1 }, 'La grasa va de 0,3 a 2 g por kg.'],
      [{ lunchSharePct: 90 }, 'Almuerzo va de 20 a 80 %.'],
      [{ lunchSharePct: Number.NaN }, 'Almuerzo va de 20 a 80 %.'],
      [{ shakeEnabled: true, shakeFoodId: null }, 'Elige la proteína del batido.'],
    ])('rechaza %o', (override, message) => {
      expect(validateProfile({ ...PROFILE, ...override }, TODAY).error?.message).toBe(message)
    })
  })

  describe('validateMeasurement', () => {
    it('acepta una medida correcta', () => {
      expect(validateMeasurement(DRAFT, TODAY).error).toBeNull()
    })

    it.each([
      [{ measuredOn: '' }, 'Apunta la fecha de la medida.'],
      [{ measuredOn: '2026-11-02' }, 'La fecha no puede ser futura.'],
      [{ weightKg: Number.NaN }, 'Apunta el peso.'],
      [{ weightKg: 15 }, 'El peso va de 20 a 350 kg.'],
      [{ weightKg: 78.125 }, 'El peso admite hasta 2 decimales.'],
      [{ bodyFatPct: 80 }, 'El % de grasa va de 2 a 75 %.'],
      [{ visceralFat: 70 }, 'La grasa visceral va de 1 a 59.'],
      [{ notes: 'x'.repeat(201) }, 'Las notas admiten hasta 200 caracteres.'],
    ])('rechaza %o', (override, message) => {
      expect(validateMeasurement({ ...DRAFT, ...override }, TODAY).error?.message).toBe(message)
    })

    it('admite notas de 200 caracteres', () => {
      expect(validateMeasurement({ ...DRAFT, notes: 'x'.repeat(200) }, TODAY).error).toBeNull()
    })
  })

  describe('fetchProfiles', () => {
    it('mapea las filas a camelCase y números', async () => {
      const chain = queryChain({ data: [PROFILE_ROW], error: null })
      from.mockReturnValue(chain)

      const { data } = await fetchProfiles('h1')

      expect(from).toHaveBeenCalledWith('person_profiles')
      expect(data).toEqual([PROFILE])
    })

    it('propaga el error', async () => {
      from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
      expect((await fetchProfiles('h1')).error?.message).toBe('boom')
    })
  })

  describe('fetchMeasurements', () => {
    it('filtra por persona cuando se indica y ordena por fecha', async () => {
      const chain = queryChain({ data: [MEASUREMENT_ROW], error: null })
      from.mockReturnValue(chain)

      const { data } = await fetchMeasurements('h1', 'u1')

      expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1')
      expect(chain.order).toHaveBeenCalledWith('measured_on', { ascending: false })
      expect(data?.[0]).toMatchObject({ id: 'm1', weightKg: 82.4, bodyFatPct: 21.3, muscleMassKg: null })
    })

    it('trae las de todo el hogar sin userId', async () => {
      const chain = queryChain({ data: [], error: null })
      from.mockReturnValue(chain)

      await fetchMeasurements('h1')

      expect(chain.eq).toHaveBeenCalledTimes(1)
    })

    it('propaga el error', async () => {
      from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
      expect((await fetchMeasurements('h1')).error?.message).toBe('boom')
    })
  })

  describe('saveProfile', () => {
    it('no llama a Supabase si la validación falla', async () => {
      const result = await saveProfile('h1', { ...PROFILE, heightCm: 10 }, TODAY)

      expect(result.error?.message).toBe('La altura va de 100 a 250 cm.')
      expect(from).not.toHaveBeenCalled()
    })

    it('actualiza el perfil existente sin tocar hogar ni persona', async () => {
      const chain = queryChain({ data: [PROFILE_ROW], error: null })
      from.mockReturnValue(chain)

      const result = await saveProfile('h1', PROFILE, TODAY)

      expect(chain.update).toHaveBeenCalledWith(expect.not.objectContaining({ user_id: 'u1' }))
      expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1')
      expect(chain.insert).not.toHaveBeenCalled()
      expect(result.data).toEqual(PROFILE)
    })

    // En qué comida va el batido (y sus avisos) sale del perfil: hay que volver a subirlo.
    it('al guardar pide resubir lo de las comidas, y si falla no', async () => {
      markPlanChanged.mockClear()
      from.mockReturnValue(queryChain({ data: null, error: { message: 'x' } }))
      await saveProfile('h1', PROFILE, TODAY)
      expect(markPlanChanged).not.toHaveBeenCalled()

      from.mockReturnValue(queryChain({ data: [PROFILE_ROW], error: null }))
      await saveProfile('h1', PROFILE, TODAY)
      expect(markPlanChanged).toHaveBeenCalledTimes(1)
    })

    it('envía los ajustes de comidas y batido', async () => {
      const chain = queryChain({ data: [PROFILE_ROW], error: null })
      from.mockReturnValue(chain)
      const shakeProfile = { ...PROFILE, lunchSharePct: 60, shakeEnabled: true, shakeMeal: 'mid_morning' as const, shakeFoodId: 'w1', shakeReplacesMeal: true }

      await saveProfile('h1', shakeProfile, TODAY)

      expect(chain.update).toHaveBeenCalledWith(
        expect.objectContaining({
          lunch_share_pct: 60,
          shake_enabled: true,
          shake_meal: 'mid_morning',
          shake_food_id: 'w1',
          shake_replaces_meal: true,
        }),
      )
    })

    it('lee la media mañana como momento del batido', async () => {
      from.mockReturnValue(queryChain({ data: [{ ...PROFILE_ROW, shake_meal: 'mid_morning' }], error: null }))
      expect((await fetchProfiles('h1')).data?.[0].shakeMeal).toBe('mid_morning')
    })

    it('inserta el perfil cuando no existe', async () => {
      const updateChain = queryChain({ data: [], error: null })
      const insertChain = queryChain({ data: [PROFILE_ROW], error: null })
      from.mockReturnValueOnce(updateChain).mockReturnValueOnce(insertChain)

      const result = await saveProfile('h1', PROFILE, TODAY)

      expect(insertChain.insert).toHaveBeenCalledWith(
        expect.objectContaining({ household_id: 'h1', user_id: 'u1', height_cm: 178 }),
      )
      expect(result.data).toEqual(PROFILE)
    })

    it('avisa del permiso si el insert no devuelve filas o da 42501', async () => {
      from.mockReturnValueOnce(queryChain({ data: [], error: null })).mockReturnValueOnce(queryChain({ data: [], error: null }))
      expect((await saveProfile('h1', PROFILE, TODAY)).error?.message).toBe('Solo puedes cambiar tus propios datos.')

      from
        .mockReturnValueOnce(queryChain({ data: [], error: null }))
        .mockReturnValueOnce(queryChain({ data: null, error: { code: '42501', message: 'x' } }))
      expect((await saveProfile('h1', PROFILE, TODAY)).error?.message).toBe('Solo puedes cambiar tus propios datos.')
    })

    it('usa un mensaje genérico si falla el update o el insert', async () => {
      from.mockReturnValueOnce(queryChain({ data: null, error: { code: '500', message: 'x' } }))
      expect((await saveProfile('h1', PROFILE, TODAY)).error?.message).toBe(
        'No se ha podido guardar. Inténtalo de nuevo.',
      )

      from
        .mockReturnValueOnce(queryChain({ data: [], error: null }))
        .mockReturnValueOnce(queryChain({ data: null, error: { code: '500', message: 'x' } }))
      expect((await saveProfile('h1', PROFILE, TODAY)).error?.message).toBe(
        'No se ha podido guardar. Inténtalo de nuevo.',
      )
    })
  })

  describe('saveMeasurement', () => {
    it('no llama a Supabase si la validación falla', async () => {
      const result = await saveMeasurement('h1', 'u1', { ...DRAFT, weightKg: 15 }, TODAY)

      expect(result.error?.message).toBe('El peso va de 20 a 350 kg.')
      expect(from).not.toHaveBeenCalled()
    })

    it('inserta una medida nueva', async () => {
      const chain = queryChain({ data: [MEASUREMENT_ROW], error: null })
      from.mockReturnValue(chain)

      const result = await saveMeasurement('h1', 'u1', DRAFT, TODAY)

      expect(chain.insert).toHaveBeenCalledWith(
        expect.objectContaining({ household_id: 'h1', user_id: 'u1', weight_kg: 82.4 }),
      )
      expect(result.data?.id).toBe('m1')
    })

    it('actualiza una medida existente sin tocar hogar ni persona', async () => {
      const chain = queryChain({ data: [MEASUREMENT_ROW], error: null })
      from.mockReturnValue(chain)

      await saveMeasurement('h1', 'u1', DRAFT, TODAY, 'm1')

      expect(chain.update).toHaveBeenCalledWith(expect.not.objectContaining({ user_id: 'u1' }))
      expect(chain.eq).toHaveBeenCalledWith('id', 'm1')
    })

    it('avisa de que ya hay una medida ese día (23505)', async () => {
      from.mockReturnValue(queryChain({ data: null, error: { code: '23505', message: 'dup' } }))
      expect((await saveMeasurement('h1', 'u1', DRAFT, TODAY)).error?.message).toBe(
        'Ya hay una medida ese día. Edítala en el histórico.',
      )
    })

    it('si ese día ya hay una medida de Health Connect, la manual la sustituye', async () => {
      const duplicate = queryChain({ data: null, error: { code: '23505', message: 'dup' } })
      const lookup = queryChain({ data: [{ id: 'hc1', source: 'health_connect' }], error: null })
      const update = queryChain({ data: [MEASUREMENT_ROW], error: null })
      from.mockReturnValueOnce(duplicate).mockReturnValueOnce(lookup).mockReturnValueOnce(update)

      const result = await saveMeasurement('h1', 'u1', DRAFT, TODAY)

      expect(result.data?.id).toBe('m1')
      expect(update.update).toHaveBeenCalledWith(expect.objectContaining({ source: DRAFT.source, weight_kg: 82.4 }))
      expect(update.eq).toHaveBeenCalledWith('id', 'hc1')
    })

    it('si la medida de ese día es de otro origen, sigue avisando', async () => {
      const duplicate = queryChain({ data: null, error: { code: '23505', message: 'dup' } })
      const lookup = queryChain({ data: [{ id: 'm9', source: 'tanita' }], error: null })
      from.mockReturnValueOnce(duplicate).mockReturnValueOnce(lookup)
      expect((await saveMeasurement('h1', 'u1', DRAFT, TODAY)).error?.message).toBe(
        'Ya hay una medida ese día. Edítala en el histórico.',
      )
    })

    it('avisa del permiso con 42501 o sin filas', async () => {
      from.mockReturnValue(queryChain({ data: null, error: { code: '42501', message: 'x' } }))
      expect((await saveMeasurement('h1', 'u1', DRAFT, TODAY)).error?.message).toBe(
        'Solo puedes cambiar tus propios datos.',
      )

      from.mockReturnValue(queryChain({ data: [], error: null }))
      expect((await saveMeasurement('h1', 'u1', DRAFT, TODAY, 'm1')).error?.message).toBe(
        'Solo puedes cambiar tus propios datos.',
      )
    })

    it('usa un mensaje genérico con otros errores', async () => {
      from.mockReturnValue(queryChain({ data: null, error: { code: '500', message: 'x' } }))
      expect((await saveMeasurement('h1', 'u1', DRAFT, TODAY)).error?.message).toBe(
        'No se ha podido guardar. Inténtalo de nuevo.',
      )
    })
  })

  describe('deleteMeasurement', () => {
    it('borra y devuelve el id', async () => {
      from.mockReturnValue(queryChain({ data: [{ id: 'm1' }], error: null }))
      expect((await deleteMeasurement('m1')).data).toBe('m1')
    })

    it('avisa del permiso sin filas', async () => {
      from.mockReturnValue(queryChain({ data: [], error: null }))
      expect((await deleteMeasurement('m1')).error?.message).toBe('Solo puedes cambiar tus propios datos.')
    })

    it('traduce el error', async () => {
      from.mockReturnValue(queryChain({ data: null, error: { message: 'x' } }))
      expect((await deleteMeasurement('m1')).error?.message).toBe('No se ha podido borrar. Inténtalo de nuevo.')
    })
  })
})
