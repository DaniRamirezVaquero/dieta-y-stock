import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StockItem } from '@/lib/stock'
import type { ThawReminder } from '@/lib/thawReminders'
import { ThawNotice } from './ThawNotice'

const mocks = vi.hoisted(() => ({ moveStock: vi.fn(), moveStockPart: vi.fn(), keepStockScraps: vi.fn() }))
vi.mock('@/lib/stockScraps', () => ({ keepStockScraps: mocks.keepStockScraps }))
vi.mock('@/lib/stock', () => ({ moveStock: mocks.moveStock, moveStockPart: mocks.moveStockPart }))

const TODAY = '2026-11-03'
const PACK = { grams: 360, name: 'Paquete' }
const item = (id: string, quantity: number): StockItem => ({
  id,
  foodId: 'f-gambas',
  dishId: null,
  location: 'freezer',
  openedOn: null,
  listWeek: null,
  createdAt: `2026-11-0${id.slice(1)}T10:00:00Z`,
  quantity,
})
const reminder = (extra: Partial<ThawReminder>): ThawReminder => ({
  kind: 'food',
  id: 'f-gambas',
  name: 'Gambas peladas',
  date: '2026-11-04',
  meal: 'lunch',
  freezerItems: [item('s1', 360), item('s2', 360), item('s3', 360)],
  missingGrams: 300,
  pack: PACK,
  cuts: [],
  packs: [],
  ...extra,
})

const onMoved = vi.fn()
const setup = (reminders: ThawReminder[]) =>
  render(
    <MemoryRouter>
      <ThawNotice
        rows={reminders.map((item) => ({ key: `${item.kind}-${item.id}`, item, leaving: false, enter: false }))}
        today={TODAY}
        householdId="h1"
        onMoved={onMoved}
        onGone={vi.fn()}
        undone={0}
        leaving={false}
      />
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  mocks.moveStock.mockResolvedValue({ data: null, error: null })
  mocks.moveStockPart.mockResolvedValue({ data: 'x', error: null })
})

