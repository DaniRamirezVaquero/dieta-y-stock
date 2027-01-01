import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router'
import { Collapse } from '@/components/Collapse'
import { LeaveGuard } from '@/components/LeaveGuard'
import { BackLink } from '@/components/BackLink'
import { CheckboxRow } from '@/components/CheckboxRow'
import { PageHeader } from '@/components/PageHeader'
import { StickySaveBar } from '@/components/StickySaveBar'
import { PersonDot } from '@/components/PersonDot'
import { Ban, ChevronDown, MapPin, Shuffle, Utensils } from 'lucide-react'
import { Pills } from '@/components/Pills'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { ALREADY_CONFIRMED, NOT_FOUND } from '@/lib/catalogErrors'
import type { StorageLocation } from '@/lib/catalogLabels'
import { formatDayInline } from '@/lib/dates'
import { formatDecimal } from '@/lib/decimal'
import { foodKey } from '@/lib/foodNames'
import { roundToQuarter } from '@/lib/fractions'
import { GENERIC_FOODS, GENERIC_UNITS, groupOf } from '@/lib/genericFoods'
import { allocationText, stockPerLine } from '@/lib/mealAllocation'
import type { MenuEntry } from '@/lib/dayMenu'
import { fixedLines } from '@/lib/dayPortions'
import { eatingAtHome, isNoPlanDay, shownEntry } from '@/lib/dayView'
import { MEAL_LABEL } from '@/lib/dietLabels'
import type { BatchContext } from '@/lib/mealBatch'
import { confirmationConsumption } from '@/lib/mealConfirm'
import { logText, SIZE_TEXT } from '@/lib/mealConfirmationText'
import { MEAL_ORDER } from '@/lib/dietLabels'
import { consumptionProposal, freshKey, maxLineGrams, MAX_SERVINGS, mealUsage, type ProposalLine } from '@/lib/mealConsumption'
import { adjustMacros, byEyeRows } from '@/lib/mealByEye'
import { restItems, restKey, type RestItem } from '@/lib/mealRest'
import { buildMealDetail } from '@/lib/mealDetail'
import { packCount } from '@/lib/mealFinish'
import { byEyeKey, editStart, EYE_ROW_PREFIX, eyeRowKey, lineKey, mainKey, type ShakeStart } from '@/lib/mealEditState'
import { ateAtHome, intakeFor, plannedMealMacros, type MealExtra } from '@/lib/mealIntake'
import { confirmMeal, replaceMealConfirmation, type ConsumptionLine, type MealLog, type MealStatus } from '@/lib/mealLogs'
import { writtenGrams, type MainField } from '@/lib/mealMains'
import { amountText, fieldUnit, gramsFromText, lineAmount, personGrams, type FieldUnit } from '@/lib/mealUnits'
import { formatNumber, macrosOfGrams } from '@/lib/nutrition'
import { compensation, equivalentGrams, portionUnitOf, swapMacro, type SwapMacro } from '@/lib/mealSwap'
import { withArticle } from '@/lib/foodArticle'
import { leftShakeOut, shakeGramsIn, shakeLineKey, shakeLogged, shakeTakenElsewhere } from '@/lib/mealAdditionsView'
import { swapOptions } from '@/lib/mealSwapOptions'
import type { SearchOption } from '@/lib/optionSearch'
import { shakeDoseFor } from '@/lib/shakeDose'
import { defaultAddedGrams, hasOtherContent, invalidOtherName, otherChoices, otherConsumption, otherIntake } from '@/lib/mealOther'
import { quickFoodDraft, type Food } from '@/lib/foods'
import { QuickFoodForm } from '@/pages/catalog/QuickFoodForm'
import { useNewFood } from '@/pages/catalog/useNewFood'
import { moveStock, moveStockRefrozen } from '@/lib/stock'
import { ByEyeList } from './ByEyeList'
import { CardError } from './CardError'
import { useConfirmDraft } from './confirmDraft'
import { eatenStatus, summarizeRows, type CardRow, type CardSummary } from './cardSummary'
import type { FruitChoices } from './FruitChips'
import { freezable } from './freezable'
import { FreezeCard } from './FreezeCard'
import { lineLabels } from './lineLabels'
import { MainsEditor, type AddedRow, type EyeRow, type LooseRow } from './MainsEditor'
import { recallUnit, UnitMemoryScope } from './unitMemory'
import { shownAmount } from './useShownUnit'
import { OtherMealCard } from './OtherMealCard'
import { clearEstimate, draftFromLog, draftMacros, EMPTY_DRAFT, logEstimate, type EstimateDraft } from '@/lib/mealEstimateDraft'
import { clearDraft, draftKey, loadDraft, saveDraft, sweepDrafts } from '@/lib/mealEstimateStore'
import { EatOutEstimate } from './EatOutEstimate'
import { PersonPanel, type Choice, type PersonState } from './PersonPanel'
import { PlanStockCard, type PlanError, type ScrapAsk } from './PlanStockCard'
import { ReviewStock } from './ReviewStock'
import type { RowEdit } from './RowActions'
import { SwapFoodSheet } from './SwapFoodSheet'
import { useAuth } from '@/auth/useAuth'
import { ExclusionFlow } from '@/pages/exclusions/ExclusionFlow'
import { doseText } from './useAdditions'
import { foodOfLine, keepAnswered, useCulillos, type ScrapAnswer } from './useCulillos'
import type { DayPerson, DayView } from './useDayPortions'
import { useMains } from './useMains'
import { useOtherMeal } from './useOtherMeal'
import { useRowEdits } from './useRowEdits'
import { markConfirmed } from './justConfirmed'

// Quien se confirma desde «Mi día» con la casilla «también»: comió lo del plan.
const ATE_PLAN: PersonState = { choice: 'eaten', size: 'normal', estimate: EMPTY_DRAFT }

const FREEZE_PARTIAL = 'La comida ya está confirmada, pero no se ha podido congelar todo. Pulsa Guardar para reintentarlo.'
// Lo mismo para toda la casa, de un toque: las pastillas de cada persona sirven para la excepción.
const ALL_OPTIONS = [
  { value: 'eaten', label: 'Comido', icon: Utensils },
  { value: 'other', label: 'Otra cosa', icon: Shuffle },
  { value: 'away', label: 'Fuera', icon: MapPin },
  { value: 'skipped', label: 'Saltada', icon: Ban },
] as const
const NOTE = 'Es una orientación: manda la pauta de tu nutricionista.'
const PLACE_OPTIONS = [
  { value: 'fridge', label: 'Nevera' },
  { value: 'freezer', label: 'Congelador' },
] as const

// Cómo se enseña lo ya guardado al editarlo: «ajustada» no se elige, sale de cambiar una cantidad.
const CHOICE_OF_STATUS: Record<MealStatus, Choice> = {
  eaten: 'eaten',
  adjusted: 'eaten',
  other: 'other',
  away: 'away',
  // Una libre no llega a este formulario (`needsConfirmation`): se pone por ser exhaustivo.
  free: 'away',
  skipped: 'skipped',
  unrecorded: 'skipped',
}

// Con qué se abre la pantalla: «Fuera», «Otra cosa» o lo del plan («al final comí lo del plan», mejora 104) desde
// la tarjeta, lo guardado al editar. Quien está fuera según el plan en esa comida sigue en «Fuera»; en un día sin
// plan manda lo elegido en la tarjeta, sin pre-marcar fuera.
export type StartAs = 'away' | 'other' | 'skipped' | 'eaten' | null

// Cómo empieza el batido al editar: contado si se pide («Lo he tomado»), quitado si la comida se apuntó sin él.
// Sin batido en esta comida, o si ya constaba tomado, manda lo guardado.
function shakeStart(day: DayView, meal: MenuEntry['meal'], editing: MealLog | undefined, take: boolean): ShakeStart | undefined {
  const person = editing && day.people.find((item) => item.member.userId === editing.userId)
  const shake = person ? shakeGramsIn(person, meal) : null
  if (!editing || !shake || !(take || leftShakeOut(editing, shake.foodId))) return undefined
  return { key: shakeLineKey(shake.foodId, editing.userId), grams: shake.grams, taken: take }
}

function initialStates(
  people: DayPerson[],
  entry: MenuEntry,
  menu: MenuEntry[],
  date: string,
  startAs: StartAs,
  editing: MealLog | undefined,
  planless: boolean,
): Record<string, PersonState> {
  return Object.fromEntries(
    people.map((item): [string, PersonState] => {
      const { userId } = item.member
      // Lo escrito antes de ir a otra app (fase 50) vuelve con «Fuera» elegido.
      const stored = loadDraft(draftKey(userId, date, entry.meal))
      const own = editing?.userId === userId ? editing : undefined
      if (own) {
        const estimate = stored ?? draftFromLog(own)
        const saved = stored ? 'away' : CHOICE_OF_STATUS[own.status]
        // Sin plan de ese día no hay «lo del plan» que repetir: hay que decir qué fue.
        const choice: Choice = planless && saved === 'eaten' ? 'other' : saved
        return [userId, { choice, size: own.awaySize ?? 'normal', estimate }]
      }
      const noPlan = isNoPlanDay(item, menu)
      // Fuera en esta comida, sin ser un día sin plan: se resuelve como fuera y no se pisa desde la tarjeta.
      const planAway = item.awayMeals.includes(entry.meal) && !noPlan
      // «Saltada» desde la tarjeta: quien está fuera según el plan sigue fuera; en un día sin plan, saltada.
      if (startAs === 'skipped') {
        const choice: Choice = planAway ? 'away' : 'skipped'
        return [userId, { choice, size: 'normal', estimate: EMPTY_DRAFT }]
      }
      // Sin elección en la tarjeta, un día sin plan abre en «Otra cosa» sin rellenar: no se puede guardar sin
      // decir qué fue, así que nada queda pre-marcado como fuera, saltada o lo del plan.
      const choice: Choice = planAway
        ? 'away'
        : startAs !== null
          ? startAs
          : stored !== null
            ? 'away'
            : noPlan
              ? 'other'
              : 'eaten'
      return [userId, { choice, size: 'normal', estimate: stored ?? EMPTY_DRAFT }]
    }),
  )
}

const DEFAULT_ADDED_G = 100
const CHECK_AMOUNTS = 'Revisa las cantidades.'
const STALE_EDIT = 'Alguien deshizo esta comida mientras la editabas. Revisa cómo ha quedado y vuelve a apuntarla.'

// Los gramos de la propuesta que un campo se lleva al cambiarlo por otro alimento: la categoría manda el macro.
const roleOf = (food: Food) => (food.category === 'protein' ? 'main_protein' : food.category === 'carb' ? 'main_carb' : 'line')
const MACRO_TEXT: Record<SwapMacro, string> = { carbs: 'mismo hidrato', protein: 'misma proteína', kcal: 'mismas kcal' }
// «Igualar la proteína…» y «Misma proteína que…» (issue 303).
const MATCH_TEXT: Record<SwapMacro, { what: string; same: string }> = {
  carbs: { what: 'los hidratos', same: 'Mismos hidratos' },
  protein: { what: 'la proteína', same: 'Misma proteína' },
  kcal: { what: 'las kcal', same: 'Mismas kcal' },
}

