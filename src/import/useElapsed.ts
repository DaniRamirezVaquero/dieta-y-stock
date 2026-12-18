import { useEffect, useState } from 'react'
import { formatElapsed } from '@/lib/dietImportProgress'

// Tiempo transcurrido desde `startedAt` («1:12»), al segundo. Sin arranque conocido no hay nada que contar.
export function useElapsed(startedAt: number | undefined): string | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (startedAt === undefined) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [startedAt])
  return startedAt === undefined ? null : formatElapsed(now - startedAt)
}
