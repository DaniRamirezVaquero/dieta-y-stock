import { useCountUp } from '@/components/useCountUp'
import { formatDecimal } from '@/lib/decimal'
import { cn } from '@/lib/utils'

export function KcalText({ kcal, estimated }: { kcal: number; estimated: boolean }) {
  return (
    <span className={cn('whitespace-nowrap', estimated && 'font-bold text-foreground')}>
      {`${formatDecimal(kcal, 0)} kcal${estimated ? ' estimadas' : ''}`}
    </span>
  )
}

// Las kcal del panel cuentan hasta el valor nuevo cuando cambian (issue 364).
export function CountedKcal({ kcal, estimated }: { kcal: number; estimated: boolean }) {
  return <KcalText kcal={useCountUp(kcal, { fromZero: false, ms: 300 })} estimated={estimated} />
}
