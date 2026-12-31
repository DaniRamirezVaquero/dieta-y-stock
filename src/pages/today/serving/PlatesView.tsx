import { PersonDot } from '@/components/PersonDot'
import { plateLayout } from '@/lib/plateDrawing'
import { sharePhrase, type ServingSplit } from '@/lib/servingShares'
import type { DayPerson } from '../useDayPortions'
import { PlateDrawing } from './PlateDrawing'

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
const EQUAL = 'Todo a partes iguales'

// Los platos de cada persona lado a lado y, por alimento, el reparto en palabras y porcentajes.
export function PlatesView({ split, people }: { split: ServingSplit; people: DayPerson[] }) {
  const { shares, rest } = split
  if (shares.length === 0) return <p className="text-body">{EQUAL}</p>

  const plates = plateLayout(
    shares.map((share) => ({ key: share.key, name: share.name, mainKind: share.mainKind, grams: share.people.map((item) => item.grams) })),
    people.length,
  )
  const labelOf = (userId: string, index: number, name: string) => {
    const drawn = new Set(plates[index].map((food) => food.key))
    const parts = shares
      .filter((share) => drawn.has(share.key))
      .map((share) => `${share.people.find((item) => item.userId === userId)!.pct} % de ${lowerFirst(share.name)}`)
    return `Plato de ${name}: ${parts.length > 0 ? parts.join(', ') : 'nada de lo que se reparte'}`
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-label font-normal text-muted-foreground">Sirve los platos a la vez y compáralos.</p>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-4">
        {people.map(({ member, person }, index) => (
          <li key={member.userId} className="flex min-w-0 flex-col items-center justify-end gap-2">
            <PersonDot name={member.displayName} person={person} />
            <PlateDrawing foods={plates[index]} person={person} label={labelOf(member.userId, index, member.displayName)} />
          </li>
        ))}
      </ul>
      <ul className="flex flex-col">
        {shares.map((share) => {
          const eaten = share.people.map((item) => ({ ...item, name: people.find((cook) => cook.member.userId === item.userId)!.member.displayName }))
          const phrase = sharePhrase(eaten)
          return (
            <li key={share.key} className="flex flex-col gap-0.5 border-t py-2.5 last:pb-0">
              <p className="text-body font-[650] break-words">{share.name}</p>
              {phrase && <p className="text-body break-words">{phrase}</p>}
              <p className="flex flex-wrap gap-x-3 text-label font-normal tabular-nums text-muted-foreground">
                {eaten.map((item) => (
                  <span key={item.userId} className="min-w-0 break-words">
                    {item.name} {item.pct} %
                  </span>
                ))}
              </p>
            </li>
          )
        })}
      </ul>
      {rest && <p className="border-t pt-2.5 text-body">El resto, a partes iguales</p>}
    </div>
  )
}
