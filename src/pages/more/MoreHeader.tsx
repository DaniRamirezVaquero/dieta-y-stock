import { PageHeader } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import type { Member } from '@/lib/household'

export function MoreHeader({ members, selectedId, onSelect }: {
  members: Member[]
  selectedId: string
  onSelect: (id: string) => void
}) {
  return (
    <PageHeader
      title="Más"
      // El hueco del selector se guarda desde el principio: si no, el título y lo de debajo bajan al llegar la casa.
      action={<div className="flex min-h-[52px] max-w-[75vw] min-w-40 flex-col justify-center">{members.length > 1 && <Segmented label="Ver resumen de" options={members.map((member) => ({ value: member.userId, label: member.displayName, leading: <span aria-hidden className={`size-2 shrink-0 rounded-full ${member.color === 'p2' ? 'bg-person-2' : 'bg-person-1'}`} /> }))} value={selectedId} onChange={onSelect} />}</div>}
    />
  )
}
