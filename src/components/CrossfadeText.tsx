import { useEffect, useState } from 'react'

const LEAVE_MS = 120

// Un texto que cambia: el viejo se va (100 ms) y entra el nuevo (180 ms). El primero no se anima.
export function CrossfadeText({ text }: { text: string }) {
  const [pair, setPair] = useState<{ now: string; old: string | null; changed: boolean }>({ now: text, old: null, changed: false })
  if (pair.now !== text) setPair({ now: text, old: pair.now, changed: true })

  useEffect(() => {
    if (pair.old === null) return
    const timer = window.setTimeout(() => setPair((value) => ({ ...value, old: null })), LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [pair.old])

  // Sin cambios, el texto va suelto: sin envoltorios.
  if (!pair.changed) return pair.now

  return (
    <span className="grid">
      <span
        key={pair.now}
        className="[grid-area:1/1] transition-opacity delay-100 duration-180 starting:opacity-0"
      >
        {pair.now}
      </span>
      {pair.old !== null && (
        <span key={pair.old} aria-hidden className="[grid-area:1/1] opacity-0 transition-opacity duration-100 starting:opacity-100">
          {pair.old}
        </span>
      )}
    </span>
  )
}
