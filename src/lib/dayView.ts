import { applyCompensation, applyToPerson, type Lightening } from '@/lib/compensationApply'
import type { CompensationRecord } from '@/lib/compensationRecord'
import type { Reserved } from '@/lib/lightDinnerStock'
import { acceptedSwaps } from '@/lib/foodEquivalence'
import { personalEntry, sameVariant, type PersonExclusions } from '@/lib/foodExclusions'
import { personExclusions } from '@/lib/foodExclusionsDay'
import { buildDayMenu, dietForMeal, personMenu, plannedOption, type MenuEntry } from '@/lib/dayMenu'
import { computeDayPortions, type Catalog, type DayPortions } from '@/lib/dayPortions'
import { MEAL_ORDER, type MealType } from '@/lib/dietLabels'
import { DEFAULT_MEAL_TIMES, type MealTimes } from '@/lib/mealSchedule'
import type { ShakeMeal } from '@/lib/profiles'
import { rotationWeekOn } from '@/lib/diets'
import { sortExtraMeals, type ExtraMeal } from '@/lib/extraMeals'
import type { FoodPresence } from '@/lib/foodPresence'
import type { MealAddition } from '@/lib/mealAdditions'
import { addedMacrosByMeal, shakeAdditionOf, type AddedMacros } from '@/lib/mealAdditionsView'
import type { MealConfirmation } from '@/lib/mealLogs'
import type { Member } from '@/lib/household'
import type { StockItem } from '@/lib/stock'
import type { DayData } from '@/lib/today'
import type { CookingBatch } from '@/lib/planResolve'
import type { Profile } from '@/lib/profiles'
import { targetFor, type TargetStatus } from '@/lib/targets'
import { trendLine, type TrendLine } from '@/lib/weightTrend'

export type DayPerson = {
  member: Member
  profile: Profile | null
  person: 1 | 2
  status: TargetStatus
  portions: DayPortions | null
  // Issue 244: lo que no come. `menu` y `planMenu` ya vienen personalizados con ello.
  exclusions?: PersonExclusions
  // Comidas del día que esta persona hace fuera (plan): no tienen cantidades.
  awayMeals: MealType[]
  // Lo que come esta persona: el menú de la casa con sus opciones propias. Con «el batido sustituye a la comida», la
  // comida sustituida lleva una opción vacía (sin fijos, platos ni principales): quien lea `menu` no cuenta nada de ella.
  menu: MenuEntry[]
  // El mismo menú sin esa sustitución: lo que hay que dar al motor para recalcular el día (`homePortions`).
  planMenu: MenuEntry[]
  // Lo añadido a sus comidas de hoy (fase 36 C): suma sobre `portions`, que no lo conoce.
  additions: MealAddition[]
  // Los macros de esa suma por comida, ya con el batido que sustituye al del comodín (mealAdditionsView.ts).
  addedMacros: AddedMacros
  // Su horario de comidas: a qué hora cuenta lo que se deriva solo para esta persona (pendingMeals.ts).
  mealTimes: MealTimes
  // Fase 43: la tendencia del peso («77,8 kg · −0,3 kg/sem»); null sin ritmo fiable. Opcional para quien arma una persona a mano.
  trend?: TrendLine | null
  // Comidas con cantidades aligeradas (issue 108): la etiqueta «Aligerada». Sin motivo ni cifras.
  lightened?: MealType[]
  // De ellas, las que se cambian por una cena ligera (issue 169).
  substituted?: MealType[]
}
export type DayView = {
  menu: MenuEntry[]
  // La casa ya tiene alguna dieta (aunque ninguna cubra el día).
  hasDiets: boolean
  people: DayPerson[]
  catalog: Catalog
  // Alimento pedido → el equivalente de casa que se ha aceptado usar (mejora 87).
  swaps?: ReadonlyMap<string, string>
  // «Semana 2 · Dieta de noviembre» de la dieta de la primera comida del día.
  dietLabel: string | null
  // Envases con cantidad: de ahí salen los avisos de cada comida.
  stock: StockItem[]
  // «Hay / no hay» de los alimentos a ojo sin envases.
  presence: Map<string, FoodPresence>
  // Comidas del día ya confirmadas.
  confirmations: MealConfirmation[]
  // Tandas con comidas en la semana del día (recortadas a la semana).
  batches: CookingBatch[]
  // Comidas puntuales de ese día (fase 48), por hora. Opcional para quien arma una vista a mano.
  extraMeals?: ExtraMeal[]
  // Los aligerados de ese día ya aplicados a `people` (issue 108).
  lightenings?: Lightening[]
  // El estado guardado que puede leer quien mira: el suyo (el MCP, con su clave, lee el de toda la casa).
  records?: CompensationRecord[]
  // Opciones propias marcadas «Sirve como cena ligera».
  lightDinnerIds?: string[]
  // Lo que el resto del plan tiene pedido hasta la próxima compra (issue 274). Sin cargar (o si falla) no se ofrece
  // cena ligera; `null` mientras llega, y la propuesta espera.
  reserved?: Reserved | null
  // El día sin aligerar, para reevaluar; solo si hay algo aplicado.
  uncompensated?: DayView
}

