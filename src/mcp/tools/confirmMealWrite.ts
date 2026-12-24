import { addDays, todayISO } from '@/lib/dates'
import { MEAL_LABEL, mealWithArticle, type MealType } from '@/lib/dietLabels'
import { buildDayView, eatingAtHome, isNoPlanDay, type DayPerson, type DayView } from '@/lib/dayView'
import { confirmationConsumption } from '@/lib/mealConfirm'
import { consumptionProposal } from '@/lib/mealConsumption'
import { buildMealDetail } from '@/lib/mealDetail'
import { shakeGramsIn, shakeTakenElsewhere } from '@/lib/mealAdditionsView'
import { plannedMealMacros } from '@/lib/mealIntake'
import { needsConfirmation, CONFIRM_MAX_DAYS_BACK } from '@/lib/pendingMeals'
import { fetchBatchPlan } from '@/lib/plan'
import { fetchDayData, type DayData } from '@/lib/today'
import type { Result } from '@/lib/result'
import { dataOf, macrosOut, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { adjustMeal, type Adjusted } from './mealAdjust'

// Fase 26 A6: confirmar una comida del plan por el MCP, igual que en la app. «Comida» arma people/lines/cooked con
// el mismo código de src/lib que la pantalla de confirmar (consumptionProposal + confirmationConsumption, valores
// por defecto sin editar cantidades) y la RPC `mcp_confirm_meal` lo aplica con private.confirm_meal_core, así que
// stock, olla/tanda y faltas siguen las reglas de la app. «Saltada» no apunta macros ni stock; «fuera» lleva los
// macros estimados por el agente con estimate_source = 'agente' y tampoco descuenta stock. Si ya está confirmada no
// se pisa con confirmar_comida: para eso está corregir_comida (mismo cálculo, RPC mcp_replace_meal sobre
// replace_meal_confirmation, que deshace y reconfirma todo o nada devolviendo el stock), pensada para cuando la app
// autoconfirma según el plan y lo que fue es otra cosa.

export type ConfirmEstado = 'comida' | 'saltada' | 'fuera'
export type ConfirmPersonInput = {
  quien: 'yo' | 'otra'
  kcal?: number
  proteina_g?: number
  hidratos_g?: number
  grasa_g?: number
}
export type ConfirmMealInput = {
  comida: MealType
  fecha?: string
  estado: ConfirmEstado
  texto?: string
  personas: ConfirmPersonInput[]
  // Solo en «comida»: otros gramos que los del plan.
  ajustes?: Array<{ quien: 'yo' | 'otra'; alimento: string; gramos: number }>
}

type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
type Deps = {
  loadDay: (householdId: string, date: string) => Promise<Result<DayData>>
  loadBatch: typeof fetchBatchPlan
}
const REAL_DEPS: Deps = { loadDay: fetchDayData, loadBatch: fetchBatchPlan }

const REASONS: Record<string, string> = {
  future: 'Esa fecha aún no ha llegado: no se confirman comidas futuras.',
  too_old: `Esa comida ya pasó el plazo de confirmación de la app (${CONFIRM_MAX_DAYS_BACK} días hacia atrás).`,
  already_confirmed: 'Esa comida ya está confirmada para esa persona; no la piso con confirmar. Para cambiarla usa corregir_comida.',
  not_confirmed: 'Esa comida no estaba confirmada para esa persona: no hay nada que corregir. Para registrarla usa confirmar_comida.',
  confirmation_changed: 'Lo que salió del stock ya se tocó a mano y no se puede deshacer solo: corrígela desde la app.',
  invalid_confirmation: 'Esa confirmación no encaja. Revisa la comida, la fecha y los macros e inténtalo de nuevo.',
  not_member: 'La persona del token no es de esta casa.',
  no_other_person: 'No hay exactamente otra persona en la casa a la que confirmársela.',
  not_found: 'Esa comida no está en el plan de ese día.',
}

const ESTADO_TEXT: Record<ConfirmEstado, string> = {
  comida: 'comido según el plan',
  saltada: 'saltada',
  fuera: 'fuera de casa',
}

const fail = (motivo: string): Outcome => ({ hecho: false, motivo })

// `now` es la hora de Madrid (madridNow): sin fecha, hoy.
export function confirmMealWrite(owner: Owner, input: ConfirmMealInput, now: Date, deps: Deps = REAL_DEPS) {
  return mealWrite(owner, input, now, deps, 'confirmar')
}

export function replaceMealWrite(owner: Owner, input: ConfirmMealInput, now: Date, deps: Deps = REAL_DEPS) {
  return mealWrite(owner, input, now, deps, 'corregir')
}

async function mealWrite(
  owner: Owner,
  input: ConfirmMealInput,
  now: Date,
  deps: Deps,
  mode: 'confirmar' | 'corregir',
): Promise<Outcome> {
  const fecha = input.fecha ?? todayISO(now)
  const meal = input.comida
  const label = mealWithArticle(meal)
  if (fecha > todayISO(now)) return fail(REASONS.future)
  if (fecha < addDays(todayISO(now), -CONFIRM_MAX_DAYS_BACK)) return fail(REASONS.too_old)
  const quienes = input.personas.map((person) => person.quien)
  if (new Set(quienes).size !== quienes.length) {
    return fail('Cada persona puede ir una sola vez: «yo» y, si se pide, «otra».')
  }
  const conMacros = input.personas.some(
    (person) => person.kcal !== undefined || person.proteina_g !== undefined || person.hidratos_g !== undefined || person.grasa_g !== undefined,
  )
  if (input.estado !== 'fuera' && (conMacros || input.texto !== undefined)) {
    return fail('Los macros y el texto solo van cuando la comida fue fuera de casa; en «comida» salen del plan y en «saltada» no hay.')
  }
  const ajustes = input.ajustes ?? []
  if (ajustes.length > 0 && (input.estado !== 'comida' || ajustes.some((item) => !quienes.includes(item.quien)))) {
    return fail('Los ajustes de gramos solo van en «comida» y para quienes se confirman.')
  }
  if (input.estado === 'fuera') {
    if (!input.texto?.trim()) return fail('Para «fuera» hace falta el texto de lo que se comió.')
    const incompleta = input.personas.some(
      (person) => person.kcal === undefined || person.proteina_g === undefined || person.hidratos_g === undefined || person.grasa_g === undefined,
    )
    if (incompleta) return fail('Para «fuera» hacen falta los macros estimados de cada persona.')
  }

  const view: DayView = buildDayView(dataOf(await deps.loadDay(owner.householdId, fecha)), fecha)
  const entry = view.menu.find((item) => item.meal === meal)
  if (!entry || !needsConfirmation(entry)) {
    return fail(
      entry?.isFree
        ? `${MEAL_LABEL[meal]} es comida libre ese día: no se confirma.`
        : `Ese día no hay ${label} en el plan.`,
    )
  }

  const me = view.people.find((person) => person.member.userId === owner.userId)
  if (!me) return fail(REASONS.not_member)
  const others = view.people.filter((person) => person.member.userId !== owner.userId)
  const personOf = (quien: 'yo' | 'otra'): DayPerson | null =>
    quien === 'yo' ? me : others.length === 1 ? others[0] : null
  const resolved = input.personas.map((person) => ({ input: person, person: personOf(person.quien) }))
  if (resolved.some(({ person }) => person === null)) return fail(REASONS.no_other_person)

  const existing = view.confirmations.filter((confirmation) => confirmation.date === fecha && confirmation.meal === meal)
  if (mode === 'confirmar') {
    const logged = new Set(existing.flatMap((confirmation) => confirmation.logs.filter((log) => !log.auto).map((log) => log.userId)))
    if (resolved.some(({ person }) => logged.has(person!.member.userId))) return fail(REASONS.already_confirmed)
  } else {
    // Corregir exige registro previo de cada persona, también el autoconfirmado por la app (autoConfirmed);
    // los derivados de ausencia (auto) no existen en la base y no se pueden corregir.
    const logged = new Set(existing.flatMap((confirmation) => confirmation.logs.filter((log) => !log.auto).map((log) => log.userId)))
    if (resolved.some(({ person }) => !logged.has(person!.member.userId))) return fail(REASONS.not_confirmed)
  }
  // Quien según el plan come fuera en esa comida no tiene cantidades en casa: «comida» no puede descontar su
  // parte. En un día sin plan sí: es «al final comí lo del plan» (mejora 104) y descuenta stock como en la app.
  if (
    input.estado === 'comida' &&
    resolved.some(({ person }) => person!.awayMeals.includes(meal) && !isNoPlanDay(person!, view.menu))
  ) {
    return fail(`Según el plan, ${label} es fuera de casa para esa persona: márcala «fuera» o corrige el plan en la app.`)
  }

  let people: Array<Record<string, unknown>>
  let lines: Array<Record<string, unknown>> = []
  let cooked: Record<string, unknown> | null = null
  let misMacros: ReturnType<typeof macrosOut> = null

  if (input.estado === 'comida') {
    const eaters = resolved.map(({ person }) => person!.member.userId)
    const started = existing.some((confirmation) => confirmation.logs.some((log) => log.fromPot))
    const known = view.batches.find((batch) => batch.meals.some((item) => item.date === fecha && item.meal === meal)) ?? null
    let batch = null
    if (known) {
      const plan = dataOf(await deps.loadBatch(owner.householdId, known.id))
      batch = { id: known.id, dishId: known.dishId, cookOn: known.cookOn, ...plan }
    }
    const proposal = consumptionProposal({ meal, view, eaters, stock: view.stock, batch, date: fecha, started })
    // Como el formulario sin tocar nada: todas las líneas propuestas, salvo el batido ya tomado en otra comida.
    const spareOwners = new Set(
      view.people
        .filter((person) => shakeTakenElsewhere(person, view.confirmations, fecha, meal))
        .map((person) => person.member.userId),
    )
    const planned = proposal.lines.filter(
      (line) => !(line.role === 'shake' && line.owner !== null && spareOwners.has(line.owner)),
    )
    const adjusted = new Map<string, Adjusted>()
    for (const { input: who, person } of resolved) {
      const changes = ajustes.filter((item) => item.quien === who.quien)
      if (changes.length === 0) continue
      const atHome = eatingAtHome(view, person!, meal)
      const result = adjustMeal({ person: person!, atHome, meal, proposed: planned, catalog: view.catalog, changes })
      if (typeof result === 'string') return fail(result)
      if (result.values.size > 0) adjusted.set(person!.member.userId, result)
    }
    const values = new Map([...adjusted.values()].flatMap((item) => [...item.values]))
    const consumption = confirmationConsumption({
      proposal,
      plan: planned.map((line) => ({ line, value: values.get(line.key) ?? line.quantity })),
      others: [],
      catalog: view.catalog,
      place: proposal.batch?.suggested ?? 'fridge',
      started,
    })
    lines = consumption.lines.map((line) => ({
      ...('foodId' in line ? { food_id: line.foodId } : { dish_id: line.dishId }),
      quantity: line.quantity,
      ...(line.userId ? { user_id: line.userId } : {}),
    }))
    cooked = consumption.cooked
      ? { dish_id: consumption.cooked.dishId, servings: consumption.cooked.servings, location: consumption.cooked.location }
      : null
    people = resolved.map(({ input: who, person }) => {
      const atHome = eatingAtHome(view, person!, meal)
      const changed = adjusted.get(person!.member.userId)
      const macros = changed?.macros ?? plannedMealMacros(atHome, meal, person!.menu)
      if (who.quien === 'yo') misMacros = macrosOut(macros)
      // El batido se guarda en el detalle como en el formulario, para que conste tomado y no se proponga otra vez.
      const shakeLines = new Map(
        planned
          .filter((line) => line.role === 'shake' && line.owner === person!.member.userId)
          .map((line): [string, number] => [line.key, line.quantity]),
      )
      const spare = spareOwners.has(person!.member.userId) ? shakeGramsIn(atHome, meal) : null
      if (spare) shakeLines.set(`shake:${spare.foodId}:${person!.member.userId}`, 0)
      for (const [key, grams] of changed?.lines ?? []) shakeLines.set(key, grams)
      const mains = changed?.mains ?? new Map<string, number>()
      return {
        quien: who.quien,
        ...(changed ? { adjusted: true } : {}),
        from_pot: consumption.fromPot.has(person!.member.userId),
        ...(macros ? { kcal: macros.kcal, protein: macros.protein, carbs: macros.carbs, fat: macros.fat } : {}),
        ...(shakeLines.size > 0 || mains.size > 0
          ? { detail: buildMealDetail({ mains, lines: shakeLines, other: [] }) }
          : {}),
      }
    })
  } else if (input.estado === 'fuera') {
    people = resolved.map(({ input: who }) => {
      if (who.quien === 'yo') {
        misMacros = { kcal: who.kcal!, proteina_g: who.proteina_g!, hidratos_g: who.hidratos_g!, grasa_g: who.grasa_g! }
      }
      return {
        quien: who.quien,
        texto: input.texto!.trim(),
        kcal: who.kcal,
        protein: who.proteina_g,
        carbs: who.hidratos_g,
        fat: who.grasa_g,
      }
    })
  } else {
    people = resolved.map(({ input: who }) => ({ quien: who.quien }))
  }

  const { data, error } = await writeRpc(mode === 'confirmar' ? 'mcp_confirm_meal' : 'mcp_replace_meal', {
    person: owner.userId,
    hid: owner.householdId,
    on_date: fecha,
    which_meal: meal,
    estado: input.estado,
    people,
    lines,
    cooked,
  })
  if (error) {
    console.error('mcp', { tool: mode === 'confirmar' ? 'confirmar_comida' : 'corregir_comida', reason: error.message })
    const known = Object.keys(REASONS).find((key) => error.message.includes(key))
    if (mode === 'corregir' && known === 'not_found') return fail(REASONS.not_confirmed)
    return fail(known ? REASONS[known] : 'No se ha podido guardar.')
  }
  const saved = (data ?? {}) as { faltas?: unknown }
  const faltas = Array.isArray(saved.faltas) ? saved.faltas : []
  const faltaban = faltas.flatMap((gap) => {
    const item = gap as { food_id?: unknown; dish_id?: unknown; quantity?: unknown }
    const name =
      (typeof item.food_id === 'string' && view.catalog.foods.get(item.food_id)?.name) ||
      (typeof item.dish_id === 'string' && view.catalog.dishes.get(item.dish_id)?.name) ||
      null
    return name ? [{ alimento: name, cantidad: Number(item.quantity) }] : []
  })
  return {
    hecho: true,
    detalle: {
      comida: MEAL_LABEL[meal],
      fecha,
      estado: ESTADO_TEXT[input.estado],
      // Solo a quién se confirmó, sin macros de la otra persona en la respuesta.
      personas: quienes.map((quien) => (quien === 'yo' ? 'yo' : 'otra persona')),
      ...(misMacros ? { mis_macros: misMacros } : {}),
      ...(faltaban.length > 0 ? { faltaban_en_casa: faltaban } : {}),
    },
  }
}
