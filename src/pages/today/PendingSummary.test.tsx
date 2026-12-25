import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DayWarning } from '@/lib/dayWarnings'
import type { MissingItem, MissingShopping } from '@/lib/missingShopping'
import type { PendingMeal } from '@/lib/pendingMeals'
import type { ThawReminder } from '@/lib/thawReminders'
import { PendingSummary } from './PendingSummary'

const mocks = vi.hoisted(() => ({ fetchPendingMeals: vi.fn(), fetchMissingShopping: vi.fn() }))
vi.mock('@/lib/pendingMeals', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pendingMeals')>()),
  fetchPendingMeals: mocks.fetchPendingMeals,
}))
vi.mock('@/lib/missingShopping', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/missingShopping')>()),
  fetchMissingShopping: mocks.fetchMissingShopping,
}))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

const meal = (date: string, ...userIds: string[]): PendingMeal => ({ date, meal: 'lunch', userIds })
const thawOf = (...names: string[]): ThawReminder[] =>
  names.map((name) => ({ kind: 'dish', id: name, name, date: '2026-11-13', meal: 'lunch', freezerItems: [], missingGrams: null, pack: null, cuts: [], packs: [] }))

const missingItem = (name: string): MissingItem => ({ name, meal: 'lunch', mode: 'weighed', haveGrams: 0, needGrams: 500 })
const missingOf = (today: string[], tomorrow: string[]): MissingShopping => ({
  today: today.map(missingItem),
  tomorrow: tomorrow.map(missingItem),
})

const shortfall = (name: string): DayWarning => ({
  key: `${name}-protein`, userId: name, name, kind: 'shortfall', grams: 41, reason: 'at_max', hasShake: false,
})
const shake = (name: string): DayWarning => ({ key: `${name}-shake`, userId: name, name, kind: 'shake', meal: 'snack', reason: 'free' })

function setup(
  pending: PendingMeal[] | null,
  thaw: ThawReminder[],
  reloadKey = 0,
  warnings: DayWarning[] = [],
  who: { scope: 'mine' | 'house'; userId: string | null } = { scope: 'mine', userId: null },
  missing: MissingShopping = missingOf([], []),
) {
  mocks.fetchPendingMeals.mockResolvedValue(pending ? { data: pending, error: null } : { data: null, error: { message: 'x' } })
  mocks.fetchMissingShopping.mockResolvedValue({ data: missing, error: null })
  const ui = (key: number) => (
    <MemoryRouter>
      <PendingSummary householdId="h1" today="2026-11-13" thaw={thaw} warnings={warnings} reloadKey={key} selfId="u1" {...who} />
    </MemoryRouter>
  )
  const view = render(ui(reloadKey))
  return { rerender: (key: number) => view.rerender(ui(key)) }
}

