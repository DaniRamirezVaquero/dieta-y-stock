import { describe, expect, it, vi } from 'vitest'
import { buildNativeMessage } from './fcm.ts'
import { buildPayload, type DueNotification } from './notifications.ts'
import { nativeExtras } from './nativeExtras.ts'

const base: DueNotification = {
  log_id: 1,
  user_id: 'u1',
  household_id: 'h1',
  kind: 'shake',
  meal_date: '2026-12-24',
  meal: 'snack',
  today: '2026-12-24',
  items: [{ type: 'shake', meal: 'snack', logged: false }],
  subscriptions: [],
}

const options = () => ({ actionUrl: 'https://x/functions/v1/notification-action', sign: vi.fn(async () => 'token'), nowS: 1000 })

async function extrasOf(due: DueNotification) {
  return nativeExtras(due, buildPayload(due), options())
}

describe('botones del aviso nativo', () => {
  it('el batido lleva «Tomado» solo si hay dosis subida', async () => {
    expect((await extrasOf({ ...base, can_take: true })).actions).toEqual([
      { id: 'post', title: 'Tomado', url: 'https://x/functions/v1/notification-action', token: 'token' },
    ])
    expect((await extrasOf(base)).actions).toEqual([])
  })

  it('el de descongelar va fijado, caduca con la comida y abre «Ya lo saqué»', async () => {
    const extras = await extrasOf({ ...base, kind: 'thaw', meal: null, items: [], expires_at: '2026-12-24T13:30:00Z' })
    expect(extras).toEqual({
      ongoing: true,
      expiresAt: Date.parse('2026-12-24T13:30:00Z'),
      actions: [{ id: 'open', title: 'Ya lo saqué', url: '/pendientes?sacado=2026-12-24' }],
    })
  })

  it('la comida apuntada sola se revisa o se da por buena; la falta abre la compra', async () => {
    const auto = await extrasOf({ ...base, kind: 'auto_confirmed', items: [] })
    expect(auto.actions?.map((action) => [action.id, action.title])).toEqual([
      ['dismiss', 'Está bien'],
      ['open', 'Revisar'],
    ])
    const missing = await extrasOf({ ...base, kind: 'missing', meal: null, items: [] })
    expect(missing.actions).toEqual([{ id: 'open', title: 'Ver la compra', url: '/compra?semana=2026-12-21&alcance=dieta' }])
  })

  it('retirar el fijado es un mensaje sin texto con su tag', async () => {
    const due: DueNotification = { ...base, kind: 'thaw_clear', meal: null, items: [] }
    const extras = await extrasOf(due)
    const { message } = buildNativeMessage('tok', buildPayload(due), 60, extras)
    expect(message.data).toMatchObject({ clear: '1', tag: 'thaw-2026-12-24' })
  })

  it('el mensaje nativo es solo de datos y todo cadenas', async () => {
    const due = { ...base, can_take: true }
    const { message } = buildNativeMessage('tok', buildPayload(due), 60, await extrasOf(due))
    expect(message).not.toHaveProperty('notification')
    expect(message.android).not.toHaveProperty('notification')
    expect(Object.values(message.data).every((value) => typeof value === 'string')).toBe(true)
    expect(message.data).toMatchObject({ v: '2', channel: 'batido', title: 'Toca el batido' })
  })
})

describe('saca de la nevera', () => {
  it('nombra cada cosa con su corte y la comida', () => {
    const payload = buildPayload({
      ...base,
      kind: 'thaw_out',
      meal: 'lunch',
      items: [{ type: 'thaw_out', name: 'Pechuga de pollo', meal: 'lunch', cut: 'en filetes' }],
    })
    expect(payload.lines).toEqual(['Para el almuerzo de dentro de 1 h:', '• pechuga de pollo (en filetes)'])
    expect(payload).toMatchObject({ channel: 'cocina', tag: 'thaw-out-2026-12-24-lunch' })
  })
})