// Qué cambia por qué: la hoja se abre desde una fila (`from`) o desde «Añadir».
type SwapTarget = {
  userId: string
  // Clave de la fila que se sustituye, y lo que se hace con ella al elegir.
  key?: string
  from?: { food: Food; grams: number }
  remove?: () => void
}

type FormProps = {
  householdId: string
  day: DayView
  entry: MenuEntry
  date: string
  batch: BatchContext | null
  startAs: StartAs
  // Se edita lo ya confirmado de esta persona (`confirmed` viene sin su registro).
  editing?: MealLog
  // Al editar, el batido sin marcar entra ya contado.
  takeShake?: boolean
  // Lo que ya está confirmado de esta comida: solo se pregunta por quien falta.
  confirmed: MealLog[]
  // Se pregunta solo por esta persona (?para=); null = por todas las que faltan.
  only: string | null
  // Esa persona es quien mira («Mi día»): puede confirmar a la vez lo de quien aún no lo ha hecho.
  mine: boolean
  // A dónde se vuelve.
  back: string
  // Otro móvil confirmó o deshizo antes: hay que volver a cargar la comida, con este aviso.
  onStale: (message: string) => void
  // Se marcó «No lo como nunca…» desde una fila: hay que volver a cargar el día. Sin ella no se ofrece.
  onExcluded?: () => void
  // Confirmar desde la tarjeta: se guarda nada más abrirse, con lo que traería el formulario sin tocar, y no se pinta.
  direct?: { onDone: (userIds: string[]) => void; onFail: (message: string) => void }
}

