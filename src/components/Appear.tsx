import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

const LEAVE_MS = 220

type Props = { show: boolean; className?: string; innerClassName?: string; children: ReactNode }

// Algo que entra y sale abriéndose y recogiéndose en altura (issue 364). Lo que ya está al montar no se anima. Al irse,
// enseña lo último que tuvo hasta recogerse. Son transiciones: otro cambio a mitad parte de lo que se ve.
export function Appear({ show, className, innerClassName, children }: Props) {
  const [first] = useState(show)
  const [changed, setChanged] = useState(false)
  const [present, setPresent] = useState(show)
  const last = useRef(children)
  if (show !== first && !changed) setChanged(true)
  if (show && !present) setPresent(true)
  if (show) last.current = children

  // Lo que se va no se queda con el foco: quien espera que caiga en `body` lo recoge.
  const node = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const focused = document.activeElement
    if (!show && focused instanceof HTMLElement && node.current?.contains(focused)) focused.blur()
  }, [show])

  useEffect(() => {
    if (show || !present) return
    const timer = window.setTimeout(() => setPresent(false), LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [show, present])

  if (!show && !present) return null
  return (
    <div
      ref={node}
      inert={!show}
      aria-hidden={show ? undefined : true}
      data-enter={changed && show ? '' : undefined}
      className={cn(
        'grid motion-reduce:[transition:opacity_150ms_ease-out]',
        show
          ? 'grid-rows-[1fr] opacity-100 [transition:grid-template-rows_300ms_var(--ease-enter),opacity_200ms_ease-out_60ms]'
          : 'grid-rows-[0fr] opacity-0 [transition:grid-template-rows_220ms_var(--ease-enter),opacity_140ms_ease-out]',
        changed && 'starting:grid-rows-[0fr] starting:opacity-0',
        className,
      )}
    >
      <div className="min-h-0 min-w-0 overflow-hidden">
        <div className={innerClassName}>{show ? children : last.current}</div>
      </div>
    </div>
  )
}
