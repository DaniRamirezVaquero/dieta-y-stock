import { render, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { slideIn } from './motion'
import { SlidingPill } from './SlidingPill'
import { useSlideDirection } from './slideDirection'

const pill = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-sliding-pill]')

describe('SlidingPill', () => {
  it('se coloca en la fila y columna de la opción elegida', () => {
    const { container } = render(<SlidingPill index={3} count={4} columns={2} pad={4} gap={4} />)

    expect(pill(container)?.style.transform).toBe('translate(calc(1 * (100% + 4px)), calc(1 * (100% + 4px)))')
  })

  it('sin opción elegida no se pinta', () => {
    const { container } = render(<SlidingPill index={-1} count={5} pad={6} />)

    expect(pill(container)).toBeNull()
  })
})

describe('useSlideDirection', () => {
  it('no anima la primera vez y después dice hacia dónde se ha movido', () => {
    const { result, rerender } = renderHook(useSlideDirection, { initialProps: '2026-12-24' })
    expect(result.current).toBeNull()
    expect(slideIn(result.current)).toBeUndefined()

    rerender('2026-12-25')
    expect(result.current).toBe('forward')
    expect(slideIn(result.current)).toContain('slide-in-from-right-6')

    rerender('2026-12-23')
    expect(result.current).toBe('back')
    expect(slideIn(result.current)).toContain('slide-in-from-left-6')
  })
})
