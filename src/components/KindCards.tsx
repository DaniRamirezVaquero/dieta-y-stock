import { Check, SprayCan, Utensils } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ItemKind = 'food' | 'home'

const KINDS = [
  { value: 'food', title: 'Un alimento', text: 'Con kcal y macros. Sale en comidas.', Icon: Utensils },
  { value: 'home', title: 'Otra cosa de casa', text: 'Limpieza, higiene… En Stock, «hay / no hay».', Icon: SprayCan },
] as const

type KindCardsProps = {
  // null = ninguna elegida: no se puede seguir sin elegir.
  value: ItemKind | null
  onChange: (kind: ItemKind) => void
  // Con una ya elegida (para poder cambiarla): una sola línea por tarjeta, sin explicación.
  compact?: boolean
}

// Las dos tarjetas de «¿Qué es?», del mismo tamaño y sin ninguna elegida de inicio.
export function KindCards({ value, onChange, compact = false }: KindCardsProps) {
  return (
    <div role="group" aria-label="Qué es" className="grid grid-cols-2 gap-2">
      {KINDS.map(({ value: kind, title, text, Icon }) => {
        const selected = value === kind
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(kind)}
            className={cn(
              'relative flex min-w-0 rounded-card border border-border bg-background text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring',
              compact ? 'min-h-11 items-center gap-2 p-2' : 'min-h-28 flex-col gap-1.5 p-3',
              selected && 'border-primary ring-1 ring-primary',
            )}
          >
            <span className={cn('flex shrink-0 items-center justify-center bg-secondary text-primary', compact ? 'size-7 rounded-check' : 'size-9 rounded-inner')}>
              <Icon className="size-[1.125rem]" strokeWidth={1.9} aria-hidden />
            </span>
            <span className="min-w-0 text-body font-bold leading-tight">{title}</span>
            {!compact && <span className="text-label font-normal text-muted-foreground">{text}</span>}
            {selected && (
              <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground', compact ? 'ml-auto' : 'absolute top-2.5 right-2.5')}>
                <Check className="size-3.5" strokeWidth={3} aria-hidden />
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
