import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { ReviewNotice } from './ReviewNotice'

const show = (nextReviewOn: string | null) =>
  render(
    <MemoryRouter>
      <ReviewNotice userId="yo" nextReviewOn={nextReviewOn} today="2026-12-25" />
    </MemoryRouter>,
  )

describe('ReviewNotice', () => {
  it('el día de la revisión lleva al registro guiado', () => {
    show('2026-12-25')
    expect(screen.getByRole('link', { name: /Hoy toca revisión/ }).getAttribute('href')).toBe('/mas/progreso/revision?persona=yo')
  })

  it('sigue mientras no se haga', () => {
    show('2026-12-22')
    expect(screen.getByRole('link', { name: /Revisión pendiente/ })).toBeTruthy()
  })

  it.each([null, '2026-12-26'])('no sale si no toca (%s)', (next) => {
    show(next)
    expect(screen.queryByRole('link')).toBeNull()
  })
})