// «Día sin plan» (mejora 104): la persona tiene fuera en el plan todas las comidas del día que piden
// confirmación. No es comer fuera por defecto: en «Hoy» esas comidas van vacías y solo cuentan si se registra
// algo (otra cosa en casa, fuera, saltada o, al final, lo del plan). Una sola comida fuera no es un día sin
// plan y sigue resolviéndose sola como «Fuera». La comida que crea el batido no decide: es de quien lo necesita.
export function isNoPlanDay(person: Pick<DayPerson, 'awayMeals'>, menu: MenuEntry[]): boolean {
  const planned = menu.filter((entry) => !entry.isFree && entry.option !== null && !entry.shakeCreated)
  return planned.length > 0 && planned.every((entry) => person.awayMeals.includes(entry.meal))
}

// Mediodía para que el cambio de hora no mueva la fecha al construir la fecha local.
const localNoon = (date: string) => new Date(`${date}T12:00:00`)

function dietLabelOf(menu: MenuEntry[], date: string): string | null {
  const diet = menu[0]?.diet
  if (!diet) return null
  return diet.rotationWeeks === 1 ? diet.name : `Semana ${rotationWeekOn(diet, date)} · ${diet.name}`
}

const awayMealsOf = (data: DayData, userId: string, date: string): MealType[] =>
  data.plan.away.filter((entry) => entry.date === date && entry.userId === userId).map((entry) => entry.meal)

// Para quien come fuera, esa comida cuenta como libre: guarda su parte del objetivo y no se compensa en el resto del día.
const menuFor = (menu: MenuEntry[], awayMeals: MealType[]): MenuEntry[] =>
  menu.map((entry) => (awayMeals.includes(entry.meal) ? { ...entry, isFree: true } : entry))

const optionOf = (menu: MenuEntry[], meal: MealType) => menu.find((entry) => entry.meal === meal)

// ¿Es una opción de su bloque? El plato de «Otra cosa» se monta como opción y no lo es.
const isFromSlot = (entry: MenuEntry | undefined) =>
  entry?.slot.options.some((option) => option.id === entry.option?.id) ?? false

// Entre cuántos se reparte lo de la tanda en cada comida: quienes (de `others`, los menús de la gente con objetivo)
// comen la misma opción que `menu`. Un plato que no es una opción del bloque (el de «Otra cosa») se reparte como la
// opción planificada de la persona.
const dinersOf = (menu: MenuEntry[], planned: MenuEntry[], others: MenuEntry[][]) => (meal: MealType) => {
  const entry = optionOf(menu, meal)
  const id = (isFromSlot(entry) ? entry : optionOf(planned, meal))?.option?.id
  return others.filter((other) => optionOf(other, meal)?.option?.id === id).length
}

// La persona sin «el batido sustituye a la comida»: para calcular la ración de un plato que sí se come en esa comida.
export const withoutShakeSwap = (person: DayPerson): DayPerson =>
  person.profile
    ? {
        ...person,
        profile: { ...person.profile, shakeReplacesMeal: false },
        additions: person.additions.map((item) => (item.kind === 'shake' ? { ...item, replacesMeal: false } : item)),
      }
    : person

// Lo aceptado al aligerar vale también al recalcular el día.
const lighten = (view: DayView, person: DayPerson): DayPerson =>
  (view.lightenings ?? [])
    .filter((item) => item.userId === person.member.userId)
    .reduce((current, item) => applyToPerson(view, current, item), person)

