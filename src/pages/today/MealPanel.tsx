import { Check, GlassWater, Pencil, TriangleAlert } from 'lucide-react'
import { Fragment } from 'react'
import { Link } from 'react-router'
import { MISSING_TEXT } from '@/components/TargetSummary'
import { backFrom } from '@/components/useBackTarget'
import { formatDecimal } from '@/lib/decimal'
import { isByEye } from '@/lib/foods'
import { changeLines, lowerFirst, mealChanges } from '@/lib/foodExclusionsView'
import { additionsOf, eatenAdditions, leftShakeOut, shakeLineKey, shakeTakenElsewhere } from '@/lib/mealAdditionsView'
import type { MenuEntry } from '@/lib/dayMenu'
import { shakeFallbackText, type FixedLine, type MainPortion, type ShakePortion } from '@/lib/dayPortions'
import { isNoPlanDay } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { addMacros, macrosOfGrams, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import { hasLog } from '@/lib/pendingMeals'
import { missingWithoutAddedShake, recalculatedDose } from '@/lib/proteinForecast'
import { shakeMarkKey } from '@/lib/shakeMarks'
import { pendingShake } from '@/lib/shakeMove'
import { cn } from '@/lib/utils'
import { profilePath, ROUTES } from '@/routes/paths'
import { AddedRows, AddShakeButton, LoggedAddedRows } from './AddedRows'
import { eatsNothing, fromGramsOf, isDropped, lineKeyOf } from './compensationView'
import { FixedSummary } from './FixedSummary'
import { KcalText } from './KcalText'
import { BackToNormal, type Lightened } from './Lightened'
import { MacroParts } from './MacroParts'
import { PanelLines } from './PanelLines'
import { PanelShell } from './PanelShell'
import { personMealState } from './personState'
import { Quantity } from './Quantity'
import { MoveShakeButton } from './ShakeActions'
import { STRUCK } from './struck'
import type { useAdditions } from './useAdditions'
import type { DayPerson, DayView } from './useDayPortions'

// Lo que necesitan los paneles de una tarjeta de comida (añadir cosas, fase 36 C).
export type PanelContext = {
  view: DayView
  confirmations: MealConfirmation[]
  date: string
  now: Date
  additions: ReturnType<typeof useAdditions>
  takenShakes?: ReadonlySet<string>
  // La tarjeta está terminada (teñida): los paneles van sobre superficie para no fundirse con ella.
  tinted: boolean
  light?: Lightened
  mine: boolean
}

const logOf = (dayPerson: DayPerson, meal: MenuEntry['meal'], { confirmations, date }: PanelContext) =>
  confirmations
    .find((item) => item.date === date && item.meal === meal)
    ?.logs.find((candidate) => candidate.userId === dayPerson.member.userId)

// Lo que la persona registró de esta comida, si lo hay y no es un «fuera» derivado.
function ownLog(dayPerson: DayPerson, meal: MenuEntry['meal'], context: PanelContext) {
  const log = logOf(dayPerson, meal, context)
  return log && !log.auto ? log : undefined
}

// Quien no comió el plato: en vez de su plan, qué supone. Lo que hizo ya lo dice la cabecera de su panel.
const NOT_EATEN_NOTE = {
  away: 'No sale del stock',
  unrecorded: 'No cuenta en el día',
  skipped: 'No sale del stock',
  other: 'No sale del plan',
} as const

const isNotEaten = (status: string | undefined): status is keyof typeof NOT_EATEN_NOTE =>
  status !== undefined && status in NOT_EATEN_NOTE

const Muted = ({ children }: { children: string }) => <p className="text-body text-muted-foreground">{children}</p>

function MacrosLine({ macros }: { macros: Macros }) {
  const parts: ReadonlyArray<[string, string, number]> = [
    ['P', 'proteína', macros.protein],
    ['H', 'hidratos', macros.carbs],
    ['G', 'grasa', macros.fat],
  ]
  return (
    <p className="flex gap-x-1.5 text-label font-normal whitespace-nowrap tabular-nums text-muted-foreground">
      {parts.map(([letter, title, value], index) => (
        <Fragment key={letter}>
          {index > 0 && <span aria-hidden>·</span>}
          <span>
            <abbr title={title} className="no-underline">
              {letter}
            </abbr>{' '}
            {formatDecimal(value, 0)}
          </span>
        </Fragment>
      ))}
    </p>
  )
}

// Con la comida confirmada, la cantidad que se comió de verdad (`detail.mains`); si difiere del plan, se marca con un
// lápiz y el plan queda en el título y para lectores de pantalla.
// `before`: los gramos de antes de aligerar, solo los de quien mira.
function MainRow({ main, eaten, before }: { main: MainPortion; eaten?: number; before?: number }) {
  const changed = eaten !== undefined && Math.abs(eaten - main.grams) >= 0.05
  const units = changed && main.units !== null && main.grams > 0 ? (main.units * eaten) / main.grams : main.units
  const grams = changed ? eaten : main.grams
  const was = before !== undefined && before > main.grams ? before : undefined
  const wasUnits = was !== undefined && main.units !== null && main.grams > 0 ? (main.units * was) / main.grams : null
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
      <span className="min-w-0 text-body break-words">{main.foodName}</span>
      <span className="flex items-baseline gap-1" title={changed ? `Plan: ${formatDecimal(main.grams)} g` : undefined}>
        {changed && (
          <>
            <Pencil className="size-3 shrink-0 self-center text-muted-foreground" strokeWidth={1.9} aria-hidden />
            <span className="sr-only">Cambiada; el plan eran {formatDecimal(main.grams)} g</span>
          </>
        )}
        <Quantity grams={grams} units={units} unitName={main.unitName} />
      </span>
      {main.replaces && (
        <span className="col-span-2 text-right text-label font-normal break-words text-muted-foreground">en vez de {lowerFirst(main.replaces)}</span>
      )}
      {was !== undefined && (
        <span className="col-span-2 text-right text-label font-normal tabular-nums text-muted-foreground">
          antes{' '}
          <s className="decoration-[1.5px]">
            <Quantity grams={was} units={wasUnits} unitName={main.unitName} plain />
          </s>
        </span>
      )}
    </div>
  )
}

