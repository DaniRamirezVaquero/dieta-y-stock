import { useCallback, useEffect, useState } from 'react'
import { whenUncovered } from '@/lib/splash'
import { clearConfirmed, peekConfirmed } from './justConfirmed'

// Antes de la tapa, la tarjeta tiene que verse: al volver del formulario la pantalla aún está entrando (issue 358).
const ARRIVE_MS = 350
// Contado desde que la tapa se pinta: cuándo se recoge la tarjeta (con ella puesta), cuándo suben las barras y cuándo
// acaba el gesto. El final va con margen sobre los 640 ms de la tapa (index.css) para no cortarla.
export const FOLD_MS = 240
export const BARS_MS = 380
export const END_MS = 720

// El gesto de la comida recién confirmada (issue 109): 'arrive' con la tarjeta abierta esperando a verse, 'cover'
// mientras cae la tapa, 'fold' mientras se recoge y 'bars' cuando las barras del día ya cuentan lo comido. null = no
// hay gesto.
export function useCelebration(date: string, ready: boolean) {
  const [confirmed] = useState(() => peekConfirmed(date))
  const [phase, setPhase] = useState<'arrive' | 'cover' | 'fold' | 'bars' | 'done'>('arrive')

  const finish = useCallback(() => {
    clearConfirmed()
    setPhase('done')
  }, [])

  const running = confirmed !== null && ready && phase !== 'done'
  useEffect(() => {
    if (!confirmed || !ready) return
    let timer: number | undefined
    const cancel = whenUncovered(() => {
      timer = window.setTimeout(() => setPhase((current) => (current === 'arrive' ? 'cover' : current)), ARRIVE_MS)
    })
    return () => {
      cancel()
      window.clearTimeout(timer)
    }
  }, [confirmed, ready])

  const covering = confirmed !== null && ready && phase !== 'arrive' && phase !== 'done'
  useEffect(() => {
    if (!covering) return
    let timers: number[] = []
    // La animación de CSS arranca con el primer pintado, no con el render: en un móvil lento el reloj empezaría antes.
    const frame = window.requestAnimationFrame(() => {
      timers = [
        window.setTimeout(() => setPhase('fold'), FOLD_MS),
        window.setTimeout(() => setPhase('bars'), BARS_MS),
        window.setTimeout(finish, END_MS),
      ]
    })
    return () => {
      window.cancelAnimationFrame(frame)
      timers.forEach((timer) => window.clearTimeout(timer))
    }
  }, [covering, finish])

  const active = confirmed !== null && confirmed.date === date && phase !== 'done'
  return { celebration: active && running ? { ...confirmed, phase } : null, finish }
}
