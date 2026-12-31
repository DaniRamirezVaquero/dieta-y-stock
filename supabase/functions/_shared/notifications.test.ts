import { describe, expect, it, vi } from 'vitest'
import {
  buildPayload,
  CHANNEL_COLOR,
  deliverAll,
  COOKING_TTL_S,
  MISSING_MEAL_TTL_S,
  SHAKE_TTL_S,
  WEIGH_TTL_S,
  hasAnyChannel,
  isGoneStatus,
  routeSend,
  isValidCronSecret,
  MAX_BODY_BYTES,
  KIND_ICON,
  THAW_TTL_S,
  ttlFor,
  type DeliveryResult,
  type ChannelSenders,
  type DueNotification,
  type NotificationItem,
  type SendOutcome,
} from './notifications.ts'

const due = (overrides: Partial<DueNotification>): DueNotification => ({
  log_id: 1,
  user_id: 'u1',
  kind: 'thaw',
  meal_date: '2026-11-17',
  meal: null,
  today: '2026-11-16',
  items: [],
  subscriptions: [],
  ...overrides,
})

describe('buildPayload — pesarse (fase 43 D)', () => {
  it('abre «Progreso» con ?pesar=1 de quien lo recibe, por el canal de avisos', () => {
    expect(buildPayload(due({ kind: 'weigh' }))).toMatchObject({
      title: 'Toca pesarte',
      body: 'Apunta tu peso de hoy: la tendencia sigue al día.',
      url: '/mas/progreso?persona=u1&pesar=1',
      tag: 'weigh-2026-11-17',
      channel: 'avisos',
      color: CHANNEL_COLOR.avisos,
    })
  })

  it('caduca a las 2 h', () => {
    expect(ttlFor('weigh')).toBe(WEIGH_TTL_S)
  })
})