describe('ThawNotice', () => {
  it('con un corte guardado lo dice junto al nombre', () => {
    setup([reminder({ cuts: [{ prep: 'en filetes', meal: 'lunch', grams: 300 }] })])
    expect(screen.getByText('Gambas peladas (en filetes)')).toBeInTheDocument()
  })

  it('con dos cortes, una línea por corte con su comida y gramos', () => {
    setup([
      reminder({
        cuts: [
          { prep: 'en filetes', meal: 'lunch', grams: 350 },
          { prep: 'en tiras', meal: 'dinner', grams: 250 },
        ],
      }),
    ])
    expect(screen.getByText(/en filetes · almuerzo · 350 g/)).toBeInTheDocument()
    expect(screen.getByText(/en tiras · cena · 250 g/)).toBeInTheDocument()
  })

  it('dice cuánto sacar y mueve solo eso', async () => {
    setup([reminder({ missingGrams: 200 })])
    expect(screen.getByText('200 g')).toBeInTheDocument()
    expect(screen.getByText(/de un paquete de 360 g/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Pasar a la nevera: Gambas peladas' }))

    expect(mocks.moveStockPart).toHaveBeenCalledTimes(1)
    expect(mocks.moveStockPart).toHaveBeenCalledWith('h1', 's1', 200, 'fridge')
    expect(onMoved).toHaveBeenCalledWith(expect.objectContaining({ name: 'Gambas peladas', partial: false }))
  })

  it('450 g con paquetes de 360: un paquete entero y 90 g de otro', async () => {
    setup([reminder({ missingGrams: 450 })])
    expect(screen.getByText('1 paquete + 90 g')).toBeInTheDocument()
    expect(screen.getByText(/450 g en total/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cambiar cantidad|Más:|Menos:/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Pasar a la nevera: Gambas peladas' }))

    expect(mocks.moveStockPart.mock.calls.map((call) => [call[1], call[2]])).toEqual([
      ['s1', 360],
      ['s2', 90],
    ])
  })

  it('sin gramos y con un solo envase, lo pasa entero como antes', async () => {
    setup([reminder({ missingGrams: null, pack: null, freezerItems: [item('s1', 500)] })])
    await userEvent.click(screen.getByRole('button', { name: 'Pasar a la nevera: Gambas peladas' }))
    expect(mocks.moveStock).toHaveBeenCalledWith('h1', 's1', 'fridge')
    expect(mocks.moveStockPart).not.toHaveBeenCalled()
  })

  it('sin gramos y con varios envases, deja elegir en el congelador', () => {
    setup([reminder({ missingGrams: null, pack: null })])
    expect(screen.getByRole('link', { name: 'Elegir en el congelador' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Pasar a la nevera/ })).not.toBeInTheDocument()
  })

  it('si un movimiento falla, para y lo avisa', async () => {
    mocks.moveStockPart.mockResolvedValueOnce({ data: 'x', error: null }).mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup([reminder({ missingGrams: 540 })])
    await userEvent.click(screen.getByRole('button', { name: 'Pasar a la nevera: Gambas peladas' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido pasar a la nevera')
    expect(mocks.moveStockPart).toHaveBeenCalledTimes(2)
    // Lo que sí se movió llega para poder deshacerlo.
    expect(onMoved).toHaveBeenCalledWith(expect.objectContaining({ ids: expect.arrayContaining([expect.any(String)]), partial: true }))
  })

  it('con paquetes numerados: chapas, pesos sumados y mueve justo esos envases', async () => {
    setup([
      reminder({
        freezerItems: [item('s1', 250), item('s2', 240), item('s3', 360)],
        packs: [
          { itemId: 's1', no: 1, grams: 250, cut: 'en dados' },
          { itemId: 's2', no: 2, grams: 240, cut: 'en dados' },
        ],
      }),
    ])
    expect(screen.getByText('Gambas peladas (en dados)')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Paquetes 1 y 2' })).toBeInTheDocument()
    expect(screen.getByText('250 g + 240 g')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Pasar a la nevera: Gambas peladas' }))

    expect(mocks.moveStock.mock.calls.map((call) => call[1])).toEqual(['s1', 's2'])
    expect(mocks.moveStockPart).not.toHaveBeenCalled()
    expect(onMoved).toHaveBeenCalledWith(expect.objectContaining({ name: 'Gambas peladas', partial: false }))
  })

  it('un paquete: chapa en singular y su peso', () => {
    setup([reminder({ packs: [{ itemId: 's3', no: 3, grams: 352, cut: null }] })])
    expect(screen.getByRole('img', { name: 'Paquete 3' })).toBeInTheDocument()
    expect(screen.getByText('352 g')).toBeInTheDocument()
  })

  it('sin paquetes y con rendimiento: «Saca … congelados» y los útiles para la comida', () => {
    setup([reminder({ missingGrams: 309, pack: null, thawYield: 0.75 })])
    expect(screen.getByText('Saca 412 g congelados')).toBeInTheDocument()
    expect(screen.getByText(/309 g útiles para la comida/)).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('si falla mover un paquete, avisa y no da el aviso por hecho', async () => {
    mocks.moveStock.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    setup([reminder({ packs: [{ itemId: 's1', no: 1, grams: 250, cut: null }] })])
    await userEvent.click(screen.getByRole('button', { name: 'Pasar a la nevera: Gambas peladas' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(onMoved).not.toHaveBeenCalled()
  })

  it('el nombre lleva a la ficha del alimento (#314)', () => {
    setup([reminder({})])
    expect(screen.getByRole('link', { name: /Gambas peladas/ })).toHaveAttribute('href', '/stock/alimento/f-gambas')
  })

  describe('si quedaría un resto en el congelador (issue 420)', () => {
    const open = () => userEvent.click(screen.getByRole('button', { name: 'Pasar a la nevera: Gambas peladas' }))

    it('pregunta antes de mover y no repite cuánto queda', async () => {
      setup([reminder({})])
      await open()

      expect(screen.getByText(/Quedarían 60 g en el congelador\./)).toBeInTheDocument()
      expect(screen.getByText('¿Los sacas también?')).toBeInTheDocument()
      expect(screen.queryByText(/quedan /)).not.toBeInTheDocument()
      expect(mocks.moveStockPart).not.toHaveBeenCalled()
    })

    it('«Sacar» mueve el envase entero', async () => {
      setup([reminder({})])
      await open()
      await userEvent.click(screen.getByRole('button', { name: 'Sacar los 360 g: Gambas peladas' }))

      expect(mocks.moveStock).toHaveBeenCalledWith('h1', 's1', 'fridge')
      expect(mocks.moveStockPart).not.toHaveBeenCalled()
      expect(mocks.keepStockScraps).not.toHaveBeenCalled()
      expect(onMoved).toHaveBeenCalled()
    })

    it('«Dejar» mueve lo justo y lo recuerda; si recordarlo falla no es un error', async () => {
      mocks.keepStockScraps.mockResolvedValue({ data: null, error: { message: 'x' } })
      setup([reminder({})])
      await open()
      await userEvent.click(screen.getByRole('button', { name: 'Dejar 60 g: Gambas peladas' }))

      expect(mocks.moveStockPart).toHaveBeenCalledWith('h1', 's1', 300, 'fridge')
      expect(mocks.keepStockScraps).toHaveBeenCalledWith('h1', ['s1'])
      expect(onMoved).toHaveBeenCalled()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('con rendimiento las cifras van en peso congelado', async () => {
      setup([reminder({ missingGrams: 300, pack: null, thawYield: 0.75 })])
      await open()

      expect(screen.getByText(/Quedarían 80 g en el congelador\./)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Sacar los 480 g: Gambas peladas' })).toBeInTheDocument()
    })
  })
})
