import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { ReadyDish, ReadyOption } from '@/lib/readyDishes'
import { ReadyNotices } from './ReadyNotices'

const dish = (extra: Partial<ReadyDish> = {}): ReadyDish => ({
  dishId: 'd1',
  dishName: 'Lentejas',
  enough: true,
  servings: 2,
  eaters: 2,
  locations: ['fridge'],
  itemIds: ['p1'],
  ...extra,
})

function setup(option: Partial<ReadyOption> = {}) {
  render(
    <MemoryRouter>
      <ReadyNotices option={{ dishes: [dish()], allReady: true, dishCount: 1, ...option }} />
    </MemoryRouter>,
  )
}

describe('ReadyNotices', () => {
  it('con raciones que llegan dice que ya está hecho y enlaza al envase', () => {
    setup()
    expect(screen.getByRole('link', { name: 'Ya está hecho: 2 raciones en la nevera' })).toHaveAttribute('href', '/stock/p1')
  })

  it('en singular, y con dos sitios los nombra y enlaza al stock', () => {
    setup({ dishes: [dish({ servings: 1, locations: ['fridge', 'freezer'], itemIds: ['p1', 'p2'] })] })
    expect(screen.getByRole('link', { name: 'Ya está hecho: 1 ración en la nevera y en el congelador' })).toHaveAttribute('href', '/stock')
  })

  it('si no llega lo dice', () => {
    setup({ dishes: [dish({ enough: false, servings: 1, itemIds: ['p1', 'p2'] })] })
    const link = screen.getByRole('link', { name: 'Hay 1 ración y coméis 2: no llega para todos En la nevera' })
    expect(link).toHaveAttribute('href', '/stock?sitio=fridge')
  })

  it('con varios platos nombra cada uno', () => {
    setup({ dishCount: 2, allReady: false })
    expect(screen.getByText('Lentejas: ya está hecho, 2 raciones en la nevera')).toBeInTheDocument()
  })
})