export function ConfirmMealForm(props: FormProps) {
  const { householdId, day, entry, date, batch, startAs, editing, takeShake = false, confirmed, only, mine, back, onStale, onExcluded, direct } = props
  const auth = useAuth()
  const me = auth.status === 'signedIn' ? auth.session.user.id : null
  const admin = auth.status === 'signedIn' && auth.membership?.role === 'admin'
  const [never, setNever] = useState<{ userId: string; foodId: string } | null>(null)
  const navigate = useNavigate()
  const meal = entry.meal
  // Issue 302: ninguna dieta cubre ya esta comida.
  const planless = !day.menu.some((item) => item.meal === meal)
  const firstPerson = day.people.length === 1 || mine
  const logOf = (item: DayPerson) => confirmed.find((log) => log.userId === item.member.userId)
  const missing = day.people.filter((item) => !logOf(item))
  // Por quienes se pregunta.
  const asked = missing.filter((item) => only === null || item.member.userId === only)
  // A quién se puede añadir desde «Mi día»: quien aún no ha confirmado y no come fuera según el plan.
  const companions = mine && !editing ? missing.filter((item) => !asked.includes(item) && !item.awayMeals.includes(meal)) : []
  const draft = useConfirmDraft(
    direct
      ? null
      : [me, date, meal, editing?.userId, only, mine, startAs, takeShake, ...confirmed.map((log) => log.userId)].join('|'),
  )
  const { restored } = draft
  const [alsoIds, setAlsoIds] = useState<ReadonlySet<string>>(() => new Set(restored?.alsoIds))
  const also = companions.filter((item) => alsoIds.has(item.member.userId))
  // Quienes se confirman al guardar.
  const included = day.people.filter((item) => asked.includes(item) || also.includes(item))
  // Alguien ya comió de la olla: ni la olla ni la tanda vuelven a salir.
  const started = confirmed.some((log) => log.fromPot)
  const [editedShake] = useState(() => shakeStart(day, meal, editing, takeShake))
  const [start] = useState(() => editStart(editing, editedShake))
  const [states, setStates] = useState(
    () => restored?.states ?? initialStates(asked, entry, day.menu, date, startAs, editing, planless),
  )
  const [edits, setEdits] = useState<Record<string, string>>(restored?.edits ?? {})
  // Lo guardado al confirmar (gramos): hasta que se escribe algo, el campo lo enseña en su unidad.
  const [savedLines, setSavedLines] = useState<Record<string, number>>(restored?.savedLines ?? start.lines)
  const [swap, setSwap] = useState<SwapTarget | null>(null)
  const rows = useRowEdits(
    restored ? { removed: restored.removed, added: restored.added, texts: restored.addedTexts } : { removed: start.removed, added: start.added },
  )
  const [place, setPlace] = useState<StorageLocation | null>(restored?.place ?? null)
  const [finished, setFinished] = useState<ReadonlySet<string>>(() => new Set(restored?.finished ?? start.finished))
  // Lo «a ojo» cambiado: lo guardado (gramos) y lo escrito desde entonces, por «alimento:persona».
  const [savedByEye, setSavedByEye] = useState<Record<string, number>>(restored?.savedByEye ?? start.byEye)
  const [byEyeEdits, setByEyeEdits] = useState<Record<string, string>>(restored?.byEyeEdits ?? {})
  const [frozen, setFrozen] = useState<ReadonlySet<string>>(() => new Set(restored?.frozen))
  // De lo que se congela, lo que se había descongelado del todo (mejora 88).
  const thawedRef = useRef(new Set<string>(restored?.thawed))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [planError, setPlanError] = useState<PlanError | null>(null)
  // Alimentos creados desde «Otra cosa» sin salir de la comida: aún no están en el día cargado, así que se
  // suman a su catálogo para que cuenten en los macros y se puedan apuntar aunque no tengan stock.
  const [createdFoods, setCreatedFoods] = useState<Food[]>([])
  const view = useMemo<DayView>(() => {
    if (createdFoods.length === 0) return day
    const foods = new Map(day.catalog.foods)
    for (const food of createdFoods) foods.set(food.id, food)
    return { ...day, catalog: { ...day.catalog, foods } }
  }, [day, createdFoods])
  const other = useOtherMeal(view, entry, restored?.others ?? start.other, restored?.otherTexts)
  // #361: con varias personas cada tarjeta se pliega. Se abre la de quien mira (o la primera) y la que esté en
  // «Otra cosa» sin nada apuntado; las de «también», plegadas.
  const [fold, setFold] = useState<{ open: Record<string, boolean>; instant: boolean }>(() => {
    const own = asked.find((item) => item.member.userId === me) ?? asked[0]
    const open = asked.map((item): [string, boolean] => {
      const { userId } = item.member
      return [userId, userId === own?.member.userId || (states[userId]?.choice === 'other' && other.itemsOf(userId).length === 0)]
    })
    return { open: Object.fromEntries(open), instant: false }
  })
  const openCards = (userIds: string[], instant = false) =>
    setFold((current) => ({ open: { ...current.open, ...Object.fromEntries(userIds.map((id) => [id, true])) }, instant }))
  const toggleCard = (userId: string) =>
    setFold((current) => ({ open: { ...current.open, [userId]: !current.open[userId] }, instant: false }))
  // La tarjeta a la que llevar el foco tras un intento de guardar con errores.
  const [focusCard, setFocusCard] = useState<{ userId: string } | null>(null)
  useEffect(() => {
    if (!focusCard) return
    const card = [...document.querySelectorAll<HTMLElement>('[data-person-card]')].find((item) => item.dataset.personCard === focusCard.userId)
    const input = card?.querySelector<HTMLElement>('input[aria-invalid="true"]')
    input?.focus()
    input?.scrollIntoView?.({ block: 'center' })
  }, [focusCard])
  const addCreatedFood = (food: Food) =>
    setCreatedFoods((current) => (current.some((item) => item.id === food.id) ? current : [...current, food]))
  const newFood = useNewFood(householdId, {
    onFood: addCreatedFood,
    // La clave es la persona desde cuya tarjeta se creó; su catálogo aún no trae el alimento, se le suma al añadir.
    onCreated: (userId, food) => {
      const person = day.people.find((item) => item.member.userId === userId)
      if (!person) return
      const foods = new Map(view.catalog.foods).set(food.id, food)
      other.add(person, `food:${food.id}`, { ...view, catalog: { ...view.catalog, foods } })
    },
    onClose: () => undefined,
  })
  // Si confirmar fue bien pero congelar falló, al reintentar no se vuelve a confirmar ni a mover lo ya movido.
  const confirmedRef = useRef(false)
  // Issue 298: firma de lo que mandaría el formulario al abrirse editando, para no reescribir la
  // confirmación si se guarda sin tocar nada (ver submit). Con el batido por marcar o un borrador
  // de «Fuera» sin guardar, abrir ya trae un cambio y no vale.
  const initialPayloadRef = useRef<string | null>(draft.payload)
  const [presetChange] = useState(
    () => takeShake || (editing !== undefined && loadDraft(draftKey(editing.userId, date, meal)) !== null),
  )
  // Quienes acaban de confirmar que comieron: «Hoy» hace el gesto en esa tarjeta.
  const eatenBy = useRef<string[]>([])
  const movedRef = useRef<Set<string>>(new Set())
  // Algo escrito a mano (no lo que vive en hojas aparte): salir sin confirmar pregunta antes.
  const typedRef = useRef(restored !== null)

  // Lo que escribe quien come fuera se guarda en el móvil por si Android cierra la app al ir a la de Gemini.
  useEffect(() => {
    sweepDrafts()
  }, [])
  useEffect(() => {
    if (confirmedRef.current) return
    for (const [userId, state] of Object.entries(states)) {
      // Quien deja «Fuera» sin confirmar no vuelve a ella al reabrir: su borrador se borra.
      if (state.choice === 'away') saveDraft(draftKey(userId, date, meal), state.estimate)
      else clearDraft(draftKey(userId, date, meal))
    }
  }, [states, date, meal])

  const stateOf = (item: DayPerson): PersonState => states[item.member.userId] ?? ATE_PLAN
  const choiceOf = (item: DayPerson) => stateOf(item).choice
  const eaters = included.filter((item) => choiceOf(item) === 'eaten').map((item) => item.member.userId)
  // Issue 300: cambiar por otro alimento algo de un plato deja su ración preparada en casa.
  const fresh = new Map(
    rows.added.flatMap((item): Array<[string, string]> => {
      const [kind, userId, ...rest] = item.replaces?.split(':') ?? []
      const ingredientId = rest.join(':')
      const dish =
        kind === 'main'
          ? [...day.catalog.dishes.values()].find((candidate) => candidate.ingredients.some((part) => part.id === ingredientId))
          : undefined
      return dish ? [[item.key, freshKey(userId, dish.id)]] : []
    }),
  )
  const freshKeys = [...new Set(fresh.values())].sort().join('|')
  const proposal = useMemo(
    () => consumptionProposal({ meal, view: day, eaters, stock: day.stock, batch, date, started, fresh: new Set(fresh.values()) }),
    [meal, day, eaters.join('|'), batch, date, started, freshKeys],
  )
  const otherPeople = included.filter((item) => choiceOf(item) === 'other')
  const consumers = eaters.length + otherPeople.length
  // Venimos de «Lo he tomado»: se dice que el batido ya va dentro y que falta guardar.
  const takingShake = Boolean(editedShake?.taken && editing && eaters.includes(editing.userId))
  const choices = useMemo(() => otherChoices(view, createdFoods), [view, createdFoods])
  const alsoLinked = useMemo(() => {
    const offered = new Set(choices.foods.map((food) => food.id))
    return [...view.catalog.foods.values()].filter((food) => !offered.has(food.id))
  }, [view, choices])
  // Un básico con calorías (el aceite) suma a los macros pero nunca sale del stock.
  const leavesStock = (line: ConsumptionLine) => !('foodId' in line && view.catalog.foods.get(line.foodId)?.isStaple)
  const otherLines = otherPeople
    .flatMap((item) =>
      otherConsumption([other.appliedOf(item)]).map((line): ConsumptionLine => ({ ...line, userId: item.member.userId })),
    )
    .filter(leavesStock)
  // Lo que se añadió (o se puso en lugar de otra cosa) y se come: sale del stock a nombre de su persona.
  const activeAdded = rows.added.filter((item) => eaters.includes(item.userId))
  const addedLines = activeAdded.flatMap((item): ConsumptionLine[] => {
    const grams = rows.gramsOf(item)
    return grams !== null && grams > 0 && leavesStock({ foodId: item.foodId, quantity: grams })
      ? [{ foodId: item.foodId, quantity: grams, userId: item.userId }]
      : []
  })
  const stockOthers = [...otherLines, ...addedLines]
  const names = (dishId: string, fallback: string) => day.catalog.dishes.get(dishId)?.name ?? fallback
  // El batido de esta comida que ya consta tomado en otra: no sale ni cuenta aquí.
  const spareShake = (item: DayPerson) =>
    shakeTakenElsewhere(item, day.confirmations, date, meal) ? shakeGramsIn(eatingAtHome(day, item, meal), meal) : null
  const spareOwners = new Set(day.people.filter((item) => spareShake(item) !== null).map((item) => item.member.userId))
  // Las líneas del plan con el nombre actual de sus platos.
  const planned = proposal.lines
    .filter((line) => !(line.role === 'shake' && line.owner !== null && spareOwners.has(line.owner)))
    .map((line) => ({
      ...line,
      name: 'dishId' in line.target ? names(line.target.dishId, line.name) : line.name,
    }))
  const mains = useMains({ day, meal, lines: planned, batchDishId: batch?.dishId ?? null, eaters, saved: restored?.mainSaved ?? start.mains, written: restored?.mainTexts })
  // Lo escrito en una línea; lo de las principales se escribe en el panel de su persona.
  const savedLineText = (line: ProposalLine) =>
    savedLines[line.key] === undefined ? undefined : amountText(savedLines[line.key], line.fieldUnit ?? null)
  const writtenOf = (line: ProposalLine) => mains.lineText(line) ?? edits[line.key] ?? savedLineText(line)
  // Lo que se enseña como salida: una principal que ni se proponía ni se ha apuntado no sale.
  const outgoing = planned.filter((line) => line.quantity > 0 || (lineAmount(line, writtenOf(line) ?? '') ?? 0) > 0)
  // Lo que aún gastarán quienes no se confirman ahora (su parte de esta comida y las comidas de hoy que siguen):
  // lo que sobre y ya les toca a ellos no es un resto.
  const pendingUsage = useMemo(() => {
    const usage = new Map<string, number>()
    const add = (map: ReadonlyMap<string, number>) => map.forEach((grams, foodId) => usage.set(foodId, (usage.get(foodId) ?? 0) + grams))
    const others = day.people
      .filter((item) => !logOf(item) && !included.includes(item) && !item.awayMeals.includes(meal))
      .map((item) => item.member.userId)
    if (others.length > 0) {
      for (const { target, quantity } of consumptionProposal({ meal, view: day, eaters: others, stock: day.stock, batch: null, date, started: false }).lines) {
        if ('foodId' in target) usage.set(target.foodId, (usage.get(target.foodId) ?? 0) + quantity)
      }
    }
    for (const later of MEAL_ORDER.slice(MEAL_ORDER.indexOf(meal) + 1)) add(mealUsage({ ...entry, meal: later }, day, date, { onlyPending: true }))
    return usage
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, meal, date, included.map((item) => item.member.userId).join('|'), confirmed])
  const culillos = useCulillos({
    pendingOf: (foodId) => pendingUsage.get(foodId) ?? 0,
    stock: day.stock,
    foods: day.catalog.foods,
    lines: outgoing,
    currentOf: (line) => lineAmount(line, writtenOf(line) ?? '') ?? line.quantity,
    others: stockOthers,
    initial: restored?.scraps,
  })

  const textOf = (line: ProposalLine) => writtenOf(line) ?? amountText(culillos.baseOf(line), line.fieldUnit ?? null)
  const parsed = planned.map((line) => ({ line, value: lineAmount(line, textOf(line)) }))
  const invalidKeys = new Set(
    parsed
      .filter(({ value, line }) =>
        line.unit === 'servings'
          ? value === null || value < 0 || value > MAX_SERVINGS || !Number.isInteger(value)
          : value === null || value < 0 || value > maxLineGrams(line),
      )
      .map(({ line }) => line.key),
  )

  const allChoice: Choice | 'mixed' = (() => {
    const first = Object.values(states)[0]?.choice
    return first && Object.values(states).every((state) => state.choice === first) ? first : 'mixed'
  })()
  const setAll = (choice: Choice) => {
    const changed = Object.entries(states).filter(([, state]) => state.choice !== choice)
    setStates((current) => Object.fromEntries(Object.entries(current).map(([id, state]) => [id, { ...state, choice }])))
    if (changed.length === 0) return
    if (choice === 'other') openCards(changed.map(([id]) => id).filter((id) => other.itemsOf(id).length === 0))
    // La olla solo se recalcula si cambia quién come de ella.
    resetEdits(new Set(changed.map(([id]) => id)), choice === 'eaten' || changed.some(([, state]) => state.choice === 'eaten'))
  }
  const setPerson = (userId: string, next: PersonState) => {
    const before = states[userId] ?? ATE_PLAN
    setStates((current) => ({ ...current, [userId]: next }))
    // Cambiar el tamaño de lo de fuera, o tocar lo ya elegido, no mueve ninguna cantidad.
    if (before.choice === next.choice) return
    if (next.choice === 'other' && other.itemsOf(userId).length === 0) openCards([userId])
    resetEdits(new Set([userId]), before.choice === 'eaten' || next.choice === 'eaten')
  }
  // Lo escrito en «¿Qué comiste?» no toca las cantidades de nadie.
  const setEstimate = (userId: string, estimate: EstimateDraft) =>
    setStates((current) => ({ ...current, [userId]: { ...(current[userId] ?? ATE_PLAN), estimate } }))
  const dropLineEdit = (key: string) => {
    setEdits((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== key)))
    setSavedLines((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== key)))
  }
  // Al cambiar quién come, dejan de valer las cantidades escritas de quien cambia (y las de la olla compartida, si
  // cambia quién come de ella). Las de la otra persona se quedan como estaban.
  const resetEdits = (changed: ReadonlySet<string>, potChanged: boolean) => {
    const stale = new Set(
      planned.filter((line) => (line.owner === null ? potChanged : changed.has(line.owner))).map((line) => line.key),
    )
    // Lo guardado es de quien se edita: si es quien cambia, ninguna de sus líneas vale.
    const savedStale = editing !== undefined && changed.has(editing.userId)
    // Lo apuntado sin batido sigue sin él: solo cuenta si se marca.
    const shakeOut = editedShake && !editedShake.taken ? editedShake : null
    const keep = <T,>(record: Record<string, T>, drop: (key: string) => boolean) =>
      Object.fromEntries(Object.entries(record).filter(([key]) => !drop(key)))
    const ofChanged = (key: string) => changed.has(key.slice(key.lastIndexOf(':') + 1))
    setEdits((current) => keep(current, (key) => stale.has(key)))
    setSavedLines((current) => ({
      ...keep(current, (key) => savedStale || stale.has(key)),
      ...(shakeOut ? { [shakeOut.key]: 0 } : {}),
    }))
    setSavedByEye((current) => keep(current, ofChanged))
    setByEyeEdits((current) => keep(current, ofChanged))
    stale.forEach((key) => culillos.drop(key))
    rows.clearLines(stale)
    // «Resto del plato» vuelve con sus líneas.
    rows.unmark([...changed].map(restKey))
    if (shakeOut) rows.mark([lineKey(shakeOut.key)])
    setPlanError(null)
    mains.clearError()
  }
  // «Ya no queda» y su «Deshacer» vuelven a proponer la cantidad de la línea que se lleva el resto.
  const answerScrap = (ask: ScrapAsk, answer: ScrapAnswer | null) => {
    culillos.answer(ask.foodId, answer)
    const line = planned.find((item) => item.key === ask.lineKey)
    if (answer !== 'kept' && line) {
      mains.clearLine(line)
      dropLineEdit(line.key)
    }
    setPlanError(null)
  }
  const toggleAlso = (userId: string, checked: boolean) => {
    setAlsoIds((current) => {
      const next = new Set(current)
      if (checked) next.add(userId)
      else next.delete(userId)
      return next
    })
    if ((states[userId] ?? ATE_PLAN).choice === 'eaten') resetEdits(new Set([userId]), true)
  }
  const setLine = (key: string, text: string) => {
    setEdits((current) => ({ ...current, [key]: text }))
    culillos.drop(key)
    setPlanError(null)
  }
  const setMain = (userId: string, ingredientId: string, text: string) => {
    mains.set(userId, ingredientId, text)
    const line = planned.find((item) => item.owner === userId && item.ingredientIds?.includes(ingredientId))
    if (line) culillos.drop(line.key)
    setPlanError(null)
  }

  const foods = day.catalog.foods
  const personOf = (userId: string) => day.people.find((item) => item.member.userId === userId)
  // Lo principal de cada persona se cambia en su panel: aquí solo se enseña.
  const mainOf = (userId: string, foodId: string) => {
    const item = personOf(userId)
    return item ? mains.fieldsOf(item).find((field) => field.foodId === foodId) : undefined
  }
  // Todo lo que se come sin salir del stock («hay / no hay» y por envase); lo que ya sale en «Sale del stock» no.
  const stockFoodIds = new Set(outgoing.flatMap((line) => ('foodId' in line.target ? [line.target.foodId] : [])))
  const eyeRows = eaters.length === 0 ? [] : byEyeRows(day, meal, eaters, stockFoodIds)
  // Los gramos de lo «a ojo» de cada persona: lo escrito, lo guardado o lo planificado; null si lo escrito no vale.
  const eyeUnit = (unit: { name: string; gramsPer: number } | null): FieldUnit | null =>
    unit ? { name: unit.name, grams: unit.gramsPer } : null
  const eyeText = (key: string, planned: number, unit: FieldUnit | null) =>
    byEyeEdits[key] ?? amountText(savedByEye[key] ?? planned, unit)
  // Las cantidades «a ojo» cambiadas de una persona (solo de quien come): para sus macros y el detalle.
  const eyeChangesOf = (userId: string) =>
    eyeRows.flatMap((row) => {
      const person = row.people.find((entry) => entry.userId === userId)
      const food = foods.get(row.foodId)
      if (!person || !food || mainOf(userId, row.foodId)) return []
      const unit = eyeUnit(person.unit)
      const grams = personGrams(eyeText(byEyeKey(row.foodId, userId), person.grams, unit), unit)
      return grams !== null && Math.abs(grams - person.grams) > 0.05 ? [{ food, planned: person.grams, grams }] : []
    })
  const finishRows = eyeRows
    .filter((row) => row.canFinish || finished.has(row.foodId))
    .map((row) => {
      const packs = row.stockMode === 'by_pack' ? packCount(day.stock, foods.get(row.foodId)) : null
      return {
        foodId: row.foodId,
        name: row.name,
        finished: finished.has(row.foodId),
        mode: row.stockMode,
        // Al editar, lo que esta comida ya gastó no está en el stock: se suma para enseñar lo que había.
        packs: packs && { ...packs, count: packs.count + (start.finished.includes(row.foodId) ? 1 : 0) },
      }
    })
  const finishedIds = finishRows.filter((row) => row.finished).map((row) => row.foodId)
  const toggleFinished = (foodId: string) =>
    setFinished((current) => {
      const next = new Set(current)
      if (!next.delete(foodId)) next.add(foodId)
      return next
    })
  const setByEye = (foodId: string, userId: string, text: string) =>
    setByEyeEdits((current) => ({ ...current, [byEyeKey(foodId, userId)]: text }))
  const swappedName = (key: string) => {
    const replacement = rows.replacementOf(key)
    return replacement ? (foods.get(replacement.foodId)?.name.toLowerCase() ?? null) : null
  }
  // De qué alimento es la fila que un añadido sustituye.
  const originOf = (key: string): Food | undefined => {
    if (key.startsWith('main:')) {
      const [, userId, ...rest] = key.split(':')
      const ingredientId = rest.join(':')
      const person = personOf(userId)
      const field = person && mains.fieldsOf(person).find((item) => item.ingredientId === ingredientId)
      return field ? foods.get(field.foodId) : undefined
    }
    if (key.startsWith(EYE_ROW_PREFIX)) return foods.get(key.slice(EYE_ROW_PREFIX.length).split(':')[0])
    const line = planned.find((item) => lineKey(item.key) === key)
    return line && 'foodId' in line.target ? foods.get(line.target.foodId) : undefined
  }

  // Lo que esa persona (o quien administra) puede marcar como «no lo como» desde su fila.
  const neverOf = (userId: string, foodId: string): RowEdit['never'] => {
    const person = personOf(userId)
    if (!onExcluded || !person || !(admin || userId === me)) return undefined
    const label = userId === me ? 'No lo como nunca…' : `${person.member.displayName} no lo come nunca…`
    return { label, onSelect: () => setNever({ userId, foodId }) }
  }

  type RowOps = {
    never?: RowEdit['never']
    zero: () => void
    reset: () => void
    // Otras filas que se quitan y se devuelven con ella (las principales de un plato preparado).
    also?: string[]
    swap?: (remove: () => void) => void
  }
  const rowEdit = (key: string, ops: RowOps): RowEdit => {
    const keys = [key, ...(ops.also ?? [])]
    const onRemove = () => {
      rows.mark(keys)
      ops.zero()
      setPlanError(null)
    }
    return {
      removed: rows.isRemoved(key),
      swappedBy: swappedName(key),
      onRemove,
      onRestore: () => {
        rows.unmark(keys)
        rows.removeReplacing(key)
        ops.reset()
        setPlanError(null)
      },
      onSwap: ops.swap ? () => ops.swap?.(onRemove) : undefined,
      never: ops.never,
    }
  }

  const mainEdit = (item: DayPerson) => (field: MainField): RowEdit => {
    const { userId } = item.member
    const key = mainKey(userId, field.ingredientId)
    const food = foods.get(field.foodId)
    const grams = writtenGrams(field, mains.textsOf(userId)(field)) ?? field.grams
    return rowEdit(key, {
      never: food ? neverOf(userId, food.id) : undefined,
      zero: () => setMain(userId, field.ingredientId, '0'),
      reset: () => mains.reset(userId, field),
      swap: food ? (remove) => setSwap({ userId, key, from: { food, grams }, remove }) : undefined,
    })
  }

  // Las principales de una ración preparada de ese plato: quitarla las baja de los macros.
  const dishFields = (item: DayPerson, dishId: string) => {
    const ids = new Set((day.catalog.dishes.get(dishId)?.ingredients ?? []).map((ingredient) => ingredient.id))
    return mains.fieldsOf(item).filter((field) => field.kcalOnly === 'prepared' && ids.has(field.ingredientId))
  }

  // Solo las líneas con dueño que no son principales (esas se quitan en su panel).
  const lineEdit = (line: ProposalLine): RowEdit | undefined => {
    const owner = line.owner === null ? undefined : personOf(line.owner)
    if (!owner || (line.role !== 'fixed' && line.role !== 'shake' && line.role !== 'added' && line.role !== 'dish')) return undefined
    const { userId } = owner.member
    const food = 'foodId' in line.target ? foods.get(line.target.foodId) : undefined
    const prepared = 'dishId' in line.target ? dishFields(owner, line.target.dishId) : []
    const key = lineKey(line.key)
    return rowEdit(key, {
      never: food && line.role === 'fixed' ? neverOf(userId, food.id) : undefined,
      zero: () => {
        setLine(line.key, '0')
        culillos.drop(line.key)
        for (const field of prepared) mains.set(userId, field.ingredientId, '0')
      },
      reset: () => {
        dropLineEdit(line.key)
        for (const field of prepared) mains.reset(userId, field)
      },
      also: prepared.map((field) => mainKey(userId, field.ingredientId)),
      swap: food
        ? (remove) => setSwap({ userId, key, from: { food, grams: lineAmount(line, textOf(line)) ?? line.quantity }, remove })
        : undefined,
    })
  }

  // ¿Ese cambio deja en casa una ración que, sin él, saldría?
  const leftAtHome = (addedKey: string) => {
    const key = fresh.get(addedKey)
    return key !== undefined && day.stock.some((entry) => entry.dishId !== null && key.endsWith(`:${entry.dishId}`))
  }

  // La primera principal que se comió de menos (o nada) y que nadie sustituye.
  const missingMain = (userId: string) => {
    const person = personOf(userId)
    for (const field of person ? mains.fieldsOf(person) : []) {
      const eaten = writtenGrams(field, mains.textsOf(userId)(field))
      const origin = foods.get(field.foodId)
      if (eaten === null || eaten >= field.grams || !origin || rows.replacementOf(mainKey(userId, field.ingredientId))) continue
      return { field, origin, eaten }
    }
    return null
  }
  // Con qué cantidad entra un alimento nuevo sin más: una unidad de ración o 100 g.
  const plainGrams = (food: Food) => portionUnitOf(food)?.grams ?? DEFAULT_ADDED_G
  // Issue 303: el último añadido de una persona ofrece igualar lo que le falta de una principal.
  const matchOf = (item: DayPerson, added: (typeof rows.added)[number]): AddedRow['match'] => {
    const { userId } = item.member
    const own = rows.added.filter((candidate) => candidate.userId === userId)
    const food = foods.get(added.foodId)
    if (own.at(-1)?.key !== added.key || added.replaces || !food) return undefined
    if (defaultAddedGrams(food) !== null || food.id === item.profile?.shakeFoodId) return undefined
    const missing = missingMain(userId)
    if (!missing) return undefined
    const macro = swapMacro(roleOf(missing.origin))
    const grams = compensation({ planned: missing.field.grams, eaten: missing.eaten, from: missing.origin, to: food, macro })
    const plain = plainGrams(food)
    if (grams === null || Math.abs(grams - plain) < 0.05 || (food.maxServingG !== null && grams > food.maxServingG)) return undefined
    const mineCard = userId === me
    const gone = missing.eaten > 0 ? (mineCard ? 'te falta' : 'le falta') : mineCard ? 'has quitado' : 'ha quitado'
    return {
      grams,
      plain,
      action: `Igualar ${MATCH_TEXT[macro].what} ${withArticle(missing.origin.name, true)}`,
      note: `${MATCH_TEXT[macro].same} que ${withArticle(missing.origin.name)} que ${gone}.`,
    }
  }

  const addedRows = (item: DayPerson): AddedRow[] =>
    rows.added
      .filter((added) => added.userId === item.member.userId)
      .map((added) => {
        const from = added.replaces ? originOf(added.replaces) : undefined
        return {
          key: added.key,
          name: foods.get(added.foodId)?.name ?? 'Alimento',
          food: foods.get(added.foodId),
          text: rows.textOf(added),
          invalid: rows.gramsOf(added) === null,
          note: from
            ? [
                `en lugar de ${from.name.toLowerCase()} · = ${MACRO_TEXT[swapMacro(roleOf(from))]}`,
                leftAtHome(added.key) ? 'la ración preparada se queda en casa' : null,
              ]
                .filter(Boolean)
                .join(' · ')
            : null,
          onText: (text) => {
            rows.setText(added.key, text)
            setPlanError(null)
          },
          onRemove: () => rows.removeAdded(added.key),
          grams: rows.gramsOf(added),
          match: matchOf(item, added),
          // Cambiarlo por otro ocupa su sitio: sustituye a lo mismo que él (si sustituía algo) y él se va.
          onSwap: () => {
            const food = foods.get(added.foodId)
            if (food) setSwap({ userId: item.member.userId, key: added.replaces, from: { food, grams: rows.gramsOf(added) ?? added.grams }, remove: () => rows.removeAdded(added.key) })
          },
        }
      })

  // La cantidad con que entra un alimento nuevo: la equivalente al que sustituye o, si no sustituye a nada, la normal.
  const swapGrams = (target: SwapTarget, food: Food): number => {
    if (!target.from) return plainGrams(food)
    const macro = swapMacro(roleOf(target.from.food))
    return equivalentGrams({ from: target.from.food, grams: target.from.grams, to: food, macro }) ?? DEFAULT_ADDED_G
  }
  // ¿El batido ya va en este formulario? La línea del plan sin quitar, o uno añadido.
  const shakeInForm = (userId: string, wheyId: string) =>
    planned.some((line) => line.role === 'shake' && line.owner === userId && !rows.isRemoved(lineKey(line.key))) ||
    activeAdded.some((added) => added.userId === userId && added.foodId === wheyId)
  // «Batido» fijo arriba de «+ Añadir» (fase 36 C) para quien lo tiene activado, aún no lo ha tomado hoy ni lo lleva ya
  // este formulario: entra con la dosis del plan de la comida o, si no la tiene, con la menor.
  const shakeFor = (userId: string) => {
    const person = personOf(userId)
    const food = person?.profile?.shakeFoodId ? foods.get(person.profile.shakeFoodId) : undefined
    if (!person?.profile?.shakeEnabled || !food || shakeLogged(person, day.confirmations) || shakeInForm(userId, food.id)) return null
    const grams = shakeGramsIn(person, meal)?.grams ?? shakeDoseFor(person.profile, food, 0)?.grams
    return grams ? { food, grams } : null
  }
  const shakeGrams = (target: SwapTarget, food: Food): number | null => {
    const shake = target.from ? null : shakeFor(target.userId)
    return shake?.food.id === food.id ? shake.grams : null
  }
  const shakeOptions = (target: SwapTarget): SearchOption<string>[] => {
    const shake = target.from ? null : shakeFor(target.userId)
    if (!shake) return []
    return [{ value: `food:${shake.food.id}`, label: `Batido (${doseText(shake.grams)})`, pinned: true }]
  }
  const swapChoices = (() => {
    if (!swap) return []
    const shake = shakeOptions(swap)
    const rest = swapOptions(day, swap.from?.food.category, swap.from?.food.id)
    return [...shake, ...rest.filter((option) => !shake.some((item) => item.value === option.value))]
  })()
  const pick = (foodId: string) => {
    const target = swap
    setSwap(null)
    const food = foods.get(foodId)
    if (!target || !food) return
    target.remove?.()
    // Un básico con calorías (el aceite) entra con una cucharada, salvo que sustituya a otra cosa.
    const staple = target.from ? null : defaultAddedGrams(food)
    rows.add(target.userId, foodId, staple ?? shakeGrams(target, food) ?? swapGrams(target, food), target.key)
  }

  // Mejora 45 (6): si la fila es el genérico «Fruta», chips con la fruta que fue (las de casa primero). Elegir una cambia
  // la fila por esa fruta en piezas (¼ de paso), sin pasar por el equivalente en gramos: una pieza es una pieza.
  const pieceGrams = (food: Food) =>
    food.units.find((unit) => foodKey(unit.name) === 'pieza')?.grams ??
    food.units.find((unit) => unit.id === food.portionUnitId)?.grams ??
    GENERIC_UNITS.fruit.grams
  const atHome = (id: string) => day.stock.some((entry) => entry.foodId === id) || day.presence.get(id)?.inStock === true
  const fruitChoices = (userId: string, key: string, from: Food, grams: number, edit: RowEdit): FruitChoices | undefined => {
    if (foodKey(from.name) !== foodKey(GENERIC_FOODS.fruit)) return undefined
    const options = [...foods.values()]
      .filter((food) => food.id !== from.id && !food.household && groupOf(food.name) === 'fruit')
      .sort((a, b) => Number(atHome(b.id)) - Number(atHome(a.id)) || a.name.localeCompare(b.name, 'es'))
      .slice(0, 6)
    if (options.length === 0) return undefined
    return {
      options: options.map((food) => ({ foodId: food.id, name: food.name, kcal: Math.round((food.kcal * pieceGrams(food)) / 100) })),
      onPick: (foodId) => {
        const food = foods.get(foodId)
        if (!food) return
        const pieces = Math.max(0.25, roundToQuarter(grams / pieceGrams(from)))
        edit.onRemove()
        rows.add(userId, foodId, Math.round(pieces * pieceGrams(food) * 100) / 100, key)
      },
      onOther: edit.onSwap,
    }
  }
  const fruitOfMain = (item: DayPerson) => (field: MainField): FruitChoices | undefined => {
    const food = foods.get(field.foodId)
    const { userId } = item.member
    if (!food) return undefined
    const grams = writtenGrams(field, mains.textsOf(userId)(field)) ?? field.grams
    return fruitChoices(userId, mainKey(userId, field.ingredientId), food, grams, mainEdit(item)(field))

  }

  // Las filas «a ojo» de una persona que no son campos de «Lo que comió» (esos ya se cambian allí): su cantidad va en su
  // tarjeta, con el mismo campo. Quitarla es dejarla a 0 y cambiarla, ponerle otro alimento.
  const eyeRowsOf = (item: DayPerson): EyeRow[] =>
    eyeRows.flatMap((row): EyeRow[] => {
      const { userId } = item.member
      const person = row.people.find((entry) => entry.userId === userId)
      const food = foods.get(row.foodId)
      if (!person || mainOf(userId, row.foodId)) return []
      const unit = eyeUnit(person.unit)
      const textKey = byEyeKey(row.foodId, userId)
      const text = eyeText(textKey, person.grams, unit)
      const grams = personGrams(text, unit) ?? person.grams
      const edit = rowEdit(eyeRowKey(row.foodId, userId), {
        zero: () => setByEye(row.foodId, userId, '0'),
        reset: () => setByEye(row.foodId, userId, amountText(person.grams, unit)),
        swap: food ? (remove) => setSwap({ userId, key: eyeRowKey(row.foodId, userId), from: { food, grams }, remove }) : undefined,
      })
      const fruit = food ? fruitChoices(userId, eyeRowKey(row.foodId, userId), food, grams, edit) : undefined
      return [{ key: row.foodId, name: row.name, text, unit, invalid: personGrams(text, unit) === null, onText: (next) => setByEye(row.foodId, userId, next), edit, fruit }]
    })

  const eyeInvalid = eaters.map((id) => personOf(id)).flatMap((item) => (item ? eyeRowsOf(item) : [])).find((row) => row.invalid)

  // Issue 290: los sueltos de una opción sin plato, en el orden de la opción y con la misma línea de stock
  // que «Revisar stock» (allí solo se enseñan). Lo «a gusto» llega con sus gramos estimados: cambiarlo o
  // quitarlo deja la línea a 0 y resta su estimación de los macros (extrasOf), sin contar las dos cosas.
  const looseRowsOf = (item: DayPerson): LooseRow[] => {
    const { userId } = item.member
    const own = eatingAtHome(day, item, meal).menu.find((candidate) => candidate.meal === meal)
    const order = new Map((own ? fixedLines(own, day.catalog) : []).map((line, index) => [line.foodId, index]))
    const rank = (line: ProposalLine) => ('foodId' in line.target ? (order.get(line.target.foodId) ?? order.size) : order.size)
    return planned
      .filter((line) => line.loose && line.owner === userId)
      .sort((a, b) => rank(a) - rank(b))
      .flatMap((line): LooseRow[] => {
        const edit = lineEdit(line)
        if (!edit) return []
        const note = [
          line.replaces ? `En vez de ${line.replaces.toLowerCase()}` : null,
          line.estimated ? 'A gusto en el plan · gramos estimados' : null,
        ]
          .filter(Boolean)
          .join(' · ')
        return [
          {
            key: line.key,
            lineKey: line.key,
            name: line.name,
            text: textOf(line),
            invalid: invalidKeys.has(line.key),
            food: 'foodId' in line.target ? foods.get(line.target.foodId) : undefined,
            unit: line.fieldUnit ?? null,
            note: note || null,
            onText: (text) => setLine(line.key, text),
            edit,
          },
        ]
      })
  }

  // Issue 299: lo que suma kcal sin fila propia. Sus líneas de stock (las suyas, no las de la olla) se van con él.
  const restOf = (item: DayPerson) => {
    const { userId } = item.member
    const own = eatingAtHome(day, item, meal).menu.find((candidate) => candidate.meal === meal)
    const removed = rows.isRemoved(restKey(userId))
    const diners = day.people.filter(
      (other) =>
        eaters.includes(other.member.userId) &&
        eatingAtHome(day, other, meal).menu.find((candidate) => candidate.meal === meal)?.option?.id === own?.option?.id,
    ).length
    const shown = new Set(eyeRows.filter((row) => row.people.some((person) => person.userId === userId)).map((row) => row.foodId))
    const linesOf = ({ foodId }: RestItem) =>
      planned.filter((line) => line.key === `fixed:${foodId}:${userId}` || line.key === `fixed:${foodId}:${userId}:swap`)
    // Lo quitado o corregido en «Sale del stock» cuenta con lo que queda escrito allí.
    const items = (own ? restItems({ entry: own, catalog: day.catalog, diners, shown }) : []).flatMap((rest) => {
      const lines = linesOf(rest)
      if (!removed && lines.length > 0 && lines.every((line) => rows.isRemoved(lineKey(line.key)))) return []
      const delta = removed ? 0 : lines.reduce((sum, line) => sum + ((lineAmount(line, textOf(line)) ?? line.quantity) - line.quantity), 0)
      return [{ ...rest, current: Math.max(0, rest.grams + delta), lines }]
    })
    return { items, removed }
  }
  const restRowOf = (item: DayPerson) => {
    const { userId } = item.member
    const { items, removed } = restOf(item)
    const kcal = items.reduce((sum, rest) => {
      const food = foods.get(rest.foodId)
      return food ? sum + macrosOfGrams(food, rest.current).kcal : sum
    }, 0)
    if (items.length === 0 || (!removed && kcal < 0.5)) return undefined
    const lines = items.flatMap((rest) => rest.lines)
    const edit = rowEdit(restKey(userId), {
      also: lines.map((line) => lineKey(line.key)),
      zero: () => lines.forEach((line) => setLine(line.key, '0')),
      reset: () => lines.forEach((line) => dropLineEdit(line.key)),
    })
    return { names: items.map((rest) => rest.name.toLowerCase()).join(', '), kcal, edit }
  }

  // ¿Se ha quitado todo lo de su plato? Entonces no «comió»: es otra cosa o se la saltó (issue 299).
  const emptied = (item: DayPerson): boolean => {
    const { userId } = item.member
    const textOfMain = mains.textsOf(userId)
    const rest = restOf(item)
    const cardRows = [
      ...mains.fieldsOf(item).map((field) => ({ grams: writtenGrams(field, textOfMain(field)), planned: field.grams })),
      ...planned
        .filter((line) => line.owner === userId && (line.loose || line.role === 'shake' || line.role === 'dish'))
        .map((line) => ({ grams: lineAmount(line, textOf(line)), planned: line.quantity })),
      ...eyeRowsOf(item).map((row) => ({
        grams: gramsFromText(row.text, row.unit),
        planned: eyeRows.find((candidate) => candidate.foodId === row.key)?.people.find((person) => person.userId === userId)?.grams ?? 0,
      })),
      ...rest.items.map((entryItem) => ({ grams: rest.removed ? 0 : entryItem.current, planned: entryItem.grams })),
    ]
    const added = activeAdded.some((entryAdded) => entryAdded.userId === userId && (rows.gramsOf(entryAdded) ?? 0) > 0)
    return !added && cardRows.some((row) => row.grams === 0 && row.planned > 0) && cardRows.every((row) => row.grams === 0)
  }

  // Un fijo o batido quitado resta sus macros (si cuentan en kcal) y lo añadido los suma.
  const extrasOf = (item: DayPerson): MealExtra[] => {
    const { userId } = item.member
    const own = item.menu.find((candidate) => candidate.meal === meal)
    // Lo «a gusto» sin gramos cuenta con su estimación (issue 290): quitarlo o corregirla resta eso, no nada.
    const counts = (line: ProposalLine) => {
      if (line.role === 'shake' || line.role === 'added' || !own || !('foodId' in line.target)) return true
      const matching = fixedLines(own, day.catalog).filter((fixed) => 'foodId' in line.target && fixed.foodId === line.target.foodId)
      return matching.length === 0 || matching.some((fixed) => fixed.counts || (line.estimated === true && fixed.estimatedG !== null))
    }
    // Una línea fija o de batido quitada resta todo; una con otra cantidad escrita suma la diferencia.
    const removedLines = parsed.flatMap(({ line, value }): MealExtra[] => {
      if (
        line.owner !== userId ||
        (line.role !== 'fixed' && line.role !== 'shake' && line.role !== 'added') ||
        !('foodId' in line.target) ||
        !counts(line)
      ) {
        return []
      }
      if (rows.isRemoved(lineKey(line.key))) return [{ foodId: line.target.foodId, planned: line.quantity, eaten: 0 }]
      const base = culillos.baseOf(line)
      return line.unit !== 'servings' && value !== null && Math.abs(value - base) > 0.05
        ? [{ foodId: line.target.foodId, planned: base, eaten: value }]
        : []
    })
    const addedFoods = activeAdded
      .filter((added) => added.userId === userId)
      .map((added): MealExtra => ({ foodId: added.foodId, planned: 0, eaten: rows.gramsOf(added) ?? 0 }))
    const spare = spareShake(item)
    const takenBefore: MealExtra[] = spare ? [{ foodId: spare.foodId, planned: spare.grams, eaten: 0 }] : []
    // Del «Resto del plato» quitado, lo que no tiene línea propia (aceite, olla, ración hecha).
    const rest = restOf(item)
    const restLeft: MealExtra[] = rest.removed
      ? rest.items.filter((entryItem) => entryItem.lines.length === 0).map((entryItem) => ({ foodId: entryItem.foodId, planned: entryItem.grams, eaten: 0 }))
      : []
    return [...takenBefore, ...removedLines, ...addedFoods, ...restLeft]
  }

  // Quien come aquí cuenta con sus cantidades en casa, aunque el plan le tuviera fuera, y con sus principales
  // corregidas.
  const plannedOf = (item: DayPerson) => {
    const eats = choiceOf(item) === 'eaten'
    const actual = eats && included.includes(item) ? mains.macrosOf(item, extrasOf(item)) : null
    const macros = actual ?? plannedMealMacros(eats ? eatingAtHome(day, item, meal) : item, meal, item.menu)
    // Lo «a ojo» que comió de más o de menos cambia sus macros (no el stock).
    return macros && eats && included.includes(item)
      ? eyeChangesOf(item.member.userId).reduce((sum, change) => adjustMacros(sum, change.food, change.planned, change.grams), macros)
      : macros
  }

  // Las kcal y macros que escribió o le calculó Gemini a quien comió fuera; null si va por tamaños.
  const estimatedOf = (item: DayPerson) => {
    const state = stateOf(item)
    return state.choice === 'away' ? draftMacros(state.estimate, plannedOf(item)) : null
  }

  // Con una cantidad mal escrita no se enseñan kcal: serían las de la cifra anterior (issue 301).
  const badAmount = (item: DayPerson): boolean => {
    const { userId } = item.member
    const textOfMain = mains.textsOf(userId)
    return (
      mains.fieldsOf(item).some((field) => writtenGrams(field, textOfMain(field)) === null) ||
      planned.some((line) => line.owner === userId && invalidKeys.has(line.key)) ||
      activeAdded.some((added) => added.userId === userId && rows.gramsOf(added) === null) ||
      eyeRowsOf(item).some((row) => row.invalid)
    )
  }

  const kcalOf = (item: DayPerson): number | null => {
    const state = stateOf(item)
    if (state.choice === 'other') return null
    if (state.choice === 'eaten' && badAmount(item)) return null
    const status: MealStatus = state.choice
    return estimatedOf(item)?.kcal ?? intakeFor(status, state.choice === 'away' ? state.size : null, plannedOf(item))?.kcal ?? null
  }

  const optionOf = (item: DayPerson) => item.menu.find((own) => own.meal === meal)?.option
  const mixed = new Set(day.people.map((item) => optionOf(item)?.id)).size > 1

  // Debajo de «también»: su opción, si no es la de todos, y sus kcal.
  const alsoDetail = (item: DayPerson): string | undefined => {
    const kcal = badAmount(item) ? undefined : intakeFor('eaten', null, plannedOf(item))?.kcal
    const parts = [mixed ? optionOf(item)?.name : undefined, kcal === undefined ? undefined : `≈ ${formatDecimal(kcal, 0)} kcal`]
    return parts.filter(Boolean).join(' · ') || undefined
  }

  // Si nadie come, ha comido ni puede comer aún, se ofrece congelar lo que se iba a gastar.
  const someoneAte = confirmed.some((log) => ateAtHome(log.status))
  const someoneMayEat = missing.some((item) => !included.includes(item) && !item.awayMeals.includes(meal))
  const candidates = !editing && consumers === 0 && !someoneAte && !someoneMayEat ? freezable(entry, day) : []
  const cookedPlace = place ?? proposal.batch?.suggested ?? 'fridge'

  // Ajustada: cambió una principal u otra cantidad suya, o de la olla si come de ella.
  const adjusted = (item: DayPerson) => {
    const { userId } = item.member
    return (
      mains.isChanged(item) ||
      eyeChangesOf(userId).length > 0 ||
      activeAdded.some((added) => added.userId === userId) ||
      rows.isRemoved(restKey(userId)) ||
      parsed.some(({ line, value }) => {
        // Las líneas de principales solo cambian desde su panel, ya contado.
        const theirs = line.owner === userId || (line.owner === null && proposal.sharers.includes(userId))
        return line.role !== 'main' && theirs && value !== null && Math.abs(value - culillos.baseOf(line)) > 0.05
      })
    )
  }

  // «Otra cosa» va dentro de la tarjeta de su persona (mejora 45 (4)).
  const otherCardOf = (item: DayPerson) => {
    const userId = item.member.userId
    return (
      <UnitMemoryScope value={`${date}|${meal}|${userId}`}>
        <OtherMealCard
          inline
          person={item}
          single={firstPerson}
          items={other.itemsOf(userId)}
          applied={other.appliedOf(item)}
          texts={other.texts}
          kcal={invalidOtherName(other.appliedOf(item), day.catalog) === null ? otherIntake(other.appliedOf(item), view, item, entry).kcal : null}
          error={other.error?.userId === userId ? other.error : null}
          removed={other.removed?.userId === userId ? other.removed : null}
          choices={choices}
          alsoLinked={alsoLinked}
          stock={day.stock}
          catalog={view.catalog}
          onAdd={(value) => other.add(item, value)}
          onCreateFood={(prefill) => newFood.start(userId, prefill)}
          onRemove={(key) => other.remove(userId, key)}
          onUndo={other.undo}
          onText={(key, text) => other.setText(userId, key, text)}
        />
      </UnitMemoryScope>
    )
  }

  // A qué líneas de «Sale del stock» se puede subir: las que tienen campo en la tarjeta de quien come
  // (las principales y, desde la issue 290, los sueltos de una opción sin plato).
  const mainFieldKeys = new Set(
    included
      .filter((item) => choiceOf(item) === 'eaten')
      .flatMap((item) => [
        ...mains.fieldsOf(item).flatMap((field) => field.lineKey ?? []),
        ...looseRowsOf(item).map((row) => row.lineKey),
      ]),
  )

  // Las filas de la tarjeta de quien comió lo del plan, en el orden en que se ven.
  const cardRowsOf = (item: DayPerson): CardRow[] => {
    const { userId } = item.member
    const scope = `${date}|${meal}|${userId}`
    const shown = (food: Food | undefined, base: FieldUnit | null, grams: number | null, prefer: FieldUnit | null = null) =>
      grams === null ? '' : shownAmount(food, base, grams, food ? recallUnit(scope, food.id) : null, prefer)
    const textOfMain = mains.textsOf(userId)
    const fields = mains.fieldsOf(item).map((field): CardRow => {
      const key = mainKey(userId, field.ingredientId)
      const grams = writtenGrams(field, textOfMain(field))
      return { key, name: field.name, grams, planned: field.grams, removed: rows.isRemoved(key), shown: shown(foods.get(field.foodId), field.unit, grams) }
    })
    const loose = looseRowsOf(item).map((row): CardRow => {
      const line = planned.find((candidate) => candidate.key === row.key)
      const grams = row.invalid ? null : gramsFromText(row.text, row.unit)
      return { key: lineKey(row.lineKey), name: row.name, grams, planned: line ? culillos.baseOf(line) : 0, removed: row.edit.removed, shown: shown(row.food, row.unit, grams) }
    })
    const eye = eyeRowsOf(item).map((row): CardRow => {
      const grams = gramsFromText(row.text, row.unit)
      const planned = eyeRows.find((candidate) => candidate.foodId === row.key)?.people.find((person) => person.userId === userId)?.grams ?? 0
      return {
        key: eyeRowKey(row.key, userId),
        name: row.name,
        grams,
        planned,
        removed: row.edit?.removed,
        // Su campo no cambia de unidad.
        shown: grams === null ? '' : shownAmount(undefined, row.unit, grams, null),
      }
    })
    const added = rows.added
      .filter((entryAdded) => entryAdded.userId === userId)
      .map((entryAdded): CardRow => {
        const food = foods.get(entryAdded.foodId)
        const grams = rows.gramsOf(entryAdded)
        const prefer = food ? fieldUnit(food, entryAdded.grams) : null
        return { added: true, replaces: entryAdded.replaces, name: food?.name ?? 'Alimento', grams, planned: 0, shown: shown(food, null, grams, prefer) }
      })
    const rest: CardRow[] = rows.isRemoved(restKey(userId))
      ? [{ key: restKey(userId), name: 'Resto del plato', grams: 0, planned: 0, removed: true, shown: '' }]
      : []
    return [...fields, ...loose, ...eye, ...added, ...rest]
  }

  // Lo que dice la cabecera plegada de una tarjeta.
  const summaryOf = (item: DayPerson): CardSummary => {
    const { userId } = item.member
    const state = stateOf(item)
    const none = { list: null, error: null, kcal: null }
    if (state.choice === 'skipped') return { ...none, status: firstPerson ? 'Me la salté' : 'Se la saltó' }
    if (state.choice === 'away') return { ...none, status: estimatedOf(item) ? 'Fuera' : `Fuera · ${SIZE_TEXT[state.size]}` }
    if (state.choice === 'other') {
      const items = other.appliedOf(item)
      const invalid = invalidOtherName(items, day.catalog)
      const filled = hasOtherContent(items)
      const list = items.map((entryItem) => {
        if (entryItem.kind === 'dish') return day.catalog.dishes.get(entryItem.dishId)?.name ?? 'Plato'
        if (entryItem.kind === 'leftover') {
          const servings = entryItem.servings
          return `${day.catalog.dishes.get(entryItem.dishId)?.name ?? 'Plato'} ${formatNumber(servings)}\u00a0${servings === 1 ? 'ración' : 'raciones'}`
        }
        const food = view.catalog.foods.get(entryItem.foodId)
        const unit = food ? recallUnit(`${date}|${meal}|${userId}`, food.id) : null
        return `${food?.name ?? 'Alimento'} ${shownAmount(food, null, entryItem.grams, unit)}`
      })
      return {
        status: 'Otra cosa',
        list: invalid === null && filled ? list.join(', ') : null,
        error: invalid !== null ? `Revisa la cantidad de ${invalid}.` : filled ? null : `Falta decir qué ${firstPerson ? 'comiste' : 'comió'}.`,
        kcal: items.length > 0 && invalid === null ? otherIntake(items, view, item, entry).kcal : null,
      }
    }
    const { changes, list, invalid } = summarizeRows(cardRowsOf(item))
    return { status: eatenStatus(firstPerson, changes), list, error: invalid === null ? null : `Revisa la cantidad de ${invalid}.`, kcal: null }
  }

  const mainsOf = (item: DayPerson, own: boolean, untitled = false) => (
    <UnitMemoryScope value={`${date}|${meal}|${item.member.userId}`}>
      <MainsEditor
        name={item.member.displayName}
        own={own}
        untitled={untitled}
        fields={mains.fieldsOf(item)}
        foods={foods}
        textOf={mains.textsOf(item.member.userId)}
        error={mains.error?.userId === item.member.userId ? mains.error : null}
        onText={(ingredientId, text) => setMain(item.member.userId, ingredientId, text)}
        editOf={mainEdit(item)}
        fruitOf={fruitOfMain(item)}
        added={addedRows(item)}
        eye={eyeRowsOf(item)}
        loose={looseRowsOf(item)}
        finished={new Set(finishedIds)}
        rest={restRowOf(item)}
        onAdd={() => setSwap({ userId: item.member.userId })}
      />
    </UnitMemoryScope>
  )

  // Lo que se guarda para volver a cargarlo al editar: lo corregido, lo quitado, lo añadido y lo de «otra cosa».
  const detailOf = (item: DayPerson, fromPot: boolean, ended: string[]) => {
    const { userId } = item.member
    if (choiceOf(item) === 'other') {
      return buildMealDetail({ mains: new Map(), lines: new Map(), other: other.appliedOf(item) })
    }
    if (choiceOf(item) !== 'eaten') return undefined
    const lines = new Map(
      parsed.flatMap(({ line, value }): Array<[string, number]> => {
        const theirs = line.owner === userId || (line.owner === null && fromPot)
        // El batido se guarda siempre, aunque no se haya tocado: así consta si se tomó (o, a 0, que no).
        const kept = line.role === 'shake' || (value !== null && Math.abs(value - line.quantity) > 0.05)
        return value !== null && line.role !== 'main' && theirs && kept ? [[line.key, value]] : []
      }),
    )
    // Con la whey «a ojo» no hay línea que salga del stock: «Lo he tomado» la apunta igual.
    if (editedShake?.taken && editing?.userId === userId && !lines.has(editedShake.key)) {
      lines.set(editedShake.key, editedShake.grams)
    }
    const added = activeAdded
      .filter((entryAdded) => entryAdded.userId === userId)
      .map((entryAdded) => ({ ...entryAdded, grams: rows.gramsOf(entryAdded) ?? entryAdded.grams }))
    const byEye = eyeChangesOf(userId).map((change) => ({ foodId: change.food.id, userId, grams: change.grams }))
    const restRemoved = rows.isRemoved(restKey(userId))
    return buildMealDetail({ mains: mains.changesOf(item), lines, other: [], added, finished: ended, byEye, restRemoved })
  }

  const logs = (fromPot: ReadonlySet<string>): MealLog[] =>
    included.map((item) => {
      const { userId } = item.member
      const state = stateOf(item)
      // «Se acabó» lo guarda el servidor en el registro de quien come primero: ahí también va en el detalle.
      const ended = userId === eaters[0] ? finishedIds : []
      const detail = detailOf(item, fromPot.has(userId), ended)
      if (state.choice === 'other') {
        const macros = otherIntake(other.appliedOf(item), view, item, entry)
        return { userId, status: 'other', awaySize: null, macros, fromPot: false, ...(detail ? { detail } : {}) }
      }
      const eats = state.choice === 'eaten'
      const status: MealStatus = eats && adjusted(item) ? 'adjusted' : state.choice
      const away = state.choice === 'away'
      const written = estimatedOf(item)
      const size = away ? (written ? 'normal' : state.size) : null
      const macros = written ?? intakeFor(status, size, plannedOf(item))
      const estimate = away ? logEstimate(state.estimate, written !== null) : undefined
      return {
        userId,
        status,
        awaySize: size,
        macros,
        fromPot: eats && fromPot.has(userId),
        ...(detail ? { detail } : {}),
        ...(estimate ? { estimate } : {}),
      }
    })

  // Lo que se mandaría al guardar ahora mismo: registros, salidas del stock, tanda y «Se acabó».
  const payloadOf = () => {
    const { lines, cooked, fromPot } = confirmationConsumption({
      proposal,
      plan: eaters.length > 0 ? parsed : [],
      others: stockOthers,
      catalog: view.catalog,
      place: cookedPlace,
      started,
    })
    return { logs: logs(fromPot), lines, cooked, finished: finishedIds, fromPot }
  }
  const payloadSignature = () => {
    const { logs: sentLogs, lines, cooked, finished } = payloadOf()
    return JSON.stringify({ logs: sentLogs, lines, cooked, finished })
  }
  if (editing && !presetChange && initialPayloadRef.current === null) {
    initialPayloadRef.current = payloadSignature()
  }

  draft.keep(
    {
      states,
      edits,
      savedLines,
      savedByEye,
      byEyeEdits,
      finished: [...finished],
      alsoIds: [...alsoIds],
      place,
      frozen: [...frozen],
      thawed: [...thawedRef.current],
      removed: rows.removedKeys(),
      added: rows.added,
      addedTexts: rows.texts,
      mainTexts: mains.texts,
      mainSaved: mains.saved,
      others: other.others,
      otherTexts: other.texts,
      scraps: [...culillos.answers],
    },
    initialPayloadRef.current,
  )

  // Devuelve por qué no se ha guardado, o null si se ha guardado.
  const submit = async (): Promise<string | null> => {
    const invalid = (message: string) => {
      setError(message)
      return message
    }
    // Cada aviso de cantidades sale en su tarjeta, en el orden en que se ven; aquí abajo solo los del guardado.
    setError(null)
    setPlanError(null)
    // En el orden en que se ven (primero quienes se preguntan y después los de «también»): se despliega la primera
    // tarjeta con un error y lo suyo es lo que se avisa.
    const cards = [...asked, ...also]
    const wrong = cards.find((item) => summaryOf(item).error !== null)
    if (wrong) openCards([wrong.member.userId], true)
    const checked = wrong ? [wrong] : cards
    if (!mains.check(checked.filter((item) => choiceOf(item) === 'eaten'))) return CHECK_AMOUNTS
    if (!other.check(checked.filter((item) => choiceOf(item) === 'other'), firstPerson)) return CHECK_AMOUNTS
    // Sueltos, añadidos y «a ojo» de esa tarjeta: el foco lo lleva esta pantalla.
    if (wrong) setFocusCard({ userId: wrong.member.userId })
    const bad = planned.find((line) => invalidKeys.has(line.key) && line.owner === wrong?.member.userId) ?? planned.find((line) => invalidKeys.has(line.key))
    if (bad) {
      const message = `Revisa la cantidad de ${lineLabels(planned, day.people).get(bad.key)}.`
      setPlanError({ message })
      return message
    }
    if (activeAdded.some((added) => rows.gramsOf(added) === null)) {
      return invalid('Revisa la cantidad de lo que has añadido.')
    }
    if (eyeInvalid) {
      return invalid(`Revisa la cantidad de ${eyeInvalid.name}.`)
    }
    const nothing = cards.find((item) => choiceOf(item) === 'eaten' && emptied(item))
    if (nothing) {
      openCards([nothing.member.userId], true)
      return invalid(
        firstPerson && cards.length === 1
          ? 'Has quitado todo lo de tu plato. Marca «Otra cosa» o «Saltada».'
          : `Se ha quitado todo lo de ${nothing.member.displayName}. Marca «Otra cosa» o «Se la saltó».`,
      )
    }
    // Issue 298: guardar una edición sin tocar nada no reescribe lo apuntado. El formulario parte
    // del plan (sin `detail`, o con el plan cambiado desde que se confirmó), así que reenviarlo
    // cambiaría las kcal guardadas y volvería a restar líneas que el reemplazo no devuelve (las
    // que salieron a nombre de la comida mientras la otra persona siga confirmada).
    if (editing && initialPayloadRef.current !== null && payloadSignature() === initialPayloadRef.current) {
      for (const item of included) clearDraft(draftKey(item.member.userId, date, meal))
      // Como un guardado que fue bien: salir no pregunta, aunque se hubiera tecleado y deshecho.
      confirmedRef.current = true
      draft.finish()
      navigate(back)
      return null
    }
    setBusy(true)
    if (!confirmedRef.current) {
      const { logs: sentLogs, lines, cooked, finished, fromPot } = payloadOf()
      const send = editing ? replaceMealConfirmation : confirmMeal
      const result = await send(householdId, { date, meal, logs: sentLogs, lines, cooked, finished })
      if (result.error) {
        setBusy(false)
        if (result.error.message === ALREADY_CONFIRMED) onStale(ALREADY_CONFIRMED)
        else if (editing && result.error.message === NOT_FOUND) onStale(STALE_EDIT)
        else setError(result.error.message)
        return result.error.message
      }
      confirmedRef.current = true
      draft.finish()
      await keepAnswered(householdId, scrapAsks.filter((ask) => ask.answer === 'kept'))
      if (!editing) {
        // Fuera o saltada no llevan gesto: la tarjeta no queda «confirmada», sino sin comer.
        eatenBy.current = logs(fromPot).flatMap((log) => (log.status === 'eaten' || log.status === 'adjusted' || log.status === 'other' ? [log.userId] : []))
      }
      for (const item of included) clearDraft(draftKey(item.member.userId, date, meal))
    }
    for (const id of frozen) {
      if (movedRef.current.has(id) || !candidates.some((item) => item.id === id)) continue
      const moved = thawedRef.current.has(id)
        ? await moveStockRefrozen(householdId, id, 'freezer', true)
        : await moveStock(householdId, id, 'freezer')
      if (moved.error) {
        setBusy(false)
        return invalid(FREEZE_PARTIAL)
      }
      movedRef.current.add(id)
    }
    if (direct) direct.onDone(included.map((item) => item.member.userId))
    else {
      if (eatenBy.current.length > 0) markConfirmed({ date, meal, userIds: eatenBy.current })
      navigate(back)
    }
    return null
  }

  // Mejora 45 (2): «Revisar stock» se abre solo si algo necesita atención.
  const writtenLines = outgoing.map((line) => ({ ...line, quantity: lineAmount(line, textOf(line)) ?? line.quantity }))
  const lineStocks = stockPerLine(writtenLines, day.stock, foods)
  const shortCount = writtenLines.filter((line, index) => allocationText(line, lineStocks[index]).short > 0).length
  const stockAttention =
    planError !== null
      ? 'Revisa las cantidades'
      : shortCount > 0
        ? 'Falta stock'
        : invalidKeys.size > 0
          ? 'Revisa las cantidades'
          : eaters.length > 0 && proposal.batch
            ? 'Tanda por cocinar'
            : null
  // Los restos por los que se pregunta (issue 420): solo sobre lo propuesto, no sobre otra cantidad escrita.
  const scrapAsks = outgoing.flatMap((line): ScrapAsk[] => {
    const culillo = culillos.culilloOf(line)
    const foodId = foodOfLine(line)
    const item = culillo && day.stock.find((entry) => entry.id === culillo.itemId)
    const quantity = lineAmount(line, textOf(line))
    if (!culillo || !item || foodId === null || quantity === null || Math.abs(quantity - culillo.base) >= 0.01) return []
    const { grams, taken, answer } = culillo
    return [{ foodId, lineKey: line.key, name: foods.get(foodId)?.name ?? line.name, taken, grams, location: item.location, answer }]
  })
  const openScraps = scrapAsks.filter((ask) => ask.answer === null).length
  const stockNote = openScraps > 0 ? `${openScraps} ${openScraps === 1 ? 'resto' : 'restos'} por revisar` : null
  // Con restos sigue abierto aunque estén contestados: plegarlo escondería «Deshacer».
  const stockNeedsOpen = stockAttention !== null || scrapAsks.length > 0
  const [stockOpen, setStockOpen] = useState<boolean | null>(null)
  const hasLogistics = (eaters.length > 0 && (outgoing.length > 0 || finishRows.length > 0 || proposal.batch !== null)) || candidates.length > 0

  // Lo de quien se añade con «también», plegado tras su resumen (#361).
  const alsoPanel = (item: DayPerson) => {
    const { userId, displayName } = item.member
    const open = fold.open[userId] ?? false
    const { list, error: cardError } = summaryOf(item)
    const titleId = `also-${userId}`
    return (
      <div data-person-card={userId} className="rounded-inner bg-secondary">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${titleId}-body`}
          aria-labelledby={titleId}
          className="flex min-h-12 w-full items-center gap-2 rounded-inner px-3 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
          onClick={() => toggleCard(userId)}
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span id={titleId} className="text-body font-[650] break-words">
              Lo que comió {displayName}
            </span>
            {!open && list && <span className="line-clamp-2 text-[13.5px] tabular-nums break-words text-muted-foreground">{list}</span>}
            {!open && cardError && <CardError message={cardError} />}
          </span>
          <ChevronDown
            className={`size-5 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
            strokeWidth={1.9}
            aria-hidden
          />
        </button>
        <Collapse id={`${titleId}-body`} open={open} instant={fold.instant}>
          <div className="px-2.5 pb-2.5">{mainsOf(item, false, true)}</div>
        </Collapse>
      </div>
    )
  }

  const sent = useRef(false)
  useEffect(() => {
    if (!direct || sent.current) return
    sent.current = true
    void submit().then((failure) => {
      if (failure !== null) direct.onFail(failure)
    })
    // Solo al abrirse: se guarda una vez, con lo que hay de partida.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const whoNames = included.map((item) => item.member.displayName)
  const confirmLabel = firstPerson && whoNames.length === 1 ? 'Confirmar' : `Confirmar a ${whoNames.length > 1 ? `${whoNames.slice(0, -1).join(', ')} y ${whoNames.at(-1)}` : whoNames[0]}`
  const planEaters = asked.filter((item) => !item.awayMeals.includes(meal))
  const title = shownEntry(entry, planEaters).option?.name ?? 'Comida'
  const cook = proposal.batch
  if (direct) return null
  // Crear un alimento desde «Otra cosa» sustituye la pantalla sin perder lo apuntado, como en la comida extra.
  if (newFood.creating) {
    return (
      <QuickFoodForm
        initial={quickFoodDraft({ name: newFood.prefill.name, mercadonaProduct: newFood.prefill.product ?? null, skipNameSearch: newFood.prefill.manual })}
        backLabel="Volver a la comida"
        context="Para «Comí otra cosa»"
        busy={newFood.busy}
        error={newFood.error}
        onSubmit={(_, input) => void newFood.save(input)}
        onCancel={newFood.cancel}
      />
    )
  }
  return (
    <div
      className="contents"
      onInput={(event) => {
        if (event.currentTarget.contains(event.target as Node)) typedRef.current = true
      }}
    >
      <LeaveGuard when={() => typedRef.current && !confirmedRef.current} question="¿Salir sin confirmar la comida?" />
      <BackLink to={back} label="Hoy" />
      <PageHeader title={title} subtitle={`${MEAL_LABEL[meal]} · ${formatDayInline(date)}${editing ? ' · editando lo apuntado' : ''}`} />
      <div className="flex flex-col gap-2">
        {takingShake && <p className="text-body font-[650]">Batido incluido. Guarda para apuntarlo.</p>}
        {asked.length > 1 && (
          <Pills<Choice | 'mixed'>
            variant="bar"
            label="¿Cómo fue?"
            value={allChoice}
            options={ALL_OPTIONS}
            onChange={(value) => value !== 'mixed' && setAll(value)}
          />
        )}
        {asked.map((item) => (
          <PersonPanel
            key={item.member.userId}
            item={item}
            option={mixed ? optionOf(item)?.name : undefined}
            state={states[item.member.userId]}
            kcal={kcalOf(item)}
            badAmount={stateOf(item).choice === 'eaten' && badAmount(item)}
            first={firstPerson}
            alone={asked.length === 1}
            planless={planless}
            compact={asked.length > 1}
            differs={allChoice === 'mixed'}
            other={otherCardOf(item)}
            fold={
              asked.length > 1
                ? {
                    ...summaryOf(item),
                    open: fold.open[item.member.userId] ?? false,
                    instant: fold.instant,
                    onToggle: () => toggleCard(item.member.userId),
                  }
                : undefined
            }
            onChange={(next) => setPerson(item.member.userId, next)}
            away={
              <EatOutEstimate
                householdId={householdId}
                meal={meal}
                name={item.member.displayName}
                asking={firstPerson ? '¿Qué comiste?' : `¿Qué comió ${item.member.displayName}?`}
                draft={stateOf(item).estimate}
                onChange={(estimate) => setEstimate(item.member.userId, estimate)}
                size={stateOf(item).size}
                sizeLabel={`Cuánto comió ${item.member.displayName} fuera`}
                hasMacros={estimatedOf(item) !== null}
                onSize={(size) =>
                  setPerson(item.member.userId, { ...stateOf(item), size, estimate: clearEstimate(stateOf(item).estimate) })
                }
              />
            }
          >
            {mainsOf(item, firstPerson)}
          </PersonPanel>
        ))}
        {(day.people.some((item) => logOf(item)) || companions.length > 0) && (
          <Card>
            {day.people.map((item) => {
              const log = logOf(item)
              return log ? (
                <p key={item.member.userId} className="text-body break-words">
                  <PersonDot name={item.member.displayName} person={item.person} />
                  <span>: ya confirmado ({logText(log)})</span>
                </p>
              ) : null
            })}
            {companions.map((item) => (
              <div key={item.member.userId} className="flex flex-col gap-2">
                <CheckboxRow
                  label={`${item.member.displayName} también: ${alsoIds.has(item.member.userId) && mains.isChanged(item) ? 'comió lo corregido' : 'comió lo del plan'}`}
                  detail={alsoDetail(item)}
                  checked={alsoIds.has(item.member.userId)}
                  onChange={(checked) => toggleAlso(item.member.userId, checked)}
                />
                {also.includes(item) && alsoPanel(item)}
              </div>
            ))}
          </Card>
        )}

        {hasLogistics && (
          <ReviewStock
            open={stockOpen ?? stockNeedsOpen}
            onToggle={() => setStockOpen((current) => !(current ?? stockNeedsOpen))}
            attention={stockAttention}
            note={stockNote}
          >
          {eaters.length > 0 && outgoing.length > 0 && (
            <UnitMemoryScope value={`${date}|${meal}|stock`}>
              <PlanStockCard
                lines={outgoing}
                people={day.people}
                textOf={textOf}
                invalid={invalidKeys}
                stock={day.stock}
                foods={day.catalog.foods}
                error={planError}
                onText={setLine}
                scraps={scrapAsks}
                onScrap={answerScrap}
                editOf={lineEdit}
                fieldKeys={mainFieldKeys}
                onReveal={(userId) => flushSync(() => openCards([userId], true))}
              />
            </UnitMemoryScope>
          )}

          {eaters.length > 0 && <ByEyeList rows={finishRows} onToggle={toggleFinished} />}

          {eaters.length > 0 && cook && (
            <Card>
              <CardTitle>Cocinas la tanda</CardTitle>
              <p className="text-body">
                Salen {cook.servings} raciones: {cook.eatenNow} para hoy y {cook.leftovers} para guardar.
              </p>
              <Segmented<StorageLocation>
                showLabel
                label={`Dónde guardas las ${cook.leftovers} raciones`}
                options={PLACE_OPTIONS}
                value={cookedPlace}
                onChange={setPlace}
              />
            </Card>
          )}

          {candidates.length > 0 && (
            <FreezeCard
              items={candidates}
              catalog={day.catalog}
              checked={frozen}
              onChange={(id, checked, thawed) => {
                if (checked && thawed) thawedRef.current.add(id)
                else thawedRef.current.delete(id)
                setFrozen((current) => {
                  const next = new Set(current)
                  if (checked) next.add(id)
                  else next.delete(id)
                  return next
                })
              }}
            />
          )}
          </ReviewStock>
        )}

        <p className="text-label font-normal text-muted-foreground">{NOTE}</p>
        <StickySaveBar>
          {error && (
            <p role="alert" className="text-body text-destructive">
              {error}
            </p>
          )}
          <Button type="button" className="w-full" disabled={busy} onClick={() => void submit()}>
            {busy ? 'Guardando…' : takingShake ? 'Guardar con el batido' : editing ? 'Guardar cambios' : consumers > 0 ? confirmLabel : 'Guardar'}
          </Button>
        </StickySaveBar>
      </div>
      <ExclusionFlow
        householdId={householdId}
        userId={never?.userId ?? ''}
        name={never ? (personOf(never.userId)?.member.displayName ?? '') : ''}
        mine={never?.userId === me}
        target={never?.foodId}
        onClose={() => setNever(null)}
        onSaved={() => {
          // También esta comida: se vuelve a proponer lo suyo con lo nuevo.
          if (never) {
            resetEdits(new Set([never.userId]), true)
            mains.forget(never.userId)
          }
          onExcluded?.()
        }}
      />
      <SwapFoodSheet
        title={swap?.from ? `Cambiar ${swap.from.food.name}` : 'Añadir un alimento'}
        options={swapChoices}
        open={swap !== null}
        onOpenChange={(open) => !open && setSwap(null)}
        onPick={pick}
      />
    </div>
  )
}
