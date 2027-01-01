import type { MenuEntry } from '@/lib/dayMenu'
import { fixedLines } from '@/lib/dayPortions'
import { mealGroups, personEntry, type DayView } from '@/lib/dayView'
import { dishOf } from '@/lib/foodExclusions'
import { additionsOf, replacesShake } from '@/lib/mealAdditionsView'
import type { MealType } from '@/lib/dietLabels'
import { mondayOf } from '@/lib/dates'
import { extraTitle } from '@/lib/extraMeals'
import type { CookingBatch } from '@/lib/planResolve'

export type PersonWithoutTarget = { userId: string; name: string }
export type NeedNote = 'batch' | 'shake' | 'extra' | 'restock'
// Para qué comida es una parte de la necesidad: plato (o nombre de la opción si es un alimento suelto; null = batido).
// `prep`: corte o preparación del alimento en ese plato («en filetes»); ausente si no se guardó.
export type NeedUse = {
  date: string
  meal: MealType
  dishName: string | null
  grams: number
  prep?: string | null
  // Añadido a esa comida: va en ella aunque sea de una tanda.
  added?: boolean
  // Issue 244: «Ana, en vez de salmón»: de quién es y a qué alimento sustituye.
  replaces?: string
  userId?: string
  // Cuántas comidas lleva la tanda de la que sale (#309); ausente si no es de una tanda.
  batchMeals?: number
}
export type FoodNeed = {
  foodId: string
  grams: number
  // Gramos de principales: lo que escala con el objetivo y lleva margen en la compra (≤ grams).
  scalableGrams: number
  toTaste: boolean
  notes: NeedNote[]
  // Primer día de la lista en que hace falta (también si es «a gusto»); null si no hay ninguno.
  firstDate: string | null
  // De qué comidas sale (en el total y en cada semana); las de «a gusto» no llevan gramos y no entran.
  uses: NeedUse[]
  // Partes de `grams` que no salen de ninguna comida del plan (#309): comidas puntuales y lo añadido a mano.
  extraG?: number
  manualG?: number
}
// Cada aportación suelta a una necesidad, sin agrupar (issue 359: en qué comidas se gasta un alimento). No la usa la
// compra: va aparte de `uses` para no cambiar lo que ella enseña.
export type NeedLine = {
  foodId: string
  // El día de la comida (no el de cocinar).
  date: string
  // null = comida puntual.
  meal: MealType | null
  // Plato u opción; null = batido.
  dishName: string | null
  // null = «a gusto».
  grams: number | null
  // null = lo de la olla común, sin repartir.
  userId: string | null
  batch?: CookingBatch
  replaces?: string
}
export type CoveredMeal = { date: string; meal: MealType; dishId: string; servings: number }
export type NeedsResult = {
  needs: Map<string, FoodNeed>
  // Lo mismo repartido por semana: lunes → alimento → necesidad de esa semana (`firstDate` dentro de ella).
  byWeek: Map<string, Map<string, FoodNeed>>
  coveredMeals: CoveredMeal[]
  // Quienes comen pero no tienen perfil o medida: sus raciones principales no entran.
  peopleWithoutTarget: PersonWithoutTarget[]
}
export type NeedsInput = {
  days: Array<{ date: string; view: DayView }>
  batches: CookingBatch[]
  // Raciones listas por plato (preparedByDish).
  prepared: Map<string, number>
  // Hoy (ISO): una tanda que se cocinó antes ya está hecha y no vuelve a la lista.
  today: string
  // El primer día que se cuenta (por defecto, hoy): una tanda cocinada antes ya es de otra lista.
  from?: string
  // El último (por defecto, todos). De los días de `days` que van después solo entra lo de las tandas que se cocinan
  // hasta entonces: la olla se compra entera para el día de cocinar.
  until?: string
}

const inBatch = (batch: CookingBatch | undefined) => (batch ? { batchMeals: batch.meals.length } : {})

export const emptyNeed = (foodId: string): FoodNeed => ({ foodId, grams: 0, scalableGrams: 0, toTaste: false, notes: [], firstDate: null, uses: [] })
const earliest = (current: string | null, date: string) => (current === null || date < current ? date : current)

// Suma los gramos al uso de la misma comida y plato (varios comensales o líneas del mismo alimento).
function withUse(uses: NeedUse[], use: NeedUse): NeedUse[] {
  const same = uses.findIndex((other) => other.date === use.date && other.meal === use.meal && other.dishName === use.dishName && (other.prep ?? null) === (use.prep ?? null) && Boolean(other.added) === Boolean(use.added) && other.replaces === use.replaces && other.userId === use.userId)
  if (same === -1) return [...uses, use]
  return uses.map((other, index) => (index === same ? { ...other, grams: other.grams + use.grams } : other))
}

