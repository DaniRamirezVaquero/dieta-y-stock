import { ChevronDown, Plus, Snowflake } from 'lucide-react'
import { useId, useState } from 'react'
import {
  SPARE_MIN_G,
  addFreeDraft,
  packsSummary,
  removeDraft,
  resetGrams,
  setGrams,
  setLabel,
  spareGrams,
  type DraftPack,
} from '@/lib/packDraft'
import { formatNumber } from '@/lib/nutrition'
import { cn } from '@/lib/utils'
import { PackRow } from './PackRow'

type PacksFoldProps = {
  drafts: DraftPack[]
  // Número de cada paquete, uno por borrador y en su orden (`freeNumbers`).
  numbers: number[]
  // Gramos comprados que se reparten.
  bought: number
  onChange: (next: DraftPack[]) => void
  // Cada vez que cambia, la fila se despliega (para enseñar los pesos que faltan o sobran al intentar guardar).
  reveal?: number
}

// Fila plegable «Paquetes» de un alimento de la carnicería que va al congelador: un paquete por comida del plan, con
// su peso propuesto. No hay botón de confirmar: lo que se ve al guardar es lo que se guarda.
export function PacksFold({ drafts, numbers, bought, onChange, reveal = 0 }: PacksFoldProps) {
  const bodyId = useId()
  const [open, setOpen] = useState(false)
  const [seenReveal, setSeenReveal] = useState(reveal)
  if (reveal !== seenReveal) {
    setSeenReveal(reveal)
    setOpen(true)
  }
  const spare = spareGrams(drafts, bought)
  const over = spare < 0

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((now) => !now)}
        className={cn(
          'flex min-h-[52px] w-full items-center gap-2.5 bg-secondary py-1.5 pr-2.5 pl-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
          open ? 'rounded-t-inner' : 'rounded-inner',
        )}
      >
        <Snowflake className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-body font-[650]">Paquetes</span>
          <span className="text-label font-normal tabular-nums text-muted-foreground">{packsSummary(drafts, numbers)}</span>
        </span>
        <ChevronDown
          className={cn('size-5 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')}
          strokeWidth={1.9}
          aria-hidden
        />
      </button>
      <div id={bodyId} hidden={!open} className="rounded-b-inner bg-secondary pr-2.5 pl-3">
        <ul>
          {drafts.map((draft, index) => (
            <PackRow
              key={draft.key}
              draft={draft}
              number={numbers[index]}
              onGrams={(grams) => onChange(setGrams(drafts, draft.key, grams))}
              onReset={() => onChange(resetGrams(drafts, draft.key))}
              onLabel={(label) => onChange(setLabel(drafts, draft.key, label))}
              onRemove={() => onChange(removeDraft(drafts, draft.key))}
            />
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-x-2 py-0.5">
          {over ? (
            <p role="alert" className="text-label tabular-nums text-destructive">
              Pesan {formatNumber(Math.ceil(-spare))} g más de lo comprado
            </p>
          ) : (
            <p className="text-label font-normal tabular-nums text-muted-foreground">
              {spare >= SPARE_MIN_G ? `Sobran ${formatNumber(Math.round(spare))} g` : 'Todo repartido'}
            </p>
          )}
          {spare >= SPARE_MIN_G && (
            <button
              type="button"
              onClick={() => onChange(addFreeDraft(drafts, bought))}
              className="inline-flex min-h-11 items-center gap-1.5 text-label text-muted-foreground"
            >
              <Plus className="size-4" strokeWidth={1.9} aria-hidden />
              Añadir paquete
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