describe('buildPayload — descongelar', () => {
  it('la puesta al día del fijado cambia sin sonar, con el mismo tag (#360)', () => {
    const due = {
      log_id: 1, user_id: 'u', kind: 'thaw' as const, meal_date: '2026-11-17', meal: null, today: '2026-11-16',
      items: [{ type: 'dish' as const, name: 'Lentejas', quantity: 2, meal: 'lunch' as const }], subscriptions: [],
    }
    const first = buildPayload(due)
    const update = buildPayload({ ...due, silent: true })
    expect(first).toMatchObject({ channel: 'descongelar', tag: 'thaw-2026-11-17' })
    expect(first.silent).toBeUndefined()
    expect(update).toMatchObject({ channel: 'descongelar_cambios', tag: 'thaw-2026-11-17', silent: true, requireInteraction: true })
  })

  it('lista un alimento y un plato con su comida y raciones', () => {
    const items: NotificationItem[] = [
      { type: 'food', name: 'Pechuga de pollo', quantity: 500, meal: 'lunch' },
      { type: 'dish', name: 'Lentejas', quantity: 2, meal: 'dinner' },
    ]
    expect(buildPayload(due({ items }))).toMatchObject({
      title: 'Descongela esta noche',
      body: 'Pasa a la nevera:\n• pechuga de pollo (almuerzo)\n• lentejas, 2 rac. (cena)',
      url: '/pendientes',
      tag: 'thaw-2026-11-17',
      channel: 'descongelar',
      color: '#3A86C8',
    })
  })

  it('con corte guardado, una línea por corte con sus gramos y comida (fase 34 A)', () => {
    const items: NotificationItem[] = [
      {
        type: 'food',
        name: 'Pechuga de pollo',
        quantity: 600,
        meal: 'lunch',
        grams: 600,
        cuts: [
          { prep: 'en filetes', grams: 350, meal: 'lunch' },
          { prep: 'en tiras', grams: 250, meal: 'dinner' },
        ],
      },
    ]
    expect(buildPayload(due({ items })).body).toBe(
      'Pasa a la nevera:\n• pechuga de pollo (en filetes, 350 g, almuerzo)\n• pechuga de pollo (en tiras, 250 g, cena)',
    )
  })

  it('un corte sin gramos conocidos no inventa cantidad', () => {
    const items: NotificationItem[] = [
      { type: 'food', name: 'Pollo', quantity: 1, meal: 'dinner', cuts: [{ prep: 'en tiras', grams: null, meal: 'dinner' }] },
    ]
    expect(buildPayload(due({ items })).body).toBe('Pasa a la nevera:\n• pollo (en tiras, cena)')
  })

  it('un solo ítem no lleva «y»', () => {
    const items: NotificationItem[] = [{ type: 'food', name: 'Merluza', quantity: 600, meal: 'snack' }]
    expect(buildPayload(due({ items })).body).toBe('Pasa a la nevera:\n• merluza (merienda)')
  })

  it('tres ítems se separan con comas y un «y» final; las raciones fraccionarias llevan coma', () => {
    const items: NotificationItem[] = [
      { type: 'food', name: 'Pollo', quantity: 1, meal: 'breakfast' },
      { type: 'dish', name: 'Guiso', quantity: 1.5, meal: 'mid_morning' },
      { type: 'food', name: 'Pan', quantity: 1, meal: 'dinner' },
    ]
    expect(buildPayload(due({ items })).body).toBe(
      'Pasa a la nevera:\n• pollo (desayuno)\n• guiso, 1,5 rac. (media mañana)\n• pan (cena)',
    )
  })

  it('con paquete dice cuántos paquetes sacar; sin paquete, los gramos', () => {
    const items: NotificationItem[] = [
      { type: 'food', name: 'Gambas peladas', quantity: 1080, meal: 'lunch', grams: 360, pack_grams: 360, pack_name: 'Paquete' },
      { type: 'food', name: 'Pechuga', quantity: 1400, meal: 'dinner', grams: 340.4, pack_grams: null, pack_name: null },
    ]
    expect(buildPayload(due({ items })).body).toBe(
      'Pasa a la nevera:\n• gambas peladas (1 paquete de 360 g, almuerzo)\n• pechuga (340 g, cena)',
    )
  })

  it('paquetes enteros y parte de otro: lo justo', () => {
    const items: NotificationItem[] = [
      { type: 'food', name: 'Gambas', quantity: 1080, meal: 'lunch', grams: 450, pack_grams: 360, pack_name: 'Paquete' },
      { type: 'food', name: 'Leche', quantity: 7000, meal: 'breakfast', grams: 2000, pack_grams: 1000, pack_name: 'Brik' },
      { type: 'food', name: 'Atún', quantity: 500, meal: 'dinner', grams: 200, pack_grams: 360, pack_name: 'Lata' },
    ]
    expect(buildPayload(due({ items })).body).toBe(
      'Pasa a la nevera:\n• gambas (1 paquete + 90 g, almuerzo)\n• leche (2 briks de 1000 g, desayuno)\n• atún (200 g, cena)',
    )
  })

  it('con paquetes numerados nombra el paquete y los gramos congelados a sacar', () => {
    const items: NotificationItem[] = [
      {
        type: 'food',
        name: 'Pechuga de pollo',
        quantity: 720,
        meal: 'lunch',
        grams: 360,
        thaw_yield: 0.72,
        packs: [{ no: 3, grams: 360, meal: 'lunch', cut: 'en filetes' }],
      },
      {
        type: 'food',
        name: 'Merluza',
        quantity: 800,
        meal: 'dinner',
        grams: 800,
        packs: [
          { no: 5, grams: 400, meal: 'dinner', cut: null },
          { no: 4, grams: 400, meal: 'dinner', cut: null },
        ],
      },
    ]
    expect(buildPayload(due({ items })).body).toBe(
      'Pasa a la nevera:\n• pechuga de pollo (en filetes, paquete nº 3, 500 g congelados, almuerzo)\n• merluza (paquetes nº 4 y 5, 800 g, cena)',
    )
  })

  it('sin paquetes numerados, el rendimiento añade los gramos congelados junto a los útiles', () => {
    const items: NotificationItem[] = [
      { type: 'food', name: 'Gambas peladas', quantity: 1080, meal: 'lunch', grams: 450, pack_grams: 360, pack_name: 'Paquete', thaw_yield: 0.72 },
      {
        type: 'food',
        name: 'Pechuga de pollo',
        quantity: 600,
        meal: 'lunch',
        grams: 600,
        thaw_yield: 0.8,
        cuts: [{ prep: 'en filetes', grams: 400, meal: 'lunch' }],
      },
    ]
    expect(buildPayload(due({ items })).body).toBe(
      'Pasa a la nevera:\n• gambas peladas (1 paquete + 90 g, 625 g congelados, almuerzo)\n• pechuga de pollo (en filetes, 400 g, 500 g congelados, almuerzo)',
    )
  })

  it('sin grams (cliente viejo o sin perfil) sale como antes', () => {
    const items: NotificationItem[] = [
      { type: 'food', name: 'Merluza', quantity: 600, meal: 'snack', grams: null, pack_grams: 400, pack_name: 'Paquete' },
      { type: 'food', name: 'Pollo', quantity: 600, meal: 'snack', grams: 0 },
    ]
    expect(buildPayload(due({ items })).body).toBe('Pasa a la nevera:\n• merluza (merienda)\n• pollo (merienda)')
  })

  it('recorta un cuerpo largo quitando líneas enteras y diciendo cuántas faltan', () => {
    const items: NotificationItem[] = Array.from({ length: 40 }, (_, index) => ({
      type: 'food' as const,
      name: `Alimento con nombre bastante largo número ${index}`,
      quantity: 100,
      meal: 'lunch' as const,
    }))
    const { body } = buildPayload(due({ items }))
    expect(body.length).toBeLessThanOrEqual(MAX_BODY_BYTES)
    expect(body).toMatch(/\n… y \d+ más$/)
    expect(body.split('\n').slice(0, -1).every((line) => line === 'Pasa a la nevera:' || line.endsWith(')'))).toBe(true)
  })
})

