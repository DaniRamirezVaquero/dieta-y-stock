import { Check, CookingPot, GlassWater, Pencil, TriangleAlert } from 'lucide-react'
import { Fragment, useImperativeHandle, useRef, type Ref } from 'react'
import { Link } from 'react-router'
import { backFrom } from '@/components/useBackTarget'
import { PersonDot } from '@/components/PersonDot'
import { useHeightTransition } from '@/components/useHeightTransition'
import { MISSING_TEXT } from '@/components/TargetSummary'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDecimal } from '@/lib/decimal'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { freeMarkOf, freeMealTitle } from '@/lib/freeMeal'
import { missingBadgeText, uneatenMark } from '@/lib/mealConfirmationText'
import type { MealConfirmation as Confirmation } from '@/lib/mealLogs'
import type { MenuEntry } from '@/lib/dayMenu'
import { fixedLines, shakeFallbackText, type Catalog, type FixedLine, type MainPortion, type ShakePortion } from '@/lib/dayPortions'
import { isNoPlanDay, optionGroups, shownEntry, type MealGroup } from '@/lib/dayView'
import { afterMealNotices, type StockNotice } from '@/lib/stockView'
import { isByEye } from '@/lib/foods'
import { additionsOf, eatenAdditions, leftShakeOut, shakeLineKey, shakeTakenElsewhere } from '@/lib/mealAdditionsView'
import { addMacros, macrosOfGrams, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import { pluralizeUnit } from '@/lib/text'
import { todayISO } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { mealTimeOf, type MealTimes } from '@/lib/mealSchedule'
import { hasLog, isConfirmable, needsConfirmation } from '@/lib/pendingMeals'
import { rotates, rotationOption } from '@/lib/planRotation'
import { shakeMarkKey } from '@/lib/shakeMarks'
import { pendingShake } from '@/lib/shakeMove'
import type { CookingBatch } from '@/lib/planResolve'
import { cookingCardPath, profilePath, ROUTES, type DayScope } from '@/routes/paths'
import { AddedRows, AddShakeButton, LoggedAddedRows } from './AddedRows'
import { CollapsedActions } from './CollapsedActions'
import { ConfirmLid } from './ConfirmLid'
import { ConfirmedMenu, ConfirmedRows, useConfirmedActions, type ConfirmedActions } from './ConfirmedMeal'
import { fromGramsOf, isDropped, lineKeyOf } from './compensationView'
import { FreeMealSizes } from './FreeMealSizes'
import { InsteadOf, LightenedBar, ThawedLeftover, type Lightened } from './Lightened'
import { MealConfirmation } from './MealConfirmation'
import { MEAL_NOTICE_CLASS } from './mealNoticeClass'
import { MealSwitch } from './MealSwitch'
import { MealToggle } from './MealToggle'
import { missingWithoutAddedShake, recalculatedDose } from '@/lib/proteinForecast'
import { ProteinLowCard } from './ProteinLowCard'
import { Quantity } from './Quantity'
import { MoveShakeButton, UnmarkedShakes } from './ShakeActions'
import { StockNotices } from './StockNotices'
import { useAdditions, type AdditionNotice } from './useAdditions'
import type { DayPerson, DayView } from './useDayPortions'
import type { FinishPack } from './useFinishPack'

const quantityText = (amount: number, unitName: string | null): string =>
  unitName === null ? `${formatDecimal(amount)} g` : pluralizeUnit(amount, unitName)

// «8:00» en lugar de «08:00».
const timeText = (time: string) => time.replace(/^0/, '')

// Nombre de la persona y, si tiene cantidades, las kcal de la comida.
function PanelHeader({ dayPerson, macros }: { dayPerson: DayPerson; macros: Macros | null }) {
  const { member, person } = dayPerson
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
      <PersonDot name={member.displayName} person={person} />
      {macros && (
        <span className="text-label font-normal whitespace-nowrap tabular-nums text-muted-foreground">
          {formatDecimal(macros.kcal, 0)} kcal
        </span>
      )}
    </div>
  )
}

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
    <div className="flex flex-wrap items-baseline justify-between gap-x-1">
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
      {was !== undefined && (
        <span className="w-full text-right text-label font-normal tabular-nums text-muted-foreground">
          antes{' '}
          <s className="decoration-[1.5px]">
            <Quantity grams={was} units={wasUnits} unitName={main.unitName} plain />
          </s>
        </span>
      )}
    </div>
  )
}