// Acumula el total y el reparto por semana (lunes de la fecha) en una sola pasada.
class Accumulator {
  readonly needs = new Map<string, FoodNeed>()
  readonly byWeek = new Map<string, Map<string, FoodNeed>>()

  private update(foodId: string, date: string, change: (current: FoodNeed) => FoodNeed, use?: NeedUse) {
    const week = mondayOf(date)
    const weekNeeds = this.byWeek.get(week) ?? new Map<string, FoodNeed>()
    this.byWeek.set(week, weekNeeds)
    for (const target of [this.needs, weekNeeds]) {
      const current = target.get(foodId) ?? emptyNeed(foodId)
      const next = { ...change(current), firstDate: earliest(current.firstDate, date) }
      target.set(foodId, use ? { ...next, uses: withUse(next.uses, use) } : next)
    }
  }

  // `buyFor`: el día para el que hay que tenerlo, si no es el de la comida (una tanda, el de cocinar).
  add(foodId: string, grams: number, date: string, use: Pick<NeedUse, 'meal' | 'dishName' | 'prep' | 'added' | 'replaces' | 'userId' | 'batchMeals'>, note?: NeedNote, scalable = false, buyFor = date) {
    this.update(
      foodId,
      buyFor,
      (current) => ({
        ...current,
        grams: current.grams + grams,
        scalableGrams: current.scalableGrams + (scalable ? grams : 0),
        notes: note && !current.notes.includes(note) ? [...current.notes, note] : current.notes,
      }),
      { date, grams, ...use },
    )
  }

  // Una comida puntual no es de ninguna comida del plan: suma gramos (sin margen), sin nota y sin `uses` (sus
  // consumidores van por fecha y comida, y la puntual no tiene comida).
  addExtra(foodId: string, grams: number, date: string) {
    this.update(foodId, date, (current) => ({ ...current, grams: current.grams + grams, extraG: (current.extraG ?? 0) + grams }))
  }

  markToTaste(foodId: string, date: string) {
    this.update(foodId, date, (current) => ({ ...current, toTaste: true }))
  }
}

