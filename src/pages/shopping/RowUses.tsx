import { Link } from 'react-router'
import { lowerFirst } from '@/lib/foodExclusionsView'
import { cookedUses, describeUse, MAX_USES_SHOWN, sortUses } from '@/lib/needUses'
import type { NeedUse } from '@/lib/shoppingNeeds'
import { cookingCardPath } from '@/routes/paths'

const ROW_CLASS = 'flex min-h-11 items-center justify-between gap-3'

// «Para qué comidas»: de dónde sale la cantidad de la fila (solo lo que se cocina, `cookedUses`). Cada línea lleva a la
// ficha de cocina de esa comida (solo lectura).
export function RowUses({ uses, names }: { uses: readonly NeedUse[]; names?: ReadonlyMap<string, string> }) {
  const cooked = cookedUses(uses)
  if (cooked.length === 0) return null
  const sorted = sortUses(cooked)
  const shown = sorted.slice(0, MAX_USES_SHOWN)
  const more = sorted.length - shown.length
  return (
    <div className="flex flex-col gap-1">
      <p className="text-label font-[650]">Para qué comidas</p>
      <ul className="flex flex-col text-label font-normal">
        {shown.map((use) => {
          const { when, what, amount } = describeUse(use)
          // Issue 244: esa persona lo come en lugar de otra cosa.
          const who = use.userId ? names?.get(use.userId) : undefined
          const instead = who && use.replaces ? `${who}, en vez de ${lowerFirst(use.replaces)}` : null
          const content = (
            <>
              <span className="flex min-w-0 flex-col">
                <span className="tabular-nums">{when}</span>
                <span className="underline">{what}</span>
                {instead && <span className="break-words text-muted-foreground">{instead}</span>}
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{amount}</span>
            </>
          )
          return (
            <li key={`${use.date}|${use.meal}|${use.dishName ?? ''}|${use.prep ?? ''}|${use.userId ?? ''}|${use.replaces ?? ''}`}>
              <Link to={cookingCardPath(use.date, use.meal)} className={ROW_CLASS} aria-label={`${when}: ${what}, ${instead ? `${instead}, ` : ''}${amount}. Abrir la ficha de cocina`}>
                {content}
              </Link>
            </li>
          )
        })}
      </ul>
      {more > 0 && <p className="text-label font-normal text-muted-foreground">y {more} más</p>}
    </div>
  )
}
