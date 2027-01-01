import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

const MS = 200

// Un texto en línea que aparece y desaparece fundiendo (issue 462). Lo que ya está al montar no se anima. Al irse, lo
// último que decía lo pinta solo el CSS: ni lectores ni búsquedas lo encuentran ya en la página.
export function FadePresence({ show, className, children }: { show: boolean; className?: string; children: ReactNode }) {
  const [first] = useState(show)
  const [changed, setChanged] = useState(false)
  const [present, setPresent] = useState(show)
  if (show !== first && !changed) setChanged(true)
  if (show && !present) setPresent(true)

  const node = useRef<HTMLSpanElement>(null)
  const said = useRef('')
  useLayoutEffect(() => {
    const span = node.current
    if (!span) return
    if (show) {
      said.current = span.textContent ?? ''
      delete span.dataset.leaving
    } else span.dataset.leaving = said.current
  })

  useEffect(() => {
    if (show || !present) return
    const timer = window.setTimeout(() => setPresent(false), MS)
    return () => window.clearTimeout(timer)
  }, [show, present])

  if (!show && !present) return null
  return (
    <span
      ref={node}
      aria-hidden={show ? undefined : true}
      className={cn(
        'transition-opacity duration-200 ease-out motion-reduce:duration-150',
        !show && 'opacity-0 before:content-[attr(data-leaving)]',
        changed && show && 'starting:opacity-0',
        className,
      )}
    >
      {show ? children : null}
    </span>
  )
}
