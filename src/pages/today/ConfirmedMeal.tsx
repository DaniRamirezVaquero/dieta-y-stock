import { Fragment, useState, type ReactNode } from 'react'
import { PersonDot } from '@/components/PersonDot'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import type { MealType } from '@/lib/dietLabels'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { formatDecimal } from '@/lib/decimal'
import { confirmedGroups, ownConfirmation, undoQuestion } from '@/lib/mealConfirmationText'
import type { MealLog } from '@/lib/mealLogs'
import { cn } from '@/lib/utils'
import { confirmMealPath, FOR_ME } from '@/routes/paths'
import { STATUS_ICON } from './choiceIcons'
import { MacroParts } from './MacroParts'
import { UndoMeal } from './UndoMeal'
import type { DayPerson } from './useDayPortions'

type Props = {
  householdId: string
  date: string
  meal: MealType
  // Quienes se ven, y los registros de toda la comida (para la pregunta de deshacer).
  people: DayPerson[]
  logs: MealLog[]
  allLogs: MealLog[]
  mine: boolean
  confirmable: boolean
  onUndone: () => void
}

// Lo que se puede hacer con lo ya confirmado: una sola puerta («⋯») para Cambiar y Deshacer, y la pregunta de deshacer.
export function useConfirmedActions({ householdId, date, meal, people, logs, allLogs, mine, confirmable, onUndone }: Props) {
  const [undoing, setUndoing] = useState<string | null>(null)
  const allAuto = logs.length === people.length && logs.every((log) => log.auto)
  // Con todo resuelto solo hay un único «Cambiar»: no hace falta nombrar a nadie.
  const several = people.length > 1 && !allAuto
  const items: RowMenuItem[] = []
  const change = (log: MealLog, name: string) => {
    const person = mine && !several ? FOR_ME : log.userId
    const path = log.auto
      ? allAuto
        ? confirmMealPath(date, meal, { mode: 'fuera', person: mine ? FOR_ME : undefined })
        : confirmMealPath(date, meal, { person, edit: false })
      : confirmMealPath(date, meal, { person, edit: true })
    items.push({ label: several ? `Cambiar lo de ${name}` : 'Cambiar', srName: several ? '' : undefined, to: path })
  }
  for (const item of people) {
    const log = logs.find((candidate) => candidate.userId === item.member.userId)
    if (!log) continue
    const name = item.member.displayName
    if (confirmable) change(log, name)
    if (!log.auto && !log.autoConfirmed) {
      items.push({
        label: several ? `Deshacer lo de ${name}` : 'Deshacer',
        srName: several ? '' : undefined,
        destructive: true,
        onSelect: () => setUndoing(log.userId),
      })
    }
    // Todo lo que se ve se resolvió solo: un único «Cambiar» basta.
    if (allAuto) break
  }
  const target = undoing === null ? undefined : people.find((item) => item.member.userId === undoing)
  const log = target ? logs.find((candidate) => candidate.userId === undoing) : undefined
  const undo: ReactNode =
    target && log ? (
      <UndoMeal
        householdId={householdId}
        date={date}
        meal={meal}
        userId={target.member.userId}
        question={undoQuestion(mine && !several ? null : target.member.displayName, log, allLogs.filter((other) => other !== log))}
        whose={several ? target.member.displayName : undefined}
        onUndone={() => {
          setUndoing(null)
          onUndone()
        }}
        onCancel={() => setUndoing(null)}
      />
    ) : null
  return { items, undo, name: `cómo fue: ${MEAL_LABEL[meal].toLowerCase()}` }
}

