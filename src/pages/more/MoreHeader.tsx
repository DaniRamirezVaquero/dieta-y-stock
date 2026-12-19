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
      action={members.length > 1 ? <div className="max-w-[75vw] min-w-40"><Segmented label="Ver resumen de" options={members.map((member) => ({ value: member.userId, label: member.displayName, leading: <span aria-hidden className={`size-2 shrink-0 rounded-full ${member.color === 'p2' ? 'bg-person-2' : 'bg-person-1'}`} /> }))} value={selectedId} onChange={onSelect} /></div> : undefined}
    />
  )
}
