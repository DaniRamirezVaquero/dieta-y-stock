import type { FixedLine } from '@/lib/dayPortions'
import { fixedText } from './fixedText'

// «Por persona: …» con lo de cada ración y «Para varios días: …» con lo de la tanda.
export function FixedSummary({ lines }: { lines: FixedLine[] }) {
  const counted = lines.filter((line) => line.amount !== null)
  const batch = counted.filter((line) => line.basis === 'batch')
  const perServing = counted.filter((line) => line.basis !== 'batch')
  if (counted.length === 0) return null
  return (
    <p className="text-label font-normal text-muted-foreground">
      {perServing.length > 0 && <>Por persona: {perServing.map(fixedText).join(' · ')}</>}
      {perServing.length > 0 && batch.length > 0 && ' · '}
      {batch.length > 0 && <>Para varios días: {batch.map(fixedText).join(' · ')}</>}
    </p>
  )
}