describe('buildPayload — antes de cocinar', () => {
  const meals = [
    ['breakfast', 'Antes de cocinar el desayuno'],
    ['mid_morning', 'Antes de cocinar la media mañana'],
    ['lunch', 'Antes de cocinar el almuerzo'],
    ['snack', 'Antes de cocinar la merienda'],
    ['dinner', 'Antes de cocinar la cena'],
  ] as const
  it.each(meals)('el título de %s lleva su artículo y abre la ficha si hay receta', (meal, title) => {
    const payload = buildPayload(due({ kind: 'cooking', meal, meal_date: '2026-11-16', has_recipe: true, items: [] }))
    expect(payload.title).toBe(title)
    expect(payload.url).toBe(`/ficha/2026-11-16/${meal}`)
    expect(payload.tag).toBe(`cooking-2026-11-16-${meal}`)
  })

  it('sin receta (merienda de alimentos sueltos) abre la comida, sin «cocinar»', () => {
    const payload = buildPayload(due({ kind: 'cooking', meal: 'snack', meal_date: '2026-11-16', has_recipe: false, items: [] }))
    expect(payload.title).toBe('Antes de la merienda')
    expect(payload.url).toBe(`/comida/2026-11-16/snack?para=u1`)
  })

  it('sin el dato (función desplegada antes que la migración) el destino seguro es la comida', () => {
    expect(buildPayload(due({ kind: 'cooking', meal: 'dinner', meal_date: '2026-11-16', items: [] })).url).toMatch(/^\/comida\//)
  })

  it('describe envases abiertos y platos preparados', () => {
    const items: NotificationItem[] = [
      { type: 'opened', name: 'Tomate frito', location: 'fridge', opened_on: '2026-11-14', open_days: 5 },
      { type: 'prepared', name: 'Lentejas', servings: 2, location: 'fridge' },
    ]
    const payload = buildPayload(due({ kind: 'cooking', meal: 'dinner', meal_date: '2026-11-16', items }))
    expect(payload.body).toBe(
      'Abierto:\n• tomate frito (en la nevera, hace 2 días, gástalo antes del jueves)\nPreparado:\n• lentejas, 2 rac. (en la nevera)',
    )
  })

  it('cuenta los días abiertos: hoy, ayer y hace 4 días, con su fecha límite', () => {
    const open = (openedOn: string): NotificationItem => ({
      type: 'opened',
      name: 'Atún',
      location: 'pantry',
      opened_on: openedOn,
      open_days: 5,
    })
    const body = (openedOn: string) =>
      buildPayload(
        due({ kind: 'cooking', meal: 'lunch', meal_date: '2026-11-16', today: '2026-11-16', items: [open(openedOn)] }),
      ).body
    expect(body('2026-11-16')).toBe('Abierto:\n• atún (en la despensa, hoy, gástalo antes del sábado)')
    expect(body('2026-11-15')).toBe('Abierto:\n• atún (en la despensa, ayer, gástalo antes del viernes)')
    expect(body('2026-11-12')).toBe('Abierto:\n• atún (en la despensa, hace 4 días, gástalo mañana)')
  })

  it('sin open_days (función desplegada antes que la migración) no inventa fecha límite', () => {
    const items: NotificationItem[] = [{ type: 'opened', name: 'Atún', location: 'pantry', opened_on: '2026-11-14' }]
    expect(buildPayload(due({ kind: 'cooking', meal: 'lunch', today: '2026-11-16', items })).body).toBe(
      'Abierto:\n• atún (en la despensa, hace 2 días)',
    )
  })

  it('dice la fecha límite: hoy, ya pasada y a más de una semana', () => {
    const body = (openedOn: string, openDays: number) =>
      buildPayload(
        due({
          kind: 'cooking',
          meal: 'lunch',
          meal_date: '2026-11-16',
          today: '2026-11-16',
          items: [{ type: 'opened', name: 'Atún', location: 'fridge', opened_on: openedOn, open_days: openDays }],
        }),
      ).body
    expect(body('2026-11-12', 4)).toContain('gástalo hoy')
    expect(body('2026-11-10', 4)).toContain('ya pasó su fecha')
    expect(body('2026-11-16', 30)).toContain('gástalo antes del 16 dic')
  })

  it('una fecha de apertura futura cuenta como hoy', () => {
    const items: NotificationItem[] = [
      { type: 'opened', name: 'Atún', location: 'pantry', opened_on: '2026-11-20', open_days: 5 },
    ]
    expect(buildPayload(due({ kind: 'cooking', meal: 'lunch', items })).body).toContain('hoy')
  })

  it('avisa de lo descongelado con su fecha, también en los platos preparados', () => {
    const items: NotificationItem[] = [
      { type: 'thawed', name: 'Pollo', location: 'fridge', thawed_on: '2026-11-15', opened_on: null, open_days: null },
      { type: 'thawed', name: 'Caldo', location: 'fridge', thawed_on: '2026-11-16', opened_on: '2026-11-16', open_days: 1 },
      { type: 'prepared', name: 'Lentejas', servings: 2, location: 'fridge', thawed_on: '2026-11-14' },
    ]
    expect(buildPayload(due({ kind: 'cooking', meal: 'lunch', today: '2026-11-16', items })).lines).toEqual([
      'Descongelado:',
      '• pollo (en la nevera, descongelado ayer, gástalo mañana)',
      '• caldo (en la nevera, descongelado hoy y abierto hoy, gástalo mañana)',
      'Preparado:',
      '• lentejas, 2 rac. (en la nevera, descongelado hace 2 días, gástalo hoy)',
    ])
  })

  it('sin comida cae en el almuerzo', () => {
    expect(buildPayload(due({ kind: 'cooking', meal: null, has_recipe: true })).title).toBe('Antes de cocinar el almuerzo')
  })
})

describe('buildPayload — avisos de registro y batido', () => {
  const meals = [
    ['breakfast', 'Desayuno apuntado solo'],
    ['mid_morning', 'Media mañana apuntada sola'],
    ['lunch', 'Almuerzo apuntado solo'],
    ['snack', 'Merienda apuntada sola'],
    ['dinner', 'Cena apuntada sola'],
  ] as const

  it('construye el aviso de auto-confirmación', () => {
    expect(buildPayload(due({ kind: 'auto_confirmed', meal: 'lunch', items: [{ type: 'auto_confirmed', meal: 'lunch', kcal: 650 }] }))).toMatchObject({
      title: 'Almuerzo apuntado solo',
      body: 'Lo del plan · 650 kcal. Tócalo si fue distinto.',
      url: '/comida/2026-11-17/lunch?para=u1&editar=1',
      tag: 'auto-2026-11-17-lunch',
      channel: 'avisos',
      color: '#2F7D4F',
    })
  })

  it('omite las kcal nulas y redondea las decimales', () => {
    expect(buildPayload(due({ kind: 'auto_confirmed', items: [{ type: 'auto_confirmed', meal: 'lunch', kcal: null }] })).body)
      .toBe('Lo del plan. Tócalo si fue distinto.')
    expect(buildPayload(due({ kind: 'auto_confirmed', items: [{ type: 'auto_confirmed', meal: 'lunch', kcal: 649.6 }] })).body)
      .toBe('Lo del plan · 650 kcal. Tócalo si fue distinto.')
  })

  it.each(meals)('usa el título de %s', (meal, title) => {
    expect(buildPayload(due({ kind: 'auto_confirmed', meal })).title).toBe(title)
  })

  it('construye el aviso del batido y añade editar si ya hay registro', () => {
    expect(buildPayload(due({ kind: 'shake', meal: 'mid_morning', items: [{ type: 'shake', meal: 'mid_morning', logged: false }] }))).toMatchObject({
      title: 'Toca el batido',
      body: 'Es el de la media mañana. Márcalo al tomarlo.',
      url: '/comida/2026-11-17/mid_morning?para=u1&batido=1',
      tag: 'shake-2026-11-17',
      channel: 'batido',
      color: '#8B5CF6',
    })
    expect(buildPayload(due({ kind: 'shake', meal: 'lunch', items: [{ type: 'shake', meal: 'lunch', logged: true }] })).url)
      .toBe('/comida/2026-11-17/lunch?para=u1&batido=1&editar=1')
    expect(buildPayload(due({ kind: 'shake', meal: 'lunch' })).body).toBe('Es el del almuerzo. Márcalo al tomarlo.')
    expect(buildPayload(due({ kind: 'shake', meal: 'breakfast' })).body).toBe('Es el del desayuno. Márcalo al tomarlo.')
  })

  it('construye el aviso tardío con el mismo tag', () => {
    expect(buildPayload(due({ kind: 'shake_late', meal: 'mid_morning', items: [{ type: 'shake', meal: 'mid_morning', logged: false }] }))).toMatchObject({
      title: '¿Te tomaste el batido?',
      body: 'El de la media mañana sigue sin marcar.',
      url: '/comida/2026-11-17/mid_morning?para=u1&batido=1',
      tag: 'shake-2026-11-17',
      channel: 'batido',
      color: '#8B5CF6',
    })
    expect(buildPayload(due({ kind: 'shake_late', meal: 'lunch' })).body).toBe('El del almuerzo sigue sin marcar.')
    expect(buildPayload(due({ kind: 'shake_late', meal: 'lunch', items: [{ type: 'shake', meal: 'lunch', logged: true }] })).url)
      .toBe('/comida/2026-11-17/lunch?para=u1&batido=1&editar=1')
    expect(buildPayload(due({ kind: 'shake', meal: 'mid_morning' })).tag).toBe('shake-2026-11-17')
  })
})

describe('buildPayload — falta para mañana', () => {
  it('mantiene el orden y muestra el stock pesado', () => {
    const items: NotificationItem[] = [
      { type: 'missing', name: 'Huevos', meal: 'breakfast', mode: 'by_pack', have_grams: 0, need_grams: null },
      { type: 'missing', name: 'Pechuga', meal: 'lunch', mode: 'weighed', have_grams: 300, need_grams: 500 },
    ]
    expect(buildPayload(due({ kind: 'missing', meal_date: '2026-11-17', items }))).toMatchObject({
      title: 'Falta para mañana',
      body: 'Para mañana:\n• no hay huevos\n• falta pechuga (hay 300 g de 500 g)',
      url: '/compra?semana=2026-11-16&alcance=dieta',
      tag: 'missing-2026-11-17',
      channel: 'compra',
      color: '#2F7D4F',
      actions: [{ action: 'open', title: 'Ver la compra' }],
    })
  })

  it('un domingo, lo de mañana abre la compra de la semana siguiente y lo de hoy la en curso', () => {
    // Domingo 2026-12-27: mañana (lunes 28) ya es otra semana; sin semana en la url, la lista no lo enseñaba.
    const items: NotificationItem[] = [
      { type: 'missing', name: 'Rosada', meal: 'lunch', mode: 'weighed', have_grams: 0, need_grams: 400 },
    ]
    expect(buildPayload(due({ kind: 'missing', meal_date: '2026-12-28', today: '2026-12-27', items })).url).toBe(
      '/compra?semana=2026-12-28&alcance=dieta',
    )
    expect(buildPayload(due({ kind: 'missing_today', meal_date: '2026-12-27', today: '2026-12-27', items })).url).toBe(
      '/compra?semana=2026-12-21&alcance=dieta',
    )
    expect(
      buildPayload(due({ kind: 'missing_meal', meal: 'dinner', meal_date: '2026-12-27', today: '2026-12-27', items })).url,
    ).toBe('/compra?semana=2026-12-21&alcance=dieta')
  })

  it('presence y gramos que redondean a cero dicen que no hay', () => {
    const items: NotificationItem[] = [
      { type: 'missing', name: 'Leche', meal: 'breakfast', mode: 'presence', have_grams: 100, need_grams: null },
      { type: 'missing', name: 'Atún', meal: 'lunch', mode: 'weighed', have_grams: 0.4, need_grams: 200 },
    ]
    expect(buildPayload(due({ kind: 'missing', items })).body).toBe('Para mañana:\n• no hay leche\n• no hay atún')
  })

  it('recorta el cuerpo largo por líneas enteras', () => {
    const items: NotificationItem[] = Array.from({ length: 40 }, (_, index) => ({
      type: 'missing' as const,
      name: `Alimento con nombre bastante largo número ${index}`,
      meal: 'lunch' as const,
      mode: 'presence' as const,
      have_grams: 0,
      need_grams: null,
    }))
    const body = buildPayload(due({ kind: 'missing', items })).body
    expect(body.length).toBeLessThanOrEqual(MAX_BODY_BYTES)
    expect(body).toMatch(/\n… y \d+ más$/)
  })
})

describe('buildPayload — falta para hoy', () => {
  const items: NotificationItem[] = [
    { type: 'missing', name: 'Pechuga', meal: 'lunch', mode: 'weighed', have_grams: 300, need_grams: 500 },
  ]

  it('construye el aviso de hoy', () => {
    expect(buildPayload(due({ kind: 'missing_today', meal_date: '2026-11-17', items }))).toMatchObject({
      title: 'Falta para hoy',
      body: 'Para hoy:\n• falta pechuga (hay 300 g de 500 g)',
      url: '/compra?semana=2026-11-16&alcance=dieta',
      tag: 'missing-today-2026-11-17',
      channel: 'compra',
      color: '#2F7D4F',
      actions: [{ action: 'open', title: 'Ver la compra' }],
    })
  })

  it('construye el aviso de comida y usa la cena cuando corresponde', () => {
    expect(buildPayload(due({ kind: 'missing_meal', meal: 'lunch', meal_date: '2026-11-17', items }))).toMatchObject({
      title: 'Almuerzo en 1 h',
      body: '• Falta pechuga (hay 300 g de 500 g)',
      url: '/compra?semana=2026-11-16&alcance=dieta',
      tag: 'missing-meal-2026-11-17-lunch',
      channel: 'compra',
      color: '#2F7D4F',
      actions: [{ action: 'open', title: 'Ver la compra' }],
    })
    const dinner = buildPayload(due({ kind: 'missing_meal', meal: 'dinner', meal_date: '2026-11-17', items }))
    expect(dinner.title).toBe('Cena en 1 h')
    expect(dinner.tag).toBe('missing-meal-2026-11-17-dinner')
  })

  it('recorta los cuerpos nuevos por líneas enteras', () => {
    const longItems: NotificationItem[] = Array.from({ length: 40 }, (_, index) => ({
      type: 'missing' as const,
      name: `Alimento con nombre bastante largo número ${index}`,
      meal: 'lunch' as const,
      mode: 'presence' as const,
      have_grams: 0,
      need_grams: null,
    }))
    for (const kind of ['missing_today', 'missing_meal'] as const) {
      const body = buildPayload(due({ kind, items: longItems })).body
      expect(body.length).toBeLessThanOrEqual(MAX_BODY_BYTES)
      expect(body).toMatch(/\n… y \d+ más$/)
    }
  })
})

describe('buildPayload — datos estructurados (#73)', () => {
  const kinds = Object.keys(KIND_ICON) as DueNotification['kind'][]

  it.each(kinds)('%s lleva tipo, líneas, icono y distintivo propios, y el cuerpo son las líneas', (kind) => {
    const payload = buildPayload(due({ kind }))
    expect(payload.kind).toBe(kind)
    expect(payload.body).toBe(payload.lines.join('\n'))
    expect(payload.icon).toBe(`/notifications/${KIND_ICON[kind]}.png`)
    expect(payload.badge).toBe(`/notifications/${KIND_ICON[kind]}-badge.png`)
  })

  it('solo descongelar se queda hasta que se toca', () => {
    expect(kinds.filter((kind) => buildPayload(due({ kind })).requireInteraction)).toEqual(['thaw'])
  })

  it('el apuntado solo ofrece «Está bien» (solo retira) y «Revisar»', () => {
    expect(buildPayload(due({ kind: 'auto_confirmed' })).actions).toEqual([
      { action: 'dismiss', title: 'Está bien' },
      { action: 'open', title: 'Revisar' },
    ])
  })

  it('una lista normal no se recorta y una enorme cabe en un mensaje push', () => {
    const items = (length: number): NotificationItem[] =>
      Array.from({ length }, (_, index) => ({
        type: 'missing' as const,
        name: `Alimento número ${index}`,
        meal: 'lunch' as const,
        mode: 'presence' as const,
        have_grams: 0,
        need_grams: null,
      }))
    expect(buildPayload(due({ kind: 'missing', items: items(20) })).lines).toHaveLength(21)
    const huge = buildPayload(due({ kind: 'missing', items: items(500) }))
    expect(new TextEncoder().encode(JSON.stringify(huge)).length).toBeLessThan(3900)
    expect(huge.lines.at(-1)).toMatch(/^… y \d+ más$/)
  })
})

describe('isValidCronSecret', () => {
  it('rechaza vacío, nulo y distinto; acepta el igual', () => {
    expect(isValidCronSecret(null, 'secreto')).toBe(false)
    expect(isValidCronSecret('', '')).toBe(false)
    expect(isValidCronSecret('secreto', '')).toBe(false)
    expect(isValidCronSecret('otro', 'secreto')).toBe(false)
    expect(isValidCronSecret('secret', 'secreto')).toBe(false)
    expect(isValidCronSecret('secreto', 'secreto')).toBe(true)
  })
})

describe('isGoneStatus y ttlFor', () => {
  it('solo 404 y 410 son suscripciones caducadas', () => {
    expect(isGoneStatus(404)).toBe(true)
    expect(isGoneStatus(410)).toBe(true)
    expect(isGoneStatus(500)).toBe(false)
    expect(isGoneStatus(201)).toBe(false)
  })

  it('el aviso de descongelar vive más que el de cocinar', () => {
    expect(ttlFor('thaw')).toBe(THAW_TTL_S)
    expect(ttlFor('cooking')).toBe(COOKING_TTL_S)
    expect(ttlFor('missing')).toBe(THAW_TTL_S)
    expect(ttlFor('missing_today')).toBe(THAW_TTL_S)
    expect(ttlFor('missing_meal')).toBe(MISSING_MEAL_TTL_S)
    expect(ttlFor('auto_confirmed')).toBe(THAW_TTL_S)
    expect(ttlFor('shake')).toBe(SHAKE_TTL_S)
    expect(ttlFor('shake_late')).toBe(SHAKE_TTL_S)
    expect(THAW_TTL_S).toBeGreaterThan(COOKING_TTL_S)
  })
})

describe('deliverAll', () => {
  const sub = (id: string) => ({ id, channel: 'web' as const, endpoint: `https://push.test/${id}`, p256dh: 'p', auth: 'a' })
  const notification = (log_id: number, ids: string[]) => due({ log_id, subscriptions: ids.map(sub) })
  const recorder = () => {
    const results: DeliveryResult[] = []
    return {
      results,
      record: async (result: DeliveryResult) => {
        results.push(result)
        return null
      },
    }
  }

  it('cuenta enviados y registra cada aviso', async () => {
    const { results, record } = recorder()
    const total = await deliverAll(
      [notification(1, ['a', 'b']), notification(2, ['c'])],
      async () => ({ ok: true, gone: false }),
      record,
    )
    expect(total).toEqual({ sent: 3, failed: 0 })
    expect(results).toEqual([
      { log_id: 1, sent: 2, failed: 0, gone: [] },
      { log_id: 2, sent: 1, failed: 0, gone: [] },
    ])
  })

  it('un envío que lanza cuenta como fallido y no impide los siguientes avisos', async () => {
    const { results, record } = recorder()
    const onError = vi.fn()
    const send = async (n: DueNotification) => {
      if (n.log_id === 1) throw new Error('boom')
      return { ok: true, gone: false }
    }
    const total = await deliverAll([notification(1, ['a']), notification(2, ['b'])], send, record, { onError })
    expect(total).toEqual({ sent: 1, failed: 1 })
    expect(results.map((r) => [r.log_id, r.sent, r.failed])).toEqual([
      [1, 0, 1],
      [2, 1, 0],
    ])
    expect(onError).toHaveBeenCalledWith('send', 'threw')
  })

  it('un envío colgado se corta al llegar el timeout y sigue con los demás', async () => {
    vi.useFakeTimers()
    try {
      const { results, record } = recorder()
      const onError = vi.fn()
      const send = (n: DueNotification) =>
        n.log_id === 1 ? new Promise<never>(() => {}) : Promise.resolve({ ok: true, gone: false })
      const promise = deliverAll([notification(1, ['a']), notification(2, ['b'])], send, record, {
        timeoutMs: 50,
        onError,
      })
      await vi.advanceTimersByTimeAsync(60)
      expect(await promise).toEqual({ sent: 1, failed: 1 })
      expect(results[0]).toEqual({ log_id: 1, sent: 0, failed: 1, gone: [] })
      expect(onError).toHaveBeenCalledWith('send', 'timeout')
    } finally {
      vi.useRealTimers()
    }
  })

  it('pasa a record los ids de las suscripciones caducadas (gone)', async () => {
    const { results, record } = recorder()
    const send = async (_n: DueNotification, s: { id: string }) =>
      s.id === 'b' ? { ok: false, gone: true } : { ok: true, gone: false }
    await deliverAll([notification(1, ['a', 'b'])], send, record)
    expect(results[0]).toEqual({ log_id: 1, sent: 1, failed: 1, gone: ['b'] })
  })

  it('si record falla o lanza, sigue con los demás avisos y lo comunica sin datos', async () => {
    const onError = vi.fn()
    let calls = 0
    const record = async () => {
      calls++
      if (calls === 1) return '500'
      if (calls === 2) throw new Error('red')
      return null
    }
    const total = await deliverAll(
      [notification(1, ['a']), notification(2, ['b']), notification(3, ['c'])],
      async () => ({ ok: true, gone: false }),
      record,
      { onError },
    )
    expect(total).toEqual({ sent: 3, failed: 0 })
    expect(calls).toBe(3)
    expect(onError).toHaveBeenCalledWith('record', '500')
    expect(onError).toHaveBeenCalledWith('record', 'threw')
  })
})

describe('deliverAll — «el APK manda» con respaldo web (A1)', () => {
  const web = (id: string) => ({ id, channel: 'web' as const, endpoint: `https://push.test/${id}`, p256dh: 'p', auth: 'a' })
  const fcm = (id: string) => ({ id, channel: 'fcm' as const, endpoint: `token-largo-de-fcm-${id}`, p256dh: null, auth: null })
  const OK: SendOutcome = { ok: true, gone: false }
  const FAIL: SendOutcome = { ok: false, gone: false }
  const GONE: SendOutcome = { ok: false, gone: true }

  async function run(subscriptions: DueNotification['subscriptions'], outcomes: Record<string, SendOutcome>) {
    const sentTo: string[] = []
    const results: DeliveryResult[] = []
    const total = await deliverAll(
      [due({ subscriptions })],
      async (_due, subscription) => {
        sentTo.push(subscription.id)
        return outcomes[subscription.id] ?? FAIL
      },
      async (result) => {
        results.push(result)
        return null
      },
    )
    return { sentTo, results, total }
  }

  it('si la fcm sale bien, la web no se usa (sin duplicados)', async () => {
    const { sentTo, results, total } = await run([fcm('f'), web('w')], { f: OK, w: OK })
    expect(sentTo).toEqual(['f'])
    expect(total).toEqual({ sent: 1, failed: 0 })
    expect(results[0]).toEqual({ log_id: 1, sent: 1, failed: 0, gone: [] })
  })

  it('si la fcm caduca (gone), el aviso va a la web y la fila fcm se borra', async () => {
    const { sentTo, results } = await run([fcm('f'), web('w')], { f: GONE, w: OK })
    expect(sentTo).toEqual(['f', 'w'])
    expect(results[0]).toEqual({ log_id: 1, sent: 1, failed: 1, gone: ['f'] })
  })

  it('si la fcm falla sin caducar, también cae a la web y no se borra nada', async () => {
    const { sentTo, results } = await run([fcm('f'), web('w')], { f: FAIL, w: OK })
    expect(sentTo).toEqual(['f', 'w'])
    expect(results[0]).toEqual({ log_id: 1, sent: 1, failed: 1, gone: [] })
  })

  it('si fallan las dos, cuenta las dos como fallidas', async () => {
    const { total } = await run([fcm('f'), web('w')], {})
    expect(total).toEqual({ sent: 0, failed: 2 })
  })

  it('con varias fcm basta con que una salga bien', async () => {
    const { sentTo, results } = await run([fcm('f1'), fcm('f2'), web('w')], { f1: GONE, f2: OK })
    expect(sentTo.sort()).toEqual(['f1', 'f2'])
    expect(results[0]).toEqual({ log_id: 1, sent: 1, failed: 1, gone: ['f1'] })
  })

  it('sin fcm se envía a todas las web', async () => {
    const { sentTo } = await run([web('w1'), web('w2')], { w1: OK, w2: OK })
    expect(sentTo.sort()).toEqual(['w1', 'w2'])
  })

  it('con solo fcm y sin respaldo, un fallo es un fallo', async () => {
    const { sentTo, total } = await run([fcm('f')], {})
    expect(sentTo).toEqual(['f'])
    expect(total).toEqual({ sent: 0, failed: 1 })
  })
})

describe('routeSend y hasAnyChannel (A7)', () => {
  const web = { id: 'w', channel: 'web' as const, endpoint: 'https://push.test/w', p256dh: 'p', auth: 'a' }
  const fcm = { id: 'f', channel: 'fcm' as const, endpoint: 'token-largo-de-fcm-0001', p256dh: null, auth: null }
  const OK: SendOutcome = { ok: true, gone: false }

  it('reparte cada suscripción a su canal', async () => {
    const senders: ChannelSenders = { web: vi.fn(async () => OK), fcm: vi.fn(async () => OK) }
    const send = routeSend(senders)
    await send(due({}), web)
    await send(due({}), fcm)
    expect(senders.web).toHaveBeenCalledTimes(1)
    expect(senders.fcm).toHaveBeenCalledTimes(1)
  })

  it('un canal sin configurar falla sin borrar y sin tocar el otro', async () => {
    const webSender = vi.fn(async () => OK)
    const send = routeSend({ web: webSender, fcm: null })
    expect(await send(due({}), fcm)).toEqual({ ok: false, gone: false })
    expect(webSender).not.toHaveBeenCalled()
    expect(await routeSend({ web: null, fcm: vi.fn(async () => OK) })(due({}), web)).toEqual({ ok: false, gone: false })
  })

  it('sin FCM configurado, quien tiene fcm + web recibe por la web (respaldo)', async () => {
    const webSender = vi.fn(async () => OK)
    const sentTo: string[] = []
    await deliverAll(
      [due({ subscriptions: [fcm, web] })],
      async (n, s) => {
        sentTo.push(s.id)
        return routeSend({ web: webSender, fcm: null })(n, s)
      },
      async () => null,
    )
    expect(sentTo).toEqual(['f', 'w'])
    expect(webSender).toHaveBeenCalledTimes(1)
  })

  it('hasAnyChannel: 503 solo si no hay ningún canal', () => {
    expect(hasAnyChannel({ web: null, fcm: null })).toBe(false)
    expect(hasAnyChannel({ web: vi.fn(), fcm: null })).toBe(true)
    expect(hasAnyChannel({ web: null, fcm: vi.fn() })).toBe(true)
  })
})

describe('revisión de progreso lista', () => {
  it('abre «Cómo ha ido», sin botones ni emojis', () => {
    const payload = buildPayload(due({ kind: 'progress_review', meal: null, meal_date: '2026-12-24' }))
    expect(payload).toMatchObject({
      title: 'Revisión de progreso lista',
      url: '/mas/progreso/como-ha-ido',
      tag: 'progress-review-2026-12-24',
      channel: 'avisos',
      icon: '/notifications/progress.png',
    })
    expect(payload.actions).toBeUndefined()
  })
})
