import { useCallback, useEffect, useState } from 'react'
import { clearConfirmed, peekConfirmed } from './justConfirmed'

// Cuándo se recoge la tarjeta (con la tapa ya puesta), cuándo suben las barras y cuándo acaba el gesto.
const FOLD_MS = 240
const BARS_MS = 380
const END_MS = 660

// El gesto de la comida recién confirmada (issue 109): 'cover' con la tarjeta aún abierta bajo la tapa, 'fold'
// mientras se recoge y 'bars' cuando las barras del día ya cuentan lo comido. null = no hay gesto.
export function useCelebration(date: string, ready: boolean) {
  const [confirmed] = useState(() => peekConfirmed(date))
  const [phase, setPhase] = useState<'cover' | 'fold' | 'bars' | 'done'>('cover')

  const finish = useCallback(() => {
    clearConfirmed()
    setPhase('done')
  }, [])

  const running = confirmed !== null && ready && phase !== 'done'
  useEffect(() => {
    if (!confirmed || !ready) return
    const timers = [
      window.setTimeout(() => setPhase('fold'), FOLD_MS),
      window.setTimeout(() => setPhase('bars'), BARS_MS),
      window.setTimeout(finish, END_MS),
    ]
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [confirmed, ready, finish])

  const active = confirmed !== null && confirmed.date === date && phase !== 'done'
  return { celebration: active && running ? { ...confirmed, phase } : null, finish }
}
