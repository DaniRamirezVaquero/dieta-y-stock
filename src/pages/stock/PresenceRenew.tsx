import { Check, ShoppingBasket } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { renewedText, staleText, type PresenceAge } from '@/lib/presenceAge'
import { cn } from '@/lib/utils'

// Cuánto lleva sin renovarse (#280), con el aspecto de los envases abiertos: aviso solo al pasarse.
export function PresenceBadge({ age }: { age: PresenceAge }) {
  return (
    <Badge variant={age.stale ? 'warning' : 'default'} className="rounded-control text-left whitespace-normal">
      {age.stale ? staleText(age.days) : `Hay · ${renewedText(age.days).toLowerCase()}`}
    </Badge>
  )
}

type RenewButtonsProps = {
  name: string
  stale: boolean
  busy: boolean
  // Recibe lo que se dirá en el aviso.
  onRenew: (done: string) => void
  className?: string
}

// «Sigue habiendo» solo cuando toca revisarlo; «He comprado más», siempre.
export function RenewButtons({ name, stale, busy, onRenew, className }: RenewButtonsProps) {
  return (
    <div className={cn('flex flex-wrap gap-1', className)}>
      {stale && (
        <Button type="button" variant="ghost" className="min-h-11 shrink-0" disabled={busy} aria-label={`Sigue habiendo: ${name}`} onClick={() => onRenew('sigue habiendo')}>
          <Check strokeWidth={1.9} aria-hidden />
          Sigue habiendo
        </Button>
      )}
      <Button type="button" variant="ghost" className="min-h-11 shrink-0" disabled={busy} aria-label={`He comprado más: ${name}`} onClick={() => onRenew('apuntada la compra')}>
        <ShoppingBasket strokeWidth={1.9} aria-hidden />
        He comprado más
      </Button>
    </div>
  )
}
