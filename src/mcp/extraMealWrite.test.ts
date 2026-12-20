import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addExtraMeal } from './tools/extraMealWrite'

const rpc = vi.fn()
vi.mock('./writeClient', () => ({ writeRpc: (...args: unknown[]) => rpc(...args) }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const OWNER = { userId: 'u1', householdId: 'h1' }
// Hora de Madrid ya convertida (madridNow): domingo 20-12-2026, 14:35.
const NOW = new Date(2026, 11, 20, 14, 35)
const MINE = { quien: 'yo' as const, kcal: 210, proteina_g: 2, hidratos_g: 18, grasa_g: 0 }

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: { id: 'e1', fecha: '2026-12-20', hora: '14:35', fuera: true, personas: ['yo'] }, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('comida puntual estimada por el agente (fase 26 A5)', () => {
  it('solo para mí, hoy y ahora por defecto, ya confirmada', async () => {
    const out = await addExtraMeal(
      OWNER,
      { titulo: 'Cerveza Alhambra Roja', texto: 'Una Alhambra Reserva Roja de 33 cl', fuera: true, personas: [MINE] },
      NOW,
    )
    expect(out).toMatchObject({
      hecho: true,
      detalle: { id: 'e1', titulo: 'Cerveza Alhambra Roja', fecha: '2026-12-20', hora: '14:35', fuera: true, personas: ['yo'], confirmada: true },
    })
    expect(rpc).toHaveBeenCalledWith('mcp_add_extra_meal', {
      person: 'u1',
      hid: 'h1',
      on_date: '2026-12-20',
      at_time: '14:35',
      extra_name: 'Cerveza Alhambra Roja',
      is_away: true,
      people: [{ quien: 'yo', texto: 'Una Alhambra Reserva Roja de 33 cl', kcal: 210, proteina_g: 2, hidratos_g: 18, grasa_g: 0 }],
    })
  })

  it('para los dos, con macros por persona, sin enseñar los de la otra en la respuesta', async () => {
    const out = await addExtraMeal(
      OWNER,
      {
        titulo: 'Pizza compartida',
        texto: 'Media pizza cada uno',
        fecha: '2026-12-19',
        hora: '21:15',
        personas: [MINE, { quien: 'otra', kcal: 450, proteina_g: 20, hidratos_g: 55, grasa_g: 16 }],
      },
      NOW,
    )
    expect(out).toMatchObject({ hecho: true, detalle: { fecha: '2026-12-19', hora: '21:15', fuera: false, personas: ['yo', 'otra persona'] } })
    expect(JSON.stringify(out)).not.toContain('450')
    expect(rpc.mock.calls[0][1].people).toHaveLength(2)
    expect(rpc.mock.calls[0][1].people[1]).toMatchObject({ quien: 'otra', kcal: 450 })
  })

  it('fecha futura o persona repetida no toca nada', async () => {
    expect(
      await addExtraMeal(OWNER, { titulo: 'Mañana', texto: 'Lo que sea', fecha: '2026-12-21', personas: [MINE] }, NOW),
    ).toMatchObject({ hecho: false, motivo: expect.stringContaining('aún no ha llegado') })
    expect(
      await addExtraMeal(OWNER, { titulo: 'Doble', texto: 'Lo que sea', personas: [MINE, MINE] }, NOW),
    ).toMatchObject({ hecho: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('errores conocidos en español y sin filtrar el motivo interno', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'no_other_person' } })
    expect(
      await addExtraMeal(OWNER, { titulo: 'Pizza', texto: 'Pizza', personas: [{ ...MINE, quien: 'otra' }] }, NOW),
    ).toMatchObject({ hecho: false, motivo: expect.stringContaining('otra persona') })
    rpc.mockResolvedValue({ data: null, error: { message: 'relation secreta' } })
    const out = await addExtraMeal(OWNER, { titulo: 'Pizza', texto: 'Pizza', personas: [MINE] }, NOW)
    expect(out).toMatchObject({ hecho: false })
    expect(JSON.stringify(out)).not.toContain('secreta')
  })
})
