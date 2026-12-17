import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'

export type ByEyeRow = {
  foodId: string
  name: string
  finished: boolean
}

type Props = {
  rows: ByEyeRow[]
  onToggle: (foodId: string) => void
}

// Lo «a ojo» que se puede dar por acabado en esta comida (hay / no hay y por envase). Es de la casa: una sola fila por
// alimento aunque coman dos. Las cantidades de cada persona están en su tarjeta, junto a lo demás que comió.
export function ByEyeList({ rows, onToggle }: Props) {
  const titleId = useId()
  if (rows.length === 0) return null
  return (
    <Card role="group" aria-labelledby={titleId}>
      <CardTitle id={titleId}>A ojo</CardTitle>
      <p className="text-label font-normal text-muted-foreground">No resta del stock. Dilo solo si se ha acabado.</p>
      <ul className="flex flex-col divide-y divide-border">
        {rows.map((row) => (
          <li key={row.foodId} className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1.5">
            <span className="min-w-0 flex-[1_1_5rem] text-[14.5px] font-[650] break-words">
              {row.finished ? <span className="text-muted-foreground line-through">{row.name}</span> : row.name}
              {row.finished && <span className="text-label font-normal text-muted-foreground"> · se acabó</span>}
            </span>
            <Button
              type="button"
              variant="outline"
              aria-label={`${row.finished ? 'Deshacer' : 'Se acabó'} ${row.name}`}
              onClick={() => onToggle(row.foodId)}
            >
              {row.finished ? 'Deshacer' : 'Se acabó'}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  )
}
