import { Info } from 'lucide-react'
import { MEAL_LABEL, type MealType } from '@/lib/dietLabels'

// Una vez por dieta: las opciones propias de la casa han venido solas.
export function OwnArrivedNote({ count }: { count: number }) {
  return (
    <p className="flex items-start gap-2.5 rounded-card bg-secondary px-3 py-[11px] text-[13.5px]">
      <Info className="mt-0.5 size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
      <span className="tabular-nums">
        <strong>
          {count === 1 ? 'Ha venido vuestra opción propia.' : `Han venido vuestras ${count} opciones propias.`}
        </strong>{' '}
        Llevan «Propia» y vienen marcadas: desmarca las que no queráis.
      </span>
    </p>
  )
}

// Las propias de una comida que esta dieta no tiene esperan a una que la traiga.
export function OwnWaitingNote({ meal, count }: { meal: MealType; count: number }) {
  const label = MEAL_LABEL[meal].toLowerCase()
  return (
    <p className="flex items-start gap-2.5 px-1 text-label font-normal text-muted-foreground">
      <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.9} aria-hidden />
      <span className="tabular-nums">
        {count === 1
          ? `Esta dieta no tiene ${label}: vuestra opción propia de ${label} espera a la siguiente que la traiga.`
          : `Esta dieta no tiene ${label}: vuestras ${count} opciones propias de ${label} esperan a la siguiente que la traiga.`}
      </span>
    </p>
  )
}