// «● Leo y ● Ana · lo del plan · 253 kcal cada uno»; una línea por grupo.
// `named: false` cuando la cabecera ya dice a quiénes afecta (terminada sin comer): la línea no repite sus nombres.
export function ConfirmedLines({ people, logs, named = true }: { people: DayPerson[]; logs: MealLog[]; named?: boolean }) {
  const groups = confirmedGroups(logs, people)
  // Con varias líneas distintas hace falta saber de quién es cada una, aunque la cabecera ya nombre a todos.
  const showNames = named || groups.length > 1
  return (
    <div className="flex flex-col gap-1">
      {groups.map((group) => {
        const text = named ? group.text : withoutAway(group.text)
        return (
        <div key={`${group.text}|${group.kcal}|${group.note}`} className="flex flex-col">
        <p className="flex flex-wrap items-center gap-x-1.5 text-body">
          {showNames && (
            <>
              {group.people.map((item, index) => (
                <Fragment key={item.member.userId}>
                  {index > 0 && <span className="text-muted-foreground">{index === group.people.length - 1 ? 'y' : ','}</span>}
                  <PersonDot name={item.member.displayName} person={item.person} />
                </Fragment>
              ))}
              <span aria-hidden className="text-muted-foreground">·</span>
            </>
          )}
          {/* El punto va pegado a lo que le precede: si la línea se parte, no empieza por «·». */}
          {text && (
            <span className="text-muted-foreground">
              <span>{text}</span>
              {group.kcal !== null && <span aria-hidden>{' ·'}</span>}
            </span>
          )}
          {group.kcal !== null && (
            <span className={cn('whitespace-nowrap tabular-nums', group.estimated ? 'font-bold text-foreground' : 'text-muted-foreground')}>{`${formatDecimal(group.kcal, 0)} kcal${group.estimated ? ' estimadas' : ''}${group.people.length > 1 ? ' cada uno' : ''}`}</span>
          )}
          {group.macros && (
            <span className="tabular-nums text-muted-foreground">
              {' '}
              <MacroParts macros={group.macros} />
            </span>
          )}
        </p>
        {group.note && <p className="text-label font-normal break-words text-muted-foreground">{group.note}</p>}
        </div>
        )
      })}
    </div>
  )
}

// Con la cabecera diciendo «Fuera», repetir «fuera de casa» no aporta nada; el tamaño o «estaba planificado», sí.
const withoutAway = (text: string): string => text.replace(/^fuera de casa($| · )/, '')

export type ConfirmedActions = ReturnType<typeof useConfirmedActions>

type MenuProps = { actions: ConfirmedActions }

export function ConfirmedMenu({ actions }: MenuProps) {
  if (actions.items.length === 0) return null
  return <RowMenu name={actions.name} label="Más acciones de esta comida" items={actions.items} />
}

const SOFT_COLOR = { 1: 'bg-person-1/15 text-person-1', 2: 'bg-person-2/15 text-person-2' } as const

type RowsProps = {
  people: DayPerson[]
  logs: MealLog[]
  // Solo cuando no todos comen lo mismo: el plato de cada persona, que la cabecera ya no junta.
  dishes?: Map<string, string>
  expanded: boolean
}

// La tarjeta confirmada: una fila por persona con el icono de lo que hizo, en el fondo suave de su color. Plegada,
// el plato va en una línea; desplegada se lee entero.
export function ConfirmedRows({ people, logs, dishes, expanded }: RowsProps) {
  return (
    <div>
      <span className="sr-only">Confirmada</span>
      <ul className="flex flex-col gap-2">
        {people.map((item) => {
          const { userId, displayName } = item.member
          const log = logs.find((candidate) => candidate.userId === userId)
          if (!log) return null
          const Icon = STATUS_ICON[log.status]
          const dish = dishes?.get(userId)
          const { text, kcal, macros, estimated, note } = ownConfirmation(log)
          return (
            <li key={userId} className="flex items-center gap-2">
              <span data-choice={log.status} className={cn('flex size-7 shrink-0 items-center justify-center rounded-full', SOFT_COLOR[item.person])}>
                <Icon className="size-4" strokeWidth={2.2} aria-hidden />
              </span>
              <span className="flex min-w-0 flex-col">
                {dish && <span className={cn('text-body font-[650]', expanded ? 'break-words' : 'truncate')}>{dish}</span>}
                <span className="text-body tabular-nums text-muted-foreground">
                  <span className={dish ? undefined : 'font-[650] text-foreground'}>{displayName}</span>
                  {/* El punto va pegado a lo que le precede: si la línea se parte, no empieza por «·». */}
                  {'\u00a0· '}
                  {text}
                  {kcal !== null && (
                    <>
                      {'\u00a0· '}
                      <span className={cn('whitespace-nowrap', estimated && 'font-bold text-foreground')}>
                        {`${formatDecimal(kcal, 0)} kcal${estimated ? ' estimadas' : ''}`}
                      </span>
                    </>
                  )}
                  {macros && (
                    <>
                      {'\u2002'}
                      <MacroParts macros={macros} />
                    </>
                  )}
                </span>
                {note && <span className={cn('text-label font-normal break-words text-muted-foreground', !expanded && 'line-clamp-2')}>{note}</span>}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
