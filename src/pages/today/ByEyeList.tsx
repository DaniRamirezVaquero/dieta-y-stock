import { CircleAlert, Package, ToggleRight, Undo2 } from 'lucide-react'
import { useId } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { STOCK_MODE_LABEL } from '@/lib/catalogLabels'
import { finishTexts, type FinishRow } from '@/lib/mealFinish'
import { cn } from '@/lib/utils'

type Props = {
  rows: FinishRow[]
  onToggle: (foodId: string) => void
}

// Lo «a ojo» que se puede dar por acabado en esta comida. Cada fila enseña su modo y, por envases, el contador. Es de la
// casa: una sola fila por alimento aunque coman dos. Las cantidades de cada persona están en su tarjeta.
export function ByEyeList({ rows, onToggle }: Props) {
  const titleId = useId()
  if (rows.length === 0) return null
  return (
    <Card role="group" aria-labelledby={titleId}>
      <CardTitle id={titleId}>A ojo</CardTitle>
      <p className="text-label font-normal text-muted-foreground">Lo que no se pesa. Nada sale del stock hasta que confirmes.</p>
      <ul className="flex flex-col divide-y divide-border">
        {rows.map((row) => {
          const texts = finishTexts(row)
          const Icon = row.mode === 'presence' ? ToggleRight : Package
          return (
            <li key={row.foodId} className="flex min-h-[60px] flex-wrap items-center justify-between gap-x-2 gap-y-1.5 py-2">
              <div className="flex min-w-0 flex-[1_1_9.5rem] flex-col gap-1">
                <span className={cn('text-[14.5px] font-[650] break-words', row.finished && 'text-muted-foreground line-through')}>
                  {row.name}
                </span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label font-normal text-muted-foreground">
                  <Badge>
                    <Icon strokeWidth={1.9} aria-hidden />
                    {STOCK_MODE_LABEL[row.mode]}
                  </Badge>
                  {row.finished ? (
                    <span className="font-[650] tabular-nums text-foreground">
                      {texts.before !== null && (
                        <>
                          <s className="font-normal text-muted-foreground">{texts.before}</s>
                          <span aria-hidden> → </span>
                          <span className="sr-only">, ahora </span>
                        </>
                      )}
                      {texts.state}
                    </span>
                  ) : (
                    texts.hint && (
                      <span className={cn('inline-flex items-center gap-1 tabular-nums', texts.warning ? 'text-warning-foreground' : 'text-foreground')}>
                        {texts.warning && <CircleAlert className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden />}
                        {texts.hint}
                      </span>
                    )
                  )}
                </span>
              </div>
              <Button
                type="button"
                variant={row.finished ? 'ghost' : 'outline'}
                className={cn('ml-auto', row.finished && 'text-primary')}
                aria-label={row.finished ? `Deshacer: ${texts.button} ${row.name}` : `${texts.button}: ${row.name}`}
                onClick={() => onToggle(row.foodId)}
              >
                {row.finished && <Undo2 strokeWidth={1.9} aria-hidden />}
                {row.finished ? 'Deshacer' : texts.button}
              </Button>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
