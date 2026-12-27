import { useEffect, useRef, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { cn } from '@/lib/utils'

// Lo que una fila de «Lo que comí» o de «Sale del stock» ofrece sobre sí misma: quitarla, cambiarla por otro
// alimento y deshacer ambas cosas. `swappedBy` = el alimento que la sustituye, si se cambió en vez de quitarse.
export type RowEdit = {
  removed: boolean
  swappedBy: string | null
  onRemove: () => void
  onRestore: () => void
  // Los platos preparados no se cambian por otro alimento: solo se quitan.
  onSwap?: () => void
  // «No lo como nunca…» (issue 244): abre la hoja con este alimento.
  never?: { label: string; onSelect: () => void }
}

type ButtonsProps = { name: string; edit: RowEdit }

// «⋯» (44 × 44) en su propia columna, justo a la izquierda de la cantidad: «Cambiar por…» y «Quitar» en un menú.
export function RowButtons({ name, edit }: ButtonsProps) {
  const items: RowMenuItem[] = [
    ...(edit.onSwap ? [{ label: 'Cambiar por…', onSelect: edit.onSwap }] : []),
    { label: 'Quitar', onSelect: edit.onRemove, destructive: true },
    ...(edit.never ? [edit.never] : []),
  ]
  return <RowMenu name={name} label={`Opciones de ${name}`} items={items} />
}

// Lo que sustituye a la cantidad cuando la fila está quitada o cambiada. El foco llega a «Deshacer» al montarse.
export function RemovedNote({ name, edit }: ButtonsProps) {
  return (
    <div className={cn('flex items-center gap-1', edit.swappedBy && 'basis-full justify-between')}>
      <span className="text-label font-normal text-muted-foreground">
        {edit.swappedBy ? `Cambiado por ${edit.swappedBy}` : 'Quitado'}
      </span>
      <Button
        type="button"
        variant="ghost"
        className="px-2 text-primary hover:text-primary"
        aria-label={`Deshacer ${name}`}
        autoFocus
        onClick={edit.onRestore}
      >
        Deshacer
      </Button>
    </div>
  )
}

// Al deshacer, el foco vuelve al campo de la fila.
export function useRestoreFocus(removed: boolean, field: RefObject<HTMLInputElement | null>) {
  const wasRemoved = useRef(removed)
  useEffect(() => {
    if (wasRemoved.current && !removed) field.current?.focus()
    wasRemoved.current = removed
  }, [removed, field])
}
