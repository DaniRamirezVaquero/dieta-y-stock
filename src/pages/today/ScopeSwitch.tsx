import { Segmented } from '@/components/Segmented'
import type { DayScope } from '@/routes/paths'

const OPTIONS = [
  { value: 'mine', label: 'Mi día' },
  { value: 'house', label: 'Casa' },
] as const

// «Mi día · Casa»: lo de quien mira o lo de todos.
export function ScopeSwitch({ scope, onChange }: { scope: DayScope; onChange: (scope: DayScope) => void }) {
  return <Segmented<DayScope> label="Ver" options={OPTIONS} value={scope} onChange={onChange} />
}
