import { PackageX } from 'lucide-react'
import { ProductThumb } from '@/components/ProductThumb'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FOOD_THUMB_SIZE } from './FoodStockRow'

type PresenceRowProps = { name: string; thumbnailUrl?: string | null; finishing: boolean; onFinish: () => void }

// Recipiente de un alimento «hay / no hay»: no tiene envases ni cantidad.
export function PresenceRow({ name, thumbnailUrl = null, finishing, onFinish }: PresenceRowProps) {
  return (
    <li className="flex min-h-12 items-center gap-3 rounded-card bg-card py-2 pr-1 pl-2 shadow-recipiente dark:ring-1 dark:ring-border">
      <ProductThumb url={thumbnailUrl} size={FOOD_THUMB_SIZE} fallback="icon" />
      <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <span className="text-body font-[650]">{name}</span>
        <Badge>Hay</Badge>
      </span>
      <Button
        type="button"
        variant="ghost"
        className="min-h-11 shrink-0"
        disabled={finishing}
        aria-label={`Se acabó: ${name}`}
        onClick={onFinish}
      >
        <PackageX strokeWidth={1.9} aria-hidden />
        Se acabó
      </Button>
    </li>
  )
}
