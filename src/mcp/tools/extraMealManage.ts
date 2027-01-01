import { addDays, todayISO } from '@/lib/dates'
import { extraMealStatus, extraTitle, itemsMacros, type ExtraMeal, type ExtraMealPerson, type ExtraPersonInput } from '@/lib/extraMeals'
import { fetchExtraMeals, personPayload } from '@/lib/extraMealsApi'
import { fetchFoods, type Food } from '@/lib/foods'
import { fetchMembers } from '@/lib/household'
import { CONFIRM_MAX_DAYS_BACK } from '@/lib/pendingMeals'
import { dataOf, macrosOut, type Owner } from '../shared'
import { writeRpc } from '../writeClient'
import { pick } from './shoppingWrite'

// Comida puntual completa por el MCP (issue 477), como en la app: guardar (crear o editar) con alimentos de casa o
// estimación, y confirmar, deshacer o borrar. Hoy y futuras quedan pendientes; una pasada se confirma al guardar.
// `anadir_comida_puntual` (extraMealWrite.ts) sigue siendo el atajo de «he comido esto, estimado».

export type Quien = 'yo' | 'otra'
export type ManagePersonInput = {
  quien: Quien
  alimentos?: Array<{ alimento: string; gramos: number }>
  estimacion?: { texto: string; kcal: number; proteina_g: number; hidratos_g: number; grasa_g: number }
}
export type SaveExtraInput = {
  id?: string
  titulo?: string
  fecha: string
  hora: string
  fuera?: boolean
  personas: ManagePersonInput[]
  quitar?: Quien[]
}
export type ExtraAction = 'confirmar' | 'deshacer' | 'borrar'

export type Deps = {
  loadExtras: (householdId: string, from: string, to: string) => Promise<ExtraMeal[]>
  loadFoods: (householdId: string) => Promise<Food[]>
  loadMembers: (householdId: string) => Promise<string[]>
}
const REAL_DEPS: Deps = {
  loadExtras: async (householdId, from, to) => dataOf(await fetchExtraMeals(householdId, from, to)),
  loadFoods: async (householdId) => dataOf(await fetchFoods(householdId)),
  loadMembers: async (householdId) => dataOf(await fetchMembers(householdId)).map((member) => member.userId),
}

type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }
const fail = (motivo: string): Outcome => ({ hecho: false, motivo })

const REASONS: Record<string, string> = {
  already_confirmed: 'Ya está confirmada: deshazla antes de cambiarla (comida_puntual con «deshacer»).',
  confirmation_changed: 'Lo que salió del stock ya se tocó a mano y no se puede deshacer solo: hazlo desde la app.',
  future: 'Esa fecha aún no ha llegado: no se puede marcar como hecha.',
  too_old: `Ha pasado el plazo de ${CONFIRM_MAX_DAYS_BACK} días para confirmarla.`,
  invalid_extra: 'Esa comida no encaja. Revisa la hora, el título, los alimentos y los macros.',
  not_found: 'No hay nada así en esa comida puntual.',
  not_member: 'La persona del token no es de esta casa.',
  no_other_person: 'No hay exactamente otra persona en la casa.',
}

function rpcFailure(tool: string, message: string): Outcome {
  console.error('mcp', { tool, reason: message })
  const known = Object.keys(REASONS).find((key) => message.includes(key))
  return fail(known ? REASONS[known] : 'No se ha podido guardar.')
}

const quienText = (quien: Quien) => (quien === 'yo' ? 'yo' : 'otra persona')

// El `user_id` de «yo» y «otra»; null si no hay exactamente otra persona.
const userOf = (owner: Owner, members: string[], quien: Quien): string | null => {
  if (quien === 'yo') return owner.userId
  const others = members.filter((id) => id !== owner.userId)
  return others.length === 1 ? others[0] : null
}

// Por su id, esté donde esté dentro de lo que admite la app.
async function findExtra(owner: Owner, id: string, now: Date, deps: Deps) {
  const today = todayISO(now)
  const extras = await deps.loadExtras(owner.householdId, addDays(today, -3650), addDays(today, 365))
  return extras.find((extra) => extra.id === id) ?? null
}

// Lo guardado de una persona, para que editar no borre lo de quien no se menciona.
const kept = (person: ExtraMealPerson): ExtraPersonInput =>
  person.source === 'foods'
    ? { userId: person.userId, source: 'foods', items: person.items, macros: person.macros }
    : {
        userId: person.userId,
        source: 'estimate',
        estimate: person.estimate ?? { text: null, source: 'manual' },
        macros: person.macros,
      }

function personInput(userId: string, input: ManagePersonInput, foods: Food[]): ExtraPersonInput | string {
  if (input.estimacion) {
    const { texto, kcal, proteina_g: protein, hidratos_g: carbs, grasa_g: fat } = input.estimacion
    return { userId, source: 'estimate', estimate: { text: texto.trim(), source: 'agente' }, macros: { kcal, protein, carbs, fat } }
  }
  const items: Array<{ foodId: string; grams: number }> = []
  const catalog = foods.filter((food) => !food.household)
  for (const wanted of input.alimentos ?? []) {
    const food = pick(catalog, wanted.alimento, 'en el catálogo')
    if (typeof food === 'string') return `${food} Si no existe, créalo antes con crear_alimento.`
    if (items.some((item) => item.foodId === food.id)) return `«${food.name}» va repetido: suma las cantidades.`
    items.push({ foodId: food.id, grams: Math.round(wanted.gramos * 100) / 100 })
  }
  return { userId, source: 'foods', items, macros: itemsMacros(items, new Map(catalog.map((food) => [food.id, food]))) }
}

