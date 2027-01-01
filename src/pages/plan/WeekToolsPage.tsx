import { CalendarRange, CalendarSync, Copy, Repeat } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { FloatingNotice } from '@/components/FloatingNotice'
import { FoldSection } from '@/components/FoldSection'
import { WeekToolsSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { formatWeekRange, mondayOf, todayISO } from '@/lib/dates'
import type { RotationWeek } from '@/lib/dietLabels'
import { dietsWithPlanRecords, eligibleDiets } from '@/lib/dietWeekImpact'
import { rotationWeekOn, setDietWeek, type DietSummary } from '@/lib/diets'
import { loadPlanWeek, type PlanPerson, type PlanWeek } from '@/lib/planWeek'
import { awayRuns, entriesOn, plannedMealsOn } from '@/lib/planAway'
import type { PlanAway } from '@/lib/planResolve'
import { savePlan } from '@/lib/plan'
import { batchMealsBrokenBy, type ChoiceChange } from '@/lib/planBatches'
import { copyWeekChoices, withoutDoneMeals } from '@/lib/planCopy'
import { isConfirmedByAll } from '@/lib/planDone'
import { OPEN_PARAM, planPath, type WeekTool } from '@/routes/paths'
import { AwayRange, type MarkedAway } from './AwayRange'
import { AwayRules } from './AwayRules'
import { CopyWeek } from './CopyWeek'
import { DietWeekPicker } from './DietWeekPicker'
import { mondayFromParam } from './mondayFromParam'
import { PlanLoadError } from './PlanLoadError'
import { leftBatchesText } from './planText'
import { MarkedAwayList } from './MarkedAwayList'
import { removeAbsence, restoreAbsence, RESTORED_TEXT } from './removeAbsence'

const NOTHING_TO_COPY = 'No había nada que copiar.'
const KEPT_TODAY = 'Lo de hoy ya confirmado no cambia.'
const TOOLS: WeekTool[] = ['fuera', 'reglas', 'rotacion', 'copiar']
const toolFrom = (param: string | null): WeekTool | null => TOOLS.find((tool) => tool === param) ?? null

// Lo que se hace con una semana entera: ausencias de varios días y semanales, la semana de la dieta y copiar otra.
// Cada herramienta va plegada; la que indica ?abrir= llega abierta y nada se recuerda entre visitas.
export function WeekToolsPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [params] = useSearchParams()
  const monday = mondayFromParam(params.get('semana'))
  const [week, setWeek] = useState<PlanWeek | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloads, setReloads] = useState(0)
  const [openTools, setOpenTools] = useState<WeekTool[]>(() => {
    const first = toolFrom(params.get(OPEN_PARAM))
    return first ? [first] : []
  })
  const [working, setWorking] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)
  // El «hecho» de copiar y de la rotación: un solo aviso flotante; los errores se quedan en su herramienta.
  const [notice, setNotice] = useState<string | null>(null)
  const [undoCopy, setUndoCopy] = useState<{ previous: ChoiceChange[]; dropped: number } | null>(null)
  const [undoRemoval, setUndoRemoval] = useState<PlanAway[] | null>(null)
  const [awayError, setAwayError] = useState<string | null>(null)
  const navigate = useNavigate()
  const [weekError, setWeekError] = useState<string | null>(null)
  const reloadWaiters = useRef<(() => void)[]>([])

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    loadPlanWeek(householdId, monday).then(({ data, error }) => {
      if (ignore) return
      setLoadError(error?.message ?? null)
      if (data) setWeek(data)
      reloadWaiters.current.splice(0).forEach((done) => done())
    })
    return () => {
      ignore = true
    }
  }, [householdId, monday, reloads])

  const reload = useCallback(() => {
    setLoadError(null)
    setReloads((count) => count + 1)
  }, [])
  // Recarga la semana (descarta las cargas en vuelo, que pueden ser de antes de guardar) y avisa al llegar.
  const reloadAndWait = () =>
    new Promise<void>((resolve) => {
      reloadWaiters.current.push(resolve)
      reload()
    })

  const toggle = (tool: WeekTool) =>
    setOpenTools((now) => (now.includes(tool) ? now.filter((other) => other !== tool) : [...now, tool]))

  const current = week?.monday === monday ? week : null
  const subtitle = formatWeekRange(monday)

  const header = (
    <>
      <BackLink to={planPath(monday)} label="Plan" />
      <PageHeader title="Semana" subtitle={<span className="tabular-nums">{subtitle}</span>} />
    </>
  )

  if (!householdId) return null
  if (!current) {
    return (
      <>
        {header}
        {loadError ? <PlanLoadError message={loadError} onRetry={reload} /> : <WeekToolsSkeleton />}
      </>
    )
  }

  const handleCopy = async (sourceMonday: string) => {
    if (working) return
    setWorking(true)
    setNotice(null)
    setUndoCopy(null)
    setUndoRemoval(null)
    setCopyError(null)
    const source = await loadPlanWeek(householdId, sourceMonday)
    if (!source.data) {
      setCopyError(source.error.message)
      setWorking(false)
      return
    }
    const userIds = current.people.map((person) => person.userId)
    const { changes, kept } = withoutDoneMeals(
      copyWeekChoices(source.data.days, current.days, todayISO()),
      current.days,
      (planned) => isConfirmedByAll(planned, userIds, current.confirmations ?? []),
    )
    if (changes.length === 0) {
      setNotice(kept ? KEPT_TODAY : NOTHING_TO_COPY)
      setWorking(false)
      return
    }
    const dropped = batchMealsBrokenBy(current.days, current.records.batches, changes)
    // Lo que había elegido la casa en cada comida reescrita (null = nada guardado), para «Deshacer».
    const previous = changes.map((change) => {
      const saved = current.records.choices.find((choice) => choice.date === change.date && choice.meal === change.meal)
      return { date: change.date, meal: change.meal, optionId: saved?.optionId ?? null, fromDate: saved?.fromDate }
    })
    const saved = await savePlan(householdId, changes, dropped)
    if (saved.error) setCopyError(saved.error.message)
    else {
      const copied = changes.length === 1 ? 'Copiada 1 elección.' : `Copiadas ${changes.length} elecciones.`
      setNotice(copied + (kept ? ` ${KEPT_TODAY}` : '') + leftBatchesText(dropped.length))
      setUndoCopy({ previous, dropped: dropped.length })
      reload()
    }
    setWorking(false)
  }

  const handleUndoCopy = async () => {
    if (!undoCopy) return
    setWorking(true)
    setNotice(null)
    setUndoCopy(null)
    setUndoRemoval(null)
    const { error } = await savePlan(householdId, undoCopy.previous, [])
    if (error) setCopyError(error.message)
    else {
      setNotice('Vuelve a como estaba.' + (undoCopy.dropped > 0 ? ' Las comidas que salieron de su tanda no vuelven a ella.' : ''))
      reload()
    }
    setWorking(false)
  }

  const handleDietWeek = async (diet: DietSummary, rotation: RotationWeek | null) => {
    if (working) return
    setWorking(true)
    setNotice(null)
    setUndoCopy(null)
    setUndoRemoval(null)
    setWeekError(null)
    const { error } = await setDietWeek(householdId, diet.id, monday, rotation)
    if (error) {
      setWeekError(error.message)
      setWorking(false)
      return
    }
    setNotice(
      rotation === null
        ? `«${diet.name}» vuelve a su orden normal.`
        : `A partir de la semana del ${formatWeekRange(monday)}, «${diet.name}» va por la semana ${rotation}.`,
    )
    // Se queda ocupado hasta tener la semana nueva: así el selector no vuelve a mostrar la vieja ni se envía dos veces.
    await reloadAndWait()
    setWorking(false)
  }

  const handleRemoveAway = async (person: PlanPerson, dates: string[]) => {
    if (working) return
    setWorking(true)
    setNotice(null)
    setUndoCopy(null)
    setUndoRemoval(null)
    setAwayError(null)
    const entries = entriesOn(current.manualAway ?? [], person.userId, dates)
    const result = await removeAbsence({ householdId, name: person.name, dates, entries })
    if (result.error !== null) setAwayError(result.error)
    else {
      setNotice(result.text)
      setUndoRemoval(entries)
    }
    // Ocupado hasta tener la lista nueva: el tramo quitado no se puede tocar otra vez.
    await reloadAndWait()
    setWorking(false)
  }

  const handleUndoRemoval = async () => {
    if (!undoRemoval) return
    setWorking(true)
    setNotice(null)
    setUndoRemoval(null)
    const { error } = await restoreAbsence(householdId, undoRemoval)
    if (error) setAwayError(error.message)
    else setNotice(RESTORED_TEXT)
    await reloadAndWait()
    setWorking(false)
  }

  // El plan, en el primer día marcado, con el bloque y «Deshacer».
  const handleMarked = (marked: MarkedAway) => {
    navigate(planPath(mondayOf(marked.from)), { state: { marked } })
  }

  const eligible = eligibleDiets(current.diets, monday)
  const rotationSummary = eligible.length === 1 ? `Va por la ${rotationWeekOn(eligible[0], monday)} de ${eligible[0].rotationWeeks}` : undefined
  const icon = (Icon: typeof Copy) => <Icon className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
  const fold = (tool: WeekTool) => ({ id: `week-${tool}`, open: openTools.includes(tool), onToggle: () => toggle(tool) })

  return (
    <>
      {header}
      {loadError && <PlanLoadError message={loadError} onRetry={reload} />}
      <div className="flex flex-col gap-3">
        <FoldSection {...fold('fuera')} icon={icon(CalendarRange)} title="Fuera varios días">
          <MarkedAwayList
            runs={awayRuns(current.manualAway ?? [], (date) => plannedMealsOn(current.diets, date))}
            people={current.people}
            today={todayISO()}
            busy={working}
            onRemove={(person, dates) => void handleRemoveAway(person, dates)}
          />
          {awayError && (
            <p role="alert" className="text-body text-destructive">
              {awayError}
            </p>
          )}
          <AwayRange open={openTools.includes('fuera')} householdId={householdId} people={current.people} onMarked={handleMarked} />
        </FoldSection>
        {auth.status === 'signedIn' && (
          <FoldSection {...fold('reglas')} icon={icon(Repeat)} title="Fuera cada semana">
            <AwayRules
              open={openTools.includes('reglas')}
              householdId={householdId}
              people={current.people}
              userId={auth.session.user.id}
              isAdmin={auth.membership?.role === 'admin'}
              onChanged={reload}
            />
          </FoldSection>
        )}
        {eligible.length > 0 && (
          <FoldSection {...fold('rotacion')} icon={icon(CalendarSync)} title="Semana de la dieta" summary={rotationSummary}>
            <DietWeekPicker
              open={openTools.includes('rotacion')}
              monday={monday}
              diets={current.diets}
              dietsWithRecords={dietsWithPlanRecords(current.days)}
              busy={working}
              error={weekError}
              onChange={handleDietWeek}
            />
          </FoldSection>
        )}
        <FoldSection {...fold('copiar')} icon={icon(Copy)} title="Copiar de otra semana">
          <CopyWeek monday={monday} busy={working} error={copyError} onCopy={handleCopy} />
        </FoldSection>
      </div>
      <FloatingNotice
        message={notice}
        onDismiss={() => {
          setNotice(null)
          setUndoCopy(null)
          setUndoRemoval(null)
        }}
        onUndo={undoCopy ? () => void handleUndoCopy() : undoRemoval ? () => void handleUndoRemoval() : undefined}
      />
    </>
  )
}
