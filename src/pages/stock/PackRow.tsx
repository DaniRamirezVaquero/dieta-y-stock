import { useState } from 'react'
import { Fold } from '@/components/Fold'
import { mealText, type DraftPack } from '@/lib/packDraft'
import { formatNumber } from '@/lib/nutrition'
import { cn } from '@/lib/utils'
import { GramsField } from './GramsField'

type PackRowProps = {
  draft: DraftPack
  // Número que llevará el paquete en el congelador; null si está a 0 y no se guarda.
  number: number | null
  spare: number
  // Lo que tenía antes de recortarlo al bajar el total.
  trimmed: number | undefined
  onGrams: (grams: number) => boolean
}

function noteOf({ grams, proposal }: DraftPack, trimmed: number | undefined): { text: string; warn: boolean } | null {
  if (grams <= 0) return { text: 'No se guarda paquete', warn: false }
  if (trimmed !== undefined) return { text: `Recortado, era ${formatNumber(trimmed)} g`, warn: true }
  if (grams < proposal.wanted) return { text: `El plan pide ${formatNumber(proposal.wanted)} g`, warn: false }
  return null
}

// Un paquete: número, plato y comida con su fecha y corte (issue 286), y su peso. Los textos se truncan con elipsis
// en una línea: nunca empujan el campo de peso ni parten la fecha.
export function PackRow({ draft, number, spare, trimmed, onGrams }: PackRowProps) {
  const { proposal, grams } = draft
  const zero = grams <= 0
  const name = proposal.dishName ?? mealText(proposal)
  const detail = proposal.dishName
    ? [mealText(proposal), proposal.cut].filter(Boolean).join(' · ')
    : (proposal.cut ?? '')
  const note = noteOf(draft, trimmed)
  const [kept, setKept] = useState(note)
  if (note && (kept?.text !== note.text || kept.warn !== note.warn)) setKept(note)
  const [lastNumber, setLastNumber] = useState(number)
  if (number !== null && number !== lastNumber) setLastNumber(number)

  return (
    <li className="border-b border-border py-2.5">
      <GramsField
        value={grams}
        label={number === null ? `Peso del paquete: ${name}, gramos` : `Peso del paquete ${number}, gramos`}
        what={name}
        hint={spare > 0 ? `Hasta ${formatNumber(grams + spare, 2)} g con el sobrante` : 'Sin sobrante para subirlo'}
        canRaise={spare > 0}
        back={grams !== proposal.grams && grams + spare >= proposal.grams ? proposal.grams : null}
        onCommit={onGrams}
      >
        <span
          aria-hidden
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-check border-[1.5px] text-body font-bold tabular-nums transition-colors duration-200',
            zero ? 'border-dashed border-field-border text-muted-foreground' : 'border-foreground',
          )}
        >
          {number ?? (zero ? '–' : lastNumber)}
        </span>
        <div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
          <span
            className={cn(
              'min-w-0 truncate text-body font-[650] line-through decoration-[1.5px] transition-[text-decoration-color,color] duration-[280ms] motion-reduce:transition-none',
              zero ? 'text-muted-foreground decoration-current' : 'decoration-transparent',
            )}
          >
            {name}
          </span>
          {detail && <span className="min-w-0 truncate text-label font-normal text-muted-foreground">{detail}</span>}
          <Fold out={!note} quick>
            <span
              className={cn(
                'block text-label tabular-nums',
                kept?.warn ? 'font-[650] text-warning-foreground' : 'font-normal text-muted-foreground',
              )}
            >
              {kept?.text}
            </span>
          </Fold>
        </div>
      </GramsField>
    </li>
  )
}