// Las cantidades de una persona contando con que come en casa en `meal`, sin aligerar.
function computeAtHome(view: DayView, person: DayPerson, meal: MealType, menu: MenuEntry[]): DayPortions | null {
  if (person.status.status !== 'ready' || !person.profile) return null
  const away = person.awayMeals.filter((item) => item !== meal)
  const { userId } = person.member
  const ready = view.people.filter((item) => item.portions !== null || item.member.userId === userId)
  // Con otra opción del bloque en `menu`, esta persona cuenta como comensal de ella.
  const menuOf = (item: DayPerson) => (item.member.userId === userId && isFromSlot(optionOf(menu, meal)) ? menu : item.planMenu)
  return computeDayPortions(
    menuFor(menu, away),
    { userId, target: person.status.target, profile: person.profile, shakeAddition: shakeAdditionOf(person), awayMeals: away, exclusions: person.exclusions },
    view.catalog,
    dinersOf(menu, person.planMenu, ready.map(menuOf)),
  )
}

// Las cantidades del día de una persona contando con que come en casa en `meal`, aunque el plan le tuviera fuera.
// `menu` permite calcularlas con otra opción en esa comida (fase 20). null sin objetivo (perfil o medida).
export function homePortions(view: DayView, person: DayPerson, meal: MealType, menu: MenuEntry[] = person.planMenu): DayPortions | null {
  const portions = computeAtHome(view, person, meal, menu)
  return portions && lighten(view, { ...person, menu: menu.map((entry) => personalEntry(entry, person.exclusions, view.catalog)), portions }).portions
}

// La persona tal como queda si come en casa en `meal`: quien la tenía «Fuera» no tiene cantidades en `portions`.
export function eatingAtHome(view: DayView, person: DayPerson, meal: MealType): DayPerson {
  if (!person.awayMeals.includes(meal)) return person
  const portions = computeAtHome(view, person, meal, person.planMenu)
  return lighten(view, {
    ...person,
    portions,
    menu: withoutReplaced(person.planMenu, portions),
    // Lo añadido se mide contra el batido de estas cantidades: si no, uno que lo sustituye contaría dos veces.
    addedMacros: addedMacrosByMeal(person.additions, portions?.shake ?? null, view.catalog),
    awayMeals: person.awayMeals.filter((item) => item !== meal),
  })
}

export type HypotheticalShake = { meal: ShakeMeal; foodId: string; grams: number; replacesMeal: boolean }

// La persona con ese batido puesto en lugar del que tuviera (null = sin ninguno añadido), recalculando su día. Es como se
// prueban las opciones antes de guardarlas (issue 364). `forceShake`: pide la dosis del comodín aunque no haga falta.
export function withShake(view: DayView, person: DayPerson, shake: HypotheticalShake | null, { forceShake = false } = {}): DayPerson {
  const { profile } = person
  if (person.status.status !== 'ready' || !profile) return person
  const { userId } = person.member
  const others = person.additions.filter((item) => item.kind !== 'shake')
  const additions: MealAddition[] = shake ? [...others, { ...shake, id: 'hypothetical', date: '', userId, kind: 'shake' }] : others
  // La comida que crea el batido no es de la dieta: la vuelve a crear el motor si toca.
  const planned = (menu: MenuEntry[]) => menu.filter((entry) => !entry.shakeCreated)
  const own = planned(person.planMenu)
  const ready = view.people.filter((item) => item.portions !== null || item.member.userId === userId)
  const portions = computeDayPortions(
    menuFor(own, person.awayMeals),
    { userId, target: person.status.target, profile, shakeAddition: shake, awayMeals: person.awayMeals, exclusions: person.exclusions },
    view.catalog,
    dinersOf(own, own, ready.map((item) => planned(item.planMenu))),
    { forceShake },
  )
  return lighten(view, {
    ...person,
    portions,
    menu: withoutReplaced(person.planMenu, portions),
    additions,
    addedMacros: addedMacrosByMeal(additions, portions.shake, view.catalog),
  })
}

// La dosis que el motor daría al comodín del plan puesto en `to`, sustituyendo o no a esa comida. null sin dosis posible.
export function shakeDoseAt(view: DayView, person: DayPerson, to: ShakeMeal, replacesMeal: boolean): { foodId: string; grams: number } | null {
  const foodId = person.profile?.shakeFoodId
  if (!person.profile?.shakeEnabled || !foodId) return null
  // `to` como comida del batido: si la del perfil es libre ese día, el motor no lo pondría en ninguna.
  const there = { ...person, profile: { ...person.profile, shakeMeal: to } }
  const { portions } = withShake(view, there, { meal: to, foodId, grams: 0, replacesMeal }, { forceShake: true })
  return portions?.shake?.meal === to ? { foodId, grams: portions.shake.grams } : null
}