// `alone`: el batido sustituye a la comida, así que no se pinta como algo que se suma («+»).
function ShakeRow({ shake, alone, note }: { shake: Pick<ShakePortion, 'grams'>; alone?: boolean; note?: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 items-center gap-1 text-body">
          <GlassWater className="size-4 shrink-0 self-center" strokeWidth={1.9} aria-hidden />
          {alone ? 'Batido' : '+ Batido'}
        </span>
        <Quantity grams={shake.grams} units={null} unitName={null} />
      </div>
      {note && <p className="text-label font-normal text-muted-foreground">{note}</p>}
    </div>
  )
}

// Quien no tiene perfil o medida no tiene cantidades: se le lleva a donde arreglarlo.
function MissingTarget({ member, status }: { member: DayPerson['member']; status: DayPerson['status'] }) {
  if (status.status === 'ready') return null
  return (
    <Link to={profilePath(member.userId)} state={backFrom(ROUTES.today, 'Hoy')} className="inline-flex min-h-11 items-center gap-1.5 text-body underline">
      <TriangleAlert className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
      {MISSING_TEXT[status.status]}
    </Link>
  )
}

// Los gramos de partida de esta comida, solo si es la de quien mira, sigue aligerada y sin apuntar.
function beforeOf(entry: MenuEntry, dayPerson: DayPerson, { light, confirmations, date }: PanelContext) {
  const { userId } = dayPerson.member
  if (light?.userId !== userId || !dayPerson.lightened?.includes(entry.meal) || hasLog(confirmations, date, entry.meal, userId)) return null
  return fromGramsOf(light.actions.accepted, entry.meal)
}

// El batido que el plan pone en esta comida pero no cuenta en ella: sin marcar, o ya tomado en otra.
function shakeLeftOut(dayPerson: DayPerson, meal: MenuEntry['meal'], { confirmations, date, now }: PanelContext) {
  const pending = pendingShake(dayPerson, { meal, confirmations, date, now })
  if (pending) return pending
  const added = additionsOf(dayPerson, meal).some((item) => item.kind === 'shake')
  const shake = dayPerson.portions?.shake
  return !added && shake?.meal === meal && shakeTakenElsewhere(dayPerson, confirmations, date, meal) ? shake : null
}

