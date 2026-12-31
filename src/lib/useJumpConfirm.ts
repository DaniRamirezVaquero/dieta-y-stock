import { useCallback, useRef } from 'react'
import { measurementJumps, type JumpCandidate } from '@/lib/measureCoherence'
import type { Measurement } from '@/lib/profiles'

// El primer intento con un salto grande devuelve el aviso; repetirlo con las mismas cifras lo da por bueno.
export function useJumpConfirm() {
  const seen = useRef<string | null>(null)
  return useCallback((next: JumpCandidate, history: readonly Measurement[], current: Measurement | null = null): string | null => {
    const text = measurementJumps(next, history, current).join(' ')
    if (!text || seen.current === text) return null
    seen.current = text
    return `${text} Si es correcto, vuelve a pulsar para guardarlo.`
  }, [])
}
