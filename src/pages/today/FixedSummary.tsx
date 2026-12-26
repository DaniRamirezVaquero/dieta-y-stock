import type { SharedFixedLine } from './fixedByPerson'
import { fixedText } from './fixedText'

export const sharedFixedText = (line: SharedFixedLine): string => `${fixedText(line)}${line.only ? ` (solo ${line.only})` : ''}`

// «Por persona: …» con lo de cada ración y «Para varios días: …» con lo de la tanda.
export function FixedSummary({ lines }: { lines: SharedFixedLine[] }) {
  const counted = lines.filter((line) => line.amount !== null)
  const batch = counted.filter((line) => line.basis === 'batch')
  const perServing = counted.filter((line) => line.basis !== 'batch')
  if (counted.length === 0) return null
  return (
    <p className="text-label font-normal text-muted-foreground">
      {perServing.length > 0 && <>Por persona: {perServing.map(sharedFixedText).join(' · ')}</>}
      {perServing.length > 0 && batch.length > 0 && ' · '}
      {batch.length > 0 && <>Para varios días: {batch.map(sharedFixedText).join(' · ')}</>}
    </p>
  )
}
