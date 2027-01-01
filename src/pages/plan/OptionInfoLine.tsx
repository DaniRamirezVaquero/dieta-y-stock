import { PersonDot } from '@/components/PersonDot'
import { useCountUp } from '@/components/useCountUp'
import { lowText, macrosText, stockText, type OptionInfo } from '@/lib/planOptionInfo'
import type { PlanPerson } from '@/lib/planWeek'
import { cn } from '@/lib/utils'

type OptionInfoLineProps = {
  info?: OptionInfo
  // En la lista de una persona, solo lo suyo y sin su nombre (ya va encima).
  userId?: string
  // En la elección de la casa: una línea por persona, y quién está fuera en esa comida.
  people?: PlanPerson[]
  awayUserIds?: string[]
  // Qué decir de quien falta, si no es «Fuera en esta comida» (p. ej. «Fuera cada viernes»).
  awayTexts?: Record<string, string>
  // Mientras cambia el plato (#453), las cifras cuentan del valor que se veía al nuevo.
  counting?: boolean
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

// Bajo el nombre de una opción: si hay en casa lo que pide y la proteína y kcal de la ración de cada persona. Una
// opción muy por debajo de lo que le toca a la comida lo dice, pero no se bloquea.
export function OptionInfoLine({ info, userId, people = [], awayUserIds = [], awayTexts, counting = false }: OptionInfoLineProps) {
  // La info llega después que el plan: mientras tanto se reserva su alto para que la tarjeta no salte.
  if (!info) {
    return (
      <span aria-hidden data-option-info-pending className="block" style={{ height: 17 * (1 + Math.max(1, people.length)) }} />
    )
  }
  const stock = info.stock
  const shown = userId
    ? []
    : people.filter((person) => awayUserIds.includes(person.userId) || info.macros.get(person.userId))
  const own = userId ? info.macros.get(userId) : null
  if (!stock && !own && shown.length === 0) return null
  return (
    <span className="flex flex-col text-label font-normal text-muted-foreground">
      {stock && (
        <span className={cn(stock.state === 'missing' && stock.main && 'font-[650] text-warning-foreground dark:text-warning')}>
          {capitalize(stockText(stock))}
        </span>
      )}
      {own && <Macros macros={own} counting={counting} />}
      {shown.length > 0 && (
        <span className="grid grid-cols-[minmax(0,max-content)_1fr] items-start gap-x-3 gap-y-0.5 pt-0.5">
          {shown.map((person) => {
            const macros = info.macros.get(person.userId)
            return (
              <span key={person.userId} className="contents">
                <span className="max-w-32">
                  <PersonDot name={person.name} person={person.person} small />
                </span>
                {awayUserIds.includes(person.userId) ? <span>{awayTexts?.[person.userId] ?? 'Fuera en esta comida'}</span> : macros && <Macros macros={macros} counting={counting} />}
              </span>
            )
          })}
        </span>
      )}
    </span>
  )
}

function Macros({ macros, counting }: { macros: NonNullable<ReturnType<OptionInfo['macros']['get']>>; counting: boolean }) {
  const warning = lowText(macros)
  const protein = useCountUp(macros.protein, { fromZero: false, ms: 300 })
  const kcal = useCountUp(macros.kcal, { fromZero: false, ms: 300 })
  return (
    <span className="flex flex-col tabular-nums">
      <span>{macrosText(counting ? { protein, kcal } : macros)}</span>
      {warning && <span className="font-[650] text-warning-foreground dark:text-warning">{capitalize(warning)}</span>}
    </span>
  )
}