// Lo que la persona registró de esta comida, si lo hay y no es un «fuera» derivado.
function ownLog(dayPerson: DayPerson, meal: MenuEntry['meal'], { confirmations, date }: Extras) {
  const log = confirmations
    .find((item) => item.date === date && item.meal === meal)
    ?.logs.find((candidate) => candidate.userId === dayPerson.member.userId)
  return log && !log.auto ? log : undefined
}

// `alone`: el batido sustituye a la comida, así que no se pinta como algo que se suma («+»).
function ShakeRow({ shake, alone, note }: { shake: Pick<ShakePortion, 'grams'>; alone?: boolean; note?: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-1">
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

// Marcado «fuera» en el plan: esa comida no tiene cantidades para esta persona. En un día sin plan no se
// presupone que coma fuera: la tarjeta va vacía hasta que se registre algo (mejora 104).
// Terminada, que estaba fuera ya lo dice su fila: el panel solo dice lo que supone.
function AwayNote({ noPlan = false, finished = false }: { noPlan?: boolean; finished?: boolean }) {
  return <p className="text-body text-muted-foreground">{finished ? NOT_EATEN_NOTE.away : noPlan ? 'Día sin plan' : 'Come fuera'}</p>
}

// Quien ya no comió el plato (en una tarjeta donde otro sí): en vez de su plan, qué supone. Lo que hizo ya lo dice su fila.
const NOT_EATEN_NOTE = {
  away: 'No sale del stock',
  unrecorded: 'No cuenta en el día',
  skipped: 'No sale del stock',
  other: 'No sale del plan',
} as const

type NotEaten = keyof typeof NOT_EATEN_NOTE

function NotEatenPanel({ dayPerson, status, extras }: { dayPerson: DayPerson; status: NotEaten; extras: Extras }) {
  return (
    <div className={panelClass(extras.tinted)}>
      <PanelHeader dayPerson={dayPerson} macros={null} />
      <p className="text-body text-muted-foreground">{NOT_EATEN_NOTE[status]}</p>
    </div>
  )
}

// Lo que hizo quien ya no comió el plato, si lo registró así.
function notEatenOf(dayPerson: DayPerson, entry: MenuEntry, extras: Extras): NotEaten | null {
  const status = ownLog(dayPerson, entry.meal, extras)?.status
  return status === 'away' || status === 'unrecorded' || status === 'skipped' || status === 'other' ? status : null
}


const isAway = (dayPerson: DayPerson, entry: MenuEntry) => dayPerson.awayMeals.includes(entry.meal)

// Lo que hace falta para añadir cosas a la comida de una persona (fase 36 C).
type Extras = {
  view: DayView
  confirmations: Confirmation[]
  date: string
  now: Date
  additions: ReturnType<typeof useAdditions>
  takenShakes?: ReadonlySet<string>
  // La tarjeta está terminada (teñida): los paneles van sobre superficie para no fundirse con ella.
  tinted: boolean
  light?: Lightened
}

// Los gramos de partida de esta comida, solo si es la de quien mira, sigue aligerada y sin apuntar.
function beforeOf(entry: MenuEntry, dayPerson: DayPerson, { light, confirmations, date }: Extras) {
  const { userId } = dayPerson.member
  if (light?.userId !== userId || !dayPerson.lightened?.includes(entry.meal) || hasLog(confirmations, date, entry.meal, userId)) return null
  return fromGramsOf(light.actions.accepted, entry.meal)
}

function DroppedNote() {
  return <p className="text-body text-muted-foreground">Quitada</p>
}

// El batido que el plan pone en esta comida pero no cuenta en ella: sin marcar, o ya tomado en otra.
function shakeLeftOut(dayPerson: DayPerson, meal: MenuEntry['meal'], { confirmations, date, now }: Extras) {
  const pending = pendingShake(dayPerson, { meal, confirmations, date, now })
  if (pending) return pending
  const added = additionsOf(dayPerson, meal).some((item) => item.kind === 'shake')
  const shake = dayPerson.portions?.shake
  return !added && shake?.meal === meal && shakeTakenElsewhere(dayPerson, confirmations, date, meal) ? shake : null
}

const panelClass = (tinted: boolean) => cn('flex min-w-0 flex-col gap-1.5 rounded-inner p-2.5', tinted ? 'bg-card' : 'bg-secondary')

// Los gramos del batido añadido que se tomó en esta comida: confirmada, sus filas editables ya no salen.
function takenAddedShake(dayPerson: DayPerson, meal: MenuEntry['meal'], extras: Extras): number {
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

// Lo planificado de la comida con lo añadido a mano, y las filas de lo añadido: las del plan (con «Añadir batido»
// debajo) o, ya confirmada, lo que se comió de ellas y lo añadido al confirmar.
function addedBits(entry: MenuEntry, dayPerson: DayPerson, extras: Extras) {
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
    <>
      <AddedRows person={dayPerson} meal={entry.meal} catalog={view.catalog} additions={additions}
        shakeAction={move}
        missingWithout={(addition) => missingWithoutAddedShake(view, dayPerson, confirmations, date, addition)}
        recalculate={(addition) => recalculatedDose(view, dayPerson, confirmations, date, addition)}
      />
      <AddShakeButton view={view} person={dayPerson} meal={entry.meal} confirmations={confirmations} date={date} now={now} additions={additions} />
    </>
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
  return { meal, macros, shakeRow, rows, eaten: log?.detail?.mains }
}

// `fixed`: lo fijo de su opción, cuando no todos comen la misma y no se puede listar una vez para la comida.
function PersonPanel({ entry, dayPerson, fixed, extras }: { entry: MenuEntry; dayPerson: DayPerson; fixed?: FixedLine[]; extras: Extras }) {
  const { member, status } = dayPerson
  const { meal, macros, shakeRow, rows, eaten } = addedBits(entry, dayPerson, extras)
  const notEaten = notEatenOf(dayPerson, entry, extras)
  if (notEaten) return <NotEatenPanel dayPerson={dayPerson} status={notEaten} extras={extras} />
  const before = beforeOf(entry, dayPerson, extras)
  return (
    <div className={panelClass(extras.tinted)}>
      <PanelHeader dayPerson={dayPerson} macros={macros} />
      {isAway(dayPerson, entry) ? (
        <AwayNote noPlan={isNoPlanDay(dayPerson, extras.view.menu)} finished={extras.tinted} />
      ) : meal && macros ? (
        <>
          {isDropped(dayPerson, entry.meal) && <DroppedNote />}
          {meal.mains.map((main) => (
            <MainRow key={main.ingredientId} main={main} eaten={eaten?.[main.ingredientId]} before={before?.get(lineKeyOf(main))} />
          ))}
          {shakeRow}
          {fixed && <FixedSummary lines={fixed} />}
          {rows}
          <MacrosLine macros={macros} />
        </>
      ) : (
        <>
          <MissingTarget member={member} status={status} />
          {fixed && <FixedSummary lines={fixed} />}
        </>
      )}
    </div>
  )
}

// Quién come qué, cuando no todos comen lo mismo.
function WhoEatsWhat({ groups }: { groups: MealGroup[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {groups.flatMap(({ entry, people }) =>
        people.map(({ member, person }) => (
          <li key={member.userId} className="text-body break-words">
            <PersonDot name={member.displayName} person={person} />
            <span>: {entry.option?.name}</span>
          </li>
        )),
      )}
    </ul>
  )
}

const unscaledNames = (entry: MenuEntry, catalog: Catalog): string[] =>
  (entry.option?.items ?? []).flatMap((item) => (item.mainRole && item.foodId ? (catalog.foods.get(item.foodId)?.name ?? []) : []))

function fixedText(line: FixedLine): string {
  if (line.amount === null) {
    return line.estimatedG === null ? `${line.foodName} · a gusto` : `${line.foodName} · a gusto (cuenta ≈ ${line.estimatedG} g, estimado)`
  }
  return `${line.foodName} ${quantityText(line.amount, line.unitName)}`
}

// «Por persona: …» con lo de cada ración y «Para varios días: …» con lo de la tanda.
function FixedSummary({ lines }: { lines: FixedLine[] }) {
  const counted = lines.filter((line) => line.amount !== null)
  const batch = counted.filter((line) => line.basis === 'batch')
  const perServing = counted.filter((line) => line.basis !== 'batch')
  if (counted.length === 0) return null
  return (
    <p className="text-label font-normal text-muted-foreground">
      {perServing.length > 0 && <>Por persona: {perServing.map(fixedText).join(' · ')}</>}
      {perServing.length > 0 && batch.length > 0 && ' · '}
      {batch.length > 0 && <>Para varios días: {batch.map(fixedText).join(' · ')}</>}
    </p>
  )
}

// ¿Ha confirmado cada persona de la casa lo suyo?
const isComplete = (confirmation: Confirmation | undefined, people: DayPerson[]): boolean =>
  confirmation !== undefined &&
  people.every((item) => confirmation.logs.some((log) => log.userId === item.member.userId))

type MealCardProps = {
  entry: MenuEntry
  // Menú de la casa del día: de ahí sale la parte del objetivo de una comida libre.
  menu: MenuEntry[]
  // Quienes se ven: en «Mi día», solo quien mira.
  people: DayPerson[]
  mine: boolean
  scope: DayScope
  catalog: Catalog
  isNow: boolean
  date: string
  notices: StockNotice[]
  // «¿Se acabó?» de los envases abiertos de los que queda poco.
  finishPack: FinishPack
  // Hora de esta comida según el horario de quien mira (HH:MM).
  // Horario de quien mira: la hora que se pinta y desde cuándo puede confirmar (pendingMeals.ts).
  times: MealTimes
  householdId: string
  now: Date
  confirmation: Confirmation | undefined
  // Se cambió lo confirmado (deshacer, marcar una libre…): «Hoy» recarga el día.
  onChanged: () => void
  // Plegada o desplegada: lo decide «Hoy» (la de «Ahora» y la pedida en la dirección empiezan abiertas).
  open: boolean
  onToggle: () => void
  // Para «Cambiar desayuno» (fase 33); sin ella la tarjeta no ofrece cambiar.
  rotation?: { batches: CookingBatch[]; perPerson: boolean; userId: string }
  // La tarjeta marcada «Ahora»: a ella se desplaza «Hoy» al abrirse.
  ref?: Ref<HTMLElement>
  // El día entero y todas sus confirmaciones: de ahí salen el aviso de proteína baja y «Añadir batido» (fase 36 C).
  view: DayView
  dayConfirmations: Confirmation[]
  // Lo añadido o quitado de una comida, o confirmarla: «Hoy» lo enseña con «Deshacer».
  onNotice: (notice: AdditionNotice) => void
  // Aligerar un exceso (issue 108): de quién es la compensación y cómo deshacerla.
  light?: Lightened
  // Batidos marcados «Tomado» desde la notificación (shakeMarkKey).
  takenShakes?: ReadonlySet<string>
  // Recién confirmada (issue 109): si queda terminada, cae la tapa encima y, bajo ella (`cover`), sigue abierta.
  celebrating?: { phase: 'cover' | 'fold' | 'bars'; onEnd: () => void }
}

// Componente de firma «Comida»: la hora, el plato y, lado a lado, lo que le toca a cada persona.
export function MealCard({
  entry,
  menu,
  people,
  mine,
  scope,
  catalog,
  isNow,
  date,
  notices,
  finishPack,
  times,
  householdId,
  now,
  confirmation,
  onChanged,
  open: wanted,
  onToggle,
  rotation,
  ref,
  view,
  dayConfirmations,
  onNotice,
  light,
  takenShakes,
  celebrating,
}: MealCardProps) {
  const card = useRef<HTMLElement>(null)
  useImperativeHandle(ref, () => card.current as HTMLElement, [])
  const additions = useAdditions({ householdId, onChanged, onNotice })
  // El estado de la tarjeta (terminada o no) se sabe más abajo; las filas de cada persona lo reciben en `extras`.
  const dayExtras = { view, confirmations: dayConfirmations, date, now, additions, light, takenShakes }
  const cardId = `meal-${date}-${entry.meal}`
  const bodyId = `${cardId}-body`
  const label = `${MEAL_LABEL[entry.meal]} · ${timeText(mealTimeOf(times, entry.meal, date))}`
  // Quienes comen en casa, por opción. Si todos comen la misma, esa es la de la tarjeta aunque no sea la de la casa.
  const present = people.filter((item) => !isAway(item, entry))
  // Día sin plan (mejora 104): si todas las personas que se ven lo tienen así y nadie registró al final lo del
  // plan, la tarjeta va vacía: sin plato de la dieta, sin tachado y sin ficha. En «Casa» mixto manda quien
  // conserva el plan.
  const allNoPlan = !entry.isFree && people.length > 0 && people.every((item) => isNoPlanDay(item, menu))
  const atePlan =
    confirmation?.logs.some(
      (log) => people.some((item) => item.member.userId === log.userId) && (log.status === 'eaten' || log.status === 'adjusted'),
    ) ?? false
  const emptyNoPlan = allNoPlan && !atePlan
  const groups = optionGroups(entry, present)
  const mixed = groups.length > 1
  const shown = shownEntry(entry, present)
  // Una libre dice cómo fue si todos los que se ven la marcaron igual.
  const freeMarks = entry.isFree ? people.map((item) => freeMarkOf(confirmation, item.member.userId)) : []
  const dish = emptyNoPlan ? 'Sin plan' : entry.isFree ? freeMealTitle(freeMarks) : (shown.option?.name ?? 'Comida libre')
  const dishes = mixed
    ? groups.flatMap((group) =>
        group.people.map(({ member, person }) => ({
          userId: member.userId,
          name: member.displayName,
          person,
          dish: group.entry.option?.name ?? 'Comida libre',
        })),
      )
    : undefined
  const lines = fixedLines(shown, catalog)
  const scalable = people.some((item) => (item.portions?.meals[entry.meal]?.mains.length ?? 0) > 0)
  const hasDish = !emptyNoPlan && [shown, ...groups.map((group) => group.entry)].some(
    (eaten) => eaten.option?.items.some((item) => item.dishId !== null) ?? false,
  )
  const columns = people.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
  // Con alguien de la vista por confirmar, plegada no se da por hecha.
  const complete = isComplete(confirmation, people)
  const isShown = (userId: string) => people.some((item) => item.member.userId === userId)
  const done =
    complete && confirmation ? { ...confirmation, logs: confirmation.logs.filter((log) => isShown(log.userId)) } : undefined
  // En «Mi día», lo que se resolvió solo ya lo dice el pie: sin panel que repita que como fuera.
  const resolvedAway = mine && (done?.logs.every((log) => log.auto) ?? false)

  // Nadie de quienes se ven la comió: terminada, pero sin filas de lo que hizo cada uno.
  const skipped = done ? uneatenMark(done.logs, people) : null
  const uneaten = entry.isFree ? null : skipped
  // Confirmada por todos los que se ven: la tarjeta cambia de estado, no solo de texto. En una libre hace falta
  // que cada uno la haya marcado de verdad (tamaño o estimación): lo resuelto solo no la da por confirmada.
  const stamped =
    done !== undefined &&
    done.logs.length > 0 &&
    uneaten === null &&
    (!entry.isFree || done.logs.every((log) => !log.auto))
  const finished = stamped || uneaten !== null
  // Solo con la tapa: sin ella (fuera, o en «Casa» con alguien por confirmar) no hay nada que abrir y recoger.
  const covered = stamped && celebrating?.phase === 'cover'
  const open = wanted || covered
  useHeightTransition(card, `${open}|${scope}`)
  // Tocarla a mitad acaba el gesto y manda el toque.
  const toggle = () => {
    celebrating?.onEnd()
    // Lo que se ve abierto bajo la tapa ya está plegado para «Hoy»: acabar el gesto lo recoge.
    if (!covered) onToggle()
  }
  const extras: Extras = { ...dayExtras, tinted: finished }
  const shakers = people.filter((item) => item.portions?.shake?.meal === entry.meal && !shakeLeftOut(item, entry.meal, extras))
  // Sin registro real de quien se ve: confirmada, ya no se cambia. En «Casa» no se ofrece si todos comen una opción
  // propia: cambiar la de la casa no se vería.
  const canSwitch =
    !allNoPlan &&
    !people.some((item) => isDropped(item, entry.meal) || item.substituted?.includes(entry.meal)) &&
    rotates(entry.slot) &&
    !entry.isFree &&
    !mixed &&
    !resolvedAway &&
    // Sustituida por el batido, cambiar de opción no se vería.
    !people.some((item) => item.portions?.meals[entry.meal]?.replacedByShake) &&
    (rotation?.perPerson || shown.option?.id === entry.option?.id) &&
    !(confirmation?.logs.some((log) => isShown(log.userId) && !log.auto) ?? false)
  const confirmable = needsConfirmation(entry) && isConfirmable(date, entry.meal, now, times)
  const shownLogs = confirmation?.logs.filter((log) => isShown(log.userId)) ?? []
  const switching =
    rotation && shown.option && canSwitch
      ? { entry, shown: shown.option, defaultOption: rotationOption(entry.slot, entry.diet.startsOn, date), date, householdId, onChanged, ...rotation }
      : null
  // Qué comidas ofrecen acciones sin desplegarlas (issue 124): ni libres, ni ya resueltas, ni con platos distintos,
  // días sin plan o comidas quitadas.
  const quickCollapsed =
    !open &&
    !entry.isFree &&
    !finished &&
    !resolvedAway &&
    !mixed &&
    !people.some((item) => isNoPlanDay(item, menu) || isDropped(item, entry.meal))
  // En «Casa», con alguien por confirmar, quién lo ha hecho ya (lo que se resolvió o apuntó solo no cuenta).
  const confirmedBy =
    quickCollapsed && confirmable && !mine && people.some((item) => !shownLogs.some((log) => log.userId === item.member.userId))
      ? people.filter((item) =>
          shownLogs.some((log) => log.userId === item.member.userId && !log.auto && !log.autoConfirmed && log.status !== 'unrecorded'),
        )
      : []
  const actions = useConfirmedActions({
    householdId,
    date,
    meal: entry.meal,
    people,
    logs: shownLogs,
    allLogs: confirmation?.logs ?? [],
    mine,
    confirmable,
    // El aviso sale sin «Deshacer»: la comida vuelve a quedar pendiente, con «He comido esto».
    onUndone: (message) => {
      onNotice({ message })
      onChanged()
    },
  })

  // Una libre solo enseña aquí lo de quien tiene otro registro (la comida dejó de ser libre tras confirmarla): lo
  // marcado ligera o copiosa lo cuentan las píldoras.
  const otherPeople = people.filter((_, index) => freeMarks[index]?.kind === 'other')
  const otherConfirmation =
    confirmation && otherPeople.length > 0
      ? { ...confirmation, logs: confirmation.logs.filter((log) => otherPeople.some((item) => item.member.userId === log.userId)) }
      : undefined

  // Confirmada sin comer el plato del plan (otra cosa o fuera con registro): el plato va tachado, solo donde nadie lo comió.
  const notPlanned = (userId: string): boolean =>
    shownLogs.some((log) => log.userId === userId && (log.status === 'other' || log.status === 'away'))
  // Sin comer el plato, el plan no se enseña: «Ver ficha» pasa al «⋯» de la cabecera.
  const headerActions: ConfirmedActions =
    uneaten && hasDish
      ? { ...actions, items: [...actions.items, { label: 'Ver ficha', srName: '', to: cookingCardPath(date, entry.meal, scope) }] }
      : actions
  // Nadie de quienes se ven comió el plato (incluida «otra cosa»): las filas de arriba ya lo cuentan, sin paneles.
  const nobodyAtePlan = people.length > 0 && people.every((item) => notEatenOf(item, entry, extras) !== null)
  const struckDish = !emptyNoPlan && stamped && !entry.isFree && people.every((item) => notPlanned(item.member.userId))

  const cardClass = cn(
    'relative flex scroll-mb-24 scroll-mt-[calc(var(--notice-top)+68px)] flex-col gap-2.5 rounded-card p-3.5',
    finished ? 'bg-secondary dark:ring-1 dark:ring-border' : 'bg-card dark:ring-1 dark:ring-border',
    // Terminada va sin sombra; solo el anillo de «Ahora» se conserva.
    isNow ? 'shadow-ahora' : finished ? 'shadow-none' : 'shadow-recipiente',
  )

  const shakeBadges = shakers.map((item) => (
    <Badge key={item.member.userId} className={cn(finished && 'bg-card')}>
      <GlassWater strokeWidth={1.9} aria-hidden />
      Batido · {item.member.displayName}
    </Badge>
  ))

  const unmarked = (
    <UnmarkedShakes
      view={view}
      people={people}
      mine={mine}
      tinted={finished}
      meal={entry.meal}
      confirmations={dayConfirmations}
      date={date}
      now={now}
      additions={additions}
    />
  )
  // Abierta y aún por terminar, el nombre del plato está en el cuerpo: el batido sin marcar va debajo de él.
  const unmarkedInBody = open && !finished

  return (
    <article ref={card} id={cardId} aria-current={isNow ? 'time' : undefined} className={cardClass}>
      {celebrating && stamped && <ConfirmLid />}
      <MealToggle
        expanded={open}
        label={label}
        isNow={isNow}
        dish={dish}
        dishes={entry.isFree ? undefined : dishes?.map((item) => ({ ...item, struck: stamped && notPlanned(item.userId) }))}
        uneaten={uneaten}
        // Con filas, ellas ya dicen «fuera de casa»: la etiqueta solo cuando no las hay.
        skipped={entry.isFree && !stamped ? skipped?.kind : undefined}
        struck={struckDish}
        missingBadge={confirmation ? missingBadgeText(confirmation.missing, catalog) : null}
        controls={bodyId}
        onToggle={toggle}
        confirmed={stamped}
        confirmedBy={confirmedBy.map(({ member, person }) => ({ userId: member.userId, name: member.displayName, person }))}
        menu={finished && headerActions.items.length > 0 ? <ConfirmedMenu actions={headerActions} /> : undefined}
      />
      {uneaten && actions.undo}
      {stamped && (
        <>
          <ConfirmedRows
            people={people}
            logs={shownLogs}
            dishes={dishes && new Map(dishes.map((item) => [item.userId, item.dish]))}
            expanded={open}
          />
          {actions.undo}
        </>
      )}
      {!unmarkedInBody && unmarked}
      {quickCollapsed && (
        <CollapsedActions
          entry={entry}
          menu={menu}
          people={people}
          mine={mine}
          catalog={catalog}
          date={date}
          now={now}
          times={times}
          confirmation={confirmation}
          quick={{ householdId, view, onNotice, onChanged }}
          switching={switching}
        />
      )}
      {open && (
        <div id={bodyId} className="flex flex-col gap-2.5">
          {shakers.length > 0 && <div className="flex flex-wrap gap-1.5">{shakeBadges}</div>}
          {!finished && <h2 className="text-title text-balance">{emptyNoPlan || entry.isFree ? dish : (shown.option?.name ?? 'Comida libre')}</h2>}
          {unmarkedInBody && unmarked}
          <LightenedBar
            people={people.filter((item) => item.lightened?.includes(entry.meal))}
            named={people.length > 1}
            meal={entry.meal}
            light={light}
          />
          <ThawedLeftover people={people} meal={entry.meal} light={light} />
          {switching && <MealSwitch {...switching} />}
          {/* Confirmada, quién comió qué ya se lee en las filas. */}
          {mixed && !finished && <WhoEatsWhat groups={groups} />}
          {/* Sin comer no se gasta nada: los avisos de stock son de la casa y viven en «Pendientes». */}
          {/* De un día pasado, igual que ya confirmada: «usa el abierto» era para antes de cocinar. */}
          {!uneaten && <StockNotices
              notices={complete || date < todayISO(now) ? afterMealNotices(notices) : notices}
              finish={finishPack}
              onCard={finished}
              className={cn(MEAL_NOTICE_CLASS, 'py-0')}
              inMeal
            />}
          {date >= todayISO(now) &&
            people
              // Con la propuesta de aligerar delante, su proteína espera (ver `shownWarnings`).
              .filter((item) => !(light?.userId === item.member.userId && light.actions.offer))
              .map((item) => (
              <ProteinLowCard
                key={item.member.userId}
                view={view}
                person={item}
                meal={entry.meal}
                confirmations={dayConfirmations}
                date={date}
                now={now}
                additions={additions}
              />
            ))}
          {entry.isFree ? (
            <>
              {!finished && (
                <p className="text-body text-muted-foreground">Come lo que quieras: esta comida no cuenta en el reparto.</p>
              )}
              <FreeMealSizes
                entry={entry}
                menu={menu}
                people={people}
                mine={mine}
                confirmation={confirmation}
                date={date}
                now={now}
                times={times}
                householdId={householdId}
                onChanged={onChanged}
                summaryShown={stamped}
              />
            </>
          ) : resolvedAway || uneaten || nobodyAtePlan ? null : (
            <>
              {scalable || mixed ? (
                <div className={cn('grid gap-2', columns)}>
                  {people.map((item) => (
                    <PersonPanel
                      key={item.member.userId}
                      entry={entry}
                      dayPerson={item}
                      extras={extras}
                      fixed={
                        mixed
                          ? fixedLines(item.menu.find((own) => own.meal === entry.meal) ?? entry, catalog)
                          : undefined
                      }
                    />
                  ))}
                </div>
              ) : (
                <FixedMeal entry={entry} lines={emptyNoPlan ? [] : lines} unscaled={emptyNoPlan ? [] : unscaledNames(shown, catalog)} people={people} columns={columns} extras={extras} />
              )}
              {scalable && !mixed && !emptyNoPlan && <FixedSummary lines={lines} />}
            </>
          )}
          <InsteadOf people={people} meal={entry.meal} light={light} />
          {hasDish && !uneaten && (
            <Button asChild variant="outline" className="w-full">
              <Link to={cookingCardPath(date, entry.meal, scope)}>
                <CookingPot strokeWidth={1.9} aria-hidden />
                Ver ficha
              </Link>
            </Button>
          )}
          {(!entry.isFree || otherPeople.length > 0) && (
            <MealConfirmation
              // Sin comer, el «⋯» y la pregunta de deshacer ya van en la cabecera.
              actions={uneaten ? { ...actions, items: [], undo: null } : actions}
              // «Sin registrar» y «saltada» no tienen más que contar; «fuera» sí (el tamaño, o que estaba planificado).
              namedAbove={uneaten !== null}
              showSummary={!stamped && uneaten?.kind !== 'unrecorded' && uneaten?.kind !== 'skipped'}
              entry={entry}
              menu={menu}
              quick={{ householdId, view, onNotice, onChanged }}
              people={entry.isFree ? otherPeople : people}
              mine={mine}
              catalog={catalog}
              date={date}
              now={now}
              times={times}
              confirmation={entry.isFree ? otherConfirmation : confirmation}
            />
          )}
        </div>
      )}
    </article>
  )
}

// Comida sin principales: lo fijo se lista una vez y cada persona ve sus kcal.
function FixedMeal({
  entry,
  lines,
  unscaled,
  people,
  columns,
  extras,
}: {
  entry: MenuEntry
  lines: FixedLine[]
  // Alimentos sueltos con papel: sin objetivo nadie tiene sus gramos, pero siguen siendo parte de la comida.
  unscaled: string[]
  people: DayPerson[]
  columns: string
  extras: Extras
}) {
  const text = [...lines.map(fixedText), ...unscaled]
  return (
    <>
      {text.length > 0 && <p className="text-body">{text.join(' · ')}</p>}
      <div className={cn('grid gap-2', columns)}>
        {people.map((dayPerson) => (
          <FixedPanel key={dayPerson.member.userId} entry={entry} dayPerson={dayPerson} extras={extras} />
        ))}
      </div>
    </>
  )
}

function FixedPanel({ entry, dayPerson, extras }: { entry: MenuEntry; dayPerson: DayPerson; extras: Extras }) {
  const { member, status } = dayPerson
  const { meal, macros, shakeRow, rows } = addedBits(entry, dayPerson, extras)
  const notEaten = notEatenOf(dayPerson, entry, extras)
  if (notEaten) return <NotEatenPanel dayPerson={dayPerson} status={notEaten} extras={extras} />
  return (
    <div className={panelClass(extras.tinted)}>
      <PanelHeader dayPerson={dayPerson} macros={macros} />
      {isAway(dayPerson, entry) ? (
        <AwayNote noPlan={isNoPlanDay(dayPerson, extras.view.menu)} finished={extras.tinted} />
      ) : meal && macros ? (
        <>
          {isDropped(dayPerson, entry.meal) && <DroppedNote />}
          {shakeRow}
          {rows}
          <MacrosLine macros={macros} />
        </>
      ) : (
        <MissingTarget member={member} status={status} />
      )}
    </div>
  )
}
