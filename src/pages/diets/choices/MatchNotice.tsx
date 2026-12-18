import { History } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { MatchSummary, SlotOrigin } from '@/lib/dietChoicesMatch'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

// Etiqueta de una comida: igual que en la dieta anterior, o nueva y por elegir.
export function OriginBadge({ origin }: { origin: SlotOrigin | null }) {
  if (origin === null) return null
  return origin === 'previous' ? (
    <Badge className="max-w-full whitespace-normal">
      <History strokeWidth={1.9} aria-hidden />
      Como en la dieta anterior
    </Badge>
  ) : (
    <Badge variant="warning" className="max-w-full whitespace-normal">
      Nueva · elige
    </Badge>
  )
}

// Arriba de «Elige tus opciones»: cuánto viene ya marcado de la dieta anterior y cómo se resuelve lo que no se elija.
export function MatchNotice({ summary }: { summary: MatchSummary }) {
  const { total, matched, fresh } = summary
  const meals = (count: number) => `${count} ${plural(count, 'comida', 'comidas')}`
  const lead =
    matched === 0 ? (
      <>
        Ninguna de las <strong>{meals(total)}</strong> coincide con la dieta anterior: elige las nuevas.
      </>
    ) : matched === total ? (
      <>
        Las <strong>{meals(total)}</strong> ya {plural(total, 'está marcada', 'están marcadas')} como en la dieta anterior.
      </>
    ) : (
      <>
        <strong>
          {matched} de {total}
        </strong>{' '}
        comidas ya {plural(matched, 'está marcada', 'están marcadas')} como en la dieta anterior.{' '}
        {fresh > 0 ? (
          <>
            Te {plural(fresh, 'queda', 'quedan')} <strong>{fresh}</strong> {plural(fresh, 'nueva', 'nuevas')}.
          </>
        ) : (
          'Ya has elegido las nuevas.'
        )}
      </>
    )
  return (
    <div className="flex gap-2.5 rounded-card bg-card p-3 shadow-recipiente dark:ring-1 dark:ring-border">
      <History className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden />
      <div className="flex min-w-0 flex-col gap-1 text-body tabular-nums">
        <p>{lead}</p>
        {fresh > 0 && (
          <p className="text-label font-normal text-muted-foreground">
            Lo que no elijas se queda con la primera opción en almuerzo y cena; en desayuno, media mañana y merienda se
            turnan las marcadas.
          </p>
        )}
      </div>
    </div>
  )
}
