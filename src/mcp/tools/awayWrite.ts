import { addDays, isValidISODate, todayISO } from '@/lib/dates'
import { MEAL_LABEL, MEAL_ORDER, type MealType, type Weekday } from '@/lib/dietLabels'
import { RANGE_ERROR_TEXT, rangeDates } from '@/lib/mealRange'
import { sameAway } from '@/lib/planAway'
import { ruleCovers, ruleInputError, ruleSummary, type AwayRule } from '@/lib/planAwayRules'
import type { PlanAway } from '@/lib/planResolve'
import type { Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { loadAway, membersFor, whoOf, type AwayData, type LoadAway } from './planAwayData'

// Ausencias (#476): «Fuera» de una comida, «Fuera varios días» y «Fuera cada semana», con las reglas de la app.

export type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
const fail = (motivo: string): Outcome => ({ hecho: false, motivo })

const MEAL_NAME: Record<MealType, string> = {
  breakfast: 'desayuno',
  mid_morning: 'media_manana',
  lunch: 'almuerzo',
  snack: 'merienda',
  dinner: 'cena',
}
const MEAL_BY_NAME = Object.fromEntries(Object.entries(MEAL_NAME).map(([meal, name]) => [name, meal])) as Record<string, MealType>

const REASONS: Record<string, string> = {
  invalid_away: 'Solo se puede cambiar de hoy en adelante.',
  not_allowed: 'Esa regla es de la otra persona: la pone ella o quien administra la casa.',
  invalid_rule: 'Esa regla no vale.',
  not_found: 'Esa regla ya no existe o ya había terminado.',
  not_member: 'La persona del token no es de esta casa.',
}
const saveFailed = (tool: string, message: string): Outcome => {
  console.error('mcp', { tool, reason: message })
  const known = Object.keys(REASONS).find((key) => message.includes(key))
  return fail(known ? REASONS[known] : 'No se ha podido guardar.')
}

// Una ausencia tal como se devuelve y se vuelve a pasar para deshacer. `tipo`: «mano» es la marcada a mano; «regla»,
// un día que cubre una regla semanal.
export type AwayEntry = { fecha: string; comida: string; quien: 'yo' | 'otra'; tipo: 'mano' | 'regla' }

type Row = PlanAway & { byRule: boolean }
type Saved = { plan_date: string; meal: MealType; user_id: string; by_rule: boolean }

const entryOut = (owner: Owner, row: Saved): AwayEntry => ({
  fecha: row.plan_date,
  comida: MEAL_NAME[row.meal],
  quien: whoOf(owner, row.user_id),
  tipo: row.by_rule ? 'regla' : 'mano',
})

async function save(owner: Owner, away: boolean, rows: Row[]) {
  const { data, error } = await writeRpc('mcp_set_away', {
    person: owner.userId,
    hid: owner.householdId,
    is_away: away,
    entries: rows.map((row) => ({ plan_date: row.date, meal: row.meal, user_id: row.userId, by_rule: row.byRule })),
  })
  if (error) return { failed: saveFailed(away ? 'marcar_fuera' : 'quitar_fuera', error.message) }
  return { changed: ((data ?? []) as unknown as Saved[]).map((row) => entryOut(owner, row)) }
}

export type AwayInput = {
  quien?: 'yo' | 'otra' | 'casa'
  desde?: string
  hasta?: string
  comidas?: MealType[]
  entradas?: AwayEntry[]
}

const ruled = (rules: AwayRule[], entry: PlanAway) =>
  rules.some((rule) => rule.userId === entry.userId && ruleCovers(rule, entry.date, entry.meal))

const datesOf = (input: AwayInput, today: string): { dates: string[] } | Outcome => {
  const from = input.desde ?? today
  const checked = rangeDates(from, input.hasta ?? from, { min: today })
  return 'error' in checked ? fail(RANGE_ERROR_TEXT[checked.error]) : checked
}

// Las entradas que devolvió la otra herramienta, para deshacer justo eso.
async function fromEntries(owner: Owner, entries: AwayEntry[], today: string, load: LoadAway): Promise<Row[] | Outcome> {
  if (entries.some((entry) => !isValidISODate(entry.fecha) || entry.fecha < today)) return fail(REASONS.invalid_away)
  const data = await load(owner.householdId, today, today)
  const rows: Row[] = []
  for (const entry of entries) {
    const who = membersFor(owner, data.members, entry.quien)
    if (typeof who === 'string') return fail(who)
    rows.push({ date: entry.fecha, meal: MEAL_BY_NAME[entry.comida], userId: who[0].userId, byRule: entry.tipo === 'regla' })
  }
  return rows
}

type Target = { data: AwayData; dates: string[]; userIds: string[]; names: string[] }

async function targetOf(owner: Owner, input: AwayInput, today: string, load: LoadAway): Promise<Target | Outcome> {
  const range = datesOf(input, today)
  if ('hecho' in range) return range
  const { dates } = range
  const data = await load(owner.householdId, dates[0], dates[dates.length - 1])
  const who = membersFor(owner, data.members, input.quien ?? 'yo')
  if (typeof who === 'string') return fail(who)
  return { data, dates, userIds: who.map((member) => member.userId), names: who.map((member) => member.displayName) }
}

const combos = (dates: string[], meals: MealType[], userIds: string[]): PlanAway[] =>
  dates.flatMap((date) => meals.flatMap((meal) => userIds.map((userId) => ({ date, meal, userId }))))

const registered = (data: AwayData, entry: PlanAway) =>
  data.confirmations.some(
    (confirmation) =>
      confirmation.date === entry.date &&
      confirmation.meal === entry.meal &&
      confirmation.logs.some((log) => !log.auto && log.userId === entry.userId),
  )

const label = (owner: Owner, entry: PlanAway) =>
  `${MEAL_LABEL[entry.meal].toLowerCase()} del ${entry.date} (${whoOf(owner, entry.userId)})`

export async function markAway(owner: Owner, input: AwayInput, now: Date, load: LoadAway = loadAway): Promise<Outcome> {
  const today = todayISO(now)
  let rows: Row[]
  const skipped: string[] = []
  let names: string[] | undefined
  if (input.entradas) {
    const given = await fromEntries(owner, input.entradas, today, load)
    if ('hecho' in given) return given
    rows = given
  } else {
    const target = await targetOf(owner, input, today, load)
    if ('hecho' in target) return target
    const { data, dates, userIds } = target
    names = target.names
    if (!input.comidas?.length) {
      // Días enteros, como «Fuera varios días»: la base solo añade las que faltan.
      rows = combos(dates, MEAL_ORDER, userIds).map((entry) => ({ ...entry, byRule: false }))
    } else {
      rows = []
      for (const entry of combos(dates, input.comidas, userIds)) {
        if (registered(data, entry)) skipped.push(`${label(owner, entry)}: ya está registrada`)
        else if (data.away.some((other) => sameAway(other, entry))) skipped.push(`${label(owner, entry)}: ya estaba fuera`)
        else rows.push({ ...entry, byRule: ruled(data.rules, entry) })
      }
    }
  }
  if (rows.length === 0) return fail(`No hay nada que marcar: ${skipped.join('; ')}.`)
  const saved = await save(owner, true, rows)
  if (saved.failed) return saved.failed
  if (saved.changed.length === 0) return fail('Todo eso ya estaba marcado fuera: no se ha cambiado nada.')
  return {
    hecho: true,
    detalle: {
      ...(names ? { quien: names } : {}),
      // Para deshacer: quitar_fuera con estas entradas.
      entradas: saved.changed,
      ...(skipped.length > 0 ? { sin_marcar: skipped } : {}),
    },
  }
}

export async function unmarkAway(owner: Owner, input: AwayInput, now: Date, load: LoadAway = loadAway): Promise<Outcome> {
  const today = todayISO(now)
  let rows: Row[]
  const skipped: string[] = []
  let kept: string[] = []
  if (input.entradas) {
    const given = await fromEntries(owner, input.entradas, today, load)
    if ('hecho' in given) return given
    rows = given
  } else {
    const target = await targetOf(owner, input, today, load)
    if ('hecho' in target) return target
    const { data, dates, userIds } = target
    if (!input.comidas?.length) {
      // Días enteros: solo lo marcado a mano; lo de las reglas semanales sigue y se avisa.
      rows = data.manual
        .filter((entry) => dates.includes(entry.date) && userIds.includes(entry.userId))
        .map((entry) => ({ ...entry, byRule: false }))
      kept = data.away
        .filter((entry) => dates.includes(entry.date) && userIds.includes(entry.userId) && ruled(data.rules, entry))
        .map((entry) => label(owner, entry))
    } else {
      rows = []
      for (const entry of combos(dates, input.comidas, userIds)) {
        if (data.away.some((other) => sameAway(other, entry))) rows.push({ ...entry, byRule: ruled(data.rules, entry) })
        else skipped.push(`${label(owner, entry)}: no estaba fuera`)
      }
    }
  }
  const stays = kept.length > 0 ? { sigue_fuera_por_regla: kept } : {}
  if (rows.length === 0) {
    const why = kept.length > 0 ? `solo hay ausencias de una regla semanal (${kept.join('; ')})` : skipped.join('; ') || 'no había nada marcado'
    return fail(`No hay nada que quitar: ${why}.`)
  }
  const saved = await save(owner, false, rows)
  if (saved.failed) return saved.failed
  if (saved.changed.length === 0) return fail('No había nada de eso marcado: no se ha cambiado nada.')
  return {
    hecho: true,
    detalle: {
      // Para deshacer: marcar_fuera con estas entradas.
      entradas: saved.changed,
      ...stays,
      ...(skipped.length > 0 ? { sin_quitar: skipped } : {}),
    },
  }
}

export type RuleInput =
  | { accion: 'crear'; quien?: 'yo' | 'otra'; comida?: MealType; dias?: number[]; desde?: string; hasta?: string }
  | { accion: 'quitar'; id?: string }

export async function awayRule(owner: Owner, input: RuleInput, now: Date, load: LoadAway = loadAway): Promise<Outcome> {
  // Como en la app, las reglas van por el día del calendario.
  const today = todayISO(now)
  const data = await load(owner.householdId, today, addDays(today, 1))
  const me = data.members.find((member) => member.userId === owner.userId)
  if (!me) return fail(REASONS.not_member)
  const allowed = (userId: string) => me.role === 'admin' || userId === owner.userId
  const nameOf = (userId: string) => data.members.find((member) => member.userId === userId)?.displayName ?? ''
  const write = async (args: Record<string, unknown>) => {
    const { data: saved, error } = await writeRpc('mcp_away_rule', { person: owner.userId, hid: owner.householdId, ...args })
    return error ? { failed: saveFailed('regla_fuera', error.message) } : { saved: saved as unknown as { id: string; action: string } }
  }

  if (input.accion === 'quitar') {
    const rule = data.rules.find((item) => item.id === input.id)
    if (!rule || (rule.endsOn !== null && rule.endsOn < today)) return fail(REASONS.not_found)
    if (!allowed(rule.userId)) return fail(REASONS.not_allowed)
    const result = await write({ action: 'quitar', rule_id: rule.id })
    if (result.failed) return result.failed
    return {
      hecho: true,
      detalle: {
        quien: nameOf(rule.userId),
        regla: ruleSummary(rule),
        resultado: result.saved.action === 'deleted' ? 'borrada' : 'termina ayer: los días pasados no cambian',
      },
    }
  }

  const who = membersFor(owner, data.members, input.quien ?? 'yo')
  if (typeof who === 'string') return fail(who)
  const userId = who[0].userId
  if (!allowed(userId)) return fail(REASONS.not_allowed)
  if (!input.comida) return fail('Di de qué comida es la regla.')
  const weekdays = [...new Set(input.dias ?? [])].sort((a, b) => a - b) as Weekday[]
  const rule = { userId, meal: input.comida, weekdays, startsOn: input.desde ?? today, endsOn: input.hasta ?? null }
  const invalid = ruleInputError(rule, today)
  if (invalid) return fail(invalid)
  const same = data.rules.find(
    (item) =>
      item.userId === userId &&
      item.meal === rule.meal &&
      item.weekdays.join() === weekdays.join() &&
      item.startsOn === rule.startsOn &&
      item.endsOn === rule.endsOn,
  )
  if (same) return fail(`Esa regla ya existe (id ${same.id}): ${ruleSummary(same)}.`)
  const result = await write({
    action: 'crear',
    target: userId,
    which_meal: rule.meal,
    weekdays,
    starts: rule.startsOn,
    ends: rule.endsOn,
  })
  if (result.failed) return result.failed
  return {
    hecho: true,
    // Para deshacer: regla_fuera con accion «quitar» y este id.
    detalle: { id: result.saved.id, quien: nameOf(userId), regla: ruleSummary({ ...rule, id: result.saved.id }) },
  }
}
