import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

// La fila aguanta 240 ms con su tic antes de plegarse en 380 ms; un panel se pliega al momento en 220 ms.
const ROW_MS = 240 + 380
const PANEL_MS = 220
const OPEN_MS = 300

type Props = HTMLAttributes<HTMLElement> & {
  as?: 'div' | 'li'
  out: boolean
  // Vuelve a salir (deshacer): entra abriéndose.
  enter?: boolean
  // Panel de dentro de una fila: sin espera y más corto.
  quick?: boolean
  // Ya se ha plegado del todo: quien lo pinta lo puede quitar.
  onGone?: () => void
  // El hueco del contenedor (`gap`) que hay que recoger con él: `-mb-4`, `-mt-2`…
  outClassName?: string
  innerClassName?: string
  children: ReactNode
}

// Plegado de salida de la familia «transformación en el sitio» (issue 464): lo que se acaba de quitar se recoge con
// su contenido puesto, inerte. Son transiciones: si vuelve a mitad, parte de lo que se ve.
export function Fold({ as: Tag = 'div', out, enter = false, quick = false, onGone, outClassName, className, innerClassName, children, ...rest }: Props) {
  const [entering, setEntering] = useState(enter)
  const gone = useRef(onGone)
  useEffect(() => {
    gone.current = onGone
  })
  useEffect(() => {
    if (!entering) return
    const timer = window.setTimeout(() => setEntering(false), OPEN_MS + 20)
    return () => window.clearTimeout(timer)
  }, [entering])
  useEffect(() => {
    if (!out) return
    const timer = window.setTimeout(() => gone.current?.(), quick ? PANEL_MS : ROW_MS)
    return () => window.clearTimeout(timer)
  }, [out, quick])

  // Lo que se va no se queda con el foco: quien espera que caiga en `body` lo recoge.
  const node = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const focused = document.activeElement
    if (out && focused instanceof HTMLElement && node.current?.contains(focused)) focused.blur()
  }, [out])

  return (
    <Tag
      {...rest}
      ref={(element: HTMLElement | null) => {
        node.current = element
      }}
      inert={out}
      aria-hidden={out ? true : undefined}
      data-out={out ? '' : undefined}
      className={cn(
        'grid',
        out
          ? cn(
              'grid-rows-[0fr] opacity-0',
              quick
                ? '[transition:grid-template-rows_220ms_var(--ease-enter),opacity_140ms_ease-out,margin_220ms_var(--ease-enter)] motion-reduce:[transition:opacity_150ms_ease-out,grid-template-rows_0s_150ms]'
                : '[transition:grid-template-rows_380ms_var(--ease-enter)_240ms,opacity_140ms_ease-out_240ms,margin_380ms_var(--ease-enter)_240ms] motion-reduce:[transition:opacity_150ms_ease-out_240ms,grid-template-rows_0s_390ms,margin_0s_390ms]',
              outClassName,
            )
          : 'grid-rows-[1fr] opacity-100 [transition:grid-template-rows_300ms_var(--ease-enter),opacity_200ms_ease-out_60ms,margin_300ms_var(--ease-enter)] motion-reduce:[transition:opacity_150ms_ease-out]',
        enter && 'starting:grid-rows-[0fr] starting:opacity-0',
        className,
      )}
    >
      <div className={cn('min-h-0 min-w-0', (out || entering) && 'overflow-hidden')}>
        <div className={innerClassName}>{children}</div>
      </div>
    </Tag>
  )
}
