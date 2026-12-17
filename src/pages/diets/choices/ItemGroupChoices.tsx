import { Card } from '@/components/ui/card'
import { itemKey, type ChoiceDraft, type GroupChoice } from '@/lib/dietChoices'
import { formatItem } from '@/lib/diets'
import { ChoiceRow } from './ChoiceRow'

type ItemGroupChoicesProps = {
  groups: GroupChoice[]
  draft: ChoiceDraft
  onPick: (optionId: string, group: number, itemId: string) => void
}

// Los «o» dentro de una opción marcada («pan integral o de centeno»): uno por grupo.
export function ItemGroupChoices({ groups, draft, onPick }: ItemGroupChoicesProps) {
  if (groups.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="mt-[18px] text-section">Lo que lleva «o»</h2>
      {groups.map(({ option, group, slotLabel }) => {
        const key = itemKey(option.id, group.group)
        return (
          <Card key={key}>
            <fieldset>
              <legend className="flex flex-col pb-1">
                <span className="text-body font-[650]">{option.name}</span>
                <span className="text-label font-normal text-muted-foreground">{slotLabel}</span>
              </legend>
              {group.alternatives.map((item) => (
                <ChoiceRow
                  key={item.id}
                  type="radio"
                  name={`group-${key}`}
                  checked={draft.items[key] === item.id}
                  onChange={() => onPick(option.id, group.group, item.id)}
                  label={formatItem(item)}
                />
              ))}
            </fieldset>
          </Card>
        )
      })}
    </section>
  )
}
