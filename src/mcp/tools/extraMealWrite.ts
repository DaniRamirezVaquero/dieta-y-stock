import { todayISO } from '@/lib/dates'
import type { Owner } from '../shared'
import { writeRpc } from '../writeClient'

// Fase 26 A5: comida puntual estimada por el agente externo. El agente estima él mismo los macros de lo que la
// persona le dice que ha comido (sin llamar a Gemini), crea el título y lo mete ya confirmado por la RPC
// `mcp_add_extra_meal`, que reutiliza save/confirm_extra_meal y marca estimate_source = 'agente'. Solo estimación:
// no hay alimentos del catálogo y no sale nada del stock, sea fuera de casa o no.

export type ExtraMealPersonInput = {
  quien: 'yo' | 'otra'
  kcal: number
  proteina_g: number
  hidratos_g: number
  grasa_g: number
}

export type ExtraMealWriteInput = {
  titulo: string
  texto: string
  fecha?: string
  hora?: string
  fuera?: boolean
  personas: ExtraMealPersonInput[]
}

type Outcome = { hecho: boolean; motivo?: string; detalle?: unknown }

const REASONS: Record<string, string> = {
  future: 'Esa fecha aún no ha llegado: es «he comido», así que no se crean puntuales futuras.',
  invalid_extra: 'Esa comida no encaja. Revisa el título, el texto y los macros e inténtalo de nuevo.',
  not_member: 'La persona del token no es de esta casa.',
  no_other_person: 'No hay exactamente otra persona en la casa a la que añadirla.',
}

const pad = (value: number): string => String(value).padStart(2, '0')

// `now` es la hora de Madrid (madridNow): sin fecha ni hora, hoy y ahora.
export async function addExtraMeal(owner: Owner, input: ExtraMealWriteInput, now: Date): Promise<Outcome> {
  const fecha = input.fecha ?? todayISO(now)
  const hora = input.hora ?? `${pad(now.getHours())}:${pad(now.getMinutes())}`
  const fuera = input.fuera ?? false
  if (fecha > todayISO(now)) return { hecho: false, motivo: REASONS.future }
  const quienes = input.personas.map((person) => person.quien)
  if (new Set(quienes).size !== quienes.length) {
    return { hecho: false, motivo: 'Cada persona puede ir una sola vez: «yo» y, si se pide, «otra».' }
  }
  const { data, error } = await writeRpc('mcp_add_extra_meal', {
    person: owner.userId,
    hid: owner.householdId,
    on_date: fecha,
    at_time: hora,
    extra_name: input.titulo.trim(),
    is_away: fuera,
    people: input.personas.map((person) => ({
      quien: person.quien,
      texto: input.texto.trim(),
      kcal: person.kcal,
      proteina_g: person.proteina_g,
      hidratos_g: person.hidratos_g,
      grasa_g: person.grasa_g,
    })),
  })
  if (error) {
    console.error('mcp', { tool: 'anadir_comida_puntual', reason: error.message })
    const known = Object.keys(REASONS).find((key) => error.message.includes(key))
    return { hecho: false, motivo: known ? REASONS[known] : 'No se ha podido guardar.' }
  }
  const saved = (data ?? {}) as { id?: unknown }
  return {
    hecho: true,
    detalle: {
      ...(typeof saved.id === 'string' ? { id: saved.id } : {}),
      titulo: input.titulo.trim(),
      fecha,
      hora,
      fuera,
      // Solo a quién se añadió, sin macros de la otra persona en la respuesta.
      personas: quienes.map((quien) => (quien === 'yo' ? 'yo' : 'otra persona')),
      confirmada: true,
    },
  }
}
