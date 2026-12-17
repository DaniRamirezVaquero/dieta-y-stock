import { Card } from '@/components/ui/card'
import type { GroupedFoods } from '@/lib/dietImport'

// Lo que la dieta dejaba elegir y se ha juntado en un genérico: sin decirlo, parecería que faltan opciones.
export function GroupedReview({ grouped }: { grouped: GroupedFoods[] }) {
  if (grouped.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-section">Juntado en un genérico ({grouped.length})</h2>
      <Card className="gap-1.5 p-3.5">
        <p className="text-label font-normal text-muted-foreground">
          La dieta dejaba elegir: queda en uno solo y al comer coges lo que haya.
        </p>
        <ul className="flex flex-col gap-1.5">
          {grouped.map(({ generic, from }) => (
            <li key={generic} className="flex flex-col break-words">
              <span className="text-body font-[650]">{generic}</span>
              {from.length > 0 && <span className="text-label font-normal text-muted-foreground">{from.join(' · ')}</span>}
            </li>
          ))}
        </ul>
      </Card>
    </section>
  )
}
