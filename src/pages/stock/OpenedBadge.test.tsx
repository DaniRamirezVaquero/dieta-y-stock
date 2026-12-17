import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { OpenedBadge } from './OpenedBadge'

const badge = (openedOn: string, openDays: number | null, today = '2026-11-03') =>
  render(<OpenedBadge openedOn={openedOn} openDays={openDays} today={today} />)

describe('OpenedBadge', () => {
  it('sin «Abierto dura» solo dice cuándo se abrió, aunque lleve semanas', () => {
    badge('2026-10-01', null)
    const text = screen.getByText('Abierto hace 33 días')
    expect(text.className).not.toContain('warning')
  })

  it('con «Abierto dura» añade la fecha límite', () => {
    badge('2026-11-01', 5)
    expect(screen.getByText('Abierto hace 2 días · gástalo antes del viernes').className).not.toContain('warning')
  })

  it('pasa a aviso (calabaza) la víspera de la fecha límite', () => {
    badge('2026-11-01', 3)
    expect(screen.getByText('Abierto hace 2 días · gástalo mañana').className).toContain('warning')
  })
})
