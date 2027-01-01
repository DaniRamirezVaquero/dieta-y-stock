import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { useHeightTransition } from './useHeightTransition'

const LEAVE_MS = 120
const HEIGHT_MS = 300

type Shown = { key: string; node: ReactNode }

// Cambio de contenido en el mismo hueco (issue 460): lo viejo se funde encima (120 ms), lo nuevo entra a los 80 ms
// subiendo 8 px y el hueco anima su altura. Lo primero no se anima. Con «reducir movimiento», salto con fundido.
export function SwapContent({ swapKey, children }: { swapKey: string; children: ReactNode }) {
  const [state, setState] = useState<{ key: string; old: Shown | null; changed: boolean }>({ key: swapKey, old: null, changed: false })
  const last = useRef<Shown>({ key: swapKey, node: children })
  if (state.key !== swapKey) setState({ key: swapKey, old: last.current, changed: true })
  useEffect(() => {
    last.current = { key: swapKey, node: children }
  })

  const node = useRef<HTMLSpanElement>(null)
  useHeightTransition(node, swapKey, HEIGHT_MS)

  const { old } = state
  useEffect(() => {
    if (!old) return
    const timer = window.setTimeout(() => setState((current) => ({ ...current, old: null })), LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [old])

  return (
    <span ref={node} className="relative block">
      <span
        key={swapKey}
        className={cn(
          'block [transition:opacity_180ms_ease-out_80ms,translate_300ms_var(--ease-enter)_60ms] motion-reduce:[transition:opacity_150ms_ease-out]',
          state.changed && 'starting:opacity-0 motion-safe:starting:translate-y-2',
        )}
      >
        {children}
      </span>
      {old && old.key !== swapKey && (
        <span
          key={old.key}
          inert
          aria-hidden
          className="absolute inset-x-0 top-0 block opacity-0 transition-opacity duration-120 ease-out starting:opacity-100 motion-reduce:hidden"
        >
          {old.node}
        </span>
      )}
    </span>
  )
}