describe('PendingSummary', () => {
  beforeEach(() => {
    mocks.fetchPendingMeals.mockReset()
    mocks.fetchMissingShopping.mockReset()
  })

  const split = [meal('2026-11-11', 'u1'), meal('2026-11-12', 'u2')]

  it('en «Mi día» cuenta solo las comidas de quien mira', async () => {
    setup(split, [], 0, [], { scope: 'mine', userId: 'u1' })

    expect(await screen.findByRole('link', { name: '1 comida por confirmar de días anteriores · Ver pendientes' })).toHaveAttribute(
      'href',
      '/pendientes',
    )
  })

  it('en «Casa» cuenta todas y lleva a «Pendientes» en «Casa»', async () => {
    setup(split, [], 0, [], { scope: 'house', userId: null })

    expect(await screen.findByRole('link', { name: '2 comidas por confirmar de días anteriores · Ver pendientes' })).toHaveAttribute(
      'href',
      '/pendientes?vista=casa',
    )
  })

  it('con algo que descongelar y comidas por confirmar, nombra lo que hay que sacar en la fila de calabaza', async () => {
    setup([meal('2026-11-11'), meal('2026-11-12')], thawOf('Lentejas con verduras y pollo'))
    const link = await screen.findByRole('link', {
      name: 'Descongela lentejas con verduras y pollo · 2 comidas por confirmar de días anteriores · Ver pendientes',
    })
    expect(link).toHaveAttribute('href', '/pendientes')
    expect(link).toHaveClass('bg-warning-soft', 'text-warning-foreground', 'min-h-12')
    expect(link.querySelector('strong')).toHaveTextContent('Descongela lentejas con verduras y pollo')
  })

  it('flota encima de la lista: sticky, por encima de las tarjetas, con sombra flotante', async () => {
    setup([], thawOf('Salmón'))
    const link = await screen.findByRole('link', { name: /Descongela salmón/ })
    expect(link).toHaveClass('sticky', 'z-10', 'shadow-flotante')
    expect(link.className).toContain('safe-area-inset-top')
  })

  it('con dos cosas las nombra', async () => {
    setup([meal('2026-11-12')], thawOf('Salmón', 'Gambas'))
    expect(
      await screen.findByRole('link', { name: 'Descongela salmón y gambas · 1 comida por confirmar de días anteriores · Ver pendientes' }),
    ).toBeInTheDocument()
  })

  it('con más, nombra la primera y cuenta el resto', async () => {
    setup([], thawOf('Salmón', 'Gambas', 'Pollo'))
    expect(await screen.findByRole('link', { name: 'Descongela salmón y 2 más · Ver pendientes' })).toBeInTheDocument()
  })

  it('solo descongelar: no menciona las comidas', async () => {
    setup([], thawOf('Salmón'))
    const link = await screen.findByRole('link', { name: 'Descongela salmón · Ver pendientes' })
    expect(link).toHaveClass('bg-warning-soft')
  })

  it('solo comidas por confirmar: recipiente neutro y flotante, sin icono de «hecho»', async () => {
    setup([meal('2026-11-12'), meal('2026-11-11'), meal('2026-11-10')], [])
    const link = await screen.findByRole('link', { name: '3 comidas por confirmar de días anteriores · Ver pendientes' })
    expect(link).toHaveClass('bg-card', 'sticky', 'shadow-flotante')
    expect(link).not.toHaveClass('bg-warning-soft')
    expect(link.querySelector('.lucide-circle-check')).toBeNull()
    expect(link.querySelector('.lucide-list-todo')).not.toBeNull()
  })

  it('una comida por confirmar, en singular', async () => {
    setup([meal('2026-11-12')], [])
    expect(await screen.findByRole('link', { name: '1 comida por confirmar de días anteriores · Ver pendientes' })).toBeInTheDocument()
  })

  it('sin pendientes no sale nada', async () => {
    setup([], [])
    await vi.waitFor(() => expect(mocks.fetchPendingMeals).toHaveBeenCalled())
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('si no se pueden cargar las comidas, sale solo lo de descongelar', async () => {
    setup(null, thawOf('Salmón'))
    expect(await screen.findByRole('link', { name: 'Descongela salmón · Ver pendientes' })).toBeInTheDocument()
  })

  it('recuenta al cambiar reloadKey', async () => {
    const { rerender } = setup([meal('2026-11-12')], [])
    await screen.findByRole('link', { name: /1 comida por confirmar/ })
    mocks.fetchPendingMeals.mockResolvedValue({ data: [], error: null })
    rerender(1)
    await vi.waitFor(() => expect(screen.queryByRole('link')).not.toBeInTheDocument())
  })

  describe('avisos de la dieta', () => {
    it('solo macros: calabaza, icono de aviso y primer fragmento en negrita con mayúscula', async () => {
      setup([], [], 0, [shortfall('Dani')])
      const link = await screen.findByRole('link', { name: 'Falta proteína a Dani · Ver pendientes' })
      expect(link).toHaveClass('bg-warning-soft', 'text-warning-foreground')
      expect(link.querySelector('.lucide-triangle-alert')).not.toBeNull()
      expect(link.querySelector('.lucide-list-todo')).toBeNull()
      expect(link.querySelector('strong')).toHaveTextContent('Falta proteína a Dani')
    })

    it('con dos personas las nombra en orden', async () => {
      setup([], [], 0, [shortfall('Dani'), shortfall('Ana')])
      expect(await screen.findByRole('link', { name: 'Falta proteína a Dani y Ana · Ver pendientes' })).toBeInTheDocument()
    })

    it('solo batido: «batido sin añadir a Dani»', async () => {
      setup([], [], 0, [shake('Dani')])
      const link = await screen.findByRole('link', { name: 'Batido sin añadir a Dani · Ver pendientes' })
      expect(link).toHaveClass('bg-warning-soft')
    })

    it('proteína y comidas: la proteína primero, en negrita, y las comidas detrás', async () => {
      setup([meal('2026-11-12')], [], 0, [shortfall('Dani')])
      const link = await screen.findByRole('link', { name: 'Falta proteína a Dani · 1 comida por confirmar de días anteriores · Ver pendientes' })
      expect(link.querySelector('strong')).toHaveTextContent(/^Falta proteína a Dani$/)
      expect(link).toHaveClass('bg-warning-soft')
    })

    it('descongelar, proteína y comidas: el copo manda y todo va unido con «·»', async () => {
      setup([meal('2026-11-12'), meal('2026-11-11')], thawOf('Salmón'), 0, [shortfall('Dani')])
      const link = await screen.findByRole('link', {
        name: 'Descongela salmón · falta proteína a Dani · 2 comidas por confirmar de días anteriores · Ver pendientes',
      })
      expect(link.querySelector('.lucide-snowflake')).not.toBeNull()
      expect(link.querySelector('strong')).toHaveTextContent('Descongela salmón')
    })

    it('con avisos y sin comidas ni descongelar sigue saliendo', async () => {
      setup([], [], 0, [shortfall('Dani')])
      expect(await screen.findByRole('link')).toHaveAttribute('href', '/pendientes')
    })
  })
  describe('lo que falta comprar', () => {
    it('solo falta para mañana: línea corta con el número, sin nombres, en calabaza', async () => {
      setup([], [], 0, [], { scope: 'mine', userId: 'u1' }, missingOf([], ['Pechuga', 'Huevos', 'Leche']))
      const link = await screen.findByRole('link', { name: 'Faltan 3 cosas para mañana · Ver pendientes' })
      expect(link).toHaveAttribute('href', '/pendientes')
      expect(link).toHaveClass('bg-warning-soft', 'text-warning-foreground')
      expect(link).not.toHaveTextContent(/Pechuga|Huevos|Leche/)
      expect(mocks.fetchMissingShopping).toHaveBeenCalledWith('h1', '2026-11-13', 'u1')
    })

    it('singular y hoy antes que mañana', async () => {
      setup([], [], 0, [], { scope: 'mine', userId: 'u1' }, missingOf(['Pechuga'], ['Huevos', 'Leche']))
      expect(
        await screen.findByRole('link', { name: 'Falta 1 cosa para hoy · faltan 2 cosas para mañana · Ver pendientes' }),
      ).toBeInTheDocument()
    })

    it('en «Casa» cuenta lo de la casa (sin persona) y lleva a «Pendientes» en «Casa»', async () => {
      setup([], [], 0, [], { scope: 'house', userId: null }, missingOf([], ['Pechuga']))
      const link = await screen.findByRole('link', { name: 'Falta 1 cosa para mañana · Ver pendientes' })
      expect(link).toHaveAttribute('href', '/pendientes?vista=casa')
      expect(mocks.fetchMissingShopping).toHaveBeenCalledWith('h1', '2026-11-13', null)
    })

    it('convive con descongelar y comidas: descongelar primero, luego la compra y las comidas', async () => {
      setup([meal('2026-11-12')], thawOf('Salmón'), 0, [], { scope: 'mine', userId: null }, missingOf([], ['Pechuga', 'Huevos']))
      expect(
        await screen.findByRole('link', {
          name: 'Descongela salmón · faltan 2 cosas para mañana · 1 comida por confirmar de días anteriores · Ver pendientes',
        }),
      ).toBeInTheDocument()
    })

    it('al marcarlo comprado (entra en stock y se recuenta) el aviso desaparece', async () => {
      const { rerender } = setup([], [], 0, [], { scope: 'mine', userId: 'u1' }, missingOf([], ['Pechuga']))
      await screen.findByRole('link', { name: /Falta 1 cosa para mañana/ })
      mocks.fetchMissingShopping.mockResolvedValue({ data: missingOf([], []), error: null })
      rerender(1)
      await vi.waitFor(() => expect(screen.queryByRole('link')).not.toBeInTheDocument())
    })

    it('se vuelve a contar cuando cambia lo que hay en casa', async () => {
      mocks.fetchPendingMeals.mockResolvedValue({ data: [], error: null })
      mocks.fetchMissingShopping.mockResolvedValue({ data: missingOf([], []), error: null })
      const ui = (stockKey: string) => (
        <MemoryRouter>
          <PendingSummary householdId="h1" today="2026-11-13" thaw={[]} warnings={[]} reloadKey={0} stockKey={stockKey} scope="mine" userId="u1" selfId="u1" />
        </MemoryRouter>
      )
      const { rerender } = render(ui('2|700'))
      await vi.waitFor(() => expect(mocks.fetchMissingShopping).toHaveBeenCalledTimes(1))
      mocks.fetchMissingShopping.mockResolvedValue({ data: missingOf([], ['Huevos']), error: null })
      rerender(ui('1|500'))
      expect(await screen.findByRole('link', { name: 'Falta 1 cosa para mañana · Ver pendientes' })).toBeInTheDocument()
    })

    it('si no se puede cargar lo que falta, la fila se queda con lo demás', async () => {
      setup([meal('2026-11-12')], [])
      mocks.fetchMissingShopping.mockResolvedValue({ data: null, error: { message: 'x' } })
      expect(await screen.findByRole('link', { name: '1 comida por confirmar de días anteriores · Ver pendientes' })).toBeInTheDocument()
    })
  })
})
