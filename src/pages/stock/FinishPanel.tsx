import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Food } from '@/lib/foods'
import { countingPack } from '@/lib/foodPack'
import { isFeminine, packName, packsGrams, packsText, rowQuantity, takeFrom } from '@/lib/stockRows'
import { afterFinishing } from '@/lib/stockView'
import { CountStepper } from './CountStepper'
import { removeWithUndo, type PanelProps } from './packActions'

// «Se acabó» de lo que va por envases: de uno o de varios a la vez, y se puede deshacer.
export function FinishPanel({ food, ...props }: PanelProps & { food: Food }) {
  const { row, name, busy } = props
  const [count, setCount] = useState(1)
  const [item] = row.items
  const several = row.count !== null && row.count > 1
  // Un lote que no son paquetes exactos: sale uno.
  const grams = several
    ? packsGrams(row, count)
    : row.count === null
      ? item.quantity - afterFinishing(item, food)
      : rowQuantity(row)
  const what = several ? packsText(count, food) : null
  const feminine = isFeminine(packName(food))

  const confirm = () => {
    if (busy) return
    const done = `${name}: ${what ?? (row.count === null && countingPack(food) ? packsText(1, food) : 'envase')} ${
      `acabad${feminine ? 'a' : 'o'}${several && count > 1 ? 's' : ''}`
    }.`
    void removeWithUndo({ food, ...props }, takeFrom(row.items, grams), 'consume', done)
  }

  return (
    <div className="flex flex-col gap-2">
      {several && (
        <CountStepper
          label={feminine ? 'Cuántas se han acabado' : 'Cuántos se han acabado'}
          value={count}
          min={1}
          max={row.count as number}
          suffix={`de ${row.count}`}
          disabled={busy}
          onChange={setCount}
        />
      )}
      <p className="text-label font-normal text-muted-foreground">Cuenta como comido.</p>
      <Button type="button" disabled={busy} onClick={confirm}>
        {several ? `${count > 1 ? 'Se acabaron' : 'Se acabó'} ${what}` : row.count === null ? 'Se acabó uno' : 'Sí, se acabó'}
      </Button>
    </div>
  )
}
