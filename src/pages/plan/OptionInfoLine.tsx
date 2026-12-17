import { lowText, macrosText, stockText, type OptionInfo } from '@/lib/planOptionInfo'
import { cn } from '@/lib/utils'

type OptionInfoLineProps = { info?: OptionInfo; userId?: string }

// Subtítulo de una opción: proteína y kcal de la ración de esa persona y si hay en casa lo que pide. Una opción muy por
// debajo de lo que le toca a la comida lo dice, pero no se bloquea.
export function OptionInfoLine({ info, userId }: OptionInfoLineProps) {
  if (!info) return null
  const macros = userId ? (info.macros.get(userId) ?? null) : null
  const warning = macros ? lowText(macros) : null
  const stock = info.stock
  if (!macros && !stock) return null
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 text-label font-normal text-muted-foreground">
      {macros && <span className="tabular-nums">{macrosText(macros)}</span>}
      {warning && <span className="font-[650] text-warning-foreground dark:text-warning">· {warning}</span>}
      {stock && (
        <span className={cn(stock.state === 'missing' && stock.main && 'font-[650] text-warning-foreground dark:text-warning')}>
          {macros || warning ? '· ' : ''}
          {stockText(stock)}
        </span>
      )}
    </span>
  )
}
