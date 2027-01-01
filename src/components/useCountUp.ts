import { useEffect, useRef, useState } from 'react'
import { whenUncovered } from '@/lib/splash'

const MS = 500

const isStill = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

// La cifra cuenta desde cero al aparecer y hasta su nuevo valor cuando cambia. Con «reducir movimiento», salta.
// `fromZero: false`: al montar sale tal cual y solo cuenta cuando cambia. `jumpFromZero`: lo que no había no cuenta, sale.
export function useCountUp(value: number, { fromZero = true, ms = MS, jumpFromZero = false } = {}): number {
  const [shown, setShown] = useState(() => (isStill() || !fromZero ? value : 0))
  const current = useRef(shown)

  useEffect(() => {
    const from = current.current
    if (from === value) return
    const still = isStill() || (jumpFromZero && from === 0)
    let frame = 0
    let start = 0
    const tick = (time: number) => {
      const done = still ? 1 : Math.min(1, Math.max(0, (time - start) / ms))
      current.current = done === 1 ? value : from + (value - from) * (1 - (1 - done) ** 4)
      setShown(current.current)
      if (done < 1) frame = window.requestAnimationFrame(tick)
    }
    const cancel = whenUncovered(() => {
      start = performance.now()
      frame = window.requestAnimationFrame(tick)
    })
    return () => {
      cancel()
      window.cancelAnimationFrame(frame)
    }
  }, [value, ms, jumpFromZero])

  return shown
}
