import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDayView } from '@/lib/dayView'
import type { ExtraMeal, ExtraMealPerson } from '@/lib/extraMeals'
import { DAY, dayData } from '@/test/dayData'
import { FOODS } from '@/test/dayFixtures'
import { ExtraMealCard } from './ExtraMealCard'

const mocks = vi.hoisted(() => ({ confirmExtraMeal: vi.fn(), undoExtraMeal: vi.fn(), deleteExtraMeal: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/lib/extraMealsApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/extraMealsApi')>()), ...mocks }))

const view = buildDayView(dayData(), DAY)
const [daniel, laura] = view.people
const DONE = '2026-11-03T15:00:00Z'

const foods = (userId: string, confirmedAt: string | null = null): ExtraMealPerson => ({
  userId,
  source: 'foods',
  items: [{ foodId: FOODS.pollo.id, grams: 150 }],
  macros: { kcal: 165, protein: 31, carbs: 0, fat: 3.6 },
  estimate: null,
  missing: [],
  confirmedAt,
})
const estimate = (userId: string, confirmedAt: string | null = null, text: string | null = 'Tarta de queso y un té'): ExtraMealPerson => ({
  userId,
  source: 'estimate',
  items: [],
  macros: { kcal: 480, protein: 8, carbs: 50, fat: 26 },
  estimate: { text, source: 'google' },
  missing: [],
  confirmedAt,
})
const extra = (people: ExtraMealPerson[], more: Partial<ExtraMeal> = {}): ExtraMeal => ({
  id: 'e1',
  date: DAY,
  time: '16:30',
  name: 'Merienda de cumpleaños',
  away: false,
  createdBy: 'u1',
  people,
  ...more,
})

const onChanged = vi.fn()
const onConfirmed = vi.fn()
const onUndo = vi.fn()
function renderCard(item: ExtraMeal, props: { people?: typeof view.people; isNow?: boolean; today?: string; now?: Date } = {}) {
  return render(
    <MemoryRouter>
      <ExtraMealCard
        extra={item}
        people={props.people ?? [daniel]}
        catalog={view.catalog}
        householdId="h1"
        today={props.today ?? DAY}
        now={props.now ?? new Date(`${DAY}T20:00:00`)}
        isNow={props.isNow ?? false}
        scope={(props.people?.length ?? 1) > 1 ? 'house' : 'mine'}
        onChanged={onChanged}
        onConfirmed={onConfirmed}
        onUndo={onUndo}
      />
    </MemoryRouter>,
  )
}

describe('ExtraMealCard', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => {
      mock.mockReset()
      mock.mockResolvedValue({ data: [], error: null })
    })
    onChanged.mockReset()
    onConfirmed.mockReset()
    onUndo.mockReset()
  })
  afterEach(cleanup)

  it('«Ahora» va junto a la hora y la tarjeta nace desplegada', () => {
    renderCard(extra([foods('u1')]), { isNow: true })
    expect(screen.getByText('· Ahora')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'He comido esto' })).toBeInTheDocument()
  })

  it('sin «Ahora» nace plegada: «Puntual · hora» y título, sin filas', () => {
    renderCard(extra([foods('u1')]))
    expect(screen.getByRole('button', { name: /Merienda de cumpleaños/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Pechuga de pollo')).not.toBeInTheDocument()
    expect(screen.getByText('Puntual · 16:30')).toBeInTheDocument()
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
  })

  it('Casa, los dos pendientes: dos paneles con su origen mezclado y «Hemos comido esto» para todos', async () => {
    renderCard(extra([foods('u1'), estimate('u2')]), { people: [daniel, laura], isNow: true })
    expect(screen.getByRole('group', { name: 'Daniel' })).toHaveTextContent('Pechuga de pollo')
    const ana = screen.getByRole('group', { name: 'Laura' })
    expect(ana).toHaveTextContent('Tarta de queso y un té')
    expect(ana).toHaveTextContent('≈ 480 kcal estimadas')
    expect(screen.getByText('Sale del stock lo de Daniel · lo de Laura es estimado.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Hemos comido esto' }))
    expect(mocks.confirmExtraMeal).toHaveBeenCalledWith('h1', 'e1', null)
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
  })

  it('en «Casa», una puntual de una sola persona es su única fila', () => {
    renderCard(extra([foods('u2')]), { people: [daniel, laura] })
    expect(screen.getByRole('listitem')).toHaveTextContent('Laura · pendiente')
  })

  it('a medias: plegada, una fila por persona; «He comido esto» confirma solo a quien falta', async () => {
    renderCard(extra([foods('u1', DONE), estimate('u2')]), { people: [daniel, laura] })
    const rows = screen.getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Daniel · comió · 165 kcal')
    expect(rows[1]).toHaveTextContent(/^Laura · pendiente$/)
    await userEvent.click(screen.getByRole('button', { name: /Merienda de cumpleaños/ }))
    await userEvent.click(screen.getByRole('button', { name: 'He comido esto' }))
    expect(mocks.confirmExtraMeal).toHaveBeenCalledWith('h1', 'e1', 'u2')
  })

  it('confirmada mezclada: filas sin la nota, que se lee al abrir en su panel', async () => {
    renderCard(extra([foods('u1', DONE), estimate('u2', DONE)], { name: 'Aperitivo con los vecinos' }), { people: [daniel, laura] })
    const rows = screen.getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Daniel · comió · 165 kcal')
    expect(rows[0]).not.toHaveTextContent('estimadas')
    expect(rows[1]).toHaveTextContent('Laura · comió · 480 kcal estimadas')
    expect(screen.queryByText('Tarta de queso y un té')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Aperitivo/ }))
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
    const ana = screen.getByRole('group', { name: 'Laura' })
    expect(ana).toHaveTextContent('Tarta de queso y un té')
    expect(ana).toHaveTextContent('P 8 · H 50 · G 26')
    expect(screen.queryByRole('button', { name: /He comido|Hemos comido/ })).not.toBeInTheDocument()
  })

  it('confirmada fuera: círculo con pin y «Fuera», sin sello ni etiqueta', () => {
    const { container } = renderCard(extra([estimate('u1', DONE)], { away: true }))
    expect(container.querySelector('[data-choice="away"] .lucide-map-pin')).not.toBeNull()
    expect(screen.getByRole('listitem')).toHaveTextContent(/^Fuera · 480 kcal estimadas$/)
    expect(container.querySelector('[data-seal]')).toBeNull()
  })

  it('pendiente y fuera: la fila dice «Como fuera», sin cifras', () => {
    renderCard(extra([foods('u1')], { away: true }))
    expect(screen.getByRole('listitem')).toHaveTextContent(/^Como fuera$/)
  })

  it('sin nombre, el título es lo escrito y no se repite en la fila', () => {
    renderCard(extra([estimate('u1', DONE)], { name: null }), { isNow: true })
    expect(screen.getAllByText('Tarta de queso y un té')).toHaveLength(1)
  })

  it('un texto larguísimo de título se recorta plegada y se lee entero al abrir (#469)', async () => {
    const text = 'Un cruasán a la plancha y un café con leche. '.repeat(11).trim()
    renderCard(extra([estimate('u1', DONE, text)], { name: null }))
    const heading = screen.getByRole('heading')
    expect(heading.querySelector('.line-clamp-2')).toHaveTextContent(text)
    await userEvent.click(screen.getByRole('button', { name: /Almuerzo|Comida puntual|cruasán/ }))
    expect(heading.querySelector('.line-clamp-2')).toBeNull()
    expect(heading).toHaveTextContent(text)
  })

  it('sin nombre ni texto, «Comida puntual»', () => {
    renderCard(extra([estimate('u1', DONE, null)], { name: null }))
    expect(screen.getByText('Comida puntual')).toBeInTheDocument()
  })

  it('con dos confirmados, el menú nombra a quién se deshace', async () => {
    renderCard(extra([foods('u1', DONE), foods('u2', DONE)]), { people: [daniel, laura] })
    await userEvent.click(screen.getByRole('button', { name: 'Más acciones de esta comida' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Deshacer lo de Laura' }))
    expect(mocks.undoExtraMeal).toHaveBeenCalledWith('h1', 'e1', 'u2')
  })

  it('un fallo al deshacer se dice en la tarjeta', async () => {
    mocks.undoExtraMeal.mockResolvedValue({ data: null, error: { message: 'Lo que salió ya se tocó.' } })
    renderCard(extra([foods('u1', DONE)]))
    await userEvent.click(screen.getByRole('button', { name: 'Más acciones de esta comida' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Deshacer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Lo que salió ya se tocó.')
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('fecha futura: pendiente, sin confirmar y con la compra', async () => {
    renderCard(extra([foods('u1')], { date: '2026-11-05' }))
    await userEvent.click(screen.getByRole('button', { name: /Merienda de cumpleaños/ }))
    expect(screen.queryByRole('button', { name: 'He comido esto' })).not.toBeInTheDocument()
    expect(screen.getByText('Entra en la lista de la compra.')).toBeInTheDocument()
    expect(screen.getByText('Se podrá marcar como hecha ese día.')).toBeInTheDocument()
  })

  it('un panel dentro de la tarjeta nunca ofrece «Comí otra cosa» ni «Comí fuera»', async () => {
    renderCard(extra([foods('u1')]), { isNow: true })
    const card = within(document.querySelector('article') as HTMLElement)
    expect(card.queryByText(/otra cosa/i)).not.toBeInTheDocument()
    expect(card.queryByRole('button', { name: /Fuera/ })).not.toBeInTheDocument()
  })

  describe('fichas de la tarjeta plegada (issue 448)', () => {
    const at = (time: string) => new Date(`${DAY}T${time}:00`)
    const quick = () => screen.queryByRole('button', { name: 'Comido' })

    it.each([
      ['antes del margen', { now: at('15:59') }, false],
      ['desde 30 min antes de su hora', { now: at('16:00') }, true],
      ['un día pasado', { today: '2026-11-04', now: new Date('2026-11-04T07:00:00') }, true],
      ['un día futuro', { today: '2026-11-02', now: new Date('2026-11-02T20:00:00') }, false],
    ])('%s', (_, props, shown) => {
      renderCard(extra([foods('u1')]), props)
      expect(quick() !== null).toBe(shown)
      expect(screen.queryByRole('link', { name: 'Editar' }) !== null).toBe(shown)
    })

    it('«Comido» confirma sin desplegar y entrega el aviso con su «Deshacer»', async () => {
      renderCard(extra([foods('u1')]))
      expect(screen.getByRole('link', { name: 'Editar' })).toHaveAttribute('href', expect.stringContaining('e1'))
      await userEvent.click(screen.getByRole('button', { name: 'Comido' }))
      expect(mocks.confirmExtraMeal).toHaveBeenCalledWith('h1', 'e1', 'u1')
      const confirmed = onConfirmed.mock.calls[0][0]
      expect(confirmed).toMatchObject({ userIds: ['u1'], wasOpen: false, notice: { message: 'Apuntada. Sale del stock.' } })

      await confirmed.notice.undo()
      expect(onUndo).toHaveBeenCalled()
      expect(mocks.undoExtraMeal).toHaveBeenCalledWith('h1', 'e1', 'u1')
    })

    it('en «Casa» con alguien ya confirmado: filas y un botón para quien falta, sin «Editar»', async () => {
      renderCard(extra([foods('u1', DONE), foods('u2')]), { people: [daniel, laura] })
      expect(screen.getAllByRole('listitem')).toHaveLength(2)
      expect(screen.queryByRole('link', { name: 'Editar' })).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar lo de Laura' }))
      expect(mocks.confirmExtraMeal).toHaveBeenCalledWith('h1', 'e1', 'u2')
    })

    it('mientras guarda dice «Guardando…» y las dos quedan inactivas; si falla, sale el error sin gesto', async () => {
      let resolve: (value: unknown) => void = () => {}
      mocks.confirmExtraMeal.mockReturnValue(new Promise((done) => (resolve = done)))
      renderCard(extra([foods('u1')]))
      await userEvent.click(screen.getByRole('button', { name: 'Comido' }))
      expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Editar' })).toBeDisabled()

      resolve({ data: null, error: { message: 'Sin conexión' } })
      expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión')
      expect(onConfirmed).not.toHaveBeenCalled()
    })

    it('con la pregunta de borrar abierta no salen las fichas', async () => {
      renderCard(extra([foods('u1')]))
      await userEvent.click(screen.getByRole('button', { name: /Más acciones/ }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Borrar comida' }))
      expect(quick()).not.toBeInTheDocument()
    })
  })
})
