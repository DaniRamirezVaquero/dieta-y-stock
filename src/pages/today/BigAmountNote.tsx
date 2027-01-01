import { WARN_GRAMS } from '@/lib/amountLimits'

// Aviso de una cantidad muy grande para una persona (issue 301): avisa, no impide guardar.
export function BigAmountNote({ grams }: { grams: number | null }) {
  if (grams === null || grams <= WARN_GRAMS) return null
  return (
    <span role="status" className="text-label font-normal text-warning-foreground">
      Es mucha cantidad para una persona: revísala.
    </span>
  )
}
