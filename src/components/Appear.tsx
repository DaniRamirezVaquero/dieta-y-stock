import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

const LEAVE_MS = 220
const SLOW_LEAVE_MS = 300
const LONG_MS = 420
// Espera de 120 ms más los 300 de abrir el hueco (`arriving`).
const ARRIVE_MS = 440

type Props = {
  show: boolean
  className?: string
  innerClassName?: string
  // Recoger en 300 ms, como al abrir (familia «transformación en el sitio», issue 460).
  slow?: boolean
  // Abrir y recoger en 420 ms (la propuesta de aligerar, issue 461).
  long?: boolean
  // No recorta mientras está a la vista: para no comerse la sombra de lo de dentro.
  shadow?: boolean
  // Aparece ya montado y aun así entra abriéndose (una fila nueva de una lista).
  enter?: boolean
  // Algo que llega a una lista tras una acción (issue 463): el hueco espera 120 ms y lo de dentro crece de 0,94 a 1
  // desde arriba. Solo recorta mientras se abre o se recoge.
  arriving?: boolean
  children: ReactNode
}

// Algo que entra y sale abriéndose y recogiéndose en altura (issue 364). Lo que ya está al montar no se anima. Al irse,
// enseña lo último que tuvo hasta recogerse. Son transiciones: otro cambio a mitad parte de lo que se ve.
export function Appear({ show, className, innerClassName, slow = false, long = false, shadow = false, enter = false, arriving = false, children }: Props) {
  const [first] = useState(show)
  const [changed, setChanged] = useState(enter)
  const [present, setPresent] = useState(show)
  const last = useRef(children)
  if (show !== first && !changed) setChanged(true)
  if (show && !present) setPresent(true)
  if (show) last.current = children

  const [arrived, setArrived] = useState(false)
  useEffect(() => {
    if (!arriving || !show) return
    const timer = window.setTimeout(() => setArrived(true), ARRIVE_MS)
    return () => {
      window.clearTimeout(timer)
      setArrived(false)
    }
  }, [arriving, show])

  // Lo que se va no se queda con el foco: quien espera que caiga en `body` lo recoge.
  const node = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const focused = document.activeElement
    if (!show && focused instanceof HTMLElement && node.current?.contains(focused)) focused.blur()
  }, [show])

  useEffect(() => {
    if (show || !present) return
    const timer = window.setTimeout(() => setPresent(false), long ? LONG_MS : slow ? SLOW_LEAVE_MS : LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [show, present, slow, long])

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
          : cn(
              'grid-rows-[0fr] opacity-0',
              slow
                ? '[transition:grid-template-rows_300ms_var(--ease-enter),opacity_140ms_ease-out]'
                : '[transition:grid-template-rows_220ms_var(--ease-enter),opacity_140ms_ease-out]',
            ),
        long && 'motion-safe:[transition-duration:420ms,200ms]',
        arriving && show && 'motion-safe:[transition-delay:120ms,120ms]',
        changed && 'starting:grid-rows-[0fr] starting:opacity-0',
        className,
      )}
    >
      <div className={cn('min-h-0 min-w-0', !((shadow || (arriving && arrived)) && show) && 'overflow-hidden')}>
        <div
          className={cn(
            arriving && 'origin-top motion-safe:[transition:scale_420ms_var(--ease-enter)_120ms] motion-safe:starting:scale-[0.94]',
            innerClassName,
          )}
        >{show ? children : last.current}</div>
      </div>
    </div>
  )
}
