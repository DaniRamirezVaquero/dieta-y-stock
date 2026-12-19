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
      action={members.length > 1 ? <div className="w-[min(58vw,230px)]"><Segmented label="Ver resumen de" options={members.map((member) => ({ value: member.userId, label: member.displayName }))} value={selectedId} onChange={onSelect} /></div> : undefined}
    />
  )
}
