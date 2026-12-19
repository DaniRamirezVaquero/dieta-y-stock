import { useState } from 'react'
import { Link } from 'react-router'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { formatNumber } from '@/lib/nutrition'
import { Button } from '@/components/ui/button'
import { moveStock, moveStockPart } from '@/lib/stock'
import { pickFreezerItems, thawAmount, thawAmountDetail, thawAmountMain } from '@/lib/thawAmount'
import type { ThawReminder } from '@/lib/thawReminders'
import { stockLocationPath } from '@/routes/paths'

const MOVE_FAILED = 'No se ha podido pasar a la nevera. Prueba otra vez.'

type RowProps = { reminder: ThawReminder; when: string; householdId: string; onMoved: (name: string) => void }

// Una tarea de la lista «Descongelar»: qué sacar (en grande), el total y lo que queda (en secundario) y una sola
// acción. Se saca siempre lo justo; para otra cantidad está «Mover una parte» en la ficha del envase.
export function ThawRow({ reminder, when, householdId, onMoved }: RowProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const total = reminder.freezerItems.reduce((sum, item) => sum + item.quantity, 0)
  const amount = reminder.missingGrams === null ? null : thawAmount(reminder.missingGrams, reminder.pack, total, reminder.thawYield ?? null)
  const detail = amount ? thawAmountDetail(amount) : null
  // Sin cantidad conocida: con un solo envase se mueve de un toque; con varios, que la persona elija cuál.
  const singleId = reminder.freezerItems.length === 1 ? reminder.freezerItems[0].id : null

  const fail = () => {
    setBusy(false)
    setError(MOVE_FAILED)
  }

  const move = async () => {
    setBusy(true)
    setError(null)
    // En serie: si uno falla se para; lo ya movido se queda (al recargar, el aviso desaparece porque ya hay algo fuera).
    const moves = amount ? pickFreezerItems(reminder.freezerItems, amount.grams) : []
    for (const part of moves) {
      const result = await moveStockPart(householdId, part.itemId, part.grams, 'fridge')
      if (result.error) return fail()
    }
    if (!amount && singleId) {
      const result = await moveStock(householdId, singleId, 'fridge')
      if (result.error) return fail()
    }
    setBusy(false)
    onMoved(reminder.name)
  }

  const action =
    amount || singleId ? (
      <Button type="button" variant="outline" className="min-h-11 w-full" disabled={busy} aria-label={`Pasar a la nevera: ${reminder.name}`} onClick={move}>
        {busy ? 'Pasando…' : 'Pasar a la nevera'}
      </Button>
    ) : (
      <Link
        to={stockLocationPath('freezer')}
        className="inline-flex min-h-11 items-center self-start underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        Elegir en el congelador
      </Link>
    )

  return (
    <li className="flex flex-col gap-1.5 py-3">
      <div className="flex flex-col">
        <span className="text-body font-[650]">
          {reminder.name}
          {reminder.cuts.length === 1 && ` (${reminder.cuts[0].prep})`}
        </span>
        <span className="text-label text-muted-foreground">{when}</span>
      </div>
      {reminder.cuts.length > 1 && (
        <ul className="flex flex-col text-label text-muted-foreground">
          {reminder.cuts.map((cut) => (
            <li key={`${cut.meal}|${cut.prep}`} className="tabular-nums">
              {cut.prep} · {MEAL_LABEL[cut.meal].toLowerCase()}
              {cut.grams !== null && ` · ${formatNumber(cut.grams)} g`}
            </li>
          ))}
        </ul>
      )}
      {amount && (
        <div className="flex flex-col">
          <span className="text-quantity font-[650] tabular-nums">{thawAmountMain(amount)}</span>
          {detail && <span className="text-label text-muted-foreground tabular-nums">{detail}</span>}
        </div>
      )}
      {action}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </li>
  )
}
