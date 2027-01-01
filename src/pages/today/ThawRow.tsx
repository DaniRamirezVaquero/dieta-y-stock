import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { formatNumber } from '@/lib/nutrition'
import { DrawnCheck } from '@/components/DrawnCheck'
import { Fold } from '@/components/Fold'
import { ScrapQuestion } from '@/components/ScrapQuestion'
import { SwapContent } from '@/components/SwapContent'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { thawAmountDetail, thawAmountFor, thawAmountMain } from '@/lib/thawAmount'
import { canMoveDirectly, moveThawReminder, thawScrap } from '@/lib/thawMove'
import { thawKey } from '@/lib/thawReminders'
import type { ThawReminder } from '@/lib/thawReminders'
import { dishPath, stockFoodPath, stockLocationPath } from '@/routes/paths'

const MOVE_FAILED = 'No se ha podido pasar a la nevera. Prueba otra vez.'

export type ThawMovedRow = { key: string; name: string; ids: string[]; partial: boolean }

type RowProps = {
  reminder: ThawReminder
  when: string
  householdId: string
  onMoved: (moved: ThawMovedRow) => void
  // Ya se ha ido de la lista: se pliega. `enter`: ha vuelto al deshacer. `undone` cambia con cada «Deshacer».
  leaving: boolean
  enter: boolean
  undone: number
  onGone: () => void
}

// Si al recargar queda lo mismo en el congelador, el envío sigue siendo el que se hizo.
const freezerSignature = (reminder: ThawReminder) => reminder.freezerItems.map((item) => `${item.id}:${item.quantity}`).join()

// Una tarea de la lista «Descongelar»: qué sacar (en grande), el total y lo que queda (en secundario) y una sola
// acción. Se saca siempre lo justo; para otra cantidad está «Mover» en la ficha del envase.
export function ThawRow({ reminder, when, householdId, onMoved, leaving, enter, undone, onGone }: RowProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const amount = thawAmountFor(reminder)
  // Guardado: el botón dice «En la nevera» hasta que la fila se pliega o la recarga trae otra cosa.
  const [sent, setSent] = useState<string | null>(null)
  const [seen, setSeen] = useState(undone)
  if (seen !== undone) {
    setSeen(undone)
    setSent(null)
  }
  const done = sent !== null && (leaving || sent === freezerSignature(reminder))
  // Issue 420: al tocar «Pasar a la nevera», si quedaría un resto se pregunta aquí mismo antes de mover.
  const [asking, setAsking] = useState(false)
  const scrap = asking ? thawScrap(reminder) : null
  // Mientras pregunta no se repite cuánto queda.
  const detail = amount ? thawAmountDetail(scrap ? { ...amount, available: amount.grams } : amount) : null
  // Sin cantidad conocida: con un solo envase se mueve de un toque; con varios, que la persona elija cuál.
  const packs = reminder.packs
  const packCuts = [...new Set(packs.map((pack) => pack.cut))]
  const cutLabel = reminder.cuts.length === 1 ? reminder.cuts[0].prep : packCuts.length === 1 ? packCuts[0] : null
  const packGrams = packs.map((pack) => `${formatNumber(Math.round(pack.grams))} g`).join(' + ')

  const move = async (answer?: { takeAll?: string; keep?: string }) => {
    setBusy(true)
    setError(null)
    const { ok, ids } = await moveThawReminder(householdId, reminder, answer)
    setBusy(false)
    if (!ok) setError(MOVE_FAILED)
    else {
      setAsking(false)
      setSent(freezerSignature(reminder))
    }
    // Lo que sí se movió se puede deshacer aunque otro envase fallara.
    if (ok || ids.length > 0) onMoved({ key: thawKey(reminder), name: reminder.name, ids, partial: !ok })
  }

  const start = () => (thawScrap(reminder) ? setAsking(true) : void move())
  const gramsText = (grams: number) => `${formatNumber(Math.round(grams))} g`

  const button = (
    <Button
      type="button"
      variant="outline"
      className={cn(
        'min-h-11 w-full [transition:background-color_200ms_ease-out,color_200ms_ease-out,border-color_200ms_ease-out]',
        done && 'border-transparent bg-secondary text-primary',
      )}
      disabled={busy}
      aria-disabled={done || undefined}
      aria-label={done ? `En la nevera: ${reminder.name}` : `Pasar a la nevera: ${reminder.name}`}
      onClick={done ? undefined : start}
    >
      <span className="grid place-items-center">
        <span className={cn('col-start-1 row-start-1 transition-opacity duration-200', done && 'opacity-0')} aria-hidden={done || undefined}>
          {busy ? 'Pasando…' : 'Pasar a la nevera'}
        </span>
        {done && (
          <span className="col-start-1 row-start-1 inline-flex items-center gap-2 transition-opacity duration-200 starting:opacity-0">
            <DrawnCheck className="[&_path]:[animation-duration:220ms]" />
            En la nevera
          </span>
        )}
      </span>
    </Button>
  )
  const asked = scrap && !done
  const action = asked ? (
    <ScrapQuestion
      fact={`Quedarían ${gramsText(scrap.rest)} en el congelador.`}
      question="¿Los sacas también?"
      first={{ label: `Sacar los ${gramsText(scrap.out)}`, onClick: () => void move({ takeAll: scrap.itemId }) }}
      second={{ label: `Dejar ${gramsText(scrap.rest)}`, onClick: () => void move({ keep: scrap.itemId }) }}
      subject={reminder.name}
      disabled={busy}
    />
  ) : canMoveDirectly(reminder) || done ? (
    button
  ) : (
    <Link
      to={stockLocationPath('freezer')}
      className="inline-flex min-h-11 items-center self-start underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
    >
      Elegir en el congelador
    </Link>
  )

  return (
    <Fold
      as="li"
      data-thaw-row
      out={leaving}
      enter={enter}
      onGone={onGone}
      className="group/thaw"
      innerClassName="flex flex-col gap-1.5 border-t border-border py-3 group-first/thaw:border-t-0"
    >
      <div className="flex flex-col">
        <Link
          to={reminder.kind === 'food' ? stockFoodPath(reminder.id) : dishPath(reminder.id)}
          className="inline-flex min-h-11 items-center justify-between gap-2 text-body font-[650] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          <span className="min-w-0 break-words">
            {reminder.name}
            {cutLabel && ` (${cutLabel})`}
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
        </Link>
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
      <SwapContent swapKey={asked ? 'ask' : 'button'}>{action}</SwapContent>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </Fold>
  )
}
