import { parseDietText } from '@/lib/dietSchema'
import type { Owner } from '../shared'
import { writeRpc } from '../writeClient'

// Deja la dieta como borrador de la casa: la persona la abre en «Importar dieta», la revisa y la guarda ella.
// Con el mismo esquema y los mismos mensajes que la importación manual; si no pasa, no se toca nada.
export async function leaveDietDraft(owner: Owner, json: string) {
  const parsed = parseDietText(json)
  if (!parsed.ok) {
    return { hecho: false, motivo: 'El JSON no pasa la validación; corrígelo y vuelve a intentarlo.', errores: parsed.errors }
  }
  const { error } = await writeRpc('mcp_save_diet_draft', { person: owner.userId, hid: owner.householdId, txt: json })
  if (error) {
    console.error('mcp', { tool: 'importar_dieta', reason: error.message })
    return { hecho: false, motivo: 'No se ha podido dejar el borrador.' }
  }
  return {
    hecho: true,
    detalle: {
      semanas: parsed.file.semanas,
      siguiente_paso: 'Abre «Importar dieta» en la app: verás «Revisar la dieta que dejó el agente». La revisas y la guardas tú.',
    },
  }
}
