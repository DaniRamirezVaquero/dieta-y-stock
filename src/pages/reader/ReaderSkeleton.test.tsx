import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SKELETON_DELAY_MS } from '@/components/Skeleton'
import { ReaderSkeleton } from './ReaderSkeleton'
import { READER_TABS } from './readerTabs'

const LAYOUTS = ['mobile', 'portrait', 'landscape', 'desktop'] as const

describe('ReaderSkeleton', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it.each(LAYOUTS.flatMap((layout) => READER_TABS.map(({ id }) => [layout, id] as const)))('%s, %s: el menú ya funciona y el esqueleto sale pasado el umbral', (layout, tab) => {
    const onTab = vi.fn()
    const { container } = render(<ReaderSkeleton layout={layout} tab={tab} onTab={onTab} onSignOut={vi.fn()} />)
    const frame = container.querySelector(`[data-skeleton="reader-${tab}"]`)
    expect(frame?.children.length).toBe(0)
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS))
    expect(frame?.children.length).toBe(1)
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Cargando…')
    act(() => screen.getByRole('button', { name: 'Fotos' }).click())
    expect(onTab).toHaveBeenCalledWith('fotos')
  })
})
