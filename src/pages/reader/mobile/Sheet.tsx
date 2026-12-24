import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { FOCUS } from './styles'

// Hoja inferior sobre <dialog> nativo: foco atrapado, Escape y cierre al tocar fuera.
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const opener = document.activeElement as HTMLElement | null
    dialog.showModal()
    return () => {
      dialog.close()
      opener?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // Si el navegador la cierra por su cuenta. El aviso llega tarde: si ya está abierta otra vez, no cuenta.
      onClose={() => {
        if (!ref.current?.open) onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="fixed inset-x-0 top-auto bottom-0 mx-auto mb-0 max-h-[92dvh] w-full max-w-[560px] overflow-y-auto overscroll-contain rounded-t-sheet bg-card p-0 text-card-foreground shadow-flotante backdrop:bg-scrim"
    >
      <div className="px-4 pt-2 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="flex min-h-11 items-center justify-between gap-2">
          <h2 id={titleId} className="text-lg leading-tight font-bold tracking-[-0.01em]">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className={cn('-mr-2.5 flex size-11 flex-none items-center justify-center rounded-full', FOCUS)}>
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
