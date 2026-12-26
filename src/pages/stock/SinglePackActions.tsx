import { PackageOpen } from 'lucide-react'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LOCATION_LABEL, options, type StorageLocation } from '@/lib/catalogLabels'
import type { StockItem } from '@/lib/stock'

const LOCATION_OPTIONS = options(LOCATION_LABEL)

type Props = {
  item: StockItem
  busy: boolean
  onMove: (to: StorageLocation) => void
  onOpen: () => void
  // Lo suelto (al peso o por piezas) no tiene envase que abrir.
  canOpen: boolean
}

// Con un solo envase no hay duda de a cuál va: trasladarlo y abrirlo se hacen sin entrar en él (#126).
export function SinglePackActions({ item, canOpen, busy, onMove, onOpen }: Props) {
  return (
    <Card>
      <Segmented
        label="Mover a"
        showLabel
        options={LOCATION_OPTIONS}
        value={item.location}
        onChange={(to) => !busy && to !== item.location && onMove(to)}
      />
      {item.openedOn === null && canOpen && (
        <Button type="button" variant="outline" disabled={busy} onClick={onOpen}>
          <PackageOpen strokeWidth={1.9} aria-hidden />
          Marcar abierto
        </Button>
      )}
    </Card>
  )
}