export type MealGroup = { entry: MenuEntry; people: DayPerson[] }

// La versión de esa comida que come `person`: la suya si es la misma opción; si no, la de `entry` con lo que no come.
export function personEntry(entry: MenuEntry, person: DayPerson, catalog: Catalog): MenuEntry {
  const own = optionOf(person.menu, entry.meal)
  return own && own.option?.id === entry.option?.id ? own : personalEntry(entry, person.exclusions, catalog)
}

// Si todo el grupo come lo mismo, la entrada del grupo es su versión; si no, la de la dieta (cada uno, `personEntry`).
function sharedEntry(entry: MenuEntry, people: DayPerson[]): MenuEntry {
  const [first, ...rest] = people.map((person) => optionOf(person.menu, entry.meal))
  if (!first?.option?.base || first.option.id !== entry.option?.id) return entry
  return rest.every((other) => other && sameVariant(first, other)) ? first : entry
}

// Reparte `people` según la opción que come cada uno en la comida de `house`; la de la casa va primero y el resto en
// el orden del bloque. Solo salen las opciones que come alguien; una comida libre o sin opción no tiene grupos.
export function optionGroups(house: MenuEntry, people: DayPerson[]): MealGroup[] {
  if (house.isFree || house.option === null) return []
  const houseId = house.option.id
  const inSlot = [house.option, ...house.slot.options.filter((option) => option.id !== houseId)]
  // La comida que el batido sustituye es una opción vacía que no es del bloque: va aparte, después de las del bloque.
  const replaced = people.flatMap((person) => {
    const option = optionOf(person.menu, house.meal)?.option
    return option && !inSlot.some((item) => item.id === option.id) ? [option] : []
  })
  const ordered = [...inSlot, ...replaced.filter((option, index) => replaced.findIndex((item) => item.id === option.id) === index)]
  return ordered.flatMap((option): MealGroup[] => {
    const eating = people.filter((person) => (optionOf(person.menu, house.meal)?.option?.id ?? houseId) === option.id)
    return eating.length > 0 ? [{ entry: sharedEntry({ ...house, option }, eating), people: eating }] : []
  })
}

// La opción con la que se presenta la comida de `house`: si todos los de `people` comen la misma, esa; si no (o no
// come nadie), la de la casa cuando alguien la come.
export function shownEntry(house: MenuEntry, people: DayPerson[]): MenuEntry {
  const groups = optionGroups(house, people)
  const ofHouse = groups.find((group) => group.entry.option?.id === house.option?.id)
  return (groups.length > 1 ? ofHouse : undefined)?.entry ?? groups[0]?.entry ?? house
}

// Quienes comen en casa esa comida, agrupados por la opción que comen. `eaters` (quienes comen ahora, al confirmar)
// sustituye a «no está fuera según el plan»; quien el plan tenía fuera sale con sus cantidades en casa.
export function mealGroups(view: DayView, meal: MealType, eaters?: string[]): MealGroup[] {
  const house = optionOf(view.menu, meal)
  if (!house) return []
  const eating = view.people.filter((person) =>
    eaters ? eaters.includes(person.member.userId) : !person.awayMeals.includes(meal),
  )
  return optionGroups(house, eating.map((person) => eatingAtHome(view, person, meal)))
}

// El id de esa opción vacía es el mismo para todos: quienes sustituyen la comida van juntos, aparte de quienes la comen.
const REPLACED_OPTION_ID = 'replaced-by-shake'

// El menú de quien toma el batido en lugar de una comida: esa comida pasa a una opción vacía.
function withoutReplaced(menu: MenuEntry[], portions: DayPortions | null): MenuEntry[] {
  return menu.map((entry) => {
    if (!entry.option || !portions?.meals[entry.meal]?.replacedByShake) return entry
    // Sin `base` ni `dishes`: no es la opción de la dieta, así que no hay «Sin …» que contar.
    const option = { ...entry.option, id: REPLACED_OPTION_ID, name: 'Batido', description: null, items: [], itemGroups: [], base: undefined }
    return { ...entry, option, dishes: undefined }
  })
}

// La comida que crea el batido (mejora 103): no es un bloque de la dieta, es solo el batido de quien lo necesite.
function shakeCreatedEntry(data: DayData, menu: MenuEntry[], date: string, meal: MealType): MenuEntry | null {
  const diet = dietForMeal(data.diets, date, meal) ?? menu[0]?.diet
  if (!diet) return null
  const option = { id: 'shake-created', name: 'Batido', description: null, selected: true, own: false, itemGroups: [], items: [] }
  const slot = { id: `shake-created-${meal}`, meal, week: null, weekday: null, isFree: false, options: [option], allOptions: [option] }
  return { meal, diet, slot, option, isFree: false, shakeCreated: true }
}

