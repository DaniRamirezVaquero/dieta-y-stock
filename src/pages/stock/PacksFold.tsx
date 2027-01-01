import { ChevronDown, Snowflake, Undo2 } from 'lucide-react'
import { useId, useState } from 'react'
import { Fold } from '@/components/Fold'
import { useTween } from '@/components/useTween'
import { canSpread, draftsToSave, packedGrams, packsSummary, spareGrams } from '@/lib/packDraft'
import { formatNumber } from '@/lib/nutrition'
import { cn } from '@/lib/utils'
import { PackRow } from './PackRow'
import { PacksBar } from './PacksBar'
import type { PackActions, PackView } from './usePackDraft'

type PacksFoldProps = {
  view: PackView
  // Números de lo que se va a guardar, en orden (`freeNumbers` sobre `draftsToSave`).
  numbers: number[]
  actions: PackActions
}

// Fila plegable «Paquetes» de un alimento de la carnicería que va al congelador: un paquete por comida del plan y, lo
// que no va a ninguno, el sobrante (#287). Lo que se ve al guardar es lo que se guarda.
export function PacksFold({ view, numbers, actions }: PacksFoldProps) {
  const { drafts, total, trimmed, note, say } = view
  const bodyId = useId()
  const [open, setOpen] = useState(true)
  // Si corregir el total recorta algo, la fila se despliega sola.
  const trimming = note?.kind === 'trim'
  const [wasTrimming, setWasTrimming] = useState(trimming)
  if (trimming !== wasTrimming) {
    setWasTrimming(trimming)
    if (trimming) setOpen(true)
  }
  // La nota que se cierra conserva su texto.
  const [kept, setKept] = useState(note)
  if (note && note !== kept) setKept(note)

  const spare = spareGrams(drafts, total)
  const hasSpare = draftsToSave(drafts, total).some((pack) => pack.proposal === null)
  // El número de cada fila (null si está a 0) y, al final, el del sobrante.
  let next = 0
  const rowNumbers = drafts.map((draft) => (draft.grams > 0 ? numbers[next++] : null))
  const spareNumber = hasSpare ? numbers[next] : null

  const packed = useTween(packedGrams(drafts)).shown
  const left = useTween(spare).shown
  const cifra = (value: number) => formatNumber(value, 2)

  return (
    <div className="rounded-inner bg-secondary">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((now) => !now)}
        className="flex min-h-14 w-full items-center gap-2.5 rounded-inner px-3 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        <Snowflake className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-body font-[650]">Paquetes</span>
          <span className="text-label font-normal tabular-nums text-muted-foreground">{packsSummary(drafts, total, numbers)}</span>
        </span>
        <ChevronDown
          className={cn('size-5 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')}
          strokeWidth={1.9}
          aria-hidden
        />
      </button>
      <div id={bodyId} hidden={!open} className="px-3 pt-0.5 pb-2">
        <div className="flex flex-col gap-1.5 pb-1.5">
          <PacksBar drafts={drafts} total={total} spare={spare} numbers={[...rowNumbers, spareNumber]} />
          <p className="text-label font-normal tabular-nums text-muted-foreground">
            <b className="font-bold text-foreground">{cifra(packed)} g</b> en paquetes +{' '}
            <b className="font-bold text-foreground">{cifra(left)} g</b> de sobrante ={' '}
            <b className="font-bold text-foreground">{cifra(Math.round((packed + left) * 100) / 100)} g</b>
          </p>
        </div>
        <Fold out={!note} quick>
          <div
            className={cn(
              'my-1 flex min-h-11 items-center gap-1.5 rounded-inner py-1 pr-1 pl-3',
              kept?.kind === 'trim' ? 'bg-warning-soft text-warning-foreground' : 'bg-card',
            )}
          >
            <span className="min-w-0 flex-1 text-label tabular-nums">{kept?.text}</span>
            <button
              type="button"
              onClick={actions.undo}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control px-2 text-label font-[650]"
            >
              <Undo2 className="size-[18px]" strokeWidth={1.9} aria-hidden />
              Deshacer
            </button>
          </div>
        </Fold>
        <ul>
          {drafts.map((draft, index) => (
            <PackRow
              key={draft.key}
              draft={draft}
              number={rowNumbers[index]}
              spare={spare}
              trimmed={trimmed[draft.key]}
              onGrams={(grams) => actions.setPack(draft.key, grams)}
            />
          ))}
        </ul>
        <SpareRow spare={left} number={spareNumber} live={hasSpare} />
        <Fold out={!canSpread(drafts, total)} quick>
          <div className="px-0.5 pt-2.5">
            <button
              type="button"
              onClick={actions.spread}
              className="min-h-11 w-full rounded-control border border-border bg-card px-3 text-label font-[650]"
            >
              Repartirlo en los paquetes
            </button>
          </div>
        </Fold>
      </div>
      <p role="status" className="sr-only">
        {say}
      </p>
    </div>
  )
}

// El sobrante: la última fila, solo cifra. No tiene comida ni aviso de descongelar.
function SpareRow({ spare, number, live }: { spare: number; number: number | null; live: boolean }) {
  const [last, setLast] = useState(number)
  if (number !== null && number !== last) setLast(number)
  // No cambia de texto ni de número hasta llegar a 0.
  const on = live || spare >= 1
  return (
    <div
      className={cn('-mx-1 mt-2.5 flex items-center gap-2.5 rounded-[10px] px-1 py-2.5 transition-colors duration-300', on && 'bg-card')}
    >
      <span
        aria-hidden
        className={cn(
          'grid size-8 shrink-0 place-items-center rounded-check border-[1.5px] text-body font-bold tabular-nums',
          on ? 'border-foreground' : 'border-dashed border-field-border text-muted-foreground',
        )}
      >
        {on ? (number ?? last) : '–'}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-[650]">Sobrante</span>
        <span className="text-label font-normal text-muted-foreground">
          {on ? 'Sin comida ni aviso de descongelar' : 'Todo está en los paquetes'}
        </span>
      </span>
      <span
        data-testid="sobrante"
        className={cn(
          'pr-[13px] text-[21px] leading-tight font-[750] tracking-[-0.02em] whitespace-nowrap tabular-nums transition-colors duration-200',
          !on && 'text-muted-foreground',
        )}
      >
        {formatNumber(spare, 2)}
        <small className="text-label text-muted-foreground"> g</small>
      </span>
    </div>
  )
}
