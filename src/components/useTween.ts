import { useEffect, useRef, useState } from 'react'

// La curva `ease-enter`, cubic-bezier(.16,1,.3,1): la misma que mueve la barra, para que cifra y tramo vayan a la par.
function easeEnter(x: number): number {
  let t = x
  for (let i = 0; i < 8; i += 1) {
    const u = 1 - t
    const error = 3 * u * u * t * 0.16 + 3 * u * t * t * 0.3 + t ** 3 - x
    const slope = 3 * u * u * 0.16 + 6 * u * t * 0.14 + 3 * t * t * 0.7
    if (Math.abs(error) < 1e-4) break
    t = Math.min(1, Math.max(0, t - error / slope))
  }
  return 1 - (1 - t) ** 3
}

const isStill = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

// Una cifra que cuenta hasta su nuevo valor (#287). `from(n)` le dice que lo que se ve ahora es `n` (lo recién escrito),
// para contar desde ahí. Con «reducir movimiento», salta.
export function useTween(value: number, ms = 360): { shown: number; from: (seen: number) => void } {
  const [shown, setShown] = useState(value)
  const [kick, setKick] = useState(0)
  const current = useRef(value)

  useEffect(() => {
    const start = current.current
    if (start === value) {
      setShown(value)
      return
    }
    const still = isStill()
    const t0 = performance.now()
    let frame = window.requestAnimationFrame(function tick(time) {
      const done = still ? 1 : Math.min(1, Math.max(0, (time - t0) / ms))
      current.current = done === 1 ? value : start + (value - start) * easeEnter(done)
      setShown(current.current)
      if (done < 1) frame = window.requestAnimationFrame(tick)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [value, ms, kick])

  return {
    shown: shown === value ? value : Math.round(shown),
    from: (seen) => {
      current.current = seen
      setShown(seen)
      setKick((now) => now + 1)
    },
  }
}
