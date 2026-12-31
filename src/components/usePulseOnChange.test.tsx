import { render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePulseOnChange } from './usePulseOnChange'

const animate = vi.fn()
let arm: () => void

function Probe({ signal }: { signal: number }) {
  const ref = useRef<HTMLDivElement>(null)
  arm = usePulseOnChange(ref, signal)
  return (
    <div
      ref={(node) => {
        ref.current = node
        if (node) node.animate = animate
      }}
    />
  )
}

describe('usePulseOnChange', () => {
  afterEach(() => animate.mockReset())

  it('solo pulsa con el primer cambio tras armarlo', () => {
    const { rerender } = render(<Probe signal={1} />)
    rerender(<Probe signal={2} />)
    expect(animate).not.toHaveBeenCalled()

    arm()
    rerender(<Probe signal={2} />)
    expect(animate).not.toHaveBeenCalled()

    rerender(<Probe signal={3} />)
    rerender(<Probe signal={4} />)
    expect(animate).toHaveBeenCalledTimes(1)
  })
})
