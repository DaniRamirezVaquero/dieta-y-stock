import { onPlanChanged } from '@/lib/scheduleSignal'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from, rpc } }))

import {
  createFood,
  deleteFood,
  emptyFoodDraft,
  fetchFood,
  fetchFoods,
  foodToDraft,
  ensureGenericFoods,
  loadStarterCatalog,
  quickFoodDraft,
  saveFood,
  setFoodStore,
  validateFoodDraft,
  withStockProposal,
  type FoodDraft,
} from './foods'

function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'order', 'delete', 'maybeSingle']) chain[method] = vi.fn(() => chain)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}

const row = {
  id: 'f1',
  name: 'Pan',
  category: 'carb',
  kcal_100g: 240,
  protein_100g: 9.5,
  carbs_100g: 44,
  fat_100g: 2,
  default_store: 'mercadona',
  default_location: 'pantry',
  is_pantry_staple: false,
  keeping: 'freezes',
  stock_mode: 'weighed',
  open_days: null,
  thaw_needed: true,
  max_serving_g: null,
  portion_step_g: null,
  portion_unit_id: null,
  purchase_step_g: null,
  purchase_unit_id: null,
  food_units: [
    { id: 'u2', name: 'pitufo', grams: 70 },
    { id: 'u1', name: 'tostada', grams: 30 },
  ],
}

function validDraft(extra: Partial<FoodDraft> = {}): FoodDraft {
  return {
    ...emptyFoodDraft(),
    name: ' Pechuga ',
    category: 'protein',
    kcal: '110',
    protein: '23,1',
    carbs: '0',
    fat: '1,9',
    ...extra,
  }
}

function messageOf(draft: FoodDraft) {
  return validateFoodDraft(draft).error?.message
}