// El día de la casa: menú vigente y cantidades de cada persona que tenga perfil y medida.
export function buildDayView(data: DayData, date: string): DayView {
  const dietMenu = buildDayMenu(data.dietsById, data.diets, date, plannedOption(data.plan.choices, date))
  const catalog: Catalog = {
    foods: new Map(data.foods.map((food) => [food.id, food])),
    dishes: new Map(data.dishes.map((dish) => [dish.id, dish])),
  }
  const exclusionsOf = personExclusions(data, dietMenu, date, catalog)
  const statuses = data.members.map((member) => {
    const profile = data.profiles.find((item) => item.userId === member.userId) ?? null
    const measurements = data.measurements.filter((item) => item.userId === member.userId)
    return { member, profile, status: targetFor(profile, measurements, localNoon(date), data.activity, data.periods) }
  })
  const menuOf = (houseMenu: MenuEntry[], userId: string) =>
    personMenu(houseMenu, data.plan.personChoices, date, userId, data.dietsById).map((entry) => personalEntry(entry, exclusionsOf(userId), catalog))
  const readyMenus = statuses.filter((item) => item.status.status === 'ready').map((item) => menuOf(dietMenu, item.member.userId))

  // Primero las cantidades sobre el menú de la dieta: de ahí sale si el batido de alguien crea su comida (mejora 103).
  const computed = statuses.map(({ member, profile, status }) => {
    const awayMeals = awayMealsOf(data, member.userId, date)
    const own = menuOf(dietMenu, member.userId)
    const additions = (data.additions ?? []).filter((item) => item.userId === member.userId && item.date === date)
    const portions =
      status.status === 'ready' && profile
        ? computeDayPortions(
            menuFor(own, awayMeals),
            { userId: member.userId, target: status.target, profile, shakeAddition: shakeAdditionOf({ additions }), awayMeals, exclusions: exclusionsOf(member.userId) },
            catalog,
            dinersOf(own, own, readyMenus),
          )
        : null
    return { member, profile, status, awayMeals, additions, portions }
  })
  // Una sola comida creada aunque la necesiten dos personas, en su sitio del día.
  const createdMeals = [...new Set(computed.flatMap((item) => item.portions?.shakeCreatedMeal ?? []))]
  const menu = MEAL_ORDER.flatMap((meal): MenuEntry[] => {
    const entry = dietMenu.find((candidate) => candidate.meal === meal)
    if (entry) return [entry]
    if (!createdMeals.includes(meal)) return []
    const created = shakeCreatedEntry(data, dietMenu, date, meal)
    return created ? [created] : []
  })

  const people = computed.map(({ member, profile, status, awayMeals, additions, portions }): DayPerson => {
    const own = menuOf(menu, member.userId)
    return {
      member,
      profile,
      person: member.color === 'p2' ? 2 : 1,
      status,
      portions,
      exclusions: exclusionsOf(member.userId),
      awayMeals,
      menu: withoutReplaced(own, portions),
      planMenu: own,
      additions,
      addedMacros: addedMacrosByMeal(additions, portions?.shake ?? null, catalog),
      mealTimes: data.mealTimes?.get(member.userId) ?? DEFAULT_MEAL_TIMES,
      trend: trendLine(
        data.measurements.filter((item) => item.userId === member.userId),
        date,
      ),
    }
  })
  const plain: DayView = { menu, hasDiets: data.diets.length > 0, people, catalog, swaps: acceptedSwaps(data.swaps ?? [], catalog.foods), dietLabel: dietLabelOf(menu, date), stock: data.stock, presence: data.presence, confirmations: data.confirmations, batches: data.plan.batches, extraMeals: sortExtraMeals((data.extraMeals ?? []).filter((extra) => extra.date === date)), lightDinnerIds: data.lightDinnerIds ?? [] }
  const records = (data.records ?? []).filter((item) => item.date === date)
  const lightenings = (data.lightenings ?? []).filter((item) => item.date === date)
  if (lightenings.length === 0) return { ...plain, records }
  const applied = lightenings.reduce((view, item) => applyCompensation(view, date, item), plain)
  return { ...applied, records, lightenings, uncompensated: plain }
}