const faltasOut = (data: unknown, foods: Food[]) => {
  const list = Array.isArray(data) ? data : []
  return list.flatMap((item) => {
    const { food_id: id, quantity } = item as { food_id?: unknown; quantity?: unknown }
    const name = foods.find((food) => food.id === id)?.name
    return name ? [{ alimento: name, gramos: Number(quantity) }] : []
  })
}

export async function saveExtra(owner: Owner, input: SaveExtraInput, now: Date, deps: Deps = REAL_DEPS): Promise<Outcome> {
  const today = todayISO(now)
  if (input.fecha < today && input.fecha < addDays(today, -CONFIRM_MAX_DAYS_BACK)) return fail(REASONS.too_old)
  if (input.fecha > addDays(today, 365)) return fail('Como mucho dentro de un año.')
  const quienes = input.personas.map((person) => person.quien)
  const removed = input.quitar ?? []
  if (new Set(quienes).size !== quienes.length || removed.some((quien) => quienes.includes(quien))) {
    return fail('Cada persona puede ir una sola vez: en «personas» o en «quitar».')
  }
  const existing = input.id ? await findExtra(owner, input.id, now, deps) : null
  if (input.id && !existing) return fail('No encuentro esa comida puntual.')
  if (existing && extraMealStatus(existing) !== 'pending') return fail(REASONS.already_confirmed)
  const away = input.fuera ?? existing?.away ?? false
  const members = await deps.loadMembers(owner.householdId)
  const foods = await deps.loadFoods(owner.householdId)

  const people = new Map<string, ExtraPersonInput>((existing?.people ?? []).map((person) => [person.userId, kept(person)]))
  for (const quien of removed) {
    const userId = userOf(owner, members, quien)
    if (!userId) return fail(REASONS.no_other_person)
    people.delete(userId)
  }
  for (const person of input.personas) {
    const userId = userOf(owner, members, person.quien)
    if (!userId) return fail(REASONS.no_other_person)
    const built = personInput(userId, person, foods)
    if (typeof built === 'string') return fail(built)
    people.set(userId, built)
  }
  if (people.size === 0) return fail('Di para quién es la comida.')
  if (away && [...people.values()].some((person) => person.source === 'foods')) {
    return fail('Fuera de casa solo se puede escribir lo que se comió, con sus macros: no sale nada del stock.')
  }

  const name = input.titulo?.trim() || (existing?.name ?? null)
  const { data, error } = await writeRpc('mcp_save_extra_meal', {
    person: owner.userId,
    hid: owner.householdId,
    extra_id: input.id ?? null,
    on_date: input.fecha,
    at_time: input.hora,
    extra_name: name,
    is_away: away,
    people: [...people.values()].map(personPayload),
  })
  if (error) return rpcFailure('guardar_comida_puntual', error.message)
  const saved = (data ?? {}) as { id?: unknown; confirmada?: unknown; faltas?: unknown }
  const mine = people.get(owner.userId)
  const missing = faltasOut(saved.faltas, foods)
  return {
    hecho: true,
    detalle: {
      ...(typeof saved.id === 'string' ? { id: saved.id } : {}),
      titulo: extraTitle({ name }),
      fecha: input.fecha,
      hora: input.hora,
      fuera: away,
      estado: saved.confirmada === true ? 'confirmada' : 'pendiente',
      // Solo a quién, sin lo de la otra persona en la respuesta.
      personas: [...people.keys()].map((id) => quienText(id === owner.userId ? 'yo' : 'otra')),
      ...(mine ? { mis_macros: macrosOut(mine.macros) } : {}),
      ...(missing.length > 0 ? { faltaban_en_casa: missing } : {}),
    },
  }
}

export async function manageExtra(
  owner: Owner,
  input: { id: string; accion: ExtraAction; personas: Quien[] },
  now: Date,
  deps: Deps = REAL_DEPS,
): Promise<Outcome> {
  const extra = await findExtra(owner, input.id, now, deps)
  if (!extra) return fail('No encuentro esa comida puntual.')
  const members = await deps.loadMembers(owner.householdId)
  const users: string[] = []
  for (const quien of input.personas) {
    const userId = userOf(owner, members, quien)
    if (!userId) return fail(REASONS.no_other_person)
    users.push(userId)
  }
  // Borrar quita la puntual entera: lo de la otra persona solo si se ha dicho.
  if (input.accion === 'borrar') {
    if (extra.people.some((person) => !users.includes(person.userId))) {
      return fail('Borrarla quita también lo de la otra persona: dilo y añade «otra» a «personas» si es lo que quiere.')
    }
  } else {
    for (const userId of users) {
      const person = extra.people.find((item) => item.userId === userId)
      if (!person) return fail('Esa comida puntual no es de esa persona.')
      if (input.accion === 'confirmar' && person.confirmedAt !== null) return fail('Ya está confirmada.')
      if (input.accion === 'deshacer' && person.confirmedAt === null) return fail('No estaba confirmada: no hay nada que deshacer.')
    }
  }
  const { data, error } = await writeRpc('mcp_extra_meal_action', {
    person: owner.userId,
    hid: owner.householdId,
    extra_id: input.id,
    accion: input.accion,
    people: input.personas,
  })
  if (error) return rpcFailure('comida_puntual', error.message)
  const missing = faltasOut(data, input.accion === 'confirmar' ? await deps.loadFoods(owner.householdId) : [])
  return {
    hecho: true,
    detalle: {
      titulo: extraTitle(extra),
      fecha: extra.date,
      hora: extra.time,
      accion: input.accion,
      personas: input.personas.map(quienText),
      ...(input.accion === 'confirmar' ? {} : { nota: 'Lo que salió del stock ha vuelto.' }),
      ...(missing.length > 0 ? { faltaban_en_casa: missing } : {}),
    },
  }
}