describe('foods', () => {
  beforeEach(() => {
    from.mockReset()
    rpc.mockReset()
  })

  describe('fetchFoods', () => {
    it('mapea a camelCase y ordena las unidades por gramos', async () => {
      from.mockReturnValue(queryChain({ data: [row], error: null }))
      const { data } = await fetchFoods('h1')
      expect(data?.[0]).toMatchObject({ id: 'f1', kcal: 240, store: 'mercadona', isStaple: false, maxServingG: null })
      expect(data?.[0].units.map((u) => u.name)).toEqual(['tostada', 'pitufo'])
    })

    it('devuelve el error de la consulta', async () => {
      from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
      expect((await fetchFoods('h1')).error?.message).toBe('boom')
    })
  })

  describe('fetchFood', () => {
    it('devuelve el alimento, null si no existe o el error', async () => {
      from.mockReturnValue(queryChain({ data: row, error: null }))
      expect((await fetchFood('f1')).data).toMatchObject({ id: 'f1', name: 'Pan' })
      from.mockReturnValue(queryChain({ data: null, error: null }))
      expect(await fetchFood('f1')).toEqual({ data: null, error: null })
      from.mockReturnValue(queryChain({ data: null, error: { message: 'boom' } }))
      expect((await fetchFood('f1')).error?.message).toBe('boom')
    })
  })

  describe('borradores', () => {
    it('foodToDraft copia keeping y validateFoodDraft lo manda como keeping', async () => {
      from.mockReturnValue(queryChain({ data: [{ ...row, keeping: 'weekly' }], error: null }))
      const { data } = await fetchFoods('h1')
      const draft = foodToDraft(data![0])
      expect(draft.keeping).toBe('weekly')
      expect(emptyFoodDraft().keeping).toBe('freezes')
      expect(validateFoodDraft({ ...draft, units: [] }).data?.food).toMatchObject({ keeping: 'weekly' })
    })

    it('foodToDraft usa coma decimal', async () => {
      from.mockReturnValue(queryChain({ data: [{ ...row, max_serving_g: 200 }], error: null }))
      const { data } = await fetchFoods('h1')
      const draft = foodToDraft(data![0])
      expect(draft).toMatchObject({ id: 'f1', protein: '9,5', maxServingG: '200' })
      expect(draft.units[0]).toEqual({ key: 'u1', id: 'u1', name: 'tostada', grams: '30' })
    })

    it('foodToDraft deja vacío el máximo por ración nulo', async () => {
      from.mockReturnValue(queryChain({ data: [row], error: null }))
      const { data } = await fetchFoods('h1')
      expect(foodToDraft(data![0]).maxServingG).toBe('')
    })

    it('emptyFoodDraft arranca en Otro, Mercadona y Despensa', () => {
      expect(emptyFoodDraft()).toMatchObject({ category: 'other', store: 'mercadona', location: 'pantry' })
    })
  })

  describe('validateFoodDraft', () => {
    it('valida el nombre', () => {
      expect(messageOf(validDraft({ name: ' ' }))).toBe('Escribe el nombre del alimento.')
      expect(messageOf(validDraft({ name: 'x'.repeat(81) }))).toBe('El nombre admite hasta 80 caracteres.')
    })

    it('valida cada macro', () => {
      expect(messageOf(validDraft({ kcal: '950' }))).toBe('Revisa las kcal: entre 0 y 900.')
      expect(messageOf(validDraft({ protein: 'x' }))).toBe('Revisa la proteína: entre 0 y 100 g.')
      expect(messageOf(validDraft({ carbs: '-1' }))).toBe('Revisa los hidratos: entre 0 y 100 g.')
      expect(messageOf(validDraft({ fat: '101' }))).toBe('Revisa la grasa: entre 0 y 100 g.')
    })

    it('rechaza macros que suman más de 100 g', () => {
      expect(messageOf(validDraft({ protein: '60', carbs: '50', fat: '0' }))).toBe(
        'Proteína, hidratos y grasa no pueden pasar de 100 g.',
      )
    })

    it('valida el máximo por ración', () => {
      expect(messageOf(validDraft({ maxServingG: '0' }))).toContain('máximo por ración')
      expect(messageOf(validDraft({ maxServingG: '2500' }))).toContain('máximo por ración')
    })

    it('«Abierto dura»: vacío no caduca; si no, días enteros de 1 a 365', () => {
      const openDays = (change: Partial<FoodDraft>) => {
        const { data } = validateFoodDraft(validDraft(change))
        return (data?.food as { open_days: number | null }).open_days
      }
      expect(openDays({ openDays: '' })).toBeNull()
      expect(openDays({ openDays: ' 4 ' })).toBe(4)
      expect(messageOf(validDraft({ openDays: '0' }))).toBe('Los días que dura abierto van de 1 a 365.')
      expect(messageOf(validDraft({ openDays: '400' }))).toBe('Los días que dura abierto van de 1 a 365.')
      expect(messageOf(validDraft({ openDays: '2,5' }))).toBe('Los días que dura abierto van de 1 a 365.')
    })

    it('con «¿Caduca una vez abierto?» marcada faltan los días', () => {
      expect(messageOf(validDraft({ openDays: '', openExpires: true }))).toBe('Pon cuántos días dura abierto o desmarca la casilla.')
      expect(validateFoodDraft(validDraft({ openDays: '', openExpires: true, stockMode: 'presence' })).error).toBeNull()
    })

    it('manda thaw_needed según el borrador', () => {
      const thaw = (change: Partial<FoodDraft>) => {
        const food = validateFoodDraft(validDraft(change)).data?.food as { thaw_needed: boolean } | undefined
        return food?.thaw_needed
      }
      expect(thaw({})).toBe(true)
      expect(thaw({ thawNeeded: false })).toBe(false)
    })

    it('en «hay / no hay» los días son «Dura en casa» y se guardan aunque no sea un envase que se abre', () => {
      const days = (over: Parameters<typeof validDraft>[0]) =>
        (validateFoodDraft(validDraft({ stockMode: 'presence', ...over })).data?.food as { open_days: number | null }).open_days
      expect(days({ openDays: '4', opens: false })).toBe(4)
      expect(days({ openDays: '', openExpires: true })).toBeNull()
      expect(messageOf(validDraft({ stockMode: 'presence', openDays: '400' }))).toBe('Los días que dura en casa van de 1 a 365.')
    })

    it('valida las unidades', () => {
      expect(messageOf(validDraft({ units: [{ key: 'k1', name: '', grams: '30' }] }))).toBe('Pon el nombre de cada unidad.')
      expect(messageOf(validDraft({ units: [{ key: 'k1', name: 'x'.repeat(31), grams: '3' }] }))).toContain('hasta 30')
      expect(messageOf(validDraft({ units: [{ key: 'k1', name: 'lata', grams: '' }] }))).toContain('«lata»')
      expect(
        messageOf(
          validDraft({
            units: [
              { key: 'k1', name: 'Lata', grams: '5' },
              { key: 'k2', name: 'lata', grams: '6' },
            ],
          }),
        ),
      ).toBe('Hay dos unidades con el mismo nombre.')
    })

    it('«Rinde al descongelar» (fase 54): % que se manda como fracción, vacío si no hay y rango 10-100', () => {
      expect(validateFoodDraft(validDraft({ thawYieldPct: '72' })).data?.food).toMatchObject({ thaw_yield: 0.72 })
      expect(validateFoodDraft(validDraft({ thawYieldPct: '72,5' })).data?.food).toMatchObject({ thaw_yield: 0.725 })
      expect(validateFoodDraft(validDraft()).data?.food).toMatchObject({ thaw_yield: '' })
      expect(validateFoodDraft(validDraft({ thawYieldPct: '5' })).error?.message).toBe('«Rinde al descongelar» va de 10 a 100 %.')
      expect(validateFoodDraft(validDraft({ thawYieldPct: '120' })).error?.message).toBe('«Rinde al descongelar» va de 10 a 100 %.')
      expect(validateFoodDraft(validDraft({ thawYieldPct: 'x' })).error?.field).toBe('thawYield')
      expect(validateFoodDraft(validDraft({ thawYieldPct: '72', stockMode: 'presence' })).data?.food).toMatchObject({ thaw_yield: '' })
    })

    it('foodToDraft enseña el rendimiento en %', async () => {
      from.mockReturnValue(queryChain({ data: [{ ...row, thaw_yield: 0.72 }, row], error: null }))
      const { data } = await fetchFoods('h1')
      expect(foodToDraft(data![0]).thawYieldPct).toBe('72')
      expect(foodToDraft(data![1]).thawYieldPct).toBe('')
    })

    it('manda el tipo de ración elegido y vacío si no hay', () => {
      expect(validateFoodDraft(validDraft({ mainKind: 'tuber' })).data?.food).toMatchObject({ main_kind: 'tuber' })
      expect(validateFoodDraft(validDraft()).data?.food).toMatchObject({ main_kind: '' })
    })

    it('devuelve el input limpio e ignora las filas de unidad vacías', () => {
      const { data } = validateFoodDraft(
        validDraft({
          id: 'f9',
          maxServingG: '200',
          units: [
            { key: 'u1', id: 'u1', name: ' ud ', grams: '110' },
            { key: 'k2', name: '', grams: '' },
          ],
        }),
      )
      expect(data).toEqual({
        food: {
          id: 'f9',
          name: 'Pechuga',
          category: 'protein',
          kcal_100g: 110,
          protein_100g: 23.1,
          carbs_100g: 0,
          fat_100g: 1.9,
          default_store: 'mercadona',
          default_location: 'pantry',
          is_pantry_staple: false,
          keeping: 'freezes',
          stock_mode: 'weighed',
          open_days: null,
          main_kind: '',
          thaw_needed: true,
          thaw_yield: '',
          restock_at: '',
          restock_qty: '',
          opened_location: '',
          max_serving_g: 200,
          portion_step_g: null,
          purchase_step_g: null,
          purchase_unit: null,
          open_unit: null,
          portion_unit: null,
        },
        units: [{ id: 'u1', name: 'ud', grams: 110 }],
      })
    })

    describe('producto de Mercadona', () => {
      const product = {
        id: '2787', name: 'Filetes', packaging: 'Bandeja', thumbnailUrl: null, sizeFormat: 'kg' as const, unitSize: 0.52,
        totalUnits: null, unitName: null, packSize: null, drainedWeight: null, approx: true, isPack: false, ean: null, categoryId: null,
      }
      it('con la sección tocada manda el id del producto vinculado y cadena vacía si no hay', () => {
        expect(validateFoodDraft(validDraft({ mercadonaProduct: product, mercadonaTouched: true })).data?.food).toMatchObject({
          mercadona_product_id: '2787',
        })
        expect(validateFoodDraft(validDraft({ mercadonaProduct: null, mercadonaTouched: true })).data?.food).toMatchObject({
          mercadona_product_id: '',
        })
      })
      it('sin tocar la sección no manda la clave: guardar no pisa el vínculo que puso un ticket (C9)', () => {
        const food = validateFoodDraft(validDraft({ mercadonaProduct: product })).data?.food as Record<string, unknown>
        expect('mercadona_product_id' in food).toBe(false)
        const empty = validateFoodDraft(validDraft({ mercadonaProduct: null })).data?.food as Record<string, unknown>
        expect('mercadona_product_id' in empty).toBe(false)
      })
      it('fetchFoods trae el producto embebido y foodToDraft lo copia', async () => {
        const embedded = {
          id: '2787', display_name: 'Filetes', packaging: 'Bandeja', thumbnail_url: null, size_format: 'kg', unit_size: '0.520',
          total_units: null, unit_name: null, pack_size: null, drained_weight: null, approx_size: true, is_pack: false, ean: null,
        }
        from.mockReturnValue(queryChain({ data: [{ ...row, mercadona_products: embedded }], error: null }))
        const { data } = await fetchFoods('h1')
        expect(data?.[0].mercadonaProduct).toMatchObject({ id: '2787', unitSize: 0.52 })
        expect(foodToDraft(data![0]).mercadonaProduct?.id).toBe('2787')
        expect(emptyFoodDraft().mercadonaProduct).toBeNull()
      })
      it('fetchFoods trae los productos que también sirven y foodToDraft los copia (34 C)', async () => {
        const embedded = {
          id: '3724', display_name: 'Pechugas', packaging: 'Bandeja', thumbnail_url: null, size_format: 'kg', unit_size: '0.580',
          total_units: null, unit_name: null, pack_size: null, drained_weight: null, approx_size: true, is_pack: false, ean: null,
        }
        from.mockReturnValue(queryChain({ data: [{ ...row, food_products: [{ mercadona_products: embedded }, { mercadona_products: null }] }], error: null }))
        const { data } = await fetchFoods('h1')
        expect(data?.[0].extraProducts?.map((product) => product.id)).toEqual(['3724'])
        expect(foodToDraft(data![0]).extraProducts?.map((product) => product.id)).toEqual(['3724'])
      })
    })

    describe('ración', () => {
      const withUnit = (extra: Partial<FoodDraft>) =>
        validDraft({ units: [{ key: 'k1', name: 'Ud', grams: '60' }], ...extra })

      it('envía el paso en gramos y descarta uno vacío', () => {
        expect(validateFoodDraft(validDraft({ portionStepG: '50' })).data?.food).toMatchObject({
          portion_step_g: 50,
          portion_unit: null,
        })
        expect(validateFoodDraft(validDraft()).data?.food).toMatchObject({ portion_step_g: null, portion_unit: null })
      })

      it('rechaza un paso fuera de rango', () => {
        for (const portionStepG of ['0', '501', 'abc']) {
          const { error } = validateFoodDraft(validDraft({ portionStepG }))
          expect(error).toEqual({ message: 'El paso de ración va de más de 0 a 500 g.', field: 'portionStepG' })
        }
      })

      it('rechaza una unidad de ración que no está en la lista', () => {
        const { error } = validateFoodDraft(validDraft({ portionUnit: 'lata' }))
        expect(error).toEqual({ message: 'Elige una unidad de la lista para la ración.', field: 'portionUnit' })
      })

      it('la unidad de ración anula el paso y se envía por nombre', () => {
        const { data } = validateFoodDraft(withUnit({ portionUnit: ' ud ', portionStepG: '50' }))
        expect(data?.food).toMatchObject({ portion_step_g: null, portion_unit: 'Ud' })
      })

      it('foodToDraft recupera el paso y el nombre de la unidad de ración', async () => {
        from.mockReturnValue(
          queryChain({ data: [{ ...row, portion_step_g: 25 }, { ...row, portion_unit_id: 'u1' }], error: null }),
        )
        const { data } = await fetchFoods('h1')
        expect(foodToDraft(data![0])).toMatchObject({ portionStepG: '25', portionUnit: '' })
        expect(foodToDraft(data![1])).toMatchObject({ portionStepG: '', portionUnit: 'tostada' })
      })
    })

    describe('formato de compra', () => {
      const withUnit = (extra: Partial<FoodDraft>) =>
        validDraft({ units: [{ key: 'k1', name: 'Lata', grams: '80' }], ...extra })

      it('envía el múltiplo en gramos y descarta uno vacío', () => {
        expect(validateFoodDraft(validDraft({ purchaseStepG: '100' })).data?.food).toMatchObject({
          purchase_step_g: 100,
          purchase_unit: null,
        })
        expect(validateFoodDraft(validDraft()).data?.food).toMatchObject({ purchase_step_g: null, purchase_unit: null })
      })

      it('rechaza un múltiplo fuera de rango', () => {
        for (const purchaseStepG of ['0', '5001', 'abc']) {
          const { error } = validateFoodDraft(validDraft({ purchaseStepG }))
          expect(error).toEqual({ message: 'El múltiplo de compra va de más de 0 a 5000 g.', field: 'purchaseStepG' })
        }
      })

      it('rechaza una unidad de compra que no está en la lista', () => {
        const { error } = validateFoodDraft(validDraft({ purchaseUnit: 'bandeja' }))
        expect(error).toEqual({ message: 'Elige una unidad de la lista para la compra.', field: 'purchaseUnit' })
      })

      it('la unidad de compra anula el múltiplo y se envía por nombre', () => {
        const { data } = validateFoodDraft(withUnit({ purchaseUnit: ' lata ', purchaseStepG: '100' }))
        expect(data?.food).toMatchObject({ purchase_step_g: null, purchase_unit: 'Lata' })
      })

      it('la unidad suelta del envase se envía por nombre y exige unidad de compra', () => {
        const units = [
          { key: 'k1', name: 'Pack', grams: '1080' },
          { key: 'k2', name: 'Lata', grams: '180' },
        ]
        const ok = validateFoodDraft(validDraft({ units, purchaseUnit: 'Pack', openUnit: ' lata ' }))
        expect(ok.data?.food).toMatchObject({ purchase_unit: 'Pack', open_unit: 'Lata' })
        expect(validateFoodDraft(validDraft({ units, openUnit: 'Lata' })).error?.field).toBe('openUnit')
        expect(validateFoodDraft(validDraft({ units, purchaseUnit: 'Pack', openUnit: 'Pack' })).error?.field).toBe('openUnit')
        expect(validateFoodDraft(validDraft({ units, purchaseUnit: 'Pack', openUnit: 'Caja' })).error?.field).toBe('openUnit')
        expect(validateFoodDraft(validDraft({ units, purchaseUnit: 'Pack' })).data?.food).toMatchObject({ open_unit: null })
      })

      it('fetchFoods y foodToDraft recuperan el formato de compra', async () => {
        from.mockReturnValue(
          queryChain({
            data: [{ ...row, purchase_step_g: 100 }, { ...row, purchase_unit_id: 'u1' }],
            error: null,
          }),
        )
        const { data } = await fetchFoods('h1')
        expect(data![0]).toMatchObject({ purchaseStepG: 100, purchaseUnitId: null })
        expect(data![1]).toMatchObject({ purchaseStepG: null, purchaseUnitId: 'u1' })
        expect(foodToDraft(data![0])).toMatchObject({ purchaseStepG: '100', purchaseUnit: '' })
        expect(foodToDraft(data![1])).toMatchObject({ purchaseStepG: '', purchaseUnit: 'tostada' })
      })
    })

    it('señala el campo que falla', () => {
      expect(validateFoodDraft(validDraft({ fat: 'x' })).error?.field).toBe('fat')
      expect(validateFoodDraft(validDraft({ name: '' })).error?.field).toBe('name')
      expect(validateFoodDraft(validDraft({ units: [{ key: 'k1', name: '', grams: '1' }] })).error?.field).toBe('units')
    })

    it('redondea a un decimal antes de sumar las macros, como Postgres', () => {
      expect(messageOf(validDraft({ protein: '33,35', carbs: '33,35', fat: '33,3' }))).toBe(
        'Proteína, hidratos y grasa no pueden pasar de 100 g.',
      )
      expect(validateFoodDraft(validDraft({ protein: '23,14' })).data?.food).toMatchObject({ protein_100g: 23.1 })
    })

    it('ignora el máximo por ración oculto si no es proteína', () => {
      const { data, error } = validateFoodDraft(validDraft({ category: 'carb', maxServingG: 'abc' }))
      expect(error).toBeNull()
      expect(data?.food).toMatchObject({ max_serving_g: null })
    })

    it('omite el id en un alimento nuevo', () => {
      const { data } = validateFoodDraft(validDraft())
      expect(data?.food).not.toHaveProperty('id')
      expect(data?.food).toMatchObject({ max_serving_g: null })
    })
  })

  describe('saveFood', () => {
    const input = { food: { name: 'x' }, units: [] }

    it('llama a la RPC y devuelve el id', async () => {
      rpc.mockResolvedValue({ data: 'f1', error: null })
      expect(await saveFood('h1', input)).toEqual({ data: 'f1', error: null })
      expect(rpc).toHaveBeenCalledWith('save_food', { hid: 'h1', food: input.food, units: input.units })
    })

    it('avisa de que el plan cambió solo si se guardó (C8)', async () => {
      const listener = vi.fn()
      const stop = onPlanChanged(listener)
      rpc.mockResolvedValue({ data: null, error: { message: 'x' } })
      await saveFood('h1', input)
      expect(listener).not.toHaveBeenCalled()
      rpc.mockResolvedValue({ data: 'f1', error: null })
      await saveFood('h1', input)
      expect(listener).toHaveBeenCalledTimes(1)
      from.mockReturnValue(queryChain({ data: [{ id: 'f1' }], error: null }))
      await deleteFood('f1')
      expect(listener).toHaveBeenCalledTimes(2)
      stop()
    })

    it('traduce el error', async () => {
      rpc.mockResolvedValue({ data: null, error: { message: 'violates "foods_household_name_key"' } })
      expect((await saveFood('h1', input)).error?.message).toBe('Ya tienes un alimento con ese nombre.')
    })
  })

  describe('setFoodStore', () => {
    it('llama a la RPC, devuelve el comercio y avisa de que el plan cambió', async () => {
      const listener = vi.fn()
      const stop = onPlanChanged(listener)
      rpc.mockResolvedValue({ data: null, error: null })
      expect(await setFoodStore('h1', 'f1', 'butcher')).toEqual({ data: 'butcher', error: null })
      expect(rpc).toHaveBeenCalledWith('set_food_store', { hid: 'h1', fid: 'f1', new_store: 'butcher' })
      expect(listener).toHaveBeenCalledTimes(1)
      stop()
    })

    it('traduce el error y no avisa', async () => {
      const listener = vi.fn()
      const stop = onPlanChanged(listener)
      rpc.mockResolvedValue({ data: null, error: { message: 'not_found' } })
      expect((await setFoodStore('h1', 'f1', 'other')).error?.message).toBe('Ya no existe. Vuelve a la lista y recarga.')
      expect(listener).not.toHaveBeenCalled()
      stop()
    })
  })

  describe('deleteFood', () => {
    it('borra y confirma', async () => {
      from.mockReturnValue(queryChain({ data: [{ id: 'f1' }], error: null }))
      expect(await deleteFood('f1')).toEqual({ data: null, error: null })
    })

    it('avisa si no había fila', async () => {
      from.mockReturnValue(queryChain({ data: [], error: null }))
      expect((await deleteFood('f1')).error?.message).toContain('Ya no existe')
    })

    it('explica que lo usa un plato', async () => {
      from.mockReturnValue(
        queryChain({ data: null, error: { code: '23503', message: 'violates "dish_ingredients_food_fkey"' } }),
      )
      expect((await deleteFood('f1')).error?.message).toContain('Lo usa algún plato')
    })
  })

  describe('loadStarterCatalog', () => {
    it('devuelve cuántos alimentos nuevos entraron', async () => {
      rpc.mockResolvedValue({ data: 191, error: null })
      expect(await loadStarterCatalog('h1')).toEqual({ data: 191, error: null })
      expect(rpc).toHaveBeenCalledWith('load_starter_catalog', { hid: 'h1' })
    })

    it('crea después los genéricos de grupo', async () => {
      rpc.mockResolvedValue({ data: 191, error: null })
      await loadStarterCatalog('h1')
      expect(rpc.mock.calls.slice(-2).map(([name]) => name)).toEqual(['load_starter_catalog', 'load_generic_foods'])
    })

    it('si fallan los genéricos, el catálogo cuenta como cargado', async () => {
      rpc.mockImplementation(async (name: string) =>
        name === 'load_generic_foods' ? { data: null, error: { message: 'boom' } } : { data: 191, error: null },
      )
      expect(await loadStarterCatalog('h1')).toEqual({ data: 191, error: null })
    })

    it('traduce el error', async () => {
      rpc.mockResolvedValue({ data: null, error: { message: 'not_member' } })
      expect((await loadStarterCatalog('h1')).error?.message).toContain('No perteneces')
    })

    it('un error desconocido habla de cargar, no de guardar', async () => {
      rpc.mockResolvedValue({ data: null, error: { message: 'fetch failed' } })
      expect((await loadStarterCatalog('h1')).error?.message).toBe('No se han podido cargar. Inténtalo de nuevo.')
      from.mockReturnValue(queryChain({ data: null, error: { message: 'fetch failed' } }))
      expect((await deleteFood('f1')).error?.message).toBe('No se ha podido borrar. Inténtalo de nuevo.')
    })
  })

  describe('ensureGenericFoods', () => {
    it('devuelve cuántos genéricos ha creado', async () => {
      rpc.mockResolvedValue({ data: 6, error: null })
      expect(await ensureGenericFoods('h1')).toEqual({ data: 6, error: null })
      expect(rpc).toHaveBeenCalledWith('load_generic_foods', { hid: 'h1' })
    })

    it('traduce el error', async () => {
      rpc.mockResolvedValue({ data: null, error: { message: 'not_member' } })
      expect((await ensureGenericFoods('h1')).error?.message).toContain('No perteneces')
    })
  })

  describe('alimento rápido', () => {
    const input = { food: { name: 'Pan' }, units: [] }

    it('quickFoodDraft parte del borrador vacío y marca el producto de Mercadona como tocado', () => {
      expect(quickFoodDraft({ name: 'Pan' })).toMatchObject({ name: 'Pan', category: 'other' })
      expect(quickFoodDraft({ name: 'Pan' }).mercadonaTouched).toBeUndefined()
      const product = { id: 'p1' } as unknown as NonNullable<FoodDraft['mercadonaProduct']>
      expect(quickFoodDraft({ mercadonaProduct: product }).mercadonaTouched).toBe(true)
    })

    it('createFood guarda y lee el alimento', async () => {
      rpc.mockResolvedValue({ data: 'f1', error: null })
      from.mockReturnValue(queryChain({ data: row, error: null }))
      const result = await createFood('h1', input)
      expect(result).toMatchObject({ savedId: 'f1', error: null })
      expect(result.food?.name).toBe('Pan')
    })

    it('si falla el guardado devuelve el error sin id', async () => {
      rpc.mockResolvedValue({ data: null, error: { message: 'x' } })
      const result = await createFood('h1', input)
      expect(result.food).toBeNull()
      expect(result.savedId).toBeNull()
      expect(result.error).not.toBeNull()
    })

    it('si falla la lectura devuelve el id y el reintento no vuelve a guardar', async () => {
      rpc.mockReset()
      rpc.mockResolvedValue({ data: 'f1', error: null })
      from.mockReturnValue(queryChain({ data: null, error: { message: 'x' } }))
      const first = await createFood('h1', input)
      expect(first).toMatchObject({ food: null, savedId: 'f1' })
      expect(first.error?.message).toContain('no hemos podido leerlo')
      expect(rpc).toHaveBeenCalledTimes(1)

      from.mockReturnValue(queryChain({ data: row, error: null }))
      const retry = await createFood('h1', input, first.savedId)
      expect(retry.food?.id).toBe('f1')
      expect(rpc).toHaveBeenCalledTimes(1)
    })
  })
  describe('withStockProposal', () => {
    const fresh = (change: Partial<FoodDraft> = {}) => ({ ...emptyFoodDraft(), ...change })

    it('un alimento nuevo de frutería en la nevera propone «hay / no hay» y 4 días', () => {
      const draft = fresh({ name: 'Calabacín', store: 'greengrocer', location: 'fridge' })
      expect(withStockProposal(draft, { name: 'Calabacín' })).toMatchObject({ stockMode: 'presence', openDays: '7' })
    })

    it('un envase de peso aproximado de Mercadona propone «por envase»', () => {
      const product = { approx: true } as FoodDraft['mercadonaProduct']
      const draft = fresh({ name: 'Jamón serrano', category: 'protein', location: 'fridge' })
      expect(withStockProposal(draft, { mercadonaProduct: product })).toMatchObject({ stockMode: 'by_pack', openDays: '4' })
    })

    it('la leche en la despensa propone abrirse en la nevera, y no cambia al tocarlo', () => {
      const draft = fresh({ name: 'Leche', location: 'pantry' })
      expect(withStockProposal(draft, { name: 'Leche Puleva' })).toMatchObject({ openedLocation: 'fridge' })
      const touched = fresh({ name: 'Leche', location: 'pantry', openedLocationTouched: true, openedLocation: '' })
      expect(withStockProposal(touched, { name: 'Leche Puleva' })).not.toHaveProperty('openedLocation')
    })

    it('no pisa lo que la persona ya eligió', () => {
      const draft = fresh({ name: 'Calabacín', store: 'greengrocer', stockModeTouched: true, openDaysTouched: true, openDays: '9' })
      expect(withStockProposal(draft, { location: 'fridge' })).toEqual({ location: 'fridge' })
    })

    it('al editar un alimento que ya existe no propone nada', () => {
      const draft = fresh({ id: 'f1', name: 'Calabacín', store: 'greengrocer' })
      expect(withStockProposal(draft, { location: 'fridge' })).toEqual({ location: 'fridge' })
    })

    it('si no cambia nada respecto al borrador, no añade nada', () => {
      expect(withStockProposal(fresh(), { name: 'Arroz' })).toEqual({ name: 'Arroz' })
    })
  })
})

describe('«Dura en casa» en la propuesta (#280)', () => {
  const draft = (over: object) => ({ ...emptyFoodDraft(), ...over })

  it('al proponer «hay / no hay» usa los días de casa, no los de abierto', () => {
    const change = withStockProposal(draft({ name: 'Plátano' }), { store: 'greengrocer' })
    expect(change).toMatchObject({ stockMode: 'presence', openDays: '5' })
  })

  it('al cambiar de modo un alimento que ya existe, los días no se heredan', () => {
    const existing = draft({ id: 'f1', name: 'Mayonesa', location: 'fridge', openDays: '3' })
    expect(withStockProposal(existing, { stockMode: 'presence' }).openDays).toBe('7')
    expect(withStockProposal({ ...existing, stockMode: 'presence' }, { stockMode: 'weighed' }).openDays).toBe('')
  })
})
