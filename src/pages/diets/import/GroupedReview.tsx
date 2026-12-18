import type { GroupedFoods } from '@/lib/dietImport'
import { InfoBlock } from './InfoBlock'

// Lo que la dieta dejaba elegir y se ha juntado en un genérico: sin decirlo, parecería que faltan opciones.
export function GroupedReview({ grouped }: { grouped: GroupedFoods[] }) {
  if (grouped.length === 0) return null
  return (
    <InfoBlock
      title={`Juntado en un genérico (${grouped.length})`}
      where="La dieta dejaba elegir: al comer coges lo que haya. Se cambia en la ficha de la dieta, opción por opción."
    >
      <ul className="flex flex-col gap-1.5">
        {grouped.map(({ generic, from }) => (
          <li key={generic} className="flex flex-col break-words">
            <span className="text-body font-[650]">{generic}</span>
            {from.length > 0 && <span className="text-label font-normal text-muted-foreground">{from.join(' · ')}</span>}
          </li>
        ))}
      </ul>
    </InfoBlock>
  )
}
