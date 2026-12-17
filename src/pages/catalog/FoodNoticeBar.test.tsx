import { act, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NOTICE_MS } from '@/components/FloatingNotice'
import { FoodNoticeBar } from './FoodNoticeBar'
import type { FoodNotice } from './foodNotice'

const CREATED: FoodNotice = { kind: 'created', id: 'f1', name: 'Kéfir' }

function setup(onDismiss = vi.fn()) {
  const router = createMemoryRouter([{ path: '/', element: <FoodNoticeBar notice={CREATED} onDismiss={onDismiss} /> }])
  render(<RouterProvider router={router} />)
  return onDismiss
}

describe('FoodNoticeBar', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('se cierra solo a los 6 s', () => {
    const onDismiss = setup()
    act(() => vi.advanceTimersByTime(NOTICE_MS - 1))
    expect(onDismiss).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it('no se cierra mientras «Añadir otro» tiene el foco', () => {
    const onDismiss = setup()
    fireEvent.focus(screen.getByRole('link', { name: 'Añadir otro' }))
    act(() => vi.advanceTimersByTime(NOTICE_MS * 2))
    expect(onDismiss).not.toHaveBeenCalled()
  })
})