// Los gramos del batido añadido que se tomó en esta comida: confirmada, sus filas editables ya no salen.
function takenAddedShake(dayPerson: DayPerson, meal: MenuEntry['meal'], extras: PanelContext): number {
  const added = additionsOf(dayPerson, meal).find((item) => item.kind === 'shake')
  const log = ownLog(dayPerson, meal, extras)
  if (!added || !log) return 0
  const saved = log.detail?.lines[shakeLineKey(added.foodId, log.userId)]
  if (saved !== undefined) return saved
  // La whey «a ojo» no guarda línea: se tomó con la comida, salvo que esta se apuntara sin el batido.
  const whey = extras.view.catalog.foods.get(added.foodId)
  const ate = log.status === 'eaten' || log.status === 'adjusted'
  return whey && isByEye(whey) && ate && !leftShakeOut(log, added.foodId) ? added.grams : 0
}

// Lo planificado de la comida con lo añadido a mano, y las filas de lo añadido: las del plan o, ya confirmada, lo que
// se comió de ellas y lo añadido al confirmar. «Añadir batido» va aparte, bajo las líneas.
function addedBits(entry: MenuEntry, dayPerson: DayPerson, extras: PanelContext) {
  const { view, confirmations, date, now, additions } = extras
  const { userId } = dayPerson.member
  const meal = dayPerson.portions?.meals[entry.meal]
  const open = !hasLog(confirmations, date, entry.meal, userId)
  const hasShakeAdded = additionsOf(dayPerson, entry.meal).some((item) => item.kind === 'shake')
  // Apuntada sin el batido, este se enseña aparte («sin marcar»), no como parte de la comida.
  const leftOut = shakeLeftOut(dayPerson, entry.meal, extras)
  const shake = dayPerson.portions?.shake
  // Confirmada: lo registrado manda sobre lo planificado.
  const log = ownLog(dayPerson, entry.meal, extras)
  const addedOnConfirm = log?.detail?.added.filter((item) => item.userId === userId && item.grams > 0) ?? []
  // Quitado el batido del plan y vuelto a poner con «+ Añadir»: solo se enseña lo añadido.
  const reAdded = (foodId: string) =>
    log?.detail?.lines[shakeLineKey(foodId, userId)] === 0 && addedOnConfirm.some((item) => item.foodId === foodId)
  const comodin = shake?.meal === entry.meal && !hasShakeAdded && !leftOut && !reAdded(shake.foodId) ? shake : null
  const marked = open && (extras.takenShakes?.has(shakeMarkKey(userId, entry.meal)) ?? false)
  const move = open && !marked ? (
    <MoveShakeButton view={view} person={dayPerson} meal={entry.meal} confirmations={confirmations} date={date} now={now} additions={additions} />
  ) : null
  const withAdditions = meal ? addMacros(meal.macros, dayPerson.addedMacros[entry.meal] ?? ZERO_MACROS) : null
  const whey = leftOut ? view.catalog.foods.get(leftOut.foodId) : undefined
  const planned = withAdditions && leftOut && whey ? addMacros(withAdditions, macrosOfGrams(whey, -leftOut.grams)) : withAdditions
  const macros = log?.macros && planned ? log.macros : planned
  const rows = open ? (
      <AddedRows person={dayPerson} meal={entry.meal} catalog={view.catalog} additions={additions}
        shakeAction={move}
        missingWithout={(addition) => missingWithoutAddedShake(view, dayPerson, confirmations, date, addition)}
        recalculate={(addition) => recalculatedDose(view, dayPerson, confirmations, date, addition)}
      />
  ) : (
    <LoggedAddedRows
      items={log ? [...eatenAdditions(dayPerson, entry.meal, log), ...addedOnConfirm] : []}
      catalog={view.catalog}
      shakeFoodId={dayPerson.profile?.shakeFoodId ?? null}
      alone={meal?.replacedByShake}
    />
  )
  const taken = open ? 0 : takenAddedShake(dayPerson, entry.meal, extras)
  const fallback = dayPerson.portions?.shakeFallback
  const fallbackNote = fallback ? shakeFallbackText(fallback, entry.meal) : undefined
  const planRow = comodin ? (
    <>
      <ShakeRow shake={comodin} alone={meal?.replacedByShake} note={fallbackNote} />
      {move}
    </>
  ) : taken > 0 ? (
    <ShakeRow shake={{ grams: taken }} alone={meal?.replacedByShake} />
  ) : null
  const shakeRow = marked ? (
    <>
      {planRow}
      <p className="flex items-center gap-1 text-label text-muted-foreground">
        <Check className="size-4 shrink-0" strokeWidth={2.2} aria-hidden />
        Batido tomado
      </p>
    </>
  ) : (
    planRow
  )
  const addShake = open ? (
    <AddShakeButton view={view} person={dayPerson} meal={entry.meal} confirmations={confirmations} date={date} now={now} additions={additions} />
  ) : null
  return { meal, macros, shakeRow, rows, addShake, eaten: log?.detail?.mains }
}

