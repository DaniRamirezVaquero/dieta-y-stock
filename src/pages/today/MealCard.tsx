import { CookingPot } from 'lucide-react'
import { useImperativeHandle, useRef, type Ref } from 'react'
import { Link } from 'react-router'
import { Appear } from '@/components/Appear'
import { SwapContent } from '@/components/SwapContent'
import { useHeightTransition } from '@/components/useHeightTransition'
import { Button } from '@/components/ui/button'
import { MEAL_LABEL } from '@/lib/dietLabels'
import { freeMarkOf, freeMealTitle } from '@/lib/freeMeal'
import { missingBadgeText, shownMissing } from '@/lib/mealConfirmationText'
import type { MealConfirmation as Confirmation, MealLog } from '@/lib/mealLogs'
import type { MenuEntry } from '@/lib/dayMenu'
import { fixedLines, type Catalog } from '@/lib/dayPortions'
import { changeLines, mealChanges } from '@/lib/foodExclusionsView'
import { isNoPlanDay, optionGroups, shownEntry } from '@/lib/dayView'
import { afterMealNotices, type StockNotice } from '@/lib/stockView'
import { todayISO } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { mealTimeOf, type MealTimes } from '@/lib/mealSchedule'
import { isConfirmable, needsConfirmation } from '@/lib/pendingMeals'
import { rotates, rotationOption } from '@/lib/planRotation'
import type { CookingBatch } from '@/lib/planResolve'
import { rebalance, type SwitchOrigin } from '@/lib/switchKcal'
import { cookingCardPath, type DayScope } from '@/routes/paths'
import { NowCardContext } from './cardActionContext'
import { CollapsedActions } from './CollapsedActions'
import { ConfirmLid } from './ConfirmLid'
import { ConfirmedMenu, useConfirmedActions } from './ConfirmedMeal'
import { eatsNothing, isDropped } from './compensationView'
import { fixedByPerson } from './fixedByPerson'
import { FixedSummary, sharedFixedText } from './FixedSummary'
import { FreeMealSizes } from './FreeMealSizes'
import { InsteadOf, ThawedLeftover, type Lightened } from './Lightened'
import { MealConfirmation } from './MealConfirmation'
import { MealNoticeBlock, type InfoNotice } from './MealNotices'
import { MealPanel, type PanelContext } from './MealPanel'
import { OpenedRow, PreparedRow } from './MealStockRows'
import { groupOpened, type OpenedGroup, type PreparedStock } from './mealStockGroups'
import { MealSwitch } from './MealSwitch'
import { MealToggle } from './MealToggle'
import { MissingNotice } from './MissingNotice'
import { ownSubstitution } from './ownSubstitution'
import { PersonRows } from './PersonRows'
import { atePlan, personMealState } from './personState'
import { ProteinLowCard } from './ProteinLowCard'
import { RebalanceLine } from './RebalanceLine'
import { UnmarkedShakes } from './ShakeActions'
import { useAdditions, type AdditionNotice } from './useAdditions'
import type { DayPerson, DayView } from './useDayPortions'
import type { FinishPack } from './useFinishPack'

// «8:00» en lugar de «08:00».
const timeText = (time: string) => time.replace(/^0/, '')

const unscaledNames = (entry: MenuEntry, catalog: Catalog): string[] =>
  (entry.option?.items ?? []).flatMap((item) => (item.mainRole && item.foodId ? (catalog.foods.get(item.foodId)?.name ?? []) : []))

const hasDishIn = (entry: MenuEntry): boolean => entry.option?.items.some((item) => item.dishId !== null) ?? false

// Nadie de quienes se ven la comió ni tiene nada que contar de ella: todos fuera, sin registrar o saltada.
const allUneaten = (logs: MealLog[]): boolean =>
  ['away', 'unrecorded', 'skipped'].includes(logs[0]?.status) && logs.every((log) => log.status === logs[0].status)

type MealCardProps = {
  // Vuelve de estar quitada estando a la vista (issue 461).
  restored?: boolean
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
  // La opción de antes de cambiar (issue 303) y cómo apuntarla.
  origin?: SwitchOrigin
  onSwitch?: (origin: SwitchOrigin) => void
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
  celebrating?: { phase: 'arrive' | 'cover' | 'fold' | 'bars'; onEnd: () => void }
}

