import { ArrowRight, Undo2, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { pulse } from '@/components/usePulseOnChange'
import { cn } from '@/lib/utils'

// Lo que tarda en irse solo un aviso de «hecho».
export const NOTICE_MS = 6000

const SURFACE = 'rounded-card bg-card shadow-flotante dark:ring-1 dark:ring-border'

type FloatingNoticeProps = {
  // null = nada que decir.
  message: string | null
  onDismiss: () => void
  // Con esto, el aviso lleva «Deshacer» y no se cierra mientras ese botón tiene el foco.
  onUndo?: () => void
  // Un sitio al que ir: el aviso no se cierra solo, lleva su botón y una X.
  action?: { label: string; to: string }
  // Para llevarle el foco cuando desaparece el botón que se acaba de tocar.
  ref?: Ref<HTMLDivElement>
  className?: string
  // Lo que se queda a la vista debajo (un fallo, que no se cierra solo).
  children?: ReactNode
}

// Aviso sobre la barra inferior: dice qué ha pasado y se cierra solo. La región viva está siempre montada.
export function FloatingNotice({ message, onDismiss, onUndo, action, ref, className, children }: FloatingNoticeProps) {
  const [held, setHeld] = useState(false)
  // Quien lo pinta pasa una función nueva en cada render: el plazo solo se reinicia con otro mensaje.
  const dismiss = useRef(onDismiss)
  useEffect(() => {
    dismiss.current = onDismiss
  })
  const waiting = action !== undefined || (onUndo !== undefined && held)

  // Al quitarse, el aviso se queda con lo que decía mientras sale (issue 109).
  const [last, setLast] = useState<{ message: string; undo: boolean; action: FloatingNoticeProps['action'] } | null>(null)
  if (message !== null && (last?.message !== message || last.undo !== (onUndo !== undefined) || last.action?.to !== action?.to)) {
    setLast({ message, undo: onUndo !== undefined, action })
  }
  const leaving = message === null && last !== null
  const shown = message ?? last?.message ?? null
  const withUndo = message === null ? (last?.undo ?? false) : onUndo !== undefined
  const link = message === null ? last?.action : action
  const surface = useRef<HTMLDivElement>(null)
  // Un aviso que cambia sin irse («Copiadas…» → «Vuelve a como estaba.») no vuelve a entrar: pulsa.
  const said = useRef(message)
  useLayoutEffect(() => {
    if (message !== null && said.current !== null && said.current !== message) pulse(surface.current)
    said.current = message
  }, [message])
  // Sin animación que esperar (reducida del todo o sin estilos), se quita ya.
  useLayoutEffect(() => {
    if (!leaving || !surface.current) return
    const name = window.getComputedStyle(surface.current).animationName
    if (!name || name === 'none') setLast(null)
  }, [leaving])

  useEffect(() => {
    if (message === null || waiting) return
    const timer = window.setTimeout(() => dismiss.current(), NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [message, waiting])

  return (
    <div ref={ref} tabIndex={-1} className={cn('sticky bottom-24 z-10 flex flex-col gap-2 outline-none', className)}>
      <div
        ref={surface}
        inert={leaving}
        onAnimationEnd={(event) => {
          if (leaving && event.target === event.currentTarget) setLast(null)
        }}
        className={cn(
          shown !== null && [
            'flex min-h-12 justify-between',
            link ? 'flex-col px-2 pb-2' : 'items-center gap-2',
            SURFACE,
            withUndo && 'pr-1.5',
            leaving
              ? 'animate-out fade-out-0 duration-150 fill-mode-forwards motion-safe:slide-out-to-bottom-2'
              : 'animate-in fade-in-0 duration-250 ease-enter motion-safe:slide-in-from-bottom-4',
          ],
        )}
      >
        <div className={link ? 'flex items-start gap-1' : 'contents'}>
          <p role="status" className={cn('min-w-0 flex-1 p-3 text-body break-words empty:hidden', link && 'pl-1')}>
            {shown}
          </p>
          {shown !== null && link && (
            <Button type="button" variant="ghost" size="icon" className="mt-1 shrink-0 text-muted-foreground" aria-label="Cerrar aviso" onClick={onDismiss}>
              <X strokeWidth={1.9} aria-hidden />
            </Button>
          )}
        </div>
        {shown !== null && link && (
          <Button asChild>
            <Link to={link.to}>
              {link.label}
              <ArrowRight strokeWidth={1.9} aria-hidden />
            </Link>
          </Button>
        )}
        {shown !== null && withUndo && (
          <Button
            type="button"
            variant="ghost"
            className="shrink-0 text-primary"
            onFocus={() => setHeld(true)}
            onBlur={() => setHeld(false)}
            onClick={() => {
              setHeld(false)
              onUndo?.()
            }}
          >
            <Undo2 strokeWidth={1.9} aria-hidden />
            Deshacer
          </Button>
        )}
      </div>
      {children}
    </div>
  )
}
