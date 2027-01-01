import { Check, Pencil, TriangleAlert } from 'lucide-react'
import { Fragment, useState } from 'react'
import { Link } from 'react-router'
import { Appear } from '@/components/Appear'
import { AppearList } from '@/components/AppearList'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { MISSING_TEXT } from '@/components/TargetSummary'
import { backFrom } from '@/components/useBackTarget'
import { useCountUp } from '@/components/useCountUp'
import { todayISO } from '@/lib/dates'
import { mealWithArticle } from '@/lib/dietLabels'
import { formatDecimal } from '@/lib/decimal'
import { isByEye } from '@/lib/foods'
import { changeLines, lowerFirst, mealChanges } from '@/lib/foodExclusionsView'
import { additionsOf, eatenAdditions, leftShakeOut, shakeAdditionOf, shakeGramsIn, shakeLineKey, shakeTakenElsewhere } from '@/lib/mealAdditionsView'
import type { MenuEntry } from '@/lib/dayMenu'
import { shakeFallbackText, type FixedLine, type MainPortion, type ShakePortion } from '@/lib/dayPortions'
import { isNoPlanDay } from '@/lib/dayView'
import type { MealConfirmation } from '@/lib/mealLogs'
import { addMacros, macrosOfGrams, ZERO_MACROS, type Macros } from '@/lib/nutrition'
import { hasLog } from '@/lib/pendingMeals'
import { missingWithoutAddedShake, recalculatedDose } from '@/lib/proteinForecast'
import { shakeSwitch } from '@/lib/shakeChoices'
import { shakeMarkKey } from '@/lib/shakeMarks'
import { pendingShake } from '@/lib/shakeMove'
import { cn } from '@/lib/utils'
import { profilePath, ROUTES } from '@/routes/paths'
import { AddedRows, AddShakeButton, LoggedAddedRows, ShakeGlass } from './AddedRows'
import { eatsNothing, fromGramsOf, isDropped, lineKeyOf } from './compensationView'
import { FixedSummary } from './FixedSummary'
import { CountedKcal } from './KcalText'
import { BackToNormal, type Lightened } from './Lightened'
import { MacroParts } from './MacroParts'
import { PanelLines } from './PanelLines'
import { PanelShell } from './PanelShell'
import { personMealState } from './personState'
import { Quantity } from './Quantity'
import { MoveShakeButton } from './ShakeActions'
import { STRUCK } from './struck'
import { doseText, type useAdditions } from './useAdditions'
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
  const protein = useCountUp(macros.protein, { fromZero: false, ms: 300 })
  const carbs = useCountUp(macros.carbs, { fromZero: false, ms: 300 })
  const fat = useCountUp(macros.fat, { fromZero: false, ms: 300 })
  const parts: ReadonlyArray<[string, string, number]> = [
    ['P', 'proteína', protein],
    ['H', 'hidratos', carbs],
    ['G', 'grasa', fat],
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

// Por alimento y no por ingrediente: el que está en los dos platos no se vuelve a montar al cambiar (issue 460).
function rowKeys(mains: MainPortion[]): Array<[string, MainPortion]> {
  const seen = new Map<string, number>()
  return mains.map((main) => {
    const count = seen.get(main.foodId) ?? 0
    seen.set(main.foodId, count + 1)
    return [count === 0 ? main.foodId : `${main.foodId}#${count}`, main]
  })
}

// Una cantidad que cuenta hasta la nueva cuando cambia; mientras cuenta, en pasos enteros (o de cuartos).
function useCounted(value: number, step: number): number {
  const counted = useCountUp(value, { fromZero: false, ms: 300 })
  return counted === value ? value : Math.round(counted / step) * step
}

// Con la comida confirmada, la cantidad que se comió de verdad (`detail.mains`); si difiere del plan, se marca con un
// lápiz y el plan queda en el título y para lectores de pantalla.
// `before`: los gramos de antes de aligerar, solo los de quien mira.
function MainRow({ main, eaten, before }: { main: MainPortion; eaten?: number; before?: number }) {
  const changed = eaten !== undefined && Math.abs(eaten - main.grams) >= 0.05
  const targetUnits = changed && main.units !== null && main.grams > 0 ? (main.units * eaten) / main.grams : main.units
  const grams = useCounted(changed ? eaten : main.grams, 1)
  const countedUnits = useCounted(targetUnits ?? 0, 0.25)
  const units = targetUnits === null ? null : countedUnits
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
function ShakeRow({ shake, alone, note, swapItem }: { shake: Pick<ShakePortion, 'grams'>; alone?: boolean; note?: string; swapItem?: RowMenuItem | null }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 flex-1 items-center gap-1 text-body">
          <ShakeGlass />
          {alone ? 'Batido' : '+ Batido'}
        </span>
        {swapItem && <RowMenu name="Batido" label="Opciones de Batido" items={[swapItem]} />}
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
function addedBits(entry: MenuEntry, dayPerson: DayPerson, extras: PanelContext, shakeGrams: number, onSwitch: () => void) {
  const { view, confirmations, date, now, additions } = extras
  const { userId, displayName } = dayPerson.member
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
  // Issue 364: «⋯ › Sustituir la merienda» o «Comer también la merienda».
  const choice = open && !marked ? shakeSwitch(view, dayPerson, entry.meal, confirmations, date, todayISO(now)) : null
  const swapItem: RowMenuItem | null = choice && {
    label: `${choice.replacesMeal ? 'Sustituir' : 'Comer también'} ${mealWithArticle(entry.meal)} · ${doseText(choice.grams)}`,
    onSelect: () => {
      onSwitch()
      additions.switchShake({ name: displayName, meal: entry.meal, self: extras.mine }, choice, shakeAdditionOf(dayPerson), date, userId)
    },
  }
  const withAdditions = meal ? addMacros(meal.macros, dayPerson.addedMacros[entry.meal] ?? ZERO_MACROS) : null
  const whey = leftOut ? view.catalog.foods.get(leftOut.foodId) : undefined
  const planned = withAdditions && leftOut && whey ? addMacros(withAdditions, macrosOfGrams(whey, -leftOut.grams)) : withAdditions
  const macros = log?.macros && planned ? log.macros : planned
  const rows = open ? (
      <AddedRows person={dayPerson} meal={entry.meal} catalog={view.catalog} additions={additions} only="others" />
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
      <ShakeRow shake={{ grams: shakeGrams || comodin.grams }} alone={meal?.replacedByShake} note={fallbackNote} swapItem={swapItem} />
      {move}
    </>
  ) : taken > 0 ? (
    <ShakeRow shake={{ grams: taken }} alone={meal?.replacedByShake} />
  ) : open && hasShakeAdded ? (
    <AddedRows
      person={dayPerson}
      meal={entry.meal}
      catalog={view.catalog}
      additions={additions}
      only="shake"
      shakeAction={move}
      swapItem={swapItem}
      shakeGrams={shakeGrams || undefined}
      missingWithout={() => missingWithoutAddedShake(view, dayPerson, confirmations, date)}
      recalculate={(addition) => recalculatedDose(view, dayPerson, confirmations, date, addition)}
    />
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
  // Al confirmar cambia de qué filas se trata: sin animación.
  const shakeSlot = (
    <Appear key={open ? 'open' : 'logged'} show={shakeRow !== null} className="py-0!" innerClassName="py-[5px]">
      {shakeRow}
    </Appear>
  )
  const addShake = open ? (
    <AddShakeButton view={view} person={dayPerson} meal={entry.meal} confirmations={confirmations} date={date} now={now} additions={additions} mine={extras.mine} />
  ) : null
  return { meal, macros, shakeSlot, rows, addShake, eaten: log?.detail?.mains }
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
  // La dosis cuenta hasta la nueva (antes de los `return`: es un hook).
  const shakeGrams = Math.round(useCountUp(shakeGramsIn(dayPerson, entry.meal)?.grams ?? 0, { fromZero: false, ms: 300, jumpFromZero: true }))
  // El fallo es del hook de toda la tarjeta: solo lo enseña el panel donde se intentó cambiar o añadir el batido.
  const [tried, setTried] = useState(false)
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

  const { meal, macros, shakeSlot, rows, addShake, eaten } = addedBits(entry, dayPerson, context, shakeGrams, () => setTried(true))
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
      kcal={macros ? <CountedKcal kcal={macros.kcal} estimated={state.estimated} /> : undefined}
      hideText={paired && !mine && state.kind === 'pending'}
    >
      {!listed && dishLine}
      {isDropped(dayPerson, entry.meal) && <Muted>Quitada</Muted>}
      <PanelLines>
        {/* Sustituida por el batido, los alimentos se recogen a la vez que entra él. */}
        <Appear show={(meal?.mains.length ?? 0) > 0} className="py-0!">
          <PanelLines>
            <AppearList
              className="py-0!"
              innerClassName="py-[5px]"
              items={rowKeys(meal?.mains ?? []).map(([key, main]) => ({
                key,
                node: <MainRow main={main} eaten={eaten?.[main.ingredientId]} before={before?.get(lineKeyOf(main))} />,
              }))}
            />
          </PanelLines>
        </Appear>
        {meal && macros && shakeSlot}
        {meal && macros && rows}
      </PanelLines>
      {meal && macros ? (
        // El toque en «Añadir» o «Sustituir» también cuenta como intento.
        <div className="flex flex-col empty:hidden" onClickCapture={() => setTried(true)}>
          {addShake}
        </div>
      ) : (
        <MissingTarget member={member} status={status} />
      )}
      {tried && context.additions.error && (
        <p role="alert" className="text-body text-destructive">
          {context.additions.error}
        </p>
      )}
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
