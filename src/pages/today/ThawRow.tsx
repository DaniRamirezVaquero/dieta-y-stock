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
  const packs = reminder.packs
  const packCuts = [...new Set(packs.map((pack) => pack.cut))]
  const cutLabel = reminder.cuts.length === 1 ? reminder.cuts[0].prep : packCuts.length === 1 ? packCuts[0] : null
  const packGrams = packs.map((pack) => `${formatNumber(Math.round(pack.grams))} g`).join(' + ')
  const singleId = reminder.freezerItems.length === 1 ? reminder.freezerItems[0].id : null

  const fail = () => {
    setBusy(false)
    setError(MOVE_FAILED)
  }

  const move = async () => {
    setBusy(true)
    setError(null)
    // En serie: si uno falla se para; lo ya movido se queda (al recargar, el aviso desaparece porque ya hay algo fuera).
    // Con paquetes numerados de esa comida se pasan justo esos envases, enteros.
    for (const pack of packs) {
      const result = await moveStock(householdId, pack.itemId, 'fridge')
      if (result.error) return fail()
    }
    const moves = packs.length === 0 && amount ? pickFreezerItems(reminder.freezerItems, amount.grams) : []
    for (const part of moves) {
      const result = await moveStockPart(householdId, part.itemId, part.grams, 'fridge')
      if (result.error) return fail()
    }
    if (packs.length === 0 && !amount && singleId) {
      const result = await moveStock(householdId, singleId, 'fridge')
      if (result.error) return fail()
    }
    setBusy(false)
    onMoved(reminder.name)
  }

  const action =
    packs.length > 0 || amount || singleId ? (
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
          {cutLabel && ` (${cutLabel})`}
        </span>
        <span className="text-label text-muted-foreground">{when}</span>
      </div>
      {packs.length === 0 && reminder.cuts.length > 1 && (
        <ul className="flex flex-col text-label text-muted-foreground">
          {reminder.cuts.map((cut) => (
            <li key={`${cut.meal}|${cut.prep}`} className="tabular-nums">
              {cut.prep} · {MEAL_LABEL[cut.meal].toLowerCase()}
              {cut.grams !== null && ` · ${formatNumber(cut.grams)} g`}
            </li>
          ))}
        </ul>
      )}
      {packs.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="flex gap-1" role="img" aria-label={`${packs.length > 1 ? 'Paquetes' : 'Paquete'} ${packs.map((pack) => pack.no).join(' y ')}`}>
            {packs.map((pack) => (
              <span
                key={pack.itemId}
                aria-hidden
                className="grid h-7 min-w-7 place-items-center rounded-check bg-foreground px-1.5 text-label font-[750] text-background tabular-nums"
              >
                {pack.no}
              </span>
            ))}
          </span>
          <span className="text-quantity font-[750] tabular-nums">{packGrams}</span>
        </div>
      )}
      {packs.length === 0 && amount && (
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