// Lo que pide el plan de los días de la lista, comida a comida, opción a opción y solo para quien no come fuera:
// principales de cada persona, fijos por ración o por tanda (una vez por tanda si la comida está en una
// de ese plato) y batido. Los platos preparados cubren, por orden, comidas enteras; los básicos de despensa
// (alimento marcado como básico) y las comidas libres no entran, y un básico del plato que no es de despensa
// (vino, albahaca) entra sin cantidad. Una tanda ya cocinada (cookOn antes de hoy) no cuenta: ni sus fijos de
// tanda ni las principales de sus platos en las comidas pendientes. Quien ya tiene la comida apuntada
// (`view.confirmations`) no pide nada: lo suyo ya salió del stock; y la olla de un plato que alguien ya sacó,
// tampoco se pide para quien falta.
export function computeNeeds({ days, batches, prepared, today, from = today, until }: NeedsInput): NeedsResult & { preparedLeft: Map<string, number>; lines: NeedLine[] } {
  const detailLines: NeedLine[] = []
  const acc = new Accumulator()
  const servingsLeft = new Map(prepared)
  const coveredMeals: CoveredMeal[] = []
  const withoutTarget: PersonWithoutTarget[] = []
  const batchesSeen = new Set<string>()
  // Comida y plato → opción que ya ha pedido lo de su olla.
  const pots = new Map<string, string>()

  // Cada comida de cada día, una vez por opción que se come: quien elige otra pide sus propios ingredientes.
  const pending = days.flatMap(({ date, view }) =>
    view.menu.flatMap(({ meal }) => {
      const logs = view.confirmations.find((item) => item.date === date && item.meal === meal)?.logs ?? []
      const fromPot = logs.filter((log) => log.fromPot).map((log) => log.userId)
      const potsOut = new Set(
        mealGroups(view, meal, fromPot).flatMap((group) => group.entry.option?.items.map((item) => item.dishId) ?? []),
      )
      return mealGroups(view, meal).flatMap(({ entry, people }) => {
        const left = people.filter((person) => !logs.some((log) => log.userId === person.member.userId))
        return left.length > 0 ? [{ date, view, entry, people: left, potsOut }] : []
      })
    }),
  )

  const batchOfMeal = (dishId: string | null, date: string, meal: MealType) =>
    dishId === null
      ? undefined
      : batches.find((batch) => batch.dishId === dishId && batch.meals.some((item) => item.date === date && item.meal === meal))
  const isAfter = (date: string) => until !== undefined && date > until
  // Lo que entra: las comidas hasta `until` y, de las de después, lo de las tandas que se cocinan antes.
  const counts = (date: string, batch: CookingBatch | undefined) => {
    if (batch && batch.cookOn < from) return false
    return !isAfter(batch ? batch.cookOn : date)
  }

  // Lo añadido a una comida (alimento o batido) también se compra. El batido añadido en la comida del automático ya
  // lleva contada la dosis de este: entra solo la diferencia.
  for (const { date, view, entry, people: present } of pending) {
    if (isAfter(date)) continue
    for (const person of present) {
      for (const addition of additionsOf(person, entry.meal)) {
        const shake = entry.option === null ? null : (person.portions?.shake ?? null)
        const grams = shake && replacesShake(addition, shake) ? addition.grams - shake.grams : addition.grams
        const isShake = addition.kind === 'shake'
        const name = isShake ? null : (view.catalog.foods.get(addition.foodId)?.name ?? null)
        acc.add(addition.foodId, grams, date, { meal: entry.meal, dishName: name, added: true }, isShake ? 'shake' : undefined)
        detailLines.push({ foodId: addition.foodId, date, meal: entry.meal, dishName: isShake ? null : 'Añadido', grams, userId: person.member.userId })
      }
    }
  }

  for (const { date, view, entry, people: present, potsOut } of pending) {
    if (entry.option === null) continue
    const dishIds = [...new Set(entry.option.items.flatMap((item) => (item.dishId === null ? [] : [item.dishId])))]
    const coveredDishes = new Set<string>()
    for (const dishId of dishIds) {
      // Lo de después de la lista solo mira lo preparado si es de una tanda (puede que ya esté cocinada).
      if ((isAfter(date) && !batchOfMeal(dishId, date, entry.meal)) || (servingsLeft.get(dishId) ?? 0) < present.length) continue
      servingsLeft.set(dishId, (servingsLeft.get(dishId) ?? 0) - present.length)
      coveredDishes.add(dishId)
      if (!isAfter(date)) coveredMeals.push({ date, meal: entry.meal, dishId, servings: present.length })
    }
    const dishOfIngredient = new Map<string, string>()
    for (const dishId of dishIds) {
      for (const ingredient of view.catalog.dishes.get(dishId)?.ingredients ?? []) dishOfIngredient.set(ingredient.id, dishId)
    }
    const dishName = (dishId: string | null) => (dishId === null ? entry.option?.name ?? null : (view.catalog.dishes.get(dishId)?.name ?? null))
    // El corte es de la pareja plato + alimento, en la versión de quien lo come.
    const prepOf = (own: MenuEntry, dishId: string | null, foodId: string): string | undefined =>
      dishId === null ? undefined : (dishOf(own, view.catalog, dishId)?.ingredients.find((item) => item.foodId === foodId)?.prep ?? undefined)
    const replacing = (replaces: string | undefined, userId: string) => (replaces ? { replaces, userId } : {})
    const owned = present.map((person) => ({ person, own: personEntry(entry, person, view.catalog) }))
    const batchOfDish = (dishId: string | null) => batchOfMeal(dishId, date, entry.meal)

    for (const { person, own } of owned) {
      if (person.portions === null) {
        if (!withoutTarget.some((other) => other.userId === person.member.userId)) {
          withoutTarget.push({ userId: person.member.userId, name: person.member.displayName })
        }
        // Sin objetivo no hay gramos, pero un suelto con papel sigue haciendo falta: va sin cantidad.
        for (const item of own.option?.items ?? []) {
          if (!item.mainRole || !item.foodId || isAfter(date)) continue
          acc.markToTaste(item.foodId, date)
          detailLines.push({ foodId: item.foodId, date, meal: entry.meal, dishName: entry.option.name, grams: null, userId: person.member.userId })
        }
        continue
      }
      for (const main of person.portions.meals[entry.meal]?.mains ?? []) {
        const dishId = dishOfIngredient.get(main.ingredientId) ?? null
        if (dishId !== null && coveredDishes.has(dishId)) continue
        const batch = batchOfDish(dishId)
        if (!counts(date, batch)) continue
        acc.add(main.foodId, main.grams, date, { meal: entry.meal, dishName: dishName(dishId), prep: prepOf(own, dishId, main.foodId), ...replacing(main.replaces, person.member.userId), ...inBatch(batch) }, batch ? 'batch' : undefined, true, batch?.cookOn)
        detailLines.push({ foodId: main.foodId, date, meal: entry.meal, dishName: dishName(dishId), grams: main.grams, userId: person.member.userId, batch, replaces: main.replaces })
      }
      const shake = person.portions.shake
      if (shake && shake.meal === entry.meal && !isAfter(date)) {
        acc.add(shake.foodId, shake.grams, date, { meal: entry.meal, dishName: null }, 'shake')
        detailLines.push({ foodId: shake.foodId, date, meal: entry.meal, dishName: null, grams: shake.grams, userId: person.member.userId })
      }
    }

    // Lo de la olla es común a quienes comen la opción (foodExclusionsDay.ts); lo demás, persona a persona.
    const lines = owned.flatMap(({ person, own }, index) =>
      fixedLines(own, view.catalog)
        .filter((line) => index === 0 || line.basis !== 'batch')
        .map((line) => ({ line, own, userId: person.member.userId })),
    )
    for (const { line, own, userId } of lines) {
      if (line.alwaysAtHome || (line.dishId !== null && coveredDishes.has(line.dishId))) continue
      if (line.basis === 'batch' && potsOut.has(line.dishId)) continue
      // Issue 356: lo suelto «a gusto» se pide por su ración estimada, la misma que se descuenta al confirmar.
      // Sin estimación (fruta, verdura) y en los platos sigue sin cantidad.
      const grams = line.grams ?? line.estimatedG
      // Para `lines`: de quién es (lo de la olla, de nadie) y a qué sustituye.
      const detail = { foodId: line.foodId, date, meal: entry.meal, dishName: dishName(line.dishId), userId: line.basis === 'batch' ? null : userId, replaces: line.basis === 'batch' ? undefined : line.replaces }
      if (line.isStaple || grams === null) {
        const pot = line.basis === 'batch' ? batchOfDish(line.dishId) : undefined
        if (counts(date, pot)) {
          acc.markToTaste(line.foodId, pot?.cookOn ?? date)
          detailLines.push({ ...detail, grams: null, batch: pot })
        }
        continue
      }
      const use = {
        meal: entry.meal,
        dishName: dishName(line.dishId),
        prep: prepOf(own, line.dishId, line.foodId),
        ...(line.basis === 'batch' ? {} : replacing(line.replaces, userId)),
      }
      const batch = line.basis === 'batch' ? batchOfDish(line.dishId) : undefined
      if (!counts(date, batch)) continue
      if (batch) {
        const key = `${batch.id}|${line.foodId}|${grams}`
        if (batchesSeen.has(key)) continue
        batchesSeen.add(key)
        acc.add(line.foodId, grams, date, { ...use, ...inBatch(batch) }, 'batch', false, batch.cookOn)
        detailLines.push({ ...detail, grams: grams, batch })
      } else if (line.basis === 'batch') {
        // Dos opciones de la misma comida con el mismo plato comparten la olla.
        const pot = `${date}|${entry.meal}|${line.dishId}`
        const owner = pots.get(pot) ?? entry.option.id
        pots.set(pot, owner)
        if (owner === entry.option.id) {
          acc.add(line.foodId, grams, date, use)
          detailLines.push({ ...detail, grams: grams })
        }
      } else {
        acc.add(line.foodId, grams, date, use)
        detailLines.push({ ...detail, grams: grams })
      }
    }
  }
  // Comidas puntuales (fase 48) de los días de la lista: lo de alimentos de casa que aún no ha salido del stock (nadie
  // confirmado) y no es de un día pasado, por persona. Lo estimado y lo de fuera de casa no entran.
  for (const { date, view } of days) {
    if (date < from || isAfter(date)) continue
    for (const extra of view.extraMeals ?? []) {
      if (extra.date !== date || extra.away) continue
      for (const person of extra.people) {
        if (person.source !== 'foods' || person.confirmedAt !== null) continue
        for (const item of person.items) {
          acc.addExtra(item.foodId, item.grams, date)
          detailLines.push({ foodId: item.foodId, date, meal: null, dishName: extraTitle(extra), grams: item.grams, userId: person.userId })
        }
      }
    }
  }
  return { needs: acc.needs, byWeek: acc.byWeek, coveredMeals, peopleWithoutTarget: withoutTarget, preparedLeft: servingsLeft, lines: detailLines }
}
