import { Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { Button } from '@/components/ui/button'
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
  // Para llevarle el foco cuando desaparece el botón que se acaba de tocar.
  ref?: Ref<HTMLDivElement>
  className?: string
  // Lo que se queda a la vista debajo (un fallo, que no se cierra solo).
  children?: ReactNode
}

// Aviso sobre la barra inferior: dice qué ha pasado y se cierra solo. La región viva está siempre montada.
export function FloatingNotice({ message, onDismiss, onUndo, ref, className, children }: FloatingNoticeProps) {
  const [held, setHeld] = useState(false)
  // Quien lo pinta pasa una función nueva en cada render: el plazo solo se reinicia con otro mensaje.
  const dismiss = useRef(onDismiss)
  useEffect(() => {
    dismiss.current = onDismiss
  })
  const waiting = onUndo !== undefined && held

  useEffect(() => {
    if (message === null || waiting) return
    const timer = window.setTimeout(() => dismiss.current(), NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [message, waiting])

  return (
    <div ref={ref} tabIndex={-1} className={cn('sticky bottom-24 z-10 flex flex-col gap-2 outline-none', className)}>
      <div className={cn(message !== null && ['flex min-h-12 items-center justify-between gap-2', SURFACE, onUndo && 'pr-1.5'])}>
        <p role="status" className="min-w-0 flex-1 p-3 text-body empty:hidden">
          {message}
        </p>
        {message !== null && onUndo && (
          <Button
            type="button"
            variant="ghost"
            className="shrink-0 text-primary"
            onFocus={() => setHeld(true)}
            onBlur={() => setHeld(false)}
            onClick={() => {
              setHeld(false)
              onUndo()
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
