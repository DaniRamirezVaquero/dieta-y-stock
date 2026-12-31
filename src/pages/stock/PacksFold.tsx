import { ChevronDown, Snowflake, Undo2 } from 'lucide-react'
import { useId, useState } from 'react'
import { ScrapQuestion } from '@/components/ScrapQuestion'
import {
  addSparePack,
  hasInvalidWeight,
  packsSummary,
  removeDraft,
  resetGrams,
  setGrams,
  spareGrams,
  spareOf,
  spreadSpare,
  visibleDrafts,
  type DraftPack,
} from '@/lib/packDraft'
import { formatNumber } from '@/lib/nutrition'
import { cn } from '@/lib/utils'
import { PackRow } from './PackRow'

type PacksFoldProps = {
  drafts: DraftPack[]
  // Número de cada paquete que se va a guardar y en su orden (`freeNumbers` sobre `draftsToSave`): puede sobrar alguno.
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
  // Lo contestado sobre lo que sobra, con lo de antes para «Deshacer»; en cuanto los pesos cambian, deja de enseñarse.
  const [answer, setAnswer] = useState<{ before: DraftPack[]; after: DraftPack[]; text: string } | null>(null)
  const answered = answer && answer.after === drafts ? answer : null
  const shown = visibleDrafts(drafts, bought)
  const spare = spareOf(drafts, bought)
  // Una pregunta no se queda escondida: la primera vez que sale, la fila se despliega sola.
  const [asked, setAsked] = useState(false)
  if (spare.kind === 'ask' && !asked) {
    setAsked(true)
    setOpen(true)
  }
  const over = spareGrams(drafts, bought) < 0
  const grams = spare.kind === 'none' ? 0 : Math.round(spare.grams)
  const one = grams === 1
  const amount = `${formatNumber(grams)} g`

  const reply = (after: DraftPack[], text: string) => {
    setAnswer({ before: drafts, after, text })
    onChange(after)
  }
  // Lo que se edita de un paquete guardado parte de lo guardado, para que «Restos» siga calculándose; el derivado, de
  // lo que se ve, y así queda guardado.
  const baseOf = (key: string) => (drafts.some((draft) => draft.key === key) ? drafts : shown)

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
          <span className="text-label font-normal tabular-nums text-muted-foreground">{packsSummary(shown, numbers.slice(0, shown.length))}</span>
        </span>
        <ChevronDown
          className={cn('size-5 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')}
          strokeWidth={1.9}
          aria-hidden
        />
      </button>
      <div id={bodyId} hidden={!open} className="rounded-b-inner bg-secondary pr-2.5 pl-3">
        <ul>
          {shown.map((draft, index) => (
            <PackRow
              key={draft.key}
              draft={draft}
              number={numbers[index]}
              onGrams={(next) => onChange(setGrams(baseOf(draft.key), draft.key, next))}
              onReset={() => onChange(resetGrams(drafts, draft.key))}
              // El derivado volvería a salir: no se ofrece quitarlo.
              onRemove={drafts.includes(draft) ? () => onChange(removeDraft(drafts, draft.key)) : undefined}
            />
          ))}
        </ul>
        {spare.kind === 'ask' && (
          <ScrapQuestion
            bare
            fact={`${one ? 'Sobra' : 'Sobran'} ${amount}.`}
            question={one ? '¿Qué haces con él?' : '¿Qué haces con ellos?'}
            first={{ label: one ? 'Repartirlo' : 'Repartirlos', onClick: () => reply(spreadSpare(drafts, bought), `${amount} ${one ? 'repartido' : 'repartidos'}.`) }}
            second={{ label: 'Paquete de restos', onClick: () => reply(addSparePack(drafts, bought), `${amount} en su paquete.`) }}
          />
        )}
        {spare.kind === 'pack' && (
          <p className="py-2 text-label font-normal tabular-nums text-muted-foreground">
            {one ? 'Sobraba' : 'Sobraban'} {amount}: demasiado para repartirlos.
          </p>
        )}
        {answered && (
          <div className="flex items-center gap-1 py-1">
            <p role="status" className="min-w-0 flex-1 text-body tabular-nums">
              {answered.text}
            </p>
            <button
              type="button"
              onClick={() => {
                setAnswer(null)
                onChange(answered.before)
              }}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control px-2.5 text-label font-[650] text-primary"
            >
              <Undo2 className="size-5" strokeWidth={1.9} aria-hidden />
              Deshacer
            </button>
          </div>
        )}
        {over && (
          <p role="alert" className="py-2 text-label tabular-nums text-destructive">
            Pesan {formatNumber(Math.ceil(-spareGrams(drafts, bought)))} g más de lo comprado
          </p>
        )}
        {!over && !answered && spare.kind === 'none' && !hasInvalidWeight(drafts) && (
          <p className="py-2 text-label font-normal tabular-nums text-muted-foreground">Todo repartido</p>
        )}
      </div>
    </div>
  )
}
