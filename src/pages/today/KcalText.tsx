import { formatDecimal } from '@/lib/decimal'
import { cn } from '@/lib/utils'

export function KcalText({ kcal, estimated }: { kcal: number; estimated: boolean }) {
  return (
    <span className={cn('whitespace-nowrap', estimated && 'font-bold text-foreground')}>
      {`${formatDecimal(kcal, 0)} kcal${estimated ? ' estimadas' : ''}`}
    </span>
  )
}
