import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { FoodExclusion } from '@/lib/foodExclusions'
import { DAY, dayData } from '@/test/dayData'
import { previewExclusion, setExclusion } from './tools/exclusions'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeRpc: (...args: unknown[]) => rpc(...args) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
const data = dayData()
const view = buildDayView(data, DAY)
const diets = [...data.dietsById.values()]
const load = (exclusions: FoodExclusion[] = []) => async () => ({ view, diets, exclusions })
// Un principal de proteína de algún plato y otro alimento con proteína que pueda ir en su lugar.
const main = data.dishes.flatMap((dish) => dish.ingredients).find((item) => item.role === 'main_protein')!
const mainFood = data.foods.find((food) => food.id === main.foodId)!
const other = data.foods.find((food) => food.id !== mainFood.id && !food.household && food.protein > 5)!
const noProtein = data.foods.find((food) => food.id !== mainFood.id && !food.household && food.protein === 0)

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: null, error: null })
})

describe('no lo como por el MCP', () => {
  it('un principal exige un sustituto con ese macro', async () => {
    expect(await setExclusion(OWNER, { accion: 'guardar', alimento: mainFood.name }, DAY, load())).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('proteína'),
    })
    if (noProtein) {
      const out = await setExclusion(OWNER, { accion: 'guardar', alimento: mainFood.name, sustituto: noProtein.name }, DAY, load())
      expect(out).toMatchObject({ hecho: false })
    }
    expect(rpc).not.toHaveBeenCalled()
  })

  it('un sustituto que no está en el catálogo se crea antes', async () => {
    const out = await setExclusion(OWNER, { accion: 'guardar', alimento: mainFood.name, sustituto: 'seitán marciano' }, DAY, load())
    expect(out).toMatchObject({ hecho: false, motivo: expect.stringContaining('crear_alimento') })
  })

  it('enseña los platos, guarda y dice lo de antes', async () => {
    const input = { alimento: mainFood.name, sustituto: other.name }
    const seen = await previewExclusion(OWNER, input, DAY, load())
    expect(seen).toMatchObject({ se_puede: true })
    expect((seen as { platos: unknown[] }).platos.length).toBeGreaterThan(0)
    const out = await setExclusion(OWNER, { accion: 'guardar', ...input }, DAY, load())
    expect(out).toMatchObject({ hecho: true, detalle: { antes: null } })
    expect(rpc).toHaveBeenCalledWith('mcp_set_exclusion', expect.objectContaining({ person: 'u1', removing: false }))
  })

  it('no marca lo que ya es su sustituto, y quita solo lo suyo', async () => {
    const own = [{ userId: 'u1', foodId: mainFood.id, substituteFoodId: other.id }]
    expect(await setExclusion(OWNER, { accion: 'guardar', alimento: other.name }, DAY, load(own))).toMatchObject({
      hecho: false,
      motivo: expect.stringContaining('en lugar de'),
    })
    const theirs = [{ userId: 'u2', foodId: mainFood.id, substituteFoodId: null }]
    expect(await setExclusion(OWNER, { accion: 'quitar', alimento: mainFood.name }, DAY, load(theirs))).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
    expect(await setExclusion(OWNER, { accion: 'quitar', alimento: mainFood.name }, DAY, load(own))).toMatchObject({
      hecho: true,
      detalle: { antes: { sustituto: other.name } },
    })
  })
})
