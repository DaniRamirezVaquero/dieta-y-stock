import { ChevronLeft, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'

// La cabecera, el cuerpo y el pie de la hoja de la cena ligera: los usan la hoja y su contenido.

export function Header({ title, subtitle, onBack }: { title: string; subtitle: string; onBack?: () => void }) {
  return (
    <div className="flex items-start gap-2">
      {onBack && (
        <Button type="button" size="icon" variant="outline" aria-label="Volver a las opciones" onClick={onBack}>
          <ChevronLeft strokeWidth={1.9} aria-hidden />
        </Button>
      )}
      <div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
        <Dialog.Title className="text-section">{title}</Dialog.Title>
        <Dialog.Description className="text-label font-normal text-muted-foreground">{subtitle}</Dialog.Description>
      </div>
      <Dialog.Close asChild>
        <Button type="button" size="icon" variant="outline" aria-label="Cerrar">
          <X strokeWidth={1.9} aria-hidden />
        </Button>
      </Dialog.Close>
    </div>
  )
}

export const Body = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain">{children}</div>
)

export const Footer = ({ children }: { children: ReactNode }) => <div className="flex flex-col gap-2.5 border-t border-border pt-3">{children}</div>
