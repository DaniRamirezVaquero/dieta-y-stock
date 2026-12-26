import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { StockNotice } from '@/lib/stockView'
import { StockNotices } from './StockNotices'

const prepared = (extra: Partial<Extract<StockNotice, { kind: 'prepared' }>> = {}): StockNotice => ({
  kind: 'prepared',
  dishId: 'd1',
  dishName: 'Lentejas',
  servings: 3,
  location: 'freezer',
  itemIds: ['p1'],
  ...extra,
})

const opened = (extra: Partial<Extract<StockNotice, { kind: 'opened' }>> = {}): StockNotice => ({
  kind: 'opened',
  itemId: 's1',
  foodName: 'Arroz',
  location: 'pantry',
  text: 'abierto hoy',
  perishable: true,
  deadline: '2026-11-05',
  deadlineText: 'gástalo antes del jueves',
  quantity: 30,
  missing: null,
  low: true,
  ...extra,
})

const idle = { busy: new Set<string>(), error: null, onFinish: vi.fn() }

function setup(notices: StockNotice[], finish?: Parameters<typeof StockNotices>[0]['finish']) {
  render(
    <MemoryRouter>
      <StockNotices notices={notices} finish={finish} />
    </MemoryRouter>,
  )
}

describe('StockNotices', () => {
  it('no pinta nada sin avisos', () => {
    setup([])
    expect(document.body.textContent).toBe('')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('el envase abierto no depende del género del alimento', () => {
    setup([opened({ foodName: 'Pechuga de pollo', location: 'fridge', text: 'abierto hace 5 días', low: false })])
    expect(screen.getByText('Envase abierto de pechuga de pollo')).toBeInTheDocument()
    expect(screen.getByText('En la nevera · abierto hace 5 días · gástalo antes del jueves')).toBeInTheDocument()
  })

  it('si la nevera no llega, el abierto del congelador dice solo lo que falta', () => {
    setup([opened({ foodName: 'Pollo', location: 'freezer', perishable: false, deadline: null, deadlineText: null, low: false, missing: 150 })])
    expect(screen.getByText('En el congelador. Usa ese antes de abrir otro. Faltan 150 g.')).toBeInTheDocument()
  })

  it('un abierto que no se estropea es una nota discreta, sin color de aviso', () => {
    setup([opened({ perishable: false, deadline: null, deadlineText: null, low: false })])
    expect(screen.getByText('En la despensa. Usa ese antes de abrir otro.')).toBeInTheDocument()
    expect(document.querySelector('.bg-warning-soft')).toBeNull()
  })

  it('con fecha límite lo dice', () => {
    setup([opened({ low: false })])
    expect(screen.getByText('Envase abierto de arroz')).toBeInTheDocument()
    expect(screen.getByText('En la despensa · abierto hoy · gástalo antes del jueves')).toBeInTheDocument()
    expect(document.querySelector('.bg-warning-soft')).not.toBeNull()
  })

  it('si queda poco lo dice y ofrece darlo por acabado', async () => {
    const onFinish = vi.fn()
    const notice = opened()
    setup([notice], { ...idle, onFinish })

    expect(screen.getByText(/abierto hoy · gástalo antes del jueves · quedan 30\sg/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '¿Se acabó?' }))
    expect(onFinish).not.toHaveBeenCalled()
    expect(screen.getByRole('group')).toHaveAccessibleName(/Lo que queda \(30\sg\).*No se puede deshacer/)
    await userEvent.click(screen.getByRole('button', { name: 'Sí, se acabó' }))

    expect(onFinish).toHaveBeenCalledWith(notice)
  })

  it('si queda de sobra, o la pantalla no deja acabarlo, no pregunta', () => {
    setup([opened({ low: false })], idle)
    setup([opened({ itemId: 's2' })])

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByText(/quedan/)).not.toBeInTheDocument()
  })

  it('mientras guarda se desactiva y un fallo se ve en su aviso', async () => {
    setup([opened()], { ...idle, busy: new Set(['s1']), error: { itemId: 's1', message: 'No se ha podido guardar.' } })

    const button = screen.getByRole('button', { name: '¿Se acabó?' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(button)
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido guardar.')
  })

  it('el envase abierto lleva a su ficha y «¿Se acabó?» queda fuera del enlace', () => {
    setup([opened()], idle)

    const link = screen.getByRole('link', { name: /Envase abierto de arroz/ })
    expect(link).toHaveAttribute('href', '/stock/s1')
    expect(link).not.toContainElement(screen.getByRole('button', { name: '¿Se acabó?' }))
  })

  it('con un solo envase de plato enlaza a él', () => {
    setup([prepared()])
    expect(screen.getByRole('link', { name: 'Tienes 3 raciones preparadas En el congelador' })).toHaveAttribute(
      'href',
      '/stock/p1',
    )
  })

  it('con varios envases enlaza a la lista del sitio y el singular concuerda', () => {
    setup([prepared({ servings: 1, itemIds: ['p1', 'p2'] })])
    const link = screen.getByRole('link', { name: 'Tienes 1 ración preparada En el congelador' })
    expect(link).toHaveAttribute('href', '/stock?sitio=freezer')
  })

  it('el mismo plato en dos sitios da dos avisos', () => {
    setup([prepared(), prepared({ location: 'fridge', itemIds: ['p3'] })])
    expect(screen.getAllByRole('link')).toHaveLength(2)
  })
})