type PanelProps = {
  entry: MenuEntry
  dayPerson: DayPerson
  context: PanelContext
  // Cuando no todos comen lo mismo: su plato y lo fijo de su opción (si no tiene ficha).
  dish?: { name: string; struck: boolean }
  fixed?: FixedLine[]
  // Con dos personas, lo pendiente no se rotula: la cabecera queda en el nombre y las kcal.
  paired: boolean
}

export function MealPanel({ entry, dayPerson, context, dish, fixed, paired }: PanelProps) {
  const { member, person, status } = dayPerson
  const { mine, tinted, light, view } = context
  const log = logOf(dayPerson, entry.meal, context)
  const state = personMealState({ person: dayPerson, entry, menu: view.menu, log, first: mine })
  const shell = { name: member.displayName, person, state, mine, tinted }
  const dishLine = dish && <p className={cn('text-body font-[650] break-words', dish.struck && STRUCK)}>{dish.name}</p>

  if (isNotEaten(log?.status)) {
    return (
      <PanelShell {...shell}>
        {dishLine}
        {state.macros && (
          <p className="text-label font-normal tabular-nums text-muted-foreground">
            <MacroParts macros={state.macros} />
          </p>
        )}
        {state.note && <p className="text-label font-normal break-words text-muted-foreground">{state.note}</p>}
        <Muted>{NOT_EATEN_NOTE[log.status]}</Muted>
      </PanelShell>
    )
  }
  if (!log && eatsNothing(dayPerson, entry.meal)) {
    return (
      <PanelShell {...shell}>
        <Muted>Hoy no te hace falta</Muted>
        <BackToNormal userId={member.userId} meal={entry.meal} light={light} />
      </PanelShell>
    )
  }
  if (!log && dayPerson.awayMeals.includes(entry.meal)) {
    return <PanelShell {...shell}>{!isNoPlanDay(dayPerson, view.menu) && <Muted>No sale del stock</Muted>}</PanelShell>
  }

  const { meal, macros, shakeRow, rows, addShake, eaten } = addedBits(entry, dayPerson, context)
  const before = beforeOf(entry, dayPerson, context)
  const lightened = dayPerson.lightened?.includes(entry.meal)
  // Si el plato ya es una de sus filas, no se repite encima.
  const listed = meal?.mains.some((main) => main.foodName === dish?.name)
  // Lo que ya dice una fila («en vez de salmón») no se repite debajo.
  const own = mealChanges(view, member.userId, entry.meal)
  const changes = changeLines({
    removed: own.removed,
    replaced: own.replaced.filter(({ from, to }) => !meal?.mains.some((main) => main.replaces === from && main.foodName === to)),
  })
  return (
    <PanelShell
      {...shell}
      kcal={macros ? <KcalText kcal={macros.kcal} estimated={state.estimated} /> : undefined}
      hideText={paired && !mine && state.kind === 'pending'}
    >
      {!listed && dishLine}
      {isDropped(dayPerson, entry.meal) && <Muted>Quitada</Muted>}
      <PanelLines>
        {meal?.mains.map((main) => (
          <MainRow key={main.ingredientId} main={main} eaten={eaten?.[main.ingredientId]} before={before?.get(lineKeyOf(main))} />
        ))}
        {meal && macros && shakeRow && <div>{shakeRow}</div>}
        {meal && macros && rows}
      </PanelLines>
      {meal && macros ? addShake : <MissingTarget member={member} status={status} />}
      {changes.map((line) => (
        <p key={line} className="text-label font-normal break-words text-muted-foreground">
          {line}
        </p>
      ))}
      {fixed && <FixedSummary lines={fixed} />}
      {log && lightened && <p className="text-label font-normal text-muted-foreground">Aligerada</p>}
      {/* Las macros y «Volver a lo normal» comparten la última línea; si no caben, el botón baja. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 empty:hidden has-[button]:-my-1">
        {meal && macros && <MacrosLine macros={macros} />}
        <BackToNormal userId={member.userId} meal={entry.meal} light={light} className="ml-auto self-center" />
      </div>
    </PanelShell>
  )
}