// Componente de firma «Comida»: la hora, el plato y, un panel debajo de otro, lo que le toca a cada persona.
export function MealCard({
  restored = false,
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
  origin,
  onSwitch,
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
  const cardId = `meal-${date}-${entry.meal}`
  const bodyId = `${cardId}-body`
  const label = `${MEAL_LABEL[entry.meal]} · ${timeText(mealTimeOf(times, entry.meal, date))}`
  // Quienes comen en casa, por opción. Si todos comen la misma, esa es la de la tarjeta aunque no sea la de la casa.
  // Quien la tiene quitada no come otro plato: no cuenta.
  const present = people.filter((item) => !item.awayMeals.includes(entry.meal) && !eatsNothing(item, entry.meal))
  const isShown = (userId: string) => people.some((item) => item.member.userId === userId)
  const shownLogs = confirmation?.logs.filter((log) => isShown(log.userId)) ?? []
  const logOf = (item: DayPerson) => shownLogs.find((log) => log.userId === item.member.userId)
  // Día sin plan (mejora 104): si todas las personas que se ven lo tienen así y nadie registró al final lo del
  // plan, la tarjeta va vacía: sin plato de la dieta, sin tachado y sin ficha. En «Casa» mixto manda quien
  // conserva el plan.
  const allNoPlan = !entry.isFree && people.length > 0 && people.every((item) => isNoPlanDay(item, menu))
  const emptyNoPlan = allNoPlan && !shownLogs.some(atePlan)
  const groups = optionGroups(entry, present)
  const mixed = !entry.isFree && groups.length > 1
  const shown = shownEntry(entry, present)
  // Una libre dice cómo fue si todos los que se ven la marcaron igual.
  const freeMarks = entry.isFree ? people.map((item) => freeMarkOf(confirmation, item.member.userId)) : []
  const dish = emptyNoPlan ? 'Sin plan' : entry.isFree ? freeMealTitle(freeMarks) : (shown.option?.name ?? 'Comida libre')
  const ownEntry = (item: DayPerson) => item.menu.find((own) => own.meal === entry.meal) ?? entry
  const hasDish = !emptyNoPlan && [shown, ...groups.map((group) => group.entry)].some(hasDishIn)

  // Terminada: cada persona que se ve tiene registro, o no tiene nada que confirmar.
  const finished = shownLogs.length > 0 && people.every((item) => logOf(item) || eatsNothing(item, entry.meal))
  // La tapa de recién confirmada. En una libre hace falta que cada uno la haya marcado de verdad.
  const stamped = finished && (entry.isFree ? shownLogs.every((log) => !log.auto) : !allUneaten(shownLogs))
  const missing = shownMissing(confirmation?.missing ?? [], shownLogs)
  // Sin comer el plato, ni se enseña su ficha suelta ni sus avisos de stock.
  const nobodyAte = finished && !entry.isFree && !shownLogs.some(atePlan)
  const dishOf = (item: DayPerson) => {
    const name = ownEntry(item).option?.name ?? 'Comida libre'
    // Plato a plato: tachado solo si nadie de quienes se ven comió ese.
    const eaten = people.some((other) => atePlan(logOf(other)) && ownEntry(other).option?.name === name)
    return { name, struck: finished && !eaten }
  }

  // Solo con la tapa: sin ella (fuera, o en «Casa» con alguien por confirmar) no hay nada que abrir y recoger.
  const covered = stamped && (celebrating?.phase === 'arrive' || celebrating?.phase === 'cover')
  const open = wanted || covered
  useHeightTransition(card, `${open}|${scope}`)
  // Tocarla a mitad acaba el gesto y manda el toque.
  const toggle = () => {
    celebrating?.onEnd()
    // Lo que se ve abierto bajo la tapa ya está plegado para «Hoy»: acabar el gesto lo recoge.
    if (!covered) onToggle()
  }
  // En «Mi día», lo que se resolvió solo ya no ofrece cambiar de opción.
  const resolvedAway = mine && finished && shownLogs.every((log) => log.auto)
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
    !shownLogs.some((log) => !log.auto)
  const confirmable = needsConfirmation(entry) && isConfirmable(date, entry.meal, now, times)
  const switching =
    rotation && shown.option && canSwitch
      ? { entry, shown: shown.option, defaultOption: rotationOption(entry.slot, entry.diet.startsOn, date), date, householdId, onChanged, view, people, onSwitch, ...rotation }
      : null
  const moved = origin ? rebalance(view, dayConfirmations, date, entry.meal, origin, people) : []
  const rebalanceLine = <RebalanceLine lines={moved} named={!mine && view.people.length > 1} />
  // Qué comidas ofrecen acciones sin desplegarlas (issue 124): ni libres, ni ya resueltas, ni con platos distintos,
  // días sin plan o comidas quitadas.
  const quickCollapsed =
    !open &&
    !entry.isFree &&
    !finished &&
    !mixed &&
    !people.some((item) => isNoPlanDay(item, menu) || isDropped(item, entry.meal))
  const actions = useConfirmedActions({
    householdId,
    date,
    meal: entry.meal,
    people,
    logs: shownLogs,
    allLogs: confirmation?.logs ?? [],
    mine,
    confirmable,
    free: entry.isFree,
    // El aviso sale sin «Deshacer»: la comida vuelve a quedar pendiente, con «He comido esto».
    onUndone: (message) => {
      onNotice({ message })
      onChanged()
    },
  })

  // Plegada, los círculos solo salen si hay algo que decir; entonces salen los de todos los que se ven.
  const worthSaying = (item: DayPerson) =>
    logOf(item) !== undefined ||
    eatsNothing(item, entry.meal) ||
    item.awayMeals.includes(entry.meal) ||
    item.lightened?.includes(entry.meal) === true ||
    item.substituted?.includes(entry.meal) === true
  const showRows = !(emptyNoPlan && shownLogs.length === 0) && (mixed || people.some(worthSaying))
  const rows = people.map((item) => ({
    userId: item.member.userId,
    name: item.member.displayName,
    person: item.person,
    state: personMealState({ person: item, entry, menu, log: logOf(item), first: mine }),
    ...(mixed && !eatsNothing(item, entry.meal) ? { dish: dishOf(item).name, struck: dishOf(item).struck } : {}),
  }))

  const context: PanelContext = {
    view,
    confirmations: dayConfirmations,
    date,
    now,
    additions,
    light,
    takenShakes,
    tinted: finished,
    mine,
  }
  const cardClass = cn(
    'relative flex scroll-mb-24 scroll-mt-[calc(var(--notice-top)+68px)] flex-col gap-2.5 rounded-card p-3.5',
    finished ? 'bg-secondary dark:ring-1 dark:ring-border' : 'bg-card dark:ring-1 dark:ring-border',
    // Terminada va sin sombra; solo el anillo de «Ahora» se conserva.
    isNow ? 'shadow-ahora' : finished ? 'shadow-none' : 'shadow-recipiente',
    restored && 'transition-colors duration-300 ease-out starting:bg-secondary motion-reduce:transition-none',
  )
  const unmarked = (
    <UnmarkedShakes
      view={view}
      people={people}
      mine={mine}
      meal={entry.meal}
      confirmations={dayConfirmations}
      date={date}
      now={now}
      additions={additions}
    />
  )
  // Lo fijo solo se lista aquí cuando no hay ficha donde leerlo (desayunos y meriendas).
  // Con plato la receta está en la ficha: aquí solo lo que no comen todos (issue 244).
  const fixed =
    !mixed && !emptyNoPlan && !nobodyAte
      ? fixedByPerson(shown, present, catalog).filter((line) => !hasDishIn(shown) || line.only !== undefined)
      : []
  const scalable = people.some((item) => (item.portions?.meals[entry.meal]?.mains.length ?? 0) > 0)
  const fixedList =
    !scalable && !mixed && !emptyNoPlan && !nobodyAte && !hasDishIn(shown)
      ? [...fixed.map(sharedFixedText), ...unscaledNames(shown, catalog)]
      : []
  // En «Mi día», plegada: que el nombre del plato no haga pensar que le toca lo que no come.
  const myChanges =
    mine && !open && !finished && !emptyNoPlan && !entry.isFree && present.length === 1
      ? changeLines(mealChanges(view, present[0].member.userId, entry.meal))
      : []

  // Avisos del pie de la tarjeta abierta. Sin comer no se gasta nada: los de stock son de la casa y viven en
  // «Pendientes». De un día pasado, igual que ya confirmada: «usa el abierto» era para antes de cocinar.
  const stockNotices = nobodyAte ? [] : finished || date < todayISO(now) ? afterMealNotices(notices, finished) : notices
  const opened = groupOpened(stockNotices)
  const openedRow = (group: OpenedGroup) => (
    <OpenedRow
      key={group.key}
      group={group}
      finish={finishPack}
      eaten={finished}
      placed={opened.some((other) => other !== group && other.foodId === group.foodId)}
    />
  )
  const urgentOpened = opened.filter((group) => group.urgent)
  const info: InfoNotice[] = [
    ...opened
      .filter((group) => !group.urgent)
      .map((group) => ({ key: group.key, node: openedRow(group), opened: { location: group.location, count: group.items.length } })),
    ...stockNotices
      .filter((notice): notice is PreparedStock => notice.kind === 'prepared')
      .map((notice) => ({ key: `${notice.dishId}-${notice.location}`, node: <PreparedRow notice={notice} /> })),
    ...(ownSubstitution(people, entry.meal, light)
      ? [{ key: 'instead', node: <InsteadOf people={people} meal={entry.meal} light={light} /> }]
      : []),
    ...(missing.length > 0 ? [{ key: 'missing', node: <MissingNotice missing={missing} catalog={catalog} /> }] : []),
  ]
  // Con la propuesta de aligerar delante, su proteína espera (ver `shownWarnings`).
  const proteinPeople = date >= todayISO(now) ? people.filter((item) => !(light?.userId === item.member.userId && light.actions.offer)) : []
  const thawed = ownSubstitution(people, entry.meal, light)?.thawed.length ?? 0

  return (
    <NowCardContext value={isNow}>
      <article
        ref={card}
        id={cardId}
        aria-current={isNow ? 'time' : undefined}
        // Mientras dura el gesto de recién confirmada la tarjeta se va a recoger sola (el E2E espera a que acabe).
        data-celebrating={celebrating?.phase}
        className={cardClass}
      >
        {celebrating && celebrating.phase !== 'arrive' && stamped && <ConfirmLid />}
        {stamped && <span className="sr-only">Confirmada</span>}
        {/* Con la clave, al pasar de «Mi día» a «Casa» el título no se anima. */}
        <MealToggle
          key={scope}
          expanded={open}
          label={label}
          isNow={isNow}
          title={mixed ? null : dish}
          struck={nobodyAte && !emptyNoPlan}
          strikeMotion={restored ? 'out' : undefined}
          missingBadge={missingBadgeText(missing, catalog)}
          controls={bodyId}
          onToggle={toggle}
          menu={actions.items.length > 0 ? <ConfirmedMenu actions={actions} /> : undefined}
        />
        {actions.undo}
        {myChanges.map((line) => (
          <p key={line} className="text-label font-normal break-words text-muted-foreground">
            {line}
          </p>
        ))}
        {!open && (
          <Appear show={showRows} slow className="-mt-2.5" innerClassName="pt-2.5">
            <PersonRows rows={rows} mine={mine} />
          </Appear>
        )}
        {!open && <MealNoticeBlock>{unmarked}</MealNoticeBlock>}
        {quickCollapsed && (
          <CollapsedActions
            entry={entry}
            menu={menu}
            people={people}
            mine={mine}
            date={date}
            now={now}
            times={times}
            confirmation={confirmation}
            quick={{ householdId, view, onNotice, onChanged }}
            switching={switching}
          />
        )}
        {!open && rebalanceLine}
        {open && (
          <div id={bodyId} className="flex flex-col gap-2.5">
            {switching && <MealSwitch {...switching} />}
            <Appear show={fixedList.length > 0} slow className="-mt-2.5" innerClassName="pt-2.5">
              <SwapContent swapKey={fixedList.join(' · ')}>
                <p className="text-body break-words">{fixedList.join(' · ')}</p>
              </SwapContent>
            </Appear>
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
                  tinted={finished}
                  confirmed={stamped}
                />
              </>
            ) : emptyNoPlan && shownLogs.length === 0 ? null : (
              <div className="flex flex-col gap-2">
                {people.map((item) => (
                  <MealPanel
                    key={item.member.userId}
                    entry={entry}
                    dayPerson={item}
                    context={context}
                    paired={people.length > 1}
                    dish={mixed ? dishOf(item) : undefined}
                    fixed={mixed && !hasDishIn(ownEntry(item)) ? fixedLines(ownEntry(item), catalog) : undefined}
                  />
                ))}
              </div>
            )}
            {rebalanceLine}
            {scalable && (
              <SwapContent swapKey={fixed.map(sharedFixedText).join(' · ')}>
                <FixedSummary lines={fixed} />
              </SwapContent>
            )}
            {hasDish && !finished && (
              <Button asChild variant="outline" className="w-full">
                <Link to={cookingCardPath(date, entry.meal, scope)}>
                  <CookingPot strokeWidth={1.9} aria-hidden />
                  Ver ficha
                </Link>
              </Button>
            )}
            {!entry.isFree && (
              <MealConfirmation
                entry={entry}
                menu={menu}
                quick={{ householdId, view, onNotice, onChanged }}
                people={people}
                mine={mine}
                date={date}
                now={now}
                times={times}
                confirmation={confirmation}
              />
            )}
            <MealNoticeBlock info={info} hasUrgent={urgentOpened.length > 0 || thawed > 0}>
              {proteinPeople.map((item) => (
                <ProteinLowCard
                  key={item.member.userId}
                  view={view}
                  person={item}
                  meal={entry.meal}
                  confirmations={dayConfirmations}
                  date={date}
                  now={now}
                  additions={additions}
                  tinted={finished}
                  mine={mine}
                />
              ))}
              {unmarked}
              {urgentOpened.map(openedRow)}
              <ThawedLeftover people={people} meal={entry.meal} light={light} />
            </MealNoticeBlock>
          </div>
        )}
      </article>
    </NowCardContext>
  )
}
