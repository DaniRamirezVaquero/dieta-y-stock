import { useEffect, useRef, useState } from 'react'

const MS = 500

// La cifra cuenta hasta su nuevo valor cuando cambia (no al aparecer). Con «reducir movimiento», salta.
export function useCountUp(value: number): number {
  const [shown, setShown] = useState(value)
  const current = useRef(value)

  useEffect(() => {
    const from = current.current
    if (from === value) return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    const start = performance.now()
    const tick = (time: number) => {
      const done = still ? 1 : Math.min(1, Math.max(0, (time - start) / MS))
      current.current = done === 1 ? value : from + (value - from) * (1 - (1 - done) ** 4)
      setShown(current.current)
      if (done < 1) frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [value])

  return shown
}
